// Chat and voice edits: Gemini answers a request with a list of typed edits, applied here to the manual.
// Pure functions (no DOM), so they run in Node tests.
import { isUsefulStep } from './assembly-plan.js';

const MAX_TITLE = 30, MAX_COUNT = 99, MAX_PEOPLE = 4;

const stepAt = (manual, number) => manual.steps[(+number || 0) - 1];
const sameName = (a, b) => a.toLowerCase() === String(b).toLowerCase();
const partsNamed = (manual, name) => manual.groups.map((_, i) => i).filter((i) => sameName(manual.groups[i].name, name));
const namesIn = (manual, step) => [...new Set(step.add.map((i) => manual.groups[i].name))];

const EDITS = {
  title(manual, { value }) { if (value) manual.title = String(value).toUpperCase().slice(0, MAX_TITLE); },
  say(manual, { step, value }) { const target = stepAt(manual, step); if (target) target.say = String(value || ''); },
  move(manual, { step, part }) {
    const target = stepAt(manual, step);
    if (!target) return;
    const moved = partsNamed(manual, part);
    for (const s of manual.steps) s.add = s.add.filter((i) => !moved.includes(i));
    target.add.push(...moved);
  },
  merge(manual, { step }) {
    if (!(+step > 1) || !stepAt(manual, step)) return;
    const [previous, merged] = [manual.steps[step - 2], manual.steps[step - 1]];
    previous.add.push(...merged.add);
    previous.hardware = [...(previous.hardware || []), ...(merged.hardware || [])];
    manual.steps.splice(step - 1, 1);
  },
  split(manual, { step }) {
    const target = stepAt(manual, step);
    if (!target || namesIn(manual, target).length < 2) return;
    const oneStepPerName = namesIn(manual, target).map((name, k) => ({ ...target, add: target.add.filter((i) => manual.groups[i].name === name), say: k === 0 ? target.say : `Add the ${name}.` }));
    manual.steps.splice(step - 1, 1, ...oneStepPerName);
  },
  swap(manual, { a, b }) {
    if (!stepAt(manual, a) || !stepAt(manual, b)) return;
    [manual.steps[a - 1], manual.steps[b - 1]] = [manual.steps[b - 1], manual.steps[a - 1]];
  },
  count(manual, { part, value }) { const [first] = partsNamed(manual, part); if (first !== undefined) manual.counts[first] = Math.max(0, Math.min(MAX_COUNT, +value || 0)); },
  hardware(manual, { value }) { if (Array.isArray(value)) manual.hardware = value.slice(0, 6); },
  step_hardware(manual, { step, value }) { const target = stepAt(manual, step); if (target && Array.isArray(value)) target.hardware = value.slice(0, 4); },
  tools(manual, { value }) { if (Array.isArray(value)) manual.tools = value.filter((t) => t && t !== 'none').slice(0, 3); },
  notes(manual, { value }) { if (Array.isArray(value)) manual.notes = value.slice(0, 4); },
  people(manual, { value }) { if (+value) manual.people = Math.min(MAX_PEOPLE, +value); },
};

export function applyEdits(manual, edits) {
  for (const edit of edits) if (Object.hasOwn(EDITS, edit.type)) EDITS[edit.type](manual, edit);
  manual.steps = manual.steps.filter(isUsefulStep);
}

// What Gemini sees of the manual when asked for a change.
export function manualSummary(manual) {
  const parts = manual.groups.map((g, i) => ({ name: g.name, count: manual.counts[i] })).filter((p, i, all) => all.findIndex((q) => q.name === p.name) === i);
  return {
    title: manual.title,
    object: manual.plan.object,
    parts,
    steps: manual.steps.map((step, k) => ({ step: k + 1, parts: namesIn(manual, step), hardware: step.hardware || [], tool: step.tool || 'none', say: step.say || '' })),
    hardware: manual.hardware,
    tools: manual.tools,
    notes: manual.notes,
    people: manual.people,
  };
}
