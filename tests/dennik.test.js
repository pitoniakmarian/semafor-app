// Denník a demo (úlohy 41a, 41b, 41e, 41f, 41g, 41h): zápisy, verzie, údaje formulára z politiky, zápis len ako nový súbor.
// Bez dát: politika je vymyslená, tickery sú zástupné.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../app/modules/dennik/model.js';
import { klient } from '../app/core/github.js';
import { vykresli } from '../app/modules/dennik/obrazovka.js';

const POLICY = {
  P1_ulohy: { zoznam: { Jadro: { kde: ['EIC'], test: 'široký index' }, Naklon: { kde: ['EIC', 'IBKR'], test: 'menuje náklon' },
    Kotva: { kde: ['EIC', 'IBKR'], test: 'downside capture < 0.50' },
    Tematicka_stavka: { kde: ['IBKR'], test: 'falzifikátor s dátumom', horizont_max_mesiacov: 13 } } },
  P2_limity: { akcia_max: 0.05, akcia_max_plati_pre_triedy: ['akcie'], tematicka_pozicia_max: 0.03 },
};
const T = new Date('2026-12-14T10:15:00Z');
const FORM = { typ: 'demo', cast: 'IBKR', ticker: 'akc', smer: 'kup', teza: 'Téza.', uloha: 'Kotva', horizont: '2027-06-30', benchmark: 'BMK',
  falzifikator: { metrika: 'vynos_eur', porovnanie: '<', prah: -0.2, datum: '2027-06-30', kedy: 'k_datumu' }, velkost_eur: '', isin: '', spatne: false };

test('41a: nápad má id z času, krok nápad, bez ceny a s nameraným trvaním', () => {
  const z = M.napad({ typ: 'demo', ticker: ' nvda ', smer: 'kup', veta: ' AI capex. ' }, T, 9, M.noveId(T, () => 0));
  assert.deepEqual(z, { id: '20261214-101500-aaaa', verzia: 1, vytvorene: '2026-12-14T10:15:00Z', krok: 'napad', typ: 'demo', ticker: 'NVDA', smer: 'kup', veta: 'AI capex.', trvanie_s: 9 });
  assert.equal(M.cestaZapisu(z), 'journal/entries/2026/20261214-101500-aaaa-v1.json');
  assert.deepEqual(M.kontrola(z, POLICY), []);
  assert.match(M.kontrola({ ...z, veta: '' }, POLICY).join(), /jednu vetu/);
  assert.match(M.noveId(T), /^20261214-101500-[a-z0-9]{4}$/);
});

test('41f: úlohy, ich testy a najdlhší horizont sú z politiky podľa časti fondu', () => {
  assert.deepEqual(M.ulohy(POLICY, 'IBKR').map((u) => u.kluc), ['Naklon', 'Kotva', 'Tematicka_stavka']);
  assert.deepEqual(M.ulohy(POLICY, 'EIC').map((u) => u.nazov), ['Jadro', 'Náklon', 'Kotva']);
  assert.equal(M.ulohy(POLICY, 'IBKR').find((u) => u.kluc === 'Kotva').test, 'downside capture < 0.50');
  assert.equal(M.maxHorizont(POLICY, 'IBKR', 'Tematicka_stavka', '2026-12-14'), '2028-01-14');
  assert.equal(M.maxHorizont(POLICY, 'IBKR', 'Kotva', '2026-12-14'), null);
  assert.equal(M.maxHorizont(POLICY, 'EIC', 'Tematicka_stavka', '2026-12-14'), null); // v EIC nesmie byť
  assert.deepEqual(M.ulohy({}, 'IBKR'), []);
});

test('41f: limity P2 vo formulári sú z politiky a prepočítané na EUR voči celku', () => {
  assert.deepEqual(M.celok([{ ucet: 'a', datum: '2026-12-11', hodnota_eur: 1 }, { ucet: 'a', datum: '2026-12-12', hodnota_eur: 60000 },
    { ucet: 'b', datum: '2026-12-11', hodnota_eur: 40000 }]), { eur: 100000, datum: '2026-12-12' });
  const l = M.limityP2(POLICY, 100000, { uloha: 'Tematicka_stavka', trieda: 'ETF.akcie' });
  assert.deepEqual(l.map((x) => [x.kluc, x.eur, x.plati]), [['akcia_max', 5000, false], ['tematicka_pozicia_max', 3000, true]]);
});

