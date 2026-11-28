// Joinery and step rules applied after Gemini's assembly plan. Gemini picks the structure (which parts, in what
// order); these deterministic rules make the fittings consistent and the number of steps realistic, using a step
// model learned from real manuals (lib/rules-data.json, scripts/bench/learn-rules.mjs).
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { canon, isFitting } from './hardware.mjs';

const RULES_PATH = process.env.RULES_PATH || join(import.meta.dirname, 'rules-data.json');
export const RULES = await readFile(RULES_PATH, 'utf8').then(JSON.parse, () => null);

export function refineAssembly(plan, { rules = RULES } = {}) {
  if (!rules) return plan;
  const hardware = pairCamLocks(plan.hardware || []);
  const stepTarget = targetSteps(fittingTotal(hardware), rules.stepModel);
  const steps = calibrateSteps(plan.steps || [], stepTarget, { hardware, notes: plan.notes || [] });
  return { ...plan, hardware, steps, stepTarget };
}

// A cam lock always turns onto a cam lock bolt: both come in the same number.
export function pairCamLocks(hardware) {
  const locks = hardware.find((item) => canon(item.type) === 'cam lock');
  const bolts = hardware.find((item) => canon(item.type) === 'cam lock bolt');
  if (!locks && !bolts) return hardware;
  const count = Math.max(+locks?.count || 0, +bolts?.count || 0);
  const paired = hardware.map((item) => (item === locks || item === bolts ? { ...item, count } : item));
  if (!locks) paired.push({ type: 'cam lock', count });
  if (!bolts) paired.push({ type: 'cam lock bolt', count });
  return paired;
}

// Fittings only: screws, dowels, cam locks… (the allen key in the bag is a tool, unknown items do not count).
export function fittingTotal(hardware) {
  return (hardware || []).filter((item) => isFitting(canon(item.type))).reduce((sum, item) => sum + (Math.max(0, +item.count) || 0), 0);
}

// Real manuals: steps ≈ scale × (total fittings)^power (fitted on the train half).
export function targetSteps(total, { scale, power }) {
  return total > 0 ? Math.max(1, Math.round(scale * total ** power)) : 1;
}

const MAX_OVER_TARGET = 1.5; // a plan this much longer than the target is merged down
const PREP_FITTINGS = new Set(['dowel', 'cam lock bolt', 'shelf pin', 'drawer runner', 'hinge', 'foot', 'bracket']);
const PLURALS = { foot: 'feet', 'shelf pin': 'shelf pins' };
const plural = (type) => PLURALS[type] || `${type}s`;

// Grows a short plan the way real manuals are structured (fittings go into a piece in their own step, each piece
// is joined in its own step, wall anchoring is its own step) until it reaches the target; merges an overlong one.
export function calibrateSteps(steps, target, context) {
  let plan = steps.map((step) => ({ ...step, add: [...(step.add || [])], hardware: [...(step.hardware || [])] }));
  while (plan.length < target) {
    const grown = growOnce(plan, context);
    if (!grown) break;
    plan = grown;
  }
  while (plan.length > 1 && plan.length > Math.ceil(target * MAX_OVER_TARGET)) plan = mergeSmallestNeighbours(plan);
  return plan;
}

const GROWTH_RULES = [fitBeforeJoining, onePiecePerStep, oneFittingPerFitStep, turnCamLocksStep, drawerBoxSteps, adjustDoorsStep, wallAnchorStep, feetStep];

function growOnce(plan, context) {
  for (const rule of GROWTH_RULES) {
    const grown = rule(plan, context);
    if (grown) return grown;
  }
  return null;
}

const distinctNames = (step) => [...new Set(step.add)];
const isPrep = (item) => PREP_FITTINGS.has(canon(item.type));
const typeList = (items) => [...new Set(items.map((item) => plural(canon(item.type))))].join(' and ');
const replaceAt = (plan, k, ...steps) => [...plan.slice(0, k), ...steps, ...plan.slice(k + 1)];

// "Fit the dowels and cam lock bolts into the side panel", then "join it" with the remaining fittings.
function fitBeforeJoining(plan) {
  const k = plan.findIndex((step) => !step.fitted && step.add.length && step.hardware.some(isPrep) && step.hardware.some((item) => !isPrep(item)));
  if (k < 0) return null;
  const step = plan[k], [piece] = distinctNames(step);
  const prep = step.hardware.filter(isPrep), rest = step.hardware.filter((item) => !isPrep(item));
  const fit = { add: [piece], hardware: prep, tool: 'none', say: `Fit the ${typeList(prep)} into the ${piece}.`, fitted: true, kind: 'fit' };
  const join = { ...step, add: step.add.filter((name) => name !== piece), hardware: rest, fitted: true };
  if (!join.add.length) join.say = `Fix the ${piece} with the ${typeList(rest)}.`;
  return replaceAt(plan, k, fit, join);
}

