// Modul Prehľad a Dáta (úlohy 43a, 43e, 43d, 45a, 45d). Vymyslené dáta, žiadne skutočné čísla ani ISIN.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { hornyPas, datumyImportu, fronta, sDnomKurzov, LIMITY_ZASTARANIA } from '../app/modules/prehlad/vypocet.js';
import { stavZdrojov, textyChyb } from '../app/modules/data/vypocet.js';
import { najnovsieZaznamy } from '../app/core/behy.js';
import { cislo, dniMedzi, dnes } from '../app/core/format.js';

// Fond: EIC dva účty k 12. 12. (ETF 600 + cash 100; ETF 300), IBKR k 11. 12. (akcia 200, ETF.cash 50, cash 100, rozlíšenie 0,5).
// Staršie dni majú iné čísla, aby sa ukázalo, že platí len posledný deň časti.
const jadro = {
  ucty: [{ id: 'e1', broker: 'EIC' }, { id: 'e2', broker: 'EIC' }, { id: 'ib', broker: 'IBKR' }],
  instrumenty: [
    { isin: 'XETF', trieda_aktiv: 'ETF.akcie' }, { isin: 'XAKC', trieda_aktiv: 'akcie' }, { isin: 'XCSH', trieda_aktiv: 'ETF.cash' },
  ],
  stav_brokera: [
    { datum: '2026-12-01', ucet: 'e1', instrument: 'XETF', hodnota_eur: 999 },
    { datum: '2026-12-12', ucet: 'e1', instrument: 'XETF', hodnota_eur: 600 },
    { datum: '2026-12-12', ucet: 'e1', instrument: null, hodnota_eur: 100 },
    { datum: '2026-12-12', ucet: 'e2', instrument: 'XETF', hodnota_eur: 300 },
    { datum: '2026-12-10', ucet: 'ib', instrument: 'XAKC', hodnota_eur: 1 },
    { datum: '2026-12-11', ucet: 'ib', instrument: 'XAKC', hodnota_eur: 200 },
    { datum: '2026-12-11', ucet: 'ib', instrument: 'XCSH', hodnota_eur: 50 },
    { datum: '2026-12-11', ucet: 'ib', instrument: null, hodnota_eur: 100 },
    { datum: '2026-12-11', ucet: 'ib', instrument: null, hodnota_eur: 0.5 },
  ],
  ocenenia: [
    { datum: '2026-12-12', ucet: 'e1', hodnota_eur: 700, zdroj: 'broker_stav_uctu' },
    { datum: '2026-12-12', ucet: 'e2', hodnota_eur: 300, zdroj: 'broker_stav_uctu' },
    { datum: '2026-12-11', ucet: 'ib', hodnota_eur: 350.5, zdroj: 'broker_stav_uctu' },
    { datum: '2026-12-11', ucet: 'ib', hodnota_eur: 350.5, zdroj: 'broker_denne' },
    { datum: '2026-12-10', ucet: 'ib', hodnota_eur: 1, zdroj: 'broker_stav_uctu' },
  ],
};
const policy = { P3_cash: { pasmo_min: 0.05, pasmo_max: 0.20, do_cash_sa_rata: ['cash', 'ETF.cash'] } };

test('43a: NAV celku a časti = súčet účtov k poslednému dňu časti; sedí so stavom u brokera', () => {
  const p = hornyPas(jadro, policy);
  assert.equal(p.celok, 1350.5);
  assert.deepEqual(p.casti, { EIC: 1000, IBKR: 350.5 });
  assert.deepEqual(p.datum_casti, { EIC: '2026-12-12', IBKR: '2026-12-11' });
  assert.equal(p.rozne_dni, true);
  assert.deepEqual(p.kontrola_uctov.map((u) => [u.ucet, u.pozicie_eur, u.stav_uctu_eur, u.sedi]),
    [['e1', 700, 700, true], ['e2', 300, 300, true], ['ib', 350.5, 350.5, true]]);
  assert.equal(p.stav_uctov_spolu, 1350.5);
  assert.equal(p.sedi, true);
});

test('43a: nesúlad účtu so stavom u brokera (aj chýbajúci stav) sa ukáže', () => {
  const zle = { ...jadro, ocenenia: jadro.ocenenia.map((o) => (o.ucet === 'e2' ? { ...o, hodnota_eur: 299.94 } : o)) };
  const p = hornyPas(zle, policy);
  assert.equal(p.sedi, false);
  assert.deepEqual(p.kontrola_uctov.filter((u) => !u.sedi).map((u) => u.ucet), ['e2']);
  const bez = hornyPas({ ...jadro, ocenenia: jadro.ocenenia.filter((o) => o.ucet !== 'ib') }, policy);
  assert.equal(bez.sedi, false);
  assert.equal(bez.kontrola_uctov.find((u) => u.ucet === 'ib').stav_uctu_eur, null);
});

