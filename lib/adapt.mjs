// Changing a finished guide by chat: Gemini edits the product spec from a typed or spoken request, and the result must
// build into a plan (one repair round) before the guide uses it. Questions get an answer and no change.
import { askGemini, imagePart } from './gemini.mjs';
import { buildPlan, parseSpec } from './vendor/planner.mjs';
import { seatLegs } from './custom-spec.mjs';
import { cached, hashOf } from './cache.mjs';

const ADAPT = `You change the spec of a piece of furniture whose step-by-step assembly guide is generated from it. You get the current spec (JSON) and a request from the person (typed or spoken; any language, answer in English).
Reply with JSON only: {"reply": "one short friendly sentence saying what you changed, or the answer to a question", "spec": the FULL updated spec in exactly the same shape, or null when nothing should change (a question, or a request you cannot apply)}.
Rules:
- Keep every field you are not asked to change exactly as it is (name, variant, category, archetype, size, minutes, people, difficulty, and the archetype's parameter object).
- Sizes are in centimetres in "size" {w, h, d}. Counts (drawers, doors, shelves, rows, cols, seats, legs) live in the archetype's parameter object; keep their names and value types.
- "archetype": "custom" specs list parts in millimetres in custom.parts ({id, name, size [x,y,z], pos [x,y,z] centre with y up from the floor, shape, material}) and steps in custom.steps ({title, add: [part ids], fix: [{kind, count}]}). When you add, remove, resize or move a part, keep the steps consistent: every part is added in exactly one step, removed parts disappear from steps, a resized part keeps touching its neighbours.
- A part built from many separate pieces is made of those pieces: a slatted base is frame rails plus slats, a ladder is rails plus rungs. Slats and rungs run across the SHORTER side of their frame, from rail to rail, and rest on the rails: a slat is about 6-8 cm wide, only 1.5-2 cm thick (its y size), 3-6 cm apart, so its size is [the frame's inner width, 1.5-2 cm, 6-8 cm] when the frame is longer in z. When the request or an attached photo asks for such a part ("slats like in this photo", "this kind of base"), replace the single part with those pieces at real sizes and spacing, all added in the step where the old part was added. "More" or "full" about such a part means more of its pieces (more slats, smaller gaps), not a second copy of the whole part.
- Photos may come with the request: the first is the product photo the guide was made from, later ones are extra photos the person attached. Use them to match the request ("legs like in the photo", "this handle").
- Parts can be turned: "rot" [rx, ry, rz] in RADIANS. Splayed legs tilt outward by about 0.1-0.25 rad (rx for front/back tilt, rz for sideways tilt, signs pointing away from the centre); when a leg tilts, keep its top touching the frame.
- Symmetry: mirrored parts (left/right legs, sides, doors) must match: same size, mirrored position and mirrored rotation, unless the person asks otherwise.
- Details for the manual: materials go in "material" (e.g. "solid oak, oiled"); care and safety notes in "watchOut" (a list of short sentences); extra instructions for a step in that step's "detail" (one or two sentences); fitting sizes in the step's fix entries ("len" and "dia" in mm, e.g. a 8x30 mm dowel is dia 8, len 30).
- A new name is a short plain English name for what it is; never a brand or model name.
- Your reply describes only what the new spec actually changes. If you cannot make the change in the spec, say so plainly ("This guide can't add a storage compartment yet") and return "spec": null.
- The guide contains exactly the parts and fittings listed under "In the guide now". Answers to questions come only from that list and the spec: never say the piece has a feature, mechanism, compartment or part that is not listed there, and never say something is "included automatically". If it is not listed, say this guide does not have it.
- Never use em dashes or en dashes.`;

const MAX_PARTS = 60;
const MAX_STEPS = 150; // one page per step in the guide

