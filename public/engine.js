// Parts engine: an object becomes a list of separate vector parts, either from a photo (Gemini line art → per-part
// ImageTracer vectors) or from words (F13 Espresso's named parts).
/* global ImageTracer */
import { trace, simplify, straighten } from './outline.js';
import { analyse, deepest } from './diagram.js';

const PX_PER_MM = 4; // when rasterising F13 drawings
const STRAIGHT_PX = 1.2; // traced pixel wobble below this becomes a straight edge (F13 drawings only: Gemini line art
// has thin strokes whose two sides would cross, and ImageTracer already fits straight lines there); not for furniture
const DRAWING_AREA_MM = { w: 150, h: 175 }; // the area every drawing is scaled into

// ---------- Small browser helpers ----------
export async function api(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error || `HTTP ${r.status}`);
  return d;
}
export function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids.filter((k) => k != null));
  return e;
}
export const load = (src) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });

// Downscale an image blob to at most max px on its long side, on white, as a JPEG data URL.
// The browser decodes the whole picture first, so oversized files and images with huge pixel counts (read from the
// file header, before decoding) are refused: a crafted image cannot exhaust the tab.
const MAX_IMAGE_BYTES = 40 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 100_000_000;
const MAX_UNREAD_BYTES = 4 * 1024 * 1024; // other formats (AVIF, BMP…): no header check, so only small files
export async function shrink(blob, max = 1024) {
  if (blob.size > MAX_IMAGE_BYTES) throw new Error('This image is too large (up to 40 MB).');
  const dims = imageDimensions(new Uint8Array(await blob.slice(0, 256 * 1024).arrayBuffer()));
  if (dims && dims.w * dims.h > MAX_IMAGE_PIXELS) throw new Error('This image has too many pixels (up to 100 megapixels).');
  // A header we cannot read gives no pixel count: only small files are decoded then (fail closed).
  if (!dims && blob.size > MAX_UNREAD_BYTES) throw new Error('Please use a JPEG, PNG, WebP or GIF photo.');
  const url = URL.createObjectURL(blob);
  try {
    const img = await load(url);
    const s = Math.min(1, max / Math.max(img.width, img.height));
    return whiteCanvas(img, Math.round(img.width * s), Math.round(img.height * s)).canvas.toDataURL('image/jpeg', 0.88);
  } finally { URL.revokeObjectURL(url); }
}

// Width and height from a PNG, GIF, WebP or JPEG header, or null for other formats.
export function imageDimensions(b) {
  const u16be = (i) => (b[i] << 8) | b[i + 1], u16le = (i) => b[i] | (b[i + 1] << 8), u24le = (i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
  const u32be = (i) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
  const ascii = (i, n) => String.fromCharCode(...b.subarray(i, i + n));
  if (b.length >= 24 && b[0] === 0x89 && ascii(1, 3) === 'PNG') return { w: u32be(16), h: u32be(20) };
  if (b.length >= 10 && ascii(0, 3) === 'GIF') return { w: u16le(6), h: u16le(8) };
  if (b.length >= 30 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    const chunk = ascii(12, 4);
    if (chunk === 'VP8X') return { w: u24le(24) + 1, h: u24le(27) + 1 };
    if (chunk === 'VP8L') return { w: (u16le(21) & 0x3fff) + 1, h: (((b[22] >> 6) | (b[23] << 2) | ((b[24] & 0x0f) << 10)) & 0x3fff) + 1 };
    if (chunk === 'VP8 ') return { w: u16le(26) & 0x3fff, h: u16le(28) & 0x3fff };
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) { i++; continue; }
      const marker = b[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { w: u16be(i + 7), h: u16be(i + 5) };
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0xff) { i += marker === 0xff ? 1 : 2; continue; }
      i += 2 + u16be(i + 2);
    }
  }
  return null;
}

// ---------- Part geometry ----------
const polyPath = (poly) => 'M' + poly.map((pt) => pt.map((v) => v.toFixed(2)).join(' ')).join('L') + 'Z';

// Bounding box, centroid and SVG path of every part (mm).
export function geometry(groups) {
  for (const g of groups) {
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity, sx = 0, sy = 0, n = 0;
    for (const p of g.polys) for (const [x, y] of p) { bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x); by1 = Math.max(by1, y); sx += x; sy += y; n++; }
    Object.assign(g, { bx0, by0, bx1, by1, cx: sx / n, cy: sy / n, d: g.polys.map(polyPath).join('') });
  }
  return groups;
}

