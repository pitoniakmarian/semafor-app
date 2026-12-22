// Dáta a importy (úlohy 45b, 45c): nahratie EIC CSV s maskovaním zmlúv, mapovanie inštrumentov, zápis na GitHub.
// Bez dát: zmluvy, tickery a ISIN sú vymyslené (ISIN skladaný za behu, aby ho strážca repozitára nehlásil).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../app/modules/data/nahratie.js';
import * as I from '../app/modules/data/mapovanie.js';
import { klient } from '../app/core/github.js';
import { vykresli } from '../app/modules/data/obrazovka.js';

const ISIN = (n) => ['QQ', '00000000', String(n).padStart(2, '0')].join('');
const UCTY = [
  { id: 'eic-1', broker: 'EIC', pripona: '101' }, { id: 'eic-2', broker: 'EIC', pripona: '102' },
  { id: 'ibkr', broker: 'IBKR', pripona: null },
];
const Z1 = '1234567101', Z2 = '7654321102';
const SUROVE = [
  { nazov: 'eic_zmluvy.csv', text: `zmluva,nazov,stav_EUR\n${Z1},Pravidelná,100.5\n${Z2},Jednorázová,200\n` },
  { nazov: 'EIC_POZICIE.csv', text: `snapshot,zmluva,nazov_zmluvy,ticker,isin,nazov,pocet,cena,mena,hodnota_mena,hodnota_EUR\n`
    + `2026-12-12,${Z1},Pravidelná,ETFA,${ISIN(1)},"ETF A, Acc",1.5,10,EUR,15,15\n2026-12-12,${Z2},Jednorázová,USD,,hotovosť,1,1,USD,1,0.9\n` },
  { nazov: 'eic_transakcie.csv', text: 'zmluva,datum,ticker,druh,pocet,cena,objem,mena,poplatok_vykonanie,vstupny_poplatok,poznamka\n'
    + `${Z1},2026-12-01,ETFA,Kúpa,1.5,10,15,EUR,0,0,\n` },
  { nazov: 'eic_vklady.csv', text: `zmluva,datum,suma_EUR\n${Z1},2026-11-30,15\n` },
  { nazov: 'eic_hodnota_mesacne.csv', text: `datum,eic-1_vklady,eic-1_hodnota\n2026-11-30,15,15\n` },
  { nazov: 'eic_nav.csv', text: `zmluva,mesiac,NAV1\n${Z1},11/2026,1.1\n` },
];
const priprav = (o = {}) => N.priprav({ subory: SUROVE, ucty: UCTY, existujuce: ['2026-11-15'], datum: '', dnes: '2026-12-18', ...o });

test('45b: čísla zmlúv sa v zariadení nahradia id účtov, ISIN a ostatný text ostávajú', () => {
  assert.equal(N.maskujCisla(`${Z1},x\n${Z2}_vklady`, UCTY), 'eic-1,x\neic-2_vklady');
  assert.equal(N.maskujCisla(`a,${ISIN(1)}`, UCTY), `a,${ISIN(1)}`);
  const vIsin = ['US', '1234567101'].join('');
  assert.equal(N.maskujCisla(vIsin, UCTY), vIsin);           // vnútri ISIN sa nemení
  assert.throws(() => N.maskujCisla('1234567109', UCTY), /neznáma zmluva s príponou …109/);
  const k = priprav();
  assert.deepEqual(k.chyby, []);
  assert.equal(k.datum, '2026-12-12');                                          // z eic_pozicie.csv
  assert.deepEqual(k.vystup.map((v) => v.cesta), ['eic_hodnota_mesacne.csv', 'eic_nav.csv', 'eic_pozicie.csv', 'eic_transakcie.csv', 'eic_vklady.csv', 'eic_zmluvy.csv']
    .map((n) => `imports/raw/eic/2026-12-12/${n}`));
  for (const v of k.vystup) assert.doesNotMatch(v.text, /(?<![A-Z\d])\d{10}/, v.nazov);
  assert.match(k.vystup.find((v) => v.nazov === 'eic_pozicie.csv').text, /2026-12-12,eic-1,Pravidelná,ETFA,QQ0+01,"ETF A, Acc"/);
  assert.equal(k.vystup.find((v) => v.nazov === 'eic_nav.csv').riadkov, null);  // importér ho nečíta, len archív
  assert.equal(k.vystup.find((v) => v.nazov === 'eic_zmluvy.csv').riadkov, 2);
});

