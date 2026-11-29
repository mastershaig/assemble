import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, parseSpec, PRODUCTS, toSpec } from '../lib/vendor/planner.mjs';
import { customSpecFromPieces } from '../lib/custom-spec.mjs';
import { descriptorOf } from '../lib/descriptor.mjs';

const board = (part, size, pos) => ({ part, shape: 'box', size, pos, rot: [0, 0, 0] });
const bookcase = [
  board('bottom panel', [80, 2, 30], [0, 1, 0]),
  board('side panel', [2, 102, 30], [-41, 51, 0]),
  board('side panel', [2, 102, 30], [41, 51, 0]),
  board('shelf', [80, 2, 30], [0, 50, 0]),
  board('top panel', [84, 2, 30], [0, 103, 0]),
  board('back panel', [84, 104, 0.4], [0, 52, -15.2]),
];

test('our pieces and joinery become a custom spec the plan builder accepts', () => {
  const spec = customSpecFromPieces({ name: 'alvind', pieces: bookcase });
  assert.equal(spec.archetype, 'custom');
  assert.equal(spec.name, 'ALVIND');
  assert.equal(spec.custom.parts.length, bookcase.length);
  assert.deepEqual(spec.custom.parts[0].size, [800, 20, 300]); // centimetres become millimetres
  const plan = buildPlan(spec);
  assert.ok(plan.steps.length >= 4 && plan.parts.length >= 4);
});

test('too few pieces is not a custom spec', () => {
  assert.equal(customSpecFromPieces({ pieces: [bookcase[0]] }), null);
});

test('an adapted spec is validated by the catalog parser and builds', () => {
  const spec = parseSpec({ name: 'Kubik', category: 'Shelving unit', archetype: 'shelf', size: { w: 147, h: 147, d: 39 }, shelf: { style: 'grid', cols: 4, rows: 4, back: false } });
  assert.equal(spec.name, 'KUBIK');
  assert.ok(buildPlan(spec).steps.length > 0);
  assert.equal(parseSpec({ name: 'X', archetype: 'lamp', size: { w: 1, h: 1, d: 1 } }), null);
});

test('catalog products and photos are described the same way', () => {
  const kallax = toSpec(PRODUCTS.find((p) => p.slug === 'kallax-2x2'));
  assert.equal(descriptorOf(kallax), 'shelf; Shelving unit; 77x77x39 cm; style grid, cols 2, rows 2, no back');
  assert.equal(descriptorOf({ archetype: 'drawers', category: 'Chest of drawers', variant: 'Chest of 3 drawers', size: { w: 80, h: 78, d: 48 }, drawers: { rows: 3, knobs: 'none' } }), 'drawers; Chest of drawers, Chest of 3 drawers; 80x78x48 cm; rows 3, knobs none');
});