// One part as SVG: 'ink' parts (from a photo) are filled line art; F13 parts are white shapes with black outlines.
export function partSvg(g, scale) {
  if (g.kind === 'ink') return `<path d="${g.d}" fill="#000" fill-rule="evenodd"/>`;
  const outline = `fill="#fff" stroke="#000" stroke-width="${(0.42 / scale).toFixed(3)}" stroke-linejoin="round"`;
  const path = g.smooth ? smoothPath : polyPath;
  return g.polys.map((p, k) => `<path d="${path(p)}" ${g.solid[k] ? 'fill="#000"' : outline}/>`).join('');
}

// A traced outline drawn as a designer would: a vertex where the outline turns sharply stays a corner, gentle bends
// (a wheel, an arch) become one smooth curve through it, and straight edges stay straight up to their midpoints.
const SHARP_TURN = (35 * Math.PI) / 180;
export function smoothPath(points) {
  const n = points.length;
  if (n < 3) return polyPath(points);
  const at = (i) => points[(i + n) % n];
  const mid = (i) => [(at(i)[0] + at(i + 1)[0]) / 2, (at(i)[1] + at(i + 1)[1]) / 2];
  const turn = (i) => {
    const [ax, ay] = at(i - 1), [bx, by] = at(i), [cx, cy] = at(i + 1);
    const a = Math.atan2(by - ay, bx - ax), b = Math.atan2(cy - by, cx - bx);
    return Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
  };
  const xy = ([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`;
  let d = `M${xy(mid(n - 1))}`;
  for (let i = 0; i < n; i++) d += turn(i) > SHARP_TURN ? `L${xy(at(i))}L${xy(mid(i))}` : `Q${xy(at(i))} ${xy(mid(i))}`;
  return `${d}Z`;
}

// ---------- F13 draws named parts, from words or from a photo ----------
const drawWithF13 = (prompt, image) => api('/api/f13/draw', image ? { prompt, image } : { prompt });
const analyseForFigure = (svg) => analyse(svg, { wMm: DRAWING_AREA_MM.w, hMm: DRAWING_AREA_MM.h, res: PX_PER_MM });

export async function f13Groups(plan, step, { style, general = false }) {
  const drawing = step('F13 Espresso draws each part as a separate named vector shape');
  // Exactly the listed parts: "a time machine" alone once came back as a car with a hood, tires and bumpers.
  const first = await drawWithF13(`${plan.object}, drawn as exactly these parts and nothing else: ${plan.parts.join(', ')}; ${style}, each part a separate named shape, no text, no background`);
  drawing.done();
  const tracing = step('Tracing each part into clean black line art');
  const analysis = await analyseWithExplodedFallback(first.svg, plan);
  const groups = groupsFromAnalysis(analysis, { general });
  tracing.done(`${groups.length} vector parts`);
  return groups;
}

// F13 redraws the photo itself as named vector parts. Returns null when it found fewer than 3 parts (the caller then
// falls back to Gemini line art).
export async function f13PhotoGroups(photo, { parts = [], general = false } = {}) {
  const request = general ? `${GENERAL_PHOTO_REQUEST}${parts.length ? `: ${parts.join(', ')}` : ''}` : PHOTO_REQUEST;
  const drawing = await drawWithF13(request, photo);
  const analysis = await analyseForFigure(drawing.svg);
  if (analysis.groups.length < 3) return null;
  return { groups: groupsFromAnalysis(analysis, { general }), svg: drawing.svg };
}
const PHOTO_REQUEST = 'only the main piece of furniture (leave out plants, pots, decor and anything around it), every separate piece (panel, shelf, leg, rail, door, drawer, handle…) as its own part';
const GENERAL_PHOTO_REQUEST = 'only the main object in the photo, whatever it is (leave out the background and anything around it), every separate piece as its own named part';

// Fewer than 3 parts usually means F13 drew one merged shape: ask once more for an exploded drawing, keep the better one.
async function analyseWithExplodedFallback(svg, plan) {
  const first = await analyseForFigure(svg);
  if (first.groups.length >= 3) return first;
  const exploded = await drawWithF13(`${plan.object}, exploded technical drawing showing separately: ${plan.parts.join(', ')}. Flat vector, each part its own named shape, no text`);
  const second = await analyseForFigure(exploded.svg);
  return second.groups.length > first.groups.length ? second : first;
}

// general (not furniture): traced pixel wobble is straightened into true lines.
function groupsFromAnalysis({ W, H, groups: named, regions }, { general = false } = {}) {
  const mmPerPx = 1 / PX_PER_MM;
  const groups = named.map((g) => ({ name: /^part$/i.test(g.name) ? 'Component' : g.name, polys: [], solid: [], area: g.area, kind: 'f13' }));
  const bySize = [...regions].sort((a, b) => b.px.length - a.px.length);
  for (const r of bySize) {
    const traced = simplify(trace(regionMask(r, W), r.bw, r.bh), 1.2, 120);
    const ring = general ? straighten(traced, STRAIGHT_PX) : traced;
    if (ring.length < 3) continue;
    groups[r.g].polys.push(ring.map(([x, y]) => [(r.mx + x + 0.5) * mmPerPx, (r.my + y + 0.5) * mmPerPx]));
    // Only compact specks are filled; thin parts (legs, rails, edges) keep an outline so line weight stays even.
    groups[r.g].solid.push(r.bw * mmPerPx < 2.2 && r.bh * mmPerPx < 2.2);
  }
  named.forEach((g, i) => {
    const largest = g.regions.sort((a, b) => b.px.length - a.px.length)[0];
    const anchor = deepest(largest, W, H);
    groups[i].ax = anchor.x * mmPerPx; groups[i].ay = anchor.y * mmPerPx;
  });
  // Draw order: biggest first, so white fills hide lines behind smaller parts on top.
  const order = bySize.map((r) => r.g).filter((g, i, all) => all.indexOf(g) === i);
  return order.map((i) => groups[i]).filter((g) => g.polys.length);
}

function regionMask(r, W) {
  const mask = new Uint8Array(r.bw * r.bh);
  for (const p of r.px) mask[(((p / W) | 0) - r.my) * r.bw + (p % W) - r.mx] = 1;
  return mask;
}

// ---------- From a photo: line art split into parts by Gemini's part boxes ----------
// Each black pixel of the line art belongs to the smallest part box that contains it (or the nearest box), then each
// part's pixels are traced on their own, so parts can move apart in the exploded view and export as separate CAD layers.
export async function vectorizeParts(artUrl, found) {
  const art = await lineArtPixels(artUrl);
  const ink = inkMask(art);
  if (!ink.bounds) throw new Error('the line drawing came back empty');
  const boxes = partBoxes(found, art, ink.bounds);
  const owner = assignPixelsToBoxes(ink.mask, art.W, art.H, boxes);
  const mm = mmPerPixel(ink.bounds);
  const groups = [];
  boxes.forEach((box, k) => {
    const part = traceOwnedPixels(owner, k, art.W, art.H);
    if (!part) return;
    const { x0, y0 } = ink.bounds;
    const anchor = box.pt || [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2];
    groups.push({
      name: box.name, kind: 'ink', area: part.area,
      polys: part.polys.map((poly) => poly.map(([x, y]) => [(x - x0) * mm, (y - y0) * mm])),
      ax: (anchor[0] - x0) * mm, ay: (anchor[1] - y0) * mm,
    });
  });
  return groups.sort((a, b) => b.area - a.area);
}

function whiteCanvas(img, W, H) {
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); ctx.drawImage(img, 0, 0, W, H);
  return { canvas, ctx };
}

async function lineArtPixels(url) {
  const img = await load(url);
  const s = Math.min(1, 1000 / Math.max(img.width, img.height));
  const W = Math.round(img.width * s), H = Math.round(img.height * s);
  return { W, H, rgba: whiteCanvas(img, W, H).ctx.getImageData(0, 0, W, H).data };
}

// Dark pixels (luminance < 150) and their bounding box, or bounds = null when the drawing is empty.
function inkMask({ W, H, rgba }) {
  const mask = new Uint8Array(W * H);
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let i = 0; i < W * H; i++) {
    const j = i * 4;
    if (0.3 * rgba[j] + 0.59 * rgba[j + 1] + 0.11 * rgba[j + 2] >= 150) continue;
    mask[i] = 1;
    const x = i % W, y = (i / W) | 0;
    if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
  }
  return { mask, bounds: x1 > x0 ? { x0, y0, x1, y1 } : null };
}

// Gemini boxes are [ymin, xmin, ymax, xmax] and points [y, x], both on a 0–1000 scale.
function partBoxes(found, { W, H }, bounds) {
  const boxes = found.filter((f) => Array.isArray(f.box) && f.box.length === 4).map((f) => ({
    name: f.name,
    y0: (f.box[0] / 1000) * H, x0: (f.box[1] / 1000) * W, y1: (f.box[2] / 1000) * H, x1: (f.box[3] / 1000) * W,
    pt: Array.isArray(f.point) ? [(f.point[1] / 1000) * W, (f.point[0] / 1000) * H] : null,
  }));
  if (!boxes.length) boxes.push({ name: 'Device', ...bounds, pt: null });
  for (const b of boxes) b.area = Math.max(1, (b.x1 - b.x0) * (b.y1 - b.y0));
  return boxes;
}

function assignPixelsToBoxes(mask, W, H, boxes) {
  const owner = new Int16Array(W * H).fill(-1);
  for (let i = 0; i < W * H; i++) {
    if (!mask[i]) continue;
    const x = i % W, y = (i / W) | 0;
    const inside = smallestBoxContaining(boxes, x, y);
    owner[i] = inside >= 0 ? inside : nearestBox(boxes, x, y);
  }
  return owner;
}

function smallestBoxContaining(boxes, x, y) {
  let best = -1, bestArea = Infinity;
  boxes.forEach((b, k) => { if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && b.area < bestArea) { bestArea = b.area; best = k; } });
  return best;
}

function nearestBox(boxes, x, y) {
  let best = -1, bestDist = Infinity;
  boxes.forEach((b, k) => {
    const dx = Math.max(b.x0 - x, 0, x - b.x1), dy = Math.max(b.y0 - y, 0, y - b.y1), d = dx * dx + dy * dy;
    if (d < bestDist) { bestDist = d; best = k; }
  });
  return best;
}

// Scale so the drawing fills DRAWING_AREA_MM (keeping its aspect ratio).
const mmPerPixel = ({ x0, y0, x1, y1 }) => DRAWING_AREA_MM.w / Math.max(x1 - x0, ((y1 - y0) * DRAWING_AREA_MM.w) / DRAWING_AREA_MM.h);

// The pixels owned by one part, traced by ImageTracer into polygons in line-art pixel coordinates (null if too few).
function traceOwnedPixels(owner, k, W, H) {
  const bounds = ownedBounds(owner, k, W, H);
  if (bounds.n < 30) return null;
  const pad = 2;
  const crop = ownedCrop(owner, k, W, H, bounds, pad);
  const polys = tracedPolygons(crop).map((poly) => poly.map(([x, y]) => [bounds.x0 + x - pad, bounds.y0 + y - pad]));
  return polys.length ? { polys, area: bounds.n } : null;
}

function ownedBounds(owner, k, W, H) {
  let x0 = W, y0 = H, x1 = 0, y1 = 0, n = 0;
  for (let i = 0; i < W * H; i++) {
    if (owner[i] !== k) continue;
    const x = i % W, y = (i / W) | 0;
    n++; if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1, n };
}

// Black-on-white image of one part's pixels, with a white border of pad px.
function ownedCrop(owner, k, W, H, { x0, y0, x1, y1 }, pad) {
  const cw = x1 - x0 + 1 + pad * 2, ch = y1 - y0 + 1 + pad * 2;
  const crop = new ImageData(cw, ch);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const gx = x0 + x - pad, gy = y0 + y - pad, j = (y * cw + x) * 4;
    const on = gx >= 0 && gy >= 0 && gx < W && gy < H && owner[gy * W + gx] === k;
    crop.data[j] = crop.data[j + 1] = crop.data[j + 2] = on ? 0 : 255; crop.data[j + 3] = 255;
  }
  return crop;
}

const TRACER_OPTIONS = { pal: [{ r: 0, g: 0, b: 0, a: 255 }, { r: 255, g: 255, b: 255, a: 255 }], numberofcolors: 2, colorquantcycles: 1, pathomit: 6, ltres: 0.6, qtres: 0.6, blurradius: 0, linefilter: true };

function tracedPolygons(imageData) {
  const traced = ImageTracer.imagedataToTracedata(imageData, TRACER_OPTIONS);
  const blackLayer = traced.layers[traced.palette.findIndex((p) => p.r < 128)] || [];
  return blackLayer.map(segmentsToPoints).filter((pts) => pts.length >= 3);
}

// ImageTracer path → points: lines as-is, quadratic curves sampled at t = 0.5 and 1.
function segmentsToPoints(path) {
  const pts = [];
  for (const sg of path.segments) {
    if (!pts.length) pts.push([sg.x1, sg.y1]);
    if (sg.type === 'L') { pts.push([sg.x2, sg.y2]); continue; }
    for (const t of [0.5, 1]) {
      const u = 1 - t;
      pts.push([u * u * sg.x1 + 2 * u * t * sg.x2 + t * t * sg.x3, u * u * sg.y1 + 2 * u * t * sg.y2 + t * t * sg.y3]);
    }
  }
  return pts;
}
