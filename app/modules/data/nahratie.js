// Nahratie EIC CSV z mobilu (úloha 45b). Čisté funkcie bez DOM a bez dát.
//
// Súbory z exportu EIC sa pred odoslaním na GitHub v zariadení zbavia čísel zmlúv: číslo zmluvy
// (10 číslic, prípona 101–109) sa nahradí interným id účtu (eic-1 … eic-4) podľa prípony
// v config/accounts.json. Rovnaké pravidlo ako semafor-data engine/importers/eic-csv.js (archivuj),
// takže v repozitári ani v histórii commitov nie je žiadne číslo zmluvy. Inak sa súbor nemení.

export const SUBORY = {
  zmluvy: 'eic_zmluvy.csv',
  pozicie: 'eic_pozicie.csv',
  transakcie: 'eic_transakcie.csv',
  vklady: 'eic_vklady.csv',
  dividendy: 'eic_dividendy.csv',
  hodnota_mesacne: 'eic_hodnota_mesacne.csv',
};
export const POVINNE = ['zmluvy', 'pozicie', 'transakcie', 'vklady'];

// Stĺpce, ktoré číta importér EIC (semafor-data nacitaj). Chýbajúci stĺpec = import by spadol.
export const STLPCE = {
  zmluvy: ['zmluva', 'stav_EUR'],
  pozicie: ['snapshot', 'zmluva', 'ticker', 'isin', 'nazov', 'pocet', 'cena', 'mena', 'hodnota_mena', 'hodnota_EUR'],
  transakcie: ['zmluva', 'datum', 'ticker', 'druh', 'pocet', 'cena', 'objem', 'mena', 'poplatok_vykonanie', 'vstupny_poplatok', 'poznamka'],
  vklady: ['zmluva', 'datum', 'suma_EUR'],
  dividendy: ['zmluva', 'datum', 'suma', 'mena'],
  hodnota_mesacne: ['datum'],
};

export const PRIECINOK = 'imports/raw/eic';
// Na rozdiel od engine sa nehľadá vnútri slova: ISIN (napr. 2 písmená + 10 číslic) sa nesmie zmeniť.
const RE_ZMLUVA = /(?<![0-9A-Za-z])\d{7}(1\d\d)(?![0-9A-Za-z])/g;
const RE_DESAT_CISLIC = /(?<![0-9A-Za-z.])\d{10,}(?![0-9A-Za-z.])/;
const RE_DATUM = /^\d{4}-\d{2}-\d{2}$/;

// ---------- CSV (rovnaké pravidlá ako semafor-data engine/core/csv.js) ----------
export function rozdelRiadok(riadok) {
  const polia = [];
  let pole = '';
  let vUvodzovkach = false;
  for (let i = 0; i < riadok.length; i++) {
    const z = riadok[i];
    if (vUvodzovkach) {
      if (z === '"' && riadok[i + 1] === '"') { pole += '"'; i++; }
      else if (z === '"') vUvodzovkach = false;
      else pole += z;
    } else if (z === '"') vUvodzovkach = true;
    else if (z === ',') { polia.push(pole); pole = ''; }
    else pole += z;
  }
  polia.push(pole);
  return polia;
}

export function citajCsv(text) {
  const riadky = String(text).replace(/^\uFEFF/, '').split(/\r?\n/).filter((r) => r.trim() !== '');
  if (!riadky.length) return { hlavicka: [], riadky: [] };
  const hlavicka = rozdelRiadok(riadky[0]);
  return {
    hlavicka,
    riadky: riadky.slice(1).map((r, n) => {
      const p = rozdelRiadok(r);
      if (p.length !== hlavicka.length) throw new Error(`riadok ${n + 2}: ${p.length} polí, hlavička má ${hlavicka.length}`);
      return Object.fromEntries(hlavicka.map((h, i) => [h, p[i]]));
    }),
  };
}

// ---------- maskovanie ----------
export function ucetPodlaPripony(ucty) {
  const mapa = new Map();
  for (const u of (ucty ?? []).filter((x) => x.broker === 'EIC')) {
    if (!u.pripona) throw new Error(`účet ${u.id}: chýba prípona zmluvy v config/accounts.json`);
    mapa.set(String(u.pripona), u.id);
  }
  return mapa;
}

// Neznáma prípona je chyba: radšej zastaviť než uložiť číslo zmluvy.
export function maskujCisla(text, ucty) {
  const mapa = ucetPodlaPripony(ucty);
  return String(text).replace(RE_ZMLUVA, (cele, pripona) => {
    const id = mapa.get(pripona);
    if (!id) throw new Error(`neznáma zmluva s príponou …${pripona}; doplň ju do config/accounts.json`);
    return id;
  });
}

// Kľúč súboru podľa názvu (eic_pozicie.csv → pozicie), null = súbor, ktorý importér nepozná.
export function klucSuboru(nazov) {
  return Object.entries(SUBORY).find(([, n]) => n === String(nazov).toLowerCase())?.[0] ?? null;
}

