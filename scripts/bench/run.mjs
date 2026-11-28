// Benchmark step 3: run Assemble's planner (the same code the app uses: photo → parts + furniture type → assembly
// plan with hardware, tools, notes and steps) on every product photo. KB_PATH selects the knowledge-base version.
// Run: KB_PATH=lib/furniture-kb.json node --env-file=.env --import ./lib/doh.mjs scripts/bench/run.mjs <label> [split]
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { photoPlan, assembly } from '../../lib/patent.mjs';

const DIR = join(import.meta.dirname, '..', '..', 'public', '_eval', 'bench');
const label = process.argv[2] || 'baseline';
const split = process.argv[3] || 'all';
export const splitOf = (slug) => (createHash('sha1').update(slug).digest()[0] % 2 ? 'test' : 'train');

const products = JSON.parse(await readFile(join(DIR, 'products.json'), 'utf8')).filter((p) => split === 'all' || splitOf(p.slug) === split);
const file = join(DIR, `pred-${label}.json`);
const out = {};
try { Object.assign(out, JSON.parse(await readFile(file, 'utf8'))); } catch {}
const todo = products.filter((p) => !out[p.slug]);
let k = 0;
const worker = async () => {
  while (todo.length) {
    const p = todo.shift();
    try {
      const img = `data:image/jpeg;base64,${(await readFile(join(DIR, `${p.slug}.jpg`))).toString('base64')}`;
      const plan = await photoPlan(img, 'manual');
      const parts = (plan.parts || []).map((x) => String(x).replace(/\s*[x×]\s*\d+\s*$/i, '').trim()).filter(Boolean);
      const a = await assembly(plan.object, parts.length ? parts : [plan.object], plan.category);
      out[p.slug] = { object: plan.object, category: a.category || plan.category || null, parts, hardware: a.hardware || [], tools: a.tools || [], notes: a.notes || [], people: a.people || 1, steps: (a.steps || []).length, inventory: a.inventory || [] };
      console.log(++k, p.slug, '→', out[p.slug].category, '·', out[p.slug].steps, 'steps ·', out[p.slug].hardware.map((h) => `${h.count}x ${h.type}`).join(', '));
    } catch (e) { console.log('fail', p.slug, e.message); }
    await writeFile(file, JSON.stringify(out, null, 1));
  }
};
await Promise.all([worker(), worker(), worker(), worker()]);
console.log(label, split, 'predictions', Object.keys(out).length);
