// Faktory (úlohy 25a–25c): čisté funkcie obrazovky. Čísla počíta semafor-data (engine/modules/faktory → derived/faktory.json,
// ten istý výpočet ako snapshot); appka ich len vyberá a zobrazuje.

export const SUBOR_FAKTOROV = 'derived/faktory.json';

export function chybaFaktorov(d) {
  if (!d || typeof d !== 'object') return 'Súbor faktorov je prázdny alebo nečitateľný.';
  if (d.verzia !== 1) return `Nepodporovaná verzia súboru faktorov (${d.verzia ?? '?'}).`;
  return Array.isArray(d.riadky) && Array.isArray(d.tituly) && d.skore ? null : 'Súbor faktorov je neúplný.';
}

export const stlpce = (d, druh) => d.riadky.filter((r) => r.druh === druh);
export const preukazane = (b) => Math.abs(b.t) >= 2;

// Najsilnejšie preukázané expozície okrem trhu, od najväčšej.
export function hlavne(d, e) {
  if (e?.stav !== 'ok') return [];
  return d.faktory.filter((f) => f.id !== 'trh' && preukazane(e.bety[f.id])).map((f) => ({ ...f, ...e.bety[f.id] })).sort((a, b) => Math.abs(b.b) - Math.abs(a.b));
}
