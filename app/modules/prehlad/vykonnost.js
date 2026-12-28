// Prehľad, graf Výkonnosť (úlohy 43f, 48b): TWR v EUR celku, EIC a IBKR vedľa benchmarku a rizikové metriky celku
// z derived/vykonnost.json (semafor-data engine/modules/vykonnost). Appka nič neprepočítava, len kreslí.
// bodyRadu(), geometriaVynosu() a riadkyMetrik() sú čisté funkcie s testom (tests/vykonnost.test.js).
import { krokOsi, najblizsi, s } from './graf.js';

export const SUBOR_VYKONNOSTI = 'derived/vykonnost.json';
export const PODPOROVANA_VERZIA = 1;
export const RADY = {
  celok: { nazov: 'Celok', benchmark: 'benchmark' },
  eic: { nazov: 'EIC', benchmark: 'benchmark' },
  ibkr: { nazov: 'IBKR', benchmark: 'benchmark_ibkr' },
};

export function chybaSuboru(d) {
  if (!d || typeof d !== 'object') return 'Súbor výkonnosti je prázdny alebo nečitateľný.';
  if (d.verzia !== PODPOROVANA_VERZIA) return `Nepodporovaná verzia súboru výkonnosti (${d.verzia ?? '?'}); appka pozná verziu ${PODPOROVANA_VERZIA}.`;
  if (!Array.isArray(d.body) || !d.body.length || !d.suhrn) return 'Súbor výkonnosti nemá body.';
  return null;
}

// Body časti od jej začiatku: prvý bod je deň prvého vkladu s výnosom 0 (rad časti aj benchmarku tam začína).
export function bodyRadu(d, rad = 'celok') {
  const od = d.suhrn[rad]?.od;
  if (!od) return [];
  const body = d.body.filter((b) => b.datum > od && b[rad] !== null && b[rad] !== undefined)
    .map((b) => ({ datum: b.datum, vynos: b[rad], benchmark: b[RADY[rad].benchmark] ?? null, predbezne: !!b.predbezne }));
  return [{ datum: od, vynos: 0, benchmark: 0, predbezne: false }, ...body];
}

const ms = (d) => Date.parse(d + 'T00:00:00Z');

export function geometriaVynosu(body, { sirka = 640, vyska = 220, okraj = { l: 48, r: 12, h: 10, d: 24 } } = {}) {
  const t0 = ms(body[0].datum), t1 = ms(body.at(-1).datum);
  const hodnoty = body.flatMap((b) => [b.vynos, b.benchmark]).filter((v) => v !== null);
  const max = Math.max(0, ...hodnoty), min = Math.min(0, ...hodnoty);
  const krok = krokOsi(max - min || 0.01);
  const kMax = Math.max(Math.ceil(max / krok - 1e-9), min < 0 ? 0 : 1), kMin = Math.min(Math.floor(min / krok + 1e-9), 0);
  // Spodok osi len tesne pod najnižším bodom: malý prepad na začiatku nemá zabrať celý dielik.
  const ymax = kMax * krok, ymin = min < 0 ? Math.max(kMin * krok, min - 0.04 * (max - min)) : 0;
  const x = (d) => okraj.l + (t1 === t0 ? 0 : ((ms(d) - t0) / (t1 - t0)) * (sirka - okraj.l - okraj.r));
  const y = (v) => okraj.h + ((ymax - v) / (ymax - ymin)) * (vyska - okraj.h - okraj.d);
  const cesta = (kluc) => {
    let d = '', pero = false;
    for (const b of body) {
      if (b[kluc] === null) { pero = false; continue; }
      d += `${pero ? 'L' : 'M'}${x(b.datum).toFixed(1)},${y(b[kluc]).toFixed(1)}`;
      pero = true;
    }
    return d;
  };
  const osY = [];
  for (let k = Math.ceil(ymin / krok - 1e-9); k <= kMax; k++) osY.push({ v: k * krok, y: y(k * krok) });
  // Os x: roky; pri rade kratšom ako rok mesiace.
  const osX = [];
  for (let r = +body[0].datum.slice(0, 4) + 1; r <= +body.at(-1).datum.slice(0, 4); r++) osX.push({ text: String(r), x: x(`${r}-01-01`) });
  if (!osX.length) {
    const konce = body.slice(1);
    const po = Math.ceil(konce.length / 5);
    konce.forEach((b, i) => { if (i % po === 0) osX.push({ text: `${+b.datum.slice(8)}. ${+b.datum.slice(5, 7)}.`, x: x(b.datum) }); });
  }
  return { sirka, vyska, okraj, ymin, ymax, krok, vynos: cesta('vynos'), benchmark: cesta('benchmark'), osY, osX,
    body: body.map((b) => ({ ...b, x: x(b.datum), yh: y(b.vynos), yv: b.benchmark === null ? null : y(b.benchmark) })) };
}

