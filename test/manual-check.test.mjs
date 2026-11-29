import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MANUAL_LIMITS, manualProblem } from '../public/assemble/manual-check.js';

const ok = { title: 'Shelf', steps: [{ add: ['side'] }], groups: [{ name: 'side', polys: [[[0, 0], [1, 0], [1, 1]]] }] };

test('a normal saved manual passes', () => assert.equal(manualProblem(ok), null));

test('crafted manuals are refused', () => {
  assert.ok(manualProblem(null) && manualProblem([]) && manualProblem({ steps: [] }));
  assert.ok(manualProblem({ ...ok, steps: Array.from({ length: MANUAL_LIMITS.steps + 1 }, () => ({})) }));
  assert.ok(manualProblem({ ...ok, groups: [{ name: 42, polys: [] }] }));
  assert.ok(manualProblem({ ...ok, pieces: Array.from({ length: MANUAL_LIMITS.pieces + 1 }, () => ({ part: 'p', size: [1, 1, 1], pos: [0, 0, 0] })) }));
  assert.ok(manualProblem({ ...ok, partArt: { side: 'x'.repeat(MANUAL_LIMITS.partArtChars + 1) } }));
  assert.ok(manualProblem({ ...ok, spec: { custom: { parts: [], steps: Array.from({ length: MANUAL_LIMITS.steps + 1 }, () => ({})) } } }));
  let deep = {};
  for (let i = 0; i < 20; i++) deep = { deep };
  assert.ok(manualProblem({ ...ok, deep }));
});
