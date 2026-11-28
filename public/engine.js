// Parts engine shared by FIG.1 (patent figures) and Assemble (instruction manuals): an object becomes a list of
// separate vector parts, either from a photo (Gemini line art → per-part ImageTracer vectors) or from words (F13).
/* global ImageTracer */
import { trace, simplify } from './parts.js';
import { analyse, deepest } from './diagram.js';

export const RES = 4; // px per mm for F13 analysis
export const FIGBOX = { w: 150, h: 175 };
export async function api(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error || `HTTP ${r.status}`);
  return d;
}
export function el(tag, props = {}, ...kids) { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids.filter((k) => k != null)); return e; }
export const load = (src) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });

// Bounding box, centroid and SVG path of every part (mm).
export function geometry(groups) {
  for (const g of groups) {
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity, sx = 0, sy = 0, n = 0;
    for (const p of g.polys) for (const [x, y] of p) { bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x); by1 = Math.max(by1, y); sx += x; sy += y; n++; }
    Object.assign(g, { bx0, by0, bx1, by1, cx: sx / n, cy: sy / n, d: g.polys.map((p) => 'M' + p.map((q) => q.map((v) => v.toFixed(2)).join(' ')).join('L') + 'Z').join('') });
  }
  return groups;
}
// One part as SVG (ink = filled line art from a photo; f13 = white shapes with black outlines).
export function partSvg(g, s) {
  if (g.kind === 'ink') return `<path d="${g.d}" fill="#000" fill-rule="evenodd"/>`;
  return g.polys.map((p, k) => { const d = 'M' + p.map((q) => q.map((v) => v.toFixed(2)).join(' ')).join('L') + 'Z'; return g.solid[k] ? `<path d="${d}" fill="#000"/>` : `<path d="${d}" fill="#fff" stroke="#000" stroke-width="${(0.42 / s).toFixed(3)}" stroke-linejoin="round"/>`; }).join('');
}

export async function f13Groups(plan, step, { style = 'technical patent-style line drawing, perspective view' } = {}) {
  const s2 = step('F13 Espresso draws each part as a separate named vector shape');
  const d = await api('/api/generate', { prompt: `${plan.object}: ${plan.parts.join(', ')}; ${style}, each part a separate named shape, no text, no background`, subject: plan.object });
  s2.done();
  const s3 = step('Tracing each part into clean black line art');
  let A = await analyse(d.svg, { wMm: FIGBOX.w, hMm: FIGBOX.h, res: RES });
  if (A.groups.length < 3) {
    const d2 = await api('/api/generate', { prompt: `${plan.object}, exploded technical drawing showing separately: ${plan.parts.join(', ')}. Flat vector, each part its own named shape, no text`, subject: plan.object });
    const B = await analyse(d2.svg, { wMm: FIGBOX.w, hMm: FIGBOX.h, res: RES });
    if (B.groups.length > A.groups.length) A = B;
  }
  const k = 1 / RES, { W, H, lab } = A;
  const groups = A.groups.map((g) => ({ name: /^part$/i.test(g.name) ? 'Component' : g.name, polys: [], solid: [], area: g.area, kind: 'f13' }));
  for (const r of [...A.regions].sort((a, b) => b.px.length - a.px.length)) {
    const mask = new Uint8Array(r.bw * r.bh);
    for (const p of r.px) mask[(((p / W) | 0) - r.my) * r.bw + (p % W) - r.mx] = 1;
    const ring = simplify(trace(mask, r.bw, r.bh), 1.2, 120);
    if (ring.length < 3) continue;
    groups[r.g].polys.push(ring.map(([x, y]) => [(r.mx + x + 0.5) * k, (r.my + y + 0.5) * k]));
    // Only compact specks are filled; thin parts (legs, rails, edges) keep an outline so line weight stays even.
    groups[r.g].solid.push(r.bw * k < 2.2 && r.bh * k < 2.2);
  }
  A.groups.forEach((g, i) => { const r = g.regions.sort((a, b) => b.px.length - a.px.length)[0]; const p = deepest(r, W, H, lab); groups[i].ax = p.x * k; groups[i].ay = p.y * k; });
  // Draw order: biggest first (white fills hide lines behind smaller parts on top).
  const order = [...A.regions].sort((a, b) => b.px.length - a.px.length).map((r) => r.g).filter((g, i, a) => a.indexOf(g) === i);
  s3.done(`${groups.length} vector parts`);
  return order.map((i) => groups[i]).filter((g) => g.polys.length);
}

