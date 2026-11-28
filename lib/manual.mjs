// Assemble's planner: the assembly sequence with inventory and hardware, a simple 3D model for the 360° view, and
// edits to a finished manual from a typed or spoken request.
import { cached, hashOf } from './cache.mjs';
import { askGemini, imagePart } from './gemini.mjs';
import { KB_VERSION, kbBrief, kbEntry, listHardware } from './kb.mjs';
import { refineAssembly } from './rules.mjs';

const ASSEMBLY = `You write wordless IKEA-style assembly instructions. You get an object and the names of the parts that appear in its drawing.
Plan a realistic assembly sequence a person can follow, using ONLY those part names (exactly as given).
Reply with JSON only: {"title": "a short product-style name, 1-2 words, like IKEA names (invented, Scandinavian-sounding)",
 "inventory": [{"part": "exact part name", "count": 1}],
 "hardware": [{"type": "screw|dowel|cam lock|cam lock bolt|bolt|nut|washer|nail|plug|shelf pin|clip|foot|glide|caster|hinge|drawer runner|bracket|wall bracket|allen key|wrench|glue", "count": 8, "size": "e.g. 4x30 mm"}],
 "tools": ["allen key|screwdriver|hammer|none"],
 "steps": [{"add": ["exact part names placed in this step"], "hardware": [{"type": "...", "count": 4}], "tool": "allen key|screwdriver|hammer|none", "say": "one clear instruction sentence for a video caption, max 18 words, e.g. 'Screw the four legs into the corners of the tabletop by hand.'"}],
 "people": 1, "notes": ["soft surface" | "two people" | "anchor to wall" | "check stability" — only those that apply]}
The first step starts from the biggest base part. Every part name appears in exactly one step (a part may be split over several steps only by listing it once). Use as many steps as a real manual for this product would: simple pieces 1-3 (a table with screw-in legs is ONE step), flat-pack cabinets, shelves and beds typically 8-25 because each sub-assembly (fitting dowels, cam locks, joining one panel, back panel, doors, drawers, wall anchoring) gets its own step.
If a listed name is not a separate piece (a surface, holes, an edge, a bend, a compartment), put it in the same step as the piece it belongs to and give it count 0 in the inventory.
IKEA-style manuals list every small fitting in the inventory: include feet or glides, shelf pins, plugs, washers, clips and the supplied allen key whenever this kind of product uses them.
Hardware must be realistic and follow how flat-pack furniture is really joined: panel furniture (cabinets, bookcases, drawer units, wardrobes, beds, panel desks) uses dowels + cam lock bolts + cam locks, plus screws, and nails or clips for thin back panels; tubular metal furniture uses bolts with nuts and washers; furniture standing on the floor usually gets plastic feet or glides; visible screw holes get plugs; tall units get wall brackets. Screw-in legs use double-ended screws (type "screw") and no tools. Do not add hardware a product of this kind would not use.
Large or tall furniture (shelves, wardrobes, bookcases taller than a table) gets "anchor to wall" and "two people"; anything assembled upside down or with a fragile top gets "soft surface".`;

// Gemini's plan, then the joinery and step rules. variant > 0 asks for a different take (Regenerate); notes from the
// person override the knowledge base.
export async function planAssembly(object, parts, category, variant = 0, notes = '') {
  return refineAssembly(await draftAssembly(object, parts, category, variant, notes));
}

export function draftAssembly(object, parts, category, variant = 0, notes = '') {
  const type = kbEntry(category);
  const key = { object, parts, category, kb: KB_VERSION, ...(variant ? { variant } : {}), ...(notes ? { context: notes } : {}) };
  const ask = `Object: ${object}\nParts in the drawing: ${parts.join(', ')}${assemblyPattern(type)}${notesLine(notes)}${variantLine(variant)}`;
  return cached('assembly3', key, async () => ({
    ...(await askGemini(ASSEMBLY, [{ text: ask }], { temperature: variant ? 0.8 : 0.3 })),
    category: type?.type || null,
    like: type?.examples[0] || null,
  }));
}

