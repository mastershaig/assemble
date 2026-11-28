// Benchmark step 5b: learn the step model from the TRAIN half's real manuals only (never the test half, never
// predictions): steps ≈ scale × (total fittings)^power, a log-log least-squares fit. Writes lib/rules-data.json,
// which lib/rules.mjs uses to give each plan a realistic number of steps.
// Run: node scripts/bench/learn-rules.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fittingTotal } from '../../lib/rules.mjs';
import { splitOf } from './split.mjs';

const ROOT = join(import.meta.dirname, '..', '..');
const DIR = join(ROOT, 'public', '_eval', 'bench');
const round2 = (x) => Math.round(x * 100) / 100;

// log(steps) = a + b·log(total fittings), least squares.
export function fitStepModel(points) {
  const usable = points.filter((p) => p.total > 0 && p.steps > 0);
  const xs = usable.map((p) => Math.log(p.total)), ys = usable.map((p) => Math.log(p.steps));
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const mx = mean(xs), my = mean(ys);
  const power = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  return { scale: round2(Math.exp(my - power * mx)), power: round2(power), fittedOn: usable.length };
}

const hasSomethingToAssemble = (truth) => (truth.hardware || []).length || (truth.steps || 0) > 1;

async function trainManuals() {
  const products = JSON.parse(await readFile(join(DIR, 'products.json'), 'utf8'));
  const truth = JSON.parse(await readFile(join(DIR, 'truth.json'), 'utf8'));
  return products.filter((p) => splitOf(p.slug) === 'train' && truth[p.slug] && hasSomethingToAssemble(truth[p.slug])).map((p) => truth[p.slug]);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const manuals = await trainManuals();
  const stepModel = fitStepModel(manuals.map((m) => ({ total: fittingTotal(m.hardware), steps: m.steps || 1 })));
  const rules = { about: 'Learned by scripts/bench/learn-rules.mjs from the train half of the benchmark (real manuals only).', trainManuals: manuals.length, stepModel };
  await writeFile(join(ROOT, 'lib', 'rules-data.json'), JSON.stringify(rules, null, 1));
  console.log('step model', stepModel, 'from', manuals.length, 'train manuals');
}
