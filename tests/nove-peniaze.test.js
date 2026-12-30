// Modul Kam s novými peniazmi (úlohy 49a–49c). Vymyslené dáta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { priestor, sumaZTextu, chybaVstupov, dalsiaTranza, stareData } from '../app/modules/nove-peniaze/vypocet.js';
import { obsah } from '../app/modules/nove-peniaze/obrazovka.js';
import { dniMedzi } from '../app/core/format.js';

function el(tag, attrs = {}, ...deti) {
  return { tag, attrs, deti: deti.flat(Infinity).filter((d) => d !== null && d !== undefined && d !== false) };
}
const text = (n) => (typeof n === 'string' ? n : (n.deti ?? []).map(text).join(' '));
const najdi = (n, f) => (typeof n === 'string' ? null : f(n) ? n : (n.deti ?? []).map((d) => najdi(d, f)).find(Boolean) ?? null);
const podlaId = (uzly, id) => najdi({ deti: uzly }, (n) => n.attrs?.id === id);
const blizko = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

const POLICY = {
  verzia: 'v1.2',
  P1_ulohy: { zoznam: {
    Jadro: { kde: ['EIC'], test: 'široký index' },
    Naklon: { kde: ['EIC', 'IBKR'], test: 'korelácia < 0.70' },
    Kotva: { kde: ['EIC', 'IBKR'], test: 'downside capture < 0.50' },
    Tematicka_stavka: { kde: ['IBKR'], test: 'horizont <= 13 mesiacov' },
    Likvidita: { kde: ['EIC', 'IBKR'], test: 'cash' },
  } },
  P2_limity: { akcia_max: 0.05, akcia_max_plati_pre_triedy: ['akcie'], tematicka_pozicia_max: 0.03, tematicke_spolu_max: 0.2 },
  P3_cash: { pasmo_min: 0.05, pasmo_max: 0.2, do_cash_sa_rata_ulohy: ['Likvidita'],
    plany: [{ transe: [{ do: '2027-02-28', eur: 500 }, { do: '2027-01-31', eur: 400 }] }] },
};

// riadky: [cast, ticker, trieda, uloha, hodnota]; ticker null = hotovosť
function portfolio(riadky) {
  const celok = riadky.reduce((a, r) => a + r[4], 0);
  const pozicie = riadky.map(([cast, ticker, trieda, uloha, hodnota]) => ({
    cast, ticker: ticker ?? 'cash', isin: ticker, nazov: ticker, trieda, uloha, hodnota_eur: hodnota, vaha_celok: hodnota / celok }));
  const cash = pozicie.filter((p) => p.uloha === 'Likvidita').reduce((a, p) => a + p.hodnota_eur, 0);
  const isiny = [...new Set(pozicie.filter((p) => p.trieda === 'akcie').map((p) => p.isin))];
  return { verzia: 1, celok, datum_casti: { EIC: '2026-12-12', IBKR: '2026-12-25' }, pozicie, p3: { cash_eur: cash, podiel: cash / celok },
    p2: { akcie: isiny.map((i) => ({ isin: i, ticker: i, vaha: 0 })) } };
}
const zaklad = (cash) => portfolio([
  ['EIC', 'SVET', 'ETF.akcie', 'Jadro', 89000 - cash],
  ['EIC', 'VELKA', 'akcie', 'Náklon', 8000],
  ['IBKR', 'TEMA', 'akcie', 'Tematická stávka', 1000],
  ['IBKR', 'ETFT', 'ETF.akcie', 'Tematická stávka', 2000],
  ['IBKR', null, 'cash', 'Likvidita', cash],
]);
const uloha = (v, k) => v.ulohy.find((u) => u.kluc === k);
const titul = (v, t) => v.tituly.find((x) => x.ticker === t);

test('49a: nad pásmom P3 ide celý vklad do pozícií', () => {
  const v = priestor({ vklad: 10000, cast: 'IBKR', pozicie: zaklad(30000), policy: POLICY });
  assert.equal(v.p3.stav, 'nad');
  blizko(v.p3.cash_od, 0); blizko(v.p3.cash_do, 0); blizko(v.p3.pozicie_do, 10000);
  assert.equal(v.p3.v_pasme_po, false);          // 30 000 / 110 000 = 27,3 %
  blizko(v.p3.vklad_do_pasma, 50000);            // 30 000 / 20 % − 100 000
  assert.equal(uloha(v, 'Likvidita').najviac, 0);
});

