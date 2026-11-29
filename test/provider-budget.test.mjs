import { test } from 'node:test';
import assert from 'node:assert/strict';

test('every provider attempt counts: once the budget is spent, calls fail fast without reaching the provider', async () => {
  process.env.PROVIDER_CALLS = '2';
  const { withinBudget, BudgetSpent } = await import(`../lib/provider-budget.mjs?${Date.now()}`);
  let reached = 0;
  const call = () => withinBudget(async () => { reached++; return 'ok'; });
  assert.equal(await call(), 'ok');
  assert.equal(await call(), 'ok');
  await assert.rejects(call(), BudgetSpent);
  assert.equal(reached, 2);
});
