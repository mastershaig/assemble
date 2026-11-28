// A manual drawn from the real pieces takes its steps from their geometry (joinery.js): the order, the fittings of every
// joint, the tool and where each fitting goes. Gemini's plan still names the product and adds people and safety notes.
import { geometricSteps, validateSteps } from './joinery.js';

const TOOL_FOR = { 'cam lock': 'screwdriver', screw: 'screwdriver', hinge: 'screwdriver', 'drawer runner': 'screwdriver', nail: 'hammer', bolt: 'allen key' };
const MAX_HARDWARE_KINDS = 8;

const plural = (name, count) => (count > 1 && !name.endsWith('s') ? `${name}s` : name);
const listFittings = (items) => items.map((item) => `${item.count} ${plural(item.type, item.count)}`).join(' and ');

function toolFor(hardware) {
  const tools = hardware.map((item) => TOOL_FOR[item.type]).filter(Boolean);
  return tools.includes('hammer') ? 'hammer' : tools[0] || 'none';
}

function caption(names, hardware, first, kind) {
  if (kind === 'dowels') return `Push the ${listFittings(hardware)} into the holes.`;
  if (kind === 'lock') return `Turn the ${listFittings(hardware)} clockwise until they lock.`;
  const what = [...new Set(names)].map((name) => `the ${plural(name, names.filter((n) => n === name).length)}`).join(' and ');
  if (first) return `Lay ${what} on a soft surface.`;
  return hardware.length ? `Attach ${what} with ${listFittings(hardware)}.` : `Put ${what} in place.`;
}

function totals(steps) {
  const byType = new Map();
  for (const item of steps.flatMap((step) => step.hardware)) {
    const key = `${item.type}|${item.size}`;
    byType.set(key, { ...item, count: (byType.get(key)?.count || 0) + item.count });
  }
  return [...byType.values()].sort((a, b) => b.count - a.count).slice(0, MAX_HARDWARE_KINDS);
}

// Identical pieces are drawn separately but listed once with their count.
function pieceCounts(groups) {
  const first = new Map();
  return groups.map((group, i) => {
    const name = group.name.toLowerCase();
    if (first.has(name)) return 0;
    first.set(name, i);
    return groups.filter((g) => g.name.toLowerCase() === name).length;
  });
}

export function geometricManual(manual) {
  const { pieces, groups } = manual;
  const groupOf = new Map(groups.map((group, i) => [group.piece, i]));
  const planned = geometricSteps(pieces);
  const check = validateSteps(pieces, planned);
  const steps = planned.map((step, n) => {
    const add = step.pieces.map((p) => groupOf.get(pieces[p])).filter((i) => i !== undefined);
    return { add, kind: step.kind || undefined, hardware: step.hardware, tool: toolFor(step.hardware), say: caption(add.map((i) => groups[i].name), step.hardware, n === 0, step.kind), callouts: step.callouts };
  });
  const hardware = totals(steps);
  const tools = [...new Set(steps.map((step) => step.tool).filter((tool) => tool !== 'none'))];
  return { ...manual, steps, hardware, tools: tools.length ? tools : manual.tools, counts: pieceCounts(groups), check: { attached: check.checked - check.failed.length, of: check.checked } };
}
