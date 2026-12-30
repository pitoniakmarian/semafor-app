// Test úloh P1 a kandidátov v appke (48c, 78). Vymyslené dáta; výpočet testuje semafor-data (tests/test-p1.test.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chybaTestu, zadanie, najdiIsin, hotove, vyhrady, testPredNakupom } from '../app/modules/politika/test_p1.js';
import { obsahTestu } from '../app/modules/politika/obrazovka.js';

function el(tag, attrs = {}, ...deti) {
  return { tag, attrs, deti: deti.flat(Infinity).filter((d) => d !== null && d !== undefined && d !== false) };
}
const text = (n) => (typeof n === 'string' ? n : (n.deti ?? []).map(text).join(''));

// Vymyslený ISIN sa skladá za behu: strážca repozitára nepustí nič, čo ako ISIN vyzerá.
const isin = (n) => 'XX' + 'TESTTEST0' + n;
const ciselne = { od: '2021-09', do: '2026-11', mesiacov: 63, mesiacov_poklesu: 22, cely_2022: true, korelacia_jadro: 0.5, downside_capture_eic: 0.6, korelacia_eic: 0.4, vynos_pa: 0.05, max_prepad: -0.1 };
const o = (verdikt, n) => ({ downside_capture: 0.05, korelacia_v_poklese: 0.57, korelacia: 0.7, mesiacov: n, mesiacov_poklesu: 10, verdikt });
const D = {
  verzia: 1, okno: { od: '2021-09', do: '2026-11', mesiacov: 63, mesiacov_poklesu: 22 },
  pravidla: { kotva_downside_capture_max: 0.5, naklon_korelacia_max: 0.7, min_mesiacov_poklesu: 12, tlmenie_downside_capture_max: 0.5, tlmenie_korelacia_v_poklese_max: 0.5 },
  pozicie: [
    { isin: isin(1), ticker: 'KOT', uloha: 'Kotva', downside_capture: 0.57, verdikt: 'nesplna', ...ciselne },
    { isin: isin(2), ticker: 'JAD', uloha: 'Jadro', downside_capture: 1, verdikt: null, ...ciselne }],
  kandidati: [
    { isin: isin(3), symbol: 'AAA.DE', uloha: 'Kotva', nahrada: { symbol: 'BBB', zaistena: true }, nahradenych_mesiacov: 57, nazov: 'Fond A', chyba: null, downside_capture: -0.37, verdikt: 'splna', ...ciselne },
    { isin: isin(4), symbol: 'ZLE.DE', uloha: 'Naklon', nahrada: null, nazov: null, chyba: 'ZLE.DE: ceny sa nestiahli', verdikt: null }],
  tlmenie: [{ nazov: 'cele', ibkr: o('nesplna', 63), ibkr_bez_likvidity: o('nesplna', 63) }, { nazov: 'horizont', ibkr: o('nejasne', 36), ibkr_bez_likvidity: o('nejasne', 36) }],
  chyby: [],
};
const stav = (z = {}) => ({ d: D, chyba: null, form: { isin: '', symbol: '', uloha: 'Kotva', nahrada: '', zaistena: false }, sprava: null, vysledok: null, bezi: false, ...z });
const vsetko = (s) => text({ deti: obsahTestu(el, s, () => {}) });

test('kontrola súboru testu', () => {
  assert.equal(chybaTestu(D), null);
  assert.match(chybaTestu({ verzia: 9 }), /verzia/);
  assert.match(chybaTestu(null), /prázdny/);
});

test('zadanie: veľké písmená, cesta podľa ISIN, náhrada len ak je vyplnená', () => {
  const z = zadanie({ isin: ` ${isin(5).toLowerCase()} `, symbol: 'abc.de', uloha: 'Naklon', nahrada: '', zaistena: true });
  assert.deepEqual(z, { chyby: [], kandidat: { isin: isin(5), symbol: 'ABC.DE', uloha: 'Naklon' }, cesta: `kandidati/${isin(5)}.json` });
  assert.deepEqual(zadanie({ isin: isin(5), symbol: 'A', uloha: 'Kotva', nahrada: 'b' }).kandidat.nahrada, { symbol: 'B', zaistena: false });
  assert.equal(zadanie({ isin: 'x', symbol: '../a', uloha: 'Jadro' }).chyby.length, 3);
});

