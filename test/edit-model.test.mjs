import { test } from 'node:test';
import assert from 'node:assert/strict';

test("our model's tool calls become the edits the browser applies", async () => {
  process.env.DISTIL_EDIT_MODEL = 'assemble-edits-test';
  process.env.DISTIL_EDIT_KEY = 'test-key';
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: 'Merged them.', tool_calls: [{ function: { name: 'merge_step', arguments: '{"step":2}' } }, { function: { name: 'set_title', arguments: { value: 'Desk' } } }] } }] }),
  });
  try {
    const { editWithOwnModel, isEditModelConfigured } = await import('../lib/edit-model.mjs');
    assert.equal(isEditModelConfigured(), true);
    const answer = await editWithOwnModel({ title: 'X', steps: [] }, 'merge steps 1 and 2 and call it Desk');
    assert.deepEqual(answer.edits, [{ type: 'merge', step: 2 }, { type: 'title', value: 'Desk' }]);
    assert.equal(answer.by, 'distil');
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.DISTIL_EDIT_MODEL;
    delete process.env.DISTIL_EDIT_KEY;
  }
});