test('49a: veľmi veľký vklad nad pásmom doplní cash aspoň na dolný okraj', () => {
  const v = priestor({ vklad: 900000, cast: 'IBKR', pozicie: zaklad(30000), policy: POLICY });
  blizko(v.p3.cash_od, 20000); blizko(v.p3.cash_do, 20000);
  assert.equal(v.p3.v_pasme_po, true);
});

test('49a: pod pásmom ide vklad do cash, najviac po horný okraj', () => {
  const v = priestor({ vklad: 1000, cast: 'IBKR', pozicie: zaklad(2000), policy: POLICY });
  assert.equal(v.p3.stav, 'pod');
  blizko(v.p3.cash_od, 1000); blizko(v.p3.pozicie_do, 0);
  assert.equal(v.p3.v_pasme_po, false);
  assert.ok(v.tituly.every((t) => t.najviac === 0));
  const velky = priestor({ vklad: 100000, cast: 'IBKR', pozicie: zaklad(2000), policy: POLICY });
  blizko(velky.p3.cash_do, 38000);               // 20 % z 200 000 − 2 000
  assert.equal(velky.p3.v_pasme_po, true);
});

test('49a: v pásme sú rozsahy, ktoré cash v pásme udržia', () => {
  const v = priestor({ vklad: 10000, cast: 'IBKR', pozicie: zaklad(15000), policy: POLICY });
  assert.equal(v.p3.stav, 'v');
  blizko(v.p3.cash_od, 0); blizko(v.p3.cash_do, 7000);   // 20 % z 110 000 − 15 000
  blizko(v.p3.pozicie_od, 3000); blizko(v.p3.pozicie_do, 10000);
});

test('49a: P2 sa meria voči celku po vklade', () => {
  const v = priestor({ vklad: 10000, cast: 'IBKR', pozicie: zaklad(30000), policy: POLICY });
  blizko(titul(v, 'TEMA').najviac, 2300);        // 3 % z 110 000 − 1 000
  blizko(titul(v, 'ETFT').najviac, 1300);
  blizko(uloha(v, 'Tematicka_stavka').najviac, 3300);
  blizko(uloha(v, 'Naklon').najviac, 10000);     // ETF limit nemá
  blizko(uloha(v, 'Naklon').najviac_akcia, 5500);
  assert.deepEqual(v.zastavene.map((a) => a.ticker), ['VELKA']);
  const e = priestor({ vklad: 10000, cast: 'EIC', pozicie: zaklad(30000), policy: POLICY });
  assert.equal(titul(e, 'VELKA').najviac, 0);
  assert.match(titul(e, 'VELKA').dovod, /P2/);
  blizko(titul(e, 'SVET').najviac, 10000);
});

test('49a: tematické stávky spolu najviac 20 %', () => {
  const d = portfolio([...Array.from({ length: 7 }, (_, i) => ['IBKR', `T${i}`, 'ETF.akcie', 'Tematická stávka', 2800]),
    ['EIC', 'SVET', 'ETF.akcie', 'Jadro', 50400], ['IBKR', null, 'cash', 'Likvidita', 30000]]);
  const v = priestor({ vklad: 1000, cast: 'IBKR', pozicie: d, policy: POLICY });
  blizko(titul(v, 'T0').najviac, 230);           // pozícia: 3 % z 101 000 − 2 800
  blizko(uloha(v, 'Tematicka_stavka').najviac, 600);   // spolu: 20 % z 101 000 − 19 600
  assert.match(uloha(v, 'Tematicka_stavka').dovod, /spolu/);
});

test('49a: akcia držaná v oboch častiach má jeden spoločný limit', () => {
  const d = portfolio([['EIC', 'AKC', 'akcie', 'Náklon', 3000], ['IBKR', 'AKC', 'akcie', 'Náklon', 1500],
    ['EIC', 'SVET', 'ETF.akcie', 'Jadro', 65500], ['IBKR', null, 'cash', 'Likvidita', 30000]]);
  blizko(titul(priestor({ vklad: 1000, cast: 'IBKR', pozicie: d, policy: POLICY }), 'AKC').najviac, 550);
});

test('49a: P1 povoľuje Jadro len v EIC a tematickú stávku len v IBKR; titul bez úlohy nemá priestor', () => {
  const i = priestor({ vklad: 1000, cast: 'IBKR', pozicie: zaklad(30000), policy: POLICY });
  assert.equal(uloha(i, 'Jadro').najviac, 0); assert.equal(uloha(i, 'Jadro').povolena, false);
  const e = priestor({ vklad: 1000, cast: 'EIC', pozicie: zaklad(30000), policy: POLICY });
  blizko(uloha(e, 'Jadro').najviac, 1000); assert.equal(uloha(e, 'Tematicka_stavka').najviac, 0);
  const d = portfolio([['IBKR', 'NIC', 'ETF.akcie', null, 70000], ['IBKR', null, 'cash', 'Likvidita', 30000]]);
  assert.equal(titul(priestor({ vklad: 1000, cast: 'IBKR', pozicie: d, policy: POLICY }), 'NIC').najviac, 0);
});

