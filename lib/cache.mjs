// Disk cache for model answers: a demo that ran once replays instantly and shows the same result every time.
// Every write under cache/ goes through storeFile, which keeps each folder within a file-count and byte budget
// (least recently used files go first), so request-derived cache keys cannot fill the disk.
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const CACHE_ROOT = join(import.meta.dirname, '..', 'cache');
const ANSWERS = join(CACHE_ROOT, 'answers');
export const MANUALS = join(CACHE_ROOT, 'manuals');

const MB = 1024 * 1024;
// files: most files kept; bytes: most bytes kept; entry: largest single file.
const BUDGETS = new Map([
  [CACHE_ROOT, { files: 5000, bytes: 2048 * MB, entry: 16 * MB }], // F13 drawings and narration audio
  [ANSWERS, { files: 20_000, bytes: 512 * MB, entry: 4 * MB }],
  [MANUALS, { files: 5000, bytes: 1024 * MB, entry: 4 * MB }],
]);

export const hashOf = (text) => createHash('sha1').update(text).digest('hex').slice(0, 20);

// NO_CACHE=1 always asks the models again (fresh answers still overwrite the stored ones).
export async function cached(kind, key, compute) {
  const name = `${kind}-${hashOf(JSON.stringify(key))}.json`;
  if (!process.env.NO_CACHE) {
    try {
      const answer = JSON.parse(await readFile(join(ANSWERS, name), 'utf8'));
      touch(ANSWERS, name);
      return answer;
    } catch {}
  }
  const answer = await compute();
  await storeFile(ANSWERS, name, JSON.stringify(answer)).catch(() => {});
  return answer;
}

// Per folder: the files in it (name → size and last use) and their total size, read from disk once.
const folders = new Map();
const queues = new Map();

async function folderOf(dir) {
  if (!folders.has(dir)) folders.set(dir, scan(dir));
  return folders.get(dir);
}

async function scan(dir) {
  await mkdir(dir, { recursive: true });
  const files = new Map();
  let bytes = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isFile() || entry.name.startsWith('.')) continue;
    const info = await stat(join(dir, entry.name)).catch(() => null);
    if (info) { files.set(entry.name, { size: info.size, used: info.mtimeMs }); bytes += info.size; }
  }
  return { files, bytes };
}

// A cache hit counts as a use, so files that demos replay stay while one-off answers are dropped first.
export function touch(dir, name) {
  folders.get(dir)?.then((folder) => { const file = folder.files.get(name); if (file) file.used = Date.now(); }, () => {});
}

// Writes dir/name, first removing the least recently used files until the new one fits the folder's budget.
// Writes to one folder run one after another, so the accounting stays exact.
export function storeFile(dir, name, data, budget = BUDGETS.get(dir)) {
  const run = (queues.get(dir) || Promise.resolve()).then(() => store(dir, name, data, budget));
  queues.set(dir, run.catch(() => {}));
  return run;
}

async function store(dir, name, data, budget) {
  if (!budget) throw new Error(`no cache budget for ${dir}`);
  const size = Buffer.byteLength(data);
  if (size > budget.entry) throw Object.assign(new Error('Too large to keep'), { status: 413 });
  const folder = await folderOf(dir);
  const old = folder.files.get(name);
  if (old) { folder.bytes -= old.size; folder.files.delete(name); }
  while (folder.files.size && (folder.files.size + 1 > budget.files || folder.bytes + size > budget.bytes)) {
    let oldest = null;
    for (const [file, info] of folder.files) if (!oldest || info.used < oldest[1].used) oldest = [file, info];
    folder.files.delete(oldest[0]);
    folder.bytes -= oldest[1].size;
    await unlink(join(dir, oldest[0])).catch(() => {});
  }
  await writeFile(join(dir, name), data);
  folder.files.set(name, { size, used: Date.now() });
  folder.bytes += size;
}