test('41b, 41g: plný zápis so štruktúrovaným falzifikátorom; chýbajúce polia aj horizont nad limitom úlohy sa ohlásia', () => {
  const z = M.plny(FORM, T, 48, '20261214-101500-ab12');
  assert.equal(z.ticker, 'AKC');
  assert.equal(z.trvanie_s, 48);
  assert.equal('velkost_eur' in z, false);
  assert.deepEqual(z.falzifikator, FORM.falzifikator);
  assert.deepEqual(M.kontrola(z, POLICY), []);
  assert.match(M.kontrola({ ...z, falzifikator: { metrika: 'vynos_eur', porovnanie: '<', prah: NaN, datum: '' } }, POLICY).join(), /Falzifikátor/);
  assert.match(M.kontrola(M.plny({ ...FORM, typ: 'realny' }, T), POLICY).join(), /veľkosť v EUR/);
  assert.match(M.kontrola(M.plny({ ...FORM, uloha: 'Hedge' }, T), POLICY).join(), /úlohu z politiky/); // Hedge v1.1 zanikla
  assert.match(M.kontrola(M.plny({ ...FORM, uloha: 'Tematicka_stavka', horizont: '2028-02-01' }, T), POLICY).join(), /najneskôr 2028-01-14/);
  assert.match(M.kontrola(M.plny({ ...FORM, cast: 'EIC', uloha: 'Tematicka_stavka' }, T), POLICY).join(), /úlohu z politiky/);
  assert.equal(M.falzifikatorText(z.falzifikator), 'Výnos v EUR < −20 % k 2027-06-30');
});

test('41e: oprava je nová verzia s dôvodom a flagom, pôvodná sa nemení', () => {
  const v1 = M.plny(FORM, T, null, '20261214-101500-ab12');
  const kopia = JSON.stringify(v1);
  const v2 = M.novaVerzia(v1, 'oprava', { form: { ...FORM, teza: 'Opravená téza.' }, dovod: 'preklep' }, new Date('2026-12-15T08:00:00Z'));
  assert.equal(JSON.stringify(v1), kopia);
  assert.deepEqual([v2.verzia, v2.nahradza, v2.druh_zmeny, v2.oprava, v2.teza, v2.vytvorene],
    [2, '20261214-101500-ab12-v1', 'oprava', { dovod: 'preklep', flag: true }, 'Opravená téza.', '2026-12-15T08:00:00Z']);
  assert.equal(M.cestaZapisu(v2), 'journal/entries/2026/20261214-101500-ab12-v2.json');
  assert.deepEqual(M.kontrola(v2, POLICY, v1), []);
  assert.match(M.kontrola(M.novaVerzia(v1, 'oprava', { form: FORM, dovod: ' ' }), POLICY, v1).join(), /dôvod/);
});

test('41b: nápad sa doplní na plný zápis ako nová verzia (veta ostáva)', () => {
  const n = M.napad({ typ: 'demo', ticker: 'AKC', smer: 'kup', veta: 'Nápad.' }, T, 5, '20261214-101500-ab12');
  const v2 = M.novaVerzia(n, 'doplnenie', { form: FORM }, new Date('2026-12-14T18:00:00Z'), 40);
  assert.deepEqual([v2.krok, v2.veta, v2.druh_zmeny, v2.trvanie_s, v2.uloha], ['plny', 'Nápad.', 'doplnenie', 40, 'Kotva']);
  assert.deepEqual(M.kontrola(v2, POLICY, n), []);
});

test('41h: revízia uloží verdikt ako novú verziu; pri „ponechať“ je nový horizont povinný; oprava verdikt nesie ďalej', () => {
  const v1 = M.plny(FORM, T, null, '20261214-101500-ab12');
  const rev = M.novaVerzia(v1, 'revizia', { verdikt: { teza: 'plati', akcia: 'ponechat', novy_horizont: '2027-12-31', poznamka: '' } });
  assert.deepEqual(rev.verdikt, { teza: 'plati', akcia: 'ponechat', novy_horizont: '2027-12-31' });
  assert.deepEqual(M.kontrola(rev, POLICY, v1), []);
  assert.match(M.kontrola(M.novaVerzia(v1, 'revizia', { verdikt: { teza: 'plati', akcia: 'ponechat' } }), POLICY, v1).join(), /nový horizont/);
  const op = M.novaVerzia(rev, 'oprava', { form: FORM, dovod: 'x' });
  assert.deepEqual(op.verdikt, rev.verdikt);
  assert.equal(op.nahradza, '20261214-101500-ab12-v2');
});

