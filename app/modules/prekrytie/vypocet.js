// Prekrytie (úlohy 51a–51c, 49d): čisté funkcie obrazovky. Čísla počíta semafor-data (engine/modules/prekrytie →
// derived/prekrytie.json, ten istý výpočet ako snapshot); appka ich len vyberá a zobrazuje.

export const SUBOR_PREKRYTIA = 'derived/prekrytie.json';

export function chybaPrekrytia(d) {
  if (!d || typeof d !== 'object') return 'Súbor prekrytí je prázdny alebo nečitateľný.';
  if (d.verzia !== 1) return `Nepodporovaná verzia súboru prekrytí (${d.verzia ?? '?'}).`;
  return ['tituly', 'matica', 'prekrytia', 'firmy', 'etf'].every((k) => Array.isArray(d[k])) ? null : 'Súbor prekrytí je neúplný.';
}

// Riadky matice: bez Likvidity (zhluk null), alebo všetky. Vráti [{ titul, bunky: [{ titul, r, n }] }].
// koniec = null: celé obdobie; inak index kĺzavého okna v d.korelacie_okna.okna.
export function vyrez(d, ajLikvidita = false, koniec = null) {
  const i = d.tituly.map((_, k) => k).filter((k) => ajLikvidita || d.tituly[k].zhluk !== null);
  const okno = koniec === null ? null : d.korelacie_okna.okna[koniec];
  const cislo = (a, b) => (okno ? zOkna(d, okno, a, b) : d.matica[a][b]);
  return i.map((a) => ({ titul: d.tituly[a], bunky: i.map((b) => ({ titul: d.tituly[b], ...cislo(a, b) })) }));
}

// Okno drží len dvojice nad uhlopriečkou v poradí (0,1), (0,2) … (1,2) …
function zOkna(d, okno, a, b) {
  const [i, j] = a < b ? [a, b] : [b, a];
  if (i === j) return { r: 1, n: null };
  const k = i * d.tituly.length - (i * (i + 1)) / 2 + (j - i - 1);
  return { r: okno.r[k], n: okno.malo[k] ?? d.korelacie_okna.mesiacov };
}

export const okna = (d) => d.korelacie_okna?.okna ?? [];

// Rozsah korelácie dvojice (ISIN) cez všetky okná, v ktorých sa dala spočítať.
export function rozsah(d, x, y) {
  const [a, b] = [x, y].map((q) => d.tituly.findIndex((t) => t.isin === q));
  const r = okna(d).map((o) => ({ do: o.do, r: zOkna(d, o, a, b).r })).filter((o) => o.r !== null).sort((p, q) => p.r - q.r);
  return r.length > 1 ? { min: r[0], max: r.at(-1) } : null;
}

export const mesiac = (m) => `${Number(m.slice(5))}/${m.slice(0, 4)}`;

// Farba bunky: modrá kladná, oranžová záporná, sýtosť podľa veľkosti; pri nule splýva s pozadím.
export function farba(r) {
  if (r === null || r === undefined) return 'transparent';
  return `rgb(${r >= 0 ? '51 140 237' : '231 102 36'} / ${(Math.min(1, Math.abs(r)) * 0.75).toFixed(2)})`;
}

export const nadPrahom = (d, b) => b.r !== null && b.r >= d.prah;

// Firmy do tabuľky: najväčšie podľa súčtu, len tie, ktoré fond drží aspoň sčasti cez ETF.
export const najvacsieFirmy = (d, n = 10) => d.firmy.filter((f) => f.cez_etf > 0).slice(0, n);
