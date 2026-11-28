// Benchmark step 6: combine scored runs into public/bench/results.json (for /bench) and docs/BENCHMARK.md.
// Run: node scripts/bench/report.mjs
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..');
const load = async (f) => JSON.parse(await readFile(join(ROOT, 'docs', 'bench', f), 'utf8'));
const LABELS = { v1: 'v1 · hand-written knowledge base', v2: 'v2 · + knowledge learned from the train half', v3: 'v3 · + full IKEA fitting vocabulary and joinery rules' };
const runs = {};
for (const k of Object.keys(LABELS)) { try { runs[k] = { label: LABELS[k], train: await load(`${k}-train.json`), test: await load(`${k}-test.json`) }; } catch {} }
const products = JSON.parse(await readFile(join(ROOT, 'public', '_eval', 'bench', 'products.json'), 'utf8'));
const scored = new Set([...runs.v1.train.rows, ...runs.v1.test.rows].map((r) => r.slug));
const types = new Set(products.filter((p) => scored.has(p.slug)).map((p) => p.type));
const method = [
  `Products: ${scored.size} IKEA products with an official assembly PDF, found through IKEA's product search for ${35} furniture queries (one product per model name). Items with nothing to assemble (lamps, baskets) are excluded.`,
  'Ground truth: for each PDF the parts-inventory page (the page with the most "Nx" counts) and the first pages are read by Gemini vision into hardware types and counts, tools, wall-anchoring and two-person pictures; the number of steps is read from page thumbnails. Checked against 8 manuals read by hand (LACK, MARIUS, KALLAX ×2, BILLY, BEKVÄM, GLADOM, HEMNES): 96% hardware-type F1 and 96% count accuracy.',
  'Prediction: Assemble sees only the product photo (exactly as a user would upload it) and produces its assembly plan with the same code the app uses.',
  'Metrics: hardware-type F1 (screw, dowel, cam lock, bolt, nut, washer, nail, bracket, wall bracket, shelf pin, clip, foot, hinge, caster, plug…), count accuracy on the types both list (1 − relative error), tools F1, wall-anchor correctness, and step-count ratio (smaller ÷ larger). Overall = their mean.',
  'Split: products are split 50/50 by a hash of their name. v2 adds knowledge-base entries learned automatically from the TRAIN half only; v3 fixes problems found by analysing TRAIN errors only (the planner could not name feet, nuts, washers, plugs or cam lock bolts). The TEST half was never used while improving, so test scores measure generalisation.',
  'Data: IKEA photos and manuals are copyrighted and stay local (git-ignored); only these metrics are published.',
];
const results = { products: scored.size, types: types.size, method, runs };
await mkdir(join(ROOT, 'public', 'bench'), { recursive: true });
await writeFile(join(ROOT, 'public', 'bench', 'results.json'), JSON.stringify(results));
const p = (v) => `${Math.round(v * 100)}%`;
const row = (name, s) => `| ${name} | ${s.n} | **${p(s.overall)}** | ${p(s.types)} | ${p(s.counts)} | ${p(s.tools)} | ${p(s.anchor)} | ${p(s.steps)} |`;
const md = `# Benchmark: Assemble vs. ${scored.size} real IKEA manuals

${method.map((m) => `- ${m}`).join('\n')}

## Results

| Run | n | Overall | Hardware types (F1) | Counts | Tools (F1) | Wall anchor | Steps |
|---|---|---|---|---|---|---|---|
${Object.values(runs).map((r) => `${row(`${r.label} · train`, r.train.summary)}\n${row(`${r.label} · **test (unseen)**`, r.test.summary)}`).join('\n')}

Interactive version with per-product and per-type tables: \`/bench\` in the running app.
`;
await writeFile(join(ROOT, 'docs', 'BENCHMARK.md'), md);
console.log(md);
