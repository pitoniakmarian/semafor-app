// Politika a súlad: pomocné čisté funkcie obrazovky (úlohy 44a–44c). Súlad a históriu verzií počíta
// semafor-data (engine/modules/politika → derived/politika.json); appka ich len zobrazuje.
// Parametre P1–P4 číta z config/policy/policy_v1_2.json. Testy v tests/politika.test.js.

export const SUBOR_POLITIKY = 'derived/politika.json';
export const PODPOROVANA_VERZIA = 1;

export function chybaSuboru(d) {
  if (!d || typeof d !== 'object') return 'Súbor súladu je prázdny alebo nečitateľný.';
  if (d.verzia !== PODPOROVANA_VERZIA) return `Nepodporovaná verzia súboru súladu (${d.verzia ?? '?'}); appka pozná verziu ${PODPOROVANA_VERZIA}.`;
  if (!Array.isArray(d.pravidla) || !Array.isArray(d.porusenia)) return 'Súbor súladu nemá pravidlá alebo porušenia.';
  return null;
}

export const TEXT_STAVU = { ok: 'v pravidlách', mimo: 'mimo pravidiel', pri_predaji: 'pri predaji', chyba_dat: 'chýbajú dáta' };

export const TYP_PREDAJA = { predaj: 'predaj', predaj_poplatok: 'na poplatok' };

// Počítadlo P4(b) (pole p4b, úloha 79): stav a šírka merača. null = staršie dáta bez počítadla.
export function pocitadlo(b) {
  if (!b) return null;
  if (b.zisk_pod_rok_eur === null) return { stav: 'chyba', podiel: null, sirka: 0 };
  const podiel = b.limit_eur > 0 ? b.zisk_pod_rok_eur / b.limit_eur : b.zisk_pod_rok_eur > 0 ? 1 : 0;
  return { stav: b.nad_limitom ? 'nad' : 'ok', podiel, sirka: Math.min(100, Math.round(podiel * 100)) };
}

// Porušenia zoskupené podľa pravidla v poradí pravidiel.
export function poruseniaPodlaPravidla(d) {
  return d.pravidla.map((p) => ({ ...p, porusenia: d.porusenia.filter((x) => x.pravidlo === p.id) }));
}

// Prelink na Pozície z riadku pravidla: tituly mimo pravidla. Dôvod ide len pri P1; P2 a P3 má pozícia na karte sama.
export function cielPravidla(p) {
  return { tituly: p.porusenia.map((x) => ({
    ...(x.isin ? { isin: x.isin } : { cash: p.id === 'P3' }), ...(x.cast ? { cast: x.cast } : {}),
    ...(p.id.startsWith('P1') ? { dovod: x.text } : {}) })) };
}

const NAZOV_ULOHY = { Tematicka_stavka: 'Tematická stávka', Naklon: 'Náklon' };
const nazov = (k) => NAZOV_ULOHY[k] ?? k;

// Parametre politiky v poradí P1–P4: [{ pravidlo, nazov, riadky: [[nazov, hodnota]] }]. pct = formát percent.
export function parametre(policy, pct) {
  if (!policy) return [];
  const out = [];
  const ulohy = (z) => Object.entries(z ?? {}).map(([k, v]) => [Array.isArray(v.kde) ? `${nazov(k)} (${v.kde.join(', ')})` : nazov(k), v.test ?? '']);
  if (policy.P1_ulohy) out.push({ pravidlo: 'P1', nazov: Array.isArray(Object.values(policy.P1_ulohy.zoznam ?? {})[0]?.kde) ? 'Úlohy pozícií (celý fond; v zátvorke časti, kde úloha smie byť)' : `Úlohy pozícií (${policy.P1_ulohy.plati_pre ?? 'IBKR'})`, riadky: ulohy(policy.P1_ulohy.zoznam) });
  if (policy.P1b_ulohy_eic) out.push({ pravidlo: 'P1b', nazov: `Úlohy titulov (${policy.P1b_ulohy_eic.plati_pre ?? 'EIC'})`, riadky: ulohy(policy.P1b_ulohy_eic.zoznam) });
  const p2 = policy.P2_limity;
  if (p2) out.push({ pravidlo: 'P2', nazov: 'Limit veľkosti pozície', riadky: [
    ['meria sa voči', p2.meria_sa_voci ?? '—'],
    ['priama akcia najviac', `${pct(p2.akcia_max, 0)} (triedy: ${(p2.akcia_max_plati_pre_triedy ?? []).join(', ')})`],
    ['tematická stávka najviac', `${pct(p2.tematicka_pozicia_max, 0)} na pozíciu, ${pct(p2.tematicke_spolu_max, 0)} spolu`],
    ['ETF v IBKR', p2.etf_ibkr_max == null ? 'bez limitu' : pct(p2.etf_ibkr_max, 0)],
    ['prekročenie rastom', p2.prekrocenie_rastom ?? '—'],
  ] });
  const p3 = policy.P3_cash;
  if (p3) out.push({ pravidlo: 'P3', nazov: 'Pásmo cash', riadky: [
    ['pásmo', `${pct(p3.pasmo_min, 0)} – ${pct(p3.pasmo_max, 0)}`],
    ['základ', p3.zaklad ?? '—'],
    ['do cash sa ráta', p3.do_cash_sa_rata_ulohy ? `pozície s úlohou ${p3.do_cash_sa_rata_ulohy.map(nazov).join(', ')}` : (p3.do_cash_sa_rata ?? []).join(', ')],
    ['test', p3.test ?? '—'],
    ['mimo pásma', p3.mimo_pasma ?? '—'],
  ] });
  const p4 = policy.P4_vynimocny_predaj;
  if (p4) out.push({ pravidlo: 'P4', nazov: 'Výnimočný predaj pred rokom držby', riadky: [
    ['platí pri držbe kratšej ako', `${p4.drzba_dni_menej_ako} dní`],
    ['podmienka', p4.podmienka ?? '—'],
    ['(a)', p4.a ?? '—'], ['(b)', `${p4.b ?? '—'} (${p4.b_rocne_oslobodenie_eur} € ročne)`], ['(c)', p4.c ?? '—'],
    ['nie je dôvodom', (p4.nie_je_dovodom ?? []).join('; ')],
  ] });
  return out;
}
