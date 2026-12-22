// Obrazovka Dáta a importy: stav importov a chyby (45a, 45d), nahratie EIC CSV (45b), mapovanie inštrumentov (45c).
import { stavZdrojov } from './vypocet.js';
import { sDnomKurzov } from '../prehlad/vypocet.js';
import * as N from './nahratie.js';
import * as I from './mapovanie.js';
import { nazovUlohy } from '../dennik/model.js';
import { datum, cas } from '../../core/format.js';

const dnesBratislava = (t = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Bratislava' }).format(t);

export function vykresli({ el, data, citajSubor = (f) => f.text() }) {
  const gh = data.gh;
  const koren = el('div', { id: 'data' });
  const s = { rezim: 'stav', sprava: null, uklada: false,
    eic: { subory: [], datum: '', ucty: null, existujuce: null, chyba: null, hotovo: null },
    map: { config: null, sha: null, chyba: null, uprava: null, nacitane: false } };

  const prepinac = (moznosti, hodnota, onclick, nazov) => el('div', { class: 'prepinac', role: 'group', 'aria-label': nazov },
    Object.entries(moznosti).map(([k, v]) => el('button', { type: 'button', class: k === hodnota ? 'zvoleny' : 'druhe', 'data-rezim': k, onclick: () => onclick(k) }, v)));
  const pole = (popis, vstup, pozn = null) => el('label', { class: 'pole' }, el('span', {}, popis), vstup, pozn ? el('span', { class: 'jemne' }, pozn) : null);
  const sprava = () => (s.sprava ? el('p', { class: s.sprava.chyba ? 'chyba' : 'ok', role: s.sprava.chyba ? 'alert' : 'status', id: 'data-sprava' }, s.sprava.text) : null);

  // ---------- stav importov (45a, 45d) ----------
  function stav() {
    const riadky = stavZdrojov(sDnomKurzov(data.behy, data.jadro?.subory?.kurzy));
    const p = data.behy?.posledny;
    return [
      p ? el('p', { class: p.vysledok === 'ok' ? 'ok' : 'chyba', id: 'posledny-beh' },
        `Posledný večerný beh: ${cas(p.cas)} — ${p.vysledok === 'ok' ? 'bez chyby' : 'chyba'}`,
        p.beh?.url ? [' (', el('a', { href: p.beh.url, target: '_blank', rel: 'noopener' }, 'beh v Actions'), ')'] : null)
        : el('p', { class: 'jemne' }, 'Záznam posledného behu (imports/runs/posledny.json) zatiaľ nie je; zobrazené sú posledné záznamy zdrojov.'),
      p?.chyba_behu ? el('p', { class: 'chyba', role: 'alert' }, `Chyba behu: ${p.chyba_behu}`) : null,
      ...riadky.map((r) => el('section', { class: 'karta zdroj', 'data-zdroj': r.zdroj },
        el('h2', {}, r.nazov, ' ', el('span', { class: `stitok ${r.vysledok === 'ok' ? 'ok' : 'zle'}` }, r.vysledok === 'ok' ? 'OK' : r.vysledok ?? '?')),
        el('p', { class: 'jemne' }, `Dáta k ${datum(r.datum_dat)} · posledný beh ${cas(r.posledny_beh)}`,
          r.odkaz ? [' · ', el('a', { href: r.odkaz, target: '_blank', rel: 'noopener' }, 'Actions')] : null),
        r.datum_historie ? el('p', { class: 'jemne' }, `Od roku 2026 denne z výpisov IBKR. História pred rokom 2026: súbor ECB z ${datum(r.datum_historie)}, ďalej sa nesťahuje.`)
          : r.zaznam && r.zaznam.cas !== r.posledny_beh
          ? el('p', { class: 'jemne' }, `Posledné nové dáta alebo chyba: ${cas(r.zaznam.cas)} (${r.zaznam.vysledok})`) : null,
        r.chyby.length ? el('ul', { class: 'chyby', role: 'alert' }, r.chyby.map((t) => el('li', { class: 'chyba' }, t))) : null,
        r.kontroly.length ? el('ul', { class: 'kontroly' }, r.kontroly.map((k) => el('li', {},
          el('span', { class: k.ok ? 'ok' : 'chyba' }, k.ok ? '✓ ' : '✗ '), k.nazov,
          el('span', { class: 'jemne' }, ` (${k.riadkov ?? '?'} riadkov)`),
          k.varovania.length ? el('ul', {}, k.varovania.map((v) => el('li', { class: 'varovanie' }, v))) : null)))
          : el('p', { class: 'jemne' }, 'Bez kontrol.'))),
      el('h2', {}, 'Súbory jadra'),
      el('p', { class: 'jemne' }, `Posledná zmena jadra: ${cas(data.jadro?.zmena?.datum)}${data.jadro?.zmena ? ` (${data.jadro.zmena.sprava})` : ''}`),
      el('table', { id: 'subory-jadra' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Súbor'), el('th', {}, 'Záznamy'))),
        el('tbody', {}, (data.jadro?.prehlad ?? []).map((x) => el('tr', {},
          el('td', {}, `${x.nazov}.json`),
          el('td', { class: x.chyba ? 'chyba' : '' }, x.chyba ? x.chyba : String(x.zaznamy)))))),
    ];
  }

  // ---------- nahratie EIC CSV (45b) ----------
  async function nacitajEic() {
    const e = s.eic;
    try {
      const [ucty, zoznam] = await Promise.all([
        gh.text('config/accounts.json').then((t) => JSON.parse(t).ucty),
        gh.zoznam(N.PRIECINOK).catch((x) => { if (x.druh === 'pristup') return []; throw x; }),
      ]);
      e.ucty = ucty; e.existujuce = zoznam.filter((p) => p.typ === 'dir').map((p) => p.nazov); e.chyba = null;
    } catch (x) { e.chyba = x.message || String(x); }
    prekresli();
  }

  const kontrolaEic = () => N.priprav({ subory: s.eic.subory, ucty: s.eic.ucty ?? [], existujuce: s.eic.existujuce ?? [], datum: s.eic.datum, dnes: dnesBratislava() });

  async function vyberSubory(files) {
    s.eic.subory = await Promise.all([...files].map(async (f) => ({ nazov: f.name, text: await citajSubor(f) })));
    s.eic.datum = ''; s.eic.hotovo = null; s.sprava = null;
    prekresli();
  }

  async function odoslatEic() {
    const k = kontrolaEic();
    if (k.chyby.length || !k.vystup.length) { s.sprava = { chyba: true, text: k.chyby.join(' ') || 'Nie je čo odoslať.' }; return prekresli(); }
    s.uklada = true; s.sprava = null; prekresli();
    try {
      // Tesne pred zápisom znova: priečinok nesmie existovať (napr. nahratie z PC medzitým).
      const teraz = (await gh.zoznam(N.PRIECINOK).catch((x) => { if (x.druh === 'pristup') return []; throw x; }))
        .filter((p) => p.typ === 'dir').map((p) => p.nazov);
      if (teraz.includes(k.datum)) throw new Error(`${k.priecinok}/ už existuje; surové importy sa neprepisujú.`);
      const v = await gh.commitSuborov(k.vystup, `import EIC ${k.datum} z appky (${k.vystup.length} súborov, zmluvy maskované)`);
      s.eic.hotovo = { ...k, commit: v.commit };
      s.eic.existujuce = [...teraz, k.datum]; s.eic.subory = [];
      s.sprava = { chyba: false, text: `Uložené do ${k.priecinok}/ (${k.vystup.length} súborov, commit ${String(v.commit).slice(0, 7)}). Jadro ich prepočíta najbližší ranný import (po–pi 7:30).` };
    } catch (x) { s.sprava = { chyba: true, text: x.message || String(x) }; }
    s.uklada = false;
    prekresli();
    globalThis.scrollTo?.(0, 0);
  }

  function eic() {
    const e = s.eic;
    if (e.chyba) return [el('p', { class: 'chyba', role: 'alert' }, e.chyba), el('button', { onclick: nacitajEic }, 'Skúsiť znova')];
    if (!e.ucty) return [el('p', {}, 'Načítavam účty a archív importov…')];
    const vstup = el('input', { type: 'file', id: 'eic-subory', multiple: true, accept: '.csv,text/csv,text/comma-separated-values,text/plain',
      onchange: (x) => vyberSubory(x.target.files) });
    const k = e.subory.length ? kontrolaEic() : null;
    const posledny = [...(e.existujuce ?? [])].sort().at(-1);
    return [
      el('p', { class: 'jemne' }, `Raz mesačne: vyber všetky CSV z exportu EIC naraz (povinné ${N.POVINNE.map((x) => N.SUBORY[x]).join(', ')}). `
        + 'Čísla zmlúv sa nahradia id účtov ešte v tomto zariadení; na GitHub ide len maskovaný text, celý priečinok v jednom commite.'),
      el('p', { class: 'jemne' }, `Posledný import EIC v archíve: ${posledny ? datum(posledny) : 'žiadny'}.`),
      pole('CSV súbory exportu', vstup),
      k ? el('section', { class: 'karta', id: 'eic-kontrola' },
        el('h2', {}, `Kontrola (${e.subory.length} súborov)`),
        pole('Dátum priečinka', el('input', { type: 'date', id: 'eic-datum', value: k.datum, onchange: (x) => { e.datum = x.target.value; prekresli(); } }),
          'Predvolený je dátum exportu z eic_pozicie.csv.'),
        el('ul', {}, (k.chyby.length ? [] : k.vystup).map((v) => el('li', {}, `${v.nazov}`, el('span', { class: 'jemne' }, v.riadkov == null ? ' (len archív)' : ` (${v.riadkov} riadkov)`)))),
        k.chyby.length ? el('ul', { class: 'chyby', role: 'alert' }, k.chyby.map((t) => el('li', { class: 'chyba' }, t))) : el('p', { class: 'ok' }, `✓ Pripravené do ${k.priecinok}/, zmluvy maskované.`),
        k.varovania.length ? el('ul', {}, k.varovania.map((t) => el('li', { class: 'varovanie' }, t))) : null,
        el('div', { class: 'tlacidla' },
          el('button', { id: 'eic-odoslat', disabled: s.uklada || k.chyby.length > 0, onclick: odoslatEic }, s.uklada ? 'Ukladám…' : 'Uložiť do semafor-data'),
          el('button', { class: 'druhe', onclick: () => { e.subory = []; e.datum = ''; s.sprava = null; prekresli(); } }, 'Zrušiť výber')))
        : null,
      e.hotovo ? el('p', { class: 'jemne' }, `Uložené súbory: ${e.hotovo.vystup.map((v) => v.nazov).join(', ')}.`) : null,
    ];
  }

  // ---------- mapovanie inštrumentov (45c) ----------
  async function nacitajMapovanie() {
    const m = s.map;
    try {
      const { text, sha } = await gh.textSoSha(I.SUBOR);
      m.config = JSON.parse(text); m.sha = sha; m.chyba = null;
    } catch (x) { m.chyba = x.message || String(x); }
    m.nacitane = true;
    prekresli();
  }

  async function ulozZaznam() {
    const m = s.map;
    const novy = I.zFormulara(m.uprava.f);
    const zoznam = I.nahrad(m.config.instrumenty, m.uprava.povodny, novy);
    const chyby = I.overZoznam(zoznam, data.policy);
    if (chyby.length) { s.sprava = { chyba: true, text: chyby.join(' ') }; return prekresli(); }
    const stary = m.config.instrumenty.find((x) => x.isin === m.uprava.povodny) ?? null;
    const zmeny = I.rozdiel(stary, novy);
    if (!zmeny.length) { s.sprava = { chyba: false, text: 'Bez zmeny.' }; m.uprava = null; return prekresli(); }
    s.uklada = true; s.sprava = null; prekresli();
    try {
      const config = { ...m.config, instrumenty: zoznam };
      const v = await gh.aktualizuj(I.SUBOR, I.serializuj(config), `mapovanie: ${novy.isin} ${zmeny.join('; ')} (appka, 45c)`, m.sha);
      m.config = config; m.uprava = null;
      s.sprava = { chyba: false, text: `Uložené (${zmeny.join('; ')}), commit ${String(v.commit ?? '').slice(0, 7)}. Do pozícií a snapshotu sa prejaví po najbližšom rannom importe.` };
      if (v.sha) m.sha = v.sha; else await nacitajMapovanie();
    } catch (x) { s.sprava = { chyba: true, text: x.message || String(x) }; }
    s.uklada = false;
    prekresli();
    globalThis.scrollTo?.(0, 0);
  }

  function formular() {
    const m = s.map;
    const f = m.uprava.f;
    const prepis = (k) => (x) => { f[k] = x.target.value; };
    const vyber = (k, moznosti, attrs = {}) => el('select', { onchange: (x) => { f[k] = x.target.value; prekresli(); }, ...attrs },
      el('option', { value: '', selected: !f[k] }, '— vyber —'),
      moznosti.map(([v, t]) => el('option', { value: v, selected: v === f[k] }, t)));
    const ulohy = I.povoleneUlohy(data.policy, I.zFormulara(f));
    return el('form', { class: 'karta', id: 'form-instrument', onsubmit: (x) => { x.preventDefault(); ulozZaznam(); } },
      el('h2', {}, m.uprava.povodny ? `Upraviť ${m.uprava.povodny}` : 'Nový titul'),
      pole('ISIN', el('input', { id: 'i-isin', value: f.isin, oninput: prepis('isin'), autocapitalize: 'characters', readonly: !!m.uprava.povodny })),
      pole('Názov', el('input', { id: 'i-nazov', value: f.nazov, oninput: prepis('nazov') })),
      pole('Mena', vyber('mena', I.MENY.map((x) => [x, x]), { id: 'i-mena' })),
      pole('Trieda aktív', vyber('trieda_aktiv', I.TRIEDY_AKTIV.map((x) => [x, x]), { id: 'i-trieda' }), 'P2 platí pre triedu akcie, P3 pre cash a ETF.cash.'),
      pole('Ticker EIC', el('input', { id: 'i-eic', value: f.ticker_eic ?? '', oninput: prepis('ticker_eic'), onchange: () => prekresli(), autocapitalize: 'characters' }), 'Prázdne = EIC titul nevedie.'),
      pole('Ticker IBKR', el('input', { id: 'i-ibkr', value: f.ticker_ibkr ?? '', oninput: prepis('ticker_ibkr'), onchange: () => prekresli(), autocapitalize: 'characters' }), 'Prázdne = IBKR titul nevedie.'),
      pole('Úloha P1', vyber('uloha', ulohy.map((u) => [u.kluc, u.nazov]), { id: 'i-uloha' }), 'Len úlohy povolené v časti, kde titul je.'),
      el('p', { class: 'jemne' }, 'Symbol pre ceny (Yahoo) sa nastavuje v hárku Ceny Google tabuľky, nie tu.'),
      el('div', { class: 'tlacidla' },
        el('button', { type: 'submit', id: 'i-ulozit', disabled: s.uklada }, s.uklada ? 'Ukladám…' : 'Uložiť do config/instruments.json'),
        el('button', { type: 'button', class: 'druhe', onclick: () => { m.uprava = null; s.sprava = null; prekresli(); } }, 'Zrušiť')));
  }

  function mapovanie() {
    const m = s.map;
    if (m.chyba) return [el('p', { class: 'chyba', role: 'alert' }, m.chyba), el('button', { onclick: nacitajMapovanie }, 'Skúsiť znova')];
    if (!m.nacitane) return [el('p', {}, 'Načítavam config/instruments.json…')];
    if (m.uprava) return [formular()];
    const zoznam = m.config.instrumenty ?? [];
    const vConfig = new Set(zoznam.map((x) => x.isin));
    const chybaju = I.chybajuce(data.behy).filter((x) => !vConfig.has(x.isin));
    const chybyConfigu = I.overZoznam(zoznam, data.policy);
    const uprav = (i) => { m.uprava = { povodny: i?.isin ?? null, f: { ...(i ?? { isin: '', nazov: '', mena: '', trieda_aktiv: '', ticker_eic: '', ticker_ibkr: '', uloha: '' }) } }; s.sprava = null; prekresli(); };
    return [
      el('p', { class: 'jemne' }, `${zoznam.length} titulov. Mapovanie ISIN ↔ tickery brokerov, trieda aktív a úloha P1. Zmena = commit do ${I.SUBOR} na vetve ${data.env?.vetva ?? '?'}.`),
      chybyConfigu.length ? el('ul', { class: 'chyby', role: 'alert' }, chybyConfigu.map((t) => el('li', { class: 'chyba' }, t))) : null,
      chybaju.length ? el('section', { class: 'karta', id: 'chybajuce' },
        el('h2', {}, 'Bez záznamu (z večerného behu)'),
        chybaju.map((ch) => el('p', {}, `${ch.isin} (${ch.oznacenie}, ${ch.zdroj}) `,
          el('button', { type: 'button', onclick: () => { m.uprava = { povodny: null, f: I.navrh(ch, data.jadro?.subory?.instrumenty) }; s.sprava = null; prekresli(); } }, 'Doplniť')))) : null,
      el('button', { type: 'button', id: 'i-novy', onclick: () => uprav(null) }, 'Pridať titul'),
      ...zoznam.map((i) => el('section', { class: 'karta instrument', 'data-isin': i.isin },
        el('h2', {}, i.ticker_eic ?? i.ticker_ibkr, ' ', el('span', { class: 'jemne' }, i.nazov)),
        el('p', { class: 'jemne' }, `${i.isin} · ${i.mena} · ${i.trieda_aktiv} · ${I.casti(i).join(' + ')} · úloha ${nazovUlohy(i.uloha) || '—'}`),
        el('p', { class: 'jemne' }, `EIC ${i.ticker_eic ?? '—'} · IBKR ${i.ticker_ibkr ?? '—'}`),
        el('button', { type: 'button', class: 'druhe', onclick: () => uprav(i) }, 'Upraviť'))),
    ];
  }

  function prekresli() {
    koren.replaceChildren(...[
      el('h1', {}, 'Dáta a importy'),
      prepinac({ stav: 'Stav importov', eic: 'Nahrať EIC', mapovanie: 'Inštrumenty' }, s.rezim, (k) => {
        s.rezim = k; s.sprava = null;
        if (k === 'eic' && !s.eic.ucty && gh) nacitajEic();
        if (k === 'mapovanie' && !s.map.nacitane && gh) nacitajMapovanie();
        prekresli();
      }, 'Časť'),
      sprava(),
      ...[s.rezim === 'eic' ? eic() : s.rezim === 'mapovanie' ? mapovanie() : stav()].flat(Infinity)].filter((x) => x != null && x !== false));
  }

  prekresli();
  return [koren];
}
