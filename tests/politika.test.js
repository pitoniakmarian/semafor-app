// Modul Politika v appke (úlohy 44a–44c): kontrola súboru, panel súladu, parametre, história.
// Vymyslené dáta. Výpočet súladu testuje semafor-data (tests/politika.test.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chybaSuboru, poruseniaPodlaPravidla, cielPravidla, parametre, pocitadlo, TEXT_STAVU } from '../app/modules/politika/vypocet.js';
import { obsah } from '../app/modules/politika/obrazovka.js';
import { pct } from '../app/core/format.js';

// Malý DOM bez knižníc: el() vytvára objekty, z ktorých sa dá prečítať text a atribúty.
function el(tag, attrs = {}, ...deti) {
  return { tag, attrs, deti: deti.flat(Infinity).filter((d) => d !== null && d !== undefined && d !== false) };
}
const text = (n) => (typeof n === 'string' ? n : (n.deti ?? []).map(text).join(''));
const najdi = (n, f) => (typeof n === 'string' ? null : f(n) ? n : (n.deti ?? []).map((d) => najdi(d, f)).find(Boolean) ?? null);

const POLICY = {
  verzia: 'v1', platna_od: '2026-12-06',
  P1_ulohy: { plati_pre: 'IBKR', zoznam: { Kotva: { test: 'downside capture < 0.50' }, Tematicka_stavka: { test: 'falzifikátor s dátumom' } } },
  P1b_ulohy_eic: { plati_pre: 'EIC', zoznam: { Jadro: { test: 'široký index' } } },
  P2_limity: { meria_sa_voci: 'celok v deň nákupu', akcia_max: 0.05, akcia_max_plati_pre_triedy: ['akcie'], tematicka_pozicia_max: 0.03, tematicke_spolu_max: 0.2, etf_ibkr_max: null, prekrocenie_rastom: 'zastaví prílev, nespúšťa predaj' },
  P3_cash: { pasmo_min: 0.05, pasmo_max: 0.2, zaklad: 'celok', do_cash_sa_rata: ['cash', 'ETF.cash'], test: 'na konci mesiaca', mimo_pasma: 'nepredáva sa' },
  P4_vynimocny_predaj: { drzba_dni_menej_ako: 365, podmienka: '(a) A ((b) ALEBO (c))', a: 'vyvrátená', b: 'zanedbateľný dopad', b_rocne_oslobodenie_eur: 500, c: 'udalosť emitenta', nie_je_dovodom: ['pokles ceny', 'zmena semaforu'] },
};

// Umelo vytvorené porušenie (44b): priama akcia AKC 8 % nad limitom 5 %.
const SULAD = {
  verzia: 1, datum: '2026-12-15', datum_casti: { EIC: '2026-12-12', IBKR: '2026-12-15' }, policy_verzia: 'v1', policy_platna_od: '2026-12-06',
  p3: { cash_eur: 100, podiel: 0.1, min: 0.05, max: 0.2, nad_pasmom: false, pod_pasmom: false },
  pravidla: [
    { id: 'P1', nazov: 'Úlohy pozícií IBKR (P1)', stav: 'ok', neoverene: 'spätný test' },
    { id: 'P2', nazov: 'Limit veľkosti pozície (P2)', stav: 'mimo', neoverene: 'dnešná váha' },
    { id: 'P4', nazov: 'Výnimočný predaj (P4)', stav: 'pri_predaji', neoverene: 'pri predaji' },
  ],
  porusenia: [{ pravidlo: 'P2', ticker: 'AKC', text: 'AKC: priama akcia 8,0 % celku, limit 5 %.', nasledok: 'Prekročenie zastaví prílev, nespúšťa predaj.' }],
  historia: [{ verzia: 'v1', platna_od: '2026-12-06', dovod_zmeny: 'schválenie v1', upravy_zapisu: [{ datum: '2026-12-12', popis: 'Doplnené P1b.' }] }],
};

test('kontrola súboru súladu', () => {
  assert.equal(chybaSuboru(SULAD), null);
  assert.match(chybaSuboru({ ...SULAD, verzia: 2 }), /verzia/);
  assert.match(chybaSuboru({ verzia: 1 }), /pravidlá/);
  assert.match(chybaSuboru(null), /prázdny/);
});

