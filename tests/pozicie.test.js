// Modul Pozície v appke (úlohy 42a–42d): filter, súčet, označenie P2, 1 rok, kontrola súboru.
// Vymyslené dáta, žiadne skutočné čísla ani ISIN. Výpočty váhy, P2, lotov a zisku testuje semafor-data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chybaSuboru, moznostiFiltra, filtruj, sucet, textUlohy, porusenia, suhrnP2, textRoka, textVynosu, zvyraznene, VSETKO } from '../app/modules/pozicie/vypocet.js';
import { pct, datum } from '../app/core/format.js';

const pozicie = [
  { cast: 'EIC', isin: 'X1', ticker: 'SVET', trieda: 'ETF.akcie', uloha: 'Jadro', hodnota_eur: 500, vaha_celok: 0.5, nerealizovany_zisk_eur: 70,
    p2: [], nad_limitom_p2: false, kusy_pod_rok: 2, podiel_pod_rok: 0.4, cele_nad_rok_od: '2027-06-01', dni_do_cele_nad_rok: 171,
    nerealizovany_zisk_pct: 0.1628, vynos_pa: 0.0912, drzba_dni_vazena: 600 },
  { cast: 'EIC', isin: 'X2', ticker: 'AKC', trieda: 'akcie', uloha: 'Náklon', hodnota_eur: 80, vaha_celok: 0.08, nerealizovany_zisk_eur: -5,
    p2: [{ pravidlo: 'akcia_max', limit: 0.05, vaha: 0.08, nad_limitom: true }], nad_limitom_p2: true, kusy_pod_rok: 0, cele_nad_rok_od: 'teraz', dni_do_cele_nad_rok: 0 },
  { cast: 'EIC', isin: null, ticker: 'cash', trieda: 'cash', uloha: 'Likvidita', hodnota_eur: 20, vaha_celok: 0.02, nerealizovany_zisk_eur: null, p2: [], nad_limitom_p2: false, nad_pasmom_p3: true },
  { cast: 'IBKR', isin: 'X3', ticker: 'TEM', trieda: 'ETF.akcie', uloha: 'Tematická stávka', hodnota_eur: 20, vaha_celok: 0.02, nerealizovany_zisk_eur: 2,
    p2: [{ pravidlo: 'tematicka_pozicia_max', limit: 0.03, vaha: 0.02, nad_limitom: false }], nad_limitom_p2: false, kusy_pod_rok: 6, podiel_pod_rok: 1, cele_nad_rok_od: '2027-07-01', dni_do_cele_nad_rok: null,
    nerealizovany_zisk_pct: 0.2, vynos_pa: 0.55, drzba_dni_vazena: 170 },
  { cast: 'IBKR', isin: 'X4', ticker: 'ODM', trieda: 'akcie', uloha: null, uloha_poznamka: 'mimo P1, odmena brokera (13e)', hodnota_eur: 1, vaha_celok: 0.001, nerealizovany_zisk_eur: 0.1, p2: [], nad_limitom_p2: false },
];

test('kontrola súboru: verzia a zoznam pozícií', () => {
  assert.equal(chybaSuboru({ verzia: 1, pozicie: [] }), null);
  assert.match(chybaSuboru({ verzia: 2, pozicie: [] }), /verzia/);
  assert.match(chybaSuboru({ verzia: 1 }), /zoznam/);
  assert.match(chybaSuboru(null), /prázdny/);
});

test('42a: úloha alebo poznámka a hodnoty filtrov', () => {
  assert.equal(textUlohy(pozicie[0]), 'Jadro');
  assert.equal(textUlohy(pozicie[4]), '— mimo P1, odmena brokera (13e)');
  const m = moznostiFiltra(pozicie);
  assert.deepEqual(m.cast, ['EIC', 'IBKR']);
  assert.deepEqual(m.trieda, ['ETF.akcie', 'akcie', 'cash']);
  assert.equal(m.uloha.length, 5);
});