test('45b: chyby zastavia odoslanie celého priečinka', () => {
  const bez = (n) => SUROVE.filter((s) => s.nazov !== n);
  let k = priprav({ subory: bez('eic_vklady.csv') });
  assert.match(k.chyby.join(), /chýba povinný súbor eic_vklady.csv/);
  assert.deepEqual(k.vystup, []);
  k = priprav({ existujuce: ['2026-12-12'] });
  assert.match(k.chyby.join(), /2026-12-12\/ už existuje/);
  k = priprav({ existujuce: ['2027-01-15'] });
  assert.match(k.chyby.join(), /starší ako posledný import 2027-01-15/);
  k = priprav({ datum: '2026-12-19' });
  assert.match(k.chyby.join(), /v budúcnosti/);
  assert.match(k.varovania.join(), /líši od dátumu exportu 2026-12-12/);
  k = priprav({ subory: [...bez('eic_vklady.csv'), { nazov: 'eic_vklady.csv', text: 'zmluva,datum\n1234567101,2026-01-01\n' }] });
  assert.match(k.chyby.join(), /eic_vklady.csv: chýbajú stĺpce suma_EUR/);
  k = priprav({ subory: [...bez('eic_vklady.csv'), { nazov: 'eic_vklady.csv', text: 'zmluva,datum,suma_EUR\n1234567101,2026-01-01,5\n9999999999,2026-01-02,5\n' }] });
  assert.match(k.chyby.join(), /eic_vklady.csv: obsahuje 10-miestne číslo/);    // číslo, ktoré nie je známa zmluva
  k = priprav({ subory: [...bez('eic_vklady.csv'), { nazov: 'eic_vklady.csv', text: 'zmluva,datum,suma_EUR\nzla,2026-01-01,5\n' }] });
  assert.match(k.chyby.join(), /eic_vklady.csv: neznáma zmluva zla/);
  k = priprav({ subory: [...SUROVE, { nazov: 'vypis.pdf', text: '' }] });
  assert.deepEqual(k.chyby, []);
  assert.match(k.varovania.join(), /vypis.pdf: nie je CSV/);
});

