import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { imageDimensions } from '../public/engine.js';

test('image size is read from the header before decoding', () => {
  const head = (file) => new Uint8Array(readFileSync(new URL(`../public/samples/${file}`, import.meta.url)).subarray(0, 262144));
  assert.deepEqual(imageDimensions(head('bookcase.jpg')), { w: 522, h: 700 });
  assert.deepEqual(imageDimensions(head('side-table.png')), { w: 960, h: 540 });
  const gif = new Uint8Array([71, 73, 70, 56, 57, 97, 0x10, 0x27, 0x10, 0x27]);
  assert.deepEqual(imageDimensions(gif), { w: 10000, h: 10000 });
  assert.equal(imageDimensions(new Uint8Array([1, 2, 3])), null);
});
