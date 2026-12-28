// Obrazovka Kam s novými peniazmi (úlohy 49a–49c): suma vkladu a časť → priestor podľa P3, P2 a P1.
// Ukazuje priestor, nevyberá titul. Semafor je len informácia a do výpočtu nevstupuje.
import { SUBOR_POZICII, SUBOR_PREKRYTIA, CASTI, chybaVstupov, sumaZTextu, priestor, dalsiaTranza, stareData, riadokSemaforu } from './vypocet.js';
import { eur, pct, datum, dnes, dniMedzi } from '../../core/format.js';

const vstup = { suma: '', cast: 'IBKR' };
const NADPIS = 'Kam s novými peniazmi';

// Stropy sa zaokrúhľujú nadol a minimá nahor, aby zobrazené číslo nikdy neprekročilo limit.
const najviac = (x) => eur(Math.floor(x + 1e-6));
const najmenej = (x) => eur(Math.ceil(x - 1e-6));

export function vykresli({ el, data }) {
  const obal = el('div', { id: 'nove-peniaze' }, el('h1', {}, NADPIS), el('p', { class: 'jemne' }, 'Načítavam pozície…'));
  const chyba = (t) => obal.replaceChildren(el('h1', {}, NADPIS), el('p', { class: 'chyba', role: 'alert' }, t));
  if (!data.gh) { chyba('Chýba prístup k dátam.'); return [obal]; }
  // Podiel akcie cez ETF (49d). Bez súboru obrazovka funguje ďalej a prizná horný odhad.
  const prekrytie = data.gh.text(SUBOR_PREKRYTIA).then(JSON.parse).then((x) => (x?.verzia === 1 && Array.isArray(x.firmy) ? x : null)).catch(() => null);
  Promise.all([data.gh.text(SUBOR_POZICII).then(JSON.parse), prekrytie])
    .then(([d, x]) => {
      const ch = chybaVstupov(d, data.policy);
      if (ch) throw new Error(ch);
      zobraz(el, obal, d, data, x);
    })
    .catch((e) => chyba(e.status === 404
      ? `Súbor ${SUBOR_POZICII} ešte nie je v dátach (vytvorí ho nočný import).`
      : `Priestor sa nepodarilo určiť: ${e.message || e}`));
  return [obal];
}

function zobraz(el, obal, d, data, prekrytie) {
  const vysledok = el('div', { id: 'priestor', 'aria-live': 'polite' });
  const prepocitaj = () => vysledok.replaceChildren(...obsah(el, { suma: vstup.suma, cast: vstup.cast, d, policy: data.policy, semafor: data.semafor ?? null, den: dnes(), prekrytie, prejdi: data.prejdi }));
  const tlacidla = CASTI.map((c) => el('button', {
    type: 'button', class: c === vstup.cast ? 'zvoleny' : 'druhe', 'data-cast': c, 'aria-pressed': String(c === vstup.cast),
    onclick: () => {
      vstup.cast = c;
      for (const b of tlacidla) {
        const zvolene = b.getAttribute('data-cast') === c;
        b.className = zvolene ? 'zvoleny' : 'druhe';
        b.setAttribute('aria-pressed', String(zvolene));
      }
      prepocitaj();
    },
  }, c));
  const dni = Object.entries(d.datum_casti ?? {});
  obal.replaceChildren(
    el('h1', {}, NADPIS),
    el('p', { class: 'jemne' }, `Celok ${eur(d.celok)} · `, dni.map(([c, x]) => `${c} k ${datum(x)}`).join(', '), ` · politika ${data.policy.verzia ?? '?'}`),
    el('div', { class: 'vklad' },
      el('label', { class: 'pole' }, el('span', {}, 'Vklad v EUR'),
        el('input', { id: 'vklad', type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: 'napr. 1 500', value: vstup.suma,
          oninput: (ev) => { vstup.suma = ev.target.value; prepocitaj(); } })),
      el('div', { class: 'pole' }, el('span', {}, 'Časť fondu'), el('div', { class: 'prepinac' }, tlacidla))),
    el('p', { class: 'jemne' }, 'Zadaj vklad, ktorý ešte nie je v dátach.'),
    vysledok);
  prepocitaj();
}

// Obsah pod vstupom (testuje sa bez prehliadača).
export function obsah(el, { suma, cast, d, policy, semafor, den, prekrytie = null, prejdi = () => {} }) {
  const stare = stareData(d, den, dniMedzi);
  const spolocne = [
    stare.length ? el('p', { class: 'varovanie', id: 'stare-data' },
      `Staré dáta: ${stare.map((x) => `${x.cast} ${x.dni} dní`).join(', ')}. Priestor sa môže líšiť od dnešného.`) : null,
  ].filter(Boolean);
  const info = el('div', { class: 'karta', id: 'semafor-info' },
    el('h2', {}, 'Semafor (len informácia)'),
    el('p', {}, riadokSemaforu(semafor, datum)),
    el('p', { class: 'jemne' }, 'Priestor vyššie nemení.'));

  if (!String(suma ?? '').trim()) return [...spolocne, info];
  const vklad = sumaZTextu(suma);
  if (vklad === null) return [...spolocne, el('p', { class: 'chyba', role: 'alert' }, 'Zadaj kladnú sumu, napríklad 1 500 alebo 1500,50.'), info];

  const v = priestor({ vklad, cast, pozicie: d, policy, prekrytie });
  return [...spolocne, kartaP3(el, v, policy, den), ...tabulkaUloh(el, v), ...tabulkaTitulov(el, v, prejdi), info,
    el('p', { class: 'jemne' }, 'Nič sa nepredáva; ukazuje sa len priestor pre vklad. Každý nákup potrebuje pred obchodom plný zápis v Denníku.')];
}

