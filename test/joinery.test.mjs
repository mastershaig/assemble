import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findJoints, geometricSteps, validateSteps } from '../public/assemble/joinery.js';

const board = (part, size, pos) => ({ part, shape: 'box', size, pos, rot: [0, 0, 0] });
// A small bookcase: bottom, two sides, a loose shelf, a top, a thin back and a door.
const bookcase = [
  board('bottom panel', [80, 2, 30], [0, 1, 0]),
  board('side panel', [2, 102, 30], [-41, 51, 0]),
  board('side panel', [2, 102, 30], [41, 51, 0]),
  board('shelf', [80, 2, 30], [0, 50, 0]),
  board('top panel', [84, 2, 30], [0, 103, 0]),
  board('back panel', [84, 104, 0.4], [0, 52, -15.2]),
  board('door', [40, 98, 2], [-20, 52, 16]),
];

test('touching boards are joints', () => {
  const joints = findJoints(bookcase);
  assert.ok(joints.some((j) => j.a === 0 && j.b === 1), 'bottom meets the left side');
  assert.ok(!joints.some((j) => j.a === 1 && j.b === 2), 'the two sides do not touch');
});

test('a person builds it base first, back panel after the carcass, the door last', () => {
  const steps = geometricSteps(bookcase);
  const names = steps.map((s) => s.pieces.map((i) => bookcase[i].part)[0]);
  assert.equal(names[0], 'bottom panel');
  assert.ok(names.indexOf('back panel') > names.indexOf('top panel'));
  assert.equal(names[names.length - 1], 'door');
});

test('fittings follow carpentry: shelf pins for a loose shelf, nails for the back, hinges for the door', () => {
  const steps = geometricSteps(bookcase);
  const at = (part) => steps.findIndex((s) => s.pieces.length && bookcase[s.pieces[0]].part === part);
  const typesOf = (part) => steps[at(part)].hardware.map((h) => h.type);
  assert.deepEqual(typesOf('shelf'), ['shelf pin']);
  assert.deepEqual(typesOf('back panel'), ['nail']);
  assert.ok(typesOf('door').includes('hinge'));
  // The top: dowels pushed in first (their own step), then the board, then the cam locks turned.
  assert.equal(steps[at('top panel') - 1].kind, 'dowels');
  assert.equal(steps[at('top panel') + 1].kind, 'lock');
});

test('every fitting has a place in 3D for its callout', () => {
  for (const step of geometricSteps(bookcase).slice(1)) for (const c of step.callouts) assert.equal(c.at.length, 3);
});

test('the physics check passes for a sensible order and catches a floating board', () => {
  const steps = geometricSteps(bookcase);
  assert.deepEqual(validateSteps(bookcase, steps).failed, []);
  const floating = [{ pieces: [0] }, { pieces: [4] }]; // the top before any side: nothing holds it
  assert.deepEqual(validateSteps(bookcase, floating).failed, [1]);
});

test('callouts know the joint line: normal axis, length and the direction to spread fittings along', () => {
  for (const step of geometricSteps(bookcase).slice(1)) for (const c of step.callouts) {
    assert.ok([0, 1, 2].includes(c.axis) && [0, 1, 2].includes(c.span) && c.axis !== c.span, JSON.stringify(c));
    assert.ok(c.length >= 0);
  }
  const bottomToSide = findJoints(bookcase).find((j) => j.a === 0 && j.b === 1);
  assert.equal(bottomToSide.axis, 0); // the bottom meets the side across x
  assert.equal(bottomToSide.span, 2); // the joint runs along the depth (30 cm) rather than the 2 cm thickness
  assert.equal(bottomToSide.length, 30);
});

test('many identical slats on a frame are laid in one step, like real manuals', async () => {
  const { geometricSteps } = await import('../public/assemble/joinery.js');
  const rail = (x) => ({ part: 'side rail', shape: 'box', size: [5, 10, 190], pos: [x, 5, 0] });
  const slats = Array.from({ length: 6 }, (_, k) => ({ part: 'slat', shape: 'box', size: [140, 1.5, 7], pos: [0, 10.75, -60 + k * 24] }));
  const end = (z) => ({ part: 'end board', shape: 'box', size: [145, 30, 5], pos: [0, 15, z] });
  const pieces = [rail(-67.5), rail(67.5), end(-97.5), end(97.5), ...slats];
  const steps = geometricSteps(pieces).filter((s) => s.pieces.length);
  const isSlat = (i) => pieces[i].part === 'slat';
  const slatSteps = steps.filter((s) => s.pieces.some(isSlat));
  assert.equal(slatSteps.length, 1); // all six slats in one step…
  assert.equal(slatSteps[0].pieces.length, 6);
  assert.equal(steps.at(-1), slatSteps[0]); // …laid once the frame stands
  assert.ok(!isSlat(steps[0].pieces[0])); // the build starts from the frame, not a slat
});
