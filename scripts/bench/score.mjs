// Benchmark step 4: score predictions against the manuals' ground truth.
// Metrics per product: hardware-type F1, count accuracy on matched types, tools F1, wall-anchor correctness, step-count
// ratio; the overall score is their mean. Writes docs/bench/<label>.json (metrics only, no brand content).
// Run: node scripts/bench/score.mjs <label> [split]
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { splitOf } from './split.mjs';
import { canon, isFitting, toolSet } from '../../lib/hardware.mjs';

const ROOT = join(import.meta.dirname, '..', '..');
const DIR = join(ROOT, 'public', '_eval', 'bench');
const label = process.argv[2] || 'baseline';
const split = process.argv[3] || 'all';

export { canon, isFitting, toolSet } from '../../lib/hardware.mjs';

// Total count per canonical hardware type (tools that ship in the bag are scored as tools, not hardware).
function hardwareCounts(list) {
  const counts = new Map();
  for (const h of list || []) {
    const type = canon(h.type);
    if (!isFitting(type)) continue;
    counts.set(type, (counts.get(type) || 0) + (Math.max(0, +h.count) || 0));
  }
  return counts;
}

function f1(predicted, truth) {
  if (!predicted.size && !truth.size) return 1;
  const shared = [...predicted].filter((x) => truth.has(x)).length;
  if (!shared) return 0;
  const precision = shared / predicted.size, recall = shared / truth.size;
  return (2 * precision * recall) / (precision + recall);
}

export function scoreOne(pred, truth) {
  const P = hardwareCounts(pred.hardware), G = hardwareCounts(truth.hardware);
  const types = f1(new Set(P.keys()), new Set(G.keys()));
  const matched = [...P.keys()].filter((k) => G.has(k));
  const counts = matched.length ? matched.reduce((a, k) => a + Math.max(0, 1 - Math.abs(P.get(k) - G.get(k)) / Math.max(1, G.get(k))), 0) / matched.length : (G.size ? 0 : 1);
  const tools = f1(toolSet(pred.tools, pred.hardware), toolSet(truth.tools, truth.hardware));
  const predAnchor = (pred.notes || []).some((n) => /wall|anchor/i.test(n)) || [...P.keys()].includes('wall bracket');
  const anchor = predAnchor === !!truth.wall_anchor ? 1 : 0;
  const gs = Math.max(1, truth.steps || 1), ps = Math.max(1, pred.steps || 1);
  const steps = Math.min(gs, ps) / Math.max(gs, ps);
  return { types, counts, tools, anchor, steps, overall: (types + counts + tools + anchor + steps) / 5, gtSteps: gs, predSteps: ps };
}

export const METRICS = ['overall', 'types', 'counts', 'tools', 'anchor', 'steps'];

export function summarize(rows) {
  const mean = (k) => rows.reduce((a, r) => a + r[k], 0) / Math.max(1, rows.length);
  return { n: rows.length, ...Object.fromEntries(METRICS.map((k) => [k, mean(k)])), matchedType: rows.filter((r) => r.category).length / Math.max(1, rows.length) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const products = JSON.parse(await readFile(join(DIR, 'products.json'), 'utf8'));
  const truth = JSON.parse(await readFile(join(DIR, 'truth.json'), 'utf8'));
  const pred = JSON.parse(await readFile(join(DIR, `pred-${label}.json`), 'utf8'));
  const rows = [];
  for (const p of products) {
    if (split !== 'all' && splitOf(p.slug) !== split) continue;
    const t = truth[p.slug], q = pred[p.slug];
    if (!t || !q) continue;
    if (!(t.hardware || []).length && (t.steps || 0) <= 1) continue; // nothing to assemble (lamps, baskets…)
    rows.push({ slug: p.slug, name: p.name, brand: p.brand || 'IKEA', type: p.type, category: q.category, ...scoreOne(q, t) });
  }
  const summary = { label, split, ...summarize(rows) };
  await mkdir(join(ROOT, 'docs', 'bench'), { recursive: true });
  await writeFile(join(ROOT, 'docs', 'bench', `${label}-${split}.json`), JSON.stringify({ summary, rows }, null, 1));
  console.log(JSON.stringify(summary, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v)));
}