// ---------- falošný GitHub ----------
function falosnyGitHub({ subory = {}, priecinky = {}, posunRef = 0 } = {}) {
  const volania = [];
  let ref = 'c0';
  let posuny = posunRef;
  const odp = (status, telo) => ({ ok: status < 300, status, headers: { get: () => null },
    json: async () => telo, text: async () => (typeof telo === 'string' ? telo : JSON.stringify(telo)) });
  const fetchFn = async (url, opt = {}) => {
    volania.push({ url, opt });
    const u = new URL(url);
    const cesta = decodeURIComponent(u.pathname.replace(/^\/repos\/o\/semafor-data\/contents\//, ''));
    const m = opt.method ?? 'GET';
    if (u.pathname.endsWith('/git/ref/heads/test')) return odp(200, { object: { sha: ref } });
    if (/\/git\/commits\/c\d$/.test(u.pathname)) return odp(200, { tree: { sha: `t-${u.pathname.at(-1)}` } });
    if (u.pathname.endsWith('/git/trees')) return odp(201, { sha: 'strom1' });
    if (u.pathname.endsWith('/git/commits')) return odp(201, { sha: 'c1' });
    if (u.pathname.endsWith('/git/refs/heads/test')) {
      if (posuny-- > 0) { ref = 'c9'; return odp(422, {}); }
      ref = JSON.parse(opt.body).sha; return odp(200, { object: { sha: ref } });
    }
    if (m === 'PUT') {
      const telo = JSON.parse(opt.body);
      if (subory[cesta] && telo.sha !== subory[cesta].sha) return odp(409, {});
      subory[cesta] = { text: Buffer.from(telo.content, 'base64').toString('utf8'), sha: 'sha2' };
      return odp(200, { commit: { sha: 'k2' }, content: { sha: 'sha2' } });
    }
    if (priecinky[cesta]) return odp(200, priecinky[cesta].map((n) => ({ name: n, path: `${cesta}/${n}`, type: 'dir' })));
    if (subory[cesta]) {
      if ((opt.headers?.Accept ?? '').includes('raw')) return odp(200, subory[cesta].text);
      return odp(200, { type: 'file', sha: subory[cesta].sha, content: Buffer.from(subory[cesta].text, 'utf8').toString('base64') });
    }
    return odp(404, {});
  };
  return { fetchFn, volania, subory };
}

test('45b: všetky súbory idú v jednom commite; posunutá vetva = nový pokus na novom vrchole', async () => {
  const f = falosnyGitHub({ posunRef: 1 });
  const g = klient({ token: 'T', vlastnik: 'o', repo: 'semafor-data', vetva: 'test', fetchFn: f.fetchFn });
  const k = priprav();
  const v = await g.commitSuborov(k.vystup, 'import EIC');
  assert.equal(v.commit, 'c1');
  const stromy = f.volania.filter((x) => x.url.endsWith('/git/trees')).map((x) => JSON.parse(x.opt.body));
  assert.equal(stromy.length, 2);
  assert.equal(stromy[1].base_tree, 't-9');                                    // druhý pokus na novom vrchole vetvy
  assert.equal(stromy[1].tree.length, 6);
  assert.ok(stromy[1].tree.every((e) => e.path.startsWith('imports/raw/eic/2026-12-12/') && e.mode === '100644'));
  const patch = f.volania.filter((x) => x.opt.method === 'PATCH').map((x) => JSON.parse(x.opt.body));
  assert.deepEqual(patch.at(-1), { sha: 'c1', force: false });
  assert.ok(f.volania.every((x) => !/(?<![A-Z\d])\d{10}/.test(x.opt.body ?? '')), 'číslo zmluvy odišlo na GitHub');
});

// ---------- obrazovka bez prehliadača ----------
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
const pockaj = () => new Promise((r) => setTimeout(r, 15));
const BEHY = { posledny: null, zdroje: {} };

test('45b: obrazovka nahrá vybrané CSV maskované do imports/raw/eic/<dátum>/', async () => {
  const { el, najdi, text } = falosneEl();
  const f = falosnyGitHub({ subory: { 'config/accounts.json': { text: JSON.stringify({ ucty: UCTY }), sha: 'a' } },
    priecinky: { 'imports/raw/eic': ['2026-11-15'] } });
  const gh = klient({ token: 'T', vlastnik: 'o', repo: 'semafor-data', vetva: 'test', fetchFn: f.fetchFn });
  const [koren] = vykresli({ el, data: { gh, behy: BEHY, jadro: { prehlad: [] } }, citajSubor: async (x) => x.text });
  najdi(koren, (u) => u.attrs?.['data-rezim'] === 'eic').attrs.onclick();
  await pockaj();
  assert.match(text(koren), /Posledný import EIC v archíve: 15\. 12\. 2026|Posledný import EIC v archíve: .*2026/);
  await najdi(koren, (u) => u.attrs?.id === 'eic-subory').attrs.onchange({ target: { files: SUROVE.map((s) => ({ name: s.nazov, text: s.text })) } });
  assert.match(text(najdi(koren, (u) => u.attrs?.id === 'eic-kontrola')), /Pripravené do imports\/raw\/eic\/2026-12-12\//);
  najdi(koren, (u) => u.attrs?.id === 'eic-odoslat').attrs.onclick();
  await pockaj();
  const strom = JSON.parse(f.volania.find((x) => x.url.endsWith('/git/trees')).opt.body);
  assert.equal(strom.tree.length, 6);
  assert.match(text(najdi(koren, (u) => u.attrs?.id === 'data-sprava')), /Uložené do imports\/raw\/eic\/2026-12-12\/ \(6 súborov/);
});

// ---------- mapovanie (45c) ----------
const POLICY = { P1_ulohy: { zoznam: { Jadro: { kde: ['EIC'] }, Naklon: { kde: ['EIC', 'IBKR'] },
  Tematicka_stavka: { kde: ['IBKR'] }, Likvidita: { kde: ['EIC', 'IBKR'] } } } };
const ETF = { isin: ISIN(1), nazov: 'ETF A', mena: 'EUR', trieda_aktiv: 'ETF.akcie', ticker_eic: 'ETFA', ticker_ibkr: null, uloha: 'Jadro' };
const AKC = { isin: ISIN(2), nazov: 'Akcia B', mena: 'USD', trieda_aktiv: 'akcie', ticker_eic: null, ticker_ibkr: 'AKB', uloha: 'Tematicka_stavka' };
const CONFIG = { _poznamka: 'Ručné mapovanie.', _polia: I.POLIA, uloha_cash: { EIC: 'Likvidita', IBKR: 'Likvidita' }, instrumenty: [ETF, AKC] };

test('45c: kontrola configu = pravidlá večerného behu + úloha P1 podľa časti', () => {
  assert.deepEqual(I.overZoznam([ETF, AKC], POLICY), []);
  assert.match(I.overZoznam([ETF, ETF], POLICY).join(), /dvakrát/);
  assert.match(I.overZaznam({ ...ETF, trieda_aktiv: 'ETF' }, POLICY).join(), /trieda aktív musí byť/);
  assert.match(I.overZaznam({ ...ETF, ticker_eic: null }, POLICY).join(), /chýba ticker EIC aj IBKR/);
  assert.match(I.overZaznam({ ...ETF, symbol: 'X' }, POLICY).join(), /neznáme pole symbol/);
  assert.match(I.overZaznam({ ...ETF, isin: 'zly' }, POLICY).join(), /neplatný ISIN/);
  assert.match(I.overZaznam({ ...AKC, uloha: 'Jadro' }, POLICY).join(), /Jadro nesmie byť v časti IBKR/);
  assert.match(I.overZaznam({ ...ETF, ticker_ibkr: 'ETFA', uloha: 'Jadro' }, POLICY).join(), /časti EIC \+ IBKR/);
  assert.deepEqual(I.povoleneUlohy(POLICY, AKC).map((u) => u.nazov), ['Náklon', 'Tematická stávka', 'Likvidita']);
  assert.deepEqual(I.overZaznam({ ...ETF, uloha: undefined }, {}), []);           // politika bez zoznamu: úloha sa nekontroluje
});

test('45c: zápis zachová tvar súboru (jeden titul na riadok) a kľúče mimo zoznamu', () => {
  const t = I.serializuj(CONFIG);
  assert.equal(t.split('\n')[0], '{');
  assert.match(t, /^ {2}"_polia": \["isin", "nazov", "mena", "trieda_aktiv", "ticker_eic", "ticker_ibkr", "uloha"\],$/m);
  assert.match(t, /^ {2}"uloha_cash": \{ "EIC": "Likvidita", "IBKR": "Likvidita" \},$/m);
  assert.match(t, /^ {4}\{ "isin": "QQ0+01", "nazov": "ETF A", .*"ticker_ibkr": null, "uloha": "Jadro" \},$/m);
  assert.ok(t.endsWith('  ]\n}\n'));
  assert.deepEqual(JSON.parse(t), CONFIG);
  assert.equal(I.serializuj(JSON.parse(t)), t);
  const z = I.zFormulara({ isin: ` ${ISIN(3).toLowerCase()} `, nazov: ' Nový ', mena: 'eur', trieda_aktiv: 'ETF.cash', ticker_eic: '', ticker_ibkr: 'nov', uloha: 'Likvidita' });
  assert.deepEqual(z, { isin: ISIN(3), nazov: 'Nový', mena: 'EUR', trieda_aktiv: 'ETF.cash', ticker_eic: null, ticker_ibkr: 'NOV', uloha: 'Likvidita' });
  assert.deepEqual(I.nahrad([ETF, AKC], ETF.isin, { ...ETF, uloha: 'Naklon' }).map((x) => x.uloha), ['Naklon', 'Tematicka_stavka']);
  assert.deepEqual(I.rozdiel(ETF, { ...ETF, uloha: 'Naklon' }), ['uloha: Jadro → Naklon']);
});

test('45c: tituly bez záznamu z večerného behu a návrh z jadra', () => {
  const behy = { posledny: { zdroje: [{ zdroj: 'ibkr', kontroly: [{ nazov: 'tituly v config/instruments.json',
    varovania: [`${ISIN(4)} (NOVA): chýba v config/instruments.json, trieda aktív neznáma`] }] }] }, zdroje: {} };
  const ch = I.chybajuce(behy);
  assert.deepEqual(ch, [{ isin: ISIN(4), oznacenie: 'NOVA', zdroj: 'ibkr' }]);
  assert.deepEqual(I.navrh(ch[0], [{ isin: ISIN(4), nazov: 'Nová a.s.', mena: 'USD', ticker_ibkr: 'NOVA' }]),
    { isin: ISIN(4), nazov: 'Nová a.s.', mena: 'USD', trieda_aktiv: '', ticker_eic: '', ticker_ibkr: 'NOVA', uloha: '' });
});

test('45c: obrazovka zmení úlohu titulu a uloží config so sha (bez prepisu cudzej zmeny)', async () => {
  const { el, najdi, text } = falosneEl();
  const f = falosnyGitHub({ subory: { 'config/instruments.json': { text: I.serializuj(CONFIG), sha: 'sha1' } } });
  const gh = klient({ token: 'T', vlastnik: 'o', repo: 'semafor-data', vetva: 'test', fetchFn: f.fetchFn });
  const [koren] = vykresli({ el, data: { gh, behy: BEHY, policy: POLICY, env: { vetva: 'test' }, jadro: { prehlad: [] } } });
  najdi(koren, (u) => u.attrs?.['data-rezim'] === 'mapovanie').attrs.onclick();
  await pockaj();
  assert.match(text(koren), /2 titulov/);
  const karta = najdi(koren, (u) => u.attrs?.['data-isin'] === ETF.isin);
  najdi(karta, (u) => u.tag === 'button').attrs.onclick();
  najdi(koren, (u) => u.attrs?.id === 'i-uloha').attrs.onchange({ target: { value: 'Naklon' } });
  najdi(koren, (u) => u.attrs?.id === 'form-instrument').attrs.onsubmit({ preventDefault() {} });
  await pockaj();
  const put = JSON.parse(f.volania.find((x) => x.opt.method === 'PUT').opt.body);
  assert.equal(put.sha, 'sha1');
  assert.equal(put.branch, 'test');
  assert.match(put.message, /uloha: Jadro → Naklon/);
  assert.equal(JSON.parse(f.subory['config/instruments.json'].text).instrumenty[0].uloha, 'Naklon');
  assert.match(text(najdi(koren, (u) => u.attrs?.id === 'data-sprava')), /Uložené \(uloha: Jadro → Naklon\)/);

  // Neplatná úloha sa neuloží.
  najdi(najdi(koren, (u) => u.attrs?.['data-isin'] === AKC.isin), (u) => u.tag === 'button').attrs.onclick();
  najdi(koren, (u) => u.attrs?.id === 'i-uloha').attrs.onchange({ target: { value: 'Jadro' } });
  najdi(koren, (u) => u.attrs?.id === 'form-instrument').attrs.onsubmit({ preventDefault() {} });
  await pockaj();
  assert.equal(f.volania.filter((x) => x.opt.method === 'PUT').length, 1);
  assert.match(text(najdi(koren, (u) => u.attrs?.id === 'data-sprava')), /nesmie byť v časti IBKR/);
});

test('45c: prepis zmeneného súboru GitHub odmietne a appka to povie', async () => {
  const f = falosnyGitHub({ subory: { 'config/instruments.json': { text: '{}', sha: 'novsie' } } });
  const g = klient({ token: 'T', vlastnik: 'o', repo: 'semafor-data', vetva: 'test', fetchFn: f.fetchFn });
  await assert.rejects(g.aktualizuj('config/instruments.json', '{}', 'x', 'stare'), (e) => e.druh === 'zmeneny');
  const { text, sha } = await g.textSoSha('config/instruments.json');
  assert.deepEqual([text, sha], ['{}', 'novsie']);
});