test('zoznam: posledná verzia každého zápisu, najnovšie hore', () => {
  const a1 = { id: '20261213-090000-aaaa', verzia: 1 }, a2 = { id: '20261213-090000-aaaa', verzia: 2 }, b1 = { id: '20261214-090000-bbbb', verzia: 1 };
  const z = M.posledneVerzie([a2, b1, a1, { test: true }]);
  assert.deepEqual(z.map((x) => [x.posledna.id, x.posledna.verzia, x.verzie.length]), [[b1.id, 1, 1], [a1.id, 2, 2]]);
});

// ---------- zápis cez GitHub (41e) ----------
function falosnyGitHub(existujuce = new Set()) {
  const volania = [];
  const fetchFn = async (url, opt = {}) => {
    volania.push({ url, opt });
    const cesta = decodeURIComponent(new URL(url).pathname.replace('/repos/o/semafor-data/contents/', ''));
    if (opt.method === 'PUT') {
      const telo = JSON.parse(opt.body);
      if (telo.sha || existujuce.has(cesta)) return { ok: false, status: 422, json: async () => ({}) };
      existujuce.add(cesta);
      return { ok: true, status: 201, json: async () => ({ commit: { sha: 'abc' } }) };
    }
    return { ok: false, status: 404, json: async () => ({}), text: async () => '' };
  };
  return { volania, fetchFn };
}

test('41e: appka zakladá zápis len ako nový súbor (bez sha) a existujúci odmietne', async () => {
  const f = falosnyGitHub();
  const g = klient({ token: 'T', vlastnik: 'o', repo: 'semafor-data', vetva: 'test', fetchFn: f.fetchFn });
  const z = M.napad({ typ: 'demo', ticker: 'AKC', smer: 'kup', veta: 'Nápad s diakritikou: ľščťž.' }, T, 5, '20261214-101500-ab12');
  const r = await g.vytvor(M.cestaZapisu(z), JSON.stringify(z), 'dennik');
  assert.equal(r.commit, 'abc');
  const put = f.volania[0];
  assert.match(put.url, /\/contents\/journal\/entries\/2026\/20261214-101500-ab12-v1\.json$/);
  const telo = JSON.parse(put.opt.body);
  assert.equal(telo.branch, 'test');
  assert.equal('sha' in telo, false);
  assert.deepEqual(JSON.parse(Buffer.from(telo.content, 'base64').toString('utf8')), z);
  await assert.rejects(g.vytvor(M.cestaZapisu(z), JSON.stringify({ ...z, veta: 'prepis' }), 'dennik'), (e) => e.druh === 'existuje');
});

// ---------- obrazovka bez prehliadača: falošné el ----------
function falosneEl() {
  const el = (tag, attrs = {}, ...deti) => ({ tag, attrs, deti: deti.flat(Infinity).filter((d) => d != null && d !== false),
    replaceChildren(...d) { this.deti = d.flat(Infinity).filter((x) => x != null && x !== false); } });
  const najdi = (uzol, pred) => {
    if (!uzol || typeof uzol !== 'object') return null;
    if (pred(uzol)) return uzol;
    for (const d of uzol.deti ?? []) { const x = najdi(d, pred); if (x) return x; }
    return null;
  };
  const text = (uzol) => (typeof uzol === 'string' ? uzol : (uzol?.deti ?? []).map(text).join(''));
  return { el, najdi, text };
}

test('41a: obrazovka uloží nápad cez GitHub a ukáže čas uloženia', async () => {
  const { el, najdi, text } = falosneEl();
  const f = falosnyGitHub();
  const gh = klient({ token: 'T', vlastnik: 'o', repo: 'semafor-data', vetva: 'test', fetchFn: f.fetchFn });
  const [koren] = vykresli({ el, data: { gh, policy: POLICY, jadro: { subory: {} } } });
  await new Promise((r) => setTimeout(r, 10));            // načítanie zoznamu (404 = prázdny denník)
  const form = najdi(koren, (u) => u.attrs?.id === 'form-napad');
  najdi(form, (u) => u.attrs?.id === 'napad-ticker').attrs.oninput({ target: { value: 'akc' } });
  najdi(form, (u) => u.attrs?.id === 'napad-veta').attrs.oninput({ target: { value: 'Krátka veta.' } });
  form.attrs.onsubmit({ preventDefault() {} });
  await new Promise((r) => setTimeout(r, 10));
  const put = f.volania.find((v) => v.opt.method === 'PUT');
  const z = JSON.parse(Buffer.from(JSON.parse(put.opt.body).content, 'base64').toString('utf8'));
  assert.deepEqual([z.krok, z.ticker, z.veta, typeof z.trvanie_s], ['napad', 'AKC', 'Krátka veta.', 'number']);
  assert.match(text(najdi(koren, (u) => u.attrs?.id === 'dennik-sprava')), /Uložené ako nápad za \d+ s/);
});

