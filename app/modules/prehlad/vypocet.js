// Prehľad: výpočty horného pásu, dátumov importu a fronty „treba urobiť“ (úlohy 43a, 43e, 43d).
// Čisté funkcie nad dátami jadra a záznamami behov; testy v tests/prehlad.test.js.

import { dniMedzi } from '../../core/format.js';

const PORADIE_ZDROJOV = ['eic', 'ibkr', 'ceny', 'kurzy'];
export const NAZOV_ZDROJA = { eic: 'EIC', ibkr: 'IBKR', ceny: 'Ceny', kurzy: 'Kurzy EUR (IBKR)' };
const poradie = (z) => { const i = PORADIE_ZDROJOV.indexOf(z); return i < 0 ? 99 : i; };

// ---------- 43a: horný pás ----------
// Hodnota časti = súčet stavu u brokera (pozície + hotovosť + časové rozlíšenie) k poslednému dňu dát časti,
// rovnako ako snapshot. Kontrola: pre každý účet sa súčet pozícií rovná stavu účtu u brokera
// (ocenenia so zdrojom broker_stav_uctu) s toleranciou na zaokrúhlenie.
// Každá pozícia je v jadre zaokrúhlená na centy zvlášť, preto sa súčet môže od stavu účtu líšiť o pár centov.
// Hodnota je rovnaká ako TOLERANCIA_EUR v semafor-data engine/core/kontrola.js (kontrola pri importe); meniť spolu.
export const TOLERANCIA_EUR = 0.05;

export function hornyPas({ ucty = [], stav_brokera = [], ocenenia = [], instrumenty = [] }, policy = {}) {
  const ucetPodlaId = new Map(ucty.map((u) => [u.id, u]));
  const cast = (ucet) => ucetPodlaId.get(ucet)?.broker ?? '?';
  const trieda = new Map(instrumenty.map((i) => [i.isin, i.trieda_aktiv]));

  const datumCasti = {};
  for (const s of stav_brokera) {
    const c = cast(s.ucet);
    if (!datumCasti[c] || s.datum > datumCasti[c]) datumCasti[c] = s.datum;
  }
  const aktualne = stav_brokera.filter((s) => s.datum === datumCasti[cast(s.ucet)]);

  const casti = {};
  const poUctoch = new Map();
  for (const s of aktualne) {
    casti[cast(s.ucet)] = (casti[cast(s.ucet)] ?? 0) + s.hodnota_eur;
    poUctoch.set(s.ucet, (poUctoch.get(s.ucet) ?? 0) + s.hodnota_eur);
  }
  const celok = Object.values(casti).reduce((a, b) => a + b, 0);

  const kontrolaUctov = [...poUctoch.entries()].map(([ucet, pozicie]) => {
    const d = datumCasti[cast(ucet)];
    const stav = ocenenia.filter((o) => o.ucet === ucet && o.datum === d && o.zdroj === 'broker_stav_uctu')
      .reduce((a, o) => a + o.hodnota_eur, 0);
    const maStav = ocenenia.some((o) => o.ucet === ucet && o.datum === d && o.zdroj === 'broker_stav_uctu');
    const rozdiel = maStav ? Math.round((pozicie - stav) * 100) / 100 : null;
    return { ucet, cast: cast(ucet), datum: d, pozicie_eur: pozicie, stav_uctu_eur: maStav ? stav : null, rozdiel_eur: rozdiel,
      sedi: maStav && Math.abs(rozdiel) <= TOLERANCIA_EUR };
  }).sort((a, b) => a.cast.localeCompare(b.cast) || a.ucet.localeCompare(b.ucet));
  const stavUctovSpolu = kontrolaUctov.reduce((a, u) => a + (u.stav_uctu_eur ?? 0), 0);

  // Cash voči pásmu P3 (triedy z policy; hotovosť bez ISIN = trieda cash).
  const p3 = policy.P3_cash ?? null;
  const doCash = new Set(p3?.do_cash_sa_rata ?? ['cash', 'ETF.cash']);
  const cashEur = aktualne.filter((s) => doCash.has(s.instrument ? trieda.get(s.instrument) : 'cash'))
    .reduce((a, s) => a + s.hodnota_eur, 0);
  const podiel = celok ? cashEur / celok : null;

  return {
    celok,
    casti,
    datum_casti: datumCasti,
    rozne_dni: new Set(Object.values(datumCasti)).size > 1,
    kontrola_uctov: kontrolaUctov,
    stav_uctov_spolu: stavUctovSpolu,
    sedi: kontrolaUctov.length > 0 && kontrolaUctov.every((u) => u.sedi),
    cash: p3 ? { eur: cashEur, podiel, min: p3.pasmo_min, max: p3.pasmo_max,
      v_pasme: podiel !== null && podiel >= p3.pasmo_min && podiel <= p3.pasmo_max } : null,
  };
}