test('43a: rozdiel zo zaokrúhlenia pozícií na centy (do 0,05 € na účet) nie je nesúlad, rovnako ako pri importe', () => {
  const so = (e1, ib) => hornyPas({ ...jadro, ocenenia: jadro.ocenenia.map((o) =>
    (o.ucet === 'e1' ? { ...o, hodnota_eur: e1 } : o.ucet === 'ib' && o.datum === '2026-12-11' ? { ...o, hodnota_eur: ib } : o)) }, policy);
  const cent = so(700, 350.49);
  assert.equal(cent.sedi, true);
  assert.equal(cent.kontrola_uctov.find((u) => u.ucet === 'ib').rozdiel_eur, 0.01);
  assert.equal(so(699.95, 350.45).sedi, true, 'hranica 0,05 € platí pre každý účet zvlášť');
  assert.equal(so(700, 350.44).sedi, false);
  assert.equal(so(700, 350.56).sedi, false);
});

test('horný pás: cash = hotovosť + ETF.cash voči pásmu P3 z politiky', () => {
  const p = hornyPas(jadro, policy);
  assert.equal(p.cash.eur, 250.5);  // 100 (EIC) + 50 (XCSH) + 100 + 0,5 (IBKR)
  assert.equal(p.cash.podiel, 250.5 / 1350.5);
  assert.equal(p.cash.v_pasme, true);
  assert.equal(hornyPas(jadro, { P3_cash: { ...policy.P3_cash, pasmo_max: 0.1 } }).cash.v_pasme, false);
  assert.equal(hornyPas(jadro, {}).cash, null, 'bez politiky sa cash voči pásmu neukazuje');
});

// Záznamy behov
const ok = (zdroj, datum_dat, extra = {}) => ({ zdroj, datum_dat, vysledok: 'ok', kontroly: [{ nazov: `kontrola ${zdroj}`, ok: true, riadkov: 3, odchylky: [] }], chyby: [], ...extra });
const behOk = {
  cas: '2026-12-14T22:35:00Z', vysledok: 'ok', beh: { url: 'https://github.com/o/r/actions/runs/1' },
  zdroje: [ok('eic', '2026-12-12'), ok('ibkr', '2026-12-13'), ok('ceny', '2026-12-14'), ok('kurzy', '2026-12-08')],
};
const zdrojeSubory = { eic: { ...ok('eic', '2026-12-12'), cas: '2026-12-12T18:10:00Z' }, ibkr: { ...ok('ibkr', '2026-12-13'), cas: '2026-12-14T22:35:00Z' } };

test('43e: dátum posledného importu pre každý zdroj (z posledného behu, inak zo záznamu zdroja)', () => {
  const r = datumyImportu({ posledny: behOk, zdroje: zdrojeSubory });
  assert.deepEqual(r.map((x) => [x.zdroj, x.datum_dat, x.posledny_beh]), [
    ['eic', '2026-12-12', behOk.cas], ['ibkr', '2026-12-13', behOk.cas], ['ceny', '2026-12-14', behOk.cas], ['kurzy', '2026-12-08', behOk.cas]]);
  const bezPosledneho = datumyImportu({ posledny: null, zdroje: zdrojeSubory });
  assert.deepEqual(bezPosledneho.map((x) => [x.zdroj, x.datum_dat, x.posledny_beh]),
    [['eic', '2026-12-12', '2026-12-12T18:10:00Z'], ['ibkr', '2026-12-13', '2026-12-14T22:35:00Z']]);
});

// Kurzy v jadre: história ECB pred 2026, potom denne IBKR.
const kurzyJadra = [{ datum: '2025-12-31', zdroj: 'ecb' }, { datum: '2026-12-10', zdroj: 'ibkr' }, { datum: '2026-12-13', zdroj: 'ibkr' }];

