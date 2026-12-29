// Obrazovka Pozície (úlohy 42a–42d): zoznam EIC + IBKR s váhou v celku, úlohou, limitom P2,
// 1 rokom držby a nerealizovaným ziskom; po ťuknutí loty pozície.
// Čísla sú z derived/pozicie.json (semafor-data, rovnaký výpočet ako snapshot pre Claude).
import { SUBOR_POZICII, VSETKO, chybaSuboru, moznostiFiltra, filtruj, sucet, textUlohy, porusenia, suhrnP2, textRoka, textVynosu, klucPozicie, zvyraznene } from './vypocet.js';
import { eur, pct, cislo, datum } from '../../core/format.js';

const filter = { cast: VSETKO, uloha: VSETKO, trieda: VSETKO, lenP2: false };
const otvorene = new Set();
let vyznam = new Map();                                 // pozície, na ktoré viedol prelink z iného modulu

const znamienko = (n, f) => (n === null || n === undefined ? '—' : (n > 0 ? '+' : '') + f(n));
const triedaZisku = (n) => (n === null || n === undefined ? '' : n < 0 ? 'strata' : 'zisk');

export function vykresli({ el, data }) {
  const obal = el('div', { id: 'pozicie' }, el('h1', {}, 'Pozície'), el('p', { class: 'jemne' }, 'Načítavam pozície…'));
  if (!data.gh) {
    obal.replaceChildren(el('h1', {}, 'Pozície'), el('p', { class: 'chyba' }, 'Chýba prístup k dátam.'));
    return [obal];
  }
  data.gh.text(SUBOR_POZICII).then(JSON.parse)
    .then((d) => {
      const chyba = chybaSuboru(d);
      if (chyba) throw new Error(chyba);
      vyznam = zvyraznene(d.pozicie, data.ciel);
      if (data.ciel) Object.assign(filter, { cast: VSETKO, uloha: VSETKO, trieda: VSETKO, lenP2: false });
      zobraz(el, obal, d);
      if (vyznam.size) obal.querySelector('.zvyraznena')?.scrollIntoView({ block: 'start' });
      else if (data.ciel?.tituly) obal.querySelector('h1').after(...data.ciel.tituly.filter((t) => t.dovod).map((t) => el('p', { class: 'varovanie' }, t.dovod)));
    })
    .catch((e) => obal.replaceChildren(el('h1', {}, 'Pozície'),
      el('p', { class: 'chyba', role: 'alert' }, e.status === 404
        ? `Súbor ${SUBOR_POZICII} ešte nie je v dátach (vytvorí ho večerný import).`
        : `Pozície sa nepodarilo načítať: ${e.message || e}`)));
  return [obal];
}

function zobraz(el, obal, d) {
  const moznosti = moznostiFiltra(d.pozicie);
  const prekresli = () => zobraz(el, obal, d);
  const vyber = (kluc, nazov, hodnoty) => el('label', { class: 'pole' }, el('span', {}, nazov),
    el('select', { id: `filter-${kluc}`, value: filter[kluc], onchange: (ev) => { filter[kluc] = ev.target.value; prekresli(); } },
      el('option', { value: VSETKO }, 'všetko'),
      hodnoty.map((h) => el('option', { value: h, ...(h === filter[kluc] ? { selected: true } : {}) }, h))));

  const vybrane = filtruj(d.pozicie, filter);
  const s = sucet(vybrane);
  const p2 = suhrnP2(d, pct);
  const dni = Object.entries(d.datum_casti ?? {});

  obal.replaceChildren(
    el('h1', {}, 'Pozície'),
    el('p', { class: 'jemne', id: 'pozicie-datum' }, `Celok ${eur(d.celok)} · `, dni.map(([c, x]) => `${c} k ${datum(x)}`).join(', ')),
    p2.length
      ? el('div', { class: 'p2-suhrn', id: 'p2-suhrn' }, el('strong', {}, 'Mimo limitov politiky'),
        el('ul', {}, p2.map((t) => el('li', {}, t))),
        el('div', { class: 'jemne' }, `Prekročenie P2 ${d.p2?.prekrocenie ?? 'zastaví prílev, nespúšťa predaj'}.`))
      : null,
    el('div', { class: 'filtre' },
      vyber('cast', 'Časť', moznosti.cast),
      vyber('uloha', 'Úloha', moznosti.uloha),
      vyber('trieda', 'Trieda', moznosti.trieda),
      el('label', { class: 'zaskrtnutie' },
        el('input', { type: 'checkbox', id: 'filter-p2', checked: filter.lenP2, onchange: (ev) => { filter.lenP2 = ev.target.checked; prekresli(); } }),
        'len mimo limitov (P2, P3)')),
    el('p', { class: 'jemne', id: 'pozicie-sucet' },
      `${s.pocet} pozícií · ${eur(s.hodnota_eur)} · ${pct(s.vaha_celok)} celku · nerealizovaný zisk ${znamienko(s.zisk_eur, (n) => eur(n))}`),
    el('div', { class: 'zoznam-pozicii' }, vybrane.map((p) => karta(el, p, d, prekresli))),
    el('p', { class: 'jemne' }, 'Úloha: jeden zoznam P1 pre celý fond (politika v1.2). Zisk = hodnota − nákupná cena lotov v EUR (kurz dňa nákupu, bez poplatkov); p. a. = ročný výnos otvorených lotov vážený peniazmi, len pri priemernej držbe aspoň 1 rok. '
      + 'Pripísané akcie IBKR: nákupná cena = hodnota v deň pripísania. EIC: loty FIFO (17a).'));
}

