// One budget for every call this process makes to a paid provider (Gemini, F13): each attempt counts, retries and
// fan-out included (a 360° model asks Gemini three times), and only so many may run at once. The per-request budget in
// server.mjs bounds visitors; this one bounds what the server itself spends whatever the route does.
// Env: PROVIDER_CALLS (attempts per hour, default 6000), PROVIDER_CALLS_PARALLEL (default 32).
import { createBudget } from './http.mjs';

const HOUR = 60 * 60 * 1000;
const calls = createBudget({ max: +process.env.PROVIDER_CALLS || 6000, windowMs: HOUR, parallel: +process.env.PROVIDER_CALLS_PARALLEL || 32 });

export class BudgetSpent extends Error {
  constructor() {
    super('The AI providers are busy right now. Please try again in a moment.');
    this.status = 503;
    this.noRetry = true;
  }
}

// Runs one provider call inside the budget, or throws BudgetSpent without calling.
export async function withinBudget(call) {
  const release = calls.take();
  if (!release) throw new BudgetSpent();
  try {
    return await call();
  } finally {
    release();
  }
}