test('kurzy EUR: dátum dát je deň posledného kurzu v jadre, nie dátum súboru ECB', () => {
  const behy = { posledny: behOk, zdroje: { ...zdrojeSubory, kurzy: { ...ok('kurzy', '2026-12-08'), cas: '2026-12-08T23:27:00Z' } } };
  const b = sDnomKurzov(behy, kurzyJadra);
  const r = datumyImportu(b).find((x) => x.zdroj === 'kurzy');
  assert.deepEqual([r.nazov, r.datum_dat, r.posledny_beh], ['Kurzy EUR (IBKR)', '2026-12-13', behOk.cas]);
  const d = stavZdrojov(b).find((x) => x.zdroj === 'kurzy');
  assert.deepEqual([d.datum_dat, d.datum_historie], ['2026-12-13', '2026-12-08']);
  assert.equal(stavZdrojov(b).find((x) => x.zdroj === 'eic').datum_historie, null);
  assert.equal(behOk.zdroje.at(-1).datum_dat, '2026-12-08', 'vstup sa neprepisuje');
  assert.deepEqual(datumyImportu(sDnomKurzov({ posledny: null, zdroje: behy.zdroje }, kurzyJadra)).at(-1).datum_dat, '2026-12-13', 'aj bez posledny.json');
  assert.equal(datumyImportu(sDnomKurzov(behy, undefined)).at(-1).datum_dat, null, 'bez kurzov v jadre sa dátum ECB nevydáva za dátum kurzov');
});

test('kurzy EUR: staršie ako 4 dni sú vo fronte', () => {
  const behy = { posledny: { ...behOk, cas: '2026-12-18T07:00:00Z', zdroje: [ok('kurzy', '2026-12-08')] }, zdroje: {} };
  assert.deepEqual(fronta(sDnomKurzov(behy, kurzyJadra), '2026-12-17'), []);
  const f = fronta(sDnomKurzov(behy, kurzyJadra), '2026-12-18');
  assert.deepEqual(f.map((x) => [x.druh, x.zdroj]), [['zastarany_import', 'kurzy']]);
  assert.match(f[0].akcia, /IBKR/);
});

test('43d: čerstvé dáta a zelený beh = prázdna fronta', () => {
  assert.deepEqual(fronta(sDnomKurzov({ posledny: behOk, zdroje: zdrojeSubory }, kurzyJadra), '2026-12-15'), []);
});

test('43d: červený beh importu je vo fronte s odkazom na beh', () => {
  const cerveny = { ...behOk, vysledok: 'chyba', zdroje: behOk.zdroje.map((z) => (z.zdroj === 'eic' ? { ...z, vysledok: 'chyba', chyby: ['lot bez ceny'] } : z)) };
  const f = fronta(sDnomKurzov({ posledny: cerveny, zdroje: {} }, kurzyJadra), '2026-12-15');
  assert.deepEqual(f.map((x) => x.druh), ['cerveny_beh']);
  assert.match(f[0].text, /chybou \(EIC\)/);
  assert.equal(f[0].odkaz, 'https://github.com/o/r/actions/runs/1');
});

test('43d: expirovaný token IBKR (1012) je vo fronte s návodom', () => {
  const token = { ...behOk, vysledok: 'chyba', zdroje: behOk.zdroje.map((z) => (z.zdroj === 'ibkr'
    ? { ...z, vysledok: 'chyba', stiahnutie: { ok: false, kod: '1012', chyba: 'IBKR SendRequest: 1012 Token has expired.' } } : z)) };
  const f = fronta(sDnomKurzov({ posledny: token, zdroje: {} }, kurzyJadra), '2026-12-15');
  assert.deepEqual(f.map((x) => x.druh), ['cerveny_beh', 'token_ibkr']);
  assert.match(f[1].text, /1012/);
  assert.match(f[1].akcia, /IBKR_FLEX_TOKEN/);
  // iná chyba sťahovania nie je token
  const ina = { ...token, zdroje: token.zdroje.map((z) => (z.zdroj === 'ibkr' ? { ...z, stiahnutie: { ok: false, chyba: 'IBKR GetStatement: 1003 …' } } : z)) };
  assert.deepEqual(fronta(sDnomKurzov({ posledny: ina, zdroje: {} }, kurzyJadra), '2026-12-15').map((x) => x.druh), ['cerveny_beh']);
});

test('43d: zastaraný import (beh aj dátum dát zdroja nad limitom) je vo fronte', () => {
  // 21. 12.: beh 7 dní, IBKR 8 dní, ceny 7 dní; EIC 9 dní je pod limitom 45.
  const f = fronta(sDnomKurzov({ posledny: behOk, zdroje: {} }, kurzyJadra), '2026-12-21');
  assert.deepEqual(f.map((x) => [x.druh, x.zdroj]), [['zastarany_import', 'beh'], ['zastarany_import', 'ibkr'], ['zastarany_import', 'ceny'], ['zastarany_import', 'kurzy']]);
  assert.match(f[0].text, /nebežal 7 dní/);
  // na hrane limitu ešte nie (po: dáta IBKR zo štvrtka = 4 dni)
  assert.deepEqual(fronta({ posledny: { ...behOk, cas: '2026-12-14T22:35:00Z', zdroje: [ok('ibkr', '2026-12-10')] }, zdroje: {} }, '2026-12-14'), []);
  assert.equal(LIMITY_ZASTARANIA.ibkr, 4);
  // EIC po 46 dňoch
  const eic = fronta({ posledny: { ...behOk, cas: '2027-01-27T22:35:00Z', zdroje: [ok('eic', '2026-12-12')] }, zdroje: {} }, '2027-01-28');
  assert.deepEqual(eic.map((x) => x.zdroj), ['eic']);
  // beh, ktorý nikdy nebežal
  assert.deepEqual(fronta({ posledny: null, zdroje: {} }, '2026-12-15').map((x) => x.zdroj), ['beh']);
});

