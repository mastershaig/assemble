// Making a manual: photos (F13 redraws the photo as named parts; Gemini line art → per-part vectors as a fallback) or
// words (F13 named parts), then Gemini plans the assembly. Each function reports progress through addStep and returns the finished manual, or throws.
import { api, load, vectorizeParts, f13Groups, f13PhotoGroups, geometry } from '../engine.js';
import { cleanPartNames, assembleManual } from './assembly-plan.js';
import { piecesToGroups } from './iso.js';
import { geometricManual } from './precise.js';

const drawingStyle = (variant) => `flat-pack assembly instruction drawing, isometric 3/4 view, simple clean outlines${variant ? `, alternative design ${variant}` : ''}`;
const photosLabel = (count) => (count > 1 ? `all ${count} photos` : 'the photo');

export async function manualFromText(description, addStep, variant = 0) {
  const guiding = planFromWords(description, addStep);
  const plan = await tracked(addStep('Gemini lists the parts'), () => api('/api/vision/plan', { description }), (p) => `${p.parts.length} parts`);
  const [groups, research, guide] = await Promise.all([f13Groups(plan, addStep, { style: drawingStyle(variant) }), lookUpOnline(plan.object, addStep), guiding]);
  return planManual({ plan, groups, addStep, origin: { description, variant, research, ...specOrigin(guide), sub: `${groups.length} parts drawn by F13 Espresso as named vectors` } });
}

