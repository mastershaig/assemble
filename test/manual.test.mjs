import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stripCount, partMatcher, assignPartsToSteps, inventoryCounts, assembleManual } from '../public/assemble/assembly-plan.js';
import { applyEdits } from '../public/assemble/manual-edits.js';

const parts = (...names) => names.map((name, i) => ({ name, area: 100 - i }));

test('count suffixes are stripped from part names', () => {
  assert.equal(stripCount('side panel x2'), 'side panel');
  assert.equal(stripCount('leg ×4'), 'leg');
  assert.equal(stripCount('shelf'), 'shelf');
});

test('planned names match exact parts before partial ones', () => {
  const indexOf = partMatcher(parts('shelf', 'top shelf', 'leg'));
  assert.equal(indexOf('Top Shelf'), 1);
  assert.equal(indexOf('shelf'), 0);
  assert.equal(indexOf('front leg'), 2);
  assert.equal(indexOf('door'), -1);
});

test('every part is assembled exactly once, forgotten parts go into the last step', () => {
  const groups = parts('side', 'shelf', 'back');
  const steps = assignPartsToSteps([{ add: ['side', 'side'] }, { add: ['shelf'] }], groups, partMatcher(groups));
  assert.deepEqual(steps.map((s) => s.add), [[0], [1, 2]]);
});

test('without a plan the biggest part comes first, one per step', () => {
  const groups = [{ name: 'a', area: 1 }, { name: 'b', area: 9 }];
  assert.deepEqual(assignPartsToSteps([], groups, partMatcher(groups)).map((s) => s.add), [[1], [0]]);
});

test('identical pieces are listed once with their count', () => {
  const groups = parts('leg', 'leg', 'top');
  assert.deepEqual(inventoryCounts([{ part: 'leg', count: 4 }], groups, partMatcher(groups)), [4, 0, 1]);
});

function sampleManual() {
  const groups = parts('side panel', 'shelf', 'back panel');
  const assembly = { title: 'Boksund', steps: [{ add: ['side panel'] }, { add: ['shelf'] }, { add: ['back panel'] }], inventory: [], tools: ['none', 'screwdriver'] };
  return assembleManual({ plan: { object: 'bookcase', parts: [] }, groups, assembly, origin: {} });
}

test('a manual gets an upper-case title and drops "none" tools', () => {
  const manual = sampleManual();
  assert.equal(manual.title, 'BOKSUND');
  assert.deepEqual(manual.tools, ['screwdriver']);
});

test('chat edits merge and split steps and rename the manual', () => {
  const manual = sampleManual();
  applyEdits(manual, [{ type: 'merge', step: 2 }, { type: 'title', value: 'snöflinga' }]);
  assert.deepEqual(manual.steps.map((s) => s.add), [[0, 1], [2]]);
  assert.equal(manual.title, 'SNÖFLINGA');
  applyEdits(manual, [{ type: 'split', step: 1 }]);
  assert.deepEqual(manual.steps.map((s) => s.add), [[0], [1], [2]]);
});

test('edits that point at missing steps change nothing', () => {
  const manual = sampleManual();
  applyEdits(manual, [{ type: 'merge', step: 1 }, { type: 'merge', step: 9 }, { type: 'unknown' }]);
  assert.equal(manual.steps.length, 3);
});