// Dátum exportu: najnovší „snapshot“ v eic_pozicie.csv.
export function datumExportu(pozicieText) {
  try {
    const d = citajCsv(pozicieText).riadky.map((r) => r.snapshot).filter((x) => RE_DATUM.test(x ?? '')).sort();
    return d.at(-1) ?? null;
  } catch { return null; }
}

// Celá kontrola pred odoslaním.
//   subory: [{ nazov, text }] z výberu v mobile
//   ucty: config/accounts.json → ucty
//   existujuce: názvy priečinkov v imports/raw/eic/ (RRRR-MM-DD)
//   datum: zvolený dátum priečinka (prázdne = dátum exportu z eic_pozicie.csv)
//   dnes: RRRR-MM-DD
// Vráti { datum, priecinok, chyby, varovania, vystup: [{ cesta, nazov, text, riadkov }] }.
// Pri akejkoľvek chybe je vystup prázdny: nič sa neodošle.
export function priprav({ subory = [], ucty = [], existujuce = [], datum = '', dnes }) {
  const chyby = [];
  const varovania = [];
  const idUctov = new Set((ucty ?? []).filter((u) => u.broker === 'EIC').map((u) => u.id));

  const csv = subory.filter((s) => String(s.nazov).toLowerCase().endsWith('.csv'));
  for (const s of subory.filter((x) => !csv.includes(x))) varovania.push(`${s.nazov}: nie je CSV, neodošle sa`);
  const mena = csv.map((s) => String(s.nazov).toLowerCase());
  for (const n of mena.filter((n, i) => mena.indexOf(n) !== i)) chyby.push(`${n}: vybraný dvakrát`);
  for (const k of POVINNE) if (!mena.includes(SUBORY[k])) chyby.push(`chýba povinný súbor ${SUBORY[k]}`);

  const vystup = [];
  for (const s of csv) {
    const nazov = String(s.nazov).toLowerCase();
    let text;
    try { text = maskujCisla(s.text, ucty); } catch (e) { chyby.push(`${nazov}: ${e.message}`); continue; }
    // Poistka: po maskovaní nesmie ostať žiadne 10+ miestne číslo (možné číslo zmluvy s inou príponou).
    if (RE_DESAT_CISLIC.test(text)) { chyby.push(`${nazov}: obsahuje 10-miestne číslo, ktoré nie je známa zmluva; súbor sa neodošle`); continue; }
    const kluc = klucSuboru(nazov);
    let riadkov = null;
    if (kluc) {
      try {
        const t = citajCsv(text);
        riadkov = t.riadky.length;
        const chyba = STLPCE[kluc].filter((c) => !t.hlavicka.includes(c));
        if (chyba.length) chyby.push(`${nazov}: chýbajú stĺpce ${chyba.join(', ')}`);
        if (t.hlavicka.includes('zmluva')) {
          const nezname = [...new Set(t.riadky.map((r) => r.zmluva).filter((z) => !idUctov.has(z)))];
          if (nezname.length) chyby.push(`${nazov}: neznáma zmluva ${nezname.map((z) => (/\d{5,}/.test(z) ? '(číslo)' : z || '(prázdna)')).join(', ')}`);
        }
        if (POVINNE.includes(kluc) && riadkov === 0) chyby.push(`${nazov}: bez riadkov`);
      } catch (e) { chyby.push(`${nazov}: ${e.message}`); }
    }
    vystup.push({ nazov, text, riadkov });
  }

  const zExportu = datumExportu(csv.find((s) => String(s.nazov).toLowerCase() === SUBORY.pozicie)?.text ?? '');
  const d = String(datum || zExportu || '').trim();
  if (!RE_DATUM.test(d) || Number.isNaN(Date.parse(d))) chyby.push(`dátum priečinka ${d || '(prázdny)'} nie je RRRR-MM-DD`);
  else {
    if (dnes && d > dnes) chyby.push(`dátum ${d} je v budúcnosti`);
    if (existujuce.includes(d)) chyby.push(`${PRIECINOK}/${d}/ už existuje; surové importy sa neprepisujú`);
    const najnovsi = [...existujuce].filter((x) => RE_DATUM.test(x)).sort().at(-1);
    if (najnovsi && d < najnovsi) chyby.push(`dátum ${d} je starší ako posledný import ${najnovsi}; import berie vždy najnovší priečinok`);
    if (zExportu && d !== zExportu) varovania.push(`dátum priečinka ${d} sa líši od dátumu exportu ${zExportu} v eic_pozicie.csv`);
  }

  const priecinok = `${PRIECINOK}/${d}`;
  return {
    datum: d, priecinok, chyby, varovania,
    vystup: chyby.length ? [] : vystup.sort((a, b) => a.nazov.localeCompare(b.nazov)).map((v) => ({ ...v, cesta: `${priecinok}/${v.nazov}` })),
  };
}
