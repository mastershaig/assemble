// F13 drawing → named regions. Each named part is rendered alone to find which part covers every pixel; parts with
// the same name are merged, specks dropped, the paper background ignored. Used by the engine to turn F13's
// data-part groups into separate vector parts with label anchor points.
import { parseSvg, partName, raster } from './svg.js';

const OPAQUE = 100;
const SPECK_PX = 10;

export async function analyse(svgText, { wMm, hMm, res = 4 } = {}) {
  const svg = parseSvg(svgText);
  const host = offscreenHost(svg);
  try {
    const bb = await cropToDrawing(svg);
    svg.setAttribute('viewBox', [bb.x, bb.y, bb.width, bb.height].join(' '));
    const s = Math.min((wMm * res) / bb.width, (hMm * res) / bb.height);
    const W = Math.round(bb.width * s), H = Math.round(bb.height * s);
    const parts = innermostNamedParts(svg);
    const groups = groupByName(parts);
    const show = (keep) => { for (const p of parts) p.el.style.display = keep === 'all' || p === keep ? '' : 'none'; };
    show(null);
    const base = (await raster(svg, W, H)).data;
    const paper = paperMask(base);
    show('all');
    const full = (await raster(svg, W, H)).data;
    const lab = await labelPixels(svg, parts, show, base, W, H);
    show('all');
    fillUnlabelled(lab, full, paper, W, H);
    const { regions, comp } = connectedRegions(lab, W, H);
    mergeSpecks(regions, comp, lab, W, H);
    const live = regions.filter((r) => r.alive);
    measureRegions(live, groups, W, H);
    return { W, H, ...dropEmptyGroups(groups, live) };
  } finally { host.remove(); }
}

// Deepest point inside a region (chamfer distance transform): where a part's label anchor has the most room.
export function deepest(r, W, H) {
  const w = r.bw + 2, h = r.bh + 2, d = new Float32Array(w * h);
  const inRegion = new Set(r.px);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const gx = r.mx + x - 1, gy = r.my + y - 1;
    d[y * w + x] = gx >= 0 && gy >= 0 && gx < W && gy < H && inRegion.has(gy * W + gx) ? 1e9 : 0;
  }
  for (let y = 1; y < h; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (d[i]) d[i] = Math.min(d[i], d[i - 1] + 1, d[i - w] + 1, d[i - w - 1] + 1.4, d[i - w + 1] + 1.4); }
  for (let y = h - 2; y >= 0; y--) for (let x = w - 2; x >= 1; x--) { const i = y * w + x; if (d[i]) d[i] = Math.min(d[i], d[i + 1] + 1, d[i + w] + 1, d[i + w + 1] + 1.4, d[i + w - 1] + 1.4); }
  let best = 0, bi = 0;
  for (let i = 0; i < d.length; i++) if (d[i] > best && d[i] < 1e8) { best = d[i]; bi = i; }
  return { x: r.mx + (bi % w) - 1, y: r.my + ((bi / w) | 0) - 1, r: best };
}

// ---------- Steps ----------
function offscreenHost(svg) {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-99999px;top:0;width:800px;height:800px;visibility:hidden';
  svg.setAttribute('width', 800); svg.setAttribute('height', 800);
  host.append(svg); document.body.append(host);
  return host;
}

const isWhite = (d, j) => d[j] > 240 && d[j + 1] > 240 && d[j + 2] > 240;

// F13 drawings can carry empty margins: find the box of what is actually drawn (non-white pixels) in SVG units.
async function cropToDrawing(svg) {
  const bb = svg.getBBox();
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('viewBox', [bb.x, bb.y, bb.width, bb.height].join(' '));
  const tw = 400, th = Math.max(20, Math.round((400 * bb.height) / bb.width));
  const t = (await raster(svg, tw, th)).data;
  let x0 = tw, y0 = th, x1 = 0, y1 = 0;
  for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
    const j = (y * tw + x) * 4;
    if (t[j + 3] > 20 && !isWhite(t, j)) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  }
  if (!(x1 > x0 && y1 > y0)) return bb;
  const sx = bb.width / tw, sy = bb.height / th;
  return { x: bb.x + (x0 - 2) * sx, y: bb.y + (y0 - 2) * sy, width: (x1 - x0 + 5) * sx, height: (y1 - y0 + 5) * sy };
}

// The innermost named parts: F13 sometimes wraps everything in one named group ("picture") around the real parts.
function innermostNamedParts(svg) {
  const named = [...svg.querySelectorAll('[data-part], g[id^="component-"]')];
  return named.filter((e) => !named.some((o) => o !== e && e.contains(o)))
    .map((e) => ({ el: e, name: (partName(e) || 'part').replace(/^\w/, (c) => c.toUpperCase()) }));
}

