// Obrazovka Kontrolný rytmus: upozornenia (50a, 50d; jediné miesto v appke), štvrťročná revízia ako checklist (50c) a týždenný súhrn (50b).
// Zaškrtnutia sa ukladajú naraz tlačidlom do rytmus/revizie/<RRRR-Qn>.json v semafor-data.
import { SUBOR_RYTMU, PRIECINOK_SUHRNOV, skupinyUpozorneni, cestaRevizie, chybaSuboru, stavRevizie, prekazkaDokoncenia, suborRevizie, tyzdne, riadkyHodnoty } from './vypocet.js';
import { eur, pct, datum, cas, dnes } from '../../core/format.js';

export function vykresli({ el, data }) {
  const upozornenia = el('div', { id: 'upozornenia' }, el('p', { class: 'jemne' }, 'Načítavam upozornenia…'));
  const revizia = el('div', { id: 'revizia' });
  const suhrn = el('div', { id: 'suhrn' }, el('p', { class: 'jemne' }, 'Načítavam súhrn…'));
  if (data.gh) {
    nacitajRytmus(el, data.gh, upozornenia, revizia);
    nacitajSuhrny(el, data.gh, suhrn);
  } else for (const x of [upozornenia, suhrn]) x.replaceChildren(el('p', { class: 'chyba' }, 'Chýba prístup k dátam.'));
  return [el('h1', {}, 'Kontrolný rytmus'), el('h2', {}, 'Upozornenia'), upozornenia, revizia, el('h2', {}, 'Týždenný súhrn'), suhrn];
}

// Súbor, ktorý ešte nemusí existovať: { text, sha } alebo null.
const mozno = (sprava) => sprava.catch((e) => { if (e.status === 404) return null; throw e; });

async function nacitajRytmus(el, gh, upozornenia, revizia) {
  try {
    const d = JSON.parse(await gh.text(SUBOR_RYTMU));
    const chyba = chybaSuboru(d);
    if (chyba) throw new Error(chyba);
    upozornenia.replaceChildren(...obsahUpozorneni(el, d));
    await nacitajReviziu(el, gh, revizia, d);
  } catch (e) {
    upozornenia.replaceChildren(el('p', { class: e.status === 404 ? 'jemne' : 'chyba', role: 'alert' }, e.status === 404
      ? `Súbor ${SUBOR_RYTMU} ešte nie je v dátach (vytvorí ho najbližší import).` : `Upozornenia sa nepodarilo načítať: ${e.message || e}`));
  }
}

// ---------- Upozornenia ----------
// Riadok = čo sa deje; čo s tým, je po ťuknutí.
export function obsahUpozorneni(el, d) {
  const skupiny = skupinyUpozorneni(d.upozornenia);
  return [
    ...skupiny.flatMap((s) => [el('h3', {}, `${s.nazov} (${s.polozky.length})`),
      el('ul', { class: 'fronta' }, s.polozky.map((u) => el('li', { class: u.zavaznost, 'data-druh': u.druh },
        el('details', {}, el('summary', {}, u.text),
          el('div', {}, u.akcia),
          u.detail ? el('div', { class: 'jemne' }, u.detail) : null,
          el('div', { class: 'jemne' }, `Trvá od ${datum(u.od)}.`)))))]),
    el('p', { class: 'jemne' }, `${skupiny.length ? '' : 'Žiadne upozornenia. '}Stav k ${datum(d.dnes)}.`),
  ];
}

