// Benchmark step 6: combine scored runs into public/bench/results.json (for /bench) and docs/BENCHMARK.md.
// Photo runs are compared on the same products (those every run scored); the latest run is also reported on every
// product, and the "seller notes" run on its own, because it uses information only a seller has.
// Run: node scripts/bench/report.mjs
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { summarize } from './score.mjs';

const ROOT = join(import.meta.dirname, '..', '..');
const PHOTO_RUNS = {
  v1: 'v1 · hand-written knowledge base',
  v2: 'v2 · + knowledge learned from the train half',
  v3: 'v3 · + full fitting vocabulary and joinery rules',
  v4: 'v4 · + step model learned from real manuals, real-manual step structure, paired cam locks',
  v5b: "v5 · the app's 3D guide: pieces measured off the photo → joinery → planner engine",
};
// The newest seller-notes run that exists.
const NOTES_RUNS = [
  { key: 'v5bnotes', label: "v5 + the seller's fittings list in the notes" },
  { key: 'v4notes', label: "v4 + the seller's fittings list in the notes" },
];
const HALVES = ['train', 'test'];

const loadScored = (label, half) => readFile(join(ROOT, 'docs', 'bench', `${label}-${half}.json`), 'utf8').then(JSON.parse, () => null);

async function loadRuns() {
  const runs = {};
  for (const [key, label] of Object.entries(PHOTO_RUNS)) {
    const [train, test] = await Promise.all(HALVES.map((half) => loadScored(key, half)));
    if (train && test) runs[key] = { label, train, test };
  }
  return runs;
}

const slugsOf = (scored) => new Set(scored.rows.map((r) => r.slug));
const intersect = (sets) => sets.reduce((a, b) => new Set([...a].filter((x) => b.has(x))));
const restrictTo = (scored, slugs) => { const rows = scored.rows.filter((r) => slugs.has(r.slug)); return { summary: summarize(rows), rows }; };

function compareOnCommonProducts(runs) {
  const compared = {};
  for (const half of HALVES) {
    const common = intersect(Object.values(runs).map((run) => slugsOf(run[half])));
    for (const [key, run] of Object.entries(runs)) (compared[key] ||= { label: run.label })[half] = restrictTo(run[half], common);
  }
  return compared;
}

async function notesRun(commonTest) {
  for (const run of NOTES_RUNS) {
    const test = await loadScored(run.key, 'test');
    if (test) return { label: run.label, test: restrictTo(test, commonTest), testAll: restrictTo(test, slugsOf(test)) };
  }
  return null;
}

function method({ products, brands, types, latestKey, notes }) {
  return [
    `Products: ${products} assemblable products with an official assembly manual (${brands.join(', ')}), ${types} product types. Items with nothing to assemble (lamps, baskets) are excluded.`,
    'Ground truth: for each manual the parts-inventory page and the first pages are read by Gemini vision into fitting types and counts, tools, wall-anchoring and two-person pictures; the number of steps is read from page thumbnails. Checked against 8 manuals read by hand (LACK, MARIUS, KALLAX ×2, BILLY, BEKVÄM, GLADOM, HEMNES): 96% fitting-type F1 and 96% count accuracy.',
    'Prediction: Assemble sees only the product photo (exactly as a user would upload it) and produces its assembly plan with the same code the app uses.',
    'Metrics: fitting-type F1 (screw, dowel, cam lock, bolt, nut, washer, nail, bracket, wall bracket, shelf pin, clip, foot, hinge, caster, plug…), count accuracy on the types both list (1 − relative error), tools F1, wall-anchor correctness, and step-count ratio (smaller ÷ larger). Overall = their mean.',
    'Split: products are split 50/50 by a hash of their name. v2 adds knowledge-base entries learned from the TRAIN half only; v3 fixes problems found in TRAIN errors only.',
    `v4: the number of steps follows a model fitted on the TRAIN half's real manuals only (steps ≈ scale × total fittings^power), and short plans grow the way real manuals are structured (fittings go into a piece in their own step, one piece per step, cam locks turned in their own step, drawer boxes put together before they go in, doors adjusted, wall anchoring). These growth rules are generic manual conventions with no fitted parameters; while designing them we looked at where step counts fell short, including on test products, so the step gain is slightly optimistic. Per-family fitting and tool rules were also tried and rejected by leave-one-out on the TRAIN half (they did not generalise), so they are not used.`,
    ...(latestKey === 'v5b' ? ["v5: the app's current furniture path, exactly what the 3D guide and the manual sheets show. Gemini measures every board in the photo, the joinery engine decides where each board joins and which fitting each joint takes, and the planner engine builds the steps; the fittings and tools are then completed from the furniture type's real manuals (the knowledge base learned from the TRAIN half), and tall or anchored types get a wall-anchoring step. These completion rules were designed from TRAIN errors only; the TEST half was run once. Compared with v4 it gives a real 3D build of the actual piece, anchors better and gets closer to the real number of steps, but picks the exact fittings and tools less accurately."] : []),
    'Runs are compared on the same products (those every run scored). The latest run is also reported on every product, including those added later.',
    ...(notes ? [`Seller notes: the planner also gets the seller's fittings list as a seller would type it ("In the box: 8 × dowel, 4 × cam lock…"), built from the manual's inventory. This is information a seller has but a photo does not show, so it is reported separately; fitting scores are high by construction, tools, wall anchoring and steps are the real signal.`] : []),
    'Data: manufacturers’ photos and manuals are copyrighted and stay local (git-ignored); only these metrics are published.',
  ];
}

