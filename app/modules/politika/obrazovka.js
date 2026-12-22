// Obrazovka Politika (úlohy 44a–44c): panel „čo je dnes mimo pravidiel“, parametre P1–P4 a história verzií.
// Súlad a história sú z derived/politika.json (semafor-data, ten istý výpočet ako snapshot pre Claude);
// parametre z config/policy/policy_v1_1.json. Modul hlási porušenie, nerozhoduje a nenavrhuje predaj.
import { SUBOR_POLITIKY, chybaSuboru, poruseniaPodlaPravidla, parametre, pocitadlo, TEXT_STAVU, TYP_PREDAJA } from './vypocet.js';
import { pct, eur, cislo, datum } from '../../core/format.js';

export function vykresli({ el, data }) {
  const obal = el('div', { id: 'politika' }, el('h1', {}, 'Politika'), el('p', { class: 'jemne' }, 'Načítavam súlad…'));
  if (!data.gh) {
    obal.replaceChildren(el('h1', {}, 'Politika'), el('p', { class: 'chyba' }, 'Chýba prístup k dátam.'));
    return [obal];
  }
  data.gh.text(SUBOR_POLITIKY).then(JSON.parse)
    .then((d) => {
      const chyba = chybaSuboru(d);
      if (chyba) throw new Error(chyba);
      obal.replaceChildren(...obsah(el, d, data.policy));
    })
    .catch((e) => obal.replaceChildren(el('h1', {}, 'Politika'),
      el('p', { class: 'chyba', role: 'alert' }, e.status === 404
        ? `Súbor ${SUBOR_POLITIKY} ešte nie je v dátach (vytvorí ho večerný import).`
        : `Súlad sa nepodarilo načítať: ${e.message || e}`),
      ...parametreAHistoria(el, null, data.policy)));
  return [obal];
}