test('suma z poľa, kontrola vstupov, tranža a vek dát', () => {
  assert.equal(sumaZTextu('1 500,50'), 1500.5); assert.equal(sumaZTextu('1500 €'), 1500);
  for (const t of ['', '0', '-500', '−500', '1.500', 'abc', '1e5', null]) assert.equal(sumaZTextu(t), null, String(t));
  assert.equal(chybaVstupov(zaklad(30000), POLICY), null);
  assert.match(chybaVstupov(zaklad(30000), null), /Politika/);
  assert.match(chybaVstupov({ verzia: 2 }, POLICY), /verzia/);
  assert.equal(dalsiaTranza(POLICY, '2026-12-28').do, '2027-01-31');
  assert.equal(dalsiaTranza(POLICY, '2027-02-01').do, '2027-02-28');
  assert.equal(dalsiaTranza(POLICY, '2027-03-01'), null);
  assert.deepEqual(stareData(zaklad(1), '2026-12-28', dniMedzi).map((x) => [x.cast, x.dni]), [['EIC', 16]]);
});

test('obrazovka: rozdelenie, zastavený prílev, prekrytie, plán návratu a zlá suma', () => {
  const o = (suma, cast = 'IBKR') => obsah(el, { suma, cast, d: zaklad(30000), policy: POLICY, semafor: null, den: '2026-12-28' });
  const u = o('10 000');
  assert.match(text(podlaId(u, 'do-pozicii')), /10 000 €/);
  assert.match(text(podlaId(u, 'do-cash')), /0 €/);
  assert.match(text(podlaId(u, 'p3-nestaci')), /50 000 €.*Najbližšia tranža: 400 € z hotovosti do 31\. 1\. 2027/);
  assert.match(text(podlaId(u, 'zastavene')), /VELKA 7,3 % po vklade, limit 5 %/);
  assert.match(text(podlaId(u, 'cez-etf')), /horný odhad/);
  assert.match(text(podlaId(u, 'stare-data')), /EIC 16 dní/);
  assert.equal(podlaId(o('-500'), 'p3-vklad'), null);
  assert.match(text({ deti: o('-500') }), /Zadaj kladnú sumu/);
  assert.equal(podlaId(o(''), 'p3-vklad'), null);
});

