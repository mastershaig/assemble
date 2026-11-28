// Making a manual: photos (Gemini line art → per-part vectors) or words (F13 named parts), then Gemini plans the
// assembly. Each function reports progress through addStep and returns the finished manual, or throws.
import { api, vectorizeParts, f13Groups, geometry } from '../engine.js';
import { cleanPartNames, assembleManual } from './assembly-plan.js';

const drawingStyle = (variant) => `IKEA-style assembly instruction drawing, isometric 3/4 view, simple clean outlines${variant ? `, alternative design ${variant}` : ''}`;
const photosLabel = (count) => (count > 1 ? `all ${count} photos` : 'the photo');

export async function manualFromText(description, addStep, variant = 0) {
  const plan = await tracked(addStep('Gemini lists the parts'), () => api('/api/vision/plan', { description }), (p) => `${p.parts.length} parts`);
  const groups = await f13Groups(plan, addStep, { style: drawingStyle(variant) });
  return planManual({ plan, groups, addStep, origin: { description, variant, sub: `${groups.length} parts drawn by F13 Espresso as named vectors` } });
}

export async function manualFromPhotos(urls, notes, addStep) {
  const [photo, ...extras] = urls;
  const { plan, art } = await describeAndRedraw(photo, extras, notes, addStep);
  const found = await locateParts(art, plan.parts, addStep);
  const groups = await tracked(addStep('Turning every part into its own vector drawing'), () => vectorizeParts(art, found), (g) => `${g.length} parts`);
  const sub = `From ${urls.length > 1 ? `${urls.length} photos` : 'your photo'}${notes ? ' and your notes' : ''} · parts found by Gemini vision · vectorised in the browser`;
  return planManual({ plan, groups, addStep, origin: { photo, art, context: notes, extras, sub } });
}

// Another assembly plan for the same drawing (photo manuals keep their parts on regenerate).
export function replanManual(manual, addStep) {
  const { plan, groups, photo, art, sub, context, extras } = manual;
  return planManual({ plan, groups, addStep, origin: { photo, art, sub, context, extras, variant: (manual.variant || 0) + 1 } });
}

async function tracked(step, work, describe = () => undefined) {
  try {
    const result = await work();
    step.done(describe(result));
    return result;
  } catch (error) { step.fail(); throw error; }
}

// Gemini reads the photos and notes (object and parts) while it redraws the main photo as manual line art.
async function describeAndRedraw(photo, extras, notes, addStep) {
  const describing = addStep(`Gemini looks at ${photosLabel(extras.length + 1)}${notes ? ' and your notes' : ''}: object and parts`);
  const redrawing = addStep('Gemini redraws it as a manual-style line drawing');
  try {
    const [plan, art] = await Promise.all([
      api('/api/vision/describe', { image: photo, extras, context: notes }).then((p) => { describing.done(`${p.parts.length} parts`); return p; }),
      api('/api/vision/lineart', { image: photo }).then((reply) => { redrawing.done(); return reply.image; }),
    ]);
    return { plan, art };
  } catch (error) { describing.fail(); redrawing.fail(); throw error; }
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
  const given = Object.entries(origin).filter(([, value]) => value !== undefined);
  const fullOrigin = { description: null, variant: 0, context: '', extras: [], ...Object.fromEntries(given) };
  const assembly = await planAssembly(plan, groups, fullOrigin, addStep);
  return assembleManual({ plan, groups, assembly, origin: fullOrigin });
}

// Optional too: without a plan the parts go in one by one, biggest first.
async function planAssembly(plan, groups, { variant, context }, addStep) {
  const step = addStep('Gemini plans the assembly order, inventory and hardware');
  try {
    const assembly = await api('/api/manual/assembly', { object: plan.object, parts: groups.map((g) => g.name), category: plan.category, variant, context });
    step.done(`${assembly.steps?.length || 0} steps${assembly.category ? ` · matched “${assembly.category}”` : ''}`);
    return assembly;
  } catch {
    step.fail();
    return {};
  }
}