// ---------- 43c: cash voči pásmu P3 ----------
// Prednostne z engine (derived/politika.json, pole p3: rovnaký výpočet ako Pozície a snapshot, pásmo z policy_v1_2.json).
// Kým súbor nie je, z horného pásu (jadro v appke), označené ako predbežné.
export function cashP3(suladSubor, pas) {
  const p = suladSubor?.p3;
  if (p && typeof p.podiel === 'number') {
    return { zdroj: 'engine', eur: p.cash_eur, podiel: p.podiel, min: p.min, max: p.max,
      nad_pasmom: !!p.nad_pasmom, pod_pasmom: !!p.pod_pasmom, v_pasme: !p.nad_pasmom && !p.pod_pasmom, do_cash_sa_rata: p.do_cash_sa_rata ?? [] };
  }
  const c = pas?.cash;
  if (!c) return null;
  return { zdroj: 'appka', eur: c.eur, podiel: c.podiel, min: c.min, max: c.max,
    nad_pasmom: c.podiel !== null && c.podiel > c.max, pod_pasmom: c.podiel !== null && c.podiel < c.min, v_pasme: c.v_pasme };
}

// ---------- 43e: dátum posledného importu pre každý zdroj ----------
// Dátum dát a výsledok z posledného behu (posledny.json); ak chýba, zo záznamu zdroja.
export function datumyImportu({ posledny = null, zdroje = {} } = {}) {
  const nazvy = new Set([...Object.keys(zdroje), ...(posledny?.zdroje ?? []).map((z) => z.zdroj)]);
  return [...nazvy].sort((a, b) => poradie(a) - poradie(b) || a.localeCompare(b)).map((zdroj) => {
    const vBehu = posledny?.zdroje?.find((z) => z.zdroj === zdroj) ?? null;
    const zaznam = zdroje[zdroj] ?? null;
    return {
      zdroj,
      nazov: NAZOV_ZDROJA[zdroj] ?? zdroj,
      datum_dat: vBehu?.datum_dat ?? zaznam?.datum_dat ?? null,
      posledny_beh: vBehu ? posledny.cas : zaznam?.cas ?? null,
      vysledok: vBehu?.vysledok ?? zaznam?.vysledok ?? null,
    };
  });
}

// Kurzy voči EUR: záznam behu nesie dátum súboru s históriou ECB pred 2026, nie deň posledného kurzu.
// Kurzy od 2026 prichádzajú s každým výpisom IBKR, preto sa deň berie z jadra (kurzy.json: [{ datum, zdroj, … }]).
export function poslednyKurz(kurzy) {
  return (Array.isArray(kurzy) ? kurzy : []).reduce((max, k) => (k.datum > (max ?? '') ? k.datum : max), null);
}

// Behy, v ktorých má zdroj kurzy datum_dat = deň posledného kurzu v jadre (null, ak ho jadro nemá)
// a datum_historie = dátum súboru ECB. Ostatné zdroje sa nemenia, vstup sa neprepisuje.
export function sDnomKurzov(behy, kurzy) {
  const den = poslednyKurz(kurzy);
  const uprav = (z) => (z?.zdroj === 'kurzy' ? { ...z, datum_dat: den, datum_historie: z.datum_dat ?? null } : z);
  const { posledny = null, zdroje = {} } = behy ?? {};
  return {
    ...behy,
    posledny: posledny?.zdroje ? { ...posledny, zdroje: posledny.zdroje.map(uprav) } : posledny,
    zdroje: Object.fromEntries(Object.entries(zdroje).map(([k, z]) => [k, uprav(z)])),
  };
}

// ---------- 43d: fronta „treba urobiť“ ----------
// Limity zastarania v dňoch (dnes − dátum). Večerný import beží po–pi; IBKR dáva výpis za predchádzajúci
// pracovný deň, takže bežne je dátum dát IBKR najviac 4 dni starý (po: štvrtok). EIC sa importuje ručne raz mesačne.
// Kurzy EUR prichádzajú s výpisom IBKR, majú teda rovnaký limit (deň z jadra, pozri sDnomKurzov).
export const LIMITY_ZASTARANIA = { beh: 4, ibkr: 4, ceny: 4, kurzy: 4, eic: 45 };