test('45a: každý zdroj má posledný beh a výsledok kontrol', () => {
  const r = stavZdrojov({ posledny: behOk, zdroje: zdrojeSubory });
  assert.deepEqual(r.map((x) => x.zdroj), ['eic', 'ibkr', 'ceny', 'kurzy']);
  for (const x of r) {
    assert.equal(x.posledny_beh, behOk.cas);
    assert.equal(x.kontroly.length, 1);
    assert.equal(x.kontroly[0].ok, true);
  }
  assert.equal(r[0].zaznam.cas, '2026-12-12T18:10:00Z', 'posledné nové dáta EIC sú zo staršieho behu');
});

test('45d: chyba importu má text (sťahovanie, prepočet, odchýlka kontroly)', () => {
  const z = { zdroj: 'ibkr', vysledok: 'chyba', stiahnutie: { ok: false, chyba: 'IBKR SendRequest: 1012 Token has expired.' },
    chyby: ['transakcia bez dátumu'],
    kontroly: [{ nazov: 'kusy z transakcií = kusy u brokera', ok: false, riadkov: 2, odchylky: [{ ok: false, dovod: 'XAKC: 3 ≠ 4' }] }] };
  assert.deepEqual(textyChyb(z), ['Sťahovanie: IBKR SendRequest: 1012 Token has expired.', 'transakcia bez dátumu', 'kusy z transakcií = kusy u brokera: XAKC: 3 ≠ 4']);
  const r = stavZdrojov({ posledny: { ...behOk, vysledok: 'chyba', zdroje: [z] }, zdroje: {} });
  assert.equal(r[0].vysledok, 'chyba');
  assert.equal(r[0].chyby.length, 3);
});

test('záznamy behov: najnovší súbor každého zdroja, posledny.json sa nepočíta', () => {
  const r = najnovsieZaznamy(['ibkr-2026-12-10.json', 'posledny.json', 'ibkr-2026-12-11.json', 'eic-2026-11-15.json', 'eic-2026-12-12.json', 'README.md']);
  assert.deepEqual(r.map((x) => x.nazov).sort(), ['eic-2026-12-12.json', 'ibkr-2026-12-11.json']);
});

test('formát: slovenské čísla a dni', () => {
  assert.equal(cislo(151790.29), '151 790,29');
  assert.equal(cislo(-0.001), '0,00');
  assert.equal(dniMedzi('2026-12-11', '2026-12-15'), 4);
  assert.equal(dnes(new Date(2026, 11, 5, 23, 59)), '2026-12-05');
});

test('registry: modul s obrazovkou má obrazovka.js s funkciou vykresli', async () => {
  const reg = JSON.parse(readFileSync('app/modules/registry.json', 'utf8'));
  for (const m of reg.moduly.filter((x) => x.obrazovka)) {
    const cesta = `app/modules/${m.id}/obrazovka.js`;
    assert.ok(existsSync(cesta), `chýba ${cesta}`);
    assert.match(readFileSync(cesta, 'utf8'), /export function vykresli/);
  }
});

// ---------- 43c: cash voči P3 z engine; 43b: graf Hodnota ----------
import { cashP3 } from '../app/modules/prehlad/vypocet.js';
import { geometria, krokOsi, najblizsi, stlpce, chybaSuboru as chybaHodnoty } from '../app/modules/prehlad/graf.js';

test('43c: cash voči pásmu P3 z derived/politika.json má prednosť pred výpočtom v appke', () => {
  const pas = hornyPas(jadro, policy);
  const zEngine = cashP3({ p3: { cash_eur: 290, podiel: 0.29, min: 0.05, max: 0.2, nad_pasmom: true, pod_pasmom: false, do_cash_sa_rata: ['cash', 'ETF.cash'] } }, pas);
  assert.equal(zEngine.zdroj, 'engine'); assert.equal(zEngine.podiel, 0.29); assert.equal(zEngine.v_pasme, false); assert.equal(zEngine.nad_pasmom, true);
  assert.equal(zEngine.max, 0.2);
  const predbezne = cashP3(null, pas);
  assert.equal(predbezne.zdroj, 'appka'); assert.equal(predbezne.min, 0.05);
  assert.equal(cashP3(null, { cash: null }), null);
});

