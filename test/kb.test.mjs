import assert from 'node:assert/strict';
import { test } from 'node:test';
import { kbBrief, kbEntry, KB_VERSION } from '../lib/kb.mjs';

const TYPES = [{ type: 'bookcase' }, { type: 'chest of drawers' }, { type: 'shelf' }];

test('kbEntry matches exact names, ignoring case and "(like …)" suffixes', () => {
  assert.equal(kbEntry('Bookcase', TYPES).type, 'bookcase');
  assert.equal(kbEntry('bookcase (like IKEA BILLY)', TYPES).type, 'bookcase');
});

test('kbEntry falls back to prefix matches in either direction', () => {
  assert.equal(kbEntry('bookcase with doors', TYPES).type, 'bookcase');
  assert.equal(kbEntry('chest', TYPES).type, 'chest of drawers');
});

test('kbEntry returns undefined for empty or unknown categories', () => {
  assert.equal(kbEntry('', TYPES), undefined);
  assert.equal(kbEntry(null, TYPES), undefined);
  assert.equal(kbEntry('spaceship', TYPES), undefined);
});

test('the real knowledge base loads, has a version hash and a brief line per type', () => {
  assert.match(KB_VERSION, /^[0-9a-f]{8}$/);
  assert.ok(kbBrief.split('\n').length >= 14);
  assert.ok(kbEntry('bookcase'));
});
