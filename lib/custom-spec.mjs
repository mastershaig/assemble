// Our own path for anything the catalog does not cover: the pieces Gemini saw in the photo (cm) and the steps our
// joinery derives from their geometry become a 'custom' spec (mm), which the same plan builder turns into a guide.
import { geometricSteps } from '../public/assemble/joinery.js';
import { buildPlan } from './vendor/planner.mjs';
import { kbEntry } from './kb.mjs';
import { canon, canonTool } from './hardware.mjs';

const HW_KIND = { dowel: 'dowel', 'cam lock': 'cam', 'cam lock bolt': 'camScrew', screw: 'screw', nail: 'nail', 'shelf pin': 'pin', hinge: 'hinge', 'drawer runner': 'runner', bolt: 'bolt', 'wall bracket': 'bracket', foot: 'glide', handle: 'handle' };
const TOOL = { dowel: 'hammer', nail: 'hammer', cam: 'screwdriver', camScrew: 'screwdriver', screw: 'screwdriver', hinge: 'screwdriver', runner: 'screwdriver', bolt: 'allen', nut: 'allen', bracket: 'screwdriver' };
const MM = 10;
const THIN_CM = 1;

const materialOf = (piece) => {
  if (Math.min(...piece.size) < THIN_CM) return 'fiber';
  if (piece.shape === 'cylinder' || /leg|rail|slat|stretcher|apron/i.test(piece.part)) return 'wood';
  return 'board';
};

function customPart(piece, k) {
  const size = piece.shape === 'cylinder' ? [piece.size[0] * 2, piece.size[1], piece.size[0] * 2] : piece.size;
  return {
    id: `P${k + 1}`, name: piece.part, size: size.map((v) => Math.round(v * MM * 10) / 10), pos: piece.pos.map((v) => Math.round(v * MM * 10) / 10),
    shape: piece.shape === 'cylinder' ? 'cyl' : 'box', material: materialOf(piece),
    ...(piece.rot?.some((angle) => angle) ? { rot: piece.rot.map((degrees) => (degrees * Math.PI) / 180) } : {}), // splayed legs tilt too
  };
}

const plural = (name, n) => (n > 1 && !name.endsWith('s') ? `${name}s` : name);

function stepTitle(step, parts) {
  const names = [...new Set(step.pieces.map((i) => parts[i].name))];
  const fits = step.hardware.map((h) => `${h.count} ${plural(h.type, h.count)}`).join(' and ');
  if (step.kind === 'dowels') return `Tap in the ${fits}`.slice(0, 60);
  if (step.kind === 'lock') return `Turn the ${fits} to lock`.slice(0, 60);
  if (!names.length) return `Fit the ${fits}`.slice(0, 60);
  return `Add the ${names.join(' and ')}`.slice(0, 60);
}

function customStep(step, parts, first) {
  const fix = step.hardware.map((h) => ({ kind: HW_KIND[h.type], count: h.count })).filter((f) => f.kind);
  const tools = [...new Set(fix.map((f) => TOOL[f.kind]).filter(Boolean))];
  return {
    title: first ? `Lay the ${parts[step.pieces[0]].name} on a soft surface`.slice(0, 60) : stepTitle(step, parts),
    add: step.pieces.map((i) => parts[i].id),
    ...(fix.length ? { fix } : {}),
    ...(tools.length ? { tools } : {}),
    ...(first ? { warnings: ['floor'] } : {}),
  };
}

function overallSize(pieces) {
  const lo = [0, 1, 2].map((k) => Math.min(...pieces.map((p) => p.pos[k] - (p.shape === 'cylinder' ? (k === 1 ? p.size[1] : p.size[0] * 2) : p.size[k]) / 2)));
  const hi = [0, 1, 2].map((k) => Math.max(...pieces.map((p) => p.pos[k] + (p.shape === 'cylinder' ? (k === 1 ? p.size[1] : p.size[0] * 2) : p.size[k]) / 2)));
  return { w: Math.round(hi[0] - lo[0]), h: Math.round(hi[1] - lo[1]), d: Math.round(hi[2] - lo[2]) };
}

