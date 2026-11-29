// One budget for every call the deployment makes to a paid provider (Gemini, F13): each attempt counts, retries and
// fan-out included (a 360° model asks Gemini three times). The hourly count is shared by every server process and
// container of the deployment: each attempt appends one byte to this hour's counter file in the cache folder, which all
// instances mount (deploy/docker-compose.yml), and no attempt starts once the file has reached the budget. How many
// calls run at once is also capped per process. The per-visitor quotas in server.mjs come on top.
// Env: PROVIDER_CALLS (attempts per hour across the deployment, default 6000), PROVIDER_CALLS_PARALLEL (per process,
// default 32).
import { appendFile, mkdir, readdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { CACHE_ROOT } from './cache.mjs';
import { createBudget } from './http.mjs';

const HOUR = 60 * 60 * 1000;
const PER_HOUR = +process.env.PROVIDER_CALLS || 6000;
const SHARED = join(CACHE_ROOT, '.provider-budget');
const running = createBudget({ max: Number.MAX_SAFE_INTEGER, windowMs: HOUR, parallel: +process.env.PROVIDER_CALLS_PARALLEL || 32 });

export class BudgetSpent extends Error {
  constructor() {
    super('The AI providers are busy right now. Please try again in a moment.');
    this.status = 503;
    this.noRetry = true;
  }
}

const hourFile = (now = Date.now()) => join(SHARED, `${Math.floor(now / HOUR)}.count`);

// Counts one attempt in this hour's shared counter, or throws BudgetSpent when the deployment has used the hour's budget.
async function countShared() {
  const file = hourFile();
  const before = (await stat(file).catch(() => ({ size: 0 }))).size;
  if (before >= PER_HOUR) throw new BudgetSpent(); // already spent: the counter stops growing
  await mkdir(SHARED, { recursive: true });
  await appendFile(file, '.'); // O_APPEND: concurrent writers from several processes never lose a count
  if (before === 0) dropOldHours(); // a new hour started: forget the hours before the last one
  // Checked again after taking the slot, so callers that passed the first check together cannot overshoot the cap.
  const used = (await stat(file).catch(() => ({ size: PER_HOUR + 1 }))).size;
  if (used > PER_HOUR) throw new BudgetSpent();
}

async function dropOldHours() {
  const keep = new Set([hourFile(), hourFile(Date.now() - HOUR)].map((f) => f.split('/').pop()));
  for (const name of await readdir(SHARED).catch(() => [])) if (!keep.has(name)) unlink(join(SHARED, name)).catch(() => {});
}

// Runs one provider call inside the budget, or throws BudgetSpent without calling.
export async function withinBudget(call) {
  const release = running.take();
  if (!release) throw new BudgetSpent();
  try {
    await countShared();
    return await call();
  } finally {
    release();
  }
}