export function fronta({ posledny = null, zdroje = {} } = {}, dnes, limity = LIMITY_ZASTARANIA) {
  const polozky = [];

  // Červený beh importu: posledný beh skončil chybou (kontrola, prepočet alebo sťahovanie).
  if (posledny?.vysledok === 'chyba') {
    const zlyhane = (posledny.zdroje ?? []).filter((z) => z.vysledok === 'chyba').map((z) => NAZOV_ZDROJA[z.zdroj] ?? z.zdroj);
    polozky.push({
      druh: 'cerveny_beh',
      zavaznost: 'chyba',
      text: `Večerný import skončil chybou${zlyhane.length ? ` (${zlyhane.join(', ')})` : ''}.`,
      detail: posledny.chyba_behu ?? null,
      cas: posledny.cas,
      odkaz: posledny.beh?.url ?? null,
      akcia: 'Pozri Dáta: text chyby a kontroly.',
    });
  } else if (!posledny) {
    // Bez posledny.json: červený záznam zdroja (starší engine).
    for (const z of Object.values(zdroje).filter((z) => z.vysledok === 'chyba')) {
      polozky.push({ druh: 'cerveny_beh', zavaznost: 'chyba', text: `Import ${NAZOV_ZDROJA[z.zdroj] ?? z.zdroj} skončil chybou.`,
        detail: (z.chyby ?? [])[0] ?? null, cas: z.cas, odkaz: null, akcia: 'Pozri Dáta: text chyby a kontroly.' });
    }
  }

  // Expirovaný token IBKR: chyba 1012 pri sťahovaní.
  const ibkr = posledny?.zdroje?.find((z) => z.zdroj === 'ibkr');
  if (ibkr?.stiahnutie && !ibkr.stiahnutie.ok && (ibkr.stiahnutie.kod === '1012' || /\b1012\b/.test(ibkr.stiahnutie.chyba ?? ''))) {
    polozky.push({
      druh: 'token_ibkr',
      zavaznost: 'chyba',
      text: 'Token IBKR expiroval (chyba 1012): IBKR sa nesťahuje.',
      detail: ibkr.stiahnutie.chyba,
      cas: posledny.cas,
      odkaz: null,
      akcia: 'Obnov token v IBKR (Flex Web Service), vlož ho do tajomstva IBKR_FLEX_TOKEN v semafor-data a spusti import-vecer.',
    });
  }

  // Zastaraný import: posledný beh alebo dátum dát zdroja je starší ako limit.
  if (dnes) {
    const casBehu = posledny?.cas ?? Object.values(zdroje).map((z) => z.cas).filter(Boolean).sort().at(-1) ?? null;
    const vekBehu = casBehu ? dniMedzi(casBehu.slice(0, 10), dnes) : null;
    if (vekBehu === null || vekBehu > limity.beh) {
      polozky.push({ druh: 'zastarany_import', zavaznost: 'varovanie', zdroj: 'beh',
        text: vekBehu === null ? 'Večerný import ešte nebežal.' : `Večerný import nebežal ${vekBehu} dní.`,
        detail: null, cas: casBehu, odkaz: null, akcia: 'Skontroluj import-vecer v Actions semafor-data.' });
    }
    for (const r of datumyImportu({ posledny, zdroje })) {
      const limit = limity[r.zdroj];
      if (limit === undefined || !r.datum_dat) continue;
      const vek = dniMedzi(r.datum_dat, dnes);
      if (vek > limit) {
        polozky.push({ druh: 'zastarany_import', zavaznost: 'varovanie', zdroj: r.zdroj,
          text: `Dáta ${r.nazov} sú ${vek} dní staré (limit ${limit}).`,
          detail: null, cas: r.posledny_beh, odkaz: null,
          akcia: r.zdroj === 'eic' ? 'Nahraj mesačný export EIC.' : r.zdroj === 'kurzy' ? 'Kurzy prichádzajú s výpisom IBKR: skontroluj import IBKR.' : `Skontroluj zdroj ${r.nazov} a večerný import.` });
      }
    }
  }
  return polozky;
}

// Upozornenia modulu Rytmus (derived/rytmus.json, úlohy 50a, 50d) za vlastnými, zoradené podľa závažnosti.
// Zastaraný import počíta appka sama podľa dňa v zariadení (funguje aj keď import nebeží), preto sa z rytmu neberie.
const PORADIE_ZAVAZNOSTI = { chyba: 0, varovanie: 1, info: 2 };
export function spojFrontu(vlastna, rytmus) {
  const ine = (rytmus?.verzia === 1 ? rytmus.upozornenia : []).filter((u) => u.druh !== 'zastarany_import');
  return [...vlastna, ...ine].sort((a, b) => (PORADIE_ZAVAZNOSTI[a.zavaznost] ?? 1) - (PORADIE_ZAVAZNOSTI[b.zavaznost] ?? 1));
}