export async function shrink(blob, max = 1024) {
  const img = await load(URL.createObjectURL(blob));
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * s), height: Math.round(img.height * s) });
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.88);
}
// Each black pixel of the line art belongs to the smallest part box that contains it (or the nearest box), then each
// part's pixels are traced on their own, so parts can move apart in the exploded view and export as separate CAD layers.
export async function vectorizeParts(artUrl, found) {
  const img = await load(artUrl);
  const s = Math.min(1, 1000 / Math.max(img.width, img.height));
  const W = Math.round(img.width * s), H = Math.round(img.height * s);
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(img, 0, 0, W, H);
  const src = g.getImageData(0, 0, W, H).data;
  const black = new Uint8Array(W * H);
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let i = 0; i < W * H; i++) {
    const j = i * 4, lum = 0.3 * src[j] + 0.59 * src[j + 1] + 0.11 * src[j + 2];
    if (lum < 150) { black[i] = 1; const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  }
  if (x1 <= x0) throw new Error('the line drawing came back empty');
  const boxes = found.filter((f) => Array.isArray(f.box) && f.box.length === 4).map((f) => ({ name: f.name, y0: (f.box[0] / 1000) * H, x0: (f.box[1] / 1000) * W, y1: (f.box[2] / 1000) * H, x1: (f.box[3] / 1000) * W, pt: Array.isArray(f.point) ? [(f.point[1] / 1000) * W, (f.point[0] / 1000) * H] : null }));
  if (!boxes.length) boxes.push({ name: 'Device', x0, y0, x1, y1, pt: null });
  for (const b of boxes) b.area = Math.max(1, (b.x1 - b.x0) * (b.y1 - b.y0));
  const owner = new Int16Array(W * H).fill(-1);
  for (let i = 0; i < W * H; i++) {
    if (!black[i]) continue;
    const x = i % W, y = (i / W) | 0;
    let best = -1, ba = Infinity;
    boxes.forEach((b, k) => { if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && b.area < ba) { ba = b.area; best = k; } });
    if (best < 0) { let bd = Infinity; boxes.forEach((b, k) => { const dx = Math.max(b.x0 - x, 0, x - b.x1), dy = Math.max(b.y0 - y, 0, y - b.y1), d = dx * dx + dy * dy; if (d < bd) { bd = d; best = k; } }); }
    owner[i] = best;
  }
  const mm = FIGBOX.w / Math.max(x1 - x0, ((y1 - y0) * FIGBOX.w) / FIGBOX.h);
  const groups = [];
  for (let k = 0; k < boxes.length; k++) {
    let bx0 = W, by0 = H, bx1 = 0, by1 = 0, n = 0;
    for (let i = 0; i < W * H; i++) if (owner[i] === k) { const x = i % W, y = (i / W) | 0; n++; if (x < bx0) bx0 = x; if (y < by0) by0 = y; if (x > bx1) bx1 = x; if (y > by1) by1 = y; }
    if (n < 30) continue;
    const pad = 2, cw = bx1 - bx0 + 1 + pad * 2, ch = by1 - by0 + 1 + pad * 2;
    const crop = new ImageData(cw, ch);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const gx = bx0 + x - pad, gy = by0 + y - pad, on = gx >= 0 && gy >= 0 && gx < W && gy < H && owner[gy * W + gx] === k, j = (y * cw + x) * 4;
      crop.data[j] = crop.data[j + 1] = crop.data[j + 2] = on ? 0 : 255; crop.data[j + 3] = 255;
    }
    const td = ImageTracer.imagedataToTracedata(crop, { pal: [{ r: 0, g: 0, b: 0, a: 255 }, { r: 255, g: 255, b: 255, a: 255 }], numberofcolors: 2, colorquantcycles: 1, pathomit: 6, ltres: 0.6, qtres: 0.6, blurradius: 0, linefilter: true });
    const layer = td.layers[td.palette.findIndex((p) => p.r < 128)] || [];
    const polys = [];
    for (const path of layer) {
      const pts = [];
      for (const sg of path.segments) {
        if (!pts.length) pts.push([sg.x1, sg.y1]);
        if (sg.type === 'L') pts.push([sg.x2, sg.y2]);
        else { for (const t of [0.5, 1]) { const u = 1 - t; pts.push([u * u * sg.x1 + 2 * u * t * sg.x2 + t * t * sg.x3, u * u * sg.y1 + 2 * u * t * sg.y2 + t * t * sg.y3]); } }
      }
      if (pts.length >= 3) polys.push(pts.map(([x, y]) => [(bx0 + x - pad - x0) * mm, (by0 + y - pad - y0) * mm]));
    }
    if (!polys.length) continue;
    const b = boxes[k], pt = b.pt || [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    groups.push({ name: b.name, polys, kind: 'ink', area: n, ax: (pt[0] - x0) * mm, ay: (pt[1] - y0) * mm });
  }
  return groups.sort((a, b) => b.area - a.area);
}

