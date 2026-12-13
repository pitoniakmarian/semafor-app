// Shell appky.
//
// Zodpovednosti jadra (a nič viac):
//   auth      token GitHubu v localStorage tohto zariadenia, jeho zadanie a zmazanie (auth.js)
//   github    čítanie súborov v semafor-data cez GitHub REST API (github.js)
//   env       ostrá verzia číta vetvu "main", verzia pod /test/ číta vetvu "test" (env.js)
//   jadro     načítanie derived/jadro/*.json (jadro.js)
//   registry  app/modules/registry.json, menu zapnutých modulov
//
// Moduly medzi sebou nekomunikujú; čítajú len dáta jadra (derived/, config/ v semafor-data)
// a zapisujú len do vlastných záznamov. Obrazovky modulov pribudnú v ďalších úlohách.

import { prostredie } from './env.js';
import { klient } from './github.js';
import { nacitajJadro } from './jadro.js';
import * as auth from './auth.js';

const app = document.getElementById('app');
const stav = { env: null, gh: null, jadro: null, moduly: [], expiracia: null };

function el(tag, attrs = {}, ...deti) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'onclick' || k === 'onsubmit') e[k] = v;
    else if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const d of deti.flat()) if (d !== null && d !== undefined && d !== false) e.append(d);
  return e;
}

function obrazovka(...obsah) {
  app.replaceChildren(
    el('header', { class: 'pas' },
      el('strong', {}, 'Semafor'),
      stav.env?.test ? el('span', { class: 'stitok test' }, 'TEST') : null,
      stav.env ? el('span', { class: 'jemne' }, `dáta: ${stav.env.repo} / ${stav.env.vetva}`) : null),
    el('section', { class: 'obsah' }, ...obsah));
}

const datumSk = (iso) => (iso ? new Date(iso).toLocaleString('sk-SK', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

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

// ---------- Načítanie jadra ----------
async function nacitajAZobraz() {
  obrazovka(el('p', {}, 'Načítavam jadro dát…'));
  try {
    stav.jadro = await nacitajJadro(stav.gh);
    window.semafor = stav; // pre moduly a ladenie; dáta sú len v pamäti
    obrazovkaPrehladuDat();
  } catch (e) {
    if (e.druh === 'token' || e.druh === 'pristup') return obrazovkaTokenu(e.message);
    obrazovka(el('p', { class: 'chyba', role: 'alert' }, e.message || String(e)),
      el('button', { onclick: nacitajAZobraz }, 'Skúsiť znova'),
      el('button', { class: 'druhe', onclick: odhlasit }, 'Zmazať token z tohto zariadenia'));
  }
}

function obrazovkaPrehladuDat() {
  const { prehlad, zmena } = stav.jadro;
  const chyby = prehlad.filter((p) => p.chyba);
  obrazovka(
    el('h1', {}, 'Dáta načítané'),
    el('p', { id: 'stav-jadra', class: chyby.length ? 'chyba' : 'ok' },
      chyby.length ? `Jadro: ${chyby.length} z ${prehlad.length} súborov sa nepodarilo načítať.`
        : `Jadro: ${prehlad.length} súborov načítaných.`),
    el('p', { class: 'jemne' }, 'Posledná zmena jadra: ', datumSk(zmena?.datum), zmena ? ` (${zmena.sprava})` : ''),
    stav.expiracia ? el('p', { class: 'jemne' }, 'Token platí do: ', stav.expiracia) : null,
    el('table', { id: 'subory-jadra' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Súbor'), el('th', {}, 'Záznamy'))),
      el('tbody', {}, prehlad.map((p) => el('tr', {},
        el('td', {}, `${p.nazov}.json`),
        el('td', { class: p.chyba ? 'chyba' : '' }, p.chyba ? p.chyba : String(p.zaznamy)))))),
    el('h2', {}, 'Moduly'),
    el('ul', { class: 'moduly' }, stav.moduly.map((m) => el('li', {}, m.nazov, el('span', { class: 'jemne' }, ' — pripravuje sa')))),
    el('div', { class: 'tlacidla' },
      el('button', { onclick: nacitajAZobraz }, 'Obnoviť'),
      el('button', { class: 'druhe', onclick: odhlasit }, 'Zmazať token z tohto zariadenia')));
}

function odhlasit() {
  auth.zmazToken();
  stav.gh = null; stav.jadro = null; window.semafor = undefined;
  obrazovkaTokenu();
}

// ---------- Štart ----------
async function start() {
  stav.env = prostredie(window.location, auth.nacitajVlastnika());
  try {
    const reg = await (await fetch('app/modules/registry.json', { cache: 'no-store' })).json();
    stav.moduly = reg.moduly.filter((m) => m.zapnuty);
  } catch { stav.moduly = []; }

  const token = auth.nacitajToken();
  if (!token || !stav.env.vlastnik) return obrazovkaTokenu();
  stav.gh = klient({ token, vlastnik: stav.env.vlastnik, repo: stav.env.repo, vetva: stav.env.vetva });
  await nacitajAZobraz();
}

start();
