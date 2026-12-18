// Mapovanie inštrumentov (úloha 45c): config/instruments.json v semafor-data. Čisté funkcie bez DOM a bez dát.
//
// Pravidlá kontroly sú tie isté ako vo večernom behu (semafor-data engine/core/model.js, overConfigInstrumentov),
// plus úloha z P1 politiky. Symboly zdrojov cien sem nepatria: spravujú sa v hárku Ceny Google tabuľky.

import { ulohy, nazovUlohy } from '../dennik/model.js';

export const SUBOR = 'config/instruments.json';
export const TRIEDY_AKTIV = ['akcie', 'ETF.akcie', 'dlhopisy', 'ETF.dlhopisy', 'cash', 'ETF.cash'];
export const POLIA = ['isin', 'nazov', 'mena', 'trieda_aktiv', 'ticker_eic', 'ticker_ibkr', 'uloha'];
export const MENY = ['EUR', 'USD', 'GBP', 'CHF', 'CZK'];
const RE_ISIN = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;

const text = (v) => typeof v === 'string' && v.trim() !== '';

// Časti fondu, v ktorých titul je: podľa tickerov brokerov.
export const casti = (i) => [i.ticker_eic ? 'EIC' : null, i.ticker_ibkr ? 'IBKR' : null].filter(Boolean);

// Úlohy, ktoré titul smie mať: v každej časti, kde je, musí byť úloha povolená (P1, pole kde).
export function povoleneUlohy(policy, i) {
  const c = casti(i);
  const vsetky = Object.keys(policy?.P1_ulohy?.zoznam ?? {}).map((kluc) => ({ kluc, nazov: nazovUlohy(kluc) }));
  return c.length ? vsetky.filter((u) => c.every((x) => ulohy(policy, x).some((y) => y.kluc === u.kluc))) : vsetky;
}

export function overZaznam(i, policy) {
  const ch = [];
  const kde = i.isin || '(bez ISIN)';
  if (!RE_ISIN.test(i.isin ?? '')) ch.push(`${kde}: neplatný ISIN`);
  if (!text(i.nazov)) ch.push(`${kde}: chýba názov`);
  if (!MENY.includes(i.mena)) ch.push(`${kde}: mena musí byť ${MENY.join(' / ')}`);
  if (!TRIEDY_AKTIV.includes(i.trieda_aktiv)) ch.push(`${kde}: trieda aktív musí byť ${TRIEDY_AKTIV.join(' / ')}`);
  for (const k of ['ticker_eic', 'ticker_ibkr']) if (!(i[k] === null || text(i[k]))) ch.push(`${kde}: ${k} musí byť text alebo prázdny`);
  if (!text(i.ticker_eic) && !text(i.ticker_ibkr)) ch.push(`${kde}: chýba ticker EIC aj IBKR`);
  for (const k of Object.keys(i)) if (!POLIA.includes(k)) ch.push(`${kde}: neznáme pole ${k}`);
  const zoznam = Object.keys(policy?.P1_ulohy?.zoznam ?? {});
  if (zoznam.length) {
    if (!text(i.uloha)) ch.push(`${kde}: chýba úloha P1`);
    else if (!zoznam.includes(i.uloha)) ch.push(`${kde}: úloha ${i.uloha} nie je v P1`);
    else if (!povoleneUlohy(policy, i).some((u) => u.kluc === i.uloha)) {
      ch.push(`${kde}: úloha ${nazovUlohy(i.uloha)} nesmie byť v časti ${casti(i).join(' + ')} (P1)`);
    }
  }
  return ch;
}

export function overZoznam(zoznam, policy) {
  const ch = [];
  const videne = new Set();
  for (const i of zoznam) {
    ch.push(...overZaznam(i, policy));
    if (videne.has(i.isin)) ch.push(`${i.isin}: ISIN je v zozname dvakrát`);
    videne.add(i.isin);
  }
  return ch;
}

