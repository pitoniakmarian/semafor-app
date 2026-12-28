// Prehľad, graf Hodnota (úloha 43b): hodnota a čisté vklady od začiatku dát z derived/prehlad_hodnota.json
// (semafor-data engine/modules/prehlad). Appka nič neprepočítava, len kreslí. Výkonnosť (TWR) je vo vykonnost.js.
// geometria() je čistá funkcia s testom (tests/prehlad.test.js); kreslenie je SVG bez knižníc.

export const SUBOR_HODNOTY = 'derived/prehlad_hodnota.json';
export const PODPOROVANA_VERZIA = 1;
export const RADY = {
  celok: { nazov: 'Celok', hodnota: 'celok', vklady: 'vklady_netto', rozdiel: 'rozdiel' },
  eic: { nazov: 'EIC', hodnota: 'eic', vklady: 'vklady_netto_eic', rozdiel: 'rozdiel_eic' },
  ibkr: { nazov: 'IBKR', hodnota: 'ibkr', vklady: 'vklady_netto_ibkr', rozdiel: 'rozdiel_ibkr' },
};

export function chybaSuboru(d) {
  if (!d || typeof d !== 'object') return 'Súbor hodnoty je prázdny alebo nečitateľný.';
  if (d.verzia !== PODPOROVANA_VERZIA) return `Nepodporovaná verzia súboru hodnoty (${d.verzia ?? '?'}); appka pozná verziu ${PODPOROVANA_VERZIA}.`;
  if (!Array.isArray(d.body) || !d.body.length) return 'Súbor hodnoty nemá body.';
  return null;
}

const ms = (d) => Date.parse(d + 'T00:00:00Z');

// Pekný krok osi (1, 2, 5 × 10^n), aby mala os 3–6 čiarok.
export function krokOsi(max, ciarok = 4) {
  if (!(max > 0)) return 1;
  const hruby = max / ciarok;
  const r = 10 ** Math.floor(Math.log10(hruby));
  return [1, 2, 5, 10].map((k) => k * r).find((k) => k >= hruby);
}

// Body → súradnice. Null hodnota preruší čiaru (nový úsek), nekreslí sa ako nula.
export function geometria(body, rad = 'celok', { sirka = 640, vyska = 240, okraj = { l: 48, r: 12, h: 10, d: 24 } } = {}) {
  const r = RADY[rad];
  const t0 = ms(body[0].datum), t1 = ms(body.at(-1).datum);
  const hodnoty = body.flatMap((b) => [b[r.hodnota], b[r.vklady]]).filter((x) => x !== null && x !== undefined);
  const krok = krokOsi(Math.max(...hodnoty, 0));
  const ymax = Math.max(krok, Math.ceil(Math.max(...hodnoty, 0) / krok) * krok);
  const x = (d) => okraj.l + (t1 === t0 ? 0 : ((ms(d) - t0) / (t1 - t0)) * (sirka - okraj.l - okraj.r));
  const y = (v) => okraj.h + (1 - v / ymax) * (vyska - okraj.h - okraj.d);
  const cesta = (kluc) => {
    let d = '', pero = false;
    for (const b of body) {
      const v = b[kluc];
      if (v === null || v === undefined) { pero = false; continue; }
      d += `${pero ? 'L' : 'M'}${x(b.datum).toFixed(1)},${y(v).toFixed(1)}`;
      pero = true;
    }
    return d;
  };
  const osY = [];
  for (let v = 0; v <= ymax + 1e-9; v += krok) osY.push({ v, y: y(v) });
  const roky = [];
  for (let rr = +body[0].datum.slice(0, 4) + 1; rr <= +body.at(-1).datum.slice(0, 4); rr++) roky.push({ rok: rr, x: x(`${rr}-01-01`) });
  return {
    sirka, vyska, okraj, ymax,
    hodnota: cesta(r.hodnota), vklady: cesta(r.vklady),
    osY, roky,
    body: body.map((b) => ({ ...b, x: x(b.datum), yh: b[r.hodnota] == null ? null : y(b[r.hodnota]), yv: b[r.vklady] == null ? null : y(b[r.vklady]) })),
  };
}

