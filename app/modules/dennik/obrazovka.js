// Obrazovka Denník a demo (úlohy 41a, 41b, 41e–41i): rýchly nápad, plný zápis, zoznam s výsledkami, revízia a oprava, skóre intuície.
// Zápis = nový súbor journal/entries/<RRRR>/<id>-v<n>.json v semafor-data (nikdy prepis existujúceho).
import * as M from './model.js';
import { datum, cislo, pct, cas } from '../../core/format.js';
import { SUBOR_TESTU, chybaTestu, testPredNakupom } from '../politika/test_p1.js';

const PRIECINOK = 'journal/entries';
const VYSLEDKY = 'derived/dennik_vysledky.json';

async function nacitajZapisy(gh) {
  let roky;
  try { roky = await gh.zoznam(PRIECINOK); } catch (e) { if (e.druh === 'pristup') return []; throw e; }
  const subory = [];
  for (const r of roky.filter((p) => p.typ === 'dir' && /^\d{4}$/.test(p.nazov))) {
    subory.push(...(await gh.zoznam(r.cesta)).filter((p) => p.typ === 'file' && p.nazov.endsWith('.json')));
  }
  return Promise.all(subory.map(async (p) => JSON.parse(await gh.text(p.cesta))));
}

export function vykresli({ el, data }) {
  const gh = data.gh;
  const policy = data.policy ?? {};
  const jadro = data.jadro?.subory ?? {};
  const instrumenty = jadro.instrumenty ?? [];
  const celok = M.celok(jadro.stav_brokera ?? []);
  const koren = el('div', { id: 'dennik' });
  const s = { rezim: 'napad', zapisy: [], vysledky: null, nacitane: false, chyba: null, sprava: null, uklada: false, uprava: null };

  // Katalóg titulov na našepkávanie: jadro + benchmark fondu + doterajšie zápisy (ticker ↔ ISIN).
  const kat = () => M.katalog({ instrumenty, benchmark: M.benchmarkFondu(s.cenyConfig), zapisy: s.zapisy });
  const najdiInstrument = (hodnota) => {
    const k = M.najdiTitul(kat(), hodnota);
    return k ? { ...k, trieda_aktiv: instrumenty.find((i) => i.isin === k.isin)?.trieda_aktiv ?? null } : null;
  };
  // Titul s triedou aktív v jadre už systém pozná; inak ho z tohto zápisu založí ranný import.
  const vConfigu = (z) => instrumenty.some((i) => i.trieda_aktiv && (z.isin ? i.isin === String(z.isin).toUpperCase() : [i.ticker_ibkr, i.ticker_eic].includes(String(z.ticker ?? '').trim().toUpperCase())));
  const vysledok = (id) => s.vysledky?.zapisy?.find((v) => v.id === id) ?? null;

  async function obnov() {
    try {
      const [zapisy, vysledky, cenyConfig, testP1] = await Promise.all([
        nacitajZapisy(gh),
        gh.text(VYSLEDKY).then(JSON.parse).catch(() => null),
        gh.text('config/ceny.json').then(JSON.parse).catch(() => null),
        gh.text(SUBOR_TESTU).then(JSON.parse).then((d) => (chybaTestu(d) ? null : d)).catch(() => null),
      ]);
      Object.assign(s, { zapisy, vysledky, cenyConfig, testP1, nacitane: true, chyba: null });
    } catch (e) { s.chyba = e.message || String(e); s.nacitane = true; }
    prekresli();
  }

  async function uloz(z, predosla = null) {
    const chyby = M.kontrola(z, policy, predosla, { novyTitul: !vConfigu(z) });
    if (chyby.length) { s.sprava = { chyba: true, text: chyby.join(' ') }; return prekresli(); }
    s.uklada = true; prekresli();
    try {
      await gh.vytvor(M.cestaZapisu(z), JSON.stringify(z, null, 2) + '\n', `dennik: ${z.id}-v${z.verzia} (${z.druh_zmeny ?? z.krok}, ${z.typ})`);
      s.zapisy.push(z);
      s.sprava = { chyba: false, text: `Uložené ${z.krok === 'napad' ? 'ako nápad' : z.druh_zmeny === 'revizia' ? 'ako revízia' : 'ako plný zápis'}`
        + (z.trvanie_s != null ? ` za ${z.trvanie_s} s` : '') + '. Prepočet vstupu a výsledkov beží v GitHub Actions (asi minútu).' };
      s.rezim = 'zoznam'; s.uprava = null;
    } catch (e) {
      s.sprava = { chyba: true, text: e.message || String(e) };
    }
    s.uklada = false;
    prekresli();
  }

  // ---------- pomôcky formulára ----------
  const pole = (popis, vstup, pozn = null) => el('label', { class: 'pole' }, el('span', {}, popis), vstup, typeof pozn === 'string' ? el('span', { class: 'jemne' }, pozn) : pozn);
  const vyber = (moznosti, hodnota, onchange, attrs = {}) => el('select', { onchange: (e) => onchange(e.target.value), ...attrs },
    Object.entries(moznosti).map(([k, v]) => el('option', { value: k, selected: k === hodnota }, v)));
  const prepinac = (moznosti, hodnota, onclick, nazov) => el('div', { class: 'prepinac', role: 'group', 'aria-label': nazov },
    Object.entries(moznosti).map(([k, v]) => el('button', { type: 'button', class: k === hodnota ? 'zvoleny' : 'druhe', onclick: () => onclick(k) }, v)));
  const vstup = (f, kluc, attrs = {}) => el('input', { value: f[kluc] ?? '', oninput: (e) => { f[kluc] = e.target.value; }, ...attrs });
  const plocha = (f, kluc, attrs = {}) => { const t = el('textarea', { oninput: (e) => { f[kluc] = e.target.value; }, rows: 3, ...attrs }); t.value = f[kluc] ?? ''; return t; };
  const sekundy = (start) => Math.round((performance.now() - start) / 1000);

  // ---------- rýchly nápad (41a) ----------
  function formNapad() {
    const f = s.formNapad ??= { typ: 'demo', ticker: '', smer: 'kup', veta: '', start: performance.now() };
    return el('form', { id: 'form-napad', onsubmit: (e) => { e.preventDefault(); uloz(M.napad(f, new Date(), sekundy(f.start))).then(() => { if (!s.sprava?.chyba) s.formNapad = null; }); } },
      el('p', { class: 'jemne' }, 'Rýchly nápad: ticker, smer a jedna veta, bez ceny (cieľ do 15 s).'),
      prepinac(M.TYPY, f.typ, (k) => { f.typ = k; prekresli(); }, 'Typ'),
      pole('Ticker', vstup(f, 'ticker', { autocapitalize: 'characters', autocomplete: 'off', required: true, id: 'napad-ticker' })),
      prepinac(M.SMERY, f.smer, (k) => { f.smer = k; prekresli(); }, 'Smer'),
      pole('Veta', vstup(f, 'veta', { required: true, id: 'napad-veta' })),
      el('button', { type: 'submit', disabled: s.uklada }, s.uklada ? 'Ukladám…' : 'Uložiť nápad'));
  }

  // ---------- plný zápis (41b, 41f, 41g); aj doplnenie nápadu a oprava ----------
  function novyFormPlny(z = null) {
    const f = z?.falzifikator ?? {};
    const bf = M.benchmarkFondu(s.cenyConfig);    // predvolený benchmark = benchmark fondu (FCRN)
    return {
      typ: z?.typ ?? 'demo', cast: z?.cast ?? 'IBKR', ticker: z?.ticker ?? '', isin: z?.isin ?? '', smer: z?.smer ?? 'kup',
      teza: z?.teza ?? '', uloha: z?.uloha ?? '', horizont: z?.horizont ?? '', benchmark: z?.benchmark ?? bf?.ticker ?? '', benchmark_isin: z?.benchmark ? (z?.benchmark_isin ?? '') : (bf?.isin ?? ''),
      velkost_eur: z?.velkost_eur ?? '', riziko_poistene: z?.riziko_poistene ?? '', koniec_poistenia: z?.koniec_poistenia ?? '',
      spatne: z?.spatne ?? false, datum_nakupu: z?.datum_nakupu ?? '', symbol_yahoo: z?.symbol_yahoo ?? '', trieda_aktiv: z?.trieda_aktiv ?? '',
      f_metrika: f.metrika ?? 'vynos_eur', f_porovnanie: f.porovnanie ?? '<', f_datum: f.datum ?? '', iny_datum: !!(f.datum && z?.horizont && f.datum !== z.horizont), f_kedy: f.kedy ?? 'k_datumu', f_popis: f.popis ?? '',
      f_prah: f.prah == null ? '' : String(M.METRIKY[f.metrika]?.percento ? Math.round(f.prah * 10000) / 100 : f.prah),
      dovod: '', start: performance.now(),
    };
  }
  function zFormu(f) {
    const prah = Number(String(f.f_prah).replace(',', '.').replace('−', '-'));
    const percento = M.METRIKY[f.f_metrika]?.percento;
    const falz = { metrika: f.f_metrika, porovnanie: f.f_porovnanie, prah: String(f.f_prah).trim() === '' ? NaN : (percento ? Math.round(prah * 100) / 10000 : prah),
      datum: f.iny_datum ? f.f_datum : f.horizont, kedy: f.f_kedy };   // bez voľby „iný dátum“ = horizont
    if (String(f.f_popis).trim()) falz.popis = String(f.f_popis).trim();
    const velkost = String(f.velkost_eur).trim() === '' ? '' : Number(String(f.velkost_eur).replace(',', '.').replace(/\s/g, ''));
    return { ...f, falzifikator: falz, velkost_eur: velkost, spatne: !!f.spatne };
  }

  function formPlny() {
    const u = s.uprava;                      // null = nový plný zápis; { druh, predosla } = doplnenie / oprava
    const f = u ? (u.form ??= novyFormPlny(u.predosla)) : (s.formPlny ??= novyFormPlny());
    if (!f.benchmark && !f.benchmark_isin) {          // benchmark fondu, aj keď sa config načítal až po otvorení formulára
      const bf = M.benchmarkFondu(s.cenyConfig);
      if (bf) { f.benchmark = bf.ticker; f.benchmark_isin = bf.isin; }
    }
    const ulohy = M.ulohy(policy, f.cast);
    if (!ulohy.some((x) => x.kluc === f.uloha)) f.uloha = ulohy[0]?.kluc ?? '';
    const zvolena = ulohy.find((x) => x.kluc === f.uloha);
    const percento = M.METRIKY[f.f_metrika]?.percento;

    // Poznámky závislé od textových polí sa menia na mieste (bez prekreslenia, aby ťuk na ďalšie tlačidlo nevypadol).
    const pozn = { ticker: el('span', { class: 'jemne' }), benchmark: el('span', { class: 'jemne' }), horizont: el('span', { class: 'jemne' }), p2: el('span', { class: 'jemne' }), test: el('span', { class: 'jemne', id: 'plny-test' }) };
    const maxHorizont = () => M.maxHorizont(policy, f.cast, f.uloha,
      f.spatne && f.datum_nakupu ? f.datum_nakupu : (u?.predosla?.vytvorene ?? new Date().toISOString()).slice(0, 10));
    const obnovPoznamky = () => {
      const ins = najdiInstrument(f.ticker);
      pozn.ticker.textContent = ins ? `${ins.nazov || ins.ticker} · ${ins.isin}` : f.ticker ? 'Nový titul: doplň ISIN a pri reálnom nákupe triedu aktív. Zvyšok po nákupe založí ranný import.' : '';
      symbolPole.style.display = ins || !String(f.ticker).trim() ? 'none' : '';     // symbol Yahoo len pri novom titule
      triedaPole.style.display = f.typ === 'realny' && f.smer === 'kup' && String(f.ticker).trim() && !vConfigu(f) ? '' : 'none';
      const bi = najdiInstrument(f.benchmark);
      pozn.benchmark.textContent = bi ? `${bi.nazov || bi.ticker} · ${bi.isin}` : f.benchmark ? 'Nový benchmark: doplň ISIN.' : '';
      const maxH = maxHorizont();
      pozn.horizont.textContent = maxH ? `Najneskôr ${datum(maxH)} (${zvolena?.horizont_max_mesiacov} mesiacov podľa politiky).` : '';
      const trieda = instrumenty.find((i) => i.isin === f.isin)?.trieda_aktiv || f.trieda_aktiv;
      const test = s.nacitane && f.typ === 'realny' && f.smer === 'kup' && String(f.ticker).trim() ? testPredNakupom(s.testP1, { isin: f.isin, uloha: f.uloha, trieda }, { pct, cislo }) : null;
      pozn.test.textContent = test?.text ?? '';
      pozn.test.className = { splna: 'ok', nesplna: 'chyba' }[test?.stav] ?? 'jemne';
      const limity = M.limityP2(policy, celok?.eur, { uloha: f.uloha, trieda: ins?.trieda_aktiv || f.trieda_aktiv });
      pozn.p2.textContent = limity.length ? `Limity P2${celok ? ` voči celku ${cislo(celok.eur, 0)} € k ${datum(celok.datum)}` : ''}: `
        + limity.map((l) => `${l.nazov} ${pct(l.limit, 0)}${l.eur != null ? ` = ${cislo(l.eur, 0)} €` : ''}${l.plati === true ? ' (platí)' : l.plati === false ? ' (neplatí)' : ''}`).join('; ') : '';
    };
    const zivy = (kluc, attrs = {}) => vstup(f, kluc, { ...attrs, oninput: (e) => { f[kluc] = e.target.value; obnovPoznamky(); } });
    // Dvojica ticker ↔ ISIN: zadaním jedného z katalógu sa doplní druhé (spätná väzba 16. 12. 2026).
    const dvojica = (kTicker, kIsin, idTicker) => {
      const pTicker = el('input', { value: f[kTicker] ?? '', list: 'katalog-titulov', id: idTicker, autocapitalize: 'characters', autocomplete: 'off', required: true });
      const pIsin = el('input', { value: f[kIsin] ?? '', autocapitalize: 'characters', autocomplete: 'off', maxlength: 12, placeholder: 'doplní sa z katalógu' });
      pTicker.oninput = () => {
        const v = pTicker.value.trim().toUpperCase();
        const k = M.najdiTitul(kat(), v);
        if (k && k.isin === v) { f[kTicker] = k.ticker; pTicker.value = k.ticker; } else f[kTicker] = pTicker.value;
        if (k?.isin) { f[kIsin] = k.isin; pIsin.value = k.isin; } else if (M.najdiTitul(kat(), f[kIsin])) { f[kIsin] = ''; pIsin.value = ''; }
        obnovPoznamky();
      };
      pIsin.oninput = () => {
        f[kIsin] = pIsin.value.trim().toUpperCase();
        const k = M.najdiTitul(kat(), f[kIsin]);
        if (k && !String(f[kTicker]).trim()) { f[kTicker] = k.ticker; pTicker.value = k.ticker; }
        obnovPoznamky();
      };
      return [pTicker, pIsin];
    };
    const [tTicker, tIsin] = dvojica('ticker', 'isin', 'plny-ticker');
    const symbolPole = pole('Symbol Yahoo (len ak sa líši od tickera)', vstup(f, 'symbol_yahoo', { autocapitalize: 'characters', autocomplete: 'off', placeholder: 'napr. SXR8.DE pre európsku burzu' }));
    const triedaPole = pole('Trieda aktív (nový titul)', vyber({ '': '— vyber —', ...M.TRIEDY }, f.trieda_aktiv, (v) => { f.trieda_aktiv = v; obnovPoznamky(); }, { id: 'plny-trieda' }));
    const [bTicker, bIsin] = dvojica('benchmark', 'benchmark_isin', 'plny-benchmark');
    const zoznamTitulov = el('datalist', { id: 'katalog-titulov' }, kat().map((k) => el('option', { value: k.ticker }, `${k.nazov ? k.nazov + ' · ' : ''}${k.isin ?? ''}`)));
    const tPrah = vstup(f, 'f_prah', { inputmode: 'decimal', placeholder: percento ? '−20' : 'cena', 'aria-label': 'Prah', required: true });
    obnovPoznamky();
    const maxH = maxHorizont();

    const odoslat = (e) => {
      e.preventDefault();
      const t = new Date();
      const z = u ? M.novaVerzia(u.predosla, u.druh, { form: zFormu(f), dovod: f.dovod }, t, sekundy(f.start))
        : M.plny(zFormu(f), t, sekundy(f.start));
      uloz(z, u?.predosla ?? null).then(() => { if (!s.sprava?.chyba && !u) s.formPlny = null; });
    };

    return el('form', { id: 'form-plny', onsubmit: odoslat },
      u ? el('p', { class: 'jemne' }, u.druh === 'oprava'
        ? `Oprava zápisu ${u.predosla.ticker}: uloží sa ako verzia ${u.predosla.verzia + 1} s dôvodom a flagom, pôvodná ostáva.`
        : `Doplnenie nápadu ${u.predosla.ticker} („${u.predosla.veta}“) na plný zápis.`)
        : el('p', { class: 'jemne' }, 'Plný zápis: téza, merateľný falzifikátor, horizont, benchmark, úloha a veľkosť (cieľ do 60 s).'),
      prepinac(M.TYPY, f.typ, (k) => { f.typ = k; prekresli(); }, 'Typ'),
      prepinac(M.CASTI, f.cast, (k) => { f.cast = k; prekresli(); }, 'Časť fondu'),
      zoznamTitulov,
      pole('Ticker', tTicker, pozn.ticker),
      pole('ISIN', tIsin),
      symbolPole,
      triedaPole,
      prepinac(M.SMERY, f.smer, (k) => { f.smer = k; prekresli(); }, 'Smer'),
      pole('Úloha', vyber(Object.fromEntries(ulohy.map((x) => [x.kluc, x.nazov])), f.uloha, (v) => { f.uloha = v; prekresli(); }, { id: 'plny-uloha' }),
        el('span', { class: 'jemne' }, zvolena ? `Test (politika): ${zvolena.test}` : 'Politika nemá zoznam úloh.')),
      pozn.test,
      pole('Téza', plocha(f, 'teza', { required: true })),
      pole('Horizont', vstup(f, 'horizont', { type: 'date', required: true, max: maxH ?? undefined }), pozn.horizont),
      el('fieldset', { class: 'falzifikator' },
        el('legend', {}, 'Falzifikátor: čo by tézu vyvrátilo (vyhodnotí sa k horizontu)'),
        vyber(Object.fromEntries(Object.entries(M.METRIKY).map(([k, v]) => [k, v.nazov])), f.f_metrika, (v) => { f.f_metrika = v; prekresli(); }, { 'aria-label': 'Metrika' }),
        el('div', { class: 'riadok' },
          vyber(Object.fromEntries(M.POROVNANIA.map((p) => [p, p])), f.f_porovnanie, (v) => { f.f_porovnanie = v; }, { 'aria-label': 'Porovnanie', class: 'uzke' }),
          percento ? el('button', { type: 'button', class: 'druhe znamienko', 'aria-label': 'Zmeniť znamienko prahu', onclick: () => {
            f.f_prah = tPrah.value = M.prepniZnamienko(tPrah.value);
            tPrah.focus(); tPrah.setSelectionRange(tPrah.value.length, tPrah.value.length);
          } }, '±') : null,
          tPrah,
          el('span', {}, percento ? '%' : '')),
        vyber(M.KEDY, f.f_kedy, (v) => { f.f_kedy = v; }, { 'aria-label': 'Kedy' }),
        el('label', { class: 'zaskrtnutie' }, el('input', { type: 'checkbox', checked: !!f.iny_datum, id: 'iny-datum',
          onchange: (e) => { f.iny_datum = e.target.checked; if (f.iny_datum && !f.f_datum) f.f_datum = f.horizont; prekresli(); } }),
          ' iný dátum než horizont'),
        f.iny_datum ? vstup(f, 'f_datum', { type: 'date', required: true, max: maxH ?? undefined, 'aria-label': 'Dátum falzifikátora' }) : null,
        vstup(f, 'f_popis', { placeholder: 'poznámka (voliteľné)' })),
      pole('Benchmark (predvolený: benchmark fondu)', bTicker, pozn.benchmark),
      pole('ISIN benchmarku', bIsin),
      f.uloha === 'Hedge' ? [pole('Čo poisťuje', vstup(f, 'riziko_poistene', { required: true })), pole('Koniec poistenia (dátum alebo udalosť)', vstup(f, 'koniec_poistenia', { required: true }))] : null,
      f.typ === 'realny' ? pole('Veľkosť (EUR)', vstup(f, 'velkost_eur', { inputmode: 'decimal', required: true }), pozn.p2) : null,
      el('label', { class: 'zaskrtnutie' }, el('input', { type: 'checkbox', checked: !!f.spatne, onchange: (e) => { f.spatne = e.target.checked; prekresli(); } }), ' Spätný zápis existujúcej pozície (inventúra)'),
      f.spatne ? pole('Dátum nákupu', zivy('datum_nakupu', { type: 'date', required: true })) : null,
      u?.druh === 'oprava' ? pole('Dôvod opravy', vstup(f, 'dovod', { required: true })) : null,
      el('div', { class: 'tlacidla' },
        el('button', { type: 'submit', disabled: s.uklada }, s.uklada ? 'Ukladám…' : u?.druh === 'oprava' ? 'Uložiť opravu' : 'Uložiť plný zápis'),
        u ? el('button', { type: 'button', class: 'druhe', onclick: () => { s.uprava = null; s.rezim = 'zoznam'; prekresli(); } }, 'Zrušiť') : null));
  }

  // ---------- revízia s verdiktom (41h) ----------
  function formRevizia() {
    const u = s.uprava;
    const v = u.verdikt ??= { teza: 'nejasne', akcia: 'ponechat', novy_horizont: '', poznamka: '', start: performance.now() };
    const r = vysledok(u.predosla.id);
    return el('form', { id: 'form-revizia', onsubmit: (e) => {
      e.preventDefault();
      const { start, ...verdikt } = v;
      if (verdikt.akcia === 'rotovat') delete verdikt.novy_horizont;
      uloz(M.novaVerzia(u.predosla, 'revizia', { verdikt }, new Date(), sekundy(start)), u.predosla);
    } },
      el('p', {}, el('strong', {}, `Revízia ${u.predosla.ticker}`), el('br'), el('span', { class: 'jemne' }, u.predosla.teza)),
      el('p', { class: 'jemne' }, 'Falzifikátor: ', M.falzifikatorText(u.predosla.falzifikator, datum),
        r?.falzifikator ? ` → ${M.STAV_FALZIFIKATORA[r.falzifikator.stav] ?? r.falzifikator.stav}` : ''),
      prepinac(M.TEZA, v.teza, (k) => { v.teza = k; prekresli(); }, 'Téza'),
      prepinac(M.AKCIA, v.akcia, (k) => { v.akcia = k; prekresli(); }, 'Akcia'),
      v.akcia === 'ponechat' ? pole('Nový horizont', vstup(v, 'novy_horizont', { type: 'date', required: true })) : null,
      pole('Poznámka', plocha(v, 'poznamka')),
      el('div', { class: 'tlacidla' },
        el('button', { type: 'submit', disabled: s.uklada }, s.uklada ? 'Ukladám…' : 'Uložiť verdikt'),
        el('button', { type: 'button', class: 'druhe', onclick: () => { s.uprava = null; s.rezim = 'zoznam'; prekresli(); } }, 'Zrušiť')));
  }

  // ---------- zoznam (41c, 41d, 41g) ----------
  function karta({ posledna: z, verzie }) {
    const r = vysledok(z.id);
    const vyn = (x) => (x == null ? '—' : pct(x, 1));
    const meniVyrazne = r?.vstup && r.vstup.mena !== 'EUR';
    return el('section', { class: `karta zapis ${z.typ}`, 'data-id': z.id },
      el('h2', {}, `${z.ticker} `, el('span', { class: 'jemne' }, `${M.SMERY[z.smer] ?? z.smer} · ${M.TYPY[z.typ] ?? z.typ} · ${z.krok === 'napad' ? 'nápad' : M.nazovUlohy(z.uloha)}`),
        z.verdikt ? el('span', { class: 'stitok ok' }, ` ${M.TEZA[z.verdikt.teza]} · ${M.AKCIA[z.verdikt.akcia]}`) : null),
      el('p', {}, z.teza ?? z.veta ?? ''),
      z.krok === 'plny' ? el('p', { class: 'jemne' }, 'Falzifikátor: ', M.falzifikatorText(z.falzifikator, datum),
        r?.falzifikator ? el('strong', { class: r.falzifikator.stav === 'splneny' ? 'chyba' : '' }, ` → ${M.STAV_FALZIFIKATORA[r.falzifikator.stav] ?? r.falzifikator.stav}`
          + (r.falzifikator.hodnota != null ? ` (${M.METRIKY[z.falzifikator.metrika]?.percento ? pct(r.falzifikator.hodnota, 1) : cislo(r.falzifikator.hodnota, 2)} k ${datum(r.falzifikator.datum_hodnoty)})` : '')) : null) : null,
      z.krok === 'plny' ? el('p', { class: 'jemne' }, `Horizont ${datum(r?.horizont ?? z.verdikt?.novy_horizont ?? z.horizont)}${r?.horizont_uplynul ? ' (uplynul: revízia)' : ''} · benchmark ${z.benchmark}`
        + (z.velkost_eur ? ` · ${cislo(z.velkost_eur, 0)} €` : '')) : null,
      r?.vstup ? el('table', { class: 'vysledok' }, el('tbody', {},
        el('tr', {}, el('td', {}, 'Vstup'), el('td', {}, `${cislo(r.vstup.cena, 2)} ${r.vstup.mena} · ${datum(r.vstup.datum)}`)),
        el('tr', {}, el('td', {}, `Teraz (${datum(r.teraz?.datum)})`), el('td', {}, `${cislo(r.teraz?.cena, 2)} ${r.teraz?.mena ?? ''}`)),
        el('tr', {}, el('td', {}, 'Výnos v EUR'), el('td', { class: 'vynos-eur' }, vyn(r.vynos?.eur))),
        meniVyrazne ? el('tr', {}, el('td', {}, `Výnos v ${r.vstup.mena}`), el('td', { class: 'vynos-mena' }, vyn(r.vynos?.mena))) : null,
        r.nadvynos ? el('tr', {}, el('td', {}, 'Nadvýnos v EUR' + (meniVyrazne ? ` / v ${r.vstup.mena}` : '')), el('td', {}, vyn(r.nadvynos.eur) + (meniVyrazne ? ` / ${vyn(r.nadvynos.mena)}` : ''))) : null,
        r.vynos?.dividendy ? el('tr', {}, el('td', {}, 'Dividendy'), el('td', {}, `${cislo(r.vynos.dividendy.suma, 2)} ${r.vynos.dividendy.mena} na akciu (${r.vynos.dividendy.pocet}×)`)) : null,
        el('tr', {}, el('td', { class: 'jemne' }, 'Variant'), el('td', { class: 'jemne variant' }, M.variantText(r.vynos)))))
        : z.krok === 'plny' ? el('p', { class: 'jemne' }, r ? `Vstup: ${r.vstup_chyba ?? 'zatiaľ nie je'}` : 'Vstup: čaká na prepočet.') : null,
      r?.p2?.limity?.some((l) => l.nad_limitom) ? el('p', { class: 'varovanie' }, `Nad limitom P2: ${r.p2.limity.filter((l) => l.nad_limitom).map((l) => `${l.nazov} ${pct(l.limit, 0)}`).join(', ')} (${pct(r.p2.podiel, 1)} celku). Politika: prekročenie hlási, nerozhoduje.`) : null,
      el('p', { class: 'jemne' }, `Zapísané ${cas(verzie[0].vytvorene)} · verzia ${z.verzia}`
        + (verzie.length > 1 ? ` (${verzie.slice(1).map((v) => (v.druh_zmeny === 'oprava' ? `oprava: ${v.oprava?.dovod}` : v.druh_zmeny)).join('; ')})` : '')),
      el('div', { class: 'tlacidla' },
        z.krok === 'napad' ? el('button', { onclick: () => { s.uprava = { druh: 'doplnenie', predosla: z }; s.rezim = 'plny'; s.sprava = null; prekresli(); } }, 'Doplniť na plný zápis') : null,
        z.krok === 'plny' && z.verdikt?.akcia !== 'rotovat' ? el('button', { onclick: () => { s.uprava = { druh: 'revizia', predosla: z }; s.rezim = 'revizia'; s.sprava = null; prekresli(); } }, 'Revízia') : null,
        el('button', { class: 'druhe', onclick: () => {
          if (z.krok === 'napad') { s.sprava = { chyba: true, text: 'Nápad sa opravuje doplnením na plný zápis.' }; return prekresli(); }
          s.uprava = { druh: 'oprava', predosla: z }; s.rezim = 'plny'; s.sprava = null; prekresli();
        } }, 'Oprava')));
  }

  function zoznam() {
    if (!s.nacitane) return el('p', { class: 'jemne' }, 'Načítavam zápisy…');
    if (s.chyba) return el('p', { class: 'chyba', role: 'alert' }, `Zápisy sa nenačítali: ${s.chyba}`);
    const z = M.posledneVerzie(s.zapisy);
    const filtre = { vsetky: 'Všetky', otvorene: 'Otvorené', napady: 'Nápady', uzavrete: 'Uzavreté' };
    const filter = s.filter ?? 'otvorene';
    const vidno = z.filter(({ posledna: p }) => filter === 'vsetky' || (filter === 'napady' ? p.krok === 'napad'
      : filter === 'uzavrete' ? p.verdikt?.akcia === 'rotovat' : p.krok === 'plny' && p.verdikt?.akcia !== 'rotovat'));
    return [
      prepinac(filtre, filter, (k) => { s.filter = k; prekresli(); }, 'Filter'),
      s.vysledky ? el('p', { class: 'jemne' }, `Výsledky k ${datum(s.vysledky.dnes)} (posledná cena v jadre).`
        + (s.vysledky.chyby?.length ? ` Chyby zápisov: ${s.vysledky.chyby.join('; ')}` : '')) : el('p', { class: 'jemne' }, 'Výsledky denníka zatiaľ nie sú (prvý prepočet po zápise).'),
      vidno.length ? vidno.map(karta) : el('p', { class: 'jemne' }, 'Žiadne zápisy.'),
    ];
  }

  // ---------- skóre intuície (41i) ----------
  const naZapis = (id, popis) => el('button', { type: 'button', class: 'odkaz', onclick: () => {
    s.rezim = 'zoznam'; s.filter = 'vsetky'; s.sprava = null; prekresli();
    globalThis.document?.querySelector(`#dennik [data-id="${id}"]`)?.scrollIntoView({ block: 'center' });
  } }, popis);
  const znamienko = (x) => (x > 0 ? '+' : '') + pct(x, 1);

  function intuicia() {
    if (!s.nacitane) return el('p', { class: 'jemne' }, 'Načítavam skóre…');
    if (s.chyba) return el('p', { class: 'chyba', role: 'alert' }, `Skóre sa nenačítalo: ${s.chyba}`);
    const i = s.vysledky?.intuicia;
    if (!i) return el('p', { class: 'jemne' }, 'Skóre zatiaľ nie je v dátach (vytvorí ho najbližší prepočet alebo import).');
    const titul = (v) => [naZapis(v.id, v.ticker), el('span', { class: 'jemne' }, ` ${M.SMERY[v.smer] ?? v.smer}`)];
    const riadok = (popis, hodnota) => el('tr', {}, el('td', {}, popis), el('td', {}, hodnota));
    const zbalene = (id, nazov, obsah) => el('details', { class: 'karta', id }, el('summary', {}, nazov), obsah);
    return el('div', { id: 'intuicia' },
      el('section', { class: 'karta' },
        el('h2', {}, i.pocet ? `Trafené ${i.zasahy} z ${i.pocet} (${pct(i.uspesnost, 0)})` : 'Skóre intuície'),
        el('p', {}, M.zaverIntuicie(i), !i.pocet && i.cakaju.length ? ` Najbližší horizont je ${datum(i.cakaju[0].horizont)}.` : ''),
        i.pocet ? el('table', { class: 'vysledok' }, el('tbody', {},
          riadok('Úspešnosť, 95 % interval', `${pct(i.interval[0], 0)} až ${pct(i.interval[1], 0)}`),
          riadok('Priemerný nadvýnos', znamienko(i.priemer_nadvynos_eur)),
          i.priemer_zasah_eur != null ? riadok('Priemer pri zásahu', znamienko(i.priemer_zasah_eur)) : null,
          i.priemer_minutie_eur != null ? riadok('Priemer pri omyle', znamienko(i.priemer_minutie_eur)) : null,
          i.falzifikator.rozhodnute ? riadok('Vyvrátené falzifikátorom', `${i.falzifikator.vyvratene} z ${i.falzifikator.rozhodnute}`) : null,
          riadok('Rôznych titulov', String(i.tituly)))) : null),
      i.bez_vyhodnotenia.length ? el('section', { class: 'karta', id: 'intuicia-bez' }, el('h2', {}, 'Nedajú sa vyhodnotiť'),
        el('ul', { class: 'kontroly' }, i.bez_vyhodnotenia.map((v) => el('li', {}, titul(v), `: ${v.dovod}`)))) : null,
      i.pocet ? zbalene('intuicia-vyhodnotene', `Vyhodnotené zápisy (${i.pocet})`, el('table', { class: 'vysledok' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Titul'), el('th', {}, 'Nadvýnos v EUR'))),
        el('tbody', {}, i.vyhodnotene.map((v) => el('tr', {},
          el('td', {}, titul(v), el('div', { class: 'jemne' }, `k ${datum(v.vyhodnotene_k)}${v.opraveny ? ' · opravený pred horizontom' : ''}`)),
          el('td', { class: v.zasah ? 'zisk' : 'strata' }, znamienko(v.nadvynos_eur))))))) : null,
      i.cakaju.length ? zbalene('intuicia-cakaju', `Čakajú na horizont (${i.cakaju.length})`,
        el('ul', { class: 'kontroly' }, i.cakaju.map((v) => el('li', {}, titul(v), ` · ${datum(v.horizont)}`)))) : null,
      zbalene('intuicia-pravidla', 'Ako sa počíta', el('div', {},
        el('p', {}, 'Zásah = demo zápis v deň pôvodného horizontu porazil svoj benchmark (nadvýnos v EUR v smere zápisu).'),
        el('p', {}, 'Predčasné uzavretie, nový horizont ani oprava po horizonte výsledok nemenia.'),
        el('p', {}, 'Viac zápisov na ten istý titul nie je viac nezávislých dôkazov, interval je vtedy v skutočnosti širší.'),
        i.napady_bez_plneho ? el('p', {}, `Mimo skóre: ${M.sklon(i.napady_bez_plneho, 'nápad', 'nápady', 'nápadov')} bez plného zápisu (bez vstupu a horizontu).`) : null)));
  }

  function prekresli() {
    const pocet = M.posledneVerzie(s.zapisy).length;
    const zalozky = { napad: 'Nápad', plny: 'Plný zápis', zoznam: `Zápisy${s.nacitane ? ` (${pocet})` : ''}`, intuicia: 'Intuícia' };
    koren.replaceChildren(...[
      el('h1', {}, 'Denník a demo'),
      prepinac(zalozky, s.rezim === 'revizia' ? 'zoznam' : s.rezim, (k) => { s.rezim = k; if (k !== 'plny') s.uprava = null; if (k === 'plny' && s.uprava?.druh === 'revizia') s.uprava = null; s.sprava = null; prekresli(); }, 'Režim'),
      s.sprava ? el('p', { class: s.sprava.chyba ? 'chyba' : 'ok', role: s.sprava.chyba ? 'alert' : 'status', id: 'dennik-sprava' }, s.sprava.text) : null,
      ...[s.rezim === 'napad' ? formNapad() : s.rezim === 'plny' ? formPlny() : s.rezim === 'revizia' ? formRevizia() : s.rezim === 'intuicia' ? intuicia() : zoznam()].flat(Infinity)].filter((x) => x != null && x !== false));
  }

  prekresli();
  if (gh) obnov(); else { s.nacitane = true; s.chyba = 'Chýba prístup ku GitHubu.'; prekresli(); }
  return [koren];
}
