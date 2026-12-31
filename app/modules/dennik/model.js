// Denník a demo: zápisy, verzie a údaje formulára. Čisté funkcie bez DOM (testy: tests/dennik.test.js).
// Formát zápisu je v semafor-data journal/README.md a kontroluje ho aj engine/modules/dennik/zapis.js.
// Úlohy, ich testy, najdlhší horizont a limity P2 sa berú z config/policy/policy_v1_2.json, nie z kódu (úloha 41f).

export const SMERY = { kup: 'Kúpiť', predaj: 'Predať' };
export const TYPY = { demo: 'Demo', realny: 'Reálny' };
export const CASTI = { IBKR: 'IBKR', EIC: 'EIC' };
export const METRIKY = {
  vynos_eur: { nazov: 'Výnos v EUR', percento: true },
  vynos_mena: { nazov: 'Výnos v mene titulu', percento: true },
  nadvynos_eur: { nazov: 'Nadvýnos voči benchmarku v EUR', percento: true },
  cena: { nazov: 'Cena v mene titulu', percento: false },
};
export const POROVNANIA = ['<', '<=', '>', '>='];
export const KEDY = { k_datumu: 'k dátumu', kedykolvek: 'kedykoľvek do dátumu' };
export const TEZA = { plati: 'Téza platí', vyvratena: 'Vyvrátená', nejasne: 'Nejasné' };
export const AKCIA = { ponechat: 'Ponechať', rotovat: 'Rotovať' };

const NAZVY_ULOH = { Tematicka_stavka: 'Tematická stávka', Naklon: 'Náklon' };
export const nazovUlohy = (k) => (k ? NAZVY_ULOH[k] ?? k : '');

const RE_DATUM = /^\d{4}-\d{2}-\d{2}$/;
const p2 = (n) => String(n).padStart(2, '0');
const text = (v) => typeof v === 'string' && v.trim().length > 0;

// Čas v UTC bez milisekúnd: 2026-12-14T10:15:00Z.
export const casUtc = (t = new Date()) => t.toISOString().replace(/\.\d{3}Z$/, 'Z');

// id = čas prvej verzie v UTC + 4 náhodné znaky: 20261214-101500-ab12.
export function noveId(t = new Date(), nahoda = Math.random) {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const prip = Array.from({ length: 4 }, () => abc[Math.floor(nahoda() * abc.length) % abc.length]).join('');
  return `${t.getUTCFullYear()}${p2(t.getUTCMonth() + 1)}${p2(t.getUTCDate())}-${p2(t.getUTCHours())}${p2(t.getUTCMinutes())}${p2(t.getUTCSeconds())}-${prip}`;
}

export const cestaZapisu = (z) => `journal/entries/${z.id.slice(0, 4)}/${z.id}-v${z.verzia}.json`;

export function pridajMesiace(datum, mesiace) {
  const [r, m, d] = datum.split('-').map(Number);
  const cielM = m - 1 + mesiace;
  const rr = r + Math.floor(cielM / 12), mm = ((cielM % 12) + 12) % 12;
  const posledny = new Date(Date.UTC(rr, mm + 1, 0)).getUTCDate();
  return `${rr}-${p2(mm + 1)}-${p2(Math.min(d, posledny))}`;
}

// Úlohy pre časť fondu z politiky (v1.1: jeden zoznam P1, pole kde = časti, kde úloha smie byť):
// [{ kluc, nazov, test, horizont_max_mesiacov }].
export function ulohy(policy, cast) {
  const zoznam = policy?.P1_ulohy?.zoznam ?? {};
  return Object.entries(zoznam).filter(([, u]) => !Array.isArray(u.kde) || u.kde.includes(cast)).map(([kluc, u]) => ({ kluc, nazov: nazovUlohy(kluc), test: u.test ?? '', horizont_max_mesiacov: u.horizont_max_mesiacov ?? null }));
}

