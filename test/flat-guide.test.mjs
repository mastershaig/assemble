import { test } from 'node:test';
import assert from 'node:assert/strict';
import { showsOtherParts } from '../public/assemble/flat-guide.js';

const drawing = (...pieces) => `<svg viewBox="0 0 10 10">${pieces.map((p) => `<!--${p}--><path d="M0 0L1 1Z"/>`).join('')}</svg>`;
const parts = ['Foreleg', 'Hind leg', 'Ear', 'Eye', 'Paw', 'Chest fur'];

test('a part drawing that shows other parts of the object (the whole puppy) is recognised', () => {
  assert.equal(showsOtherParts(drawing('torso', 'foreleg', 'hind leg', 'ear', 'chest'), 'Foreleg', parts), true);
});

test('a drawing of just the part, with its own pieces, is kept', () => {
  assert.equal(showsOtherParts(drawing('central paw pad', 'toe pad'), 'Paw', parts), false);
  assert.equal(showsOtherParts(drawing('iris', 'pupil', 'inner eyelid'), 'Eye', parts), false);
});
