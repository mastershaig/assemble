import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawingBounds, stageBox, playableParts, scatter, snapTarget, stepOfParts, nextStep, hintTarget, score, maxScore, rankFor, clock } from '../public/assemble/game-rules.js';

// Parts after geometry(): a box in mm, its centre and area.
const part = (name, x0, y0, x1, y1) => ({ name, bx0: x0, by0: y0, bx1: x1, by1: y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, area: (x1 - x0) * (y1 - y0) });
const table = () => [part('top', 0, 0, 100, 10), part('leg', 0, 10, 8, 80), part('leg', 92, 10, 100, 80), part('screw', 50, 5, 52, 7)];

test('the stage puts trays on both sides of the drawing', () => {
  const bounds = drawingBounds(table());
  assert.deepEqual([bounds.x0, bounds.y0, bounds.x1, bounds.y1, bounds.size], [0, 0, 100, 80, 100]);
  const box = stageBox(bounds);
  assert.ok(box.x < 0 && box.x + box.w > 100 && box.w > 2 * box.h * 0.9);
});

test('tiny parts start in place, the rest are playable', () => {
  const groups = table();
  assert.deepEqual(playableParts(groups, drawingBounds(groups)), [0, 1, 2]);
});

test('loose parts are scattered outside the target and turned at most 15°', () => {
  const groups = table(), bounds = drawingBounds(groups), parts = [0, 1, 2];
  const loose = scatter(groups, parts, bounds, () => 0.5);
  for (const i of parts) {
    const x = groups[i].cx + loose[i].dx;
    assert.ok(x < bounds.x0 || x > bounds.x1, `part ${i} lies in a tray`);
    assert.ok(Math.abs(loose[i].rotate) <= 15);
  }
});

test('a part snaps to the nearest free target with the same name, within the tolerance', () => {
  const groups = table(), bounds = drawingBounds(groups);
  assert.equal(snapTarget(groups, 1, { x: 95, y: 46 }, new Set(), bounds), 2, 'identical legs are interchangeable');
  assert.equal(snapTarget(groups, 1, { x: 95, y: 46 }, new Set([2]), bounds), -1, 'that target is taken');
  assert.equal(snapTarget(groups, 0, { x: 4, y: 45 }, new Set(), bounds), -1, 'wrong name');
  assert.equal(snapTarget(groups, 0, { x: 50, y: 30 }, new Set(), bounds), -1, 'too far');
});

test('the manual order decides the next step and the hint', () => {
  const groups = table(), steps = [{ add: [1, 2] }, { add: [0] }];
  const stepOf = stepOfParts(groups, steps);
  assert.deepEqual(stepOf, [2, 1, 1, 2]);
  assert.equal(nextStep(stepOf, [0, 1, 2], new Set()), 1);
  assert.equal(hintTarget(stepOf, [0, 1, 2], new Set([1])), 2);
  assert.equal(nextStep(stepOf, [0, 1, 2], new Set([1, 2])), 2);
  assert.equal(hintTarget(stepOf, [0, 1, 2], new Set([0, 1, 2])), -1);
});

test('score rewards placing in order, charges hints, misses and time, never below zero', () => {
  assert.equal(score({ placed: 3, inOrder: 3, hints: 0, misses: 0, seconds: 0 }), maxScore(3));
  assert.equal(score({ placed: 3, inOrder: 1, hints: 1, misses: 2, seconds: 30 }), 300 + 50 - 25 - 10 - 30);
  assert.equal(score({ placed: 0, inOrder: 0, hints: 9, misses: 0, seconds: 99 }), 0);
});

test('ranks go from grandmaster to the showroom', () => {
  assert.equal(rankFor(maxScore(4), 4), 'Flat-pack Grandmaster');
  assert.equal(rankFor(0, 4), 'Back to the showroom');
  assert.equal(clock(75), '1:15');
});
