// Slovenský formát čísel a dátumov (rovnaký ako snapshot v semafor-data). Čisté funkcie.

const RE_DATUM = /^\d{4}-\d{2}-\d{2}$/;

export function cislo(n, des = 2) {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  const s = Math.abs(n).toFixed(des).split('.');
  const cele = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return (n < 0 && Number(n.toFixed(des)) !== 0 ? '−' : '') + cele + (des ? ',' + s[1] : '');
}
export const eur = (n, des = 0) => `${cislo(n, des)} €`;
export const pct = (x, des = 1) => (x === null || x === undefined ? '—' : cislo(x * 100, des) + ' %');

export function datum(d) {
  if (!d || !RE_DATUM.test(d)) return d ?? '—';
  const [r, m, dd] = d.split('-').map(Number);
  return `${dd}. ${m}. ${r}`;
}

// Čas behu (ISO v UTC) v miestnom čase zariadenia: „14. 12. 2026 23:35“.
export function cas(iso) {
  if (!iso) return '—';
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return iso;
  const p = (n) => String(n).padStart(2, '0');
  return `${t.getDate()}. ${t.getMonth() + 1}. ${t.getFullYear()} ${p(t.getHours())}:${p(t.getMinutes())}`;
}

// Dnešný dátum zariadenia ako RRRR-MM-DD (miestny čas, nie UTC).
export function dnes(t = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`;
}

// Počet dní medzi dvoma dátumami RRRR-MM-DD (b − a).
export function dniMedzi(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}
