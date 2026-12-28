// Obrazovka Prehľad: horný pás, graf Hodnota, graf Výkonnosť s metrikami (43f, 48b), dátum importu každého zdroja, fronta „treba urobiť“
// (úlohy 43a, 43b, 43c, 43e, 43d). Cash voči P3 a rad grafu počíta semafor-data (derived/politika.json,
// derived/prehlad_hodnota.json); appka ich len zobrazuje.
import { hornyPas, datumyImportu, fronta, spojFrontu, cashP3, sDnomKurzov } from './vypocet.js';
import { SUBOR_HODNOTY, chybaSuboru as chybaHodnoty, vykresliGraf } from './graf.js';
import { SUBOR_VYKONNOSTI, chybaSuboru as chybaVykonnosti, vykresliVykonnost } from './vykonnost.js';
import { cislo, eur, pct, datum, cas, dnes } from '../../core/format.js';

const SUBOR_SULADU = 'derived/politika.json';
const SUBOR_RYTMU = 'derived/rytmus.json';
const stavGrafu = { rad: 'celok' };
const stavVykonnosti = { rad: 'celok' };

export function vykresli({ el, data }) {
  const s = data.jadro.subory;
  const pas = hornyPas(s, data.policy ?? {});
  const behy = sDnomKurzov(data.behy, s.kurzy);
  const importy = datumyImportu(behy);
  const ulohy = fronta(behy, dnes());

  const dlazdica = (id, nazov, hodnota, pod, trieda = '') =>
    el('div', { class: `dlazdica ${trieda}`, id }, el('span', { class: 'jemne' }, nazov), el('strong', {}, hodnota), pod ? el('span', { class: 'jemne' }, pod) : null);

  // 43c: cash voči pásmu P3 z engine (derived/politika.json); kým súbor nie je, z jadra v appke so značkou.
  const cashDlazdica = (c, zdroj) => (c ? dlazdica('cash-p3', 'Cash (P3)', pct(c.podiel),
    `pásmo ${pct(c.min, 0)}–${pct(c.max, 0)} · ${c.v_pasme ? 'v pásme' : c.nad_pasmom ? 'nad pásmom' : 'pod pásmom'}${zdroj === 'appka' ? ' · predbežne' : ''}`,
    c.v_pasme ? '' : 'mimo') : el('span', {}));
  const cashObal = el('div', { class: 'obal-dlazdice' }, cashDlazdica(cashP3(null, pas), 'appka'));
  const grafObal = el('div', { class: 'karta graf-karta', id: 'graf-hodnota' }, el('p', { class: 'jemne' }, 'Načítavam graf…'));
  // 43d + 50a, 50d: vlastné upozornenia hneď, upozornenia modulu Rytmus po načítaní.
  const frontaObal = el('div', { id: 'fronta-obal' }, ...vykresliFrontu(el, ulohy, data.gh ? 'Načítavam ďalšie upozornenia…' : null));
  const vykonnostObal = el('div', { class: 'karta graf-karta', id: 'graf-vykonnost' }, el('p', { class: 'jemne' }, 'Načítavam výkonnosť…'));
  if (data.gh) {
    data.gh.text(SUBOR_RYTMU).then(JSON.parse)
      .then((d) => {
        if (d.verzia !== 1) throw new Error('neznáma verzia súboru');
        frontaObal.replaceChildren(...vykresliFrontu(el, spojFrontu(ulohy, d), `Upozornenia sú k ${datum(d.dnes)}.`));
      })
      .catch((e) => frontaObal.replaceChildren(...vykresliFrontu(el, ulohy, e.status === 404
        ? 'Ďalšie upozornenia pribudnú po najbližšom importe.' : `Ďalšie upozornenia sa nepodarilo načítať: ${e.message || e}`)));
    data.gh.text(SUBOR_SULADU).then(JSON.parse)
      .then((d) => { const c = cashP3(d, pas); if (c.zdroj === 'engine') cashObal.replaceChildren(cashDlazdica(c, 'engine')); })
      .catch(() => { /* ostáva predbežná dlaždica z jadra */ });
    data.gh.text(SUBOR_HODNOTY).then(JSON.parse)
      .then((d) => { const ch = chybaHodnoty(d); if (ch) throw new Error(ch); vykresliGraf(el, grafObal, d, { eur, datum }, stavGrafu); })
      .catch((e) => grafObal.replaceChildren(el('p', { class: 'jemne' }, e.status === 404
        ? `Graf Hodnota: súbor ${SUBOR_HODNOTY} ešte nie je v dátach (vytvorí ho večerný import).`
        : `Graf Hodnota sa nepodarilo načítať: ${e.message || e}`)));
    data.gh.text(SUBOR_VYKONNOSTI).then(JSON.parse)
      .then((d) => { const ch = chybaVykonnosti(d); if (ch) throw new Error(ch); vykresliVykonnost(el, vykonnostObal, d, { cislo, pct, datum }, stavVykonnosti); })
      .catch((e) => vykonnostObal.replaceChildren(el('p', { class: 'jemne' }, e.status === 404
        ? `Výkonnosť: súbor ${SUBOR_VYKONNOSTI} ešte nie je v dátach (vytvorí ho večerný import).`
        : `Výkonnosť sa nepodarilo načítať: ${e.message || e}`)));
  } else {
    grafObal.replaceChildren(el('p', { class: 'jemne' }, 'Graf Hodnota: chýba prístup k dátam.'));
    vykonnostObal.replaceChildren(el('p', { class: 'jemne' }, 'Výkonnosť: chýba prístup k dátam.'));
  }

  return [
    el('div', { class: 'horny-pas' },
      dlazdica('nav-celok', 'Celok', eur(pas.celok), pas.rozne_dni ? 'časti k rôznym dňom' : datum(Object.values(pas.datum_casti)[0])),
      ...Object.entries(pas.casti).sort().map(([c, v]) =>
        dlazdica(`nav-${c.toLowerCase()}`, c, eur(v), `${pct(pas.celok ? v / pas.celok : null)} · k ${datum(pas.datum_casti[c])}`)),
      cashObal,
      dlazdica('semafor', 'Semafor', '—', 'od fázy 3')),
    el('p', { id: 'kontrola-uctov', class: pas.sedi ? 'ok jemne' : 'chyba' },
      pas.sedi ? `✓ Súčet účtov sedí so stavom u brokera (${pas.kontrola_uctov.length} účtov, ${eur(pas.stav_uctov_spolu, 2)}).`
        : `✗ Súčet účtov nesedí so stavom u brokera: ${pas.kontrola_uctov.filter((u) => !u.sedi).map((u) => `${u.ucet} (${u.rozdiel_eur === null ? 'chýba stav účtu' : `rozdiel ${eur(u.rozdiel_eur, 2)}`})`).join(', ') || 'chýbajú dáta'}.`),

    el('h2', {}, 'Hodnota'),
    grafObal,

    el('h2', {}, 'Výkonnosť'),
    vykonnostObal,

    el('h2', {}, 'Treba urobiť'),
    frontaObal,

    el('h2', {}, 'Posledný import'),
    el('table', { id: 'datumy-importu' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Zdroj'), el('th', {}, 'Dáta k'), el('th', {}, 'Posledný beh'))),
      el('tbody', {}, importy.map((r) => el('tr', { 'data-zdroj': r.zdroj },
        el('td', {}, r.nazov, r.vysledok && r.vysledok !== 'ok' ? el('span', { class: 'chyba' }, ' ✗') : null),
        el('td', {}, datum(r.datum_dat)),
        el('td', {}, cas(r.posledny_beh)))))),
  ];
}

export function vykresliFrontu(el, ulohy, poznamka = null) {
  return [
    ulohy.length
      ? el('ul', { class: 'fronta', id: 'fronta' }, ulohy.map((u) => el('li', { class: u.zavaznost, 'data-druh': u.druh },
        el('strong', {}, u.text),
        u.detail ? el('div', { class: 'jemne' }, u.detail) : null,
        el('div', {}, u.akcia, u.odkaz ? [' ', el('a', { href: u.odkaz, target: '_blank', rel: 'noopener' }, 'Beh v Actions')] : null))))
      : el('p', { id: 'fronta', class: 'jemne' }, 'Nič. Importy sú čerstvé a posledný beh bez chyby.'),
    poznamka ? el('p', { class: 'jemne' }, poznamka) : null,
  ].filter(Boolean);
}
