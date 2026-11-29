// Benchmark step 3: run Assemble's planner (the same code the app uses: photo → pieces + furniture type → assembly
// plan → joinery and step rules) on every product photo.
// Modes: "photo" (default) sees only the product photo, exactly like a user upload. "notes" also gives the planner
// the seller's fittings list ("In the box: 8 × dowel, …"), built from the manual's inventory: information a seller
// has, so it is scored and reported separately.
// "app" and "app-notes" run the app's current furniture path instead (v5): the pieces measured off the photo → the
// joinery engine's spec → the planner engine's build plan, or the closest proven design when no pieces are read.
// That plan is exactly what the 3D guide and the manual sheets show.
// Run: node --env-file=.env --import ./lib/doh.mjs scripts/bench/run.mjs <label> [split] [photo|notes]
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { planFromPhotos } from '../../lib/vision.mjs';
import { planAssembly } from '../../lib/manual.mjs';
import { planPieces } from '../../lib/pieces.mjs';
import { customSpecFromPieces } from '../../lib/custom-spec.mjs';
import { specFromPhoto } from '../../lib/spec.mjs';
import { buildPlan } from '../../lib/vendor/planner.mjs';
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

// The app's furniture path (public/assemble/pipeline.js): describe → pieces (when the photo is known furniture) →
// custom spec; otherwise the similarity spec. No Tavily lookup, like the older runs.
const MIN_PIECES = 3;
// The planner's fitting kinds in the benchmark's vocabulary (its display names mislead: "Allen bolt" is a bolt, not a key).
const FITTING_OF_KIND = { dowel: 'dowel', cam: 'cam lock', camScrew: 'cam lock bolt', screw: 'screw', nail: 'nail', pin: 'shelf pin', legScrew: 'screw', bolt: 'bolt', bracket: 'wall bracket', angle: 'bracket', plate: 'bracket', glide: 'foot', foot: 'foot', cap: 'plug', nut: 'nut', washer: 'washer', hinge: 'hinge', flatHinge: 'hinge', runner: 'drawer runner', knob: 'knob', handle: 'handle', clip: 'clip', castor: 'caster', strap: 'wall bracket' };
const isKnownFurniture = (plan) => plan.furniture !== false && Boolean(plan.category) && plan.category !== 'other';

async function predictApp(product, truth, mode) {
  const photo = `data:image/jpeg;base64,${(await readFile(join(DIR, `${product.slug}.jpg`))).toString('base64')}`;
  const notes = mode === 'app-notes' ? sellerNotes(truth) : '';
  const plan = await planFromPhotos(photo, [], notes);
  let spec = null, via = 'none';
  if (isKnownFurniture(plan)) {
    const { pieces = [] } = await planPieces({ object: plan.object, category: plan.category, photo, notes, counts: plan.counts || null });
    if (pieces.length >= MIN_PIECES) { spec = customSpecFromPieces({ name: plan.object, pieces, type: plan.category }); via = 'pieces'; }
  }
  if (!spec && plan.furniture !== false) {
    const found = await specFromPhoto({ photo, notes, plan: { object: plan.object, product: plan.product || '', category: plan.category } });
    if (found?.spec) { spec = found.spec; via = found.via || 'similar'; }
  }
  if (!spec) return { object: plan.object, category: plan.category || null, via, hardware: [], tools: [], notes: [], people: 1, steps: 1 };
  const built = buildPlan(spec);
  const hardware = built.hardware.filter((h) => !h.notIncluded).map((h) => ({ type: FITTING_OF_KIND[h.kind] || h.name, count: h.qty }));
  const tools = built.tools.filter((t) => !t.optional).map((t) => t.id);
  const wall = built.steps.some((s) => s.wall || (s.warnings || []).includes('wall'));
  const people = Math.max(1, ...built.steps.map((s) => +s.people || 1));
  return { object: plan.object, category: plan.category || null, via, hardware, tools, notes: [...(wall ? ['anchor to wall'] : []), ...(people > 1 ? ['two people'] : [])], people, steps: built.steps.length };
}

async function main(label, split, mode) {
  const products = JSON.parse(await readFile(join(DIR, 'products.json'), 'utf8')).filter((p) => split === 'all' || splitOf(p.slug) === split);
  const truth = JSON.parse(await readFile(join(DIR, 'truth.json'), 'utf8'));
  const file = join(DIR, `pred-${label}.json`);
  const out = await readFile(file, 'utf8').then(JSON.parse, () => ({}));
  const todo = products.filter((p) => !out[p.slug] && (!mode.endsWith('notes') || truth[p.slug]));
  let done = 0;
  const worker = async () => {
    for (let p = todo.shift(); p; p = todo.shift()) {
      try {
        out[p.slug] = await (mode.startsWith('app') ? predictApp : predict)(p, truth[p.slug] || {}, mode);
        console.log(++done, p.slug, '→', out[p.slug].category, '·', out[p.slug].steps, 'steps');
      } catch (e) { console.log('fail', p.slug, e.message); }
      await writeFile(file, JSON.stringify(out, null, 1));
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  console.log(label, split, mode, 'predictions', Object.keys(out).length);
}

if (import.meta.url === `file://${process.argv[1]}`) await main(process.argv[2] || 'baseline', process.argv[3] || 'all', process.argv[4] || 'photo');