// A step that brings several different pieces becomes one step per piece; the fittings stay with the last one.
function onePiecePerStep(plan) {
  const k = plan.findIndex((step) => distinctNames(step).length > 1);
  if (k < 0) return null;
  const step = plan[k], [piece] = distinctNames(step);
  const first = { add: step.add.filter((name) => name === piece), hardware: [], tool: 'none', say: `Place the ${piece}.` };
  return replaceAt(plan, k, first, { ...step, add: step.add.filter((name) => name !== piece) });
}

// A fit step with several kinds of fittings becomes one step per kind (dowels first, then cam lock bolts…).
function oneFittingPerFitStep(plan) {
  const k = plan.findIndex((step) => step.kind === 'fit' && new Set(step.hardware.map((item) => canon(item.type))).size > 1);
  if (k < 0) return null;
  const step = plan[k], [type] = new Set(step.hardware.map((item) => canon(item.type)));
  const [piece] = distinctNames(step);
  const first = step.hardware.filter((item) => canon(item.type) === type), rest = step.hardware.filter((item) => canon(item.type) !== type);
  return replaceAt(plan, k, { ...step, hardware: first, say: `Fit the ${typeList(first)} into the ${piece}.` }, { ...step, add: [], hardware: rest, say: `Fit the ${typeList(rest)}.` });
}

// Joining with cam locks, then turning them clockwise to lock, is shown as its own step in real manuals.
function turnCamLocksStep(plan) {
  const k = plan.findIndex((step) => step.kind !== 'lock' && step.add.length && step.hardware.some((item) => canon(item.type) === 'cam lock'));
  if (k < 0) return null;
  const step = plan[k];
  const locks = step.hardware.filter((item) => canon(item.type) === 'cam lock');
  const join = { ...step, hardware: step.hardware.filter((item) => canon(item.type) !== 'cam lock'), kind: 'lock' };
  return replaceAt(plan, k, join, { add: [], hardware: locks, tool: 'screwdriver', say: 'Turn the cam locks clockwise until they lock.', kind: 'lock' });
}

const isDrawer = (name) => /drawer/i.test(name) && !/unit|chest|runner/i.test(name);
const isDoor = (name) => /door/i.test(name);

// Each drawer box is put together (sides onto the front, bottom slid into the grooves) before it goes in.
function drawerBoxSteps(plan) {
  const k = plan.findIndex((step) => !step.drawerBox && step.add.some(isDrawer));
  if (k < 0) return null;
  const step = plan[k], drawer = step.add.find(isDrawer);
  const box = [
    { add: [], hardware: [], tool: 'none', say: `Join the sides of the ${drawer} to its front.`, kind: 'subassembly' },
    { add: [], hardware: [], tool: 'none', say: `Slide the bottom into the grooves of the ${drawer} and fix the back.`, kind: 'subassembly' },
  ];
  return [...plan.slice(0, k), ...box, { ...step, drawerBox: true, say: step.say || `Slide the ${drawer} in.` }, ...plan.slice(k + 1)];
}

function adjustDoorsStep(plan) {
  const k = plan.findIndex((step) => !step.adjusted && step.add.some(isDoor));
  if (k < 0) return null;
  const door = plan[k].add.find(isDoor);
  const adjust = { add: [], hardware: [], tool: 'screwdriver', say: `Adjust the hinges so the ${door} hangs straight with even gaps.`, kind: 'adjust' };
  return [...plan.slice(0, k), { ...plan[k], adjusted: true }, adjust, ...plan.slice(k + 1)];
}

const hasFitting = (plan, type) => plan.some((step) => step.hardware.some((item) => canon(item.type) === type));

function wallAnchorStep(plan, { hardware, notes }) {
  const anchored = notes.some((note) => /wall|anchor/i.test(note));
  if (!anchored || hasFitting(plan, 'wall bracket')) return null;
  const bracket = hardware.find((item) => canon(item.type) === 'wall bracket') || { type: 'wall bracket', count: 1 };
  return [...plan, { add: [], hardware: [bracket], tool: 'screwdriver', say: 'Fix the furniture to the wall with the wall bracket.', kind: 'anchor' }];
}

function feetStep(plan, { hardware }) {
  const feet = hardware.find((item) => canon(item.type) === 'foot');
  if (!feet || hasFitting(plan, 'foot') || !plan.length) return null;
  return [plan[0], { add: [], hardware: [feet], tool: 'none', say: 'Press the feet into the underside.', kind: 'feet' }, ...plan.slice(1)];
}

function mergeSmallestNeighbours(plan) {
  let best = 1, smallest = Infinity;
  for (let k = 1; k < plan.length; k++) {
    const size = plan[k - 1].add.length + plan[k].add.length;
    if (size < smallest) { smallest = size; best = k; }
  }
  const [a, b] = [plan[best - 1], plan[best]];
  return replaceAt(plan.slice(0, best), best - 1, { ...a, add: [...a.add, ...b.add], hardware: [...a.hardware, ...b.hardware] }).concat(plan.slice(best + 1));
}
