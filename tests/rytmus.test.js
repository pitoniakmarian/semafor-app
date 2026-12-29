// Modul Kontrolný rytmus v appke (úlohy 50a–50d): checklist revízie, súhrn a upozornenia. Vymyslené dáta.
// Každý druh upozornenia vyvoláva test v semafor-data (tests/rytmus.test.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chybaSuboru, skupinyUpozorneni, stavRevizie, prekazkaDokoncenia, suborRevizie, tyzdne, riadkyHodnoty } from '../app/modules/rytmus/vypocet.js';
import { obsahRevizie, obsahUpozorneni, obsahSuhrnu } from '../app/modules/rytmus/obrazovka.js';
import { vykresliFrontu } from '../app/modules/prehlad/obrazovka.js';

function el(tag, attrs = {}, ...deti) {
  return { tag, attrs, deti: deti.flat(Infinity).filter((d) => d !== null && d !== undefined && d !== false) };
}
const text = (n) => (typeof n === 'string' ? n : (n.deti ?? []).map(text).join(''));
const najdi = (n, f) => (typeof n === 'string' ? null : f(n) ? n : (n.deti ?? []).map((d) => najdi(d, f)).find(Boolean) ?? null);

const REVIZIA = { stvrtrok: '2026-Q4', od: '2026-10-01', do: '2026-12-31', termin_od: '2027-01-01', termin_do: '2027-01-31', stav: 'otvorena',
  polozky: [{ id: 'limity', nazov: 'Porušenia', druh: 'auto', stav: 'treba', popis: null, riadky: ['AKC nad limitom'] }, { id: 'cash', nazov: 'Cash', druh: 'rucne', stav: null, popis: 'Porovnaj.', riadky: [] }] };

test('kontrola verzie súboru', () => {
  assert.equal(chybaSuboru({ verzia: 1, upozornenia: [], revizia: REVIZIA }), null);
  assert.match(chybaSuboru({ verzia: 2 }), /verzia/);
});

test('50c: dokončiť sa dá po konci štvrťroka a s celým zoznamom', () => {
  const vsetky = new Set(['limity', 'cash']);
  assert.match(prekazkaDokoncenia(REVIZIA, vsetky, '2026-12-31'), /po konci štvrťroka/);
  assert.match(prekazkaDokoncenia(REVIZIA, new Set(['cash']), '2027-01-05'), /Neprejdené položky: 1/);
  assert.equal(prekazkaDokoncenia(REVIZIA, vsetky, '2027-01-05'), null);
});

test('50c: checklist: zaškrtnutie, uloženie aj dokončenie', () => {
  const s = { ...stavRevizie({ prejdene: ['cash'], poznamka: 'x' }), sha: null, uklada: false, sprava: null };
  const volania = [];
  const kresli = () => el('div', {}, obsahRevizie(el, REVIZIA, s, { dnes: '2027-01-05', prekresli: () => volania.push('prekresli'), uloz: (d) => volania.push(d) }));
  let o = kresli();
  assert.match(text(o), /Prejdené 1 z 2/);
  assert.match(text(o), /Zoznam je hore v časti Politika \(1\)/);
  const tlacidlo = (id) => najdi(o, (n) => n.attrs.id === id);
  assert.equal(tlacidlo('dokonci-reviziu').attrs.disabled, true);
  najdi(o, (n) => n.tag === 'input' && !n.attrs.checked).attrs.onchange({ target: { checked: true } });
  o = kresli();
  assert.equal(tlacidlo('dokonci-reviziu').attrs.disabled, false);
  tlacidlo('uloz-reviziu').attrs.onclick(); tlacidlo('dokonci-reviziu').attrs.onclick();
  assert.deepEqual(volania, ['prekresli', false, true]);
  s.dokoncene = '2027-01-05T10:00:00.000Z';
  o = kresli();
  assert.equal(tlacidlo('uloz-reviziu'), null);
});

test('50c: uložený súbor revízie', () => {
  const teraz = new Date('2027-01-05T10:00:00Z');
  const f = suborRevizie({ stvrtrok: '2026-Q4', prejdene: new Set(['limity', 'cash']), poznamka: ' ok ', dokoncit: true, teraz });
  assert.deepEqual(f, { verzia: 1, stvrtrok: '2026-Q4', ulozene: teraz.toISOString(), prejdene: ['cash', 'limity'], poznamka: 'ok', dokoncene: teraz.toISOString() });
  assert.equal(suborRevizie({ stvrtrok: '2026-Q4', prejdene: new Set(), poznamka: '', dokoncit: false }).dokoncene, null);
});

test('50b: týždne od najnovšieho aj cez prelom roka; chýbajúca časť je pomlčka, nie nula', () => {
  assert.deepEqual(tyzdne(['2026-W52.json', '2027-W01.json', 'ine.txt', '2026-W53.json']), ['2027-W01', '2026-W53', '2026-W52']);
  const ibkr = { zaciatok: { datum: '2026-12-18', eur: 100, predbezne: false }, koniec: { datum: '2026-12-25', eur: 130, predbezne: false }, toky_eur: 20, zmena_bez_tokov_eur: 10 };
  const hodnota = { EIC: null, IBKR: ibkr, celok: null };
  assert.deepEqual(riadkyHodnoty(hodnota).map((r) => r.zmena), [null, 10, null]);
  const o = el('div', {}, obsahSuhrnu(el, { tyzden: '2026-W52', od: '2026-12-21', do: '2026-12-27', vytvorene: '2026-12-28', hodnota,
    cash_p3: null, upozornenia_nove: [{ text: 'nové U' }], upozornenia_trvaju: [], zapisy: [], najblizsie: [{ datum: '2027-01-02', text: 'rok držby' }] }));
  assert.match(text(o), /Pomlčka/); assert.match(text(o), /nové U/); assert.match(text(o), /2\. 1\. 2027 rok držby/);
  assert.doesNotMatch(text(o), /Trvajúce/);
});

test('50a: upozornenia v skupinách; zastaraný import a revízia sa v zozname neopakujú, neznámy druh sa nestratí', () => {
  const u = (druh, zavaznost = 'varovanie') => ({ druh, zavaznost, text: `text ${druh}`, detail: null, akcia: 'čo s tým', od: '2026-12-28' });
  const d = { dnes: '2026-12-28', upozornenia: [u('horizont', 'chyba'), u('limit'), u('zastarany_import'), u('mix_eic'), u('vyrocie_lotu', 'info'), u('revizia', 'info'), u('novy_druh')] };
  assert.deepEqual(skupinyUpozorneni(d.upozornenia).map((s) => [s.nazov, s.polozky.map((x) => x.druh)]),
    [['Denník', ['horizont', 'mix_eic']], ['Politika', ['limit']], ['Lehoty', ['vyrocie_lotu']], ['Ostatné', ['novy_druh']]]);
  const o = text(el('div', {}, obsahUpozorneni(el, d)));
  assert.match(o, /Politika \(1\)/); assert.match(o, /čo s tým/); assert.doesNotMatch(o, /zastarany_import/);
  assert.match(text(el('div', {}, obsahUpozorneni(el, { dnes: '2026-12-28', upozornenia: [] }))), /Žiadne upozornenia/);
});

test('43d: Prehľad ukáže len problém importu, inak nič', () => {
  assert.deepEqual(vykresliFrontu(el, []), []);
  assert.match(text(el('div', {}, vykresliFrontu(el, [{ druh: 'token_ibkr', zavaznost: 'chyba', text: 'Token expiroval', detail: null, akcia: 'Obnov' }]))), /Token expiroval/);
});
