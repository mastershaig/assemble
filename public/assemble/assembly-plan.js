// Turns Gemini's assembly plan into a manual over our vector parts. Pure functions (no DOM), so they run in Node tests.
const COUNT_SUFFIX = /\s*[x×]\s*\d+\s*$/i;
const MAX_PART_COUNT = 24;
const MAX_HARDWARE = 6, MAX_TOOLS = 3, MAX_NOTES = 4;

// Names copied from the knowledge base can carry a count ("side panel x2"): keep the name clean.
export const stripCount = (name) => String(name).replace(COUNT_SUFFIX, '').trim();

export function cleanPartNames(plan, groups) {
  for (const group of groups) group.name = stripCount(group.name) || group.name;
  plan.parts = (plan.parts || []).map(stripCount);
}

// Finds the part a planned name refers to: exact name first, then either name containing the other. -1 if none.
export function partMatcher(groups) {
  const names = groups.map((g) => g.name.toLowerCase());
  return (name) => {
    const wanted = String(name).toLowerCase();
    const exact = names.indexOf(wanted);
    return exact >= 0 ? exact : names.findIndex((n) => n.includes(wanted) || wanted.includes(n));
  };
}

const indices = (list) => list.map((_, i) => i);

// A step brings parts, works with fittings (fit dowels, turn cam locks, anchor to the wall) or is a step the planner's
// rules added on purpose (kind: drawer sub-assembly, adjusting doors). Empty leftovers are dropped.
export const isUsefulStep = (step) => step.add.length > 0 || Boolean(step.kind) || (step.hardware || []).some((item) => +item.count > 0);

// Every part is assembled exactly once: parts the plan forgot go into the last step that brings parts; without a
// plan, biggest first.
export function assignPartsToSteps(plannedSteps, groups, indexOf) {
  const used = new Set();
  const claim = (i) => i >= 0 && !used.has(i) && used.add(i);
  const steps = (plannedSteps || []).map((step) => ({ ...step, add: (step.add || []).map(indexOf).filter(claim) })).filter(isUsefulStep);
  if (!steps.some((step) => step.add.length)) return largestFirst(groups).map((i) => ({ add: [i], hardware: [], tool: 'none' }));
  const forgotten = indices(groups).filter((i) => !used.has(i));
  steps.findLast((step) => step.add.length).add.push(...forgotten);
  return steps;
}

const largestFirst = (groups) => indices(groups).sort((a, b) => groups[b].area - groups[a].area);

function plannedCount(inventory, partIndex, indexOf) {
  const entry = (inventory || []).find((item) => indexOf(item.part) === partIndex);
  if (entry && +entry.count === 0) return 0;
  return Math.max(1, Math.min(MAX_PART_COUNT, +entry?.count || 1));
}

// Identical pieces are drawn separately (four legs) but listed once in the inventory with their count.
export function inventoryCounts(inventory, groups, indexOf) {
  const counts = groups.map((_, i) => plannedCount(inventory, i, indexOf));
  const firstByName = new Map();
  groups.forEach((group, i) => {
    const name = group.name.toLowerCase();
    if (!firstByName.has(name)) { firstByName.set(name, i); return; }
    const first = firstByName.get(name);
    counts[first] = Math.max(counts[first], counts[i] > 1 ? counts[i] : 0) || counts[first];
    counts[i] = 0;
  });
  return counts;
}

// origin: where the manual came from ({ photo, art, sub, description, variant, context, extras }).
export function assembleManual({ plan, groups, assembly, origin }) {
  const indexOf = partMatcher(groups);
  return {
    ...origin,
    plan,
    groups,
    steps: assignPartsToSteps(assembly.steps, groups, indexOf),
    title: (assembly.title || plan.object).toUpperCase(),
    counts: inventoryCounts(assembly.inventory, groups, indexOf),
    hardware: (assembly.hardware || []).slice(0, MAX_HARDWARE),
    tools: (assembly.tools || []).filter((tool) => tool && tool !== 'none').slice(0, MAX_TOOLS),
    people: assembly.people || 1,
    category: assembly.category,
    like: assembly.like,
    notes: (assembly.notes || []).map(String).slice(0, MAX_NOTES),
  };
}

export const kindsOfParts = (manual) => new Set(manual.groups.map((g) => g.name)).size;
