// Obrazovka Faktory (úlohy 25b, 25c): na čo je fond citlivý, a value × quality skóre priamych akcií.
// Meria, nerozhoduje a nenavrhuje predaj.
import { SUBOR_FAKTOROV, chybaFaktorov, stlpce, preukazane, hlavne } from './vypocet.js';
import { pct, cislo, datum } from '../../core/format.js';

const NADPIS = 'Faktory';
const mesiac = (m) => (m ? `${Number(m.slice(5))}/${m.slice(0, 4)}` : '—');
const DRUHY = [['zlozenie', 'Dnešné zloženie'], ['skutocnost', 'Skutočnosť']];

export function vykresli({ el, data }) {
  const obal = el('div', { id: 'faktory' }, el('h1', {}, NADPIS), el('p', { class: 'jemne' }, 'Načítavam faktory…'));
  const chyba = (t) => obal.replaceChildren(el('h1', {}, NADPIS), el('p', { class: 'chyba', role: 'alert' }, t));
  if (!data.gh) { chyba('Chýba prístup k dátam.'); return [obal]; }
  data.gh.text(SUBOR_FAKTOROV).then(JSON.parse)
    .then((d) => {
      const ch = chybaFaktorov(d);
      if (ch) throw new Error(ch);
      const s = { druh: 'zlozenie' };
      const kresli = () => obal.replaceChildren(...obsah(el, d, s, kresli, data.prejdi));
      kresli();
      if (data.ciel?.posun) window.scrollTo(0, data.ciel.posun);
    })
    .catch((e) => chyba(e.status === 404 ? `Súbor ${SUBOR_FAKTOROV} ešte nie je v dátach (vytvorí ho ranný import).` : `Faktory sa nepodarilo načítať: ${e.message || e}`));
  return [obal];
}

export function obsah(el, d, s, kresli = () => {}, prejdi = () => {}) {
  const naPoziciu = (t) => el('button', { class: 'odkaz', type: 'button', onclick: () => prejdi('pozicie', { tituly: [{ isin: t.isin }] }) }, t.ticker);
  return [
    el('h1', {}, NADPIS),
    d.chyby?.length ? el('p', { class: 'varovanie' }, d.chyby.join('; ')) : null,
    ...(d.stav === 'ok' ? expozicie(el, d, s, kresli) : []),
    ...skore(el, d.skore, naPoziciu),
    d.stav === 'ok' ? tituly(el, d, naPoziciu) : null,
    postup(el, d),
  ].filter(Boolean);
}

const bunka = (el, b) => el('td', { class: preukazane(b) ? 'preukazane' : 'jemne', title: `t = ${cislo(b.t, 1)}` }, cislo(b.b));

