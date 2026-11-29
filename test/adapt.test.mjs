import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSpec } from '../lib/adapt.mjs';
import { customSpecFromPieces } from '../lib/custom-spec.mjs';
import { PRODUCTS, toSpec } from '../lib/vendor/planner.mjs';

const catalog = (slug) => toSpec(PRODUCTS.find((p) => p.slug === slug));

test('a changed archetype spec that builds is accepted, and parameters the parser drops are kept', () => {
  const sofa = catalog('kivik-3-seat-sofa-chaise-longue');
  const { spec, problem } = checkSpec({ ...sofa, size: { ...sofa.size, w: 240 } });
  assert.equal(problem, undefined);
  assert.equal(spec.size.w, 240);
  assert.equal(spec.sofa.chaise, sofa.sofa.chaise);
});

test('a spec of the wrong shape is refused with a reason', () => {
  assert.ok(checkSpec({ name: 'x', archetype: 'shelf' }).problem);
  assert.ok(checkSpec(null).problem);
});

test('a custom spec built from pieces passes; one without parts does not', () => {
  const board = (part, size, pos) => ({ part, shape: 'box', size, pos, rot: [0, 0, 0] });
  const custom = customSpecFromPieces({ name: 'Box', pieces: [board('bottom', [60, 2, 30], [0, 1, 0]), board('side', [2, 40, 30], [-31, 21, 0]), board('side', [2, 40, 30], [31, 21, 0]), board('top', [64, 2, 30], [0, 42, 0])] });
  assert.ok(checkSpec(custom).spec);
  assert.ok(checkSpec({ ...custom, custom: { parts: [], steps: [] } }).problem);
});

test('a chat answer that changes nothing in the build is recognised', async () => {
  const { sameBuild } = await import('../lib/adapt.mjs');
  const spec = { archetype: 'custom', size: { w: 140, h: 100, d: 190 }, custom: { parts: [{ id: 'P1', name: 'base', size: [1300, 60, 1750], pos: [0, 30, 0] }], steps: [] } };
  assert.equal(sameBuild(spec, { ...spec, minutes: 50 }), true);
  assert.equal(sameBuild(spec, { ...spec, custom: { ...spec.custom, parts: [...spec.custom.parts, { id: 'P2', name: 'slat', size: [1300, 15, 70], pos: [0, 70, 0] }] } }), false);
});
