import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pairCamLocks, targetSteps, calibrateSteps, fittingTotal, refineAssembly } from '../lib/rules.mjs';
import { sellerNotes } from '../scripts/bench/run.mjs';
import { fitStepModel } from '../scripts/bench/learn-rules.mjs';
import { assignPartsToSteps, partMatcher } from '../public/assemble/assembly-plan.js';
import { applyEdits } from '../public/assemble/manual-edits.js';

const count = (hardware, type) => hardware.filter((h) => h.type === type).reduce((a, h) => a + h.count, 0);

test('cam locks and cam lock bolts come in pairs', () => {
  const hardware = pairCamLocks([{ type: 'cam lock', count: 4 }, { type: 'cam lock bolt', count: 8 }]);
  assert.equal(count(hardware, 'cam lock'), 8);
  assert.equal(count(hardware, 'cam lock bolt'), 8);
  assert.equal(count(pairCamLocks([{ type: 'cam lock', count: 6 }]), 'cam lock bolt'), 6);
  assert.deepEqual(pairCamLocks([{ type: 'screw', count: 2 }]), [{ type: 'screw', count: 2 }]);
});

test('the step target grows with the number of fittings, tools do not count', () => {
  const model = { scale: 1.1, power: 0.66 };
  assert.equal(targetSteps(0, model), 1);
  assert.ok(targetSteps(100, model) > targetSteps(10, model));
  assert.equal(fittingTotal([{ type: 'dowel', count: 8 }, { type: 'allen key', count: 1 }]), 8);
});

const shelfPlan = () => [
  { add: ['side panel', 'bottom panel'], hardware: [{ type: 'dowel', count: 8 }, { type: 'cam lock', count: 4 }], tool: 'none', say: 'Join the panels.' },
  { add: ['back panel'], hardware: [{ type: 'nail', count: 20 }], tool: 'hammer', say: 'Nail the back.' },
];

test('a short plan grows like a real manual: fit fittings first, one piece per step, wall anchoring', () => {
  const steps = calibrateSteps(shelfPlan(), 6, { hardware: [], notes: ['anchor to wall'] });
  assert.equal(steps[0].say, 'Fit the dowels into the side panel.');
  assert.deepEqual(steps[0].add, ['side panel']);
  assert.deepEqual(steps[1].add, ['bottom panel']);
  assert.equal(steps.at(-1).hardware[0].type, 'wall bracket');
  assert.ok(steps.length <= 6);
});

test('a plan never grows past what the rules can justify, and an overlong one is merged', () => {
  const single = [{ add: ['top'], hardware: [], tool: 'none', say: 'Place the top.' }];
  assert.equal(calibrateSteps(single, 20, { hardware: [], notes: [] }).length, 1);
  const long = Array.from({ length: 10 }, (_, k) => ({ add: [`part ${k}`], hardware: [] }));
  const merged = calibrateSteps(long, 2, { hardware: [], notes: [] });
  assert.equal(merged.length, 3);
  assert.equal(merged.flatMap((s) => s.add).length, 10);
});

test('refining pairs the cam locks and sets the step target from the fittings', () => {
  const rules = { stepModel: { scale: 1, power: 1 } };
  const plan = { hardware: [{ type: 'cam lock', count: 4 }, { type: 'allen key', count: 1 }], tools: ['allen key'], steps: shelfPlan(), notes: [] };
  const refined = refineAssembly(plan, { rules });
  assert.equal(refined.stepTarget, 8);
  assert.equal(count(refined.hardware, 'cam lock bolt'), 4);
  assert.deepEqual(refined.tools, ['allen key']);
  assert.equal(refineAssembly(plan, { rules: null }), plan);
});

test('drawers are put together before they go in, doors are adjusted after', () => {
  const plan = [{ add: ['carcass'], hardware: [] }, { add: ['drawer'], hardware: [] }, { add: ['door'], hardware: [] }];
  const steps = calibrateSteps(plan, 10, { hardware: [], notes: [] });
  const says = steps.map((s) => s.say || s.add.join());
  assert.deepEqual(steps.map((s) => s.kind || ''), ['', 'subassembly', 'subassembly', '', '', 'adjust']);
  assert.match(says[1], /sides of the drawer/);
  assert.match(says[5], /door hangs straight/);
});

test('the seller notes read like a parts list', () => {
  assert.equal(sellerNotes({ hardware: [{ type: 'dowel', count: 8 }, { type: 'cam lock', count: 0 }] }), 'In the box: 8 × dowel.');
  assert.equal(sellerNotes({}), '');
});

test('the step model is a log-log fit over real manuals', () => {
  const model = fitStepModel([{ total: 10, steps: 5 }, { total: 100, steps: 50 }]);
  assert.equal(model.power, 1);
  assert.equal(model.scale, 0.5);
  assert.equal(fittingTotal([{ type: 'Wooden dowel', count: 8 }, { type: 'Allen key', count: 1 }, { type: 'sticker', count: 2 }]), 8);
});

const groups = [{ name: 'side', area: 9 }, { name: 'top', area: 5 }];

test('steps with only fittings survive into the manual; forgotten parts go into the last step with parts', () => {
  const planned = [{ add: ['side'], hardware: [] }, { add: [], hardware: [{ type: 'cam lock', count: 4 }] }, { add: [], hardware: [] }];
  const steps = assignPartsToSteps(planned, groups, partMatcher(groups));
  assert.equal(steps.length, 2);
  assert.deepEqual(steps.map((s) => s.add), [[0, 1], []]);
});

test('splitting a fittings-only step keeps it', () => {
  const manual = { groups, counts: [1, 1], steps: [{ add: [0, 1], hardware: [] }, { add: [], hardware: [{ type: 'cam lock', count: 4 }] }] };
  applyEdits(manual, [{ type: 'split', step: 2 }]);
  assert.equal(manual.steps.length, 2);
  applyEdits(manual, [{ type: 'merge', step: 2 }]);
  assert.deepEqual(manual.steps.map((s) => s.add), [[0, 1]]);
});
