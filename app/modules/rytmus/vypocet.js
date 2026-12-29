// Kontrolný rytmus (úlohy 50b, 50c): čisté funkcie obrazovky. Upozornenia, podklady revízie a súhrn počíta semafor-data.

export const SUBOR_RYTMU = 'derived/rytmus.json';
export const PRIECINOK_SUHRNOV = 'derived/suhrny';
export const cestaRevizie = (stvrtrok) => `rytmus/revizie/${stvrtrok}.json`;

export const chybaSuboru = (d) => (d?.verzia === 1 && Array.isArray(d.upozornenia) && d.revizia ? null
  : `${SUBOR_RYTMU}: neznáma verzia súboru (${d?.verzia ?? 'chýba'}).`);

// Upozornenia obrazovky v skupinách, prázdne skupiny vynechané. Každá informácia má jedno miesto: zastaraný import ukazuje
// Prehľad (počíta ho zo dňa v zariadení, funguje aj keď import nebeží), otvorenú revíziu ukazuje jej vlastná časť nižšie.
const SKUPINY = [
  ['Denník', ['falzifikator', 'horizont', 'mix_eic']],
  ['Politika', ['limit']],
  ['Semafor', ['semafor']],
  ['Lehoty', ['vyrocie_lotu']],
];
const INDE = ['zastarany_import', 'revizia'];
export function skupinyUpozorneni(upozornenia) {
  const zname = SKUPINY.flatMap(([, druhy]) => druhy);
  return [...SKUPINY.map(([nazov, druhy]) => ({ nazov, polozky: upozornenia.filter((u) => druhy.includes(u.druh)) })),
    { nazov: 'Ostatné', polozky: upozornenia.filter((u) => !zname.includes(u.druh) && !INDE.includes(u.druh)) }]
    .filter((s) => s.polozky.length);
}

// Uložený stav revízie; bez súboru prázdny.
export const stavRevizie = (ulozene) => ({ prejdene: new Set(ulozene?.prejdene ?? []), poznamka: ulozene?.poznamka ?? '', dokoncene: ulozene?.dokoncene ?? null });

// Prečo sa revízia ešte nedá dokončiť; null = dá.
export function prekazkaDokoncenia(revizia, prejdene, dnes) {
  if (dnes <= revizia.do) return 'Dokončiť sa dá až po konci štvrťroka.';
  const zostava = revizia.polozky.filter((p) => !prejdene.has(p.id)).length;
  return zostava ? `Neprejdené položky: ${zostava}.` : null;
}

export function suborRevizie({ stvrtrok, prejdene, poznamka, dokoncit, teraz = new Date() }) {
  const cas = teraz.toISOString();
  return { verzia: 1, stvrtrok, ulozene: cas, prejdene: [...prejdene].sort(), poznamka: poznamka.trim(), dokoncene: dokoncit ? cas : null };
}

// Názvy súborov súhrnov → týždne od najnovšieho.
export const tyzdne = (nazvy) => nazvy.map((n) => /^(\d{4}-W\d{2})\.json$/.exec(n)?.[1]).filter(Boolean).sort().reverse();

// Riadky tabuľky hodnoty; časť bez dát má hodnoty null.
export function riadkyHodnoty(h) {
  const cast = (nazov, c) => ({ nazov, koniec: c?.koniec.eur ?? null, datum: c?.koniec.datum ?? null, toky: c?.toky_eur ?? null, zmena: c?.zmena_bez_tokov_eur ?? null, predbezne: !!c?.koniec.predbezne });
  return [cast('EIC', h.EIC), cast('IBKR', h.IBKR),
    { nazov: 'Celok', koniec: h.celok?.koniec_eur ?? null, datum: null, toky: h.celok?.toky_eur ?? null, zmena: h.celok?.zmena_bez_tokov_eur ?? null, predbezne: false }];
}