export async function manualFromPhotos(urls, notes, addStep) {
  const [photo, ...extras] = urls;
  const describing = describePhotos(photo, extras, notes, addStep);
  // Everything after the description works on the main item alone: plants, pots and the room are cropped away.
  const mainItem = describing.then((p) => cropToMainItem(photo, p.box), () => photo);
  const researching = describing.then((p) => lookUpOnline(p.product || p.object, addStep), () => null);
  const known = Promise.all([describing, researching]).then(([p, r]) => (isKnownFurniture(p) ? [p, r] : null), () => null);
  const piecing = Promise.all([known, mainItem]).then(([k, main]) => k && listPieces(main, k[0], notes, k[1], addStep));
  // Every photo asks for a guide: the similarity search knows sofas, beds and more than our own furniture types, and
  // answers 'none' for things that are not furniture (a puppy keeps its F13 manual).
  // Only furniture gets the 3D guide; a car or an animal keeps its F13 manual (F13's named parts, exploded step by step).
  const planning = Promise.all([describing, researching, mainItem]).then(([p, r, main]) => (p.furniture === false ? null : planFromPhoto(main, extras, p, notes, r, addStep)), () => null);
  // F13's redrawing of the photo only becomes the manual when there are no pieces (a car, a puppy, a sofa), so furniture
  // never waits for it; anything else starts it as soon as the photo is described.
  const drawF13 = () => Promise.all([mainItem, describing]).then(([main, p]) => drawPhotoWithF13(main, { parts: p.parts, general: isGeneral(p) }, addStep));
  const drawing = describing.then((p) => (isKnownFurniture(p) ? piecing.then((found) => (found ? null : drawF13())) : drawF13()), () => null);
  const [plan, f13, research, pieces, similarGuide] = await Promise.all([describing, drawing, researching, piecing, planning]);
  // The pieces read off this photo describe this exact piece of furniture, so the guide is built from them; the closest
  // proven design is the plan only when there are no pieces (a sofa, say).
  const guide = (pieces && await guideFromPieces(plainName(plan.object), pieces, plan.category)) || similarGuide;
  const from = `From ${urls.length > 1 ? `${urls.length} photos` : 'your photo'}${notes ? ' and your notes' : ''}`;
  const art = f13 ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(f13.svg)}` : null;
  const common = { photo, context: notes, extras, research, ...specOrigin(guide) };
  if (pieces) {
    const sub = `${from} · ${pieces.length} real pieces in 3D`;
    return planManual({ plan, groups: piecesToGroups(pieces), addStep, origin: { ...common, pieces, sub } });
  }
  if (f13) return planManual({ plan, groups: f13.groups, addStep, origin: { ...common, art, sub: `${from} · ${f13.groups.length} parts drawn by F13 Espresso as named vectors` } });
  const general = isGeneral(plan);
  if (general) {
    // Not furniture and F13 could not redraw the photo: F13 draws the same object from words before Gemini line art.
    const drawn = await f13Groups(plan, addStep, { style: drawingStyle(0), general }).catch(() => []);
    if (drawn.length >= MIN_PARTS) return planManual({ plan, groups: drawn, addStep, origin: { ...common, sub: `${from} · ${drawn.length} parts drawn by F13 Espresso as named vectors` } });
  }
  const lineArt = await redrawWithGemini(photo, general, addStep);
  const found = await locateParts(lineArt, plan.parts, general, addStep);
  const groups = await tracked(addStep('Turning every part into its own vector drawing'), () => vectorizeParts(lineArt, found), (g) => `${g.length} parts`);
  // One blob is not a manual: say so instead of presenting (and saving) it.
  if (general && groups.length < MIN_PARTS) throw new Error("Couldn't split this photo into parts. Try again, or describe the object in words.");
  return planManual({ plan, groups, addStep, origin: { ...common, art: lineArt, sub: `${from} · parts found by Gemini vision · vectorised in the browser` } });
}

const MIN_PARTS = 3; // fewer separate parts than this cannot make an assembly manual
// Not furniture (Gemini said so: a car, an animal): the general rules apply. Furniture keeps its own path untouched.
const isGeneral = (plan) => plan?.furniture === false;

const CROP_MARGIN = 0.06; // of the photo, around the main item
const MAX_USEFUL_CROP = 0.85; // a box covering more of the photo than this is not worth cropping

// The photo cut down to the main item's box (Gemini's [ymin, xmin, ymax, xmax], 0-1000), with a small margin.
async function cropToMainItem(photo, box) {
  const valid = Array.isArray(box) && box.length === 4 && box.every(Number.isFinite) && box[2] > box[0] && box[3] > box[1];
  if (!valid || ((box[2] - box[0]) * (box[3] - box[1])) / 1e6 > MAX_USEFUL_CROP) return photo;
  try {
    const img = await load(photo);
    const clamp = (v) => Math.min(1, Math.max(0, v));
    const [y0, x0, y1, x1] = [clamp(box[0] / 1000 - CROP_MARGIN), clamp(box[1] / 1000 - CROP_MARGIN), clamp(box[2] / 1000 + CROP_MARGIN), clamp(box[3] / 1000 + CROP_MARGIN)];
    const w = Math.round((x1 - x0) * img.width), h = Math.round((y1 - y0) * img.height);
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.drawImage(img, x0 * img.width, y0 * img.height, w, h, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.9);
  } catch {
    return photo;
  }
}

// Real furniture (a type from the knowledge base) gets its physical pieces in 3D; anything else stays F13's drawing.
const isKnownFurniture = (plan) => plan.furniture !== false && Boolean(plan.category) && plan.category !== 'other';
const MIN_PIECES = 3;

async function listPieces(photo, plan, notes, research, addStep) {
  const step = addStep('Gemini lists the real pieces in the box, with sizes, in 3D');
  try {
    const { pieces = [] } = await api('/api/manual/pieces', { object: plan.object, category: plan.category, image: photo, context: notes, research: research?.summary || '', counts: plan.counts || undefined });
    if (pieces.length < MIN_PIECES) { step.fail(); return null; }
    step.done(`${pieces.length} pieces`);
    return pieces;
  } catch {
    step.fail();
    return null;
  }
}

// The build planned like a real manual: the catalog products built most like it, adapted (or our own pieces as a
// custom plan). Optional: without it the manual still has its pages; the 3D build view needs it.
async function planFromPhoto(photo, extras, plan, notes, research, addStep) {
  const step = addStep('Planning the build like a real manual');
  return planned(step, () => api('/api/manual/spec', { image: photo, extras, context: notes, research: research?.summary || '', plan: { object: plan.object, product: plan.product || '', category: plan.category } }));
}

// type: the furniture type Gemini matched, so the fittings and tools follow that type's real manuals.
async function guideFromPieces(name, pieces, type = null) {
  try {
    const reply = await api('/api/manual/custom-spec', { name, pieces, ...(type ? { type } : {}) });
    return reply.spec ? reply : null;
  } catch {
    return null;
  }
}

async function planFromWords(description, addStep) {
  const step = addStep('Planning the build like a real manual');
  return planned(step, () => api('/api/guide', { q: description }));
}

async function planned(step, request) {
  try {
    const result = await request();
    // No furniture design fits (a car, an animal, a time machine): not an error, F13's drawing makes the guide instead.
    if (!result.spec) { step.done('not furniture · F13 draws it instead'); return null; }
    const like = result.via === 'similar' ? ' · adapted from a proven design' : result.via === 'custom' ? ' · planned from its pieces' : '';
    step.done(`${result.spec.archetype}${like}`);
    return result;
  } catch {
    step.fail();
    return null;
  }
}

const specOrigin = (guide) => (guide?.spec ? { spec: guide.spec, specVia: guide.via, similar: guide.similar || [] } : {});

// Another assembly plan for the same drawing (photo manuals keep their parts on regenerate).
export function replanManual(manual, addStep) {
  const { plan, groups, photo, art, sub, context, extras, research, pieces, coverGroups, spec, specVia, similar } = manual;
  return planManual({ plan, groups, addStep, origin: { photo, art, sub, context, extras, research, pieces, coverGroups, spec, specVia, similar, variant: (manual.variant || 0) + 1 } });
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
async function drawPhotoWithF13(photo, { parts, general }, addStep) {
  const step = addStep('F13 Espresso redraws your photo, every piece a separate named vector part');
  try {
    const result = await f13PhotoGroups(photo, { parts: parts || [], general });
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

function redrawWithGemini(photo, general, addStep) {
  return tracked(addStep('Gemini redraws it as a manual-style line drawing'), async () => (await api('/api/vision/lineart', { image: photo, general })).image);
}

// Optional: without part positions every black pixel still becomes part of the drawing.
async function locateParts(art, parts, general, addStep) {
  const step = addStep('Gemini vision finds each part on the drawing');
  try {
    const found = (await api('/api/vision/locate', { image: art, parts, general })).parts || [];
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
  const { spec } = fullOrigin;
  const fromSpec = spec ? { people: spec.people || manual.people, minutes: spec.minutes } : {};
  const title = plainName(plan.object);
  return { ...manual, ...fromSpec, title, ...(spec ? { spec: { ...spec, name: title } } : {}) };
}

const COLOUR_WORDS = /\b(white|black|grey|gray|brown|beige|orange|red|blue|green|yellow|pink|natural|light|dark|oak|walnut|birch|pine)(-\w+)?\b\s*/gi;
const MAX_NAME_WORDS = 5;
const FILLER = /^(a|an|the)\s+|\s+(assembly|unit)\b/gi;
// Every manual is named for what it is, in plain English ("Sectional sofa with chaise"), never a brand or model name.
export function plainName(object) {
  const words = String(object || 'Furniture').replace(COLOUR_WORDS, '').replace(FILLER, '').replace(/\s+(with|featuring|including)\s.*$/i, '').replace(/\s+/g, ' ').trim().split(' ').slice(0, MAX_NAME_WORDS).join(' ').replace(/\s+(and|with|of|for|in|on)$/i, '');
  return words.charAt(0).toUpperCase() + words.slice(1);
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
    const assembly = await api('/api/manual/assembly', { object: plan.object, parts: groups.map((g) => g.name), category: plan.category, variant, context: plannerContext(context, research), general: isGeneral(plan) });
    step.done(`${assembly.steps?.length || 0} steps${assembly.category ? ` · matched “${assembly.category}”` : ''}`);
    return assembly;
  } catch {
    step.fail();
    return {};
  }
}