function assemblyPattern(type) {
  if (!type) return `\n\nReference: how common furniture types are really assembled (pick the closest pattern):\n${kbBrief}`;
  const pieces = type.pieces.length ? `\npieces: ${type.pieces.join(', ')}` : '';
  const steps = type.steps.length ? `\nsteps: ${type.steps.map((step, k) => `${k + 1}. ${step}`).join(' ')}` : '';
  const stepCount = type.typicalSteps ? `\nReal manuals for this type use about ${type.typicalSteps} numbered steps: use a similar number (split sub-assemblies into their own steps).` : '';
  return `\n\nThis is a "${type.type}", like ${type.examples.slice(0, 4).join(' / ')}. How such furniture is really assembled (follow this pattern, adapted to the parts given):${pieces}\nhardware: ${listHardware(type.hardware)}\ntools: ${type.tools.join(', ') || 'none'}${steps}${stepCount}\nnotes: ${type.notes.join(', ') || 'none'}`;
}
const notesLine = (notes) => (notes ? `\n\nNotes from the person making the manual (follow them; they override the pattern above): ${notes}` : '');
const variantLine = (variant) => (variant ? `\n(Alternative take #${variant}: plan it differently where sensible.)` : '');

const MODEL3D = `You reconstruct a piece of furniture as simple 3D primitives for an assembly animation.
Units: centimetres. Axes: x to the right, y up, z toward the viewer. The floor is y = 0 and the object is centred on x = 0, z = 0.
Use realistic dimensions for this kind of furniture. Every repeated piece is its own primitive (four legs = four entries with the same "part").
Reply with JSON only: {"parts": [{"part": "exact name from the given list", "shape": "box" | "cylinder", "size": [w, h, d] for a box or [radius, height] for a cylinder (height along y before rotation), "pos": [x, y, z] (centre), "rot": [rx, ry, rz] in degrees, "color": "#rrggbb"}]}
Panels and boards are thin boxes (1.5 to 2 cm). Tubular legs are cylinders (radius 1 to 2 cm). Every listed part must appear at least once; nothing else.`;

// Boxes and cylinders in centimetres; the photo, when given, sets the proportions.
export function buildModel3d(object, parts, category, photo) {
  const type = kbEntry(category);
  return cached('model3d', { object, parts, category, h: photo ? hashOf(photo) : null }, () => {
    const like = type ? ` (a ${type.type}, like ${type.examples[0]}; typical pieces: ${type.pieces.join(', ')})` : '';
    const ask = [{ text: `Object: ${object}${like}\nParts (use exactly these names): ${parts.join(', ')}${photo ? '\nMatch the proportions in the photo.' : ''}` }];
    if (photo) ask.push(imagePart(photo));
    return askGemini(MODEL3D, ask, { temperature: 0.2 });
  });
}

const EDIT_MANUAL = `You edit a wordless assembly manual from a short request (typed or spoken). You get the manual as JSON.
Reply with JSON only: {"reply": "one friendly sentence saying what you changed", "edits": [ ... ]}. Possible edits:
{"type":"title","value":"NEWNAME"} · {"type":"say","step":1,"value":"new caption"} · {"type":"move","part":"exact part name","step":2}
{"type":"merge","step":2} (merge step 2 into step 1) · {"type":"split","step":2} (split step 2: each part its own step)
{"type":"swap","a":1,"b":2} (swap the order of two steps) · {"type":"count","part":"exact part name","value":4}
{"type":"hardware","value":[{"type":"screw","count":8,"size":"4x30 mm"}]} (whole list) · {"type":"step_hardware","step":2,"value":[{"type":"screw","count":4}]}
{"type":"tools","value":["allen key"]} · {"type":"notes","value":["two people"]} · {"type":"people","value":2}
{"type":"redraw","description":"a full new description of the object for the illustrator"} (only if the request changes what the object looks like or adds/removes pieces)
Steps are numbered from 1. Use exact part names from the manual. If the request is a question, answer it in "reply" with no edits.`;

export function editManual(manual, request) {
  return askGemini(EDIT_MANUAL, [{ text: `Manual: ${JSON.stringify(manual)}\nRequest: ${request}` }], { temperature: 0.2 });
}
