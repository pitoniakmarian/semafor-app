// Kam s novými peniazmi (úlohy 49a–49c): pri zadanom vklade ukáže priestor podľa P3 (pásmo cash), P2 (limity)
// a P1 (úlohy povolené v časti). Čisté funkcie nad derived/pozicie.json a platnou politikou; testy v tests/nove-peniaze.test.js.
//
// Počíta appka, nie semafor-data, lebo vstupom je suma zadaná na obrazovke. Váhy a cash sa neprepočítavajú,
// berú sa z modulu Pozície (ten istý výpočet ako snapshot).
//
// Pravidlá výpočtu:
// - Všetko sa meria voči celku PO vklade (P2: váha v deň nákupu).
// - P3 nad pásmom: vklad ide do pozícií; pod pásmom: do cash (najviac po horný okraj); v pásme: rozsah, pri ktorom
//   cash ostane v pásme. Rozhoduje stav cash pred vkladom, tak ako znie pravidlo.
// - Výsledok pozná len dva smery peňazí: do cash a do pozícií. Predaj nemá v údajoch ako vzniknúť (49b).
// - Semafor do výpočtu nevstupuje (49c); obrazovka ho ukazuje cez riadokSemaforu.
// - Limit priamej akcie ráta aj podiel tej istej firmy cez ETF (P2 v1.2, úloha 49d) z derived/prekrytie.json. Keď súbor alebo
//   niektorý rozpis chýba, priestor je horný odhad (cez_etf_uplne false). Pri novej akcii firmu nepoznáme, podiel sa neodpočíta.

export const SUBOR_POZICII = 'derived/pozicie.json';
export const SUBOR_PREKRYTIA = 'derived/prekrytie.json';
export const PODPOROVANA_VERZIA = 1;
export const CASTI = ['IBKR', 'EIC'];
export const MAX_VEK_DNI = 14;

const NAZOV_ULOHY = { Tematicka_stavka: 'Tematická stávka', Naklon: 'Náklon' };
const nazovUlohy = (k) => NAZOV_ULOHY[k] ?? k;
const orez = (x, od, po) => Math.min(Math.max(x, od), po);

export function chybaVstupov(d, policy) {
  if (!d || typeof d !== 'object') return 'Súbor pozícií je prázdny alebo nečitateľný.';
  if (d.verzia !== PODPOROVANA_VERZIA) return `Nepodporovaná verzia súboru pozícií (${d.verzia ?? '?'}); appka pozná verziu ${PODPOROVANA_VERZIA}.`;
  if (!Array.isArray(d.pozicie) || !(d.celok > 0) || !d.p3) return 'Súbor pozícií nemá pozície, celok alebo cash (P3).';
  if (!policy?.P1_ulohy?.zoznam || !policy.P2_limity || !policy.P3_cash) return 'Politika sa nepodarila načítať, priestor sa bez nej nedá určiť.';
  return null;
}

// Suma z poľa („1 500,50“) alebo null. Bodka s tromi číslicami („1.500“) je nejednoznačná, preto neplatí.
export function sumaZTextu(t) {
  const s = String(t ?? '').replace(/[\s\u00a0€]/g, '').replace(',', '.');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 ? n : null;
}

// Rozdelenie vkladu medzi cash a pozície podľa P3.
function rozdelenie({ vklad, celok, cash, min, max }) {
  const po = celok + vklad;
  const podiel = cash / celok;
  const stav = podiel > max ? 'nad' : podiel < min ? 'pod' : 'v';
  const trebaMin = orez(min * po - cash, 0, vklad);
  const miestoMax = orez(max * po - cash, trebaMin, vklad);
  const cashOd = stav === 'pod' ? miestoMax : trebaMin;
  const cashDo = stav === 'nad' ? trebaMin : miestoMax;
  const podielOd = (cash + cashOd) / po;
  const podielDo = (cash + cashDo) / po;
  const e = 1e-9;
  return {
    stav, podiel_pred: podiel, min, max,
    cash_od: cashOd, cash_do: cashDo, pozicie_od: vklad - cashDo, pozicie_do: vklad - cashOd,
    podiel_po_od: podielOd, podiel_po_do: podielDo,
    v_pasme_po: podielOd >= min - e && podielDo <= max + e,
    vklad_do_pasma: stav === 'nad' ? cash / max - celok : null,   // vklad celý do pozícií, ktorý by cash vrátil na horný okraj
  };
}

