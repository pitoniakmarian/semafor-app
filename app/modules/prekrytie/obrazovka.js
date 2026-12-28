// Obrazovka Prekrytie (úlohy 51a–51c): čo sa vo fonde prekrýva a či je to pomenované, pod tým korelačná matica.
// Hlási, nerozhoduje a nenavrhuje predaj.
import { SUBOR_PREKRYTIA, chybaPrekrytia, vyrez, farba, nadPrahom, najvacsieFirmy, okna, rozsah, mesiac } from './vypocet.js';
import { pct, cislo, datum } from '../../core/format.js';

const NADPIS = 'Prekrytie';
const odkaz = (el, text, onclick) => el('button', { class: 'odkaz', type: 'button', onclick }, text);

export function vykresli({ el, data }) {
  const obal = el('div', { id: 'prekrytie' }, el('h1', {}, NADPIS), el('p', { class: 'jemne' }, 'Načítavam prekrytia…'));
  const chyba = (t) => obal.replaceChildren(el('h1', {}, NADPIS), el('p', { class: 'chyba', role: 'alert' }, t));
  if (!data.gh) { chyba('Chýba prístup k dátam.'); return [obal]; }
  data.gh.text(SUBOR_PREKRYTIA).then(JSON.parse)
    .then((d) => {
      const ch = chybaPrekrytia(d);
      if (ch) throw new Error(ch);
      const s = { likvidita: false, vybrana: null, koniec: null };
      const kresli = () => obal.replaceChildren(...obsah(el, d, s, kresli, data.prejdi));
      kresli();
      if (data.ciel?.posun) window.scrollTo(0, data.ciel.posun);
    })
    .catch((e) => chyba(e.status === 404 ? `Súbor ${SUBOR_PREKRYTIA} ešte nie je v dátach (vytvorí ho ranný import).` : `Prekrytia sa nepodarilo načítať: ${e.message || e}`));
  return [obal];
}

export function obsah(el, d, s, kresli = () => {}, prejdi = () => {}) {
  const naPoziciu = (t) => odkaz(el, t.ticker, () => prejdi('pozicie', { tituly: [{ isin: t.isin }] }));
  return [
    el('h1', {}, NADPIS),
    d.rozpisy_uplne ? null : el('p', { class: 'varovanie', id: 'rozpisy-chybaju' },
      `Rozpis zloženia chýba alebo je starý: ${d.etf.filter((e) => !e.rozpis_k || e.stary).map((e) => e.ticker).join(', ')}. Podiel firiem cez ETF je dolný odhad.`),
    d.chyby?.length ? el('p', { class: 'chyba' }, d.chyby.join('; ')) : null,
    d.prekrytia.length ? null : el('p', {}, 'Žiadne prekrytie.'),
    ...d.prekrytia.map((p) => karta(el, d, p, naPoziciu)),
    ...matica(el, d, s, kresli, naPoziciu),
    firmy(el, d),
    zlozenie(el, d),
    el('details', { class: 'karta' }, el('summary', {}, 'Ako sa to počíta'),
      el('p', { class: 'jemne' }, `Mesačné výnosy v EUR od ${d.okno.od} do ${d.okno.do}, vždy len spoločné mesiace oboch titulov; pod ${d.min_mesiacov} mesiacov sa korelácia neukazuje.`),
      el('p', { class: 'jemne' }, `Zhluk sú tituly s priemernou vzájomnou koreláciou aspoň ${cislo(d.prah)}, čo je hranica z testu Náklonu v politike. Tituly s úlohou Likvidita sa do prekrytí nerátajú.`),
      el('p', { class: 'jemne' }, 'Podiel firmy cez ETF je hodnota ETF krát váha firmy v poslednom rozpise iShares. Minulá korelácia nie je prognóza a prekrytie nie je dôvod na predaj.')),
  ].filter(Boolean);
}