// Like real manuals (and the planner's own furniture types): a free-standing unit this tall can tip over, so the last
// step fixes it to the wall. Seats, beds and tables are low or stand on their own and are left out. A type whose real
// manuals anchor it (the knowledge base) is anchored whatever its height.
const ANCHOR_FROM_CM = 90;
const NEVER_ANCHORED = /\b(bed|sofa|couch|chair|stool|bench|table|desk|seat|ottoman|crib|cot)\b/i;
const needsAnchoring = (size, name, category) => size.h >= ANCHOR_FROM_CM && !NEVER_ANCHORED.test(`${name} ${category}`);
const ANCHOR_STEP = { title: 'Fix it to the wall so it cannot tip over', add: [], fix: [{ kind: 'bracket', count: 2 }], wall: true, tools: ['drill', 'screwdriver', 'pencil'] };

// The joints decide where fittings go; the furniture type's real manuals (the knowledge base, learned from the TRAIN half
// of the benchmark) decide which fittings and tools this kind of product actually ships with.
const FILLED = [['bolt', 'bolt'], ['nut', 'nut'], ['washer', 'washer'], ['cam lock', 'cam'], ['cam lock bolt', 'camScrew'], ['bracket', 'angle'], ['screw', 'screw'], ['dowel', 'dowel']];
const TOOL_ID = { 'allen key': 'allen', screwdriver: 'screwdriver', hammer: 'hammer', drill: 'drill', wrench: 'wrench' };
function completeFromType(steps, type, parts) {
  if (!type) return steps;
  const ships = new Set(type.hardware.map((h) => canon(h.type)));
  const countOf = (kind) => type.hardware.filter((h) => canon(h.type) === kind).reduce((n, h) => n + (+h.count || 0), 0);
  const usesHammer = (type.tools || []).some((t) => canonTool(t) === 'hammer');
  const isFrame = (step) => step.add.some((id) => /leg|rail|slat|frame|stretcher|apron|post|bar|beam/i.test(parts.find((p) => p.id === id)?.name || ''));
  const out = steps.map((step) => {
    let fix = [...(step.fix || [])];
    // Cam locks pull on a cam bolt screwed into the other board.
    if (ships.has('cam lock bolt')) for (const f of fix.filter((x) => x.kind === 'cam')) if (!fix.some((x) => x.kind === 'camScrew')) fix.push({ kind: 'camScrew', count: f.count });
    // Frames this type bolts together get bolts (with nuts and washers when its manuals list them), not wood screws.
    if (ships.has('bolt') && isFrame(step)) fix = fix.flatMap((f) => (f.kind !== 'screw' ? [f] : [{ kind: 'bolt', count: f.count }, ...(ships.has('nut') ? [{ kind: 'nut', count: f.count }] : []), ...(ships.has('washer') ? [{ kind: 'washer', count: f.count }] : [])]));
    // Thin backs: this type's manuals fix them with screws, not nails.
    if (!ships.has('nail')) fix = fix.map((f) => (f.kind === 'nail' ? { kind: 'screw', count: f.count } : f));
    // A type that never uses dowels (a metal bed, a frame table) is fixed with its own bolts or screws; no cam locks.
    if (!ships.has('dowel')) fix = fix.map((f) => (f.kind === 'dowel' ? { kind: ships.has('bolt') ? 'bolt' : 'screw', count: f.count } : f));
    if (!ships.has('cam lock')) fix = fix.filter((f) => f.kind !== 'cam' && f.kind !== 'camScrew');
    // Dowels go in by hand unless this type's manuals show a hammer; nails always need one.
    const hammer = fix.some((f) => f.kind === 'nail') || (usesHammer && fix.some((f) => f.kind === 'dowel'));
    const tools = [...new Set([...(step.tools || []), ...fix.map((f) => TOOL[f.kind]).filter(Boolean)])].filter((t) => t !== 'hammer' || hammer);
    return { ...step, ...(fix.length ? { fix } : {}), ...(tools.length ? { tools } : {}) };
  });
  // Structural fittings this type ships but the joints did not call for go into the first joining step, as many as
  // its manuals usually list.
  const used = new Set(out.flatMap((step) => (step.fix || []).map((f) => f.kind)));
  const joining = out.find((step, n) => n > 0 && step.add.length) || out[0];
  for (const [kb, kind] of FILLED) if (ships.has(kb) && !used.has(kind) && countOf(kb) > 0) {
    joining.fix = [...(joining.fix || []), { kind, count: countOf(kb) }];
    joining.tools = [...new Set([...(joining.tools || []), ...(TOOL[kind] ? [TOOL[kind]] : [])])];
  }
  // Feet and cover caps go on last.
  const finish = [];
  if (ships.has('foot')) finish.push({ kind: 'foot', count: countOf('foot') || 4 });
  if (ships.has('plug')) finish.push({ kind: 'cap', count: countOf('plug') || 8 });
  if (finish.length) out.splice(out.findIndex((s) => s.wall) >= 0 ? out.findIndex((s) => s.wall) : out.length, 0, { title: 'Fit the feet and cover the screw heads'.slice(0, 60), add: [], fix: finish });
  // Tools this type ships with (the allen key) join the first step that fixes anything.
  const wanted = (type.tools || []).map((t) => TOOL_ID[canonTool(t)]).filter(Boolean);
  const first = out.find((s) => s.fix?.length);
  if (first) first.tools = [...new Set([...(first.tools || []), ...wanted.filter((t) => !out.some((s) => s.tools?.includes(t)))])];
  return out;
}