export function priestor({ vklad, cast, pozicie: d, policy, prekrytie = null }) {
  if (!Number.isFinite(vklad) || vklad <= 0) throw new Error('Vklad musí byť kladná suma.');
  if (!CASTI.includes(cast)) throw new Error(`Neznáma časť fondu: ${cast}`);
  const po = d.celok + vklad;
  const p2 = policy.P2_limity;
  const p3 = rozdelenie({ vklad, celok: d.celok, cash: d.p3.cash_eur, min: policy.P3_cash.pasmo_min, max: policy.P3_cash.pasmo_max });
  const cashUlohy = policy.P3_cash.do_cash_sa_rata_ulohy ?? ['Likvidita'];
  const triedyAkcie = p2.akcia_max_plati_pre_triedy ?? ['akcie'];
  const TEMATICKA = nazovUlohy('Tematicka_stavka');

  const tematickeSpolu = d.pozicie.filter((p) => p.uloha === TEMATICKA).reduce((a, p) => a + p.hodnota_eur, 0);
  const hodnotaTitulu = (isin) => d.pozicie.filter((p) => p.isin === isin).reduce((a, p) => a + p.hodnota_eur, 0);

  // Firma priamej akcie: hodnota všetkých jej priamych titulov a podiel cez ETF v EUR.
  const firma = (isin) => {
    const f = (prekrytie?.firmy ?? []).find((x) => (x.priame ?? []).some((p) => p.isin === isin));
    return { priamo: (f ? f.priame.map((p) => p.isin) : [isin]).reduce((a, i) => a + hodnotaTitulu(i), 0), cezEtf: f?.cez_etf_eur ?? 0 };
  };

  // Najmenší zo stropov; dôvod = strop, ktorý rozhodol.
  const najmensi = (stropy) => {
    const s = stropy.reduce((a, b) => (b.eur < a.eur ? b : a));
    return { najviac: Math.max(0, s.eur), dovod: s.dovod };
  };
  const stropP3 = { eur: p3.pozicie_do, dovod: p3.pozicie_do > 0 ? 'celý priestor vkladu pre pozície' : 'P3: vklad ide do cash' };
  const stropAkcie = (uz, cezEtf = 0) => (p2.akcia_max == null ? [] : [{ eur: p2.akcia_max * po - uz, dovod: cezEtf > 0 ? 'P2: limit akcie vrátane podielu cez ETF' : 'P2: limit priamej akcie' }]);
  const stropTematiky = (uz) => [
    ...(p2.tematicka_pozicia_max == null ? [] : [{ eur: p2.tematicka_pozicia_max * po - uz, dovod: 'P2: limit tematickej pozície' }]),
    ...(p2.tematicke_spolu_max == null ? [] : [{ eur: p2.tematicke_spolu_max * po - tematickeSpolu, dovod: 'P2: limit tematických stávok spolu' }]),
  ];

  const ulohy = Object.entries(policy.P1_ulohy.zoznam).map(([kluc, u]) => {
    const kde = Array.isArray(u.kde) ? u.kde : CASTI;
    const zaklad = { kluc, nazov: nazovUlohy(kluc), kde, test: u.test ?? '', povolena: kde.includes(cast), cash: cashUlohy.includes(kluc), najviac_akcia: null };
    if (!zaklad.povolena) return { ...zaklad, najviac: 0, dovod: `P1: len v časti ${kde.join(', ')}` };
    if (zaklad.cash) return { ...zaklad, najviac: p3.cash_do, dovod: p3.cash_do > 0 ? 'P3: miesto v pásme cash' : 'P3: vklad ide do pozícií' };
    const stropy = kluc === 'Tematicka_stavka' ? [stropP3, ...stropTematiky(0)] : [stropP3];
    // nová priama akcia v tejto úlohe má navyše limit akcie
    return { ...zaklad, ...najmensi(stropy), najviac_akcia: najmensi([...stropy, ...stropAkcie(0)]).najviac };
  });

  const povolene = new Set(ulohy.filter((u) => u.povolena).map((u) => u.nazov));
  const cashNazvy = new Set(cashUlohy.map(nazovUlohy));
  const tituly = d.pozicie.filter((p) => p.isin && p.cast === cast && !cashNazvy.has(p.uloha)).map((p) => {
    const jeAkcia = triedyAkcie.includes(p.trieda);
    const f = jeAkcia ? firma(p.isin) : null;
    const zaklad = { cez_etf: f ? f.cezEtf / d.celok : null, isin: p.isin, ticker: p.ticker, nazov: p.nazov, uloha: p.uloha, vaha: p.vaha_celok, akcia: jeAkcia };
    if (!p.uloha || !povolene.has(p.uloha)) return { ...zaklad, najviac: 0, dovod: 'P1: titul nemá úlohu povolenú v tejto časti' };
    return { ...zaklad, ...najmensi([stropP3,
      ...(jeAkcia ? stropAkcie(f.priamo + f.cezEtf, f.cezEtf) : []),
      ...(p.uloha === TEMATICKA ? stropTematiky(p.hodnota_eur) : [])]) };
  });

  // Priame akcie, ktoré sú aj po vklade nad limitom: prílev je zastavený v oboch častiach.
  const zastavene = p2.akcia_max == null ? [] : (d.p2?.akcie ?? [])
    .map((a) => ({ ticker: a.ticker, vaha_po: (firma(a.isin).priamo + firma(a.isin).cezEtf) / po, cez_etf: firma(a.isin).cezEtf / po, limit: p2.akcia_max }))
    .filter((a) => a.vaha_po >= a.limit);

  return { vklad, cast, celok_po: po, p3, ulohy, tituly, zastavene, cez_etf_uplne: prekrytie?.rozpisy_uplne === true };
}

// Najbližšia tranža plánu návratu (P3) od daného dňa, alebo null.
export function dalsiaTranza(policy, dnes) {
  return (policy?.P3_cash?.plany ?? []).flatMap((p) => p.transe ?? [])
    .filter((t) => t.do >= dnes).sort((a, b) => a.do.localeCompare(b.do))[0] ?? null;
}

// Časti s dátami staršími ako MAX_VEK_DNI: [{ cast, datum, dni }].
export function stareData(d, dnes, dniMedzi) {
  return Object.entries(d.datum_casti ?? {}).map(([cast, datum]) => ({ cast, datum, dni: dniMedzi(datum, dnes) }))
    .filter((x) => x.dni > MAX_VEK_DNI);
}

// Text semaforu: len zobrazenie. semafor = null, alebo { suhrn, datum }.
export function riadokSemaforu(semafor, datum) {
  if (!semafor?.suhrn) return 'Zatiaľ sa nepočíta (fáza 3).';
  return `${semafor.suhrn}${semafor.datum ? ` (k ${datum(semafor.datum)})` : ''}`;
}