// Formulár → záznam: orezané texty, ISIN a tickery veľkými, prázdny ticker = null, poradie polí ako v configu.
export function zFormulara(f) {
  const t = (v) => String(v ?? '').trim();
  const tick = (v) => (t(v) ? t(v).toUpperCase() : null);
  const z = { isin: t(f.isin).toUpperCase(), nazov: t(f.nazov), mena: t(f.mena).toUpperCase(), trieda_aktiv: t(f.trieda_aktiv),
    ticker_eic: tick(f.ticker_eic), ticker_ibkr: tick(f.ticker_ibkr) };
  if (t(f.uloha)) z.uloha = t(f.uloha);
  return z;
}

// Nový alebo upravený záznam v zozname. Pôvodné poradie titulov ostáva, nový ide na koniec.
export function nahrad(zoznam, povodnyIsin, zaznam) {
  const i = zoznam.findIndex((x) => x.isin === povodnyIsin);
  return i < 0 ? [...zoznam, zaznam] : zoznam.map((x, n) => (n === i ? zaznam : x));
}

// Tituly, ktoré večerný beh hlási ako chýbajúce v configu (varovanie kontroly „tituly v config/instruments.json“).
// Text varovania: „<ISIN> (<ticker alebo názov>): chýba v config/instruments.json, …“.
export function chybajuce(behy) {
  const zdroje = [...(behy?.posledny?.zdroje ?? []), ...Object.values(behy?.zdroje ?? {})];
  const mapa = new Map();
  for (const z of zdroje) {
    for (const k of z?.kontroly ?? []) {
      if (k.nazov !== 'tituly v config/instruments.json') continue;
      for (const v of k.varovania ?? []) {
        const m = /^(\S+) \((.*)\): chýba v config\/instruments\.json/.exec(v);
        if (m && !mapa.has(m[1])) mapa.set(m[1], { isin: m[1], oznacenie: m[2], zdroj: z.zdroj });
      }
    }
  }
  return [...mapa.values()];
}

// Návrh záznamu pre chýbajúci titul: z jadra (názov, mena, tickery), trieda a úloha ostávajú na výber.
export function navrh(ch, jadroInstrumenty = []) {
  const j = jadroInstrumenty.find((i) => i.isin === ch.isin) ?? {};
  return { isin: ch.isin, nazov: j.nazov ?? '', mena: j.mena ?? '', trieda_aktiv: j.trieda_aktiv ?? '',
    ticker_eic: j.ticker_eic ?? (ch.zdroj === 'eic' && ch.oznacenie !== '?' ? ch.oznacenie : ''),
    ticker_ibkr: j.ticker_ibkr ?? (ch.zdroj === 'ibkr' && ch.oznacenie !== '?' ? ch.oznacenie : ''), uloha: '' };
}

// Zápis v rovnakom tvare ako ručne udržiavaný súbor: jeden titul na riadok, ostatné kľúče na jednom riadku.
function kompakt(v) {
  if (Array.isArray(v)) return `[${v.map(kompakt).join(', ')}]`;
  if (v && typeof v === 'object') {
    const e = Object.entries(v);
    return e.length ? `{ ${e.map(([k, x]) => `${JSON.stringify(k)}: ${kompakt(x)}`).join(', ')} }` : '{}';
  }
  return JSON.stringify(v);
}

export function serializuj(config) {
  const kluce = Object.keys(config);
  const riadky = kluce.map((k, n) => {
    const ciarka = n < kluce.length - 1 ? ',' : '';
    if (k === 'instrumenty') {
      const z = config.instrumenty;
      return z.length ? `  "instrumenty": [\n${z.map((i, m) => `    ${kompakt(i)}${m < z.length - 1 ? ',' : ''}`).join('\n')}\n  ]${ciarka}` : `  "instrumenty": []${ciarka}`;
    }
    return `  ${JSON.stringify(k)}: ${kompakt(config[k])}${ciarka}`;
  });
  return `{\n${riadky.join('\n')}\n}\n`;
}

// Riadky zmien pre správu commitu a potvrdenie: čo sa v zázname zmenilo.
export function rozdiel(stary, novy) {
  if (!stary) return [`nový titul ${novy.isin} (${novy.ticker_eic ?? novy.ticker_ibkr})`];
  return POLIA.filter((k) => (stary[k] ?? null) !== (novy[k] ?? null)).map((k) => `${k}: ${stary[k] ?? '—'} → ${novy[k] ?? '—'}`);
}