// Najneskorší horizont úlohy (RRRR-MM-DD) od dátumu, alebo null, ak politika limit nemá.
export function maxHorizont(policy, cast, uloha, od) {
  const u = ulohy(policy, cast).find((x) => x.kluc === uloha);
  return u?.horizont_max_mesiacov && RE_DATUM.test(od ?? '') ? pridajMesiace(od, u.horizont_max_mesiacov) : null;
}

// Celok fondu = posledný stav každého účtu u brokera (derived/jadro/stav_brokera.json).
export function celok(stavBrokera = []) {
  const posledny = new Map();
  for (const s of stavBrokera) if (!posledny.has(s.ucet) || s.datum > posledny.get(s.ucet)) posledny.set(s.ucet, s.datum);
  const riadky = stavBrokera.filter((s) => posledny.get(s.ucet) === s.datum);
  if (!riadky.length) return null;
  return { eur: riadky.reduce((a, s) => a + (s.hodnota_eur ?? 0), 0), datum: [...posledny.values()].sort().at(-1) };
}

// Limity P2 pre formulár (len informácia, appka nerozhoduje): [{ nazov, limit, eur }].
export function limityP2(policy, celokEur, { uloha, trieda } = {}) {
  const l = policy?.P2_limity ?? {};
  const vystup = [];
  if (l.akcia_max != null) vystup.push({ kluc: 'akcia_max', nazov: `Priama akcia (${(l.akcia_max_plati_pre_triedy ?? []).join(', ') || 'akcie'})`, limit: l.akcia_max, plati: trieda ? (l.akcia_max_plati_pre_triedy ?? []).includes(trieda) : null });
  if (l.tematicka_pozicia_max != null) vystup.push({ kluc: 'tematicka_pozicia_max', nazov: 'Tematická pozícia', limit: l.tematicka_pozicia_max, plati: uloha ? uloha === 'Tematicka_stavka' : null });
  return vystup.map((x) => ({ ...x, eur: celokEur ? celokEur * x.limit : null }));
}

// ---------- zápisy ----------
export function napad({ typ, ticker, smer, veta }, t = new Date(), trvanie_s = null, id = noveId(t)) {
  const z = { id, verzia: 1, vytvorene: casUtc(t), krok: 'napad', typ, ticker: String(ticker ?? '').trim().toUpperCase(), smer, veta: String(veta ?? '').trim() };
  if (trvanie_s != null) z.trvanie_s = trvanie_s;
  return z;
}

// Polia plného zápisu z formulára (prázdne voliteľné polia vynechá).
const POLIA_PLNEHO = ['typ', 'cast', 'ticker', 'isin', 'smer', 'teza', 'falzifikator', 'horizont', 'benchmark', 'benchmark_isin',
  'symbol_yahoo', 'trieda_aktiv', 'uloha', 'velkost_eur', 'riziko_poistene', 'koniec_poistenia', 'spatne', 'datum_nakupu'];

// Trieda aktív nového titulu; podľa nej ho ranný import po nákupe založí v config/instruments.json.
export const TRIEDY = { akcie: 'Akcia', 'ETF.akcie': 'ETF akcie', 'ETF.dlhopisy': 'ETF dlhopisy', 'ETF.cash': 'ETF cash (overnight)', dlhopisy: 'Dlhopis', cash: 'Hotovosť' };

export function polia(form) {
  const z = {};
  for (const k of POLIA_PLNEHO) {
    let v = form[k];
    if (typeof v === 'string') v = v.trim();
    if (v === '' || v === null || v === undefined || v === false) continue;
    z[k] = v;
  }
  if (z.ticker) z.ticker = z.ticker.toUpperCase();
  if (z.isin) z.isin = z.isin.toUpperCase();
  if (z.benchmark_isin) z.benchmark_isin = z.benchmark_isin.toUpperCase();
  if (z.symbol_yahoo) z.symbol_yahoo = z.symbol_yahoo.toUpperCase();
  if (z.symbol_yahoo && z.symbol_yahoo === z.ticker) delete z.symbol_yahoo;
  if (z.typ !== 'realny') delete z.velkost_eur;
  if (z.uloha !== 'Hedge') { delete z.riziko_poistene; delete z.koniec_poistenia; }
  if (!z.spatne) delete z.datum_nakupu;
  return z;
}

