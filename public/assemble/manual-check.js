// Shape and size limits for a saved manual. Saved guides are shared by link, so the server checks every manual before
// it is stored and the page checks it again when it is opened (older files included): a crafted guide cannot fill the
// disk, freeze the viewer's tab with thousands of steps or parts, or crash it with values of the wrong type.
// Pure module (no DOM), used by lib/routes.mjs and public/assemble/examples.js.

export const MANUAL_LIMITS = {
  chars: 4_000_000, // the largest real guide is under 1 MB
  depth: 12,
  title: 200,
  steps: 150,
  stepParts: 100,
  groups: 150,
  polys: 3000,
  points: 10_000, // per polygon
  totalPoints: 400_000,
  pieces: 60,
  partArt: 40,
  partArtChars: 200_000,
  specChars: 400 * 1024,
  image: 3_600_000,
  name: 200,
};
const L = MANUAL_LIMITS;

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isList = (v, max) => Array.isArray(v) && v.length <= max;
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);
const isNumbers = (v, min, max) => Array.isArray(v) && v.length >= min && v.length <= max && v.every(isNumber);
const isName = (v) => typeof v === 'string' && v.length <= L.name;

function depthOf(value, limit, depth = 0) {
  if (depth > limit || !value || typeof value !== 'object') return depth;
  let deepest = depth;
  for (const child of Object.values(value)) {
    deepest = Math.max(deepest, depthOf(child, limit, depth + 1));
    if (deepest > limit) break;
  }
  return deepest;
}

function groupsProblem(groups, label, budget) {
  if (groups === undefined || groups === null) return null;
  if (!isList(groups, L.groups)) return `too many ${label}`;
  for (const g of groups) {
    if (!isObject(g) || !isName(g.name)) return `a ${label} entry has no name`;
    if (g.polys === undefined) continue;
    if (!isList(g.polys, L.polys)) return `a ${label} entry has too many shapes`;
    for (const poly of g.polys) {
      if (!isList(poly, L.points)) return `a ${label} shape has too many points`;
      budget.points += poly.length;
      if (budget.points > L.totalPoints) return 'the drawing has too many points';
      if (!poly.every((p) => isNumbers(p, 2, 2))) return `a ${label} shape has bad points`;
    }
  }
  return null;
}

// The problem with a manual, or null when it is fine. text is its JSON (when already serialized).
export function manualProblem(manual, text = null) {
  if (!isObject(manual)) return 'not a manual';
  const size = (text ?? JSON.stringify(manual)).length;
  if (size > L.chars) return 'the guide is too large';
  if (depthOf(manual, L.depth) > L.depth) return 'the guide is nested too deeply';
  if (typeof manual.title !== 'string' || !manual.title || manual.title.length > L.title) return 'the guide has no title';
  for (const key of ['photo', 'art']) if (manual[key] != null && (typeof manual[key] !== 'string' || manual[key].length > L.image)) return `bad ${key}`;
  if (manual.steps !== undefined) {
    if (!isList(manual.steps, L.steps)) return 'too many steps';
    if (!manual.steps.every((s) => isObject(s) && (s.add === undefined || isList(s.add, L.stepParts)))) return 'a step has the wrong shape';
  }
  const budget = { points: 0 };
  const groups = groupsProblem(manual.groups, 'part', budget) || groupsProblem(manual.coverGroups, 'cover part', budget);
  if (groups) return groups;
  if (manual.pieces != null) {
    if (!isList(manual.pieces, L.pieces)) return 'too many pieces';
    if (!manual.pieces.every((p) => isObject(p) && isName(p.part) && isNumbers(p.size, 2, 3) && isNumbers(p.pos, 3, 3) && (p.rot === undefined || isNumbers(p.rot, 3, 3)))) return 'a piece has the wrong shape';
  }
  if (manual.partArt != null) {
    if (!isObject(manual.partArt)) return 'bad part drawings';
    const art = Object.entries(manual.partArt);
    if (art.length > L.partArt) return 'too many part drawings';
    if (!art.every(([name, svg]) => isName(name) && typeof svg === 'string' && svg.length <= L.partArtChars)) return 'a part drawing is too large';
  }
  if (manual.spec != null) {
    if (!isObject(manual.spec) || JSON.stringify(manual.spec).length > L.specChars) return 'bad product spec';
    const { custom } = manual.spec;
    if (custom != null && (!isObject(custom) || !isList(custom.parts ?? [], L.pieces) || !isList(custom.steps ?? [], L.steps))) return 'the product spec has too many parts or steps';
  }
  return null;
}
