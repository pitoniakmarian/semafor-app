// Úloha 74: prostredie, klient GitHubu a načítanie jadra (fetch je nahradený, žiadna sieť, žiadne dáta).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { vetvaZAdresy, vlastnikZAdresy, prostredie } from '../app/core/env.js';
import { klient, chybaZOdpovede } from '../app/core/github.js';
import { nacitajJadro, pocetZaznamov } from '../app/core/jadro.js';
import { vycistiToken } from '../app/core/auth.js';

test('vetva podľa adresy: /test/ → test, inak main', () => {
  assert.equal(vetvaZAdresy('/semafor-app/test/'), 'test');
  assert.equal(vetvaZAdresy('/semafor-app/test/index.html'), 'test');
  assert.equal(vetvaZAdresy('/semafor-app/'), 'main');
  assert.equal(vetvaZAdresy('/'), 'main');
  assert.equal(vetvaZAdresy('/semafor-app/testy/'), 'main');
});

test('vlastník z adresy GitHub Pages, inde uložený', () => {
  assert.equal(vlastnikZAdresy('nekto.github.io'), 'nekto');
  assert.equal(vlastnikZAdresy('localhost'), null);
  assert.equal(prostredie({ hostname: 'localhost', pathname: '/' }, 'ulozeny').vlastnik, 'ulozeny');
  assert.deepEqual(prostredie({ hostname: 'nekto.github.io', pathname: '/semafor-app/test/' }),
    { vetva: 'test', test: true, vlastnik: 'nekto', repo: 'semafor-data' });
});

test('token: odstráni medzery, zalomenia a úvodzovky z kopírovania', () => {
  assert.equal(vycistiToken('  "abc\n123 " '), 'abc123');
  assert.equal(vycistiToken(''), '');
});

test('chyby GitHubu majú druh podľa stavu', () => {
  assert.equal(chybaZOdpovede(401, 'x').druh, 'token');
  assert.equal(chybaZOdpovede(404, 'x').druh, 'pristup');
  assert.equal(chybaZOdpovede(403, 'x').druh, 'limit');
  assert.equal(chybaZOdpovede(500, 'x').druh, 'data');
});

// Falošný GitHub: priečinok derived/jadro s dvoma súbormi a jedným pokazeným.
function falosnyFetch(volania, { status = 200 } = {}) {
  const odpoved = (telo, hlavicky = {}) => ({
    ok: status === 200, status,
    headers: { get: (k) => hlavicky[k.toLowerCase()] ?? null },
    json: async () => (typeof telo === 'string' ? JSON.parse(telo) : telo),
    text: async () => (typeof telo === 'string' ? telo : JSON.stringify(telo)),
  });
  return async (url, opt) => {
    volania.push({ url, opt });
    const u = new URL(url);
    if (u.pathname === '/repos/o/semafor-data') return odpoved({}, { 'github-authentication-token-expiration': '2027-12-01 00:00:00 UTC' });
    if (u.pathname === '/repos/o/semafor-data/commits') return odpoved([{ commit: { message: 'import 2026-12-13\n\nx', committer: { date: '2026-12-13T20:00:00Z' } } }]);
    if (u.pathname.endsWith('/contents/derived/jadro')) return odpoved([
      { name: 'ucty.json', path: 'derived/jadro/ucty.json', type: 'file', size: 10 },
      { name: 'ceny.json', path: 'derived/jadro/ceny.json', type: 'file', size: 10 },
      { name: 'zle.json', path: 'derived/jadro/zle.json', type: 'file', size: 3 },
      { name: 'README.md', path: 'derived/jadro/README.md', type: 'file', size: 3 },
    ]);
    if (u.pathname.endsWith('/ucty.json')) return odpoved('[{"id":"a"},{"id":"b"}]');
    if (u.pathname.endsWith('/ceny.json')) return odpoved('[{"cena":1}]');
    if (u.pathname.endsWith('/zle.json')) return odpoved('{nie json');
    throw new Error('neznáma adresa ' + url);
  };
}

test('klient posiela token, vetvu a raw médium', async () => {
  const volania = [];
  const g = klient({ token: 'T', vlastnik: 'o', repo: 'semafor-data', vetva: 'test', fetchFn: falosnyFetch(volania) });
  assert.equal((await g.overPristup()).expiracia, '2027-12-01 00:00:00 UTC');
  await g.text('derived/jadro/ucty.json');
  const posledne = volania.at(-1);
  assert.match(posledne.url, /contents\/derived\/jadro\/ucty\.json\?ref=test$/);
  assert.equal(posledne.opt.headers.Authorization, 'Bearer T');
  assert.equal(posledne.opt.headers.Accept, 'application/vnd.github.raw+json');
});

test('jadro: načíta všetky .json, pokazený súbor označí a ostatné nezastaví', async () => {
  const g = klient({ token: 'T', vlastnik: 'o', repo: 'semafor-data', vetva: 'main', fetchFn: falosnyFetch([]) });
  const j = await nacitajJadro(g);
  assert.deepEqual(Object.keys(j.subory).sort(), ['ceny', 'ucty']);
  assert.deepEqual(j.prehlad.map((p) => p.nazov), ['ceny', 'ucty', 'zle']);
  assert.equal(j.prehlad.find((p) => p.nazov === 'ucty').zaznamy, 2);
  assert.ok(j.prehlad.find((p) => p.nazov === 'zle').chyba);
  assert.equal(j.zmena.sprava, 'import 2026-12-13');
});

test('jadro: neplatný token sa vyhodí ako chyba tokenu', async () => {
  const g = klient({ token: 'zly', vlastnik: 'o', repo: 'semafor-data', vetva: 'main', fetchFn: falosnyFetch([], { status: 401 }) });
  await assert.rejects(nacitajJadro(g), (e) => e.druh === 'token');
});

test('jadro: výpadok siete sa vyhodí ako chyba siete', async () => {
  const g = klient({ token: 'T', vlastnik: 'o', repo: 'semafor-data', vetva: 'main', fetchFn: async () => { throw new TypeError('offline'); } });
  await assert.rejects(nacitajJadro(g), (e) => e.druh === 'siet');
});

test('počet záznamov: pole, objekt, iné', () => {
  assert.equal(pocetZaznamov([1, 2]), 2);
  assert.equal(pocetZaznamov({ a: 1 }), 1);
  assert.equal(pocetZaznamov(5), 1);
});