// ---------- Štvrťročná revízia ----------
// Zbalená, kým štvrťrok neskončí alebo keď je dokončená.
async function nacitajReviziu(el, gh, obal, d) {
  try {
    const subor = await mozno(gh.textSoSha(cestaRevizie(d.revizia.stvrtrok)));
    const s = { ...stavRevizie(subor && JSON.parse(subor.text)), sha: subor?.sha ?? null, uklada: false, sprava: null };
    const telo = el('div', {});
    obal.replaceChildren(el('details', { class: 'karta', open: dnes() > d.revizia.do && !s.dokoncene },
      el('summary', {}, el('strong', {}, `Štvrťročná revízia ${d.revizia.stvrtrok}`),
        el('span', { class: 'jemne' }, s.dokoncene ? ' · dokončená' : ` · termín ${datum(d.revizia.termin_od)} až ${datum(d.revizia.termin_do)}`)), telo));
    const prekresli = () => telo.replaceChildren(...obsahRevizie(el, d.revizia, s, { dnes: dnes(), prekresli, uloz }));
    const uloz = async (dokoncit) => {
      s.uklada = true; s.sprava = null; prekresli();
      const cesta = cestaRevizie(d.revizia.stvrtrok);
      const novy = suborRevizie({ stvrtrok: d.revizia.stvrtrok, prejdene: s.prejdene, poznamka: s.poznamka, dokoncit });
      const text = JSON.stringify(novy, null, 2) + '\n';
      const sprava = `revizia: ${d.revizia.stvrtrok}${dokoncit ? ' dokončená' : ''}`;
      try {
        s.sha = (s.sha ? await gh.aktualizuj(cesta, text, sprava, s.sha) : await gh.vytvor(cesta, text, sprava)).sha;
        s.dokoncene = novy.dokoncene;
        s.sprava = { text: dokoncit ? 'Revízia je dokončená. Upozornenie zmizne po prepočte (asi minútu).' : 'Uložené.' };
      } catch (e) { s.sprava = { chyba: true, text: e.message || String(e) }; }
      s.uklada = false; prekresli();
    };
    prekresli();
  } catch (e) {
    obal.replaceChildren(el('p', { class: 'chyba', role: 'alert' }, `Revíziu sa nepodarilo načítať: ${e.message || e}`));
  }
}

export function obsahRevizie(el, r, s, { dnes: den, prekresli, uloz }) {
  const prekazka = prekazkaDokoncenia(r, s.prejdene, den);
  const zamknute = !!s.dokoncene || s.uklada;
  return [
    el('p', { class: 'jemne', id: 'revizia-stav' }, s.dokoncene ? `Dokončená ${cas(s.dokoncene)}.`
      : `Prejdené ${r.polozky.filter((p) => s.prejdene.has(p.id)).length} z ${r.polozky.length}`),
    el('ul', { class: 'checklist' }, r.polozky.map((p) => el('li', { 'data-polozka': p.id },
      el('label', { class: 'zaskrtnutie' },
        el('input', { type: 'checkbox', checked: s.prejdene.has(p.id), disabled: zamknute,
          onchange: (ev) => { if (ev.target.checked) s.prejdene.add(p.id); else s.prejdene.delete(p.id); s.sprava = null; prekresli(); } }),
        el('strong', {}, p.nazov)),
      p.stav ? el('div', { class: `stav-polozky ${p.stav === 'ok' ? 'ok' : 'varovanie'}` }, p.stav === 'ok' ? '✓ v poriadku' : 'treba riešiť') : null,
      p.popis ? el('div', { class: 'jemne' }, p.popis) : null,
      p.id === 'limity' && p.riadky.length ? el('div', { class: 'jemne' }, `Zoznam je hore v časti Politika (${p.riadky.length}).`)
        : p.riadky.length ? el('ul', {}, p.riadky.map((x) => el('li', {}, x))) : null))),
    el('label', { class: 'pole' }, el('span', {}, 'Poznámka k revízii'),
      el('textarea', { rows: 3, value: s.poznamka, disabled: zamknute, oninput: (ev) => { s.poznamka = ev.target.value; } })),
    s.dokoncene ? null : el('div', { class: 'tlacidla' },
      el('button', { class: 'druhe', id: 'uloz-reviziu', disabled: s.uklada, onclick: () => uloz(false) }, s.uklada ? 'Ukladám…' : 'Uložiť'),
      el('button', { id: 'dokonci-reviziu', disabled: s.uklada || !!prekazka, onclick: () => uloz(true) }, 'Dokončiť revíziu')),
    prekazka && !s.dokoncene ? el('p', { class: 'jemne' }, prekazka) : null,
    s.sprava ? el('p', { class: s.sprava.chyba ? 'chyba' : 'ok', role: 'status' }, s.sprava.text) : null,
    el('p', { class: 'jemne' }, 'Verdikt k téze sa zapisuje revíziou zápisu v Denníku, nie tu.'),
  ].filter(Boolean);
}