function karta(el, d, p, naPoziciu) {
  const vaha = (isin) => d.tituly.find((t) => t.isin === isin)?.vaha;
  const nadpis = p.zapis?.nazov ?? (p.druh === 'firma' ? `${p.tituly.map((t) => t.ticker).join(', ')} aj cez ETF` : 'Hýbu sa spolu');
  const f = p.druh === 'firma' ? d.firmy.find((x) => x.priame.some((y) => y.isin === p.tituly[0].isin)) : null;
  return el('div', { class: `karta prekrytie${p.zapis ? '' : ' otvorene'}`, 'data-druh': p.druh },
    el('div', { class: 'hlavicka-prekrytia' }, el('h2', {}, nadpis), el('strong', {}, pct(p.vaha))),
    p.druh === 'firma'
      ? el('p', {}, 'Priamo ', p.tituly.flatMap((t, i) => [i ? ', ' : '', naPoziciu(t)]), ` ${pct(p.priamo)}, cez ETF ${pct(p.cez_etf)}`,
        f ? ` (${f.etf.filter((e) => e.eur / d.celok >= 0.0005).map((e) => `${e.ticker} ${pct(e.eur / d.celok)}`).join(', ')})` : '', '.')
      : [el('ul', { class: 'tituly-prekrytia' }, p.tituly.map((t) => el('li', {}, naPoziciu(t), ` ${pct(vaha(t.isin))}`))),
        el('p', { class: 'jemne' }, p.druh === 'zhluk'
          ? `Priemerná korelácia ${cislo(p.korelacia_priemer)}, najnižšia ${cislo(p.korelacia_min)}.`
          : `Korelácia ${cislo(p.korelacia)} z ${p.mesiacov} mesiacov.`)],
    p.zapis
      ? el('p', { class: 'jemne' }, `${p.zapis.rozhodnutie === 'odstranit' ? 'Na odstránenie' : 'Vedomé prekrytie'} od ${datum(p.zapis.datum)}: ${p.zapis.dovod}`)
      : el('p', { class: 'varovanie' }, 'Nepomenované v denníku.'));
}

// Prepínač celé obdobie / kĺzavé okno. Posuvník ostáva na mieste, prekresľuje sa len telo pod ním (inak by sa ťahanie prerušilo).
function matica(el, d, s, kresli, naPoziciu) {
  const o = okna(d);
  if (!o.length) s.koniec = null;
  const vOkne = s.koniec !== null && s.koniec !== undefined;
  const telo = el('div', { id: 'matica-telo' }, teloMatice(el, d, s, () => prekresli(), naPoziciu));
  const popis = el('span', { id: 'okno-popis', 'aria-live': 'polite' }, vOkne ? popisOkna(o[s.koniec]) : '');
  const prekresli = () => {
    telo.replaceChildren(...teloMatice(el, d, s, prekresli, naPoziciu));
    if (vOkne) popis.replaceChildren(popisOkna(o[s.koniec]));
  };
  const volba = (koniec, text) => {
    const zvolene = vOkne === (koniec !== null);
    return el('button', { type: 'button', class: zvolene ? 'zvoleny' : 'druhe', 'aria-pressed': String(zvolene), onclick: () => { if (!zvolene) { s.koniec = koniec; kresli(); } } }, text);
  };
  return [
    el('h2', {}, 'Korelácia mesačných výnosov'),
    o.length ? el('div', { class: 'prepinac', id: 'obdobie', role: 'group', 'aria-label': 'Obdobie korelácie' },
      volba(null, `Od začiatku (${mesiac(d.okno.od)})`), volba(o.length - 1, `Okno ${d.korelacie_okna.mesiacov} mesiacov`)) : null,
    vOkne ? el('label', { class: 'okno-posun' }, popis,
      el('input', { type: 'range', min: 0, max: o.length - 1, step: 1, value: s.koniec, 'aria-label': 'Koniec okna',
        oninput: (ev) => { s.koniec = Number(ev.target.value); ev.target.setAttribute('aria-valuetext', popisOkna(o[s.koniec])); prekresli(); } })) : null,
    telo,
  ];
}

const popisOkna = (o) => `${mesiac(o.od)} až ${mesiac(o.do)}`;

