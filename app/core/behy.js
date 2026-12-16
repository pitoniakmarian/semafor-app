// Načítanie záznamov behov importu zo semafor-data (imports/runs/).
//   posledny.json        posledný večerný beh: čas, výsledok, každý zdroj s kontrolami a chybami (aj chyba sťahovania)
//   <zdroj>-<dátum>.json posledný záznam zdroja s novými dátami alebo chybou
// Čítajú sa len najnovšie súbory každého zdroja, nie celá história.

export const PRIECINOK_BEHOV = 'imports/runs';
const RE_BEH = /^([a-z]+)-(\d{4}-\d{2}-\d{2})\.json$/;

// Zo zoznamu súborov vyberie najnovší záznam každého zdroja (podľa dátumu dát v názve).
export function najnovsieZaznamy(nazvy) {
  const podla = new Map();
  for (const n of nazvy) {
    const m = RE_BEH.exec(n);
    if (!m) continue;
    const x = podla.get(m[1]);
    if (!x || m[2] > x.datum) podla.set(m[1], { zdroj: m[1], datum: m[2], nazov: n });
  }
  return [...podla.values()];
}

export async function nacitajBehy(gh) {
  const polozky = (await gh.zoznam(PRIECINOK_BEHOV)).filter((p) => p.typ === 'file');
  const nazvy = polozky.map((p) => p.nazov);
  const citaj = async (nazov) => {
    try { return JSON.parse(await gh.text(`${PRIECINOK_BEHOV}/${nazov}`)); }
    catch (e) {
      if (e && (e.druh === 'token' || e.druh === 'pristup' || e.druh === 'siet')) throw e;
      return { chyba_citania: e.message || String(e) };
    }
  };
  const [posledny, ...zaznamy] = await Promise.all([
    nazvy.includes('posledny.json') ? citaj('posledny.json') : Promise.resolve(null),
    ...najnovsieZaznamy(nazvy).map((z) => citaj(z.nazov)),
  ]);
  const zdroje = {};
  for (const z of zaznamy) if (z?.zdroj) zdroje[z.zdroj] = z;
  return { posledny, zdroje };
}