const BODY = [
  { datum: '2022-06-30', celok: 100, eic: 100, ibkr: 0, vklady_netto: 90, vklady_netto_eic: 90, vklady_netto_ibkr: 0, rozdiel: 10, rozdiel_eic: 10, rozdiel_ibkr: 0 },
  { datum: '2022-07-31', celok: null, eic: null, ibkr: 0, vklady_netto: 95, vklady_netto_eic: 95, vklady_netto_ibkr: 0, rozdiel: null, rozdiel_eic: null, rozdiel_ibkr: 0 },
  { datum: '2023-01-31', celok: 180, eic: 120, ibkr: 60, vklady_netto: 150, vklady_netto_eic: 100, vklady_netto_ibkr: 50, rozdiel: 30, rozdiel_eic: 20, rozdiel_ibkr: 10 },
  { datum: '2023-06-30', celok: 240, eic: 150, ibkr: 90, vklady_netto: 160, vklady_netto_eic: 105, vklady_netto_ibkr: 55, rozdiel: 80, rozdiel_eic: 45, rozdiel_ibkr: 35, aktualny: true },
];

test('43b: graf od začiatku dát, os od nuly, chýbajúca hodnota preruší čiaru', () => {
  const g = geometria(BODY, 'celok', { sirka: 600, vyska: 200, okraj: { l: 50, r: 10, h: 10, d: 20 } });
  assert.equal(g.body[0].x, 50); assert.equal(g.body.at(-1).x, 590); // prvý a posledný bod na okrajoch
  assert.equal(g.ymax, 300); assert.deepEqual(g.osY.map((t) => t.v), [0, 100, 200, 300]);
  assert.equal(g.osY[0].y, 180); // nula na spodku
  assert.equal((g.hodnota.match(/M/g) ?? []).length, 2); // null v júli = dva úseky
  assert.equal((g.vklady.match(/M/g) ?? []).length, 1);
  assert.deepEqual(g.roky.map((r) => r.rok), [2023]);
  assert.equal(g.body[1].yh, null);
  const ib = geometria(BODY, 'ibkr');
  assert.equal(ib.ymax, 100);
  assert.equal(najblizsi(g.body, 580).datum, '2023-06-30');
});

test('43b: krok osi a kontrola súboru', () => {
  assert.equal(krokOsi(160000), 50000); assert.equal(krokOsi(240), 100); assert.equal(krokOsi(0), 1);
  assert.equal(chybaHodnoty({ verzia: 1, body: BODY }), null);
  assert.match(chybaHodnoty({ verzia: 1, body: [] }), /body/);
  assert.match(chybaHodnoty({ verzia: 9, body: BODY }), /verzia/);
});

test('43b: stĺpce rozdielu v paneli pod čiarami, rovnaká os x, záporný rozdiel pod nulou', () => {
  const g = geometria(BODY, 'celok', { sirka: 600, vyska: 200, okraj: { l: 50, r: 10, h: 10, d: 20 } });
  const st = stlpce(g.body, 'celok', { sirka: 600, okraj: g.okraj, hore: 220, vyska: 80 });
  assert.equal(st.stlpce.length, 3); // júl bez hodnoty = bez stĺpca
  assert.equal(st.ymin, 0); assert.equal(st.nula, 300);
  const posledny = st.stlpce.at(-1);
  assert.equal(posledny.x + st.sirkaStlpca / 2, g.body.at(-1).x); // stĺpec pod bodom čiary
  assert.ok(posledny.y >= 220 && posledny.y + posledny.vyska <= 300.0001);
  const zap = BODY.map((b) => ({ ...b, rozdiel: b.rozdiel === null ? null : b.rozdiel - 50 }));
  const st2 = stlpce(geometria(zap, 'celok').body, 'celok', { hore: 0, vyska: 100 });
  assert.ok(st2.ymin < 0 && st2.ymax > 0);
  const z = st2.stlpce.find((b) => b.zaporny);
  assert.ok(Math.abs(z.y - st2.nula) < 1e-9); // záporný stĺpec začína na nule a ide nadol
  assert.equal(stlpce(geometria(BODY.map((b) => ({ ...b, rozdiel: null })), 'celok').body, 'celok'), null);
});
