import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';

test('every provider attempt counts in the shared hourly budget: once spent, calls fail fast without reaching the provider', async () => {
  process.env.PROVIDER_CALLS = '2';
  await rm(join(import.meta.dirname, '..', 'cache', '.provider-budget'), { recursive: true, force: true });
  const { withinBudget, BudgetSpent } = await import(`../lib/provider-budget.mjs?${Date.now()}`);
  let reached = 0;
  const call = () => withinBudget(async () => { reached++; return 'ok'; });
  assert.equal(await call(), 'ok');
  assert.equal(await call(), 'ok');
  await assert.rejects(call(), BudgetSpent);
  assert.equal(reached, 2);
  // A second process (a fresh module instance) shares the same counter.
  const other = await import(`../lib/provider-budget.mjs?other-${Date.now()}`);
  await assert.rejects(other.withinBudget(async () => 'ok'), other.BudgetSpent);
  await rm(join(import.meta.dirname, '..', 'cache', '.provider-budget'), { recursive: true, force: true });
});