test('44b: umelé porušenie je v stave pravidla a ťuknutie vedie na pozíciu', () => {
  let skok = null;
  const vstup = { ...SULAD, porusenia: [{ ...SULAD.porusenia[0], isin: 'A' }] };
  const koren = { deti: obsah(el, vstup, POLICY, null, (...x) => { skok = x; }) };
  assert.equal(najdi(koren, (n) => n.attrs?.id === 'panel-suladu'), null);   // zhrnutie sa neopakuje
  const stav = najdi(koren, (n) => n.attrs?.id === 'stav-pravidiel');
  assert.match(text(stav), /mimo pravidiel \(1\)/);
  const tlacidla = (n) => (typeof n === 'string' ? [] : [...(n.tag === 'button' ? [n] : []), ...(n.deti ?? []).flatMap(tlacidla)]);
  assert.equal(tlacidla(stav).length, 1);                                    // pravidlo v poriadku odkaz nemá
  tlacidla(stav)[0].attrs.onclick();
  assert.deepEqual(skok, ['pozicie', { tituly: [{ isin: 'A' }] }]);
});

test('ciele pravidiel: P1 nesie dôvod, P3 mieri na cash fondu', () => {
  assert.deepEqual(cielPravidla({ id: 'P1', porusenia: [{ isin: 'A', cast: 'EIC', text: 'nespĺňa' }] }), { tituly: [{ isin: 'A', cast: 'EIC', dovod: 'nespĺňa' }] });
  assert.deepEqual(cielPravidla({ id: 'P3', porusenia: [{ isin: null, cast: null, text: 'cash' }] }), { tituly: [{ cash: true }] });
});

test('44c: história verzií ukazuje v1 s dátumom schválenia 6. 12. 2026', () => {
  const h = najdi({ deti: obsah(el, SULAD, POLICY) }, (n) => n.attrs?.id === 'historia-verzii');
  assert.match(text(h), /v1 · 6\. 12\. 2026 schválenie v1/);
  assert.match(text(h), /12\. 12\. 2026: Doplnené P1b/);
});

test('44a: parametre P1–P4 z policy v poradí, ETF bez limitu', () => {
  const b = parametre(POLICY, pct);
  assert.deepEqual(b.map((x) => x.pravidlo), ['P1', 'P1b', 'P2', 'P3', 'P4']);
  assert.deepEqual(b[0].riadky[1], ['Tematická stávka', 'falzifikátor s dátumom']);
  const p2 = Object.fromEntries(b[2].riadky);
  assert.equal(p2['priama akcia najviac'], '5 % (triedy: akcie)');
  assert.equal(p2['tematická stávka najviac'], '3 % na pozíciu, 20 % spolu');
  assert.equal(p2['ETF v IBKR'], 'bez limitu');
  assert.equal(Object.fromEntries(b[3].riadky)['pásmo'], '5 % – 20 %');
  assert.equal(Object.fromEntries(b[4].riadky)['(b)'], 'zanedbateľný dopad (500 € ročne)');
  assert.deepEqual(parametre(null, pct), []);
});

test('zoskupenie porušení a texty stavov', () => {
  const g = poruseniaPodlaPravidla(SULAD);
  assert.equal(g.find((p) => p.id === 'P2').porusenia.length, 1);
  assert.equal(g.find((p) => p.id === 'P1').porusenia.length, 0);
  assert.equal(TEXT_STAVU.pri_predaji, 'pri predaji');
});