export function obsah(el, d, policy) {
  const skupiny = poruseniaPodlaPravidla(d);
  const dni = Object.entries(d.datum_casti ?? {});
  return [
    el('h1', {}, 'Politika'),
    el('p', { class: 'jemne', id: 'politika-verzia' },
      `Politika ${d.policy_verzia ?? '?'}${d.policy_platna_od ? `, platná od ${datum(d.policy_platna_od)}` : ''} · dáta `,
      dni.map(([c, x]) => `${c} k ${datum(x)}`).join(', ')),

    el('h2', {}, 'Čo je dnes mimo pravidiel'),
    d.porusenia.length
      ? el('ul', { class: 'fronta', id: 'panel-suladu' }, d.porusenia.map((x) => el('li', { 'data-pravidlo': x.pravidlo },
        el('strong', {}, `${x.pravidlo}: ${x.text}`),
        x.detail ? el('div', { class: 'jemne' }, x.detail) : null,
        el('div', {}, x.nasledok))))
      : el('p', { id: 'panel-suladu', class: 'ok' }, '✓ Nič. P1–P3 sú v pravidlách.'),
    el('p', { class: 'jemne' }, 'Modul hlási porušenie, nerozhoduje. Predaj ospravedlňuje iba vyvrátená téza (P4).'),

    ...pocitadloP4b(el, d.p4b),

    el('table', { id: 'stav-pravidiel' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Pravidlo'), el('th', {}, 'Stav'))),
      el('tbody', {}, skupiny.map((p) => el('tr', { 'data-pravidlo': p.id },
        el('td', {}, el('strong', {}, p.nazov), el('div', { class: 'jemne' }, p.neoverene)),
        el('td', { class: p.stav === 'mimo' ? 'varovanie' : p.stav === 'ok' ? 'ok' : 'jemne' },
          TEXT_STAVU[p.stav] ?? p.stav, p.porusenia.length ? ` (${p.porusenia.length})` : null))))),

    ...parametreAHistoria(el, d, policy),
  ];
}

// Počítadlo P4(b) (úloha 79): realizovaný zisk roka z lotov pod rok voči limitu. Číslo počíta semafor-data.
function pocitadloP4b(el, b) {
  const p = pocitadlo(b);
  if (!p) return [];
  const suma = (n) => (n === null || n === undefined ? '?' : eur(n, 2));
  return [
    el('h2', {}, `Realizovaný zisk ${b.rok} (P4)`),
    el('div', { class: p.stav === 'nad' ? 'karta pocitadlo nad' : 'karta pocitadlo', id: 'pocitadlo-p4b' },
      p.stav === 'chyba'
        ? el('p', { class: 'chyba' }, `Súčet sa nedá určiť: ${b.chyby.join('; ')}.`)
        : [
          el('div', { class: 'riadok-cisel' },
            el('strong', { class: 'velke' }, eur(b.zisk_pod_rok_eur, 2)),
            el('span', { class: 'jemne' }, `limit ${eur(b.limit_eur)}`)),
          el('div', { class: 'merac', role: 'img', 'aria-label': `Vyčerpané ${cislo(p.podiel * 100, 0)} % limitu` },
            el('span', { style: `width: ${p.sirka}%` })),
          el('div', {}, p.stav === 'nad' ? `Limit prekročený o ${eur(b.zisk_pod_rok_eur - b.limit_eur, 2)}.` : `Do limitu zostáva ${eur(b.zostava_eur, 2)}.`),
        ],
      el('p', { class: 'jemne' }, 'Zisk z lotov držaných menej ako rok, FIFO, bez poplatkov. Straty sa neodpočítavajú, loty nad rok sa nerátajú.'),
      el('table', {},
        el('thead', {}, el('tr', {}, el('th', {}, 'Časť'), el('th', {}, 'Zisk < 1 rok'), el('th', {}, 'Strata < 1 rok'), el('th', {}, 'Nad rok'))),
        el('tbody', {}, Object.entries(b.casti).map(([c, x]) => el('tr', { 'data-cast': c },
          el('td', {}, c, el('div', { class: 'jemne' }, `k ${datum(b.datum_casti[c])}`)),
          el('td', {}, suma(x.zisk_pod_rok_eur)), el('td', {}, suma(x.strata_pod_rok_eur)), el('td', {}, suma(x.vysledok_nad_rok_eur)))))),
      b.predaje.length ? el('details', {},
        el('summary', {}, `Predaje v roku ${b.rok} (${b.predaje.length})`),
        el('div', { class: 'loty' }, el('table', { class: 'tabulka-lotov' },
          el('thead', {}, el('tr', {}, el('th', {}, 'Predaj'), el('th', {}, 'Titul'), el('th', {}, 'Nákup'), el('th', {}, 'Zisk'))),
          el('tbody', {}, b.predaje.map((x) => el('tr', { class: x.nad_rok ? '' : 'pod-rok' },
            el('td', {}, datum(x.datum)),
            el('td', {}, x.ticker, el('div', { class: 'jemne' }, TYP_PREDAJA[x.typ] ?? x.typ)),
            el('td', {}, datum(x.datum_nakupu), el('div', { class: 'jemne' }, x.nad_rok ? 'nad rok' : 'pod rok')),
            el('td', {}, eur(x.zisk_eur, 2)))))))) : el('p', { class: 'jemne' }, `V roku ${b.rok} nie je v dátach žiadny predaj.`)),
  ];
}

function parametreAHistoria(el, d, policy) {
  const bloky = parametre(policy, pct);
  return [
    el('h2', {}, 'Parametre'),
    bloky.length
      ? el('div', { id: 'parametre' }, bloky.map((b) => el('details', { class: 'karta', 'data-pravidlo': b.pravidlo },
        el('summary', {}, el('strong', {}, `${b.pravidlo} `), b.nazov),
        el('table', { class: 'parametre' }, el('tbody', {}, b.riadky.map(([k, v]) => el('tr', {}, el('td', { class: 'jemne' }, k), el('td', {}, v))))))))
      : el('p', { class: 'jemne' }, 'Parametre politiky sa nepodarilo načítať.'),
    el('p', { class: 'jemne' }, 'Strojový zápis politiky (config/policy/). Plné znenie je v projekte (claude/Investicna_politika_v1.1.md); politiku mení len Marián.'),

    el('h2', {}, 'História verzií'),
    d?.historia?.length
      ? el('ul', { class: 'historia', id: 'historia-verzii' }, d.historia.map((v) => el('li', { 'data-verzia': v.verzia },
        el('strong', {}, `${v.verzia ?? '?'} · ${datum(v.platna_od)}`), ` ${v.dovod_zmeny ?? ''}`,
        v.upravy_zapisu?.length
          ? el('ul', { class: 'jemne' }, v.upravy_zapisu.map((u) => el('li', {}, `${datum(u.datum)}: ${u.popis}`)))
          : null)))
      : el('p', { class: 'jemne', id: 'historia-verzii' }, 'História verzií je v derived/politika.json (vytvorí ho večerný import).'),
  ];
}
