// Dive/Shatter server: static files + /api/generate proxy to F13 Espresso.
// Env (.env): F13_API_KEY, F13_API_URL (chat/completions endpoint), F13_MODEL, PORT, NO_CACHE
import http from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { access, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { MOCKS, MOCK_CHAIN } from './mocks.mjs';
import * as gradium from './lib/gradium.mjs';
import * as tavily from './lib/tavily.mjs';
import * as clickhouse from './lib/clickhouse.mjs';
import * as designer from './lib/designer.mjs';
import * as gmedia from './lib/gemini-media.mjs';
import * as coder from './lib/coder.mjs';
import * as learn from './lib/lesson.mjs';
import * as touch from './lib/describe.mjs';
import * as patent from './lib/patent.mjs';

const PORT = process.env.PORT || 5173;
const ROOT = join(import.meta.dirname, 'public');
const CACHE = join(import.meta.dirname, 'cache'); // every drawing is kept, so a live demo never waits twice
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.md': 'text/markdown; charset=utf-8', '.json': 'application/json' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Security headers (Aikido findings): CSP with hashes of each page's inline scripts, HSTS, no framing, no sniffing.
function securityHeaders(html) {
  const hashes = [...(html || '').matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
  return {
    'Content-Security-Policy': [
      "default-src 'self'",
      `script-src 'self' ${CDN_SCRIPTS.join(' ')} ${hashes.join(' ')}`,
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src https://fonts.gstatic.com",
      "img-src 'self' data: blob:",
      "media-src 'self' blob:",
      "connect-src 'self' https://cdn.jsdelivr.net",
      "object-src 'none'", "base-uri 'self'", "frame-ancestors 'none'", "form-action 'self'",
    ].join('; '),
    'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
    'X-Frame-Options': 'DENY',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
  };
}
// Only the exact CDN packages the pages load (not all of jsDelivr), so the CSP cannot be bypassed via other packages.
const CDN_SCRIPTS = [
  'https://cdn.jsdelivr.net/npm/three@0.160.0/', 'https://cdn.jsdelivr.net/npm/imagetracerjs@1.2.6/',
  'https://cdn.jsdelivr.net/npm/matter-js@0.19.0/', 'https://cdn.jsdelivr.net/npm/poly-decomp@0.3.0/',
  'https://cdn.jsdelivr.net/npm/d3-delaunay@6.0.4/', 'https://cdn.jsdelivr.net/npm/delaunator@5.0.0/', 'https://cdn.jsdelivr.net/npm/robust-predicates@3.0.0/',
  'https://cdnjs.cloudflare.com/ajax/libs/matter-js/0.19.0/',
];
// Non-HTML responses (JSON, images, audio, generated modules) get a CSP that allows nothing.
const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

// Request body caps: small JSON by default, larger only where images or audio are uploaded.
const MAX_BODY = 6 * 1024 * 1024; // ~80 s of 24 kHz speech
const KB = 1024;
function bodyLimit(url) {
  if (url === '/api/listen') return MAX_BODY;
  if (url.startsWith('/api/patent/')) return 4 * KB * KB;
  if (url === '/api/examples/save') return 12 * KB * KB;
  if (url === '/api/playtest') return 2.5 * KB * KB;
  if (url === '/api/thumb') return 700 * KB;
  return 256 * KB;
}
const httpError = (code, message) => Object.assign(new Error(message), { status: code });

// Simple in-memory per-IP rate limit for the routes that call paid AI APIs.
const RATE_MAX = +process.env.RATE_LIMIT || 120; // requests per minute per IP
const RATE_WINDOW = 60_000;
const hits = new Map();
function rateLimited(req) {
  const ip = (process.env.TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now - h.start > RATE_WINDOW) { hits.set(ip, { start: now, n: 1 }); return false; }
  return ++h.n > RATE_MAX;
}
setInterval(() => { const now = Date.now(); for (const [ip, h] of hits) if (now - h.start > RATE_WINDOW) hits.delete(ip); }, RATE_WINDOW).unref();
const newId = () => randomBytes(8).toString('base64url').slice(0, 10);
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

// Espresso allows 2 requests/second per email: space out request starts.
let starts = [];
async function slot() {
  for (;;) {
    const now = Date.now();
    starts = starts.filter((t) => now - t < 1100);
    if (starts.length < 2) return starts.push(now);
    await sleep(1100 - (now - starts[0]));
  }
}

const inflight = new Map();

async function callF13(prompt, photo) {
  const key = process.env.F13_API_KEY;
  if (!key) return null;
  const body = { model: process.env.F13_MODEL || 'espresso', messages: [{ role: 'user', content: prompt }], ...(photo && { photo: true }) };
  const id = createHash('sha1').update(JSON.stringify(body)).digest('hex').slice(0, 16);
  const file = join(CACHE, id + '.json');
  if (!process.env.NO_CACHE) {
    try { return { ...JSON.parse(await readFile(file, 'utf8')), cached: true }; } catch {}
  }
  if (inflight.has(id)) return inflight.get(id);
  const job = (async () => {
    for (let attempt = 0; ; attempt++) {
      await slot();
      const t0 = Date.now();
      let res;
      try {
        res = await fetch(process.env.F13_API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(300_000),
        });
      } catch (e) { // network blip: try again
        if (attempt < 3) { await sleep(800 * (attempt + 1)); continue; }
        throw e;
      }
      const data = await res.json().catch(() => ({}));
      const retry = res.status === 429 || res.status === 502 || res.status === 504;
      if (retry && attempt < 3) { await sleep((+res.headers.get('retry-after') || 1) * 1000 + attempt * 500); continue; }
      if (!res.ok) {
        const err = new Error(data.error?.message || `F13 ${res.status}`);
        err.status = res.status; err.code = data.error?.code;
        throw err;
      }
      const out = {
        svg: data.choices?.[0]?.message?.content,
        photo: data.generated_image?.image?.b64_json ? `data:image/png;base64,${data.generated_image.image.b64_json}` : null,
        ms: Date.now() - t0,
      };
      await mkdir(CACHE, { recursive: true });
      await writeFile(file, JSON.stringify({ prompt, ...out }));
      return out;
    }
  })();
  inflight.set(id, job);
  try { return await job; } finally { inflight.delete(id); }
}

// ---------- Zoom director: pick the next-smaller subject for a clicked part ----------
const titleOf = (svg) => (svg?.match(/<title[^>]*>([^<]*)<\/title>/) || [])[1]?.trim().toLowerCase() || '';
const partsOf = (svg) => new Set([...(svg || '').matchAll(/data-part="([^"]+)"/g)].map((m) => m[1].toLowerCase().replace(/-/g, ' ')));

// Espresso redraws the parent when a part is only a region of it (a ventricle of a heart).
function redrewParent(svg, parent) {
  if (parent.title && titleOf(svg) === parent.title) return true;
  const mine = partsOf(svg), theirs = new Set(parent.parts || []);
  if (mine.size < 3 || !theirs.size) return false;
  return [...mine].filter((p) => theirs.has(p)).length / mine.size > 0.5;
}

// Gemini plans the next zoom step: the one subject one scale smaller, phrased the way Espresso draws best.
const DIRECTOR = `You direct an infinite-zoom "Powers of Ten" journey. The viewer is looking at a picture and clicked one part of it.
Pick what they should see next: the clicked part's own inside or material, ONE clear step smaller in physical scale.
Write "request" for a picture model that draws real things, textbook diagrams and maps. Rules for request:
- Name the next subject the way a school textbook does and end with ", labelled". Short: 3–10 words.
- It must NOT be the whole picture again. If the part is only a region of the bigger thing (a heart ventricle, a car door panel), go to what that region is made of (e.g. "cardiac muscle tissue under a microscope, labelled").
- Good shapes: "cross-section of a lithium-ion battery cell, labelled", "a muscle cell, labelled", "the structure of a DNA molecule, labelled", "a carbon atom, labelled", "cross-section of a tree trunk, labelled".
- Keep going smaller each step: object → component → material → cells or crystals → molecules → atoms → particles.
Write "line": the clicked part speaking in first person to the viewer, max 26 words, warm and a little funny, saying what it does and teasing what is inside it. If a verified fact is given, work its key detail into the line accurately; never invent numbers.
Reply with JSON only: {"request": "...", "line": "..."}.`;

const directorCache = new Map();
async function direct(part, parent, fact) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const ask = `Journey so far: ${(parent.chain || []).join(' → ') || parent.title}. Current picture: ${parent.title}. Its parts: ${(parent.parts || []).slice(0, 30).join(', ')}.\nClicked part: ${part}.${fact ? `\nVerified fact from the web: ${fact.text}` : ''}`;
  if (directorCache.has(ask)) return directorCache.get(ask);
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: DIRECTOR }] },
      contents: [{ role: 'user', parts: [{ text: ask }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.7 },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
  try {
    const out = JSON.parse(text);
    if (!out.request) return null;
    directorCache.set(ask, out);
    return out;
  } catch { return null; }
}

async function diveInto(part, parent, photo) {
  const p = part.toLowerCase();
  const fact = await tavily.fact(`the ${p} (${parent.title})`).catch(() => null);
  const plan = await direct(part, parent, fact).catch(() => null);
  const tries = [plan?.request, `what a ${p} is made of, labelled diagram`, `the ${p} under a microscope, labelled`].filter(Boolean);
  let last;
  for (const request of tries) {
    last = { request, line: plan?.line, fact, ...(await callF13(request, photo)) };
    if (!redrewParent(last.svg, parent)) return last;
  }
  return last;
}

// ---------- Voice: Gradium TTS (Gemini TTS as fallback), cached on disk ----------
async function voice(text) {
  if (!text) return null;
  const file = join(CACHE, 'v-' + createHash('sha1').update(text).digest('hex').slice(0, 16) + '.wav');
  try { return await readFile(file); } catch {}
  const g = await gradium.speak(text).catch(() => null);
  if (g) { await mkdir(CACHE, { recursive: true }); await writeFile(file, g); return g; }
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const model = process.env.GEMINI_TTS_MODEL || 'gemini-2.5-flash-preview-tts';
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ parts: [{ text: `Say this warmly, with playful wonder, like a nature documentary narrator who is having fun: ${text}` }] }],
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: process.env.GEMINI_VOICE || 'Puck' } } } },
    }),
    signal: AbortSignal.timeout(30_000),
  });
  const data = await res.json();
  const part = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
  if (!part) return null;
  const pcm = Buffer.from(part.inlineData.data, 'base64');
  const rate = +(part.inlineData.mimeType.match(/rate=(\d+)/) || [])[1] || 24000;
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVE', 8);
  head.write('fmt ', 12); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36); head.writeUInt32LE(pcm.length, 40);
  const wav = Buffer.concat([head, pcm]);
  await mkdir(CACHE, { recursive: true });
  await writeFile(file, wav);
  return wav;
}

