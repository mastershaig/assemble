import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canon, scoreOne } from '../scripts/bench/score.mjs';

test('canon maps manual wording to canonical hardware types', () => {
  const cases = { 'Hex key 4mm': 'allen key', 'cam lock screw': 'cam lock bolt', 'Cam lock': 'cam lock', 'wall fitting': 'wall bracket', 'shelf support': 'shelf pin', 'wooden dowel': 'dowel', 'M6 nut': 'nut', 'bolt M6x40': 'bolt', 'screw 4x30': 'screw', 'plastic glide': 'foot', 'castor': 'caster', 'drawer runner': 'drawer runner', 'cover cap': 'plug', 'sticker': 'other' };
  for (const [input, expected] of Object.entries(cases)) assert.equal(canon(input), expected, input);
});

test('a perfect prediction scores 1 overall', () => {
  const manual = { hardware: [{ type: 'screw', count: 8 }, { type: 'allen key', count: 1 }], tools: ['screwdriver'], notes: ['anchor to wall'], steps: 6 };
  const score = scoreOne(manual, { ...manual, wall_anchor: true });
  assert.equal(score.overall, 1);
});

test('missing hardware, wrong anchoring and fewer steps lower the score', () => {
  const truth = { hardware: [{ type: 'screw', count: 8 }, { type: 'dowel', count: 4 }], tools: ['allen key'], wall_anchor: true, steps: 10 };
  const score = scoreOne({ hardware: [{ type: 'screw', count: 4 }], tools: [], notes: [], steps: 5 }, truth);
  assert.equal(score.anchor, 0);
  assert.equal(score.steps, 0.5);
  assert.equal(score.counts, 0.5);
  assert.ok(score.types > 0 && score.types < 1);
});