// ---------- Týždenný súhrn ----------
async function nacitajSuhrny(el, gh, obal) {
  try {
    const zoznam = tyzdne((await mozno(gh.zoznam(PRIECINOK_SUHRNOV)) ?? []).map((p) => p.nazov));
    if (!zoznam.length) return obal.replaceChildren(el('p', { class: 'jemne' }, 'Prvý súhrn vznikne pri prvom importe po skončení týždňa.'));
    const telo = el('div', {});
    const ukaz = async (t) => {
      try { telo.replaceChildren(...obsahSuhrnu(el, JSON.parse(await gh.text(`${PRIECINOK_SUHRNOV}/${t}.json`)))); }
      catch (e) { telo.replaceChildren(el('p', { class: 'chyba', role: 'alert' }, `Súhrn sa nepodarilo načítať: ${e.message || e}`)); }
    };
    obal.replaceChildren(zoznam.length > 1 ? el('select', { 'aria-label': 'Týždeň', onchange: (ev) => ukaz(ev.target.value) },
      zoznam.map((t) => el('option', { value: t }, t))) : '', telo);
    await ukaz(zoznam[0]);
  } catch (e) { obal.replaceChildren(el('p', { class: 'chyba', role: 'alert' }, `Súhrny sa nepodarilo načítať: ${e.message || e}`)); }
}

export function obsahSuhrnu(el, s) {
  const riadky = riadkyHodnoty(s.hodnota);
  const suma = (n) => (n === null ? '—' : eur(n));
  return [
    el('p', { class: 'jemne' }, `${s.tyzden}: ${datum(s.od)} až ${datum(s.do)}, zostavený ${datum(s.vytvorene)}`),
    el('table', { id: 'suhrn-hodnota' },
      el('thead', {}, el('tr', {}, ['Časť', 'Hodnota', 'Vklady', 'Zmena'].map((x) => el('th', {}, x)))),
      el('tbody', {}, riadky.map((r) => el('tr', { 'data-cast': r.nazov },
        el('td', {}, r.nazov, r.datum ? el('div', { class: 'jemne' }, `k ${datum(r.datum)}${r.predbezne ? ', predbežne' : ''}`) : null),
        el('td', {}, suma(r.koniec)), el('td', {}, suma(r.toky)), el('td', {}, suma(r.zmena)))))),
    el('p', { class: 'jemne' }, riadky.some((r) => r.koniec === null) ? 'Pomlčka: časť nemá ocenenie na začiatku alebo konci týždňa. ' : '',
      'Zmena je bez vkladov a výberov, nie je to výkonnosť.'),
    el('details', {}, el('summary', {}, 'Podrobnosti týždňa'), ...podrobnosti(el, s)),
  ];
}

// Upozornenia, ktoré len trvajú, sa tu neopakujú: aktuálny zoznam je hore.
function podrobnosti(el, s) {
  const zoznam = (nazov, polozky, text) => (polozky.length ? [el('h3', {}, nazov), el('ul', {}, polozky.map((x) => el('li', {}, text(x))))] : []);
  return [
    s.cash_p3 ? el('p', {}, `Cash ${pct(s.cash_p3.podiel)} celku, pásmo P3 ${pct(s.cash_p3.min, 0)} až ${pct(s.cash_p3.max, 0)}.`) : null,
    ...zoznam('Nové upozornenia v týždni', s.upozornenia_nove, (u) => u.text),
    ...zoznam('Zápisy v denníku', s.zapisy, (z) => `${z.ticker} (${z.typ === 'demo' ? 'demo' : 'reálny'}, ${z.druh}, v${z.verzia})`),
    ...zoznam('Najbližších 30 dní', s.najblizsie, (x) => `${datum(x.datum)} ${x.text}`),
  ].filter(Boolean);
}
