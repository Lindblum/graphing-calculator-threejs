import assert from 'node:assert/strict';
import test from 'node:test';
import { chains, clipTriangles } from '../src/plot/save3d.js';

const area = ({ data, index }, stride) => {
  let sum = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => data.slice(index[i + k] * stride, index[i + k] * stride + 2));
    sum += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
  }
  return sum;
};

test('triangles are cut at the box, what they carry with them', () => {
  // a 4 × 4 square whose fourth number is its x
  const square = new Float32Array([-2, -2, 0, -2, 2, -2, 0, 2, 2, 2, 0, 2, -2, 2, 0, -2]);
  const cut = clipTriangles(square, 4, [0, 1, 2, 0, 2, 3], [1, 1, 1]);
  assert.ok(Math.abs(area(cut, 4) - 4) < 1e-6);
  for (let i = 0; i < cut.data.length; i += 4) { assert.ok(Math.abs(cut.data[i]) <= 1 + 1e-6); assert.ok(Math.abs(cut.data[i] - cut.data[i + 3]) < 1e-6); }
  assert.equal(clipTriangles(square, 4, [0, 1, 2], [3, 3, 3]).index.length, 3);
  assert.equal(clipTriangles(new Float32Array([5, 5, 0, 6, 5, 0, 5, 6, 0]), 3, [0, 1, 2], [1, 1, 1]).index.length, 0);
  assert.equal(clipTriangles(new Float32Array([NaN, 0, 0, 1, 0, 0, 0, 1, 0]), 3, [0, 1, 2], [1, 1, 1]).index.length, 0);
});

test('lines are joined where they meet, and cut at the box', () => {
  const made = chains([-3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0.5, 0.5, 0, 0.6, 0.5, 0], [1, 1, 1]);
  assert.deepEqual(made.map((c) => c.map((p) => p.toArray())), [[[-1, 0, 0], [0, 0, 0], [0, 1, 0]], [[0.5, 0.5, 0], [0.6, 0.5, 0]]]);
});
