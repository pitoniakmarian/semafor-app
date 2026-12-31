// Test úloh P1 a kandidátov (úlohy 48c, 78): čisté funkcie obrazovky. Výsledky počíta semafor-data
// (engine/modules/test-p1 → derived/test_p1.json). Zadanie kandidáta = súbor kandidati/<ISIN>.json; jeho zápis spustí
// v semafor-data workflow kandidat.yml, ktorý stiahne ceny a test prepočíta.

export const SUBOR_TESTU = 'derived/test_p1.json';
export const ULOHY_KANDIDATA = { Kotva: 'Kotva', Naklon: 'Náklon' };
export const TEXT_VERDIKTU = { splna: 'spĺňa', nesplna: 'nespĺňa', nejasne: 'nejasné' };

const RE_ISIN = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
const RE_SYMBOL = /^[A-Z0-9][A-Z0-9^=-]{0,14}(\.[A-Z]{1,3})?$/;

export function chybaTestu(d) {
  if (!d || typeof d !== 'object') return 'Súbor testu je prázdny alebo nečitateľný.';
  if (d.verzia !== 1) return `Nepodporovaná verzia súboru testu (${d.verzia ?? '?'}).`;
  return Array.isArray(d.pozicie) && Array.isArray(d.kandidati) && Array.isArray(d.tlmenie) ? null : 'Súbor testu je neúplný.';
}

const velke = (v) => String(v ?? '').trim().toUpperCase();

// Formulár → { chyby, kandidat, cesta }
export function zadanie(f) {
  const kandidat = { isin: velke(f.isin), symbol: velke(f.symbol), uloha: f.uloha };
  const nahrada = velke(f.nahrada);
  if (nahrada) kandidat.nahrada = { symbol: nahrada, zaistena: !!f.zaistena };
  const chyby = [];
  if (!RE_ISIN.test(kandidat.isin)) chyby.push('ISIN má 12 znakov: dve písmená krajiny, deväť znakov a kontrolnú číslicu.');
  if (!RE_SYMBOL.test(kandidat.symbol)) chyby.push('Zadaj symbol z finance.yahoo.com aj s príponou burzy (Xetra má .DE).');
  if (!ULOHY_KANDIDATA[kandidat.uloha]) chyby.push('Vyber úlohu Kotva alebo Náklon.');
  if (nahrada && !RE_SYMBOL.test(nahrada)) chyby.push('Symbol náhrady nie je platný.');
  return { chyby, kandidat, cesta: `kandidati/${kandidat.isin}.json` };
}

// Výsledok pre ISIN: pozícia fondu alebo kandidát.
export function najdiIsin(d, isin) {
  const i = velke(isin);
  const p = d?.pozicie.find((x) => x.isin === i);
  if (p) return { druh: 'pozicia', ...p };
  const k = d?.kandidati.find((x) => x.isin === i);
  return k ? { druh: 'kandidat', ...k } : null;
}

// Je vo výsledku už presne toto zadanie? (Workflow beží asi minútu.)
export function hotove(d, k) {
  const x = d?.kandidati.find((y) => y.isin === k.isin);
  return !!x && x.symbol === k.symbol && x.uloha === k.uloha
    && (x.nahrada?.symbol ?? null) === (k.nahrada?.symbol ?? null) && !!x.nahrada?.zaistena === !!k.nahrada?.zaistena;
}

// Veta s číslom, ktoré rozhoduje o úlohe.
export function vetaTestu(t, pravidla, { pct, cislo }) {
  if (t.uloha === 'Kotva') return `downside capture ${pct(t.downside_capture, 0)}, limit ${pct(pravidla.kotva_downside_capture_max, 0)}`;
  if (t.uloha === 'Naklon') return `korelácia s Jadrom ${cislo(t.korelacia_jadro)}, limit ${cislo(pravidla.naklon_korelacia_max)}`;
  return null;
}

const AKCIOVE = ['akcie', 'ETF.akcie'];

// Test úlohy pred reálnym nákupom do formulára denníka: { stav, text } alebo null, keď sa test na zápis nevzťahuje.
// Pri Kotve rozhoduje stav PO nákupe: akciový titul sa stane súčasťou radu, voči ktorému sa meria.
export function testPredNakupom(d, { isin, uloha, trieda }, { pct, cislo }) {
  if (!ULOHY_KANDIDATA[uloha]) return null;
  if (!RE_ISIN.test(velke(isin))) return { stav: 'chyba', text: 'Test úlohy: doplň ISIN.' };
  if (!d) return { stav: 'chyba', text: 'Test úlohy sa nepodarilo načítať.' };
  const r = najdiIsin(d, isin), pr = d.pravidla, nazov = ULOHY_KANDIDATA[uloha];
  if (!r) return { stav: 'chyba', text: `Test úlohy ${nazov} pre tento titul ešte nebežal. Pred nákupom ho spusti v Politike, časť Test kandidáta.` };
  if (r.chyba) return { stav: 'chyba', text: `Test úlohy ${nazov} sa nedá vypočítať: ${r.chyba}.` };
  const slovo = (v) => TEXT_VERDIKTU[v] ?? TEXT_VERDIKTU.nejasne;
  if (uloha === 'Naklon') return { stav: r.naklon, text: `Test úlohy Náklon: ${slovo(r.naklon)}, korelácia s Jadrom ${cislo(r.korelacia_jadro)}, limit ${cislo(pr.naklon_korelacia_max)}.` };
  const limit = `limit ${pct(pr.kotva_downside_capture_max, 0)}`, po = r.po_nakupe;
  if (!po || (trieda && !AKCIOVE.includes(trieda))) return { stav: r.kotva, text: `Test úlohy Kotva: ${slovo(r.kotva)}, downside capture ${pct(r.downside_capture, 0)}, ${limit}.` };
  return { stav: po.kotva, text: `Test úlohy Kotva: po nákupe za ${cislo(po.velkost_eur, 0)} € ${slovo(po.kotva)}, downside capture ${pct(po.downside_capture, 0)} (pred nákupom ${pct(r.downside_capture, 0)}), ${limit}.` };
}

// Na čo si pri výsledku dať pozor.
export function vyhrady(t, pravidla) {
  const v = [];
  if (t.nahradenych_mesiacov) v.push(`Odhad: ${t.nahradenych_mesiacov} z ${t.mesiacov} mesiacov je náhrada ${t.nahrada.symbol}${t.nahrada.zaistena ? ', bez nákladu menového zaistenia' : ''}.`);
  if (t.mesiacov_poklesu < pravidla.min_mesiacov_poklesu) v.push(`Mesiacov poklesu akcií je ${t.mesiacov_poklesu}, test ich potrebuje aspoň ${pravidla.min_mesiacov_poklesu}.`);
  if (t.mesiacov !== undefined && !t.cely_2022) v.push('Chýba rok 2022, jediný dlhší medvedí trh v okne testu.');
  if (t.upozornenie) v.push(`${t.upozornenie[0].toUpperCase()}${t.upozornenie.slice(1)}.`);
  return v;
}
