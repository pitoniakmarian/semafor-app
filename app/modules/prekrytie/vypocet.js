// Prekrytie (úlohy 51a–51c, 49d): čisté funkcie obrazovky. Čísla počíta semafor-data (engine/modules/prekrytie →
// derived/prekrytie.json, ten istý výpočet ako snapshot); appka ich len vyberá a zobrazuje.

export const SUBOR_PREKRYTIA = 'derived/prekrytie.json';

export function chybaPrekrytia(d) {
  if (!d || typeof d !== 'object') return 'Súbor prekrytí je prázdny alebo nečitateľný.';
  if (d.verzia !== 1) return `Nepodporovaná verzia súboru prekrytí (${d.verzia ?? '?'}).`;
  return ['tituly', 'matica', 'prekrytia', 'firmy', 'etf'].every((k) => Array.isArray(d[k])) ? null : 'Súbor prekrytí je neúplný.';
}

// Riadky matice: bez Likvidity (zhluk null), alebo všetky. Vráti [{ titul, bunky: [{ titul, r, n }] }].
export function vyrez(d, ajLikvidita = false) {
  const i = d.tituly.map((_, k) => k).filter((k) => ajLikvidita || d.tituly[k].zhluk !== null);
  return i.map((a) => ({ titul: d.tituly[a], bunky: i.map((b) => ({ titul: d.tituly[b], ...d.matica[a][b] })) }));
}

// Farba bunky: modrá kladná, oranžová záporná, sýtosť podľa veľkosti; pri nule splýva s pozadím.
export function farba(r) {
  if (r === null || r === undefined) return 'transparent';
  return `rgb(${r >= 0 ? '51 140 237' : '231 102 36'} / ${(Math.min(1, Math.abs(r)) * 0.75).toFixed(2)})`;
}

export const nadPrahom = (d, b) => b.r !== null && b.r >= d.prah;

// Firmy do tabuľky: najväčšie podľa súčtu, len tie, ktoré fond drží aspoň sčasti cez ETF.
export const najvacsieFirmy = (d, n = 10) => d.firmy.filter((f) => f.cez_etf > 0).slice(0, n);