// Legs sit fully under what they hold up. Sizes read off a photo or changed by chat often leave a leg straddling an
// edge (a quarter of its top under the rail, the rest under nothing): each straight leg standing on the floor is moved
// so its top lies inside the part above it that it already overlaps most. Parts in millimetres; turned (splayed) legs stay.
const SEAT_GAP = 10; // mm: a part this close above a leg's top rests on it
export function seatLegs(parts) {
  const box = (p) => {
    const size = p.size.map(Math.abs);
    return { lo: p.pos.map((v, k) => v - size[k] / 2), hi: p.pos.map((v, k) => v + size[k] / 2), size };
  };
  const overlap = (a, b, k) => Math.max(0, Math.min(a.hi[k], b.hi[k]) - Math.max(a.lo[k], b.lo[k]));
  return parts.map((leg) => {
    const b = box(leg);
    const standing = b.lo[1] <= SEAT_GAP && b.size[1] > 2 * Math.max(b.size[0], b.size[2]) && !leg.rot?.some((r) => r);
    if (!standing) return leg;
    const above = parts.filter((p) => p !== leg).map((p) => ({ p, b: box(p) }))
      .filter(({ b: o }) => Math.abs(o.lo[1] - b.hi[1]) <= SEAT_GAP && o.size[0] >= b.size[0] && o.size[2] >= b.size[2])
      .map((o) => ({ ...o, area: overlap(b, o.b, 0) * overlap(b, o.b, 2) }))
      .filter((o) => o.area > 0)
      .sort((x, y) => y.area - x.area);
    if (!above.length) return leg;
    const host = above[0].b;
    const clamp = (k) => Math.min(host.hi[k] - b.size[k] / 2, Math.max(host.lo[k] + b.size[k] / 2, leg.pos[k]));
    const pos = [clamp(0), leg.pos[1], clamp(2)].map((v) => Math.round(v * 10) / 10);
    return pos[0] === leg.pos[0] && pos[2] === leg.pos[2] ? leg : { ...leg, pos };
  });
}

// { name, variant, category, type (the furniture type, for its fittings), archetype (closest kind, a backup), pieces (cm) }
// → a validated custom spec, or null.
export function customSpecFromPieces({ name, variant = '', category = 'Furniture', type = null, archetype = 'cabinet', pieces }) {
  if (!Array.isArray(pieces) || pieces.length < 2) return null;
  const parts = seatLegs(pieces.map(customPart));
  const size = overallSize(pieces);
  const joined = geometricSteps(pieces).map((step, n) => customStep(step, parts, n === 0));
  const kind = kbEntry(type);
  const anchoredByType = (kind?.notes || []).some((note) => /anchor|wall/i.test(note));
  if (needsAnchoring(size, name, category) || anchoredByType) joined.push(ANCHOR_STEP);
  const steps = completeFromType(joined, kind, parts);
  const spec = {
    name: String(name || 'ASSEMBLE').toUpperCase().slice(0, 40), variant, category, archetype: 'custom', size,
    minutes: Math.max(10, steps.length * 4), people: 1, difficulty: steps.length > 15 ? 3 : 2, source: 'scan', custom: { parts, steps },
  };
  try {
    const plan = buildPlan(spec);
    return plan.parts.length && plan.steps.length ? spec : null;
  } catch {
    return null;
  }
}
