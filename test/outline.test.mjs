import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trace, simplify, straighten } from '../public/outline.js';

const maskFrom = (rows) => ({ mask: Uint8Array.from(rows.join('').split(''), (c) => (c === '#' ? 1 : 0)), w: rows[0].length, h: rows.length });
const isBoundary = ({ mask, w, h }, [x, y]) => mask[y * w + x] === 1 && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
  const nx = x + dx, ny = y + dy;
  return nx < 0 || ny < 0 || nx >= w || ny >= h || !mask[ny * w + nx];
});

test('trace returns an empty outline for an empty mask', () => {
  assert.deepEqual(trace(new Uint8Array(9), 3, 3), []);
});

test('trace walks the boundary of a filled square once', () => {
  const m = maskFrom(['.....', '.###.', '.###.', '.###.', '.....']);
  const ring = trace(m.mask, m.w, m.h);
  assert.equal(ring.length, 8);
  assert.deepEqual(ring[0], [1, 1]);
  assert.ok(ring.every((p) => isBoundary(m, p)));
  assert.equal(new Set(ring.map(String)).size, ring.length);
});

test('trace follows an L-shape around its inner corner', () => {
  const m = maskFrom(['#..', '#..', '###']);
  const ring = trace(m.mask, m.w, m.h);
  assert.ok(ring.every((p) => isBoundary(m, p)));
  for (const corner of [[0, 0], [0, 2], [2, 2]]) assert.ok(ring.some((p) => String(p) === String(corner)), `missing ${corner}`);
});

test('simplify keeps inputs shorter than 4 points unchanged', () => {
  const pts = [[0, 0], [5, 1], [9, 0]];
  assert.equal(simplify(pts, 1), pts);
});

test('simplify drops points on a nearly straight noisy edge', () => {
  const pts = Array.from({ length: 41 }, (_, i) => [i, i % 2 ? 0.2 : 0]);
  const out = simplify(pts, 1);
  assert.ok(out.length <= 3, `got ${out.length} points`);
  assert.deepEqual(out[0], [0, 0]);
});

test('simplify loosens the tolerance until at most maxPoints remain', () => {
  const circle = Array.from({ length: 400 }, (_, i) => [100 * Math.cos((i / 400) * 2 * Math.PI), 100 * Math.sin((i / 400) * 2 * Math.PI)]);
  assert.ok(simplify(circle, 0.01, 12).length <= 12);
  assert.ok(simplify(circle, 0.01).length <= 36);
});

test('wobbly traced edges become straight, real corners stay', () => {
  // A 40×20 rectangle whose edges wobble by ±1 px, as traced from pixels.
  const ring = [];
  for (let x = 0; x < 40; x += 2) ring.push([x, x % 4 ? 1 : 0]);
  for (let y = 0; y < 20; y += 2) ring.push([40 + (y % 4 ? 1 : 0), y]);
  for (let x = 40; x > 0; x -= 2) ring.push([x, 20 + (x % 4 ? 1 : 0)]);
  for (let y = 20; y > 0; y -= 2) ring.push([y % 4 ? 1 : 0, y]);
  const straight = straighten(ring, 2.2);
  assert.ok(straight.length <= 6, `${straight.length} points left`);
  assert.ok(straight.length >= 4);
});

test('a circle keeps its roundness', () => {
  const circle = Array.from({ length: 64 }, (_, i) => [50 + 40 * Math.cos((i / 64) * 2 * Math.PI), 50 + 40 * Math.sin((i / 64) * 2 * Math.PI)]);
  assert.ok(straighten(circle, 2.2).length >= 12);
});
