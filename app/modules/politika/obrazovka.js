// Obrazovka Politika (úlohy 44a–44c): stav pravidiel s prelinkom na Pozície, testy úloh P1, parametre a história verzií.
// Súlad a história sú z derived/politika.json (semafor-data, ten istý výpočet ako snapshot pre Claude);
// parametre z config/policy/policy_v1_2.json. Modul hlási porušenie, nerozhoduje a nenavrhuje predaj.
import { SUBOR_POLITIKY, chybaSuboru, poruseniaPodlaPravidla, cielPravidla, parametre, pocitadlo, TEXT_STAVU, TYP_PREDAJA } from './vypocet.js';
import { SUBOR_TESTU, ULOHY_KANDIDATA, TEXT_VERDIKTU, chybaTestu, zadanie, najdiIsin, hotove, vetaTestu, vyhrady } from './test_p1.js';
import { pct, eur, cislo, datum } from '../../core/format.js';

// Prelink vyzerá ako odkaz, správa sa ako tlačidlo (appka nemá adresy obrazoviek).
const odkaz = (el, text, onclick) => el('button', { class: 'odkaz', type: 'button', onclick }, text);

export function vykresli({ el, data }) {
  const obal = el('div', { id: 'politika' }, el('h1', {}, 'Politika'), el('p', { class: 'jemne' }, 'Načítavam súlad…'));
  if (!data.gh) {
    obal.replaceChildren(el('h1', {}, 'Politika'), el('p', { class: 'chyba' }, 'Chýba prístup k dátam.'));
    return [obal];
  }
  data.gh.text(SUBOR_POLITIKY).then(JSON.parse)
    .then((d) => {
      const chyba = chybaSuboru(d);
      if (chyba) throw new Error(chyba);
      const testy = el('div', { id: 'test-p1' });
      obal.replaceChildren(...obsah(el, d, data.policy, testy, data.prejdi));
      sekciaTestu({ el, gh: data.gh, obal: testy, prejdi: data.prejdi })
        .then(() => { if (data.ciel?.posun && obal.isConnected) window.scrollTo(0, data.ciel.posun); });
    })
    .catch((e) => obal.replaceChildren(el('h1', {}, 'Politika'),
      el('p', { class: 'chyba', role: 'alert' }, e.status === 404
        ? `Súbor ${SUBOR_POLITIKY} ešte nie je v dátach (vytvorí ho večerný import).`
        : `Súlad sa nepodarilo načítať: ${e.message || e}`),
      ...parametreAHistoria(el, null, data.policy)));
  return [obal];
}

