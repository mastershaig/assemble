// Touch: facts for a talking/tactile diagram. Tavily grounds the facts; Gemini writes a short braille-friendly label,
// one simple sentence per part, and a long description (alt text) of the whole diagram.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// Kept on disk so showcase diagrams open instantly after a restart.
const DIR = join(import.meta.dirname, '..', 'cache', 'describe');
const cache = new Map();

async function research(topic) {
  const key = process.env.TAVILY_API_KEY;
  if (!key) return '';
  try {
    const r = await fetch('https://api.tavily.com/search', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: `${topic} parts and their functions explained for students`, include_answer: 'advanced', max_results: 5, search_depth: 'basic' }),
      signal: AbortSignal.timeout(15000),
    });
    const d = await r.json();
    return [d.answer, ...(d.results || []).map((x) => `${x.title}: ${(x.content || '').slice(0, 600)}`)].filter(Boolean).join('\n\n');
  } catch { return ''; }
}

const SYSTEM = `You write the text for an accessible science diagram used by blind and sighted students (ages 10-16).
Given the topic and the names of the parts that appear in the drawing, reply with JSON only:
{"title": "2-5 words", "summary": "a long description for a screen reader: 3-5 sentences describing the layout (what is where: centre, left, around the edge) and what the diagram shows",
 "parts": [{"name": "exactly as given", "label": "1-2 lowercase words, max 14 letters, for braille", "fact": "one short, accurate sentence a 12-year-old understands: what it is or does"}]}
Use the research notes as ground truth. Keep every part in the same order as given. No markdown.`;

export async function describe(topic, parts) {
  const k = topic + '|' + parts.join('|');
  if (cache.has(k)) return cache.get(k);
  const file = join(DIR, createHash('sha1').update(k).digest('hex').slice(0, 20) + '.json');
  try { const hit = JSON.parse(await readFile(file, 'utf8')); cache.set(k, hit); return hit; } catch {}
  const notes = await research(topic);
  const key = process.env.GEMINI_API_KEY;
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL || 'gemini-3.5-flash'}:generateContent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: 'user', parts: [{ text: `Topic: ${topic}\nParts: ${parts.join(', ')}\n\nResearch notes:\n${notes || '(none)'}` }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.3 } }),
    signal: AbortSignal.timeout(60000),
  });
  const d = await res.json();
  const out = JSON.parse(d.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '{}');
  const byName = new Map((out.parts || []).map((p) => [String(p.name).toLowerCase(), p]));
  const clean = {
    title: String(out.title || topic).slice(0, 60), summary: String(out.summary || '').slice(0, 900),
    parts: parts.map((n) => { const p = byName.get(n.toLowerCase()) || {}; return { name: n, label: String(p.label || n).toLowerCase().replace(/[^a-z0-9 -]/g, '').slice(0, 16) || n.toLowerCase(), fact: String(p.fact || '').slice(0, 240) }; }),
  };
  cache.set(k, clean);
  await mkdir(DIR, { recursive: true }).catch(() => {});
  await writeFile(file, JSON.stringify(clean)).catch(() => {});
  return clean;
}

// When a drawing comes back as one blob, ask which parts the diagram should show, so F13 can be asked again by name.
export async function partList(topic) {
  const key = process.env.GEMINI_API_KEY;
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL || 'gemini-3.5-flash'}:generateContent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: `List the 5 to 8 main parts a school science diagram of "${topic}" labels. Reply with JSON only: {"parts": ["...", "..."]} using short standard names.` }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } }),
    signal: AbortSignal.timeout(30000),
  });
  const d = await res.json();
  const out = JSON.parse(d.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '{}');
  return (Array.isArray(out.parts) ? out.parts : []).map((p) => String(p).slice(0, 40)).slice(0, 8);
}
