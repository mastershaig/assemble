// Converts the 3D engine and plan generator (TypeScript) into browser ES modules under public/vendor/planner/:
// types stripped with Node's built-in transform, "@/..." paths made relative, three addons mapped to the import map.
// Usage: node scripts/vendor-planner.mjs <path to the source checkout> [comma-separated families]
// The MIT license notice is kept once, in THIRD_PARTY_NOTICES.md.
import { stripTypeScriptTypes } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const [source] = process.argv.slice(2);
if (!source) throw new Error('Usage: node scripts/vendor-planner.mjs <path to the source checkout> [families]');
const SRC = realpathSync(resolve(source, 'src'));
const OUT = resolve(import.meta.dirname, '..', 'public', 'vendor', 'planner');
mkdirSync(OUT, { recursive: true });
const OUT_REAL = realpathSync(OUT);

// The checkout is not trusted: every file read must really be inside src/ (symlinks resolved), and every file
// written must land inside public/vendor/planner/.
const isInside = (root, path) => path === root || path.startsWith(root + sep);
function insideSrc(path) {
  try {
    const real = realpathSync(path);
    return isInside(SRC, real) && statSync(real).isFile() ? real : null;
  } catch { return null; }
}
function outputPath(file, ext = '.js') {
  const rel = relative(SRC, file);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) throw new Error(`outside the source tree: ${file}`);
  const out = resolve(OUT_REAL, rel.replace(/\.tsx?$/, ext));
  if (!isInside(OUT_REAL, out)) throw new Error(`output outside public/vendor/planner: ${out}`);
  return out;
}
const ENTRIES = ['engine/stage.ts', 'engine/thumbs.ts', 'lib/plan/index.ts', 'lib/plan/math.ts', 'lib/plan/contents.ts', 'lib/catalog.ts', 'lib/products.ts'];

// Only a handful of the 528 hand-written product families ship to the browser; every other product is built by its kind.
const FAMILIES = (process.argv[3] || 'kallax,malm,billy,lack,ivar,linnmon,bekvam,alex,brimnes').split(',');
if (!FAMILIES.every((f) => /^[a-z0-9_]{1,40}$/.test(f))) throw new Error('Family names are lowercase letters, digits and _'); // they become import paths
const familiesIndex = () => FAMILIES.map((f) => `import f_${f} from "./${f}";`).join('\n') + `\nexport const FAMILIES = [${FAMILIES.map((f) => `f_${f}`).join(', ')}];\n`;

const done = new Set(), skipped = new Set();
const SPECIFIER = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])([^"']+)\2/g;

function resolveTs(fromFile, spec) {
  let base;
  if (spec.startsWith('@/')) base = join(SRC, spec.slice(2));
  else if (spec.startsWith('.')) base = resolve(dirname(fromFile), spec);
  else return null;
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts')]) {
    const real = insideSrc(candidate);
    if (real) return real;
  }
  return null;
}

function rewrite(file, code) {
  return code.replace(SPECIFIER, (all, lead, quote, spec) => {
    if (spec === 'three') return all;
    if (spec.startsWith('three/examples/jsm/')) return `${lead}${quote}three/addons/${spec.slice('three/examples/jsm/'.length)}${quote}`;
    const target = resolveTs(file, spec);
    if (!target) { skipped.add(`${relative(SRC, file)} → ${spec}`); return all; }
    queue.push(target);
    let rel = relative(dirname(file), target).replace(/\.tsx?$/, '.js');
    if (!rel.startsWith('.')) rel = `./${rel}`;
    return `${lead}${quote}${rel}${quote}`;
  });
}

// The engine was written for a bundler: in the browser there is no process.env.
const browserSafe = (code) => code.replace(/process\.env\.NODE_ENV/g, '"production"');

const queue = ENTRIES.map((e) => insideSrc(join(SRC, e)) || join(SRC, e));
while (queue.length) {
  const file = queue.shift();
  if (done.has(file)) continue;
  done.add(file);
  if (!insideSrc(file)) throw new Error(`not a file inside the source tree: ${file}`);
  const ts = file.endsWith('plan/families/index.ts') ? familiesIndex() : readFileSync(file, 'utf8');
  const js = stripTypeScriptTypes(ts, { mode: 'transform', sourceUrl: relative(SRC, file) });
  const out = outputPath(file);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, browserSafe(rewrite(file, js)));
}
console.log(`${done.size} modules → ${relative(process.cwd(), OUT)}`);
const cssFile = (f) => insideSrc(join(SRC, f)) || (() => { throw new Error(`not inside the source tree: ${f}`); })();
writeFileSync(join(OUT_REAL, 'guide.css'), scopeCss(['app/globals.css', 'app/guide.css'].map((f) => readFileSync(cssFile(f), 'utf8')).join('\n'), '.planner'));
if (skipped.size) console.log('unresolved imports:\n  ' + [...skipped].join('\n  '));

// Every rule applies only inside the guide's wrapper: page-level selectors (:root, html, body, *) become the wrapper.
function scopeCss(css, scope) {
  const out = [];
  let depth = 0, inKeyframes = false, buffer = '';
  const prefix = (selectors) => selectors.split(',').map((sel) => {
    const s = sel.trim();
    if (!s) return s;
    if (/^(:root|html|body)$/.test(s)) return scope;
    if (/^(html|body)\s+/.test(s)) return `${scope} ${s.replace(/^(html|body)\s+/, '')}`;
    if (s === '*') return `${scope}, ${scope} *`;
    return `${scope} ${s}`;
  }).join(', ');
  for (const ch of css.replace(/\/\*[\s\S]*?\*\//g, '')) {
    if (ch === '{') {
      const head = buffer.trim();
      if (head.startsWith('@')) { out.push(`${head} {`); if (/^@(-webkit-)?keyframes/.test(head)) inKeyframes = depth + 1; }
      else out.push(`${inKeyframes ? head : prefix(head)} {`);
      depth++; buffer = '';
    } else if (ch === '}') {
      if (buffer.trim()) out.push(buffer.trim());
      out.push('}');
      depth--; buffer = '';
      if (inKeyframes && depth < inKeyframes) inKeyframes = false;
    } else if (ch === ';' && depth > 0) { out.push(buffer.trim() + ';'); buffer = ''; }
    else buffer += ch;
  }
  return out.join('\n');
}
