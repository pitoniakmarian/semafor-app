// Obrazovka Dáta a importy: stav importov a chyby (úlohy 45a, 45d).
import { stavZdrojov } from './vypocet.js';
import { datum, cas } from '../../core/format.js';

export function vykresli({ el, data }) {
  const riadky = stavZdrojov(data.behy);
  const p = data.behy.posledny;
  return [
    el('h1', {}, 'Dáta a importy'),
    p ? el('p', { class: p.vysledok === 'ok' ? 'ok' : 'chyba', id: 'posledny-beh' },
      `Posledný večerný beh: ${cas(p.cas)} — ${p.vysledok === 'ok' ? 'bez chyby' : 'chyba'}`,
      p.beh?.url ? [' (', el('a', { href: p.beh.url, target: '_blank', rel: 'noopener' }, 'beh v Actions'), ')'] : null)
      : el('p', { class: 'jemne' }, 'Záznam posledného behu (imports/runs/posledny.json) zatiaľ nie je; zobrazené sú posledné záznamy zdrojov.'),
    p?.chyba_behu ? el('p', { class: 'chyba', role: 'alert' }, `Chyba behu: ${p.chyba_behu}`) : null,
    ...riadky.map((r) => el('section', { class: 'karta zdroj', 'data-zdroj': r.zdroj },
      el('h2', {}, r.nazov, ' ', el('span', { class: `stitok ${r.vysledok === 'ok' ? 'ok' : 'zle'}` }, r.vysledok === 'ok' ? 'OK' : r.vysledok ?? '?')),
      el('p', { class: 'jemne' }, `Dáta k ${datum(r.datum_dat)} · posledný beh ${cas(r.posledny_beh)}`,
        r.odkaz ? [' · ', el('a', { href: r.odkaz, target: '_blank', rel: 'noopener' }, 'Actions')] : null),
      r.zaznam && r.zaznam.cas !== r.posledny_beh
        ? el('p', { class: 'jemne' }, `Posledné nové dáta alebo chyba: ${cas(r.zaznam.cas)} (${r.zaznam.vysledok})`) : null,
      r.chyby.length ? el('ul', { class: 'chyby', role: 'alert' }, r.chyby.map((t) => el('li', { class: 'chyba' }, t))) : null,
      r.kontroly.length ? el('ul', { class: 'kontroly' }, r.kontroly.map((k) => el('li', {},
        el('span', { class: k.ok ? 'ok' : 'chyba' }, k.ok ? '✓ ' : '✗ '), k.nazov,
        el('span', { class: 'jemne' }, ` (${k.riadkov ?? '?'} riadkov)`),
        k.varovania.length ? el('ul', {}, k.varovania.map((v) => el('li', { class: 'varovanie' }, v))) : null)))
        : el('p', { class: 'jemne' }, 'Bez kontrol.'))),
    el('h2', {}, 'Súbory jadra'),
    el('p', { class: 'jemne' }, `Posledná zmena jadra: ${cas(data.jadro.zmena?.datum)}${data.jadro.zmena ? ` (${data.jadro.zmena.sprava})` : ''}`),
    el('table', { id: 'subory-jadra' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Súbor'), el('th', {}, 'Záznamy'))),
      el('tbody', {}, data.jadro.prehlad.map((s) => el('tr', {},
        el('td', {}, `${s.nazov}.json`),
        el('td', { class: s.chyba ? 'chyba' : '' }, s.chyba ? s.chyba : String(s.zaznamy)))))),
  ];
}