function teloMatice(el, d, s, prekresli, naPoziciu) {
  const koniec = s.koniec ?? null;
  const riadky = vyrez(d, s.likvidita, koniec);
  const v = s.vybrana;
  const bunka = v ? riadky.find((r) => r.titul.isin === v[0])?.bunky.find((b) => b.titul.isin === v[1]) : null;
  const cez = bunka && koniec !== null ? rozsah(d, v[0], v[1]) : null;
  const veta = bunka
    ? `${riadky.find((r) => r.titul.isin === v[0]).titul.ticker} a ${bunka.titul.ticker}: ${bunka.r === null ? 'málo spoločných mesiacov' : cislo(bunka.r)} (${bunka.n} mesiacov)`
      + (cez ? `. Vo všetkých oknách od ${cislo(cez.min.r)} (koniec ${mesiac(cez.min.do)}) do ${cislo(cez.max.r)} (koniec ${mesiac(cez.max.do)})` : '')
    : 'Ťukni na číslo: ukáže dvojicu a počet mesiacov.';
  return [
    el('div', { class: 'matica-obal' }, el('table', { id: 'matica' },
      el('thead', {}, el('tr', {}, el('th', {}), riadky.map((r) => el('th', { scope: 'col' }, el('span', {}, r.titul.ticker))))),
      el('tbody', {}, riadky.map((r) => el('tr', {},
        el('th', { scope: 'row' }, naPoziciu(r.titul)),
        r.bunky.map((b) => (b.titul.isin === r.titul.isin ? el('td', { class: 'sam' }, '')
          : el('td', { class: [nadPrahom(d, b) ? 'nad' : '', v && v[0] === r.titul.isin && v[1] === b.titul.isin ? 'vybrana' : ''].join(' ').trim(), style: `background: ${farba(b.r)}` },
            el('button', { type: 'button', 'aria-label': `${r.titul.ticker} a ${b.titul.ticker}: ${cislo(b.r)}`, title: `${r.titul.ticker} a ${b.titul.ticker}, ${b.n} mesiacov`,
              onclick: () => { s.vybrana = [r.titul.isin, b.titul.isin]; prekresli(); } }, cislo(b.r)))))))))),
    el('p', { class: 'jemne', id: 'dvojica', 'aria-live': 'polite' }, veta),
    el('p', { class: 'jemne' }, `Tučné = aspoň ${cislo(d.prah)}. Modrá: hýbu sa spolu, oranžová: proti sebe.${koniec === null ? '' : ' Zhluky hore sú z celého obdobia, okno ich nemení.'}`),
    el('label', { class: 'zaskrtnutie' }, el('input', { type: 'checkbox', checked: s.likvidita, onchange: (ev) => { s.likvidita = ev.target.checked; prekresli(); } }), 'aj Likvidita'),
  ];
}

function firmy(el, d) {
  const dni = [...new Set(d.etf.map((e) => e.rozpis_k).filter(Boolean))].sort();
  return el('details', { class: 'karta', id: 'firmy' }, el('summary', {}, 'Najväčšie firmy vrátane ETF'),
    el('table', { class: 'cisla' }, el('thead', {}, el('tr', {}, ['Firma', 'Priamo', 'Cez ETF', 'Spolu'].map((x) => el('th', {}, x)))),
      el('tbody', {}, najvacsieFirmy(d).map((f) => el('tr', {}, el('td', {}, f.nazov),
        el('td', {}, f.priamo ? pct(f.priamo) : '—'), el('td', {}, pct(f.cez_etf)), el('td', {}, pct(f.spolu)))))),
    el('p', { class: 'jemne' }, `Podiel na celku fondu. Rozpisy iShares k ${dni.map(datum).join(', ') || '—'}. Limit 5 % platí pri nákupe priamej akcie, expozícia len cez ETF limit nemá (P2).`));
}

function zlozenie(el, d) {
  const r = (d.spolocne_zlozenie ?? []).filter((x) => x.podiel >= 0.05);
  return r.length ? el('details', { class: 'karta', id: 'zlozenie' }, el('summary', {}, 'Spoločné zloženie ETF'),
    el('table', { class: 'cisla' }, el('tbody', {}, r.map((x) => el('tr', {}, el('td', {}, `${x.a} a ${x.b}`), el('td', {}, pct(x.podiel, 0)))))),
    el('p', { class: 'jemne' }, 'Akú časť portfólia majú dva ETF rovnakú (súčet menších z oboch váh každej firmy).')) : null;
}