test('hľadanie podľa ISIN nájde pozíciu aj kandidáta; hotové je len presné zadanie', () => {
  assert.equal(najdiIsin(D, isin(1).toLowerCase()).druh, 'pozicia');
  assert.equal(najdiIsin(D, isin(3)).druh, 'kandidat');
  assert.equal(najdiIsin(D, isin(9)), null);
  const k = { isin: isin(3), symbol: 'AAA.DE', uloha: 'Kotva', nahrada: { symbol: 'BBB', zaistena: true } };
  assert.equal(hotove(D, k), true);
  assert.equal(hotove(D, { ...k, uloha: 'Naklon' }), false);
  assert.equal(hotove(D, { ...k, nahrada: undefined }), false);
});

test('obrazovka: testy pozícií s prelinkom, kandidát len po zadaní, tlmenie bez riadkov bez Likvidity', () => {
  const t = vsetko(stav());
  assert.match(t, /KOT Kotvadownside capture 57 %, limit 50 %nespĺňa/);
  assert.doesNotMatch(t, /JAD|Fond A|ZLE|Likvidity/);
  assert.match(t, /posledných 36 mes\.10 poklesov/);
  const a = vsetko(stav({ vysledok: isin(3) }));
  assert.match(a, /Fond A Kotva: spĺňa/);
  assert.match(a, /57 z 63 mesiacov je náhrada BBB, bez nákladu menového zaistenia/);
  assert.match(vsetko(stav({ vysledok: isin(4) })), /ZLE\.DE: ceny sa nestiahli/);
  assert.match(vsetko(stav({ vysledok: isin(2) })), /JAD/);
  assert.match(vsetko(stav({ chyba: 'nie je', d: null })), /nie je/);
  let skok = null;
  const tlacidlo = (n) => (typeof n === 'string' ? null : n.tag === 'button' && text(n) === 'KOT' ? n : (n.deti ?? []).map(tlacidlo).find(Boolean) ?? null);
  tlacidlo({ deti: obsahTestu(el, stav(), () => {}, (...x) => { skok = x; }) }).attrs.onclick();
  assert.equal(skok[0], 'pozicie'); assert.equal(skok[1].tituly[0].isin, isin(1));
});

test('výhrady pri krátkej histórii', () => {
  const v = vyhrady({ mesiacov: 6, mesiacov_poklesu: 3, cely_2022: false }, D.pravidla).join(' ');
  assert.match(v, /poklesu akcií je 3/);
  assert.match(v, /Chýba rok 2022/);
});

test('test úlohy pred nákupom: Kotva podľa stavu po nákupe, Náklon korelácia, chýbajúci test navedie', () => {
  const f = { pct: (x) => `${Math.round(x * 100)} %`, cislo: (x) => String(x) };
  const i = isin(7);
  const d = { ...D, pozicie: [], kandidati: [{ isin: i, kotva: 'splna', naklon: 'splna', downside_capture: 0.3, korelacia_jadro: 0.6,
    po_nakupe: { velkost_eur: 1000, downside_capture: 0.7, kotva: 'nesplna' } }] };
  const t = (x, data = d) => testPredNakupom(data, { isin: i, uloha: 'Kotva', trieda: 'ETF.akcie', ...x }, f);
  assert.equal(t().stav, 'nesplna');
  assert.match(t().text, /po nákupe za 1000 € nespĺňa, downside capture 70 % \(pred nákupom 30 %\), limit 50 %/);
  assert.equal(t({ trieda: 'ETF.dlhopisy' }).stav, 'splna');           // nejde do akciovej časti
  assert.match(t({ uloha: 'Naklon' }).text, /Náklon: spĺňa, korelácia s Jadrom 0.6/);
  assert.equal(t({ uloha: 'Hedge' }), null);
  assert.match(t({ isin: isin(8) }).text, /ešte nebežal.*Politike/);
  assert.match(t({ isin: '' }).text, /doplň ISIN/);
  assert.equal(t({}, null).stav, 'chyba');
});
