// Obrazovka Prehľad: horný pás, dátum importu každého zdroja, fronta „treba urobiť“ (úlohy 43a, 43e, 43d).
import { hornyPas, datumyImportu, fronta } from './vypocet.js';
import { eur, pct, datum, cas, dnes } from '../../core/format.js';

export function vykresli({ el, data }) {
  const s = data.jadro.subory;
  const pas = hornyPas(s, data.policy ?? {});
  const importy = datumyImportu(data.behy);
  const ulohy = fronta(data.behy, dnes());

  const dlazdica = (id, nazov, hodnota, pod, trieda = '') =>
    el('div', { class: `dlazdica ${trieda}`, id }, el('span', { class: 'jemne' }, nazov), el('strong', {}, hodnota), pod ? el('span', { class: 'jemne' }, pod) : null);

  return [
    el('div', { class: 'horny-pas' },
      dlazdica('nav-celok', 'Celok', eur(pas.celok), pas.rozne_dni ? 'časti k rôznym dňom' : datum(Object.values(pas.datum_casti)[0])),
      ...Object.entries(pas.casti).sort().map(([c, v]) =>
        dlazdica(`nav-${c.toLowerCase()}`, c, eur(v), `${pct(pas.celok ? v / pas.celok : null)} · k ${datum(pas.datum_casti[c])}`)),
      pas.cash ? dlazdica('cash-p3', 'Cash (P3)', pct(pas.cash.podiel),
        `pásmo ${pct(pas.cash.min, 0)}–${pct(pas.cash.max, 0)} · ${pas.cash.v_pasme ? 'v pásme' : 'mimo pásma'}`, pas.cash.v_pasme ? '' : 'mimo') : null,
      dlazdica('semafor', 'Semafor', '—', 'od fázy 3')),
    el('p', { id: 'kontrola-uctov', class: pas.sedi ? 'ok jemne' : 'chyba' },
      pas.sedi ? `✓ Súčet účtov sedí so stavom u brokera (${pas.kontrola_uctov.length} účtov, ${eur(pas.stav_uctov_spolu, 2)}).`
        : `✗ Súčet účtov nesedí so stavom u brokera: ${pas.kontrola_uctov.filter((u) => !u.sedi).map((u) => u.ucet).join(', ') || 'chýba stav účtu'}.`),

    el('h2', {}, 'Treba urobiť'),
    ulohy.length
      ? el('ul', { class: 'fronta', id: 'fronta' }, ulohy.map((u) => el('li', { class: u.zavaznost, 'data-druh': u.druh },
        el('strong', {}, u.text),
        u.detail ? el('div', { class: 'jemne' }, u.detail) : null,
        el('div', {}, u.akcia, u.odkaz ? [' ', el('a', { href: u.odkaz, target: '_blank', rel: 'noopener' }, 'Beh v Actions')] : null))))
      : el('p', { id: 'fronta', class: 'jemne' }, 'Nič. Importy sú čerstvé a posledný beh bez chyby.'),

    el('h2', {}, 'Posledný import'),
    el('table', { id: 'datumy-importu' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Zdroj'), el('th', {}, 'Dáta k'), el('th', {}, 'Posledný beh'))),
      el('tbody', {}, importy.map((r) => el('tr', { 'data-zdroj': r.zdroj },
        el('td', {}, r.nazov, r.vysledok && r.vysledok !== 'ok' ? el('span', { class: 'chyba' }, ' ✗') : null),
        el('td', {}, datum(r.datum_dat)),
        el('td', {}, cas(r.posledny_beh)))))),
  ];
}