// The spec Gemini proposes, checked: archetype specs pass the planner's parser (keeping the parameters it does not validate),
// custom specs keep their shape, and either must build into a plan with parts and steps.
export function checkSpec(candidate) {
  if (!candidate || typeof candidate !== 'object') return { problem: 'no spec' };
  const spec = candidate.archetype === 'custom' ? customShape(candidate) : withAllParams(parseSpec(candidate), candidate);
  if (!spec) return { problem: 'the spec does not have the right shape' };
  try {
    const plan = buildPlan(spec);
    if (!plan.parts.length || !plan.steps.length) return { problem: 'the plan has no parts or no steps' };
  } catch (error) {
    return { problem: `the plan does not build: ${String(error.message).slice(0, 200)}` };
  }
  return { spec };
}

// parseSpec validates the core parameters of each archetype and drops the rest; the builder understands them.
function withAllParams(parsed, candidate) {
  if (!parsed) return null;
  const key = parsed.archetype;
  return typeof candidate[key] === 'object' ? { ...parsed, [key]: { ...candidate[key], ...parsed[key] } } : parsed;
}

function customShape(candidate) {
  const { custom } = candidate;
  const ok = custom && Array.isArray(custom.parts) && Array.isArray(custom.steps) && custom.parts.length > 0 && custom.parts.length <= MAX_PARTS && custom.steps.length > 0 && custom.steps.length <= MAX_STEPS;
  // A moved or resized frame must not leave its legs half under nothing.
  return ok ? { ...candidate, custom: { ...custom, parts: seatLegs(custom.parts.filter((p) => p && Array.isArray(p.size) && Array.isArray(p.pos))) } } : null;
}

// Two specs that build the same guide: same size, parts, steps, materials and archetype parameters.
const buildOf = (s) => JSON.stringify({ size: s.size, custom: s.custom, params: s[s.archetype], material: s.material, watchOut: s.watchOut, name: s.name });
export const sameBuild = (a, b) => buildOf(a) === buildOf(b);

// What the person sees in the guide (parts and fittings with counts), so answers can only talk about what is there.
function guideContents(spec) {
  try {
    const plan = buildPlan(spec.archetype === 'custom' ? spec : parseSpec(spec));
    const list = (items) => items.map((x) => `${x.qty ?? 1} × ${x.name}${x.spec ? ` ${x.spec}` : ''}`).join(', ');
    return `parts: ${list(plan.parts || [])}; fittings: ${list(plan.hardware || []) || 'none'}`;
  } catch { return 'unknown'; }
}

// The same request on the same guide (and photos) gives the stored answer: a repeat is instant.
export function adaptSpec(spec, request, photos = []) {
  return cached('adapt', { spec, request, photos: photos.map(hashOf) }, () => adaptNow(spec, request, photos));
}

async function adaptNow(spec, request, photos) {
  const images = photos.map(imagePart);
  const contents = guideContents(spec);
  const ask = (repair) => askGemini(ADAPT, [{ text: `Current spec:\n${JSON.stringify(spec)}\n\nIn the guide now: ${contents}\n\nRequest: ${request}${repair ? `\n\nYour previous spec did not build: ${repair}. Fix it and reply with the full JSON again.` : ''}` }, ...images], { temperature: 0.2 });
  let reply = await ask();
  if (reply?.spec == null) return { spec: null, reply: String(reply?.reply || 'Nothing to change.') };
  let checked = checkSpec({ ...reply.spec, source: spec.source || 'scan' });
  if (checked.problem) {
    reply = await ask(checked.problem);
    if (reply?.spec == null) return { spec: null, reply: String(reply?.reply || 'I could not apply that change.') };
    checked = checkSpec({ ...reply.spec, source: spec.source || 'scan' });
  }
  if (checked.problem) return { spec: null, reply: `I could not apply that change (${checked.problem}).` };
  // A reply that claims a change the spec does not contain would mislead: say plainly that nothing changed.
  if (sameBuild(spec, checked.spec)) return { spec: null, reply: 'I could not turn that into a change to the guide. Could you say it another way, or name the part and how it should change?' };
  return { spec: checked.spec, reply: String(reply.reply || 'Done.') };
}