// Parts with the same name become one group (four legs are one inventory entry). Sets p.g on every part.
function groupByName(parts) {
  const indexOf = new Map(), groups = [];
  for (const p of parts) {
    const key = p.name.toLowerCase();
    if (!indexOf.has(key)) { indexOf.set(key, groups.length); groups.push({ name: p.name, area: 0 }); }
    p.g = indexOf.get(key);
  }
  return groups;
}

// Unnamed near-white fills are the paper background, not a part.
function paperMask(base) {
  const paper = new Uint8Array(base.length / 4);
  for (let j = 0; j < base.length; j += 4) if (base[j + 3] > OPAQUE && isWhite(base, j)) paper[j / 4] = 1;
  return paper;
}

// A pixel belongs to a part when rendering that part alone changes it compared with the unnamed base drawing.
async function labelPixels(svg, parts, show, base, W, H) {
  const N = W * H, lab = new Int16Array(N).fill(-1);
  for (const part of parts) {
    show(part);
    const r = (await raster(svg, W, H)).data;
    for (let i = 0; i < N; i++) {
      const j = i * 4;
      const changed = base[j + 3] < OPAQUE || Math.abs(r[j] - base[j]) + Math.abs(r[j + 1] - base[j + 1]) + Math.abs(r[j + 2] - base[j + 2]) > 48;
      if (r[j + 3] > OPAQUE && changed) lab[i] = part.g;
    }
  }
  return lab;
}

const neighbours4 = (p, W, N) => { const x = p % W; return [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W].filter((nb) => nb >= 0 && nb < N); };

// Unnamed strokes and edges take the label of a neighbouring part.
function fillUnlabelled(lab, full, paper, W, H) {
  const N = W * H;
  for (let pass = 0; pass < 6; pass++) for (let i = 0; i < N; i++) {
    if (lab[i] >= 0 || full[i * 4 + 3] <= OPAQUE || paper[i]) continue;
    const x = i % W;
    lab[i] = x > 0 && lab[i - 1] >= 0 ? lab[i - 1] : x < W - 1 && lab[i + 1] >= 0 ? lab[i + 1] : i >= W && lab[i - W] >= 0 ? lab[i - W] : i < N - W && lab[i + W] >= 0 ? lab[i + W] : -1;
  }
}

// 4-connected regions of equal label (flood fill); comp maps each pixel to its region index.
function connectedRegions(lab, W, H) {
  const N = W * H, comp = new Int32Array(N).fill(-1), regions = [];
  for (let i = 0; i < N; i++) {
    if (lab[i] < 0 || comp[i] >= 0) continue;
    const id = regions.length, px = [i];
    comp[i] = id;
    for (let q = 0; q < px.length; q++) for (const nb of neighbours4(px[q], W, N)) if (comp[nb] < 0 && lab[nb] === lab[i]) { comp[nb] = id; px.push(nb); }
    regions.push({ id, g: lab[i], px, alive: true });
  }
  return { regions, comp };
}

// Regions under SPECK_PX pixels join the first neighbouring live region, or are erased when isolated.
function mergeSpecks(regions, comp, lab, W, H) {
  const N = W * H;
  for (const r of regions) {
    if (r.px.length >= SPECK_PX) continue;
    const to = firstLiveNeighbour(r, regions, comp, W, N);
    if (to >= 0) { for (const p of r.px) { comp[p] = to; lab[p] = regions[to].g; } regions[to].px.push(...r.px); }
    else for (const p of r.px) { comp[p] = -1; lab[p] = -1; }
    r.alive = false; r.px = [];
  }
}

function firstLiveNeighbour(r, regions, comp, W, N) {
  for (const p of r.px) for (const nb of neighbours4(p, W, N)) if (comp[nb] >= 0 && comp[nb] !== r.id && regions[comp[nb]].alive) return comp[nb];
  return -1;
}

// Pixel area per group and bounding box (mx, my, bw, bh) per region.
function measureRegions(live, groups, W, H) {
  for (const r of live) {
    groups[r.g].area += r.px.length;
    let mx = W, my = H, Mx = 0, My = 0;
    for (const p of r.px) { const x = p % W, y = (p / W) | 0; if (x < mx) mx = x; if (y < my) my = y; if (x > Mx) Mx = x; if (y > My) My = y; }
    Object.assign(r, { mx, my, bw: Mx - mx + 1, bh: My - my + 1 });
  }
}

// Drop part names that ended up with no visible pixels, renumbering groups and regions.
function dropEmptyGroups(groups, live) {
  const used = groups.map((g, i) => (g.area > 0 ? i : -1)).filter((i) => i >= 0);
  const remap = new Map(used.map((g, n) => [g, n]));
  const kept = used.map((i) => ({ ...groups[i], regions: [] }));
  for (const r of live) { r.g = remap.get(r.g); kept[r.g].regions.push(r); }
  return { groups: kept, regions: live };
}
