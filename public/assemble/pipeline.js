// Making a manual: photos (F13 redraws the photo as named parts; Gemini line art → per-part vectors as a fallback) or
// words (F13 named parts), then Gemini plans the assembly. Each function reports progress through addStep and returns the finished manual, or throws.
import { api, vectorizeParts, f13Groups, f13PhotoGroups, geometry } from '../engine.js';
import { cleanPartNames, assembleManual } from './assembly-plan.js';
import { piecesToGroups } from './iso.js';
import { geometricManual } from './precise.js';

const drawingStyle = (variant) => `IKEA-style assembly instruction drawing, isometric 3/4 view, simple clean outlines${variant ? `, alternative design ${variant}` : ''}`;
const photosLabel = (count) => (count > 1 ? `all ${count} photos` : 'the photo');

export async function manualFromText(description, addStep, variant = 0) {
  const plan = await tracked(addStep('Gemini lists the parts'), () => api('/api/vision/plan', { description }), (p) => `${p.parts.length} parts`);
  const [groups, research] = await Promise.all([f13Groups(plan, addStep, { style: drawingStyle(variant) }), lookUpOnline(plan.object, addStep)]);
  return planManual({ plan, groups, addStep, origin: { description, variant, research, sub: `${groups.length} parts drawn by F13 Espresso as named vectors` } });
}