test('filter časť / úloha / trieda / len nad P2 a súčet vybraných', () => {
  assert.equal(filtruj(pozicie).length, 5);
  assert.deepEqual(filtruj(pozicie, { cast: 'IBKR' }).map((p) => p.ticker), ['TEM', 'ODM']);
  assert.deepEqual(filtruj(pozicie, { trieda: 'akcie' }).map((p) => p.ticker), ['AKC', 'ODM']);
  assert.deepEqual(filtruj(pozicie, { uloha: 'Jadro', cast: VSETKO }).map((p) => p.ticker), ['SVET']);
  assert.deepEqual(filtruj(pozicie, { lenP2: true }).map((p) => p.ticker), ['AKC', 'cash']);
  const s = sucet(filtruj(pozicie, { cast: 'EIC' }));
  assert.equal(s.pocet, 3); assert.equal(s.hodnota_eur, 600); assert.ok(Math.abs(s.vaha_celok - 0.6) < 1e-9);
  assert.equal(s.zisk_eur, 65); // cash bez zisku sa nepočíta
  assert.equal(sucet([pozicie[2]]).zisk_eur, null);
});

test('42b: len porušenia (P2 nad limitom, P3 cash nad pásmom), nič zelené', () => {
  const d = { p3: { podiel: 0.29, min: 0.05, max: 0.2, nad_pasmom: true } };
  assert.deepEqual(porusenia(pozicie[1], d, pct), ['P2 priama akcia 8,0 % / limit 5 %']);
  assert.deepEqual(porusenia(pozicie[3], d, pct), []); // tematická stávka v limite sa neukazuje
  assert.deepEqual(porusenia(pozicie[2], d, pct), ['P3 súčasť cash fondu 29,0 % / pásmo do 20 %']);
  assert.deepEqual(porusenia(pozicie[0], d, pct), []);
  const s = { p2: { akcia_max: 0.05, akcie: [{ ticker: 'AKC', vaha: 0.08 }, { ticker: 'ODM', vaha: 0.001 }],
    tematicka_max: 0.03, tematicke: [{ ticker: 'TEM', vaha: 0.04 }], tematicke_spolu: 0.25, tematicke_spolu_max: 0.2, tematicke_spolu_nad_limitom: true },
    p3: { podiel: 0.29, min: 0.05, max: 0.2, nad_pasmom: true } };
  assert.deepEqual(suhrnP2(s, pct), [
    'AKC: priama akcia 8,0 % celku, limit 5 %',
    'TEM: tematická stávka 4,0 %, limit 3 %',
    'Tematické stávky spolu 25,0 %, limit 20 %',
    'Cash fondu 29,0 %, pásmo P3 5 %–20 %: nad pásmom (nové peniaze mimo cash, nepredáva sa)',
  ]);
  assert.deepEqual(suhrnP2({ p2: { akcia_max: 0.05, akcie: [{ ticker: 'X', vaha: 0.05 }] } }, pct), []); // presne na limite nie je nad
});

test('výnos: celkový a p. a. len pri držbe aspoň 1 rok', () => {
  assert.equal(textVynosu(pozicie[0], pct), '+16,3 % · +9,1 % p. a.');
  assert.equal(textVynosu(pozicie[3], pct), '+20,0 % · držba < 1 rok');
  assert.equal(textVynosu(pozicie[2], pct), '');
});

test('42c: text 1 roka držby', () => {
  const f = { pct, datum };
  assert.equal(textRoka(pozicie[0], f), '40,0 % kusov pod 1 rok · celá od 1. 6. 2027 (o 171 dní)');
  assert.equal(textRoka(pozicie[1], f), 'celá nad 1 rok');
  assert.equal(textRoka(pozicie[2], f), '');
  assert.equal(textRoka(pozicie[3], f), '100,0 % kusov pod 1 rok · celá od 1. 7. 2027');
});

test('prelink: zvýrazní len dotknuté pozície, cash fondu podľa P3', () => {
  const p = [{ cast: 'EIC', isin: 'A' }, { cast: 'IBKR', isin: 'A' }, { cast: 'IBKR', isin: 'B', nad_pasmom_p3: true }, { cast: 'IBKR', isin: null, nad_pasmom_p3: true }];
  assert.deepEqual([...zvyraznene(p, { tituly: [{ isin: 'A', cast: 'IBKR', dovod: 'x' }] })], [['IBKR|A', 'x']]);
  assert.equal(zvyraznene(p, { tituly: [{ isin: 'A' }] }).size, 2);
  assert.deepEqual([...zvyraznene(p, { tituly: [{ cash: true }] }).keys()], ['IBKR|B', 'IBKR|cash']);
  assert.equal(zvyraznene(p, { tituly: [{ cash: false }] }).size, 0);
  assert.equal(zvyraznene(p, null).size, 0);
});
