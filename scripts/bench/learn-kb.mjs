// Benchmark step 5: learn knowledge-base entries from the TRAIN half only (the test half stays unseen).
// For each IKEA product type: hardware types present in at least half of its manuals (median counts), common tools,
// wall-anchor and two-person rates, and the median number of steps. Output: kb-v2.json = v1 + learned entries.
// Run: node scripts/bench/learn-kb.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { canon } from './score.mjs';

const ROOT = join(import.meta.dirname, '..', '..');
const DIR = join(ROOT, 'public', '_eval', 'bench');
const splitOf = (slug) => (createHash('sha1').update(slug).digest()[0] % 2 ? 'test' : 'train');
const norm = (t) => String(t).toLowerCase().replace(/\d+/g, '').replace(/\s(w|with)\s.*$/, '').replace(/[\/,].*$/, '').replace(/\bof\s+drawers/, 'of drawers').replace(/\s+/g, ' ').trim();
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };

const products = JSON.parse(await readFile(join(DIR, 'products.json'), 'utf8'));
const truth = JSON.parse(await readFile(join(DIR, 'truth.json'), 'utf8'));
const groups = new Map();
for (const p of products) {
  const t = truth[p.slug];
  if (splitOf(p.slug) !== 'train' || !t || (!(t.hardware || []).length && (t.steps || 0) <= 1)) continue;
  const k = norm(p.type); if (!groups.has(k)) groups.set(k, []); groups.get(k).push({ p, t });
}
const v1 = JSON.parse(await readFile(join(ROOT, 'lib', 'furniture-kb.json'), 'utf8'));
const learned = [];
for (const [type, list] of groups) {
  const n = list.length, hw = new Map(), tools = new Map();
  for (const { t } of list) {
    const per = new Map(); for (const h of t.hardware || []) { const c = canon(h.type); if (c === 'other') continue; per.set(c, (per.get(c) || 0) + (+h.count || 0)); }
    for (const [c, v] of per) { if (!hw.has(c)) hw.set(c, []); hw.get(c).push(v); }
    for (const x of new Set((t.tools || []).filter((y) => y && y !== 'none'))) tools.set(x, (tools.get(x) || 0) + 1);
  }
  const hardware = [...hw].filter(([, v]) => v.length >= n / 2).map(([c, v]) => ({ type: c, count: median(v) })).sort((a, b) => b.count - a.count);
  const anchor = list.filter(({ t }) => t.wall_anchor).length / n, two = list.filter(({ t }) => t.two_people).length / n;
  learned.push({
    type,
    examples: list.map(({ p }) => `IKEA ${p.name} (learned from manual)`),
    pieces: [],
    hardware,
    tools: [...tools].filter(([, c]) => c >= n / 2).map(([x]) => x),
    steps: [],
    typicalSteps: median(list.map(({ t }) => Math.max(1, t.steps || 1))),
    notes: [...(anchor >= 0.5 ? ['anchor to wall'] : []), ...(two >= 0.5 ? ['two people'] : [])],
    learnedFrom: n,
  });
}
const v2 = { about: v1.about + ' Version 2 adds entries learned automatically from the train half of a 100-manual IKEA benchmark (hardware, tools, notes and typical step counts per product type).', types: [...v1.types, ...learned] };
await writeFile(join(DIR, 'kb-v2.json'), JSON.stringify(v2, null, 1));
console.log('learned', learned.length, 'types from', [...groups.values()].reduce((a, l) => a + l.length, 0), 'train manuals:', learned.map((l) => `${l.type} (${l.learnedFrom}, ~${l.typicalSteps} steps)`).join('; '));
