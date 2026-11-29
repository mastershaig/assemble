import assert from 'node:assert/strict';
import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { storeFile } from '../lib/cache.mjs';

test('cache folders stay within their file and byte budget, oldest first', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'assemble-cache-'));
  const budget = { files: 3, bytes: 25, entry: 10 };
  for (const name of ['a', 'b', 'c', 'd']) await storeFile(dir, name, '12345', budget);
  assert.deepEqual((await readdir(dir)).sort(), ['b', 'c', 'd']);
  await storeFile(dir, 'e', '1234567890', budget);
  await storeFile(dir, 'f', '1234567890', budget);
  assert.deepEqual((await readdir(dir)).sort(), ['d', 'e', 'f']);
  await storeFile(dir, 'g', '1234567890', budget);
  assert.deepEqual((await readdir(dir)).sort(), ['f', 'g']); // 25 bytes at most
  await assert.rejects(storeFile(dir, 'big', 'x'.repeat(11), budget), { status: 413 });
});