export async function manualFromPhotos(urls, notes, addStep) {
  const [photo, ...extras] = urls;
  const describing = describePhotos(photo, extras, notes, addStep);
  const researching = describing.then((p) => lookUpOnline(p.product || p.object, addStep), () => null);
  const piecing = Promise.all([describing, researching]).then(([p, r]) => (isKnownFurniture(p) ? listPieces(photo, p, notes, r, addStep) : null), () => null);
  const [plan, f13, research, pieces] = await Promise.all([describing, drawPhotoWithF13(photo, addStep), researching, piecing]);
  const from = `From ${urls.length > 1 ? `${urls.length} photos` : 'your photo'}${notes ? ' and your notes' : ''}`;
  const art = f13 ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(f13.svg)}` : null;
  const common = { photo, context: notes, extras, research };
  if (pieces) {
    const sub = `${from} · ${pieces.length} real pieces in 3D${f13 ? ' · F13 Espresso drew your photo' : ''}`;
    return planManual({ plan, groups: piecesToGroups(pieces), addStep, origin: { ...common, art, pieces, coverGroups: f13?.groups, sub } });
  }
  if (f13) return planManual({ plan, groups: f13.groups, addStep, origin: { ...common, art, sub: `${from} · ${f13.groups.length} parts drawn by F13 Espresso as named vectors` } });
  const lineArt = await redrawWithGemini(photo, addStep);
  const found = await locateParts(lineArt, plan.parts, addStep);
  const groups = await tracked(addStep('Turning every part into its own vector drawing'), () => vectorizeParts(lineArt, found), (g) => `${g.length} parts`);
  return planManual({ plan, groups, addStep, origin: { ...common, art: lineArt, sub: `${from} · parts found by Gemini vision · vectorised in the browser` } });
}

// Real furniture (a type from the knowledge base) gets its physical pieces in 3D; anything else stays F13's drawing.
const isKnownFurniture = (plan) => Boolean(plan.category) && plan.category !== 'other';
const MIN_PIECES = 3;

async function listPieces(photo, plan, notes, research, addStep) {
  const step = addStep('Gemini lists the real pieces in the box, with sizes, in 3D');
  try {
    const { pieces = [] } = await api('/api/manual/pieces', { object: plan.object, category: plan.category, image: photo, context: notes, research: research?.summary || '' });
    if (pieces.length < MIN_PIECES) { step.fail(); return null; }
    step.done(`${pieces.length} pieces`);
    return pieces;
  } catch {
    step.fail();
    return null;
  }
}

// Another assembly plan for the same drawing (photo manuals keep their parts on regenerate).
export function replanManual(manual, addStep) {
  const { plan, groups, photo, art, sub, context, extras, research, pieces, coverGroups } = manual;
  return planManual({ plan, groups, addStep, origin: { photo, art, sub, context, extras, research, pieces, coverGroups, variant: (manual.variant || 0) + 1 } });
}

async function tracked(step, work, describe = () => undefined) {
  try {
    const result = await work();
    step.done(describe(result));
    return result;
  } catch (error) { step.fail(); throw error; }
}

// Gemini reads the photos and notes: the object, its pieces and the furniture type the plan should follow.
function describePhotos(photo, extras, notes, addStep) {
  const step = addStep(`Gemini looks at ${photosLabel(extras.length + 1)}${notes ? ' and your notes' : ''}: object and parts`);
  return tracked(step, () => api('/api/vision/describe', { image: photo, extras, context: notes }), (p) => `${p.parts.length} parts`);
}

// F13 Espresso redraws the main photo as named vector parts; null (with the step marked failed) means: use Gemini.
async function drawPhotoWithF13(photo, addStep) {
  const step = addStep('F13 Espresso redraws your photo, every piece a separate named vector part');
  try {
    const result = await f13PhotoGroups(photo);
    if (result) step.done(`${result.groups.length} parts`); else step.fail();
    return result;
  } catch {
    step.fail();
    return null;
  }
}

// Tavily looks the product up online; what it finds is context for the planner. Optional: null when nothing is found.
async function lookUpOnline(subject, addStep) {
  const step = addStep('Tavily looks the product up online: assembly instructions and hardware');
  try {
    const research = await api('/api/research', { subject: String(subject).slice(0, 200) });
    if (research.summary) step.done(`${research.sources.length} sources`); else step.fail();
    return research.summary ? research : null;
  } catch {
    step.fail();
    return null;
  }
}

function redrawWithGemini(photo, addStep) {
  return tracked(addStep('Gemini redraws it as a manual-style line drawing'), async () => (await api('/api/vision/lineart', { image: photo })).image);
}

// Optional: without part positions every black pixel still becomes part of the drawing.
async function locateParts(art, parts, addStep) {
  const step = addStep('Gemini vision finds each part on the drawing');
  try {
    const found = (await api('/api/vision/locate', { image: art, parts })).parts || [];
    step.done(`${found.length} found`);
    return found;
  } catch {
    step.fail();
    return [];
  }
}

async function planManual({ plan, groups, addStep, origin }) {
  cleanPartNames(plan, groups);
  geometry(groups);
  if (origin.coverGroups) geometry(origin.coverGroups);
  const given = Object.entries(origin).filter(([, value]) => value !== undefined);
  const fullOrigin = { description: null, variant: 0, context: '', extras: [], research: null, ...Object.fromEntries(given) };
  const assembly = await planAssembly(plan, groups, fullOrigin, addStep);
  const planned = assembleManual({ plan, groups, assembly, origin: fullOrigin });
  const manual = fullOrigin.pieces ? geometricManual(planned) : planned;
  return { ...manual, title: productModelName(plan.product) || manual.title };
}

const BRANDS = /^(ikea|jysk|sauder|wayfair)$/i;
// A recognised product keeps its real name ("IKEA KALLAX shelf" → KALLAX); otherwise the manual gets an invented one.
export function productModelName(product) {
  const words = String(product || '').replace(/[^\p{L}\p{N}\s-]/gu, ' ').split(/\s+/).filter(Boolean);
  const afterBrand = words.findIndex((w) => BRANDS.test(w)) + 1;
  const shouted = words.find((w) => w.length >= 3 && w === w.toUpperCase() && /\p{L}/u.test(w) && !BRANDS.test(w));
  const candidate = shouted || (afterBrand > 0 ? words[afterBrand] : null);
  return candidate && /^\p{L}{3,}$/u.test(candidate) ? candidate.toUpperCase() : null;
}

// Optional too: without a plan the parts go in one by one, biggest first.
const MAX_CONTEXT = 1500;
// The person's notes come first and win; what Tavily found online follows as a hint.
function plannerContext(notes, research) {
  const found = research?.summary ? `Found online for a similar product (a hint, may not match exactly): ${research.summary}` : '';
  return [notes, found].filter(Boolean).join('\n\n').slice(0, MAX_CONTEXT);
}

async function planAssembly(plan, groups, { variant, context, research }, addStep) {
  const step = addStep('Gemini plans the assembly order, inventory and hardware');
  try {
    const assembly = await api('/api/manual/assembly', { object: plan.object, parts: groups.map((g) => g.name), category: plan.category, variant, context: plannerContext(context, research) });
    step.done(`${assembly.steps?.length || 0} steps${assembly.category ? ` · matched “${assembly.category}”` : ''}`);
    return assembly;
  } catch {
    step.fail();
    return {};
  }
}
