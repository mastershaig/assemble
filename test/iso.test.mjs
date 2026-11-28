import { test } from 'node:test';
import assert from 'node:assert/strict';
import { project, visibleFaces, piecesToGroups } from '../public/assemble/iso.js';

const board = (part, size, pos) => ({ part, shape: 'box', size, pos, rot: [0, 0, 0] });

test('up on screen is up in the world', () => {
  assert.ok(project([0, 10, 0])[1] < project([0, 0, 0])[1]);
});

test('a box shows exactly three faces: front, right and top', () => {
  const faces = visibleFaces(board('cube', [10, 10, 10], [0, 0, 0]));
  assert.equal(faces.length, 3);
  for (const face of faces) assert.equal(face.length, 4);
});

test('pieces are drawn farthest first, so the front board covers the back panel', () => {
  const groups = piecesToGroups([board('front', [10, 10, 1], [0, 5, 5]), board('back', [10, 10, 1], [0, 5, -5]), board('middle', [10, 10, 1], [0, 5, 0])]);
  assert.deepEqual(groups.map((g) => g.name), ['back', 'middle', 'front']);
  assert.ok(groups.every((g) => g.kind === 'f13' && g.area > 0));
});

test('fewer than three pieces is not a manual', () => {
  assert.equal(piecesToGroups([board('a', [1, 1, 1], [0, 0, 0])]), null);
});

test('a small divider beside a long shelf is ordered by geometry, not by centre point', () => {
  const shelf = board('shelf', [140, 1.5, 39], [0, 38, 0]);
  const divider = board('divider', [1.5, 33, 39], [35, 20, 0]); // below the shelf, centre nearer to the viewer
  const side = board('side', [3.8, 140, 39], [72, 70, 0]);
  const order = piecesToGroups([side, shelf, divider]).map((g) => g.name);
  assert.ok(order.indexOf('divider') < order.indexOf('shelf'), order.join());
  assert.ok(order.indexOf('divider') < order.indexOf('side'), order.join());
});