export function plny(form, t = new Date(), trvanie_s = null, id = noveId(t)) {
  const z = { id, verzia: 1, vytvorene: casUtc(t), krok: 'plny', ...polia(form) };
  if (trvanie_s != null) z.trvanie_s = trvanie_s;
  return poradie(z);
}

// Nová verzia (41e, 41h): doplnenie nápadu, oprava s dôvodom a flagom, alebo revízia s verdiktom.
export function novaVerzia(predosla, druh, { form = null, dovod = null, verdikt = null } = {}, t = new Date(), trvanie_s = null) {
  const zaklad = { ...predosla };
  for (const k of ['nahradza', 'druh_zmeny', 'oprava', 'trvanie_s']) delete zaklad[k];
  let z = { ...zaklad };
  if (form) {
    for (const k of POLIA_PLNEHO) delete z[k];
    for (const k of ['veta']) if (druh === 'doplnenie') z[k] = predosla[k];
    z = { ...z, ...polia(form) };
  }
  z.verzia = predosla.verzia + 1;
  z.vytvorene = casUtc(t);
  z.nahradza = `${predosla.id}-v${predosla.verzia}`;
  z.druh_zmeny = druh;
  if (druh === 'doplnenie') z.krok = 'plny';
  if (druh === 'oprava') z.oprava = { dovod: String(dovod ?? '').trim(), flag: true };
  if (druh === 'revizia') {
    z.verdikt = Object.fromEntries(Object.entries(verdikt ?? {}).filter(([, v]) => v !== '' && v != null));
  }
  if (trvanie_s != null) z.trvanie_s = trvanie_s;
  return poradie(z);
}

const PORADIE = ['id', 'verzia', 'vytvorene', 'krok', 'typ', 'cast', 'ticker', 'isin', 'smer', 'veta', 'teza', 'falzifikator', 'horizont',
  'benchmark', 'benchmark_isin', 'symbol_yahoo', 'trieda_aktiv', 'uloha', 'velkost_eur', 'riziko_poistene', 'koniec_poistenia', 'spatne', 'datum_nakupu', 'trvanie_s',
  'nahradza', 'druh_zmeny', 'oprava', 'verdikt'];
function poradie(z) {
  const o = {};
  for (const k of PORADIE) if (z[k] !== undefined) o[k] = z[k];
  for (const k of Object.keys(z)) if (!(k in o)) o[k] = z[k];
  return o;
}

