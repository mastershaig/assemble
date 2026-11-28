// Disk cache for model answers: a demo that ran once replays instantly and shows the same result every time.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const CACHE_ROOT = join(import.meta.dirname, '..', 'cache');
const ANSWERS = join(CACHE_ROOT, 'answers');

export const hashOf = (text) => createHash('sha1').update(text).digest('hex').slice(0, 20);

export async function cached(kind, key, compute) {
  const file = join(ANSWERS, `${kind}-${hashOf(JSON.stringify(key))}.json`);
  try { return JSON.parse(await readFile(file, 'utf8')); } catch {}
  const answer = await compute();
  await mkdir(ANSWERS, { recursive: true }).catch(() => {});
  await writeFile(file, JSON.stringify(answer)).catch(() => {});
  return answer;
}