// Stĺpce rozdielu (hodnota − čisté vklady, počíta semafor-data) v paneli pod čiarami: rovnaká os x,
// vlastná os y s nulou (záporný rozdiel ide pod nulu). Samostatný panel namiesto pravej osi: dve osi y
// v jednom poli zvádzajú čítať priesečníky čiar a stĺpcov, ktoré nič neznamenajú.
// gBody = body z geometria() (s x); hore/vyska = poloha panelu v SVG.
export function stlpce(gBody, rad = 'celok', { sirka = 640, okraj = { l: 48, r: 12 }, hore = 230, vyska = 90 } = {}) {
  const k = RADY[rad].rozdiel;
  const hodnoty = gBody.map((b) => b[k]).filter((v) => v !== null && v !== undefined);
  if (!hodnoty.length) return null;
  const max = Math.max(0, ...hodnoty), min = Math.min(0, ...hodnoty);
  const krok = krokOsi(Math.max(max, -min), 2);
  const ymax = max > 0 ? Math.ceil(max / krok) * krok : 0;
  const ymin = min < 0 ? Math.floor(min / krok) * krok : 0;
  const rozsah = ymax - ymin || 1;
  const y = (v) => hore + ((ymax - v) / rozsah) * vyska;
  const sirkaPola = sirka - okraj.l - okraj.r;
  const sirkaStlpca = Math.max(1.5, Math.min(8, sirkaPola / gBody.length - 2));
  const osY = [];
  for (let v = ymin; v <= ymax + 1e-9; v += krok) osY.push({ v, y: y(v) });
  return {
    ymin, ymax, nula: y(0), osY, sirkaStlpca,
    stlpce: gBody.filter((b) => b[k] !== null && b[k] !== undefined).map((b) => ({
      datum: b.datum, hodnota: b[k], x: b.x - sirkaStlpca / 2, y: Math.min(y(b[k]), y(0)), vyska: Math.abs(y(b[k]) - y(0)), zaporny: b[k] < 0,
    })),
  };
}

// Najbližší bod k x (pre krížik a tooltip).
export function najblizsi(body, px) {
  let best = null;
  for (const b of body) if (!best || Math.abs(b.x - px) < Math.abs(best.x - px)) best = b;
  return best;
}

const NS = 'http://www.w3.org/2000/svg';
export function s(tag, attrs = {}, ...deti) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) e.setAttribute(k, v);
  for (const d of deti.flat(Infinity)) if (d !== null && d !== undefined && d !== false) e.append(d);
  return e;
}
const kratko = (v) => (Math.abs(v) >= 1000 ? `${v < 0 ? '−' : ''}${Math.round(Math.abs(v) / 1000)} tis.` : `${v < 0 ? '−' : ''}${Math.round(Math.abs(v))}`);

