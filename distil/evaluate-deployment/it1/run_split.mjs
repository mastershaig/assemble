// Runs the agreed test split through the deployed student with production settings (temperature 0, thinking off,
// the trained system prompt, the 13 tools), timing each call. Usage: node run_split.mjs <endpoint-name> <key-file>
import { readFile, writeFile } from 'node:fs/promises';
const [endpoint, keyFile] = process.argv.slice(2);
const key = JSON.parse(await readFile(keyFile, 'utf8')).secret;
const job = JSON.parse(await readFile('../../job_description.json', 'utf8'));
const rows = (await readFile('../../ds2/test.jsonl', 'utf8')).trim().split('\n').map(JSON.parse);
const limit = +process.env.LIMIT || rows.length;
const out = [];
async function call(row) {
  const body = { model: endpoint, messages: [{ role: 'system', content: job.task_description }, row.messages[0]], tools: job.tools, tool_choice: 'auto', temperature: 0, max_tokens: 1024, chat_template_kwargs: { enable_thinking: false } };
  for (let attempt = 0; attempt < 3; attempt++) {
    const t0 = Date.now();
    try {
      const res = await fetch('https://inference.distillabs.ai/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
      const data = await res.json();
      if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(data).slice(0, 200)}`);
      return { ms: Date.now() - t0, message: data.choices?.[0]?.message, served_by: res.headers.get('x-served-by') || data.metadata?.source || null, reference: row.messages[1], input: row.messages[0].content };
    } catch (e) { if (attempt === 2) return { error: e.message, reference: row.messages[1], input: row.messages[0].content }; }
  }
}
const queue = rows.slice(0, limit).map((row, i) => ({ row, i }));
await Promise.all([0, 1].map(async () => { while (queue.length) { const { row, i } = queue.shift(); out[i] = await call(row); } }));
await writeFile(`preds-${limit}.jsonl`, out.map((o) => JSON.stringify(o)).join('\n') + '\n');
const ms = out.filter((o) => o.ms).map((o) => o.ms).sort((a, b) => a - b);
console.log('rows', out.length, 'errors', out.filter((o) => o.error).length, 'p50 ms', ms[Math.floor(ms.length / 2)], 'p90 ms', ms[Math.floor(ms.length * 0.9)], 'max', ms.at(-1));
