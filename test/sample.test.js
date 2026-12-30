import test from 'node:test';
import assert from 'node:assert/strict';
import { format, gridSurface, marchingSquares, niceStep, sampleCurve, surfaceNets } from '../src/plot/sample.js';

const px = { ox: 0, oy: 0, oz: 0, kx: 100, ky: 100, kz: 1 };
const one = { ox: 0, oy: 0, oz: 0, kx: 1, ky: 1, kz: 1 };
const curve = (f) => { const out = []; sampleCurve((x, o) => { o[0] = x; o[1] = f(x); }, -8, 8, 1600, px, out, { step: 6, limit: [900, 900, 1e9] }); return out; };
const longest = (l) => { let m = 0; for (let i = 0; i < l.length; i += 6) m = Math.max(m, Math.hypot(l[i] - l[i + 3], l[i + 1] - l[i + 4])); return m; };

test('curves are broken at jumps and poles, not at steep places', () => {
  for (const f of [Math.tan, (x) => 1 / x, Math.floor, (x) => 1 / (x - 0.123)]) assert.ok(longest(curve(f)) <= 6.01);
  const steep = curve((x) => 1e6 * x);
  assert.ok(steep.length >= 6 && longest(steep) > 500);
  const root = curve(Math.sqrt);
  assert.ok(Math.min(...root.filter((_, i) => i % 3 === 0)) < 0.5, 'reaches its end at 0');
  assert.ok(curve((x) => Math.sin(1 / x)).length < 3e5);
});
test('marching squares', () => {
  const lines = []; const fill = [];
  marchingSquares((x, y) => 4 - x * x - y * y, [-3, 3], [-3, 3], 60, 60, one, 0, lines, fill);
  for (let i = 0; i < lines.length; i += 3) assert.ok(Math.abs(Math.hypot(lines[i], lines[i + 1]) - 2) < 1e-3);
  let area = 0;
  for (let i = 0; i < fill.length; i += 9) area += Math.abs((fill[i + 3] - fill[i]) * (fill[i + 7] - fill[i + 1]) - (fill[i + 6] - fill[i]) * (fill[i + 4] - fill[i + 1])) / 2;
  assert.ok(Math.abs(area - 4 * Math.PI) < 0.03, area);
  const pole = [];
  marchingSquares((x) => 1 / (x - 0.013), [-3, 3], [-3, 3], 60, 60, one, 0, pole);
  assert.equal(pole.length, 0);
});
test('surface nets make a closed sphere facing one way', () => {
  const m = surfaceNets((x, y, z) => x * x + y * y + z * z - 4, [[-3, 3], [-3, 3], [-3, 3]], 32, one, [1, 1, 1]);
  const p = m.positions;
  let volume = 0;
  for (let i = 0; i < m.index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [...p.slice(m.index[i + k] * 3, m.index[i + k] * 3 + 3)]);
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  assert.ok(Math.abs(Math.abs(volume) - (32 / 3) * Math.PI) < 0.5, volume);
  for (let i = 0; i < p.length; i += 3) assert.ok(Math.abs(Math.hypot(p[i], p[i + 1], p[i + 2]) - 2) < 0.03);
});
test('surfaces leave out jumps and gaps', () => {
  const opts = { gridP: 1, gridQ: 1, half: [5, 5, 5] };
  const full = gridSurface((x, y, o) => { o[0] = x; o[1] = y; o[2] = x * y; }, [-1, 1], [-1, 1], 10, 10, one, opts);
  assert.equal(full.index.length, 600);
  const gap = gridSurface((x, y, o) => { o[0] = x; o[1] = y; o[2] = Math.sqrt(x); }, [-1, 1], [-1, 1], 10, 10, one, opts);
  assert.equal(gap.index.length, 300);
  const pole = gridSurface((x, y, o) => { o[0] = x; o[1] = y; o[2] = 1 / (x - 0.01); }, [-1, 1], [-1, 1], 100, 10, one, opts);
  assert.ok(pole.index.length < 6000);
});
test('labels', () => {
  assert.equal(format(0.30000000000000004, 0.1), '0.3'); assert.equal(format(-2, 1), '−2'); assert.equal(format(1e-17, 0.1), '0');
  assert.equal(format(2e7, 1e6), '2×10⁷'); assert.equal(format(100, 50), '100'); assert.equal(format(0.00002, 0.00001), '2×10⁻⁵');
  assert.equal(format(1234.5678), '1234.6'); assert.equal(format(10000020, 10), '1.000002×10⁷');
  assert.equal(niceStep(0.03).step.toFixed(3), '0.050');
});
