// Benchmark step 3: run Assemble's planner (the same code the app uses: photo → pieces + furniture type → assembly
// plan → joinery and step rules) on every product photo.
// Modes: "photo" (default) sees only the product photo, exactly like a user upload. "notes" also gives the planner
// the seller's fittings list ("In the box: 8 × dowel, …"), built from the manual's inventory: information a seller
// has, so it is scored and reported separately.
// Run: node --env-file=.env --import ./lib/doh.mjs scripts/bench/run.mjs <label> [split] [photo|notes]
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { planFromPhotos } from '../../lib/vision.mjs';
import { planAssembly } from '../../lib/manual.mjs';
import { stripCount } from '../../lib/hardware.mjs';
import { splitOf } from './split.mjs';

const DIR = join(import.meta.dirname, '..', '..', 'public', '_eval', 'bench');
const PARALLEL = 4;

// What a seller would type from their own parts list.
export function sellerNotes(truth) {
  const items = (truth.hardware || []).filter((item) => +item.count > 0).map((item) => `${item.count} × ${item.type}`);
  return items.length ? `In the box: ${items.join(', ')}.` : '';
}

async function predict(product, truth, mode) {
  const photo = `data:image/jpeg;base64,${(await readFile(join(DIR, `${product.slug}.jpg`))).toString('base64')}`;
  const plan = await planFromPhotos(photo);
  const parts = (plan.parts || []).map(stripCount).filter(Boolean);
  const notes = mode === 'notes' ? sellerNotes(truth) : '';
  const a = await planAssembly(plan.object, parts.length ? parts : [plan.object], plan.category, 0, notes);
  return { object: plan.object, category: a.category || plan.category || null, parts, hardware: a.hardware || [], tools: a.tools || [], notes: a.notes || [], people: a.people || 1, steps: (a.steps || []).length, stepTarget: a.stepTarget || null, inventory: a.inventory || [] };
}

async function main(label, split, mode) {
  const products = JSON.parse(await readFile(join(DIR, 'products.json'), 'utf8')).filter((p) => split === 'all' || splitOf(p.slug) === split);
  const truth = JSON.parse(await readFile(join(DIR, 'truth.json'), 'utf8'));
  const file = join(DIR, `pred-${label}.json`);
  const out = await readFile(file, 'utf8').then(JSON.parse, () => ({}));
  const todo = products.filter((p) => !out[p.slug] && (mode !== 'notes' || truth[p.slug]));
  let done = 0;
  const worker = async () => {
    for (let p = todo.shift(); p; p = todo.shift()) {
      try {
        out[p.slug] = await predict(p, truth[p.slug] || {}, mode);
        console.log(++done, p.slug, '→', out[p.slug].category, '·', out[p.slug].steps, 'steps');
      } catch (e) { console.log('fail', p.slug, e.message); }
      await writeFile(file, JSON.stringify(out, null, 1));
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  console.log(label, split, mode, 'predictions', Object.keys(out).length);
}

if (import.meta.url === `file://${process.argv[1]}`) await main(process.argv[2] || 'baseline', process.argv[3] || 'all', process.argv[4] || 'photo');
