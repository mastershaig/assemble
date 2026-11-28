// FIG.1: invention description → planned parts, prior art from Google Patents (found with Tavily, drawings compared by
// Gemini vision), and the drawing-related text of a patent application (brief description, reference numerals).
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const DIR = join(import.meta.dirname, '..', 'cache', 'patent');
async function cached(kind, key, fn) {
  const file = join(DIR, `${kind}-${createHash('sha1').update(JSON.stringify(key)).digest('hex').slice(0, 20)}.json`);
  try { return JSON.parse(await readFile(file, 'utf8')); } catch {}
  const out = await fn();
  await mkdir(DIR, { recursive: true }).catch(() => {});
  await writeFile(file, JSON.stringify(out)).catch(() => {});
  return out;
}

async function gemini(system, parts, { json = true, temperature = 0.2, model } = {}) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY missing');
  const m = model || process.env.GEMINI_MODEL || 'gemini-3.5-flash';
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig: { ...(json && { responseMimeType: 'application/json' }), temperature } }),
        signal: AbortSignal.timeout(90_000),
      });
      const d = await res.json();
      const text = d.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
      if (!text) throw new Error(d.error?.message || 'Gemini gave no answer');
      return json ? JSON.parse(text) : text;
    } catch (e) { if (i >= 2) throw e; await new Promise((r) => setTimeout(r, 1200 * (i + 1))); }
  }
}

// 1. Plan: what the figure must show, named the way a patent names parts, and how to search for prior art.
const PLAN = `You are a patent drafter. From an inventor's description, plan the patent figures.
Reply with JSON only: {"title": "short formal title, e.g. 'Beverage Container Having a Flip-Top Lid'",
 "object": "the physical object in 3-8 plain words (for the illustrator)",
 "parts": ["5 to 10 physical parts that should appear as separate pieces, short noun phrases, outer parts first"],
 "query": "a Google Patents style search query, 4-8 keywords, for the closest prior art"}`;
export function plan(description) {
  return cached('plan', description, () => gemini(PLAN, [{ text: description }]));
}

// 2. Prior art: Tavily finds Google Patents pages; we read each page for its number, title, abstract and first drawing.
async function patentPage(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 FIG1-hackathon' }, signal: AbortSignal.timeout(15000) });
  const html = await res.text();
  const meta = (n) => html.match(new RegExp(`<meta[^>]+(?:name|property)="${n}"[^>]+content="([^"]*)"`, 'i'))?.[1];
  const img = html.match(/https:\/\/patentimages\.storage\.googleapis\.com\/[^"'\s]+?\.(?:png|jpg)/i)?.[0];
  const number = url.match(/patent\/([A-Z]{2}\w+?)(?:\/|$)/)?.[1];
  const date = meta('DC.date') || html.match(/"(\d{4}-\d{2}-\d{2})"/)?.[1];
  const title = (meta('DC.title') || meta('og:title') || '').replace(/\s+-\s+Google Patents$/, '').trim();
  const abstract = (meta('DC.description') || meta('description') || '').replace(/\s+/g, ' ').trim();
  return { url, number, title, date, abstract: abstract.slice(0, 700), img };
}
export function priorArt(query) {
  return cached('prior', query, async () => {
    const key = process.env.TAVILY_API_KEY;
    if (!key) return [];
    const r = await fetch('https://api.tavily.com/search', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, include_domains: ['patents.google.com'], max_results: 8, search_depth: 'advanced' }),
      signal: AbortSignal.timeout(20000),
    });
    const d = await r.json();
    const urls = [...new Set((d.results || []).map((x) => x.url).filter((u) => /patents\.google\.com\/patent\/[A-Z]{2}/.test(u)).map((u) => u.replace(/\/[a-z]{2}$/, '/en').replace(/(patent\/[A-Z0-9]+)$/, '$1/en')))].slice(0, 5);
    const pages = await Promise.all(urls.map((u) => patentPage(u).catch(() => null)));
    return pages.filter((p) => p && p.title && p.img);
  });
}

// 3. Visual comparison: our figure next to each prior-art drawing; Gemini judges overlap like an examiner would.
const COMPARE = `You are a patent examiner doing a quick visual prior-art check. Image 1 is the NEW invention's figure; the
following images are drawings from existing patents (in the order listed). Compare structure and parts, not drawing style.
Reply with JSON only: {"items": [{"number": "...", "similarity": 0-100, "shared": ["parts or features both have"], "different": ["what the new invention has that this one lacks, or vice versa"]}],
 "summary": "2 sentences: how crowded this space looks and which features of the new invention seem most distinctive"}`;
export function compare(figPng, title, parts, items) {
  // Cached per invention and prior-art set, so a demo shows the same verdict every time.
  return cached('compare', { title, parts, n: items.map((i) => i.number) }, () => compareOnce(figPng, title, parts, items));
}
async function compareOnce(figPng, title, parts, items) {
  const imgs = await Promise.all(items.slice(0, 4).map(async (it) => {
    try { const r = await fetch(it.img, { signal: AbortSignal.timeout(15000) }); const b = Buffer.from(await r.arrayBuffer()); return { it, data: b.toString('base64'), mime: it.img.endsWith('.png') ? 'image/png' : 'image/jpeg' }; } catch { return null; }
  }));
  const ok = imgs.filter(Boolean);
  const parts2 = [{ text: `New invention: ${title}. Its parts: ${parts.join(', ')}.\nExisting patents in order: ${ok.map((x, i) => `${i + 2}. ${x.it.number}: ${x.it.title}. ${x.it.abstract.slice(0, 300)}`).join('\n')}` },
    { inline_data: { mime_type: 'image/png', data: figPng.split(',')[1] } }, ...ok.map((x) => ({ inline_data: { mime_type: x.mime, data: x.data } }))];
  return gemini(COMPARE, parts2, { model: process.env.GEMINI_VISION_MODEL || 'gemini-3.5-flash' });
}

// 4. The text that goes with the drawings.
const SPEC = `You draft the drawing-related sections of a US patent application. Use formal patent style.
Reply with JSON only: {"brief": ["FIG. 1 is ...", "FIG. 2 is ..."], "numerals": [{"n": 10, "name": "..."}],
 "detailed": "one paragraph of 'Detailed Description' that walks through FIG. 1 and FIG. 2 citing every reference numeral, e.g. 'The container 10 includes a body 12 ...'"}`;
export function spec(title, figures, parts) {
  return cached('spec', { title, figures, parts }, () => gemini(SPEC, [{ text: `Title: ${title}\nFigures: ${figures.join('; ')}\nReference numerals: ${parts.map((p) => `${p.n} ${p.name}`).join(', ')}` }]));
}

// Only Google's patent image host may be proxied (the page's CSP keeps images same-origin).
export async function image(u) {
  const url = new URL(u);
  if (url.hostname !== 'patentimages.storage.googleapis.com') throw new Error('host not allowed');
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  return { type: r.headers.get('content-type') || 'image/png', buf: Buffer.from(await r.arrayBuffer()) };
}
