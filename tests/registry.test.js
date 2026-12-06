// Kontrola kontraktu: každý modul v registri má manifest so všetkými povinnými kľúčmi.
// Moduly neskorších fáz (zapnuty: false) manifest ešte mať nemusia.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const POVINNE = ['id', 'nazov', 'menu', 'obrazovky', 'cita_z_jadra', 'zapisuje',
  'planovane_ulohy', 'upozornenia', 'do_snapshotu', 'testy'];

const registry = JSON.parse(readFileSync('app/modules/registry.json', 'utf8'));

test('id modulov sú jedinečné', () => {
  const ids = registry.moduly.map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length);
});

for (const m of registry.moduly.filter((x) => x.zapnuty)) {
  test(`modul ${m.id} má platný manifest`, () => {
    const cesta = `app/modules/${m.id}/manifest.json`;
    assert.ok(existsSync(cesta), `chýba ${cesta}`);
    const manifest = JSON.parse(readFileSync(cesta, 'utf8'));
    for (const k of POVINNE) assert.ok(k in manifest, `${m.id}: chýba kľúč ${k}`);
    assert.equal(manifest.id, m.id);
    assert.ok(manifest.menu.mobil && manifest.menu.pc, `${m.id}: menu pre mobil aj pc`);
  });
}
