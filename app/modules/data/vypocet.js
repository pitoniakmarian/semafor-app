// Dáta a importy: stav každého zdroja z posledného behu (úlohy 45a, 45d). Čisté funkcie.

import { NAZOV_ZDROJA } from '../prehlad/vypocet.js';

const PORADIE = ['eic', 'ibkr', 'ceny', 'kurzy'];

// Texty chýb zdroja: chyba sťahovania, chyby prepočtu, dôvody odchýlok kontrol.
export function textyChyb(z) {
  const t = [];
  if (z?.stiahnutie && !z.stiahnutie.ok) t.push(`Sťahovanie: ${z.stiahnutie.chyba ?? 'neznáma chyba'}`);
  for (const c of z?.chyby ?? []) t.push(String(c));
  for (const k of z?.kontroly ?? []) {
    if (k.ok) continue;
    const dovody = (k.odchylky ?? []).map((o) => o.dovod).filter(Boolean);
    t.push(`${k.nazov}: ${dovody.length ? dovody.join('; ') : `${(k.odchylky ?? []).length} odchýlok`}`);
  }
  return t;
}

// Riadok na zdroj: posledný beh, výsledok, kontroly a texty chýb.
// Zdroj berie z posledny.json; ak tam chýba, zo záznamu zdroja (imports/runs/<zdroj>-<dátum>.json).
export function stavZdrojov({ posledny = null, zdroje = {} } = {}) {
  const nazvy = new Set([...Object.keys(zdroje), ...(posledny?.zdroje ?? []).map((z) => z.zdroj)]);
  return [...nazvy].sort((a, b) => (PORADIE.indexOf(a) + 1 || 99) - (PORADIE.indexOf(b) + 1 || 99)).map((zdroj) => {
    const vBehu = posledny?.zdroje?.find((z) => z.zdroj === zdroj) ?? null;
    const z = vBehu ?? zdroje[zdroj];
    return {
      zdroj,
      nazov: NAZOV_ZDROJA[zdroj] ?? zdroj,
      datum_dat: z?.datum_dat ?? null,
      datum_historie: z?.datum_historie ?? null,   // len kurzy: súbor ECB pred 2026
      posledny_beh: vBehu ? posledny.cas : z?.cas ?? null,
      odkaz: vBehu ? posledny.beh?.url ?? null : null,
      vysledok: z?.vysledok ?? null,
      stiahnutie: z?.stiahnutie ?? null,
      kontroly: (z?.kontroly ?? []).map((k) => ({ nazov: k.nazov, ok: k.ok, riadkov: k.riadkov,
        odchylky: k.odchylky ?? [], varovania: k.varovania ?? [] })),
      chyby: textyChyb(z),
      // posledný záznam s novými dátami alebo chybou (ak je iný ako posledný beh)
      zaznam: zdroje[zdroj] ? { datum_dat: zdroje[zdroj].datum_dat, cas: zdroje[zdroj].cas, vysledok: zdroje[zdroj].vysledok } : null,
    };
  });
}
