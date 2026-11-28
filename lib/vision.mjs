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
 "product": "brand and model name if you recognise the exact product (e.g. a well-known IKEA design) or a label, logo, packaging or the notes name it, else null",
 "description": "2-3 sentences describing the object's shape, pieces and how they connect, for an illustrator who cannot see the photo"}`;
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

const LINE_ART_PROMPT = 'Redraw this exact object as an IKEA-style assembly instruction illustration: simple clean uniform black outlines on a pure white background, a 3/4 isometric view of the whole object, every separate piece (panels, legs, shelves, drawers, doors, handles) clearly outlined so it reads as its own part, no shading, no grey, no color, no texture, no background, no floor, no text, no numbers. Centered with white margin.';
const LINE_ART_ATTEMPTS = 3;

// The same object as manual-style black lines on white (Gemini image editing).
export function lineArt(photo) {
  return cached('lineart', `manual-${hashOf(photo)}`, async () => {
    for (let attempt = 1; ; attempt++) {
      const drawing = await drawWithGemini(LINE_ART_PROMPT, photo);
      if (drawing.image) return { image: drawing.image };
      if (attempt === LINE_ART_ATTEMPTS) throw new Error(drawing.error || 'Gemini gave no line art');
    }
  });
}

const LOCATE = `You are labeling an assembly drawing. For each listed part, find it in the image.
Reply with JSON only: {"parts": [{"name": "as given", "box": [ymin, xmin, ymax, xmax], "point": [y, x]}]}
Coordinates are integers 0-1000 relative to the image. "point" is a spot ON the part's lines where a label line should touch.
Leave out parts you cannot see.`;

export function locateParts(drawing, parts) {
  return cached('locate', { h: hashOf(drawing), parts }, () => askGemini(LOCATE, [{ text: `Parts: ${parts.join(', ')}` }, imagePart(drawing)]));
}
