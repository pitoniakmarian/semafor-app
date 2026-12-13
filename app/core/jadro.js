// Načítanie jadra dát (derived/jadro/*.json) zo semafor-data.

export const PRIECINOK_JADRA = 'derived/jadro';

// Vráti { subory: {nazov: data}, prehlad: [{nazov, zaznamy, velkost, chyba}], zmena }.
// Chyba jedného súboru nezastaví ostatné; chyba tokenu či prístupu sa vyhodí.
export async function nacitajJadro(gh) {
  const polozky = (await gh.zoznam(PRIECINOK_JADRA))
    .filter((p) => p.typ === 'file' && p.nazov.endsWith('.json'))
    .sort((a, b) => a.nazov.localeCompare(b.nazov));

  const subory = {};
  const prehlad = await Promise.all(polozky.map(async (p) => {
    const kluc = p.nazov.replace(/\.json$/, '');
    try {
      const data = JSON.parse(await gh.text(p.cesta));
      subory[kluc] = data;
      return { nazov: kluc, zaznamy: pocetZaznamov(data), velkost: p.velkost, chyba: null };
    } catch (e) {
      if (e && (e.druh === 'token' || e.druh === 'pristup' || e.druh === 'siet')) throw e;
      return { nazov: kluc, zaznamy: null, velkost: p.velkost, chyba: e.message || String(e) };
    }
  }));

  let zmena = null;
  try { zmena = await gh.poslednaZmena(PRIECINOK_JADRA); } catch { /* dátum je doplnok */ }
  return { subory, prehlad, zmena };
}

export function pocetZaznamov(data) {
  if (Array.isArray(data)) return data.length;
  if (data && typeof data === 'object') return Object.keys(data).length;
  return 1;
}
