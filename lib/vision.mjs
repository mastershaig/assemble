// Understanding the furniture: its pieces from a description or from photos, clean line art from a photo, and where
// each piece sits in that line art.
import { cached, hashOf } from './cache.mjs';
import { askGemini, drawWithGemini, imagePart } from './gemini.mjs';
import { KB_VERSION, kbBrief } from './kb.mjs';

const TEXT_PLAN = `You plan a wordless assembly manual. From a description of a product that the buyer assembles, list its pieces.
Reply with JSON only: {"object": "the physical object in 3-8 plain words (for the illustrator)",
 "parts": ["5 to 10 separate physical pieces that come in the box, short noun phrases, biggest first"]}`;

export function planFromText(description) {
  return cached('plan', description, () => askGemini(TEXT_PLAN, [{ text: description }]));
}

const PHOTO_PLAN = `You plan a wordless assembly manual from a photo or sketch of a product that the buyer assembles.
Reply with JSON only: {"object": "the object in 3-8 plain words",
 "parts": ["5 to 10 separate physical pieces as short noun phrases, biggest first"],
 "product": "brand and model name if you recognise the exact product (e.g. a well-known commercial product) or a label, logo, packaging or the notes name it, else null",
 "description": "2-3 sentences describing the object's shape, pieces and how they connect, for an illustrator who cannot see the photo",
 "box": [ymin, xmin, ymax, xmax] of the MAIN item only (integers 0-1000 relative to the photo),
 "furniture": true only for furniture or home items a buyer assembles (shelves, bookcases, tables, desks, beds, chairs, stools, benches, cabinets, wardrobes, sofas, racks); false for anything else (vehicles, animals, people, food, electronics, toys, buildings),
 "counts": {"doors": 0, "drawers": 0, "shelves": 0, "legs": 0} visible on the main item, counted one by one (a door with decorative panels, glazing bars or a frame is ONE door; count doors by their separate hinged leaves, drawers by their separate fronts)}
The photo may show other things (plants, pots, lamps, decor, other furniture, people, the room): plan ONLY the main item, the largest and most central piece of furniture or object, and ignore everything else.`;
const PIECES_ONLY = 'For "parts", list ONLY the separate physical pieces that come in the box (panels, legs, shelves, seat, frames, drawers, doors, handles); never surfaces, holes, edges, bends, compartments or features of a piece. Identical pieces get one name (e.g. "leg", not four names).';

// Extra photos (other angles, the parts laid out, the box label) and the person's notes give the planner more context.
export function planFromPhotos(photo, extras = [], notes = '') {
  const key = `${KB_VERSION}-${hashOf([photo, ...extras].join('|') + notes)}`;
  const ask = PIECES_ONLY + furnitureHint() + extrasHint(extras) + notesHint(notes);
  return cached('photoplan-manual2', key, () => askGemini(PHOTO_PLAN, [{ text: ask }, ...[photo, ...extras].map(imagePart)]));
}

const furnitureHint = () => `\n\nKnown furniture types and how they are really built (use the closest one to name the pieces the way manufacturers do):\n${kbBrief}\nAlso add to your JSON: "category": the closest type name exactly as listed, or "other".`;
const extrasHint = (extras) => (extras.length ? `\n\nThe first image is the main photo; the ${extras.length} other image(s) show the same product from other angles, its parts or its packaging. Use all of them.` : '');
const notesHint = (notes) => (notes ? `\n\nNotes from the person making the manual (trust these over guesses): ${notes}` : '');

const FURNITURE_LINE_ART = 'Redraw only the main piece of furniture in this photo (leave out plants, pots, decor and anything else around it) as a flat-pack assembly instruction illustration: simple clean uniform black outlines on a pure white background, a 3/4 isometric view of the whole object, every separate piece (panels, legs, shelves, drawers, doors, handles) clearly outlined so it reads as its own part, no shading, no grey, no color, no texture, no background, no floor, no text, no numbers. Centered with white margin.';
// Anything that is not furniture (a car, an animal, a machine): its real shape, simplified to part outlines.
const GENERAL_LINE_ART = 'Redraw the main object in this photo exactly as it is, whatever it is (furniture, a vehicle, an animal, a machine): keep its real shape and proportions and do not turn it into anything else. Leave out the background and anything around it. Style: a simplified assembly instruction illustration, like an IKEA manual: only the outer outline of each separate piece in clean uniform black lines, leave out small details (no spokes, vents, badges, seams, reflections or interior), a 3/4 view of the whole object on a pure white background, every separate piece clearly outlined so it reads as its own part, no shading, no grey, no color, no texture, no floor, no text, no numbers. Centered with white margin.';
const LINE_ART_ATTEMPTS = 3;

// The same object as manual-style black lines on white (Gemini image editing).
export function lineArt(photo, { general = false } = {}) {
  return cached('lineart', `${general ? 'general' : 'manual'}-${hashOf(photo)}`, async () => {
    for (let attempt = 1; ; attempt++) {
      const drawing = await drawWithGemini(general ? GENERAL_LINE_ART : FURNITURE_LINE_ART, photo);
      if (drawing.image) return { image: drawing.image };
      if (attempt === LINE_ART_ATTEMPTS) throw new Error(drawing.error || 'Gemini gave no line art');
    }
  });
}

const LOCATE = `You are labeling an assembly drawing. For each listed part, find it in the image.
Reply with JSON only: {"parts": [{"name": "as given", "box": [ymin, xmin, ymax, xmax], "point": [y, x]}]}
Coordinates are integers 0-1000 relative to the image. "point" is a spot ON the part's lines where a label line should touch.
Leave out parts you cannot see.`;
// Not furniture: every visible copy of a part counts (each wheel), and boxes may overlap.
const GENERAL_LOCATE = LOCATE.replace('Leave out parts you cannot see.', `Find as many listed parts as you can: most of them are in the drawing. Give every visible copy its own entry (each wheel,
each door, each leg separately). Small parts get small boxes; boxes may overlap. Leave out only parts that are truly not drawn.`);

export function locateParts(drawing, parts, { general = false } = {}) {
  return cached('locate', { h: hashOf(drawing), parts, ...(general ? { general } : {}) }, () => askGemini(general ? GENERAL_LOCATE : LOCATE, [{ text: `Parts: ${parts.join(', ')}` }, imagePart(drawing)]));
}