function expozicie(el, d, s, kresli) {
  const rady = stlpce(d, s.druh), celok = rady.find((r) => r.id === 'celok');
  const h = hlavne(d, celok);
  const kratke = rady.filter((r) => r.stav !== 'ok');
  return [
    el('div', { class: 'prepinac', id: 'druh', role: 'group', 'aria-label': 'Z čoho sa počíta' }, DRUHY.map(([id, text]) => el('button', { type: 'button',
      class: s.druh === id ? 'zvoleny' : 'druhe', 'aria-pressed': String(s.druh === id), onclick: () => { if (s.druh !== id) { s.druh = id; kresli(); } } }, text))),
    el('div', { class: 'karta' },
      el('table', { class: 'cisla', id: 'expozicie' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Citlivosť na'), rady.map((r) => el('th', { scope: 'col' }, r.nazov)))),
        el('tbody', {},
          d.faktory.map((f) => el('tr', {}, el('td', {}, f.nazov), rady.map((r) => (r.stav === 'ok' ? bunka(el, r.bety[f.id]) : el('td', {}, '—'))))),
          el('tr', {}, el('td', {}, 'Vysvetlené (R²)'), rady.map((r) => el('td', {}, r.stav === 'ok' ? pct(r.r2, 0) : '—'))),
          el('tr', {}, el('td', {}, 'Mesiacov'), rady.map((r) => el('td', {}, String(r.mesiacov)))))),
      celok?.stav === 'ok' ? el('p', { id: 'veta' }, h.length
        ? `Popri trhu má celok preukázaný sklon: ${h.map((f) => `${f.nazov} ${cislo(f.b)}`).join(', ')}.`
        : 'Popri trhu nemá celok preukázaný sklon k žiadnemu faktoru.') : null,
      kratke.length ? el('p', { class: 'jemne' }, `${kratke.map((r) => r.nazov).join(', ')}: menej ako ${d.min_mesiacov} mesiacov, číslo by nič nehovorilo.`) : null,
      el('p', { class: 'jemne' }, 'Tučné = preukázané (|t| aspoň 2). Trh 1,00 znamená pohyb rovnaký ako svetový trh.')),
  ];
}

function skore(el, k, naPoziciu) {
  if (k.stav !== 'ok') return [el('p', { class: 'varovanie' }, 'Skóre akcií: údaje z výkazov ešte nie sú stiahnuté.')];
  return [
    el('h2', {}, 'Value × quality priamych akcií'),
    k.stare ? el('p', { class: 'varovanie' }, `Výkazy sú z ${datum(k.stiahnute)}, skóre je zastarané.`) : null,
    el('div', { class: 'karta' }, el('table', { class: 'cisla', id: 'skore' },
      el('thead', {}, el('tr', {}, ['Akcia', 'Lacnosť', 'Kvalita', 'Skóre'].map((x) => el('th', {}, x)))),
      el('tbody', {}, k.akcie.map((a) => el('tr', {}, el('td', {}, naPoziciu(a), ` ${a.cast}`),
        a.dovod ? el('td', { colspan: 3, class: 'vlavo' }, a.dovod) : [a.value_percentil, a.quality_percentil, a.skore].map((x) => el('td', {}, String(x))))))),
    el('p', { class: 'jemne' }, `0 až 100: koľko percent firiem z ${k.porovnanie} je horších. Ceny k ${datum(k.ceny_k)}.`)),
  ];
}

function tituly(el, d, naPoziciu) {
  return el('details', { class: 'karta', id: 'tituly' }, el('summary', {}, 'Expozície titulov'),
    el('div', { class: 'matica-obal' }, el('table', { class: 'cisla' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Titul'), d.faktory.map((f) => el('th', {}, f.nazov.match(/\((.+)\)/)?.[1] ?? f.nazov)), el('th', {}, 'R²'))),
      el('tbody', {}, d.tituly.map((t) => el('tr', {}, el('td', {}, naPoziciu(t)),
        t.stav === 'ok' ? [...d.faktory.map((f) => bunka(el, t.bety[f.id])), el('td', {}, pct(t.r2, 0))]
          : el('td', { colspan: d.faktory.length + 1, class: 'vlavo' }, `len ${t.mesiacov} mesiacov`)))))));
}

function postup(el, d) {
  const c = d.kontrola;
  return el('details', { class: 'karta' }, el('summary', {}, 'Ako sa to počíta'),
    d.stav === 'ok' ? [
      el('p', { class: 'jemne' }, `Mesačná regresia výnosu v EUR nad €STR na faktory Fama-French (vyspelé trhy, Kenneth French Data Library, posledný mesiac ${mesiac(d.zdroj.posledny_mesiac)}).`),
      el('p', { class: 'jemne' }, 'Dnešné zloženie: ako by sa dnešné váhy správali od 9/2021. Skutočnosť: naozajstný výnos fondu (TWR) s váhami, aké vtedy mal.'),
      c?.stav === 'ok' ? el('p', { class: 'jemne' }, `Kontrola: ${c.nazov} má trh ${cislo(c.bety.trh.b)} a R² ${pct(c.r2, 0)}. Do jednotky chýba preto, že Xetra zatvára pred americkou burzou; všetky čísla to mierne znižuje.`) : null] : null,
    el('p', { class: 'jemne' }, 'Skóre: lacnosť je EBITDA/EV, kvalita (hrubý zisk + voľný peňažný tok)/aktíva. Finančné firmy sa porovnávajú len medzi sebou, podľa zisku k trhovej hodnote a k vlastnému imaniu.'),
    el('p', { class: 'jemne' }, 'Je to opis minulosti a dnešných cien, nie dôvod na nákup ani predaj.'));
}
