// Pozície: pomocné čisté funkcie obrazovky (úlohy 42a–42d). Čísla počíta semafor-data
// (engine/modules/pozicie → derived/pozicie.json); appka ich len filtruje a formátuje, nič neprepočítava.
// Testy v tests/pozicie.test.js.

export const SUBOR_POZICII = 'derived/pozicie.json';
export const PODPOROVANA_VERZIA = 1;

export const VSETKO = '';

// Overí, že súbor má očakávaný tvar. Vráti text chyby alebo null.
export function chybaSuboru(d) {
  if (!d || typeof d !== 'object') return 'Súbor pozícií je prázdny alebo nečitateľný.';
  if (d.verzia !== PODPOROVANA_VERZIA) return `Nepodporovaná verzia súboru pozícií (${d.verzia ?? '?'}); appka pozná verziu ${PODPOROVANA_VERZIA}.`;
  if (!Array.isArray(d.pozicie)) return 'Súbor pozícií nemá zoznam pozícií.';
  return null;
}

// Text úlohy: úloha z politiky, alebo poznámka (napr. „mimo P1, odmena brokera (13e)“).
export const textUlohy = (p) => p.uloha ?? (p.uloha_poznamka ? `— ${p.uloha_poznamka}` : '—');

// Hodnoty pre filtre (v poradí výskytu, ktorý je zoradený podľa časti a hodnoty).
export function moznostiFiltra(pozicie) {
  const uniq = (f) => [...new Set(pozicie.map(f))];
  return { cast: uniq((p) => p.cast), uloha: uniq(textUlohy), trieda: uniq((p) => p.trieda ?? '?') };
}

export function filtruj(pozicie, { cast = VSETKO, uloha = VSETKO, trieda = VSETKO, lenP2 = false } = {}) {
  return pozicie.filter((p) => (cast === VSETKO || p.cast === cast)
    && (uloha === VSETKO || textUlohy(p) === uloha)
    && (trieda === VSETKO || (p.trieda ?? '?') === trieda)
    && (!lenP2 || p.nad_limitom_p2));
}

// Súčet vybraných pozícií: hodnota, váha v celku a nerealizovaný zisk (len pozície so ziskom).
export function sucet(pozicie) {
  const sZiskom = pozicie.filter((p) => p.nerealizovany_zisk_eur !== null && p.nerealizovany_zisk_eur !== undefined);
  return {
    pocet: pozicie.length,
    hodnota_eur: pozicie.reduce((a, p) => a + p.hodnota_eur, 0),
    vaha_celok: pozicie.reduce((a, p) => a + p.vaha_celok, 0),
    zisk_eur: sZiskom.length ? sZiskom.reduce((a, p) => a + p.nerealizovany_zisk_eur, 0) : null,
  };
}

const NAZOV_PRAVIDLA = { akcia_max: 'priama akcia', tematicka_pozicia_max: 'tematická stávka' };

// Označenia P2 pozície: [{text, nad}] — „priama akcia 8,6 % / limit 5 %“.
export function oznaceniaP2(p, pct) {
  return (p.p2 ?? []).map((k) => ({
    nad: !!k.nad_limitom,
    text: `${NAZOV_PRAVIDLA[k.pravidlo] ?? k.pravidlo} ${pct(k.vaha)} / limit ${pct(k.limit, 0)}`,
  }));
}

// Riadky súhrnu P2 nad zoznamom: len to, čo je nad limitom.
export function suhrnP2(d, pct) {
  const r = [];
  const p2 = d.p2 ?? {};
  for (const a of p2.akcie ?? []) {
    if (p2.akcia_max != null && a.vaha > p2.akcia_max) r.push(`${a.ticker}: priama akcia ${pct(a.vaha)} celku, limit ${pct(p2.akcia_max, 0)}`);
  }
  for (const t of p2.tematicke ?? []) {
    if (p2.tematicka_max != null && t.vaha > p2.tematicka_max) r.push(`${t.ticker}: tematická stávka ${pct(t.vaha)}, limit ${pct(p2.tematicka_max, 0)}`);
  }
  if (p2.tematicke_spolu_nad_limitom) r.push(`Tematické stávky spolu ${pct(p2.tematicke_spolu)}, limit ${pct(p2.tematicke_spolu_max, 0)}`);
  return r;
}

// Text o 1 roku držby: „celá nad 1 rok“, alebo „X ks pod 1 rok · celá od D (o N dní)“.
export function textRoka(p, { cislo, datum }) {
  if (!p.isin) return '';
  if (p.cele_nad_rok_od === 'teraz') return 'celá nad 1 rok';
  return `${cislo(p.kusy_pod_rok, 3)} ks pod 1 rok · celá od ${datum(p.cele_nad_rok_od)}`
    + (p.dni_do_cele_nad_rok != null ? ` (o ${p.dni_do_cele_nad_rok} dní)` : '');
}
