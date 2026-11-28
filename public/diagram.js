// F13 drawing → named regions: renders each named part alone to find which part covers every pixel, merges parts
// with the same name, drops specks, ignores the paper background. Shared by Touch Diagrams and FIG.1.
import { parseSvg } from './rig.js';
import { partName, raster } from './parts.js';

// ---------- Analyse the F13 drawing: which named part covers each pixel ----------
export async function analyse(svgText, { wMm, hMm, res = 4 } = {}) {
  const RES = res;
  const svg = parseSvg(svgText);
  const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:-99999px;top:0;width:800px;height:800px;visibility:hidden';
  svg.setAttribute('width', 800); svg.setAttribute('height', 800);
  host.append(svg); document.body.append(host);
  try {
    let bb = svg.getBBox();
    svg.setAttribute('preserveAspectRatio', 'none');
    // Crop to what is actually drawn (F13 drawings can carry empty margins), then size to fill the sheet area.
    {
      svg.setAttribute('viewBox', [bb.x, bb.y, bb.width, bb.height].join(' '));
      const tw = 400, th = Math.max(20, Math.round((400 * bb.height) / bb.width)), t = (await raster(svg, tw, th)).data;
      let x0 = tw, y0 = th, x1 = 0, y1 = 0;
      for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) { const j = (y * tw + x) * 4; if (t[j + 3] > 20 && !(t[j] > 240 && t[j + 1] > 240 && t[j + 2] > 240)) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; } }
      if (x1 > x0 && y1 > y0) { const sx = bb.width / tw, sy = bb.height / th; bb = { x: bb.x + (x0 - 2) * sx, y: bb.y + (y0 - 2) * sy, width: (x1 - x0 + 5) * sx, height: (y1 - y0 + 5) * sy }; }
    }
    svg.setAttribute('viewBox', [bb.x, bb.y, bb.width, bb.height].join(' '));
    const s = Math.min((wMm * RES) / bb.width, (hMm * RES) / bb.height);
    const W = Math.round(bb.width * s), H = Math.round(bb.height * s);
    const parts = [];
    // Use the innermost named parts: F13 sometimes wraps everything in one named group ("picture") around the real parts.
    const named = [...svg.querySelectorAll('[data-part], g[id^="component-"]')];
    for (const e of named) if (!named.some((o) => o !== e && e.contains(o))) parts.push({ el: e, name: (partName(e) || 'part').replace(/^\w/, (c) => c.toUpperCase()) });
    // Group parts with the same name (12 chloroplasts are one key entry).
    const groupOf = new Map(), groups = [];
    for (const p of parts) { const k = p.name.toLowerCase(); if (!groupOf.has(k)) { groupOf.set(k, groups.length); groups.push({ name: p.name, area: 0 }); } p.g = groupOf.get(k); }
    const hide = (keep) => { for (const p of parts) p.el.style.display = keep === 'all' || p === keep ? '' : 'none'; };
    hide(null); const base = (await raster(svg, W, H)).data;
    // Unnamed near-white fills are the paper background, not a part.
    const white = (d, j) => d[j] > 240 && d[j + 1] > 240 && d[j + 2] > 240;
    const paper = new Uint8Array(base.length / 4);
    for (let j = 0; j < base.length; j += 4) if (base[j + 3] > 100 && white(base, j)) paper[j / 4] = 1;
    hide('all'); const full = await raster(svg, W, H); const hi = await raster(svg, W * 2, H * 2);
    const N = W * H, lab = new Int16Array(N).fill(-1), F = full.data;
    for (let k = 0; k < parts.length; k++) {
      hide(parts[k]);
      const r = (await raster(svg, W, H)).data;
      for (let i = 0; i < N; i++) { const j = i * 4; if (r[j + 3] > 100 && (base[j + 3] < 100 || Math.abs(r[j] - base[j]) + Math.abs(r[j + 1] - base[j + 1]) + Math.abs(r[j + 2] - base[j + 2]) > 48)) lab[i] = parts[k].g; }
    }
    hide('all');
    // Unnamed strokes and edges take the neighboring part.
    for (let pass = 0; pass < 6; pass++) for (let i = 0; i < N; i++) if (lab[i] < 0 && F[i * 4 + 3] > 100 && !paper[i]) {
      const x = i % W; lab[i] = x > 0 && lab[i - 1] >= 0 ? lab[i - 1] : x < W - 1 && lab[i + 1] >= 0 ? lab[i + 1] : i >= W && lab[i - W] >= 0 ? lab[i - W] : i < N - W && lab[i + W] >= 0 ? lab[i + W] : -1;
    }
    // Connected regions per part; specks merge into a neighbor.
    const comp = new Int32Array(N).fill(-1), regions = [];
    for (let i = 0; i < N; i++) {
      if (lab[i] < 0 || comp[i] >= 0) continue;
      const id = regions.length, px = [i]; comp[i] = id;
      for (let q = 0; q < px.length; q++) { const p = px[q], x = p % W; for (const nb of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) if (nb >= 0 && nb < N && comp[nb] < 0 && lab[nb] === lab[i]) { comp[nb] = id; px.push(nb); } }
      regions.push({ id, g: lab[i], px, alive: true });
    }
    for (const r of regions) {
      if (r.px.length >= 10) continue;
      let to = -1;
      for (const p of r.px) { const x = p % W; for (const nb of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) if (nb >= 0 && nb < N && comp[nb] >= 0 && comp[nb] !== r.id && regions[comp[nb]].alive) { to = comp[nb]; break; } if (to >= 0) break; }
      if (to >= 0) { for (const p of r.px) { comp[p] = to; lab[p] = regions[to].g; } regions[to].px.push(...r.px); }
      else for (const p of r.px) { comp[p] = -1; lab[p] = -1; }
      r.alive = false; r.px = [];
    }
    const live = regions.filter((r) => r.alive);
    for (const r of live) {
      groups[r.g].area += r.px.length;
      let mx = W, my = H, Mx = 0, My = 0;
      for (const p of r.px) { const x = p % W, y = (p / W) | 0; if (x < mx) mx = x; if (y < my) my = y; if (x > Mx) Mx = x; if (y > My) My = y; }
      Object.assign(r, { mx, my, bw: Mx - mx + 1, bh: My - my + 1 });
    }
    // Drop part names that ended up with no visible pixels.
    const used = groups.map((g, i) => (g.area > 0 ? i : -1)).filter((i) => i >= 0);
    const remap = new Map(used.map((g, n) => [g, n]));
    const G = used.map((i) => ({ ...groups[i], regions: [] }));
    for (const r of live) { r.g = remap.get(r.g); G[r.g].regions.push(r); }
    for (let i = 0; i < N; i++) lab[i] = lab[i] >= 0 && remap.has(lab[i]) ? remap.get(lab[i]) : -1;
    return { W, H, lab, groups: G, regions: live, color: hi.canvas };
  } finally { host.remove(); }
}

// Deepest point inside a region (chamfer distance), to place a braille label where it has the most room.
export function deepest(r, W, H, lab) {
  const w = r.bw + 2, h = r.bh + 2, d = new Float32Array(w * h);
  const inR = new Set(r.px);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const gx = r.mx + x - 1, gy = r.my + y - 1; d[y * w + x] = gx >= 0 && gy >= 0 && gx < W && gy < H && inR.has(gy * W + gx) ? 1e9 : 0; }
  for (let y = 1; y < h; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (d[i]) d[i] = Math.min(d[i], d[i - 1] + 1, d[i - w] + 1, d[i - w - 1] + 1.4, d[i - w + 1] + 1.4); }
  for (let y = h - 2; y >= 0; y--) for (let x = w - 2; x >= 1; x--) { const i = y * w + x; if (d[i]) d[i] = Math.min(d[i], d[i + 1] + 1, d[i + w] + 1, d[i + w + 1] + 1.4, d[i + w - 1] + 1.4); }
  let best = 0, bi = 0;
  for (let i = 0; i < d.length; i++) if (d[i] > best && d[i] < 1e8) { best = d[i]; bi = i; }
  return { x: r.mx + (bi % w) - 1, y: r.my + ((bi / w) | 0) - 1, r: best };
}

