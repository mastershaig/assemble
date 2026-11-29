// Our own path for anything the catalog does not cover: the pieces Gemini saw in the photo (cm) and the steps our
// joinery derives from their geometry become a 'custom' spec (mm), which the same plan builder turns into a guide.
import { geometricSteps } from '../public/assemble/joinery.js';
import { buildPlan } from './vendor/planner.mjs';

const HW_KIND = { dowel: 'dowel', 'cam lock': 'cam', 'cam lock bolt': 'camScrew', screw: 'screw', nail: 'nail', 'shelf pin': 'pin', hinge: 'hinge', 'drawer runner': 'runner', bolt: 'bolt', 'wall bracket': 'bracket', foot: 'glide', handle: 'handle' };
const TOOL = { dowel: 'hammer', nail: 'hammer', cam: 'screwdriver', screw: 'screwdriver', hinge: 'screwdriver', runner: 'screwdriver', bolt: 'allen', bracket: 'screwdriver' };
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

// { name, variant, category, archetype (closest kind, a backup), pieces (cm) } → a validated custom spec, or null.
export function customSpecFromPieces({ name, variant = '', category = 'Furniture', archetype = 'cabinet', pieces }) {
  if (!Array.isArray(pieces) || pieces.length < 2) return null;
  const parts = pieces.map(customPart);
  const steps = geometricSteps(pieces).map((step, n) => customStep(step, parts, n === 0));
  const spec = {
    name: String(name || 'ASSEMBLE').toUpperCase().slice(0, 40), variant, category, archetype: 'custom', size: overallSize(pieces),
    minutes: Math.max(10, steps.length * 4), people: 1, difficulty: steps.length > 15 ? 3 : 2, source: 'scan', custom: { parts, steps },
  };
  try {
    const plan = buildPlan(spec);
    return plan.parts.length && plan.steps.length ? spec : null;
  } catch {
    return null;
  }
}
