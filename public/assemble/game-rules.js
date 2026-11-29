// "Build it yourself": the rules of the drag-to-assemble game. Pure functions (no DOM), so they run in Node tests.
// Parts are the manual's vector groups after geometry() (bounding box bx0..by1, centre cx/cy, in mm).

export const SNAP_TOLERANCE = 0.06; // of the drawing size
export const MAX_ROTATION = 15; // degrees, either way
export const MAX_PLAYABLE = 16; // more parts than this: the smallest ones start in place
const MIN_PLAYABLE_SIZE = 0.035; // parts smaller than this (of the drawing size) start in place
const POINTS = { part: 100, inOrder: 50, hint: -25, miss: -5, perSecond: -1 };
const MARGIN = 0.75; // tray width each side, of the drawing size

export function drawingBounds(groups) {
  const x0 = Math.min(...groups.map((g) => g.bx0)), y0 = Math.min(...groups.map((g) => g.by0));
  const x1 = Math.max(...groups.map((g) => g.bx1)), y1 = Math.max(...groups.map((g) => g.by1));
  return { x0, y0, x1, y1, size: Math.max(x1 - x0, y1 - y0) };
}

// The play area: the target in the middle, a tray of loose parts on both sides.
export function stageBox(bounds) {
  const margin = bounds.size * MARGIN, pad = bounds.size * 0.08;
  return { x: bounds.x0 - margin, y: bounds.y0 - pad, w: bounds.x1 - bounds.x0 + 2 * margin, h: bounds.y1 - bounds.y0 + 2 * pad };
}

const partSize = (g) => Math.max(g.bx1 - g.bx0, g.by1 - g.by0);

// Which parts the player places; tiny specks (and the smallest beyond MAX_PLAYABLE) start in place.
export function playableParts(groups, bounds) {
  const bigEnough = groups.map((g, i) => i).filter((i) => partSize(groups[i]) >= bounds.size * MIN_PLAYABLE_SIZE);
  return bigEnough.sort((a, b) => groups[b].area - groups[a].area).slice(0, MAX_PLAYABLE).sort((a, b) => a - b);
}

// Loose parts sit in two trays left and right of the target, spread top to bottom, slightly turned.
export function scatter(groups, parts, bounds, random = Math.random) {
  const box = stageBox(bounds), trayWidth = bounds.size * MARGIN;
  const loose = {};
  parts.forEach((i, k) => {
    const left = k % 2 === 0, row = Math.floor(k / 2), rows = Math.ceil(parts.length / 2);
    const x = left ? box.x + trayWidth * (0.3 + 0.4 * random()) : box.x + box.w - trayWidth * (0.3 + 0.4 * random());
    const y = box.y + box.h * ((row + 0.5) / rows) + (random() - 0.5) * box.h * 0.08;
    loose[i] = { dx: x - groups[i].cx, dy: y - groups[i].cy, rotate: (random() * 2 - 1) * MAX_ROTATION };
  });
  return loose;
}

const sameName = (a, b) => String(a.name ?? '').toLowerCase() === String(b.name ?? '').toLowerCase();

// The free target nearest to where the part was dropped, within the snap tolerance; identical parts are
// interchangeable. -1 when nothing is close enough.
export function snapTarget(groups, part, at, filled, bounds) {
  let best = -1, bestDistance = bounds.size * SNAP_TOLERANCE;
  groups.forEach((target, j) => {
    if (filled.has(j) || !sameName(target, groups[part])) return;
    const distance = Math.hypot(at.x - target.cx, at.y - target.cy);
    if (distance <= bestDistance) { best = j; bestDistance = distance; }
  });
  return best;
}

// Step number (1-based) of every part, from the manual's steps; parts in no step count as the last step.
export function stepOfParts(groups, steps) {
  const stepOf = groups.map(() => steps.length || 1);
  steps.forEach((step, k) => (step.add || []).forEach((i) => { stepOf[i] = Math.min(stepOf[i], k + 1); }));
  return stepOf;
}

// The step the manual would do next: the earliest step that still has an empty target among the playable parts.
export function nextStep(stepOf, parts, filled) {
  const open = parts.filter((i) => !filled.has(i)).map((i) => stepOf[i]);
  return open.length ? Math.min(...open) : null;
}

// One empty target of the next step, for the hint.
export function hintTarget(stepOf, parts, filled) {
  const step = nextStep(stepOf, parts, filled);
  return step == null ? -1 : parts.find((i) => !filled.has(i) && stepOf[i] === step);
}

export function score({ placed, inOrder, hints, misses, seconds }) {
  const total = placed * POINTS.part + inOrder * POINTS.inOrder + hints * POINTS.hint + misses * POINTS.miss + Math.round(seconds) * POINTS.perSecond;
  return Math.max(0, total);
}

export const maxScore = (parts) => parts * (POINTS.part + POINTS.inOrder);

const RANKS = [
  [0.85, 'Flat-pack Grandmaster'],
  [0.65, 'Certified Allen Key Wielder'],
  [0.45, 'Allen key apprentice'],
  [0.25, 'Left with spare screws'],
  [0, 'Back to square one'],
];

export function rankFor(points, parts) {
  const share = parts ? points / maxScore(parts) : 0;
  return RANKS.find(([threshold]) => share >= threshold)[1];
}

export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