const METRIKY = [
  ['Výnos p. a.', 'vynos_pa', 'pct'], ['Volatilita', 'volatilita', 'pct'], ['Max. prepad', 'max_prepad', 'pct'],
  ['Sharpe', 'sharpe', 'cislo'], ['Sortino', 'sortino', 'cislo'], ['M2', 'm2', 'pct'],
];
export function riadkyMetrik(okno) {
  return okno ? METRIKY.map(([nazov, k, format]) => ({ nazov, format, celok: okno.celok[k] ?? null, benchmark: okno.benchmark[k] ?? null })) : [];
}

const znamienko = (v, fmt) => (v === null || v === undefined ? '—' : `${v > 0 ? '+' : ''}${fmt.pct(v)}`);

// Úseky benchmarku, ktoré zasahujú do obdobia od–do, orezané na toto obdobie (pre IBKR od 2026 ostane len posledný).
export function usekyBenchmarku(d, od, doDna) {
  return (d.benchmark_zlozenie ?? []).filter((u) => (!u.do || u.do >= od) && (!u.od || u.od <= doDna))
    .map((u) => ({ nazov: u.nazov, fond: u.fond ?? null, od: u.od && u.od > od ? u.od : od, do: u.do && u.do < doDna ? u.do : doDna }));
}

// Okno s vysvetlením benchmarku; zavrie ho tlačidlo, Esc alebo ťuknutie mimo.
function ukazBenchmark(el, d, fmt, { nadpis, text, od, doDna }) {
  const okno = el('dialog', { class: 'info-okno', 'aria-label': nadpis },
    el('h3', {}, nadpis),
    el('div', {}, text),
    el('ul', {}, usekyBenchmarku(d, od, doDna).map((u) => el('li', {}, el('strong', {}, u.nazov), u.fond ? ` (${u.fond})` : '',
      el('div', { class: 'jemne' }, `${fmt.datum(u.od)} – ${fmt.datum(u.do)}`)))),
    el('p', { class: 'jemne' }, 'Celok, EIC aj IBKR majú ten istý benchmark podľa pravidla P0 politiky, každá časť od svojho prvého vkladu. Výnosy sú v EUR.'),
    el('button', { class: 'druhe', onclick: () => okno.close() }, 'Zavrieť'));
  okno.addEventListener('click', (ev) => {
    const b = okno.getBoundingClientRect();
    if (ev.target === okno && (ev.clientX < b.left || ev.clientX > b.right || ev.clientY < b.top || ev.clientY > b.bottom)) okno.close();
  });
  okno.addEventListener('close', () => okno.remove());
  document.body.append(okno);
  okno.showModal();
}