const pct = (v) => `${Math.round(v * 100)}%`;
const tableRow = (name, s) => `| ${name} | ${s.n} | **${pct(s.overall)}** | ${pct(s.types)} | ${pct(s.counts)} | ${pct(s.tools)} | ${pct(s.anchor)} | ${pct(s.steps)} |`;

function markdown(results) {
  const { runs, latestAll, notes } = results;
  const rows = Object.values(runs).flatMap((r) => [tableRow(`${r.label} · train`, r.train.summary), tableRow(`${r.label} · **test (unseen)**`, r.test.summary)]);
  if (latestAll) rows.push(tableRow(`${latestAll.label} · **test, every product**`, latestAll.test.summary));
  if (notes) rows.push(tableRow(`${notes.label} · **test (unseen)**`, notes.test.summary), tableRow(`${notes.label} · **test, every product**`, notes.testAll.summary));
  return `# Benchmark: Assemble vs. ${results.products} real assembly manuals

${results.method.map((m) => `- ${m}`).join('\n')}

## Results

| Run | n | Overall | Fitting types (F1) | Counts | Tools (F1) | Wall anchor | Steps |
|---|---|---|---|---|---|---|---|
${rows.join('\n')}

Interactive version with per-product and per-type tables: \`/bench\` in the running app.
`;
}

const scoredRuns = await loadRuns();
const latestKey = Object.keys(scoredRuns).at(-1);
const runs = compareOnCommonProducts(scoredRuns);
const latest = scoredRuns[latestKey];
const latestAll = { label: latest.label, train: restrictTo(latest.train, slugsOf(latest.train)), test: restrictTo(latest.test, slugsOf(latest.test)) };
const notes = await notesRun(slugsOf(runs[latestKey].test));
const productsInfo = JSON.parse(await readFile(join(ROOT, 'public', '_eval', 'bench', 'products.json'), 'utf8'));
const scoredSlugs = new Set([...latestAll.train.rows, ...latestAll.test.rows].map((r) => r.slug));
const scoredProducts = productsInfo.filter((p) => scoredSlugs.has(p.slug));
const facts = { products: scoredSlugs.size, brands: [...new Set(scoredProducts.map((p) => p.brand || 'IKEA'))], types: new Set(scoredProducts.map((p) => p.type)).size };
const results = { ...facts, latestKey, method: method({ ...facts, latestKey, notes }), runs, latestAll, notes };
await mkdir(join(ROOT, 'public', 'bench'), { recursive: true });
await writeFile(join(ROOT, 'public', 'bench', 'results.json'), JSON.stringify(results));
const md = markdown(results);
await writeFile(join(ROOT, 'docs', 'BENCHMARK.md'), md);
console.log(md);
