// Our own chat-edit model: a Qwen3.5-2B trained with distil labs (distil/) to turn a chat or voice request into typed
// manual edits, served by a distil labs inference endpoint (OpenAI-compatible chat completions). The system prompt and
// the 13 tools are exactly what it was trained with (lib/edit-model.json, from distil/job_description.json). Settings
// follow its model client: thinking off, tool_choice auto, temperature 0 for repeatable edits.
// Env: DISTIL_EDIT_MODEL (the endpoint's unique model name), DISTIL_EDIT_KEY (its API key). Unset: Gemini only.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { withinBudget } from './provider-budget.mjs';

const TRAINED = JSON.parse(await readFile(join(import.meta.dirname, 'edit-model.json'), 'utf8'));
const ENDPOINT = 'https://inference.distillabs.ai/v1/chat/completions';
const TIMEOUT_MS = 8000; // p50 ≈ 1 s once warm; after this Gemini answers instead

// Tool name → the edit type the browser applies (public/assemble/manual-edits.js); the arguments match one to one.
const EDIT_TYPE = {
  set_title: 'title', set_caption: 'say', move_part: 'move', merge_step: 'merge', split_step: 'split', swap_steps: 'swap',
  set_part_count: 'count', set_hardware: 'hardware', set_step_hardware: 'step_hardware', set_tools: 'tools',
  set_notes: 'notes', set_people: 'people', redraw: 'redraw',
};

export const isEditModelConfigured = () => Boolean(process.env.DISTIL_EDIT_MODEL && process.env.DISTIL_EDIT_KEY);

// Same input as the Gemini prompt: the manual summary and the request. Returns { reply, edits, by: 'distil' }, or throws.
export function editWithOwnModel(manual, request) {
  return withinBudget(async () => {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.DISTIL_EDIT_KEY}` },
      body: JSON.stringify({
        model: process.env.DISTIL_EDIT_MODEL,
        messages: [{ role: 'system', content: TRAINED.task_description }, { role: 'user', content: `Manual: ${JSON.stringify(manual)}\nRequest: ${request}` }],
        tools: TRAINED.tools,
        tool_choice: 'auto',
        temperature: 0,
        chat_template_kwargs: { enable_thinking: false },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`edit model ${res.status}`);
    const message = (await res.json()).choices?.[0]?.message || {};
    const edits = (message.tool_calls || []).map(toEdit);
    return { reply: message.content || (edits.length ? 'Done: the manual is updated.' : 'Nothing to change for that.'), edits, by: 'distil' };
  });
}

function toEdit({ function: call }) {
  const type = EDIT_TYPE[call?.name];
  if (!type) throw new Error(`unknown tool ${call?.name}`);
  const args = typeof call.arguments === 'string' ? JSON.parse(call.arguments) : call.arguments;
  return { type, ...(args && typeof args === 'object' ? args : {}) };
}