function karta(el, p, d, prekresli) {
  const kluc = klucPozicie(p);
  const otvorena = otvorene.has(kluc);
  const prepni = () => { if (otvorena) otvorene.delete(kluc); else otvorene.add(kluc); prekresli(); };
  const p2 = porusenia(p, d, pct);
  return el('div', { class: `karta pozicia${p2.length ? ' nad-limitom' : ''}${vyznam.has(kluc) ? ' zvyraznena' : ''}`, 'data-kluc': kluc },
    el('button', { class: 'hlavicka-pozicie', onclick: prepni, 'aria-expanded': otvorena ? 'true' : 'false' },
      el('span', {}, el('strong', {}, p.ticker), ' ', el('span', { class: 'jemne' }, p.cast)),
      el('strong', {}, pct(p.vaha_celok))),
    el('div', { class: 'jemne' }, p.nazov),
    el('div', {}, textUlohy(p), el('span', { class: 'jemne' }, ` · ${p.trieda ?? '?'}`)),
    el('div', { class: 'riadok-cisel' },
      el('span', {}, eur(p.hodnota_eur), p.isin ? el('span', { class: 'jemne' }, ` · ${cislo(p.kusy, 3)} ks`) : null),
      p.isin ? el('span', { class: triedaZisku(p.nerealizovany_zisk_eur) },
        znamienko(p.nerealizovany_zisk_eur, (n) => eur(n)), ' ', el('span', { class: 'jemne' }, `(${textVynosu(p, pct)})`)) : null),
    vyznam.get(kluc) ? el('div', { class: 'varovanie' }, vyznam.get(kluc)) : null,
    p2.length ? el('div', { class: 'p2' }, p2.map((t) => el('span', { class: 'stitok zle' }, t))) : null,
    p.isin ? el('div', { class: 'jemne' }, textRoka(p, { pct, datum }), p.kusy_loty_sedia === false ? el('span', { class: 'chyba' }, ' · kusy lotov nesedia s brokerom') : null) : null,
    otvorena && p.isin ? loty(el, p) : null);
}

function loty(el, p) {
  return el('div', { class: 'loty' },
    el('table', { class: 'tabulka-lotov' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Nákup'), el('th', {}, 'Kusy'), el('th', {}, 'Cena €'), el('th', {}, 'Zisk €'), el('th', {}, '1 rok'))),
      el('tbody', {}, p.loty.map((l) => el('tr', { class: l.nad_rok ? 'nad-rok' : 'pod-rok' },
        el('td', {}, datum(l.datum_nakupu), l.typ === 'pripis_akcii' ? el('span', { class: 'jemne' }, ' pripísané') : null),
        el('td', {}, cislo(l.zostatok, 3)),
        el('td', {}, cislo(l.nakupna_cena_eur, 2)),
        el('td', { class: triedaZisku(l.zisk_eur) }, znamienko(l.zisk_eur, (n) => cislo(n, 0))),
        el('td', {}, l.nad_rok ? '✓' : datum(l.oslobodene_od)))))),
    el('p', { class: 'jemne' }, `Kusy spolu ${cislo(p.kusy, 3)} · prvý nákup ${datum(p.prvy_nakup)} · posledný ${datum(p.posledny_nakup)}`));
}