// ---------- katalóg a predvolený benchmark (spätná väzba 16. 12. 2026) ----------
test('katalóg: tituly jadra, benchmark fondu a doterajšie zápisy; ticker ↔ ISIN oboma smermi', () => {
  const kat = M.katalog({
    instrumenty: [{ isin: 'isin-akc', nazov: 'Akcia', ticker_ibkr: 'AKC', ticker_eic: null }, { isin: 'isin-etf', nazov: 'ETF', ticker_ibkr: null, ticker_eic: 'etf' }],
    benchmark: M.benchmarkFondu({ benchmark: { isin: 'isin-bmk', nazov: 'Benchmark fondu', zdroj: 'Yahoo BMK.DE (Xetra, EUR) cez Apps Script' } }),
    zapisy: [{ ticker: 'NOVY', isin: 'isin-novy', vytvorene: '2026-12-16T06:00:00Z', benchmark: 'INY', benchmark_isin: 'isin-iny' }, { ticker: 'BEZ', vytvorene: '2026-12-16T07:00:00Z' }],
  });
  assert.deepEqual(kat.map((k) => k.ticker), ['AKC', 'BMK', 'ETF', 'INY', 'NOVY']);
  assert.equal(M.najdiTitul(kat, 'akc').isin, 'ISIN-AKC');
  assert.equal(M.najdiTitul(kat, 'isin-novy').ticker, 'NOVY');
  assert.equal(M.najdiTitul(kat, 'BEZ'), null);
  assert.deepEqual(M.benchmarkFondu({ benchmark: { ticker: 'XYZ', isin: 'i', nazov: 'n' } }), { ticker: 'XYZ', nazov: 'n', isin: 'i' });
  assert.equal(M.benchmarkFondu({}), null);
});

test('plný zápis: symbol_yahoo len ak sa líši od tickera, veľkými písmenami', () => {
  assert.equal(M.plny({ ...FORM, symbol_yahoo: 'sxr8.de' }, T).symbol_yahoo, 'SXR8.DE');
  assert.equal(M.plny({ ...FORM, symbol_yahoo: FORM.ticker.toLowerCase() }, T).symbol_yahoo, undefined);
  assert.equal(M.plny({ ...FORM, symbol_yahoo: '' }, T).symbol_yahoo, undefined);
});

test('41j: text variantu výnosu', () => {
  assert.equal(M.variantText({ variant: 'celkovy' }), 'celkový (cena + dividendy)');
  assert.equal(M.variantText({ variant: 'cenovy', variant_dovod: 'bez údajov o dividendách: titul' }), 'cenový (bez dividend): bez údajov o dividendách: titul');
  assert.equal(M.variantText(undefined), 'cenový (bez dividend)');
});

test('41g: ± prepne znamienko prahu aj bez mínusu na klávesnici', () => {
  assert.equal(M.prepniZnamienko(''), '−');
  assert.equal(M.prepniZnamienko('12,5'), '−12,5');
  assert.equal(M.prepniZnamienko('+8'), '−8');
  assert.equal(M.prepniZnamienko('−20'), '20');
  assert.equal(M.prepniZnamienko('-20'), '20');
});

// ---------- skóre intuície (41i) ----------
const INTUICIA = { pocet: 3, tituly: 2, zasahy: 2, uspesnost: 0.666667, interval: [0.207655, 0.938508], odlisitelne: false,
  priemer_nadvynos_eur: 0.02, priemer_zasah_eur: 0.08, priemer_minutie_eur: -0.1, falzifikator: { rozhodnute: 3, vyvratene: 1 },
  vyhodnotene: [{ id: 'a', ticker: 'AKC', smer: 'kup', horizont: '2027-01-10', vyhodnotene_k: '2027-01-11', nadvynos_eur: 0.08, zasah: true, opraveny: true }],
  cakaju: [{ id: 'b', ticker: 'BBB', smer: 'predaj', horizont: '2027-06-30' }],
  bez_vyhodnotenia: [{ id: 'c', ticker: 'CCC', smer: 'kup', horizont: '2027-06-30', dovod: 'benchmark sa nenašiel' }], napady_bez_plneho: 3 };

