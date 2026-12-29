// Prekrytie v appke (51a–51c). Vymyslené dáta; výpočet testuje semafor-data (tests/prekrytie.test.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chybaPrekrytia, vyrez, farba, nadPrahom, najvacsieFirmy, rozsah } from '../app/modules/prekrytie/vypocet.js';
import { obsah } from '../app/modules/prekrytie/obrazovka.js';

function el(tag, attrs = {}, ...deti) {
  return { tag, attrs, deti: deti.flat(Infinity).filter((d) => d !== null && d !== undefined && d !== false) };
}
const text = (n) => (typeof n === 'string' ? n : (n.deti ?? []).map(text).join(''));
const vsetky = (n, f) => (typeof n === 'string' ? [] : [...(f(n) ? [n] : []), ...(n.deti ?? []).flatMap((d) => vsetky(d, f))]);
const T = (ticker, vaha, zhluk) => ({ isin: ticker, ticker, vaha, zhluk });
const D = {
  verzia: 1, celok: 1000, prah: 0.7, min_mesiacov: 12, okno: { od: '2021-09', do: '2026-11' }, rozpisy_uplne: true, chyby: [],
  tituly: [T('SVET', 0.4, 1), T('FAKT', 0.2, 1), T('AKCIA', 0.05, 2), T('NOC', 0.35, null)],
  matica: [[1, 0.82, 0.3, 0.1], [0.82, 1, -0.2, 0], [0.3, -0.2, 1, null], [0.1, 0, null, 1]].map((r) => r.map((x) => ({ r: x, n: 63 }))),
  prekrytia: [
    { druh: 'zhluk', zhluk: 1, vaha: 0.6, korelacia_min: 0.82, korelacia_priemer: 0.82, tituly: [T('SVET'), T('FAKT')], zapis: null },
    { druh: 'firma', firma: 'Firma', priamo: 0.05, cez_etf: 0.04, vaha: 0.09, tituly: [T('AKCIA')], zapis: { nazov: 'Vedomá firma', rozhodnutie: 'vedome', dovod: 'lacná', datum: '2026-12-29' } }],
  etf: [{ isin: 'SVET', ticker: 'SVET', rozpis_k: '2026-12-24', stary: false }],
  firmy: [{ nazov: 'Firma', priamo: 0.05, cez_etf: 0.04, spolu: 0.09, priame: [{ isin: 'AKCIA' }], etf: [{ ticker: 'SVET', eur: 40 }] }, { nazov: 'Priama', priamo: 0.01, cez_etf: 0, spolu: 0.01, priame: [{ isin: 'P' }], etf: [] }],
  spolocne_zlozenie: [{ a: 'SVET', b: 'FAKT', podiel: 0.67 }, { a: 'SVET', b: 'INE', podiel: 0 }],
};
const uzly = (d = D, s = {}, prejdi) => ({ deti: obsah(el, d, { likvidita: false, vybrana: null, ...s }, () => {}, prejdi) });

test('kontrola súboru prekrytí', () => {
  assert.equal(chybaPrekrytia(D), null);
  assert.match(chybaPrekrytia({ ...D, verzia: 2 }), /verzia/);
  assert.match(chybaPrekrytia({ ...D, matica: undefined }), /neúplný/);
  assert.match(chybaPrekrytia(null), /prázdny/);
});

test('51a: matica bez Likvidity, na požiadanie s ňou; hranica a farba', () => {
  assert.deepEqual(vyrez(D).map((r) => r.titul.ticker), ['SVET', 'FAKT', 'AKCIA']);
  assert.equal(vyrez(D, true)[3].bunky[0].r, 0.1);
  assert.equal(nadPrahom(D, { r: 0.7 }), true);
  assert.equal(nadPrahom(D, { r: null }), false);
  assert.notEqual(farba(0.5), farba(-0.5));
  assert.equal(farba(null), 'transparent');
  const v = text(uzly(D, { likvidita: true, vybrana: ['AKCIA', 'NOC'] }));
  assert.match(v, /AKCIA a NOC: málo spoločných mesiacov/);
  assert.match(text(uzly(D, { vybrana: ['SVET', 'FAKT'] })), /SVET a FAKT: 0,82 \(63 mesiacov\)/);
});