const rozsah = (od, po) => (najviac(po) === najmenej(od) || po - od < 1 ? najviac(po) : `${najmenej(od)} až ${najviac(po)}`);
const SMER = {
  nad: 'Cash je nad pásmom, vklad ide do pozícií.',
  pod: 'Cash je pod pásmom, vklad ide do cash.',
  v: 'Cash je v pásme. Rozsahy ho v ňom udržia.',
};

function kartaP3(el, v, policy, den) {
  const p = v.p3;
  const poVklade = p.podiel_po_do - p.podiel_po_od < 0.0005 ? pct(p.podiel_po_do) : `${pct(p.podiel_po_od)} až ${pct(p.podiel_po_do)}`;
  const tranza = p.stav === 'nad' && !p.v_pasme_po ? dalsiaTranza(policy, den) : null;
  return el('div', { class: `karta p3-vklad${p.stav === 'v' ? '' : ' mimo'}`, id: 'p3-vklad' },
    el('h2', {}, 'Rozdelenie vkladu (P3)'),
    el('p', {}, SMER[p.stav]),
    el('div', { class: 'horny-pas' },
      el('div', { class: 'dlazdica', id: 'do-pozicii' }, el('span', { class: 'jemne' }, 'Do pozícií'), el('strong', {}, rozsah(p.pozicie_od, p.pozicie_do))),
      el('div', { class: 'dlazdica', id: 'do-cash' }, el('span', { class: 'jemne' }, 'Do cash'), el('strong', {}, rozsah(p.cash_od, p.cash_do)))),
    el('p', { class: 'jemne' }, `Cash teraz ${pct(p.podiel_pred)}, po vklade ${poVklade}; pásmo ${pct(p.min, 0)}–${pct(p.max, 0)}.`),
    p.v_pasme_po ? null : el('p', { class: 'varovanie', id: 'p3-nestaci' },
      p.stav === 'nad' ? `Tento vklad cash do pásma nevráti, stačil by až vklad ${najmenej(p.vklad_do_pasma)}. Platí plán návratu.`
        : 'Tento vklad cash do pásma nevráti. Do cash ide aj ďalší vklad.',
      tranza ? ` Najbližšia tranža: ${eur(tranza.eur)} z hotovosti do ${datum(tranza.do)}.` : null));
}

function tabulkaUloh(el, v) {
  return [
    el('h2', {}, `Priestor podľa úlohy (${v.cast})`),
    el('p', { class: 'jemne' }, 'Sumy sú stropy z tohto vkladu a nesčítavajú sa.'),
    el('table', { id: 'priestor-ulohy' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Úloha (P1)'), el('th', {}, 'Najviac'))),
      el('tbody', {}, v.ulohy.map((u) => el('tr', { 'data-uloha': u.kluc, class: u.najviac > 0 ? '' : 'bez-miesta' },
        el('td', {}, el('strong', {}, u.nazov), el('div', { class: 'jemne' }, u.dovod),
          u.povolena && u.najviac > 0 && u.test ? el('div', { class: 'jemne' }, `Test P1: ${u.test}`) : null),
        el('td', {}, najviac(u.najviac),
          u.najviac_akcia !== null && u.najviac_akcia < u.najviac ? el('div', { class: 'jemne' }, `nová akcia ${najviac(u.najviac_akcia)}`) : null))))),
  ];
}

function tabulkaTitulov(el, v, prejdi) {
  const odkaz = (text, onclick) => el('button', { class: 'odkaz', type: 'button', onclick }, text);
  const jeAkcia = v.tituly.some((t) => t.akcia) || v.ulohy.some((u) => u.najviac_akcia > 0);
  return [
    el('h2', {}, `Priestor v dnešných tituloch (${v.cast})`),
    v.tituly.length ? el('table', { id: 'priestor-tituly' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Titul'), el('th', {}, 'Váha'), el('th', {}, 'Najviac'))),
      el('tbody', {}, v.tituly.map((t) => el('tr', { 'data-ticker': t.ticker, class: t.najviac > 0 ? '' : 'bez-miesta' },
        el('td', {}, el('strong', {}, odkaz(t.ticker, () => prejdi('pozicie', { tituly: [{ isin: t.isin, cast: v.cast }] }))), ` ${t.uloha ?? 'bez úlohy'}`, el('div', { class: 'jemne' }, t.dovod)),
        el('td', {}, pct(t.vaha), t.cez_etf >= 0.0005 ? el('div', { class: 'jemne' }, `+ ${pct(t.cez_etf)} cez ETF`) : null),
        el('td', {}, najviac(t.najviac))))))
      : el('p', { class: 'jemne' }, 'Žiadny titul mimo úlohy Likvidita.'),
    v.zastavene.length ? el('p', { class: 'varovanie', id: 'zastavene' },
      `Prílev zastavený (P2) v oboch častiach: ${v.zastavene.map((a) => `${a.ticker} ${pct(a.vaha_po)} po vklade${a.cez_etf >= 0.0005 ? ` vrátane ${pct(a.cez_etf)} cez ETF` : ''}, limit ${pct(a.limit, 0)}`).join('; ')}.`) : null,
    jeAkcia ? el('p', { class: 'jemne', id: 'cez-etf' }, v.cez_etf_uplne
      ? 'Limit akcie ráta aj podiel tej istej firmy cez ETF. Pri novej akcii ho odpočítaj zo sumy podľa '
      : 'Pri akciách je suma horný odhad: podiel firmy cez ETF nie je v dátach celý. Pozri ',
    odkaz(v.cez_etf_uplne ? 'Prekrytia' : 'Prekrytie', () => prejdi('prekrytie')), '.') : null,
  ].filter(Boolean);
}