test('v1.1: jeden zoznam P1 s časťami (kde), bez P1b; P3 cash = úloha Likvidita', () => {
  const v11 = {
    P1_ulohy: { zoznam: { Jadro: { kde: ['EIC'], test: 'široký index' }, Likvidita: { kde: ['EIC', 'IBKR'], test: 'trieda cash' } } },
    P3_cash: { pasmo_min: 0.05, pasmo_max: 0.2, zaklad: 'celok', do_cash_sa_rata_ulohy: ['Likvidita'], test: 'na konci mesiaca', mimo_pasma: 'nepredáva sa' },
  };
  const b = parametre(v11, pct);
  assert.deepEqual(b.map((x) => x.pravidlo), ['P1', 'P3']);
  assert.match(b[0].nazov, /celý fond/);
  assert.deepEqual(b[0].riadky, [['Jadro (EIC)', 'široký index'], ['Likvidita (EIC, IBKR)', 'trieda cash']]);
  assert.equal(Object.fromEntries(b[1].riadky)['do cash sa ráta'], 'pozície s úlohou Likvidita');
});

// Počítadlo P4(b), úloha 79
const P4B = {
  rok: 2026, datum_casti: { EIC: '2026-12-12', IBKR: '2026-12-15' }, limit_eur: 500,
  zisk_pod_rok_eur: 120.5, strata_pod_rok_eur: -30, vysledok_nad_rok_eur: 80, zostava_eur: 379.5, nad_limitom: false,
  casti: {
    EIC: { zisk_pod_rok_eur: 0.5, strata_pod_rok_eur: 0, vysledok_nad_rok_eur: 80 },
    IBKR: { zisk_pod_rok_eur: 120, strata_pod_rok_eur: -30, vysledok_nad_rok_eur: 0 },
  },
  predaje: [
    { datum: '2026-11-24', cast: 'EIC', ucet: 'eic-1', ticker: 'SVET', typ: 'predaj_poplatok', kusy: 0.1, datum_nakupu: '2022-06-24', nad_rok: true, prijem_eur: 100, zisk_eur: 80 },
    { datum: '2026-11-20', cast: 'IBKR', ucet: 'ibkr', ticker: 'AKC', typ: 'predaj', kusy: 1, datum_nakupu: '2026-06-24', nad_rok: false, prijem_eur: 400, zisk_eur: 120 },
  ],
  chyby: [],
};
const panelP4b = (p4b) => najdi({ deti: obsah(el, { ...SULAD, p4b }, POLICY) }, (n) => n.attrs?.id === 'pocitadlo-p4b');

test('79: počítadlo ukazuje zisk roka, limit, zostatok, časti a predaje', () => {
  const t = text(panelP4b(P4B));
  assert.match(t, /Realizovaný zisk 2026 120,50 € z 500 €/);
  assert.match(t, /Do limitu zostáva 379,50 €/);
  assert.match(t, /EICk 12\. 12\. 2026/);
  assert.match(t, /Predaje v roku 2026 \(2\)/);
  assert.match(t, /SVETna poplatok24\. 6\. 2022nad rok80,00 €/);
  assert.equal(panelP4b(P4B).tag, 'details'); assert.equal(panelP4b(P4B).attrs.open, false);
  assert.match(text(panelP4b({ ...P4B, rok: 2027 })), /Realizovaný zisk 2027/);
  assert.deepEqual(pocitadlo(P4B), { stav: 'ok', podiel: 0.241, sirka: 24 });
});

test('79: prekročený limit, merač najviac 100 %', () => {
  const nad = { ...P4B, zisk_pod_rok_eur: 650, zostava_eur: 0, nad_limitom: true };
  assert.match(text(panelP4b(nad)), /Limit prekročený o 150,00 €/);
  assert.equal(panelP4b(nad).attrs.open, true);
  assert.equal(pocitadlo(nad).stav, 'nad'); assert.equal(pocitadlo(nad).sirka, 100);
});

test('79: neúplné dáta ukážu chybu, nie nulu; staršie dáta bez p4b panel nemajú', () => {
  const nic = { zisk_pod_rok_eur: null, strata_pod_rok_eur: null, vysledok_nad_rok_eur: null };
  const t = text(panelP4b({ ...P4B, ...nic, zostava_eur: null, nad_limitom: null, casti: { IBKR: nic }, predaje: [], chyby: ['AKC 2026-11-20: chýba kurz USD/EUR'] }));
  assert.match(t, /Súčet sa nedá určiť: AKC 2026-11-20: chýba kurz USD\/EUR/);
  assert.doesNotMatch(t, /0,00 €/);
  assert.equal(panelP4b(undefined), null);
});