// Dvojice: SVET-FAKT, SVET-AKCIA, SVET-NOC, FAKT-AKCIA, FAKT-NOC, AKCIA-NOC
const O = { ...D, korelacie_okna: { mesiacov: 24, okna: [
  { od: '2024-11', do: '2026-10', r: [0.5, 0.1, 0.2, 0.3, 0.4, null], malo: { 5: 8 } },
  { od: '2024-12', do: '2026-11', r: [0.9, 0.11, 0.21, -0.31, 0.41, 0.6], malo: { 3: 20 } }] } };

test('51a: 24-mesačné okno: poradie dvojíc, súmernosť, počet mesiacov, rozsah', () => {
  const m = vyrez(O, true, 1);
  assert.deepEqual(m.map((x) => x.bunky.map((b) => b.r)), [[1, 0.9, 0.11, 0.21], [0.9, 1, -0.31, 0.41], [0.11, -0.31, 1, 0.6], [0.21, 0.41, 0.6, 1]]);
  assert.deepEqual([m[2].bunky[1].n, m[0].bunky[1].n], [20, 24]);
  assert.deepEqual(rozsah(O, 'FAKT', 'SVET'), { min: { do: '2026-10', r: 0.5 }, max: { do: '2026-11', r: 0.9 } });
  assert.equal(rozsah(O, 'AKCIA', 'NOC'), null);
});

test('51a: prepínač obdobia; bez okien v dátach sa neukáže', () => {
  const najdi = (u, id) => vsetky(u, (n) => n.attrs?.id === id)[0];
  assert.equal(najdi(uzly(), 'obdobie'), undefined);
  const s = { likvidita: false, vybrana: ['SVET', 'FAKT'], koniec: null };
  let kreslene = 0;
  const u = () => ({ deti: obsah(el, O, s, () => { kreslene++; }) });
  assert.match(text(u()), /0,82 \(63 mesiacov\)/);
  najdi(u(), 'obdobie').deti[1].attrs.onclick();
  assert.deepEqual([s.koniec, kreslene], [1, 1]);
  assert.match(text(u()), /12\/2024 až 11\/2026.*0,90 \(24 mesiacov\)\. Vo všetkých oknách od 0,50 \(koniec 10\/2026\) do 0,90/);
  najdi(u(), 'obdobie').deti[0].attrs.onclick();
  assert.equal(s.koniec, null);
});

test('51b, 51c: karty prekrytí hovoria, či sú pomenované, a ticker vedie na pozíciu', () => {
  let skok = null;
  const u = uzly(D, {}, (...x) => { skok = x; });
  const karty = vsetky(u, (n) => String(n.attrs?.class ?? '').startsWith('karta prekrytie')).map(text);
  assert.match(karty[0], /Hýbu sa spolu60,0 %.*SVET 40,0 %.*Nepomenované v denníku/);
  assert.match(karty[1], /Vedomá firma9,0 %Priamo AKCIA 5,0 %, cez ETF 4,0 % \(SVET 4,0 %\)/);
  assert.match(karty[1], /Vedomé prekrytie od 29\. 12\. 2026: lacná/);
  vsetky(u, (n) => n.attrs?.class === 'odkaz' && text(n) === 'FAKT')[0].attrs.onclick();
  assert.deepEqual(skok, ['pozicie', { tituly: [{ isin: 'FAKT' }] }]);
  assert.doesNotMatch(text(u), /predať|predaj titul/i);
});

test('firmy len s podielom cez ETF; chýbajúci rozpis sa prizná', () => {
  assert.deepEqual(najvacsieFirmy(D).map((f) => f.nazov), ['Firma']);
  assert.doesNotMatch(text(uzly()), /dolný odhad/);
  assert.match(text(uzly({ ...D, rozpisy_uplne: false, etf: [{ ticker: 'SVET', rozpis_k: null }] })), /chýba alebo je starý: SVET/);
});
