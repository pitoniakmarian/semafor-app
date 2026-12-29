// Shell appky.
//
// Zodpovednosti jadra (a nič viac):
//   auth      token GitHubu v localStorage tohto zariadenia, jeho zadanie a zmazanie (auth.js)
//   github    čítanie súborov v semafor-data cez GitHub REST API (github.js)
//   env       ostrá verzia číta vetvu "main", verzia pod /test/ číta vetvu "test" (env.js)
//   jadro     načítanie derived/jadro/*.json (jadro.js)
//   behy      záznamy behov importu imports/runs/ (behy.js)
//   registry  app/modules/registry.json, menu zapnutých modulov
//
// Moduly medzi sebou nekomunikujú; čítajú len dáta jadra (derived/, config/, imports/runs/ v semafor-data)
// a zapisujú len do vlastných záznamov. Modul s obrazovkou má v registri "obrazovka": true a súbor
// app/modules/<id>/obrazovka.js s funkciou vykresli({ el, data }) → prvky obrazovky.
// data.prejdi(id, ciel) otvorí iný modul na danom mieste (prelink); cieľový modul dostane ciel v data.ciel.
// data.gh je klient GitHubu: modul ním číta a zakladá len vlastné záznamy (Denník: journal/entries/, nikdy prepis).

import { prostredie } from './env.js';
import { klient } from './github.js';
import { nacitajJadro } from './jadro.js';
import { nacitajBehy } from './behy.js';
import { el } from './dom.js';
import * as auth from './auth.js';

const SUBOR_POLITIKY = 'config/policy/policy_v1_2.json';

const app = document.getElementById('app');
const stav = { env: null, gh: null, jadro: null, behy: null, policy: null, moduly: [], expiracia: null, aktivny: null };

function menu() {
  if (!stav.jadro || !stav.moduly.length) return null;
  return el('nav', { class: 'menu' }, stav.moduly.map((m) => el('button', {
    class: m.id === stav.aktivny ? 'aktivny' : '', 'data-modul': m.id,
    onclick: () => zobrazModul(m.id),
  }, m.menu ?? m.nazov)));
}

function obrazovka(...obsah) {
  app.replaceChildren(
    el('header', { class: 'pas' },
      el('strong', {}, 'Semafor'),
      stav.env?.test ? el('span', { class: 'stitok test' }, 'TEST') : null,
      stav.env ? el('span', { class: 'jemne' }, `dáta: ${stav.env.repo} / ${stav.env.vetva}`) : null),
    el('section', { class: 'obsah' }, ...obsah.filter(Boolean)),
    menu());
}


// ---------- Zadanie tokenu ----------
function obrazovkaTokenu(chyba = null) {
  const pole = el('input', { type: 'password', id: 'token', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'token GitHubu', required: true });
  const poleVlastnik = stav.env.vlastnik ? null
    : el('input', { type: 'text', id: 'vlastnik', autocapitalize: 'off', placeholder: 'vlastník repozitára na GitHube', required: true });
  const tlacidlo = el('button', { type: 'submit' }, 'Uložiť a načítať dáta');

  const formular = el('form', {
    onsubmit: async (ev) => {
      ev.preventDefault();
      const token = auth.vycistiToken(pole.value);
      if (!token) return;
      if (poleVlastnik) { auth.ulozVlastnika(poleVlastnik.value.trim()); stav.env.vlastnik = poleVlastnik.value.trim(); }
      tlacidlo.disabled = true; tlacidlo.textContent = 'Overujem…';
      try {
        const g = klient({ token, vlastnik: stav.env.vlastnik, repo: stav.env.repo, vetva: stav.env.vetva });
        const { expiracia } = await g.overPristup();
        auth.ulozToken(token);
        stav.gh = g; stav.expiracia = expiracia;
        await nacitajAZobraz();
      } catch (e) {
        obrazovkaTokenu(e.message || String(e));
      }
    },
  },
  el('label', { for: 'token' }, 'Token GitHubu (fine-grained, len pre semafor-data)'),
  pole, poleVlastnik, tlacidlo);

  obrazovka(
    el('h1', {}, 'Prístup k dátam'),
    el('p', {}, 'Appka číta dáta zo súkromného repozitára semafor-data. Token ostane len v tomto zariadení.'),
    chyba ? el('p', { class: 'chyba', role: 'alert' }, chyba) : null,
    formular,
    el('p', { class: 'jemne' }, 'Nový token: ',
      el('a', { href: 'https://github.com/settings/personal-access-tokens/new', target: '_blank', rel: 'noopener' }, 'GitHub → Fine-grained token'),
      ' (Repository access: len semafor-data; Permissions: Contents read/write).'));
  pole.focus();
}

