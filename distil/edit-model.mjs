// SKETCH (not wired into the app yet): how lib/manual.mjs editManual would call the distil labs student first and fall
// back to Gemini. The student is served by a distil labs inference endpoint (OpenAI-compatible chat completions),
// trained with the task description in distil/job_description.json as its system prompt and its 13 tools.
//
// Env: DISTIL_EDIT_KEY (the endpoint's API key), DISTIL_EDIT_MODEL (the unique endpoint name, e.g. assemble-edits-mTLHhj).
// Settings follow the model's model_client.py: thinking off, the 13 tools, tool_choice auto; temperature 0 for repeatable edits.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const JOB = JSON.parse(await readFile(join(import.meta.dirname, 'job_description.json'), 'utf8'));
const ENDPOINT = 'https://inference.distillabs.ai/v1/chat/completions';
const TIMEOUT_MS = 8000; // measured p50 ≈ 5 s on the evaluation deployment; Gemini is the fallback after that

// Tool name → the edit type the browser already applies (public/assemble/manual-edits.js).
const EDIT_TYPE = {
  set_title: 'title', set_caption: 'say', move_part: 'move', merge_step: 'merge', split_step: 'split', swap_steps: 'swap',
  set_part_count: 'count', set_hardware: 'hardware', set_step_hardware: 'step_hardware', set_tools: 'tools',
  set_notes: 'notes', set_people: 'people', redraw: 'redraw',
};

export const isEditModelConfigured = () => Boolean(process.env.DISTIL_EDIT_MODEL && process.env.DISTIL_EDIT_KEY);

// Same input as the Gemini call: the manual summary and the request. Returns { reply, edits, by: 'distil' }.
export async function editWithStudent(manual, request) {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.DISTIL_EDIT_KEY}` },
    body: JSON.stringify({
      model: process.env.DISTIL_EDIT_MODEL,
      messages: [{ role: 'system', content: JOB.task_description }, { role: 'user', content: `Manual: ${JSON.stringify(manual)}\nRequest: ${request}` }],
      tools: JOB.tools,
      tool_choice: 'auto',
      temperature: 0,
      chat_template_kwargs: { enable_thinking: false },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`edit model ${res.status}`);
  const message = (await res.json()).choices?.[0]?.message || {};
  return { reply: message.content || 'Done.', edits: (message.tool_calls || []).map(toEdit), by: 'distil' };
}

function toEdit({ function: call }) {
  const type = EDIT_TYPE[call.name];
  if (!type) throw new Error(`unknown tool ${call.name}`);
  const args = typeof call.arguments === 'string' ? JSON.parse(call.arguments) : call.arguments;
  return { type, ...args };
}

// In lib/manual.mjs:
//   export async function editManual(manual, request) {
//     if (isEditModelConfigured()) {
//       try { return await editWithStudent(manual, request); } catch (e) { console.log('edit model fallback:', e.message); }
//     }
//     return askGemini(EDIT_MANUAL, [{ text: `Manual: ${JSON.stringify(manual)}\nRequest: ${request}` }], { temperature: 0.2 });
//   }