async function obrazovkaIntuicie(vysledky) {
  const { el, najdi, text } = falosneEl();
  const gh = { zoznam: async () => [], text: async (c) => { if (c === 'derived/dennik_vysledky.json' && vysledky) return JSON.stringify(vysledky); throw new Error('404'); } };
  const [koren] = vykresli({ el, data: { gh, policy: POLICY, jadro: { subory: {} } } });
  await new Promise((r) => setTimeout(r, 10));
  const tlacidlo = (napis) => najdi(koren, (u) => u.tag === 'button' && text(u) === napis);
  tlacidlo('Intuícia').attrs.onclick();
  return { koren, najdi, text, tlacidlo };
}

test('41i: záver skóre podľa intervalu', () => {
  assert.match(M.zaverIntuicie({ pocet: 0 }), /žiadny/);
  assert.match(M.zaverIntuicie(INTUICIA), /nedá odlíšiť od náhody/);
  assert.equal(M.zaverIntuicie({ pocet: 20, odlisitelne: true, interval: [0.55, 0.9] }), 'Lepšie než náhoda.');
  assert.equal(M.zaverIntuicie({ pocet: 20, odlisitelne: true, interval: [0.1, 0.4] }), 'Horšie než náhoda.');
  assert.deepEqual([1, 3, 5].map((n) => M.sklon(n, 'nápad', 'nápady', 'nápadov')), ['1 nápad', '3 nápady', '5 nápadov']);
});

test('41i: obrazovka ukáže skóre, dôvody bez vyhodnotenia a prelink na zápis', async () => {
  const o = await obrazovkaIntuicie({ zapisy: [], intuicia: INTUICIA });
  const t = o.text(o.koren);
  for (const x of [/Trafené 2 z 3 \(67 %\)/, /21 % až 94 %/, /1 z 3/, /CCC Kúpiť: benchmark sa nenašiel/, /\+8,0 %/, /opravený pred horizontom/, /BBB Predať · 30\. 6\. 2027/, /3 nápady bez plného/]) assert.match(t, x);
  o.tlacidlo('AKC').attrs.onclick();
  assert.equal(o.najdi(o.koren, (u) => u.attrs?.id === 'intuicia'), null);
  assert.match(o.text(o.koren), /Všetky/);
});

test('41i: bez vyhodnotených zápisov povie, kedy bude prvý; staré dáta bez skóre nespadnú', async () => {
  const prazdne = { ...INTUICIA, pocet: 0, zasahy: 0, uspesnost: null, interval: null, vyhodnotene: [], bez_vyhodnotenia: [] };
  assert.match((await obrazovkaIntuicie({ zapisy: [], intuicia: prazdne }).then((o) => o.text(o.koren))), /žiadny demo zápis\. Najbližší horizont je 30\. 6\. 2027/);
  assert.match((await obrazovkaIntuicie({ zapisy: [] }).then((o) => o.text(o.koren))), /zatiaľ nie je v dátach/);
});

test('nový titul pri reálnom nákupe potrebuje ISIN a triedu aktív; známy titul, demo a predaj nie', () => {
  const f = { ...FORM, typ: 'realny', velkost_eur: 1000, ticker: 'NOVY', isin: 'XX' + 'TESTTEST01' };
  const k = (x, novyTitul = true) => M.kontrola(M.plny({ ...f, ...x }, T), POLICY, null, { novyTitul }).join();
  assert.match(k({}), /triedu aktív/);
  assert.match(k({ isin: '', trieda_aktiv: 'ETF.akcie' }), /potrebuje ISIN/);
  assert.equal(k({ trieda_aktiv: 'ETF.akcie' }), '');
  assert.equal(k({}, false), '');
  assert.equal(k({ typ: 'demo' }), '');
  assert.equal(k({ smer: 'predaj' }), '');
  assert.equal(M.plny({ ...f, trieda_aktiv: 'ETF.akcie' }, T).trieda_aktiv, 'ETF.akcie');
});
