// Token GitHubu je len v localStorage tohto zariadenia. Ostrá verzia aj /test/ majú
// rovnaký pôvod (origin), preto zdieľajú jeden token.

const KLUC_TOKEN = 'semafor.token';
const KLUC_VLASTNIK = 'semafor.vlastnik';

export function nacitajToken(uloz = globalThis.localStorage) {
  return uloz?.getItem(KLUC_TOKEN) || null;
}
export function ulozToken(token, uloz = globalThis.localStorage) {
  uloz.setItem(KLUC_TOKEN, token);
}
export function zmazToken(uloz = globalThis.localStorage) {
  uloz.removeItem(KLUC_TOKEN);
}
export function nacitajVlastnika(uloz = globalThis.localStorage) {
  return uloz?.getItem(KLUC_VLASTNIK) || null;
}
export function ulozVlastnika(v, uloz = globalThis.localStorage) {
  if (v) uloz.setItem(KLUC_VLASTNIK, v); else uloz.removeItem(KLUC_VLASTNIK);
}

// Odstráni medzery a úvodzovky, ktoré pribudnú pri kopírovaní z mobilu.
export function vycistiToken(vstup) {
  return String(vstup || '').trim().replace(/^["']|["']$/g, '').replace(/\s+/g, '');
}