// ---------- Načítanie dát ----------
async function nacitajAZobraz() {
  obrazovka(el('p', {}, 'Načítavam dáta…'));
  try {
    const [jadro, behy, policy] = await Promise.all([
      nacitajJadro(stav.gh),
      nacitajBehy(stav.gh).catch((e) => {
        if (e.druh === 'token' || e.druh === 'siet') throw e;
        return { posledny: null, zdroje: {}, chyba: e.message };
      }),
      stav.gh.text(SUBOR_POLITIKY).then(JSON.parse).catch(() => null),
    ]);
    Object.assign(stav, { jadro, behy, policy });
    window.semafor = stav; // pre ladenie; dáta sú len v pamäti
    await zobrazModul(stav.aktivny ?? stav.moduly.find((m) => m.obrazovka)?.id ?? null);
  } catch (e) {
    if (e.druh === 'token' || e.druh === 'pristup') return obrazovkaTokenu(e.message);
    obrazovka(el('p', { class: 'chyba', role: 'alert' }, e.message || String(e)),
      el('button', { onclick: nacitajAZobraz }, 'Skúsiť znova'),
      el('button', { class: 'druhe', onclick: odhlasit }, 'Zmazať token z tohto zariadenia'));
  }
}

const spodok = () => el('div', { class: 'tlacidla' },
  el('button', { onclick: nacitajAZobraz }, 'Obnoviť'),
  el('button', { class: 'druhe', onclick: odhlasit }, 'Zmazať token z tohto zariadenia'),
  stav.expiracia ? el('p', { class: 'jemne' }, 'Token GitHubu platí do: ', stav.expiracia) : null);

// ciel: kam v module skočiť (posiela ho iný modul cez data.prejdi); navrat = odkiaľ používateľ prišiel.
async function zobrazModul(id, ciel = null) {
  stav.aktivny = id;
  const m = stav.moduly.find((x) => x.id === id);
  if (!m) return obrazovka(el('p', {}, 'Žiadny modul s obrazovkou.'), spodok());
  if (!m.obrazovka) return obrazovka(el('h1', {}, m.nazov), el('p', { class: 'jemne' }, 'Pripravuje sa.'), spodok());
  try {
    const modul = await import(`../modules/${m.id}/obrazovka.js`);
    const data = { jadro: stav.jadro, behy: stav.behy, policy: stav.policy, env: stav.env, gh: stav.gh, ciel,
      prejdi: (kam, c = {}) => zobrazModul(kam, { ...c, navrat: { id, nazov: m.menu ?? m.nazov, posun: window.scrollY } }) };
    const n = ciel?.navrat;
    obrazovka(n ? el('button', { class: 'odkaz', id: 'navrat', onclick: () => zobrazModul(n.id, { posun: n.posun }) }, `← Späť: ${n.nazov}`) : null,
      ...modul.vykresli({ el, data }), spodok());
  } catch (e) {
    obrazovka(el('h1', {}, m.nazov), el('p', { class: 'chyba', role: 'alert' }, `Obrazovku sa nepodarilo zobraziť: ${e.message || e}`), spodok());
  }
}

function odhlasit() {
  auth.zmazToken();
  stav.gh = null; stav.jadro = null; stav.behy = null; stav.policy = null; window.semafor = undefined;
  obrazovkaTokenu();
}

// ---------- Štart ----------
async function start() {
  stav.env = prostredie(window.location, auth.nacitajVlastnika());
  try {
    const reg = await (await fetch('app/modules/registry.json', { cache: 'no-store' })).json();
    stav.moduly = reg.moduly.filter((m) => m.zapnuty);
    // názov v menu z manifestu (mobil); bez manifestu názov z registra
    await Promise.all(stav.moduly.map(async (m) => {
      try { m.menu = (await (await fetch(`app/modules/${m.id}/manifest.json`, { cache: 'no-store' })).json()).menu?.mobil; } catch { /* názov z registra */ }
    }));
  } catch { stav.moduly = []; }

  const token = auth.nacitajToken();
  if (!token || !stav.env.vlastnik) return obrazovkaTokenu();
  stav.gh = klient({ token, vlastnik: stav.env.vlastnik, repo: stav.env.repo, vetva: stav.env.vetva });
  await nacitajAZobraz();
}

start();