// Vykreslí kartu výkonnosti do obalu. fmt = { pct, cislo, datum }.
export function vykresliVykonnost(el, obal, d, fmt, stavGrafu = { rad: 'celok' }) {
  const sirka = Math.max(280, Math.round((obal.clientWidth || 360) - 24));
  const rad = RADY[stavGrafu.rad];
  const body = bodyRadu(d, stavGrafu.rad);
  const g = geometriaVynosu(body, { sirka, okraj: { l: 44, r: 12, h: 10, d: 22 } });
  const desatiny = g.krok < 0.01 ? 1 : 0;
  const nazovBenchmarku = 'Benchmark';

  const kriz = s('line', { class: 'graf-kriz', y1: g.okraj.h, y2: g.vyska - g.okraj.d, visibility: 'hidden' });
  const bodH = s('circle', { class: 'graf-bod h', r: 4, visibility: 'hidden' });
  const bodV = s('circle', { class: 'graf-bod v', r: 4, visibility: 'hidden' });
  const tip = el('div', { class: 'graf-tip', hidden: true });
  const svg = s('svg', { viewBox: `0 0 ${g.sirka} ${g.vyska}`, class: 'graf', role: 'img',
    'aria-label': `${rad.nazov}: výkonnosť v EUR a benchmark od ${fmt.datum(body[0].datum)} do ${fmt.datum(d.do)}` },
  g.osY.map((t) => [
    s('line', { class: Math.abs(t.v) < 1e-9 ? 'graf-nula' : 'graf-mriezka', x1: g.okraj.l, x2: g.sirka - g.okraj.r, y1: t.y, y2: t.y }),
    s('text', { class: 'graf-os', x: g.okraj.l - 6, y: t.y + 4, 'text-anchor': 'end' }, fmt.pct(t.v, desatiny)),
  ]),
  g.osX.map((t) => s('text', { class: 'graf-os', x: t.x, y: g.vyska - 6, 'text-anchor': 'middle' }, t.text)),
  s('path', { class: 'graf-ciara v', d: g.benchmark }),
  s('path', { class: 'graf-ciara h', d: g.vynos }),
  kriz, bodV, bodH,
  s('rect', { class: 'graf-zachyt', x: g.okraj.l, y: 0, width: g.sirka - g.okraj.l - g.okraj.r, height: g.vyska }));

  const ukaz = (ev) => {
    const box = svg.getBoundingClientRect();
    const b = najblizsi(g.body, ((ev.clientX - box.left) / box.width) * g.sirka);
    if (!b) return;
    kriz.setAttribute('x1', b.x); kriz.setAttribute('x2', b.x); kriz.setAttribute('visibility', 'visible');
    for (const [c, yy] of [[bodH, b.yh], [bodV, b.yv]]) {
      if (yy === null) c.setAttribute('visibility', 'hidden');
      else { c.setAttribute('cx', b.x); c.setAttribute('cy', yy); c.setAttribute('visibility', 'visible'); }
    }
    tip.hidden = false;
    tip.replaceChildren(...[el('strong', {}, fmt.datum(b.datum)),
      el('div', {}, el('span', { class: 'znacka h' }), `${rad.nazov} ${znamienko(b.vynos, fmt)}`),
      el('div', {}, el('span', { class: 'znacka v' }), `${nazovBenchmarku} ${znamienko(b.benchmark, fmt)}`),
      b.predbezne ? el('div', { class: 'jemne' }, 'predbežné') : null].filter(Boolean));
    if (b.x > g.sirka / 2) { tip.style.left = `${g.okraj.l + 4}px`; tip.style.right = ''; }
    else { tip.style.right = '4px'; tip.style.left = ''; }
  };
  const skry = () => { tip.hidden = true; for (const c of [kriz, bodH, bodV]) c.setAttribute('visibility', 'hidden'); };
  svg.addEventListener('pointermove', ukaz);
  svg.addEventListener('pointerdown', ukaz);
  svg.addEventListener('pointerleave', skry);

  // Výkon benchmarku je tlačidlo s vysvetlením; staršie dáta bez zloženia ostanú obyčajným číslom.
  const vykonBenchmarku = (hodnota, info) => (d.benchmark_zlozenie?.length && hodnota !== '—'
    ? el('button', { class: 'info-hodnota', 'aria-label': `${hodnota}, čo je benchmark`, onclick: () => ukazBenchmark(el, d, fmt, info) }, hodnota) : hodnota);
  const tabulkaMetrik = (nadpis, okno) => (okno ? el('table', { class: 'tabulka-lotov metriky' },
    el('thead', {}, el('tr', {}, el('th', {}, nadpis), el('th', {}, 'Celok'), el('th', {}, nazovBenchmarku))),
    el('tbody', {}, riadkyMetrik(okno).map((r) => el('tr', { 'data-metrika': r.nazov }, el('td', {}, r.nazov),
      ...[r.celok, r.benchmark].map((v, i) => {
        const hodnota = v === null ? '—' : r.format === 'pct' ? fmt.pct(v) : fmt.cislo(v, 2);
        return el('td', {}, i === 1 && r.nazov === 'Výnos p. a.' ? vykonBenchmarku(hodnota,
          { nadpis: 'Benchmark celku', text: `Výnos ${hodnota} ročne, ${nadpis.toLowerCase()}.`, od: okno.od, doDna: okno.do }) : hodnota);
      }))))) : null);
  const m = d.metriky ?? {};
  const poslednyOkna = (m.od_zaciatku ?? m.horizont)?.do;

  obal.replaceChildren(...[
    el('div', { class: 'graf-hlavicka' },
      el('div', { class: 'prepinac', role: 'group', 'aria-label': 'Časť fondu' }, Object.entries(RADY).filter(([k]) => d.suhrn[k]).map(([k, v]) =>
        el('button', { class: k === stavGrafu.rad ? 'aktivny' : 'druhe', 'data-rad': k, 'aria-pressed': k === stavGrafu.rad ? 'true' : 'false',
          onclick: () => { stavGrafu.rad = k; vykresliVykonnost(el, obal, d, fmt, stavGrafu); } }, v.nazov))),
      el('div', { class: 'legenda' },
        el('span', {}, el('span', { class: 'znacka h' }), rad.nazov),
        el('span', {}, el('span', { class: 'znacka v' }), nazovBenchmarku))),
    el('div', { class: 'graf-obal' }, svg, tip),
    el('table', { class: 'tabulka-lotov', id: 'suhrn-vykonnosti' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Výnos v EUR'), el('th', {}, 'Spolu'), el('th', {}, 'Ročne'), el('th', {}, nazovBenchmarku))),
      el('tbody', {}, Object.entries(d.suhrn).map(([k, x]) => el('tr', { 'data-cast': k }, el('td', {}, RADY[k]?.nazov ?? k, el('div', { class: 'jemne' }, `od ${fmt.datum(x.od)}`)),
        el('td', { class: x.twr < 0 ? 'strata' : '' }, znamienko(x.twr, fmt)), el('td', {}, znamienko(x.twr_pa, fmt)), el('td', {}, vykonBenchmarku(znamienko(x.benchmark, fmt),
          { nadpis: `Benchmark: ${RADY[k]?.nazov ?? k}`, text: `Výnos ${znamienko(x.benchmark, fmt)} od ${fmt.datum(x.od)} do ${fmt.datum(d.do)}.`, od: x.od, doDna: d.do })))))),
    el('p', { class: 'jemne' }, `Časovo vážený výnos (TWR) po poplatkoch k ${fmt.datum(d.do)}; vklady a výbery ho nemenia. Benchmark beží za to isté obdobie ako časť; z čoho sa skladá, ukáže ťuknutie na jeho výnos.`
      + (d.do > d.definitivne_do ? ` Po ${fmt.datum(d.definitivne_do)} predbežné, kým nepríde ďalší export EIC.` : '')),
    tabulkaMetrik(`Posledných ${m.horizont_mesiacov} mesiacov`, m.horizont),
    tabulkaMetrik('Od začiatku', m.od_zaciatku),
    poslednyOkna ? el('p', { class: 'jemne' }, `Riziko celku z celých mesiacov do ${fmt.datum(poslednyOkna)}. Sharpe, Sortino a M2 sú nad €STR.`)
      : el('p', { class: 'jemne' }, 'Riziko celku: treba aspoň 12 celých mesiacov.'),
  ].filter(Boolean));
}