// Kontrola pred uložením (tie isté pravidlá ako v semafor-data; jadro ich overí znova). Vráti zoznam chýb.
export function kontrola(z, policy, predosla = null, { novyTitul = false } = {}) {
  const ch = [];
  if (!text(z.ticker)) ch.push('Chýba ticker.');
  if (!SMERY[z.smer]) ch.push('Vyber smer.');
  if (!TYPY[z.typ]) ch.push('Vyber reálny alebo demo.');
  if (z.krok === 'napad' && !text(z.veta)) ch.push('Nápad potrebuje jednu vetu.');
  if (z.krok === 'plny') {
    if (!CASTI[z.cast]) ch.push('Vyber časť fondu (IBKR alebo EIC).');
    if (!text(z.teza)) ch.push('Chýba téza.');
    const f = z.falzifikator ?? {};
    if (!METRIKY[f.metrika] || !POROVNANIA.includes(f.porovnanie) || typeof f.prah !== 'number' || !Number.isFinite(f.prah) || !RE_DATUM.test(f.datum ?? ''))
      ch.push('Falzifikátor potrebuje metriku, porovnanie, prah a dátum.');
    if (!RE_DATUM.test(z.horizont ?? '')) ch.push('Chýba horizont (dátum).');
    if (!text(z.benchmark)) ch.push('Chýba benchmark.');
    if (!ulohy(policy, z.cast).some((u) => u.kluc === z.uloha)) ch.push('Vyber úlohu z politiky.');
    if (z.typ === 'realny' && !(z.velkost_eur > 0)) ch.push('Reálny zápis potrebuje veľkosť v EUR.');
    if (novyTitul && z.typ === 'realny' && z.smer === 'kup' && (z.verzia === 1 || z.druh_zmeny !== 'revizia')) {
      if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(z.isin ?? '')) ch.push('Nový titul potrebuje ISIN.');
      if (!TRIEDY[z.trieda_aktiv]) ch.push('Nový titul potrebuje triedu aktív.');
    }
    if (z.uloha === 'Hedge' && (!text(z.riziko_poistene) || !text(z.koniec_poistenia))) ch.push('Hedge: čo poisťuje a do kedy.');
    if (z.spatne && !RE_DATUM.test(z.datum_nakupu ?? '')) ch.push('Spätný zápis potrebuje dátum nákupu.');
    const max = maxHorizont(policy, z.cast, z.uloha, z.spatne ? z.datum_nakupu : String(z.vytvorene ?? '').slice(0, 10));
    if (max && z.horizont > max) ch.push(`${nazovUlohy(z.uloha)}: horizont najneskôr ${max}.`);
    if (max && f.datum > max) ch.push(`${nazovUlohy(z.uloha)}: dátum falzifikátora najneskôr ${max}.`);
  }
  if (z.verzia > 1) {
    if (!predosla || z.nahradza !== `${predosla.id}-v${predosla.verzia}`) ch.push('Verzia nenadväzuje na predchádzajúcu.');
    if (z.druh_zmeny === 'oprava' && !text(z.oprava?.dovod)) ch.push('Oprava potrebuje dôvod.');
    if (z.druh_zmeny === 'revizia') {
      if (!TEZA[z.verdikt?.teza] || !AKCIA[z.verdikt?.akcia]) ch.push('Verdikt: téza a ponechať/rotovať.');
      if (z.verdikt?.akcia === 'ponechat' && !RE_DATUM.test(z.verdikt?.novy_horizont ?? '')) ch.push('Pri „ponechať“ zadaj nový horizont.');
    }
  }
  return ch;
}

// Zo všetkých súborov denníka: posledná verzia každého id a počet verzií, najnovšie hore.
export function posledneVerzie(zapisy) {
  const m = new Map();
  for (const z of zapisy) {
    if (!z?.id || !Number.isInteger(z.verzia)) continue;
    const x = m.get(z.id);
    if (!x) m.set(z.id, { posledna: z, verzie: [z] });
    else { x.verzie.push(z); if (z.verzia > x.posledna.verzia) x.posledna = z; }
  }
  return [...m.values()].map((x) => ({ ...x, verzie: x.verzie.sort((a, b) => a.verzia - b.verzia) }))
    .sort((a, b) => b.posledna.id.localeCompare(a.posledna.id));
}

// Falzifikátor ako veta: „Výnos v EUR < −20 % k 2027-06-30“ (formát dátumu rieši obrazovka).
export function falzifikatorText(f, datum = (d) => d) {
  if (!f || typeof f !== 'object') return '';
  const m = METRIKY[f.metrika];
  const prah = m?.percento ? `${String(Math.round(f.prah * 1000) / 10).replace('.', ',').replace('-', '−')} %` : String(f.prah).replace('.', ',');
  return `${m?.nazov ?? f.metrika} ${f.porovnanie} ${prah} ${f.kedy === 'kedykolvek' ? 'kedykoľvek do' : 'k'} ${datum(f.datum)}`;
}

// Tlačidlo ± pri prahu: číselná klávesnica mobilu nemusí mať mínus. Prázdne pole dostane samotné mínus, číslo sa dopíše.
export const prepniZnamienko = (hodnota) => {
  const h = String(hodnota ?? '').trim();
  return /^[-−]/.test(h) ? h.slice(1).trim() : `−${h.replace(/^\+/, '')}`;
};

