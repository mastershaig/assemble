// F13 Espresso: words, or a reference photo, → SVG drawing with a name on every part. Every drawing is kept on disk, so a live demo never
// waits twice, and identical requests in flight share one call.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CACHE_ROOT, storeFile, touch } from './cache.mjs';
import { withinBudget } from './provider-budget.mjs';

const MAX_RETRIES = 3;
const RETRY_WAIT_MS = 3000; // F13 fails at random (502 generation_failed): waits of 3, 6 and 9 s ride out most of them
const inflight = new Map();
const MAX_INFLIGHT = 24; // distinct drawings being made at once

export const isF13Configured = () => Boolean(process.env.F13_API_KEY);

// image: a data URL; F13 then draws that picture (the words only tell it what the picture shows).
// reuse: a drawing whose exact inputs were drawn before (an icon, the build drawing of the same model) comes from disk
// even with NO_CACHE; only new manuals are drawn fresh.
export async function drawWithF13(prompt, { image = null, photo = false, reuse = false } = {}) {
  const body = { model: process.env.F13_MODEL || 'espresso', messages: [{ role: 'user', content: image ? withReferenceImage(prompt, image) : prompt }], ...(image && { labels: false }), ...(photo && { photo: true }) };
  const id = createHash('sha1').update(JSON.stringify(body)).digest('hex').slice(0, 16);
  const name = id + '.json';
  if (reuse || !process.env.NO_CACHE) {
    try {
      const drawing = { ...JSON.parse(await readFile(join(CACHE_ROOT, name), 'utf8')), cached: true };
      touch(CACHE_ROOT, name);
      return drawing;
    } catch {}
  }
  if (!inflight.has(id) && inflight.size >= MAX_INFLIGHT) throw Object.assign(new Error('F13 is busy, try again in a moment'), { status: 429 });
  if (!inflight.has(id)) inflight.set(id, requestAndStore(body, prompt, name).finally(() => inflight.delete(id)));
  return inflight.get(id);
}

const withReferenceImage = (prompt, image) => [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: image } }];

async function requestAndStore(body, prompt, name) {
  const drawing = await requestWithRetries(body);
  await storeFile(CACHE_ROOT, name, JSON.stringify({ prompt, ...drawing })).catch(() => {});
  return drawing;
}

async function requestWithRetries(body) {
  for (let attempt = 0; ; attempt++) {
    await takeSlot();
    const started = Date.now();
    let res;
    try {
      res = await withinBudget(() => postToF13(body)); // every attempt counts in the shared provider budget
    } catch (e) {
      if (!e.noRetry && attempt < MAX_RETRIES) { await sleep(800 * (attempt + 1)); continue; }
      throw e;
    }
    const data = await res.json().catch(() => ({}));
    if (isRetryable(res.status) && attempt < MAX_RETRIES) { await sleep((+res.headers.get('retry-after') || 0) * 1000 + RETRY_WAIT_MS * (attempt + 1)); continue; }
    if (!res.ok) throw f13Error(res.status, data);
    return {
      svg: data.choices?.[0]?.message?.content,
      photo: data.generated_image?.image?.b64_json ? `data:image/png;base64,${data.generated_image.image.b64_json}` : null,
      ms: Date.now() - started,
    };
  }
}

const postToF13 = (body) => fetch(process.env.F13_API_URL, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.F13_API_KEY}` },
  body: JSON.stringify(body),
  signal: AbortSignal.timeout(300_000),
});
const isRetryable = (status) => status === 429 || status === 502 || status === 504;
const f13Error = (status, data) => Object.assign(new Error(data.error?.message || `F13 ${status}`), { status, code: data.error?.code });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Espresso allows 2 requests/second per account: space out request starts.
let recentStarts = [];
async function takeSlot() {
  for (;;) {
    const now = Date.now();
    recentStarts = recentStarts.filter((t) => now - t < 1100);
    if (recentStarts.length < 2) return recentStarts.push(now);
    await sleep(1100 - (now - recentStarts[0]));
  }
}
