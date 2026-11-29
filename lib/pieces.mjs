// The physical pieces in the box, in 3D: what a real manual draws. A photo shows faces (five cubby walls), a box
// holds boards (one long shelf), so Gemini lists the boards as manufactured, with sizes and positions in centimetres.
import { cached, hashOf } from './cache.mjs';
import { askGemini, imagePart } from './gemini.mjs';
import { KB_VERSION, kbEntry } from './kb.mjs';
import { referenceLine } from './research.mjs';

const MAX_PIECES = 40;
const PIECES = `You are the engineer who writes the parts list of a flat-pack product, looking at a photo of the assembled product.
Only the main piece of furniture counts: ignore anything standing on it, next to it or behind it (plants, pots, books, lamps, decor, other furniture).
List every physical piece that comes in the box, as it is manufactured: one entry per board or part. A side panel runs the full height; a shelf or top runs the full width between the sides; a divider that crosses several compartments is ONE piece; the back panel is one board; legs, rails, doors, drawer fronts and drawer boxes are pieces. A part built from many separate pieces is listed as those pieces: a slatted bed base is its frame rails plus every slat (each slat its own entry, with the gaps between them), a ladder is its two rails plus every rung, a grid is every bar. Never list faces, compartments, edges or holes.
Units: centimetres. Axes: x to the right, y up, z toward the viewer. The floor is y = 0; the product is centred on x = 0, z = 0. Place every piece where it sits in the assembled product, so pieces touch but do not overlap.
Use realistic dimensions: match the photo's proportions and any notes; board thickness 1.5-2 cm (cube shelving units use thick 3.5-4 cm boards; back panels 0.3-0.5 cm).
Reply with JSON only: {"pieces": [{"part": "short name; identical pieces share one name, e.g. 'shelf'", "shape": "box" | "cylinder", "size": [w, h, d] for a box or [radius, height] for a cylinder (height along y), "pos": [x, y, z] (centre), "rot": [0, ry, 0] in degrees, "color": "#rrggbb"}]}
At most ${MAX_PIECES} pieces.`;

export function planPieces({ object, category, photo, notes = '', research = '', counts = null }) {
  const type = kbEntry(category);
  const key = { object, category, kb: KB_VERSION, v: 2, h: photo ? hashOf(photo) : null, notes, research, ...(counts ? { counts } : {}) }; // v2: many-piece parts listed piece by piece
  return cached('pieces', key, async () => {
    const like = type ? `\nIt is a "${type.type}", like ${type.examples.slice(0, 3).join(' / ')}. Typical pieces: ${type.pieces.join(', ') || 'see the photo'}.` : '';
    const ask = `Product: ${object}${like}${countsLine(counts)}${notes ? `\nNotes from the seller (trust these): ${notes}` : ''}${referenceLine(research)}`;
    const reply = await askGemini(PIECES, [{ text: ask }, ...(photo ? [imagePart(photo)] : [])], { temperature: 0.2 });
    return { pieces: validPieces(reply.pieces) };
  });
}

// Counts from the photo description are hard constraints: a paneled door is one door, not two.
function countsLine(counts) {
  const named = Object.entries(counts || {}).filter(([, n]) => Number.isInteger(n) && n > 0).map(([what, n]) => `${n} ${n === 1 ? what.replace(/s$/, '') : what}`);
  return named.length ? `\nThe photo shows exactly ${named.join(', ')}. List exactly that many of each (a door with decorative panels or glazing is ONE door).` : '';
}

const isVector = (v) => Array.isArray(v) && v.length >= 2 && v.every((n) => Number.isFinite(+n));

function validPieces(pieces) {
  return (Array.isArray(pieces) ? pieces : [])
    .filter((p) => p && typeof p.part === 'string' && isVector(p.size) && isVector(p.pos))
    .slice(0, MAX_PIECES)
    .map((p) => ({ part: p.part.slice(0, 60), shape: p.shape === 'cylinder' ? 'cylinder' : 'box', size: p.size.map(Number), pos: p.pos.map(Number), rot: isVector(p.rot) ? p.rot.map(Number) : [0, 0, 0], color: typeof p.color === 'string' ? p.color.slice(0, 9) : '#d9c3a0' }));
}