export const STAV_FALZIFIKATORA = {
  bez_vstupu: 'čaká na vstupnú cenu',
  bez_dat: 'chýbajú dáta k dátumu',
  priebezne: 'priebežne',
  splneny: 'SPLNENÝ: téza vyvrátená',
  nesplneny: 'nesplnený',
};

// ---------- katalóg titulov pre našepkávanie (spätná väzba 16. 12. 2026) ----------
// Zdroje: tituly jadra (derived/jadro/instrumenty.json), benchmark fondu (config/ceny.json) a tituly z doterajších zápisov.
// Nový titul zadaný raz s ISIN sa tak ponúkne pri ďalšom zápise. Vráti [{ ticker, nazov, isin }] bez duplicít podľa tickera.
export function katalog({ instrumenty = [], benchmark = null, zapisy = [] } = {}) {
  const m = new Map();
  const pridaj = (ticker, nazov, isin) => {
    const t = String(ticker ?? '').trim().toUpperCase();
    if (!t || m.has(t)) return;
    m.set(t, { ticker: t, nazov: nazov ?? '', isin: isin ? String(isin).toUpperCase() : null });
  };
  for (const i of instrumenty) for (const t of [i.ticker_ibkr, i.ticker_eic]) pridaj(t, i.nazov, i.isin);
  if (benchmark?.isin) pridaj(benchmark.ticker, benchmark.nazov, benchmark.isin);
  for (const z of [...zapisy].sort((a, b) => String(b.vytvorene).localeCompare(String(a.vytvorene)))) {
    if (z.isin) pridaj(z.ticker, z.nazov ?? '', z.isin);
    if (z.benchmark_isin) pridaj(z.benchmark, '', z.benchmark_isin);
  }
  return [...m.values()].sort((a, b) => a.ticker.localeCompare(b.ticker));
}

// Dohľadanie v katalógu podľa tickera alebo ISIN (bez rozdielu veľkosti písmen). null = nenájdené.
export function najdiTitul(kat, hodnota) {
  const h = String(hodnota ?? '').trim().toUpperCase();
  if (!h) return null;
  return kat.find((k) => k.ticker === h) ?? kat.find((k) => k.isin === h) ?? null;
}

// Benchmark fondu z config/ceny.json (ticker v hárku cien je symbol Yahoo, napr. „FCRN.DE“ → „FCRN“).
export function benchmarkFondu(cenyConfig) {
  const b = cenyConfig?.benchmark;
  if (!b?.isin) return null;
  const sym = /Yahoo\s+([A-Z0-9]+)(?:\.[A-Z]+)?/.exec(b.zdroj ?? '')?.[1] ?? null;
  return { ticker: b.ticker ?? sym ?? b.isin, nazov: b.nazov ?? '', isin: b.isin };
}

// Variant výnosu zápisu (41j, zásada 67): celkový = cena + hrubé dividendy bez reinvestovania.
export function variantText(vynos) {
  if (vynos?.variant === 'celkovy') return 'celkový (cena + dividendy)';
  return `cenový (bez dividend)${vynos?.variant_dovod ? `: ${vynos.variant_dovod}` : ''}`;
}

// ---------- skóre intuície (41i): vety nad poľom `intuicia` z derived/dennik_vysledky.json ----------
export function sklon(n, jeden, dva, vela) { return `${n} ${n === 1 ? jeden : n >= 2 && n <= 4 ? dva : vela}`; }

// Čo sa z úspešnosti dá povedať; interval je 95 % Wilsonov z enginu.
export function zaverIntuicie(i) {
  if (!i?.pocet) return 'Zatiaľ nie je vyhodnotený žiadny demo zápis.';
  if (!i.odlisitelne) return 'Zatiaľ sa to nedá odlíšiť od náhody.';
  return i.interval[0] > 0.5 ? 'Lepšie než náhoda.' : 'Horšie než náhoda.';
}
