// Faktory v appke (25b, 25c). Vymyslené dáta; výpočet testuje semafor-data (tests/faktory.test.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chybaFaktorov, hlavne } from '../app/modules/faktory/vypocet.js';
import { obsah } from '../app/modules/faktory/obrazovka.js';

function el(tag, attrs = {}, ...deti) {
  return { tag, attrs, deti: deti.flat(Infinity).filter((d) => d !== null && d !== undefined && d !== false) };
}
const text = (n) => (typeof n === 'string' ? n : (n.deti ?? []).map(text).join(''));
const vsetky = (n, f) => (typeof n === 'string' ? [] : [...(f(n) ? [n] : []), ...(n.deti ?? []).flatMap((d) => vsetky(d, f))]);
const E = (trh, hml, t) => ({ stav: 'ok', mesiacov: 60, r2: 0.95, bety: { trh: { b: trh, t: 30 }, hodnota: { b: hml, t } } });
const D = {
  verzia: 1, stav: 'ok', min_mesiacov: 36, chyby: [], zdroj: { posledny_mesiac: '2026-10' },
  faktory: [{ id: 'trh', nazov: 'Trh' }, { id: 'hodnota', nazov: 'Hodnota (HML)' }],
  riadky: [{ id: 'celok', druh: 'zlozenie', nazov: 'Celok', ...E(0.7, 0.12, 2.5) }, { id: 'ibkr', druh: 'zlozenie', nazov: 'IBKR', ...E(0.1, 0.01, 0.3) },
    { id: 'celok', druh: 'skutocnost', nazov: 'Celok', ...E(0.8, -0.05, -0.4) }, { id: 'ibkr', druh: 'skutocnost', nazov: 'IBKR', stav: 'malo_mesiacov', mesiacov: 8 }],
  kontrola: { nazov: 'Svet', ...E(1, 0, 0) },
  tituly: [{ isin: 'T1', ticker: 'SVET', ...E(1, 0, 0) }, { isin: 'T2', ticker: 'NOVY', stav: 'malo_mesiacov', mesiacov: 22 }],
  skore: { stav: 'ok', stiahnute: '2026-12-30', ceny_k: '2026-12-29', stare: false, porovnanie: 'S&P 500', akcie: [
    { isin: 'A1', ticker: 'AKCIA', cast: 'IBKR', value_percentil: 48, quality_percentil: 60, skore: 54 }, { isin: 'A2', ticker: 'INA', cast: 'IBKR', dovod: 'nie je v skupine' }] },
};
const uzly = (d = D, s = { druh: 'zlozenie' }, ...x) => ({ deti: obsah(el, d, s, ...x) });
const najdi = (u, id) => vsetky(u, (n) => n.attrs?.id === id)[0];

test('kontrola súboru faktorov; hlavné sklony len preukázané a bez trhu', () => {
  assert.equal(chybaFaktorov(D), null);
  assert.match(chybaFaktorov({ ...D, verzia: 2 }), /verzia/);
  assert.match(chybaFaktorov({ ...D, tituly: undefined }), /neúplný/);
  assert.deepEqual(hlavne(D, D.riadky[0]).map((f) => f.id), ['hodnota']);
  assert.deepEqual(hlavne(D, D.riadky[3]), []);
});

test('25b: jedna tabuľka, tučné preukázané, prepínač, krátky rad bez čísla', () => {
  const s = { druh: 'zlozenie' };
  let kreslene = 0;
  const u = uzly(D, s, () => { kreslene++; });
  assert.match(text(najdi(u, 'expozicie')), /CelokIBKRTrh0,700,10Hodnota \(HML\)0,120,01Vysvetlené \(R²\)95 %95 %/);
  assert.deepEqual(vsetky(najdi(u, 'expozicie'), (n) => n.attrs?.class === 'preukazane').map(text), ['0,70', '0,10', '0,12']);
  assert.match(text(najdi(u, 'veta')), /preukázaný sklon: Hodnota \(HML\) 0,12/);
  najdi(u, 'druh').deti[1].attrs.onclick();
  assert.deepEqual([s.druh, kreslene], ['skutocnost', 1]);
  const v = uzly(D, s);
  assert.match(text(v), /IBKR: menej ako 36 mesiacov/);
  assert.match(text(najdi(v, 'veta')), /nemá celok preukázaný sklon/);
  assert.match(text(najdi(v, 'tituly')), /NOVYlen 22 mesiacov/);
});

test('25c: skóre, titul bez skóre s dôvodom, ticker vedie na pozíciu; bez faktorov ostáva skóre', () => {
  let skok = null;
  const u = uzly(D, { druh: 'zlozenie' }, () => {}, (...x) => { skok = x; });
  assert.match(text(najdi(u, 'skore')), /AKCIA IBKR486054INA IBKRnie je v skupine/);
  vsetky(najdi(u, 'skore'), (n) => n.attrs?.class === 'odkaz')[0].attrs.onclick();
  assert.deepEqual(skok, ['pozicie', { tituly: [{ isin: 'A1' }] }]);
  const bez = uzly({ verzia: 1, stav: 'chybaju_faktory', riadky: [], tituly: [], chyby: ['faktory chýbajú'], skore: D.skore });
  assert.equal(najdi(bez, 'expozicie'), undefined);
  assert.match(text(bez), /faktory chýbajú.*AKCIA/);
  assert.match(text(uzly({ ...D, skore: { stav: 'chybaju_data', akcie: [] } })), /ešte nie sú stiahnuté/);
});