export function obsah(el, d, policy, testy = null, prejdi = () => {}) {
  const skupiny = poruseniaPodlaPravidla(d);
  const dni = Object.entries(d.datum_casti ?? {});
  return [
    el('h1', {}, 'Politika'),
    el('p', { class: 'jemne', id: 'politika-verzia' },
      `Politika ${d.policy_verzia ?? '?'}${d.policy_platna_od ? `, platná od ${datum(d.policy_platna_od)}` : ''} · dáta `,
      dni.map(([c, x]) => `${c} k ${datum(x)}`).join(', ')),

    el('table', { id: 'stav-pravidiel' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Pravidlo'), el('th', {}, 'Stav'))),
      el('tbody', {}, skupiny.map((p) => {
        const popis = `${TEXT_STAVU[p.stav] ?? p.stav}${p.porusenia.length ? ` (${p.porusenia.length})` : ''}`;
        return el('tr', { 'data-pravidlo': p.id },
          el('td', {}, el('strong', {}, p.nazov), el('div', { class: 'jemne' }, p.neoverene)),
          el('td', { class: p.stav === 'mimo' ? 'varovanie' : p.stav === 'ok' ? 'ok' : 'jemne' },
            p.porusenia.length ? odkaz(el, popis, () => prejdi('pozicie', cielPravidla(p))) : popis));
      }))),
    el('p', { class: 'jemne' }, 'Modul hlási porušenie, nerozhoduje. Predaj ospravedlňuje iba vyvrátená téza (P4).'),

    ...pocitadloP4b(el, d.p4b),

    testy,

    ...parametreAHistoria(el, d, policy),
  ].filter(Boolean);
}

// Počítadlo P4(b) (úloha 79): realizovaný zisk roka z lotov pod rok voči limitu. Číslo počíta semafor-data.
function pocitadloP4b(el, b) {
  const p = pocitadlo(b);
  if (!p) return [];
  const suma = (n) => (n === null || n === undefined ? '?' : eur(n, 2));
  return [
    el('details', { class: p.stav === 'nad' ? 'karta pocitadlo nad' : 'karta pocitadlo', id: 'pocitadlo-p4b', open: p.stav !== 'ok' },
      el('summary', {}, el('strong', {}, `Realizovaný zisk ${b.rok}`), ' ',
        el('span', { class: p.stav === 'ok' ? 'jemne' : 'chyba' }, p.stav === 'chyba' ? 'neúplné dáta' : `${eur(b.zisk_pod_rok_eur, 2)} z ${eur(b.limit_eur)} (P4)`)),
      p.stav === 'chyba'
        ? el('p', { class: 'chyba' }, `Súčet sa nedá určiť: ${b.chyby.join('; ')}.`)
        : [
          el('div', { class: 'merac', role: 'img', 'aria-label': `Vyčerpané ${cislo(p.podiel * 100, 0)} % limitu` },
            el('span', { style: `width: ${p.sirka}%` })),
          el('div', {}, p.stav === 'nad' ? `Limit prekročený o ${eur(b.zisk_pod_rok_eur - b.limit_eur, 2)}.` : `Do limitu zostáva ${eur(b.zostava_eur, 2)}.`),
        ],
      el('p', { class: 'jemne' }, 'Zisk z lotov držaných menej ako rok, FIFO, bez poplatkov. Straty sa neodpočítavajú, loty nad rok sa nerátajú.'),
      el('table', {},
        el('thead', {}, el('tr', {}, el('th', {}, 'Časť'), el('th', {}, 'Zisk < 1 rok'), el('th', {}, 'Strata < 1 rok'), el('th', {}, 'Nad rok'))),
        el('tbody', {}, Object.entries(b.casti).map(([c, x]) => el('tr', { 'data-cast': c },
          el('td', {}, c, el('div', { class: 'jemne' }, `k ${datum(b.datum_casti[c])}`)),
          el('td', {}, suma(x.zisk_pod_rok_eur)), el('td', {}, suma(x.strata_pod_rok_eur)), el('td', {}, suma(x.vysledok_nad_rok_eur)))))),
      b.predaje.length ? el('details', {},
        el('summary', {}, `Predaje v roku ${b.rok} (${b.predaje.length})`),
        el('div', { class: 'loty' }, el('table', { class: 'tabulka-lotov' },
          el('thead', {}, el('tr', {}, el('th', {}, 'Predaj'), el('th', {}, 'Titul'), el('th', {}, 'Nákup'), el('th', {}, 'Zisk'))),
          el('tbody', {}, b.predaje.map((x) => el('tr', { class: x.nad_rok ? '' : 'pod-rok' },
            el('td', {}, datum(x.datum)),
            el('td', {}, x.ticker, el('div', { class: 'jemne' }, TYP_PREDAJA[x.typ] ?? x.typ)),
            el('td', {}, datum(x.datum_nakupu), el('div', { class: 'jemne' }, x.nad_rok ? 'nad rok' : 'pod rok')),
            el('td', {}, eur(x.zisk_eur, 2)))))))) : el('p', { class: 'jemne' }, `V roku ${b.rok} nie je v dátach žiadny predaj.`)),
  ];
}

// ---------- Testy úloh P1 a kandidátov (48c, 78) ----------
const triedaVerdiktu = (v) => (v === 'splna' ? 'ok' : v === 'nesplna' ? 'chyba' : 'jemne');
const CAKANIE = { krok: 10000, pokusov: 24 };

async function sekciaTestu({ el, gh, obal, prejdi }) {
  const s = { d: null, chyba: null, form: { isin: '', symbol: '', uloha: 'Kotva', nahrada: '', zaistena: false }, sprava: null, vysledok: null, bezi: false };
  const kresli = () => obal.replaceChildren(...obsahTestu(el, s, odosli, prejdi));
  const nacitaj = async () => {
    const d = JSON.parse(await gh.text(SUBOR_TESTU));
    const ch = chybaTestu(d);
    if (ch) throw new Error(ch);
    s.d = d;
  };
  async function odosli() {
    const znamy = najdiIsin(s.d, s.form.isin);
    if (znamy && !s.form.symbol.trim()) { s.vysledok = znamy.isin; s.sprava = null; return kresli(); }
    const { chyby, kandidat, cesta } = zadanie(s.form);
    if (chyby.length) { s.sprava = { chyba: true, text: chyby.join(' ') }; return kresli(); }
    s.bezi = true; s.vysledok = null; s.sprava = { text: 'Ukladám zadanie…' }; kresli();
    try {
      const text = JSON.stringify(kandidat, null, 2) + '\n';
      const stary = await gh.textSoSha(cesta).catch((e) => { if (e.status === 404) return null; throw e; });
      if (!stary) await gh.vytvor(cesta, text, `kandidát P1 ${kandidat.isin} z appky`);
      else if (stary.text !== text) await gh.aktualizuj(cesta, text, `kandidát P1 ${kandidat.isin} z appky`, stary.sha);
      s.sprava = { text: 'Zadanie je uložené. Sťahujem ceny a počítam test, trvá to asi minútu.' }; kresli();
      for (let i = 0; i < CAKANIE.pokusov && !hotove(s.d, kandidat); i++) {
        await new Promise((r) => setTimeout(r, CAKANIE.krok));
        if (!obal.isConnected) return;                 // používateľ medzitým odišiel z obrazovky
        await nacitaj().catch(() => {});               // výpadok siete pri čakaní nevadí
      }
      if (hotove(s.d, kandidat)) { s.vysledok = kandidat.isin; s.sprava = null; } else s.sprava = { chyba: true, text: 'Výsledok ešte neprišiel. Zadanie je uložené; otvor Politiku o pár minút znova.' };
    } catch (e) { s.sprava = { chyba: true, text: e.message || String(e) }; }
    s.bezi = false; kresli();
  }
  try { await nacitaj(); } catch (e) {
    s.chyba = e.status === 404 ? `Súbor ${SUBOR_TESTU} ešte nie je v dátach (vytvorí ho ranný import).` : `Test sa nepodarilo načítať: ${e.message || e}`;
  }
  kresli();
}

export function obsahTestu(el, s, odosli, prejdi = () => {}) {
  const nadpis = el('h2', {}, 'Testy úloh (P1)');
  if (s.chyba) return [nadpis, el('p', { class: 'jemne' }, s.chyba)];
  const { d } = s, pr = d.pravidla;
  const testovane = d.pozicie.filter((p) => p.verdikt);
  const vybrany = s.vysledok ? najdiIsin(d, s.vysledok) : null;
  return [
    nadpis,
    el('p', { class: 'jemne' }, `Spätný test dnešného zloženia, mesačne v EUR od ${mesiac(d.okno.od)} do ${mesiac(d.okno.do)}: ${d.okno.mesiacov} mesiacov, z toho ${d.okno.mesiacov_poklesu} poklesov akcií. Ukazuje minulosť, nie prognózu.`),
    el('table', { id: 'testy-pozicii' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Pozícia'), el('th', {}, 'Test'))),
      el('tbody', {}, testovane.map((p) => el('tr', { 'data-isin': p.isin },
        el('td', {}, el('strong', {}, odkaz(el, p.ticker, () => prejdi('pozicie', { tituly: [{ isin: p.isin, cast: p.cast }] }))), ` ${ULOHY_KANDIDATA[p.uloha]}`,
          el('div', { class: 'jemne' }, vetaTestu(p, pr, { pct, cislo })), vyhrady(p, pr).map((v) => el('div', { class: 'jemne' }, v))),
        el('td', { class: triedaVerdiktu(p.verdikt) }, TEXT_VERDIKTU[p.verdikt]))))),

    el('h3', {}, 'Test kandidáta'),
    formular(el, s, odosli),
    s.sprava ? el('p', { class: s.sprava.chyba ? 'chyba' : 'jemne', role: s.sprava.chyba ? 'alert' : 'status' }, s.sprava.text) : null,
    vybrany ? kartaTestu(el, vybrany, pr) : null,

    el('h3', {}, 'Tlmenie IBKR voči EIC (P0)'),
    el('table', { id: 'tlmenie', class: 'tlmenie' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Okno'), el('th', {}, 'Downside capture'), el('th', {}, 'Korelácia v poklese'), el('th', {}, 'Cieľ'))),
      el('tbody', {}, d.tlmenie.map(({ nazov, ibkr: x }) => el('tr', { 'data-okno': nazov },
        el('td', {}, nazov === 'cele' ? 'celé okno' : `posledných ${x.mesiacov} mes.`, el('div', { class: 'jemne' }, `${x.mesiacov_poklesu} poklesov`)),
        el('td', {}, pct(x.downside_capture, 0)), el('td', {}, cislo(x.korelacia_v_poklese)),
        el('td', { class: triedaVerdiktu(x.verdikt) }, TEXT_VERDIKTU[x.verdikt]))))),
    el('p', { class: 'jemne' }, `Cieľ: downside capture pod ${pct(pr.tlmenie_downside_capture_max, 0)} a korelácia v mesiacoch poklesu EIC pod ${cislo(pr.tlmenie_korelacia_v_poklese_max)}. Toto je spätný test dnešného zloženia; ročné hodnotenie podľa P0 ide zo skutočných výnosov.`),
    d.chyby.length ? el('p', { class: 'chyba' }, d.chyby.join('; ')) : null,
  ].flat(Infinity).filter(Boolean);
}

const mesiac = (m) => (m ? `${Number(m.slice(5))}/${m.slice(0, 4)}` : '—');

function formular(el, s, odosli) {
  const f = s.form;
  const vstup = (k, attrs) => el('input', { value: f[k], autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', disabled: s.bezi, oninput: (e) => { f[k] = e.target.value; }, ...attrs });
  const pole = (popis, v, pozn) => el('label', { class: 'pole' }, el('span', {}, popis), v, pozn ? el('span', { class: 'jemne' }, pozn) : null);
  return el('form', { id: 'form-kandidat', onsubmit: (e) => { e.preventDefault(); odosli(); } },
    pole('ISIN', vstup('isin', { id: 'kandidat-isin', maxlength: 12, required: true })),
    pole('Symbol na Yahoo', vstup('symbol', { id: 'kandidat-symbol' }), 'S príponou burzy, napr. .DE pre Xetru. Pri titule, ktorý už má výsledok, stačí ISIN.'),
    pole('Úloha', el('select', { id: 'kandidat-uloha', disabled: s.bezi, onchange: (e) => { f.uloha = e.target.value; } },
      Object.entries(ULOHY_KANDIDATA).map(([k, v]) => el('option', { value: k, selected: k === f.uloha }, v)))),
    el('details', { open: !!f.nahrada },
      el('summary', {}, 'Titul je mladší ako rok 2021'),
      pole('Symbol podobného staršieho titulu', vstup('nahrada', { id: 'kandidat-nahrada' }), 'Doplní mesiace pred vznikom titulu. Výsledok je potom odhad.'),
      el('label', { class: 'zaskrtnutie' }, el('input', { type: 'checkbox', checked: f.zaistena, disabled: s.bezi, onchange: (e) => { f.zaistena = e.target.checked; } }), ' Testovaný titul je menovo zaistený do EUR')),
    el('button', { type: 'submit', disabled: s.bezi }, s.bezi ? 'Počítam…' : 'Otestovať'));
}

function kartaTestu(el, t, pr) {
  const nazov = t.nazov ?? t.ticker ?? t.symbol;
  if (t.chyba) return el('div', { class: 'karta test-kandidata', 'data-isin': t.isin }, el('strong', {}, nazov), el('div', { class: 'jemne' }, t.isin), el('p', { class: 'chyba' }, `${t.chyba}.`));
  const veta = vetaTestu(t, pr, { pct, cislo });
  return el('details', { class: 'karta test-kandidata', 'data-isin': t.isin, open: true },
    el('summary', {}, el('strong', {}, nazov), ' ',
      t.verdikt ? el('span', { class: triedaVerdiktu(t.verdikt) }, `${ULOHY_KANDIDATA[t.uloha]}: ${TEXT_VERDIKTU[t.verdikt]}`) : null,
      veta ? el('div', { class: 'jemne' }, veta) : null),
    vyhrady(t, pr).map((v) => el('p', { class: 'varovanie' }, v)),
    el('table', { class: 'vysledok' }, el('tbody', {}, [
      ['ISIN', t.isin],
      ['Obdobie', `${mesiac(t.od)} až ${mesiac(t.do)}, ${t.mesiacov} mes., ${t.mesiacov_poklesu} poklesov`],
      ['Downside capture voči akciám fondu', pct(t.downside_capture, 0)],
      ...(t.po_nakupe ? [[`Po nákupe akciového titulu za ${eur(t.po_nakupe.velkost_eur)}`, `${pct(t.po_nakupe.downside_capture, 0)} (Kotva ${TEXT_VERDIKTU[t.po_nakupe.kotva]})`]] : []),
      ['Korelácia s Jadrom', cislo(t.korelacia_jadro)],
      ['Downside capture voči EIC', pct(t.downside_capture_eic, 0)],
      ['Korelácia s EIC', cislo(t.korelacia_eic)],
      ['Výnos ročne', pct(t.vynos_pa)],
      ['Max. prepad (mesačne)', pct(t.max_prepad)],
    ].map(([k, v]) => el('tr', {}, el('td', {}, k), el('td', {}, v))))),
    t.uloha === 'Naklon' ? el('p', { class: 'jemne' }, 'Druhú časť testu Náklonu, pomenovaný náklon a benchmark, dáva zápis v denníku.') : null,
    t.downside_capture < 0 ? el('p', { class: 'jemne' }, 'Záporný downside capture: titul v mesiacoch poklesu akcií v priemere rástol.') : null);
}

function parametreAHistoria(el, d, policy) {
  const bloky = parametre(policy, pct);
  return [
    el('h2', {}, 'Parametre'),
    bloky.length
      ? el('div', { id: 'parametre' }, bloky.map((b) => el('details', { class: 'karta', 'data-pravidlo': b.pravidlo },
        el('summary', {}, el('strong', {}, `${b.pravidlo} `), b.nazov),
        el('table', { class: 'parametre' }, el('tbody', {}, b.riadky.map(([k, v]) => el('tr', {}, el('td', { class: 'jemne' }, k), el('td', {}, v))))))))
      : el('p', { class: 'jemne' }, 'Parametre politiky sa nepodarilo načítať.'),
    el('p', { class: 'jemne' }, 'Strojový zápis politiky (config/policy/). Plné znenie je v projekte (claude/Investicna_politika_v1.2.md); politiku mení len Marián.'),

    el('h2', {}, 'História verzií'),
    d?.historia?.length
      ? el('ul', { class: 'historia', id: 'historia-verzii' }, d.historia.map((v) => el('li', { 'data-verzia': v.verzia },
        el('strong', {}, `${v.verzia ?? '?'} · ${datum(v.platna_od)}`), ` ${v.dovod_zmeny ?? ''}`,
        v.upravy_zapisu?.length
          ? el('ul', { class: 'jemne' }, v.upravy_zapisu.map((u) => el('li', {}, `${datum(u.datum)}: ${u.popis}`)))
          : null)))
      : el('p', { class: 'jemne', id: 'historia-verzii' }, 'História verzií je v derived/politika.json (vytvorí ho večerný import).'),
  ];
}