// ---------- 49b a 49c: náhodné vstupy s pevným semienkom ----------
function nahoda(semienko) {   // mulberry32
  let a = semienko;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function nahodnyVstup(r) {
  const vyber = (x) => x[Math.floor(r() * x.length)];
  const riadky = Array.from({ length: 1 + Math.floor(r() * 12) }, (_, i) => [vyber(['EIC', 'IBKR']), `X${Math.floor(r() * 8)}${i % 2}`,
    vyber(['akcie', 'ETF.akcie', 'ETF.dlhopisy', 'ETF.cash']), vyber(['Jadro', 'Náklon', 'Kotva', 'Tematická stávka', 'Likvidita', null]), r() ** 3 * 100000]);
  if (r() < 0.8) riadky.push(['IBKR', null, 'cash', 'Likvidita', r() ** 3 * 200000]);
  riadky.push(['EIC', 'SVET', 'ETF.akcie', 'Jadro', 1 + r() * 100000]);
  return { d: portfolio(riadky), cast: vyber(['EIC', 'IBKR']), vklad: Math.round(10 ** (r() * 7) * 100) / 100 };
}
const POVOLENE_VETY = /Nič sa nepredáva; ukazuje sa len priestor pre vklad\./g;

test('49b: pri žiadnom vstupe modul nenavrhne predaj (5 000 náhodných portfólií)', () => {
  const r = nahoda(49);
  const stavy = new Set();
  for (let i = 0; i < 5000; i++) {
    const { d, cast, vklad } = nahodnyVstup(r);
    const v = priestor({ vklad, cast, pozicie: d, policy: POLICY });
    stavy.add(v.p3.stav);
    const e = 1e-6 * (1 + v.celok_po);
    // peniaze idú len do cash a do pozícií, spolu presne vklad, nikdy záporne
    for (const s of [v.p3.cash_od, v.p3.cash_do, v.p3.pozicie_od, v.p3.pozicie_do]) assert.ok(s >= -e && s <= vklad + e);
    blizko((v.p3.cash_od + v.p3.pozicie_do - vklad) / v.celok_po, 0);
    blizko((v.p3.cash_do + v.p3.pozicie_od - vklad) / v.celok_po, 0);
    for (const x of [...v.ulohy, ...v.tituly]) assert.ok(x.najviac >= 0 && x.najviac <= vklad + e, JSON.stringify(x));
    // celý strop titulu neprekročí P2
    for (const t of v.tituly.filter((x) => x.najviac > 0 && x.akcia)) {
      const uz = d.pozicie.filter((p) => p.isin === t.ticker).reduce((a, p) => a + p.hodnota_eur, 0);
      assert.ok(uz + t.najviac <= 0.05 * v.celok_po + e);
    }
    const t = text({ deti: obsah(el, { suma: vklad.toFixed(2), cast, d, policy: POLICY, semafor: null, den: '2026-12-28' }) });
    assert.match(t, POVOLENE_VETY);
    assert.doesNotMatch(t.replace(POVOLENE_VETY, ''), /pred(aj|á[vm]|ať)|zníž|zredukuj|odpredaj/i);
  }
  assert.deepEqual([...stavy].sort(), ['nad', 'pod', 'v']);
});

test('49b: záporný, nulový a neplatný vklad nedá žiadny návrh', () => {
  for (const vklad of [-1000, 0, NaN, Infinity, undefined, '100']) {
    assert.throws(() => priestor({ vklad, cast: 'IBKR', pozicie: zaklad(30000), policy: POLICY }), /kladná/);
  }
});

test('49c: stav semaforu sa zobrazí, ale návrh nemení', () => {
  const stavy = [null, { suhrn: '0 z 6 priaznivých', datum: '2026-12-25' }, { suhrn: '6 z 6 priaznivých', datum: '2026-12-25' }];
  for (const cash of [2000, 15000, 30000]) {
    const obsahy = stavy.map((semafor) => obsah(el, { suma: '10000', cast: 'IBKR', d: zaklad(cash), policy: POLICY, semafor, den: '2026-12-28' }));
    const bezInfo = obsahy.map((u) => text({ deti: u.filter((n) => n.attrs?.id !== 'semafor-info') }));
    assert.equal(bezInfo[1], bezInfo[0]); assert.equal(bezInfo[2], bezInfo[0]);
    assert.match(text(podlaId(obsahy[0], 'semafor-info')), /Zatiaľ sa nepočíta/);
    assert.match(text(podlaId(obsahy[1], 'semafor-info')), /0 z 6 priaznivých \(k 25\. 12\. 2026\)/);
    assert.match(text(podlaId(obsahy[2], 'semafor-info')), /len informácia.*Priestor vyššie nemení/);
  }
});

test('49d: limit akcie odpočíta podiel firmy cez ETF; bez rozpisov je to priznaný horný odhad', () => {
  const d = zaklad(10000);                                       // celok 100 000: VELKA 8 000, TEMA 1 000
  const policy = { ...POLICY, P2_limity: { ...POLICY.P2_limity, tematicka_pozicia_max: null } };
  const x = (o = {}) => ({ verzia: 1, rozpisy_uplne: true, firmy: [{ nazov: 'Tema', cez_etf_eur: 1500, priame: [{ isin: 'TEMA' }] }], ...o });
  const v = priestor({ vklad: 20000, cast: 'IBKR', pozicie: d, policy, prekrytie: x() });
  blizko(titul(v, 'TEMA').najviac, 3500);                        // 5 % zo 120 000 − 1 000 − 1 500
  assert.match(titul(v, 'TEMA').dovod, /cez ETF/);
  blizko(titul(priestor({ vklad: 20000, cast: 'IBKR', pozicie: d, policy }), 'TEMA').najviac, 5000);
  const z = priestor({ vklad: 1000, cast: 'IBKR', pozicie: d, policy, prekrytie: x({ firmy: [{ cez_etf_eur: 4500, priame: [{ isin: 'TEMA' }] }] }) });
  assert.ok(z.zastavene.some((a) => a.ticker === 'TEMA'));       // priamo 1 %, s ETF 5,4 %
  const u = (p) => text(podlaId(obsah(el, { suma: '20000', cast: 'IBKR', d, policy, semafor: null, den: '2026-12-26', prekrytie: p }), 'cez-etf'));
  assert.match(u(x()), /ráta aj podiel/);
  assert.match(u(x({ rozpisy_uplne: false })), /horný odhad/);
  assert.match(u(null), /horný odhad/);
});