function mockFor(text, depth) {
  const t = text.toLowerCase().replace(/mitochondri\w*/g, 'mitochondri').replace(/.*\b(muscle|tissue|cell)\b.*/, (m) => (m.includes('mitochondri') ? m : 'cell'));
  const hit = Object.keys(MOCKS).filter((k) => t.includes(k)).sort((a, b) => b.length - a.length)[0];
  return MOCKS[hit || MOCK_CHAIN[(depth || 0) % MOCK_CHAIN.length]];
}

http.createServer(async (req, res) => {
  if (process.env.LOG_REQ && req.url.startsWith('/api')) console.log(new Date().toISOString().slice(11, 23), req.method, req.url);
  try {
    const json = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    for (const [k, v] of Object.entries(securityHeaders())) res.setHeader(k, k === 'Content-Security-Policy' ? API_CSP : v);
    const limit = bodyLimit(req.url);
    const readBody = async () => {
      if (+req.headers['content-length'] > limit) throw httpError(413, 'Body too large');
      const parts = []; let n = 0;
      for await (const c of req) { n += c.length; if (n > limit) throw httpError(413, 'Body too large'); parts.push(c); }
      return Buffer.concat(parts);
    };
    // Bodies are untrusted: invalid JSON is a 400, and only a plain JSON object is accepted.
    const readJson = async () => {
      let v;
      try { v = JSON.parse((await readBody()).toString('utf8') || '{}'); } catch (e) { if (e.status) throw e; throw httpError(400, 'Invalid JSON'); }
      if (!isObj(v)) throw httpError(400, 'Expected a JSON object');
      return v;
    };
    const expensive = (req.method === 'POST' && req.url.startsWith('/api/')) || req.url.startsWith('/api/patimg?');
    if (expensive && rateLimited(req)) { res.setHeader('Retry-After', '60'); return json(429, { error: 'Too many requests, please wait a minute' }); }
    // ---------- Spawn ----------
    if (req.method === 'POST' && req.url === '/api/design') {
      const { idea } = await readJson();
      if (typeof idea !== 'string' || !idea.trim() || idea.length > 300) return json(400, { error: 'Describe a game in a sentence' });
      const spec = await designer.design(idea.trim()).catch((e) => ({ error: e.message }));
      if (spec.error) return json(502, spec);
      spec.id = newId();
      await mkdir(join(CACHE, 'games'), { recursive: true });
      await writeFile(join(CACHE, 'games', spec.id + '.json'), JSON.stringify(spec));
      return json(200, spec);
    }
    if (req.method === 'GET' && req.url.startsWith('/api/game?')) {
      const id = new URL(req.url, 'http://x').searchParams.get('id') || '';
      if (!/^[\w-]{6,20}$/.test(id)) return json(400, { error: 'bad id' });
      try { return json(200, JSON.parse(await readFile(join(CACHE, 'games', id + '.json'), 'utf8'))); } catch { return json(404, { error: 'No such game' }); }
    }
    // ---------- FIG.1 (patent figures + prior art) ----------
    // Dev only (ALLOW_EXAMPLE_SAVE=1): save a finished manual as an instant example in public/examples/.
    if (req.method === 'POST' && req.url === '/api/examples/save') {
      if (process.env.ALLOW_EXAMPLE_SAVE !== '1') return json(404, { error: 'not found' });
      const j = JSON.parse(await readBody());
      if (!/^[a-z0-9-]{2,40}$/.test(j.slug || '') || !j.manual || typeof j.thumb !== 'string' || !j.thumb.startsWith('data:image/jpeg;base64,')) return json(400, { error: 'bad example' });
      const dir = join(ROOT, 'examples');
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, `${j.slug}.json`), JSON.stringify(j.manual));
      let index = [];
      try { index = JSON.parse(await readFile(join(dir, 'index.json'), 'utf8')); } catch {}
      index = index.filter((x) => x.slug !== j.slug);
      index.push({ slug: j.slug, title: String(j.manual.title || '').slice(0, 40), label: String(j.label || '').slice(0, 80), kind: String(j.kind || '').slice(0, 20), thumb: j.thumb });
      await writeFile(join(dir, 'index.json'), JSON.stringify(index));
      return json(200, { ok: true, n: index.length });
    }
    if (req.method === 'POST' && req.url.startsWith('/api/patent/')) {
      const j = await readJson();
      const what = req.url.slice(12);
      const str = (s, n) => typeof s === 'string' && s.length > 0 && s.length <= n;
      if (what === 'plan') { if (!str(j.description, 1500)) return json(400, { error: 'Describe the invention' }); return json(200, await patent.plan(j.description.trim()).catch((e) => ({ error: e.message }))); }
      if (what === 'photo' || what === 'lineart') {
        if (!str(j.image, 3_500_000) || !/^data:image\/(png|jpeg|webp);base64,/.test(j.image)) return json(400, { error: 'Send a PNG, JPEG or WebP image' });
        const isImg = (u) => typeof u === 'string' && u.length < 3_500_000 && /^data:image\/(png|jpeg|webp);base64,/.test(u);
        const extras = Array.isArray(j.extras) ? j.extras.filter(isImg).slice(0, 5) : [];
        const context = typeof j.context === 'string' ? j.context.slice(0, 1500) : '';
        return json(200, await (what === 'photo' ? patent.photoPlan(j.image, j.mode === 'manual' ? 'manual' : 'patent', extras, context) : patent.lineArt(j.image, j.style === 'manual' ? 'manual' : 'patent')).catch((e) => ({ error: e.message })));
      }
      if (what === 'assembly') {
        if (!str(j.object, 200) || !Array.isArray(j.parts) || !j.parts.length) return json(400, { error: 'bad assembly' });
        return json(200, await patent.assembly(j.object, j.parts.map(String).slice(0, 20), typeof j.category === 'string' ? j.category.slice(0, 80) : null, Number.isInteger(j.variant) ? Math.min(99, Math.max(0, j.variant)) : 0, typeof j.context === 'string' ? j.context.slice(0, 1500) : '').catch((e) => ({ error: e.message })));
      }
      if (what === 'model3d') {
        if (!str(j.object, 200) || !Array.isArray(j.parts) || !j.parts.length) return json(400, { error: 'bad model request' });
        const img = typeof j.image === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(j.image) && j.image.length < 3_500_000 ? j.image : null;
        return json(200, await patent.model3d(j.object, j.parts.map(String).slice(0, 20), typeof j.category === 'string' ? j.category.slice(0, 80) : null, img).catch((e) => ({ error: e.message })));
      }
      if (what === 'edit') {
        if (!j.manual || typeof j.manual !== 'object' || !str(j.request, 500) || JSON.stringify(j.manual).length > 20000) return json(400, { error: 'bad edit' });
        return json(200, await patent.editManual(j.manual, j.request).catch((e) => ({ error: e.message })));
      }
      if (what === 'locate') {
        if (!str(j.image, 3_500_000) || !Array.isArray(j.parts)) return json(400, { error: 'bad locate' });
        return json(200, await patent.locate(j.image, j.parts.map(String).slice(0, 14)).catch((e) => ({ error: e.message })));
      }
      if (what === 'prior') { if (!str(j.query, 200)) return json(400, { error: 'bad query' }); return json(200, { items: await patent.priorArt(j.query.trim()).catch(() => []) }); }
      if (what === 'compare') {
        if (!str(j.fig, 3_000_000) || !Array.isArray(j.items) || !Array.isArray(j.parts)) return json(400, { error: 'bad compare' });
        return json(200, await patent.compare(j.fig, String(j.title || '').slice(0, 200), j.parts.map(String).slice(0, 20), j.items.slice(0, 4)).catch((e) => ({ error: e.message })));
      }
      if (what === 'spec') {
        if (!str(j.title, 200) || !Array.isArray(j.figures) || !Array.isArray(j.parts)) return json(400, { error: 'bad spec' });
        return json(200, await patent.spec(j.title, j.figures.map(String).slice(0, 6), j.parts.slice(0, 30)).catch((e) => ({ error: e.message })));
      }
      return json(404, { error: 'unknown' });
    }
    if (req.method === 'GET' && req.url.startsWith('/api/patimg?')) {
      const u = new URL(req.url, 'http://x').searchParams.get('u') || '';
      const img = await patent.image(u).catch(() => null);
      if (!img) return json(404, { error: 'not found' });
      res.writeHead(200, { 'Content-Type': img.type, 'Cache-Control': 'public, max-age=86400' });
      return res.end(img.buf);
    }
    // ---------- Touch (tactile + talking diagrams) ----------
    if (req.method === 'POST' && req.url === '/api/partlist') {
      const { topic } = await readJson();
      if (typeof topic !== 'string' || topic.length > 160) return json(400, { error: 'bad topic' });
      return json(200, { parts: await touch.partList(topic.trim()).catch(() => []) });
    }
    if (req.method === 'POST' && req.url === '/api/describe') {
      const { topic, parts } = await readJson();
      const ok = typeof topic === 'string' && topic.length < 160 && Array.isArray(parts) && parts.length <= 40 && parts.every((x) => typeof x === 'string' && x.length < 60);
      if (!ok) return json(400, { error: 'bad describe request' });
      return json(200, await touch.describe(topic.trim(), parts).catch((e) => ({ error: e.message })));
    }
    // ---------- Spawn Learn ----------
    const loadLesson = async (id) => (/^[\w-]{6,20}$/.test(id || '') ? JSON.parse(await readFile(join(CACHE, 'lessons', id + '.json'), 'utf8')) : null);
    if (req.method === 'POST' && req.url === '/api/lesson') {
      const { topic, age } = await readJson();
      if (typeof topic !== 'string' || !topic.trim() || topic.length > 200) return json(400, { error: 'Name a topic to learn' });
      const L = await learn.lesson(topic.trim(), ['6-8', '9-11', '12-14'].includes(age) ? age : '9-11').catch((e) => ({ error: e.message }));
      if (L.error) return json(502, L);
      L.id = newId();
      await mkdir(join(CACHE, 'lessons'), { recursive: true });
      await writeFile(join(CACHE, 'lessons', L.id + '.json'), JSON.stringify(L));
      return json(200, L);
    }
    if (req.method === 'GET' && req.url.startsWith('/api/lesson?')) {
      const L = await loadLesson(new URL(req.url, 'http://x').searchParams.get('id')).catch(() => null);
      return L ? json(200, L) : json(404, { error: 'No such lesson' });
    }
    if (req.method === 'GET' && req.url === '/api/lessons') {
      const dir = join(CACHE, 'lessons');
      const names = await readdir(dir).catch(() => []);
      const rows = await Promise.all(names.filter((n) => n.endsWith('.json')).map(async (n) => {
        const L = JSON.parse(await readFile(join(dir, n), 'utf8'));
        return { id: L.id, title: L.title, topic: L.topic, tagline: L.tagline, level: L.level, n: L.challenges.length, t: (await stat(join(dir, n))).mtimeMs };
      }));
      return json(200, rows.sort((a, b) => b.t - a.t).slice(0, 60));
    }
    if (req.method === 'POST' && req.url === '/api/grade') {
      const { id, i, answer } = await readJson();
      if (!Number.isInteger(i) || i < 0 || i > 50) return json(400, { error: 'bad answer' });
      const L = await loadLesson(id).catch(() => null);
      const ch = L?.challenges?.[i];
      if (!ch || ch.type !== 'type' || typeof answer !== 'string' || answer.length > 500) return json(400, { error: 'bad answer' });
      return json(200, await learn.grade(ch, answer).catch((e) => ({ error: e.message })));
    }
    // ---------- Custom game code (ideas no template covers) ----------
    const loadSpec = async (id) => (/^[\w-]{6,20}$/.test(id || '') ? JSON.parse(await readFile(join(CACHE, 'games', id + '.json'), 'utf8')) : null);
    if (req.method === 'POST' && (req.url === '/api/code' || req.url === '/api/codefix')) {
      const { id, error } = await readJson();
      const spec = await loadSpec(id).catch(() => null);
      if (!spec) return json(404, { error: 'No such game' });
      try {
        const n = req.url === '/api/code' ? ((await coder.file(id)) ? 0 : await coder.write(spec)) : await coder.fix(spec, String(error || '').slice(0, 1500));
        return json(200, { ok: true, bytes: n });
      } catch (e) { return json(502, { error: e.message }); }
    }
    if (req.method === 'POST' && req.url === '/api/playtest') {
      const { id, shots, errors } = await readJson();
      const spec = await loadSpec(id).catch(() => null);
      if (!spec || !Array.isArray(shots) || !shots.every((x) => typeof x === 'string' && x.startsWith('data:image/jpeg;base64,') && x.length < 700_000)) return json(400, { error: 'bad playtest' });
      try {
        const r = await coder.review(spec, shots, (errors || []).map(String).slice(0, 5));
        if (!r.ok) await coder.fix(spec, `Not a crash: an automated playtest (screenshots reviewed by a QA tester) found these problems, fix them all: ${r.problems.join('; ')}`);
        return json(200, { ...r, fixed: !r.ok });
      } catch (e) { return json(502, { error: e.message }); }
    }
    if (req.method === 'GET' && req.url.startsWith('/gen/')) {
      const id = req.url.slice(5).split('?')[0].replace(/\.js$/, '');
      const code = await coder.file(id);
      if (!code) return json(404, { error: 'not found' });
      res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-cache' });
      return res.end(code);
    }
    // ---------- Game library (landing page grid) ----------
    if (req.method === 'GET' && req.url === '/api/games') {
      const dir = join(CACHE, 'games');
      const files = (await readdir(dir).catch(() => [])).filter((f) => f.endsWith('.json'));
      const rows = await Promise.all(files.map(async (f) => {
        try {
          const g = JSON.parse(await readFile(join(dir, f), 'utf8'));
          if (!g.shot) return null; // games from before the coherent-cast designer
          const st = await stat(join(dir, f));
          const thumb = await stat(join(CACHE, 'thumbs', g.id + '.jpg')).then(() => true, () => false);
          return { id: g.id, title: g.title, genre: g.genre, track: g.track, idea: g.idea, t: st.mtimeMs, thumb };
        } catch { return null; }
      }));
      return json(200, rows.filter(Boolean).sort((a, b) => b.t - a.t).slice(0, 80));
    }
    if (req.method === 'POST' && req.url === '/api/thumb') {
      const { id, img } = await readJson();
      if (!/^[\w-]{6,20}$/.test(id || '') || typeof img !== 'string' || !img.startsWith('data:image/jpeg;base64,') || img.length > 600_000) return json(400, { error: 'bad thumb' });
      await mkdir(join(CACHE, 'thumbs'), { recursive: true });
      await writeFile(join(CACHE, 'thumbs', id + '.jpg'), Buffer.from(img.split(',')[1], 'base64'));
      return json(200, { ok: true });
    }
    if (req.method === 'GET' && req.url.startsWith('/thumbs/')) {
      const name = req.url.slice(8).split('?')[0];
      if (!/^[\w-]{6,20}\.jpg$/.test(name)) return json(404, { error: 'not found' });
      try { const buf = await readFile(join(CACHE, 'thumbs', name)); res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-cache' }); return res.end(buf); }
      catch { return json(404, { error: 'not found' }); }
    }
    if (req.method === 'POST' && req.url === '/api/edit') {
      const { spec, request } = await readJson();
      if (!isObj(spec) || JSON.stringify(spec).length > 20000 || typeof request !== 'string' || request.length > 500) return json(400, { error: 'bad edit' });
      return json(200, await designer.edit(spec, request).catch((e) => ({ error: e.message })));
    }
    if (req.method === 'POST' && req.url === '/api/save') {
      const { spec } = await readJson();
      if (!isObj(spec) || typeof spec.id !== 'string' || !/^[\w-]{6,20}$/.test(spec.id)) return json(400, { error: 'bad spec' });
      const body = JSON.stringify(spec);
      if (body.length > 20000) return json(413, { error: 'too large' });
      const file = join(CACHE, 'games', spec.id + '.json');
      if (!(await access(file).then(() => true, () => false))) return json(404, { error: 'No such game' }); // only existing games can be saved
      await writeFile(file, body);
      return json(200, { ok: true });
    }
    if (req.method === 'POST' && req.url === '/api/morph') {
      const { spec, request } = await readJson();
      if (!isObj(spec) || JSON.stringify(spec).length > 20000 || typeof request !== 'string' || request.length > 200) return json(400, { error: 'bad morph' });
      return json(200, await designer.morph(spec, request).catch((e) => ({ error: e.message })));
    }
    if (req.method === 'POST' && req.url === '/api/media') {
      const { kind, subject } = await readJson();
      if (typeof subject !== 'string' || subject.length > 400) return json(400, { error: 'bad media request' });
      return json(200, { url: await gmedia.media(kind, subject).catch((e) => { console.log('media', kind, e.message); return null; }) });
    }
    if (req.method === 'GET' && req.url.startsWith('/media/')) {
      const name = req.url.slice(7).split('?')[0];
      const buf = await gmedia.file(name);
      if (!buf) return json(404, { error: 'not found' });
      res.writeHead(200, { 'Content-Type': name.endsWith('.mp3') ? 'audio/mpeg' : 'image/jpeg', 'Cache-Control': 'public, max-age=31536000' });
      return res.end(buf);
    }
    if (req.method === 'POST' && req.url === '/api/fact') {
      const { subject } = await readJson();
      if (typeof subject !== 'string' || subject.length > 200) return json(400, { error: 'bad subject' });
      return json(200, (await tavily.fact(subject).catch(() => null)) || {});
    }
    if (req.method === 'POST' && req.url === '/api/score') {
      const j = await readJson();
      const ok = typeof j.game === 'string' && j.game.length < 24 && Number.isInteger(j.score) && j.score >= 0 && j.score < 1e6;
      if (!ok) return json(400, { error: 'bad score' });
      const row = { game: j.game, title: String(j.title || '').slice(0, 60), idea: String(j.idea || '').slice(0, 300), session: String(j.session || '').slice(0, 64), player: String(j.player || 'Player').slice(0, 20), score: j.score, morphs: Math.min(255, +j.morphs || 0) };
      await clickhouse.addScore(row).catch(() => {});
      return json(200, await clickhouse.scores(j.game).catch((e) => ({ error: e.message })));
    }
    if (req.method === 'GET' && req.url.startsWith('/api/scores?')) {
      return json(200, await clickhouse.scores((new URL(req.url, 'http://x').searchParams.get('game') || '').slice(0, 24)).catch((e) => ({ error: e.message })));
    }
    if (req.method === 'POST' && req.url === '/api/listen') {
      const text = await gradium.transcribe(await readBody()).catch((e) => ({ error: e.message }));
      return text?.error ? json(502, text) : json(200, { text });
    }
    if (req.method === 'POST' && req.url === '/api/journey') {
      const j = await readJson();
      const strs = (a) => Array.isArray(a) && a.length <= 30 && a.every((x) => typeof x === 'string' && x.length <= 300);
      if (typeof j.session !== 'string' || j.session.length > 64 || !strs(j.path) || !strs(j.requests)) return json(400, { error: 'bad journey' });
      return json(200, await clickhouse.record(j).catch((e) => ({ error: e.message })));
    }
    if (req.method === 'GET' && req.url === '/api/leaderboard') {
      return json(200, await clickhouse.leaderboard().catch((e) => ({ error: e.message, rows: [] })));
    }
    if (req.method === 'GET' && req.url.startsWith('/api/replay?')) {
      const raw = new URL(req.url, 'http://x').searchParams.get('path') || '';
      if (!raw || raw.length > 4000) return json(400, { error: 'bad path' });
      return json(200, { requests: await clickhouse.replay(raw.split('>').slice(0, 30)).catch(() => null) });
    }
    if (req.method === 'POST' && req.url === '/api/voice') {
      const { text } = await readJson();
      if (typeof text !== 'string' || text.length > 2000) return json(400, { error: 'bad text' });
      const wav = await voice(text).catch(() => null);
      if (!wav) { res.writeHead(204); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'audio/wav' });
      return res.end(wav);
    }
    if (req.method === 'POST' && (req.url === '/api/generate' || req.url === '/api/dive')) {
      const { prompt = '', subject, depth, photo, part, parent = {} } = await readJson();
      const okStr = (s, n) => s === undefined || (typeof s === 'string' && s.length <= n);
      if (!okStr(prompt, 2000) || !okStr(subject, 2000) || !isObj(parent) || JSON.stringify(parent).length > 20000 || (depth != null && !Number.isInteger(depth))) return json(400, { error: 'bad request' });
      if (req.url === '/api/dive' && (typeof part !== 'string' || !part || part.length > 200)) return json(400, { error: 'bad part' });
      let out;
      try {
        if (req.url === '/api/dive' && process.env.F13_API_KEY) out = await diveInto(part, parent, photo);
        else {
          const [drawing, f] = await Promise.all([callF13(prompt, photo), depth === 0 && !photo ? tavily.fact(subject || prompt).catch(() => null) : null]);
          out = drawing && { ...drawing, fact: f };
        }
      } catch (e) {
        res.writeHead(e.status === 422 ? 422 : 502, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: e.message, code: e.code }));
      }
      out = out ? { source: 'f13', ...out } : { source: 'mock', svg: mockFor(subject || prompt, depth), ms: 0 };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(out));
    }
    const ROUTES = { '/bench': '/bench.html', '/': '/assemble.html', '/assemble': '/assemble.html', '/fig1': '/patent.html', '/touch': '/touch.html', '/studio': '/index.html', '/learn': '/learn.html', '/smash': '/smash.html' };
    // Static files: only GET/HEAD, only known file types, never outside public/, never dotfiles or _private folders (public/_eval).
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(405, { error: 'Method not allowed' });
    let urlPath;
    try { urlPath = decodeURIComponent(req.url.split('?')[0]); } catch { return json(400, { error: 'Bad URL' }); }
    const rel = normalize('/' + (ROUTES[urlPath] || urlPath)).replace(/\\/g, '/');
    const full = resolve(ROOT, '.' + rel);
    const type = TYPES[extname(full).toLowerCase()];
    if (urlPath.includes('\0') || !full.startsWith(ROOT + sep) || rel.split('/').some((s) => s.startsWith('.') || s.startsWith('_')) || !type) return json(404, { error: 'Not found' });
    const file = await readFile(full);
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache', ...(type === 'text/html' && securityHeaders(file.toString())) });
    res.end(req.method === 'HEAD' ? undefined : file);
  } catch (e) {
    const code = e.code === 'ENOENT' || e.code === 'EISDIR' ? 404 : e.status || 500;
    if (code === 500) console.error('Server error on', req.method, req.url.split('?')[0], e); // details stay in the server log
    if (res.headersSent) return res.end();
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: code === 404 ? 'Not found' : code === 500 ? 'Internal server error' : e.message }));
  }
}).listen(PORT, () => clickhouse.init().then(clickhouse.initScores).catch((e) => console.log('ClickHouse:', e.message)) && console.log(`Dive on http://localhost:${PORT}  (F13 ${process.env.F13_API_KEY ? 'Espresso ON' : 'OFF → mock SVGs'} · Gemini ${process.env.GEMINI_API_KEY ? 'ON' : 'off'} · Gradium ${process.env.GRADIUM_API_KEY ? 'ON' : 'off'} · Tavily ${process.env.TAVILY_API_KEY ? 'ON' : 'off'})`));
