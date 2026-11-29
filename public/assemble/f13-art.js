// F13 Espresso draws the guide's art: every fitting and tool, and the finished piece (as vector art and, with
// photo: true, as a rendered photo). Each drawing is requested once per page and cached by the server.
import { api, el } from '../engine.js';
import { setSvg } from '../svg.js';

const ICON_STYLE = 'a single object, simple clean black line drawing, technical manual illustration, white background, no text';
const FITTING = {
  dowel: 'a wooden dowel pin', camScrew: 'a cam lock bolt with a thread', cam: 'a round furniture cam lock', screw: 'a wood screw', nail: 'a small nail',
  pin: 'a shelf support pin', legScrew: 'a double-ended hanger bolt', bolt: 'a hex bolt', plate: 'a mounting plate', bracket: 'an L-shaped metal bracket',
  runner: 'a drawer runner rail', knob: 'a round cabinet knob', handle: 'a bar cabinet handle', hinge: 'a concealed cabinet hinge', allen: 'an allen key', wrench: 'a wrench',
  angle: 'a small L-shaped metal angle bracket with screw holes', nut: 'a hex nut', washer: 'a flat round metal washer', foot: 'a round plastic furniture foot',
  glide: 'a round felt furniture glide pad', cap: 'a small round plastic screw cover cap', castor: 'a furniture castor wheel', clip: 'a small plastic panel clip',
  strap: 'a metal anti-tip wall strap', flatHinge: 'a flat butt hinge', hook: 'a small metal hook', connector: 'a metal furniture connector fitting', stud: 'a threaded metal stud',
  clamp: 'a small metal clamp fitting', spacer: 'a round plastic spacer', roller: 'a sliding door roller', gasLift: 'a gas lift strut', plug: 'a wall plug anchor',
};
const TOOL = { allen: 'an allen key', screwdriver: 'a Phillips screwdriver', flathead: 'a flathead screwdriver', hammer: 'a claw hammer', drill: 'a cordless drill', level: 'a spirit level', tape: 'a tape measure', pencil: 'a pencil', wrench: 'a wrench', knife: 'a box cutter' };

const drawings = new Map();

function drawing(subject) {
  if (!drawings.has(subject)) drawings.set(subject, api('/api/f13/draw', { prompt: `${subject}, ${ICON_STYLE}`, reuse: true }).then((reply) => reply.svg || null).catch(() => null));
  return drawings.get(subject);
}

// The fallback shows at once; F13's drawing replaces it when it arrives.
function art(subject, fallback, size) {
  const holder = el('span', { className: 'f13-art', title: 'Drawn by F13 Espresso' }, fallback);
  drawing(subject).then((svg) => {
    if (!svg) return;
    const box = el('span', { className: 'f13-svg' });
    setSvg(box, svg);
    const root = box.querySelector('svg');
    if (root) { root.setAttribute('width', size); root.setAttribute('height', size); }
    holder.replaceChildren(box);
  });
  return holder;
}

// A kind without a description keeps its plain glyph: asking F13 for "a furniture angle" once drew a chair.
export const fittingArt = (kind, fallback, size) => (FITTING[kind] ? art(FITTING[kind], fallback, size) : fallback);
export const toolArt = (id, fallback, size) => art(TOOL[id] || `a ${id}`, fallback, size);

// A part drawn whole and on its own (the photo may hide half of it), for the parts list and the arriving part in a step.
const PART_STYLE = 'the whole part on its own, complete, nothing cut off, simple clean line drawing, white background, no text';
const partDrawings = new Map();
// kind: what the part belongs to in one word ("vehicle", "puppy"). "door" alone draws a house door; the full object
// ("wheel arch of a sports car") makes F13 draw the whole car; "a single vehicle door" draws just that part.
export function completePartDrawing(name, kind = '') {
  const part = name.toLowerCase(), of = kind && !part.includes(kind) ? `${kind} ` : '';
  const prompt = `a single ${of}${part}, one spare part lying on its own, ${PART_STYLE}`;
  if (!partDrawings.has(prompt)) partDrawings.set(prompt, api('/api/f13/draw', { prompt, reuse: true }).then((reply) => reply.svg || null).catch(() => null));
  return partDrawings.get(prompt);
}

// F13 renders the finished piece as a photo (from the person's photo when there is one).
// One request per piece: the guide asks early (when it opens) and the done page reuses the same answer, so the
// render is usually ready by the time the person finishes. Same inputs are drawn once (reuse).
const renders = new Map();
export function finishedRender(name, photo) {
  const key = `${name}|${photo ? photo.length + photo.slice(-64) : ''}`;
  if (!renders.has(key)) renders.set(key, api('/api/f13/draw', { prompt: name, photo: true, reuse: true, ...(photo ? { image: photo } : {}) }).then((reply) => reply?.photo || null, () => null));
  const render = renders.get(key);
  render.then((src) => { if (!src) renders.delete(key); }); // a failed early ask does not stick: the done page asks again
  return render;
}

// F13 Espresso illustrates the 3D build itself (a render of the finished model as its reference image), so the drawing
// always matches the animation: same pieces, same proportions, every piece a named vector part.
export async function drawBuild(name, modelImage) {
  const reply = await api('/api/f13/draw', { prompt: `${name}, clean assembly-manual line drawing of exactly this model, every board a separate part`, image: modelImage, reuse: true }).catch(() => null);
  return reply?.svg || null;
}
