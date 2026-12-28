// Prehľad, graf Výkonnosť (43f, 48b). Vymyslené dáta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chybaSuboru, bodyRadu, geometriaVynosu, riadkyMetrik, usekyBenchmarku } from '../app/modules/prehlad/vykonnost.js';

const d = {
  verzia: 1, od: '2025-11-10', do: '2026-02-10', definitivne_do: '2026-01-31',
  suhrn: { celok: { od: '2025-11-10' }, eic: { od: '2025-11-10' }, ibkr: { od: '2026-01-15' } },
  body: [
    { datum: '2025-11-10', celok: -0.01, eic: -0.01, ibkr: null, benchmark: 0, benchmark_ibkr: null },
    { datum: '2025-11-30', celok: 0.02, eic: 0.03, ibkr: null, benchmark: 0.05, benchmark_ibkr: null },
    { datum: '2025-12-31', celok: -0.08, eic: -0.09, ibkr: null, benchmark: -0.12, benchmark_ibkr: null },
    { datum: '2026-01-31', celok: 0.11, eic: 0.12, ibkr: 0.001, benchmark: null, benchmark_ibkr: 0.004 },
    { datum: '2026-02-10', celok: 0.1, eic: 0.11, ibkr: 0.002, benchmark: 0.13, benchmark_ibkr: -0.002, predbezne: true },
  ],
};

test('43f: rad časti začína nulou v deň prvého vkladu; IBKR má vlastný začiatok aj benchmark', () => {
  assert.deepEqual(bodyRadu(d, 'ibkr').map((b) => [b.datum, b.vynos, b.benchmark, b.predbezne]),
    [['2026-01-15', 0, 0, false], ['2026-01-31', 0.001, 0.004, false], ['2026-02-10', 0.002, -0.002, true]]);
  assert.equal(bodyRadu(d, 'celok').length, 5);
  assert.deepEqual(bodyRadu({ ...d, suhrn: {} }, 'ibkr'), []);
});

test('43f: os zahŕňa nulu aj záporné výnosy, chýbajúci benchmark preruší čiaru', () => {
  const g = geometriaVynosu(bodyRadu(d, 'celok'), { sirka: 300, vyska: 200 });
  assert.ok(g.ymin <= -0.12 && g.ymax >= 0.13);
  assert.ok(g.osY.some((t) => Math.abs(t.v) < 1e-9));
  assert.ok(g.osY.every((t) => t.y >= g.okraj.h - 1e-6 && t.y <= 200 - g.okraj.d + 1e-6));
  assert.equal((g.benchmark.match(/M/g) ?? []).length, 2);
  assert.equal((g.vynos.match(/M/g) ?? []).length, 1);
  assert.deepEqual(g.osX.map((t) => t.text), ['2026']);
  assert.deepEqual(geometriaVynosu(bodyRadu(d, 'ibkr')).osX.map((t) => t.text), ['31. 1.', '10. 2.']);
});

test('48b: metriky celku vedľa benchmarku, chýbajúca hodnota je null', () => {
  const r = riadkyMetrik({ celok: { sharpe: 0.8, volatilita: 0.1, max_prepad: -0.2 }, benchmark: { sharpe: 0.9 } });
  assert.deepEqual(r.find((x) => x.nazov === 'Sharpe'), { nazov: 'Sharpe', format: 'cislo', celok: 0.8, benchmark: 0.9 });
  assert.equal(r.find((x) => x.nazov === 'Max. prepad').benchmark, null);
  assert.deepEqual(riadkyMetrik(null), []);
});

test('súbor výkonnosti: neznáma verzia a prázdne body sú chyba', () => {
  assert.equal(chybaSuboru(d), null);
  assert.match(chybaSuboru({ ...d, verzia: 2 }), /verzia/);
  assert.match(chybaSuboru({ ...d, body: [] }), /nemá body/);
  assert.match(chybaSuboru(null), /prázdny/);
});

test('43f: úseky benchmarku sa orežú na obdobie časti; bez zloženia je zoznam prázdny', () => {
  const z = { benchmark_zlozenie: [{ od: null, do: '2025-12-31', nazov: 'Starý' }, { od: '2026-01-01', do: null, nazov: 'Nový', fond: 'Celý názov' }] };
  assert.deepEqual(usekyBenchmarku(z, '2025-11-10', '2026-02-10'), [
    { nazov: 'Starý', fond: null, od: '2025-11-10', do: '2025-12-31' },
    { nazov: 'Nový', fond: 'Celý názov', od: '2026-01-01', do: '2026-02-10' }]);
  assert.deepEqual(usekyBenchmarku(z, '2026-01-15', '2026-02-10').map((u) => [u.nazov, u.od]), [['Nový', '2026-01-15']]);
  assert.deepEqual(usekyBenchmarku({}, '2026-01-15', '2026-02-10'), []);
});