// Vykreslí kartu grafu do obalu. fmt = { eur, datum }.
export function vykresliGraf(el, obal, d, fmt, stavGrafu = { rad: 'celok' }) {
  // šírka v pixeloch obrazovky, aby písmo osí ostalo čitateľné aj v mobile
  const sirka = Math.max(280, Math.round((obal.clientWidth || 360) - 24));
  const g = geometria(d.body, stavGrafu.rad, { sirka, vyska: 220, okraj: { l: 44, r: 8, h: 10, d: 22 } });
  const r = RADY[stavGrafu.rad];
  const st = stlpce(g.body, stavGrafu.rad, { sirka, okraj: g.okraj, hore: g.vyska + 18, vyska: 80 });
  const vyskaSvg = st ? g.vyska + 18 + 80 + 6 : g.vyska;
  const posledny = d.body.at(-1);
  const prekresli = (rad) => { stavGrafu.rad = rad; vykresliGraf(el, obal, d, fmt, stavGrafu); };

  const kriz = s('line', { class: 'graf-kriz', y1: g.okraj.h, y2: st ? vyskaSvg - 6 : g.vyska - g.okraj.d, visibility: 'hidden' });
  const bodH = s('circle', { class: 'graf-bod h', r: 4, visibility: 'hidden' });
  const bodV = s('circle', { class: 'graf-bod v', r: 4, visibility: 'hidden' });
  const tip = el('div', { class: 'graf-tip', hidden: true });
  const svg = s('svg', { viewBox: `0 0 ${g.sirka} ${vyskaSvg}`, class: 'graf', role: 'img',
    'aria-label': `${r.nazov}: hodnota, čisté vklady a ich rozdiel od ${fmt.datum(d.od)} do ${fmt.datum(d.do)}` },
  g.osY.map((t) => [
    s('line', { class: 'graf-mriezka', x1: g.okraj.l, x2: g.sirka - g.okraj.r, y1: t.y, y2: t.y }),
    s('text', { class: 'graf-os', x: g.okraj.l - 6, y: t.y + 4, 'text-anchor': 'end' }, kratko(t.v)),
  ]),
  g.roky.map((t) => s('text', { class: 'graf-os', x: t.x, y: g.vyska - 6, 'text-anchor': 'middle' }, String(t.rok))),
  st ? [
    s('text', { class: 'graf-os', x: g.okraj.l, y: g.vyska + 12 }, 'Rozdiel (hodnota − vklady)'),
    st.osY.map((t) => [
      s('line', { class: t.v === 0 ? 'graf-nula' : 'graf-mriezka', x1: g.okraj.l, x2: g.sirka - g.okraj.r, y1: t.y, y2: t.y }),
      s('text', { class: 'graf-os', x: g.okraj.l - 6, y: t.y + 4, 'text-anchor': 'end' }, kratko(t.v)),
    ]),
    st.stlpce.map((b) => s('rect', { class: `graf-stlpec${b.zaporny ? ' zaporny' : ''}`, x: b.x, y: b.y, width: st.sirkaStlpca, height: Math.max(b.vyska, 0.5), rx: Math.min(2, st.sirkaStlpca / 2) })),
  ] : null,
  s('path', { class: 'graf-ciara v', d: g.vklady }),
  s('path', { class: 'graf-ciara h', d: g.hodnota }),
  kriz, bodV, bodH,
  s('rect', { class: 'graf-zachyt', x: g.okraj.l, y: 0, width: g.sirka - g.okraj.l - g.okraj.r, height: g.vyska }));

  const ukaz = (ev) => {
    const box = svg.getBoundingClientRect();
    const px = ((ev.clientX - box.left) / box.width) * g.sirka;
    const b = najblizsi(g.body, px);
    if (!b) return;
    kriz.setAttribute('x1', b.x); kriz.setAttribute('x2', b.x); kriz.setAttribute('visibility', 'visible');
    for (const [c, yy] of [[bodH, b.yh], [bodV, b.yv]]) {
      if (yy === null) c.setAttribute('visibility', 'hidden');
      else { c.setAttribute('cx', b.x); c.setAttribute('cy', yy); c.setAttribute('visibility', 'visible'); }
    }
    tip.hidden = false;
    tip.replaceChildren(...[el('strong', {}, fmt.datum(b.datum)),
      el('div', {}, el('span', { class: 'znacka h' }), `Hodnota ${b[r.hodnota] == null ? '—' : fmt.eur(b[r.hodnota])}`),
      el('div', {}, el('span', { class: 'znacka v' }), `Čisté vklady ${fmt.eur(b[r.vklady])}`),
      el('div', {}, el('span', { class: 'znacka s' }), `Rozdiel ${b[r.rozdiel] == null ? '—' : fmt.eur(b[r.rozdiel])}`),
      b.poznamka ? el('div', { class: 'jemne' }, b.poznamka) : null].filter(Boolean));
    // tooltip na opačnej strane od krížika, aby neprekryl body pri ňom
    if (b.x > g.sirka / 2) { tip.style.left = `${g.okraj.l + 4}px`; tip.style.right = ''; }
    else { tip.style.right = '4px'; tip.style.left = ''; }
  };
  const skry = () => { tip.hidden = true; for (const c of [kriz, bodH, bodV]) c.setAttribute('visibility', 'hidden'); };
  svg.addEventListener('pointermove', ukaz);
  svg.addEventListener('pointerdown', ukaz);
  svg.addEventListener('pointerleave', skry);

  obal.replaceChildren(
    el('div', { class: 'graf-hlavicka' },
      el('div', { class: 'prepinac', role: 'group', 'aria-label': 'Časť fondu' }, Object.entries(RADY).map(([k, v]) =>
        el('button', { class: k === stavGrafu.rad ? 'aktivny' : 'druhe', 'data-rad': k, 'aria-pressed': k === stavGrafu.rad ? 'true' : 'false', onclick: () => prekresli(k) }, v.nazov))),
      el('div', { class: 'legenda' },
        el('span', {}, el('span', { class: 'znacka h' }), 'Hodnota'),
        el('span', {}, el('span', { class: 'znacka v' }), 'Čisté vklady'),
        st ? el('span', {}, el('span', { class: 'znacka s' }), 'Rozdiel') : null)),
    el('div', { class: 'graf-obal' }, svg, tip),
    el('p', { class: 'jemne' }, `${r.nazov} k ${fmt.datum(posledny.datum)}: ${fmt.eur(posledny[r.hodnota])}, čisté vklady ${fmt.eur(posledny[r.vklady])}. `
      + 'Body sú konce mesiacov od začiatku dát, posledný je dnešný stav. ' + (d.vykonnost_poznamka ?? '')),
    el('details', {}, el('summary', { class: 'jemne' }, 'Tabuľka'),
      el('table', { class: 'tabulka-lotov', id: 'tabulka-hodnoty' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Dátum'), el('th', {}, 'Hodnota'), el('th', {}, 'Čisté vklady'), el('th', {}, 'Rozdiel'))),
        el('tbody', {}, [...d.body].reverse().map((b) => el('tr', {},
          el('td', {}, fmt.datum(b.datum)), el('td', {}, b[r.hodnota] == null ? '—' : fmt.eur(b[r.hodnota])), el('td', {}, fmt.eur(b[r.vklady])),
          el('td', { class: b[r.rozdiel] < 0 ? 'strata' : '' }, b[r.rozdiel] == null ? '—' : fmt.eur(b[r.rozdiel]))))))));
}
