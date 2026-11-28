// F13 drawing → physics pieces. Each named vector part (and chunks of big parts) becomes a polygon with a
// pixel-exact texture; touching pieces and ground contacts are reported so a game can glue them together.
import { parseSvg } from './rig.js';

const load = (src) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });

// Espresso names parts as data-part="x" or <g id="component-N"> with a <!--name--> comment.
export function partName(el) {
  const dp = el.getAttribute?.('data-part');
  if (dp) return dp.replace(/[-_]+/g, ' ');
  if (/^component-\d+$/.test(el.getAttribute?.('id') || '')) {
    const w = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_COMMENT);
    const c = w.nextNode();
    return c ? c.nodeValue.trim() : 'part';
  }
  return null;
}
export async function raster(svg, w, h) {
  svg.setAttribute('width', w); svg.setAttribute('height', h);
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
  try {
    const img = await load(url);
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, w, h);
    return { canvas: c, data: g.getImageData(0, 0, w, h).data };
  } finally { URL.revokeObjectURL(url); }
}

export async function piecesFrom(svgText, { cx, ground, maxH, maxW, crackAt = 0.09, crackSize = 0.05, maxCracks = 7, maxPieces = 70 } = {}) {
  const svg = parseSvg(svgText);
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-99999px;top:0;width:800px;height:800px;visibility:hidden';
  svg.setAttribute('width', 800); svg.setAttribute('height', 800);
  host.append(svg); document.body.append(host);
  try {
    const bb = svg.getBBox();
    svg.setAttribute('viewBox', [bb.x, bb.y, bb.width, bb.height].join(' '));
    svg.setAttribute('preserveAspectRatio', 'none');
    const s = Math.min(maxH / bb.height, maxW / bb.width);
    const W = Math.max(40, Math.round(bb.width * s)), H = Math.max(40, Math.round(bb.height * s));
    const parts = [];
    for (const el of svg.querySelectorAll('[data-part], g[id^="component-"]')) if (!parts.some((p) => p.el.contains(el))) parts.push({ el, name: partName(el) });
    const hide = (keep) => { for (const p of parts) p.el.style.display = p === keep || keep === 'all' ? '' : 'none'; };
    // Who covers each pixel: the base (unnamed strokes) first, then each named part on top in drawing order.
    hide(null); const base = await raster(svg, W, H);
    hide('all'); const full = await raster(svg, W, H); const hi = await raster(svg, W * 2, H * 2);
    const N = W * H, label = new Int16Array(N).fill(-1), names = ['body'];
    const A = base.data, F = full.data;
    for (let i = 0; i < N; i++) if (A[i * 4 + 3] > 100) label[i] = 0;
    for (let k = 0; k < parts.length; k++) {
      hide(parts[k]);
      const r = (await raster(svg, W, H)).data;
      names.push(parts[k].name || 'part');
      for (let i = 0; i < N; i++) {
        const j = i * 4;
        if (r[j + 3] > 100 && (A[j + 3] < 100 || Math.abs(r[j] - A[j]) + Math.abs(r[j + 1] - A[j + 1]) + Math.abs(r[j + 2] - A[j + 2]) > 48)) label[i] = k + 1;
      }
    }
    hide('all');
    // Edge pixels that are drawn but unlabeled take a neighbor's label.
    for (let pass = 0; pass < 3; pass++) for (let i = 0; i < N; i++) if (label[i] < 0 && F[i * 4 + 3] > 100) {
      const x = i % W;
      label[i] = (x > 0 && label[i - 1] >= 0 ? label[i - 1] : x < W - 1 && label[i + 1] >= 0 ? label[i + 1] : i >= W && label[i - W] >= 0 ? label[i - W] : i < N - W && label[i + W] >= 0 ? label[i + W] : -1);
    }
    let total = 0;
    const area = new Map();
    for (let i = 0; i < N; i++) if (label[i] >= 0) { total++; area.set(label[i], (area.get(label[i]) || 0) + 1); }
    if (total < 200) throw new Error('F13 drew nothing to smash');
    // Big parts crack into chunks (nearest of a few random seeds), so even simple drawings break satisfyingly.
    let next = names.length;
    for (const [lab, a] of area) {
      if (a < total * crackAt) continue;
      const n = Math.max(2, Math.min(maxCracks, Math.round(a / (total * crackSize))));
      const px = []; for (let i = 0; i < N; i++) if (label[i] === lab) px.push(i);
      const seeds = Array.from({ length: n }, () => px[(Math.random() * px.length) | 0]).map((i) => [i % W, (i / W) | 0]);
      const ids = seeds.map((_, k) => (k === 0 ? lab : next++));
      for (let k = 1; k < n; k++) names[ids[k]] = names[lab];
      for (const i of px) { const x = i % W, y = (i / W) | 0; let best = 0, bd = Infinity; for (let k = 0; k < n; k++) { const d = (x - seeds[k][0]) ** 2 + (y - seeds[k][1]) ** 2; if (d < bd) { bd = d; best = k; } } label[i] = ids[best]; }
    }
    // Connected pieces (4-neighbor, same label).
    const comp = new Int32Array(N).fill(-1), comps = [];
    for (let i = 0; i < N; i++) {
      if (label[i] < 0 || comp[i] >= 0) continue;
      const id = comps.length, px = [i], lab = label[i]; comp[i] = id;
      for (let q = 0; q < px.length; q++) {
        const p = px[q], x = p % W;
        for (const nb of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) if (nb >= 0 && nb < N && comp[nb] < 0 && label[nb] === lab) { comp[nb] = id; px.push(nb); }
      }
      comps.push({ id, lab, px, alive: true });
    }
    const neighbors = (c) => {
      const m = new Map(); let edge = false;
      for (const p of c.px) {
        const x = p % W;
        for (const nb of [x > 0 ? p - 1 : -2, x < W - 1 ? p + 1 : -2, p - W, p + W]) {
          if (nb < 0 || nb >= N) { edge = true; continue; }
          const o = comp[nb];
          if (o < 0) edge = true; else if (o !== c.id) m.set(o, (m.get(o) || 0) + 1);
        }
      }
      return { m, edge };
    };
    const merge = (c, into) => { for (const p of c.px) comp[p] = into.id; into.px.push(...c.px); c.alive = false; c.px = []; };
    const minA = Math.max(70, total * 0.004);
    for (let pass = 0; pass < 4; pass++) {
      for (const c of comps) {
        if (!c.alive) continue;
        const { m, edge } = neighbors(c);
        const best = [...m].sort((a, b) => b[1] - a[1])[0];
        // Tiny bits and pieces fully enclosed by one other piece become decoration on that piece.
        if (best && (c.px.length < minA || (!edge && m.size === 1))) merge(c, comps[best[0]]);
      }
    }
    let live = comps.filter((c) => c.alive);
    while (live.length > maxPieces) {
      const c = live.sort((a, b) => a.px.length - b.px.length)[0];
      const best = [...neighbors(c).m].sort((a, b) => b[1] - a[1])[0];
      if (best) merge(c, comps[best[0]]); else c.alive = false;
      live = comps.filter((x) => x.alive);
    }
    // Each piece: an outline polygon (for physics) and a pixel-exact texture cut from the hi-res drawing.
    const x0 = cx - W / 2, y0 = ground - H;
    const out = [];
    for (const c of live) {
      let mx = W, my = H, Mx = 0, My = 0;
      for (const p of c.px) { const x = p % W, y = (p / W) | 0; if (x < mx) mx = x; if (y < my) my = y; if (x > Mx) Mx = x; if (y > My) My = y; }
      const bw = Mx - mx + 1, bh = My - my + 1;
      const mask = new Uint8Array(bw * bh);
      for (const p of c.px) mask[((p / W | 0) - my) * bw + (p % W) - mx] = 1;
      const ring = simplify(trace(mask, bw, bh), 1.2);
      if (ring.length < 3) continue;
      const verts = ring.map(([x, y]) => ({ x: x0 + mx + x + 0.5, y: y0 + my + y + 0.5 }));
      const tex = Object.assign(document.createElement('canvas'), { width: bw * 2, height: bh * 2 });
      const tg = tex.getContext('2d'), src = hi.canvas.getContext('2d').getImageData(mx * 2, my * 2, bw * 2, bh * 2), d = src.data;
      for (let y = 0; y < bh * 2; y++) for (let x = 0; x < bw * 2; x++) if (!mask[(y >> 1) * bw + (x >> 1)]) d[(y * bw * 2 + x) * 4 + 3] = 0;
      tg.putImageData(src, 0, 0);
      out.push({ verts, tex, minX: x0 + mx, minY: y0 + my, w: bw, h: bh, name: names[c.lab] || 'part', area: c.px.length, comp: c.id });
    }
    // Which pieces touch (for glue joints) and which stand on the ground (foundations), in world coordinates.
    const idx = new Map(out.map((o, n) => [o.comp, n]));
    const pairs = new Map(), feet = new Map();
    for (let i = 0; i < N; i++) {
      const a = idx.get(comp[i]);
      if (a === undefined) continue;
      const x = i % W, y = (i / W) | 0;
      // Look right and down across up to 6px of empty seam (F13 often leaves hairline gaps between parts).
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        for (let k = 1; k <= 6; k++) {
          const xx = x + dx * k, yy = y + dy * k;
          if (xx >= W || yy >= H) break;
          const cj = comp[yy * W + xx];
          if (cj < 0) continue;
          const b = idx.get(cj);
          if (b === undefined || b === a) break;
          const key = a < b ? `${a},${b}` : `${b},${a}`;
          if (!pairs.has(key)) pairs.set(key, []);
          pairs.get(key).push({ x: x0 + x + 0.5 + (dx * k) / 2, y: y0 + y + 0.5 + (dy * k) / 2 });
          break;
        }
      }
      if (y >= H - 8) { if (!feet.has(a)) feet.set(a, []); feet.get(a).push({ x: x0 + x + 0.5, y: ground }); }
    }
    const ends = (pts) => { const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y); const wide = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys); const s2 = [...pts].sort((p, q) => (wide ? p.x - q.x : p.y - q.y)); return [s2[0], s2[s2.length - 1]]; };
    const contacts = [...pairs].map(([k, pts]) => { const [a, b] = k.split(',').map(Number); return { a, b, len: pts.length, pts: ends(pts) }; });
    // Anything still floating on its own is tied to its nearest neighbor, so a drawing holds together as one structure.
    const linked = new Set([...contacts.flatMap((c) => [c.a, c.b]), ...feet.keys()]);
    const mid = (o) => ({ x: o.minX + o.w / 2, y: o.minY + o.h / 2 });
    out.forEach((o, n) => {
      if (linked.has(n) || out.length < 2) return;
      let best = -1, bd = Infinity;
      out.forEach((q, m) => { if (m === n) return; const dx = Math.max(0, q.minX - (o.minX + o.w), o.minX - (q.minX + q.w)), dy = Math.max(0, q.minY - (o.minY + o.h), o.minY - (q.minY + q.h)); const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = m; } });
      const c1 = mid(o), c2 = mid(out[best]);
      contacts.push({ a: Math.min(n, best), b: Math.max(n, best), len: 20, pts: [c1, { x: (c1.x + c2.x) / 2, y: (c1.y + c2.y) / 2 }] });
    });
    const foundations = [...feet].map(([a, pts]) => ({ a, len: pts.length, pts: ends(pts) }));
    return { pieces: out, W, H, partCount: parts.length, contacts, foundations };
  } finally { host.remove(); }
}

// Moore-neighbor boundary tracing of a binary mask → outer outline (pixel coordinates).
export function trace(mask, w, h) {
  const at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x];
  let s = -1;
  for (let i = 0; i < mask.length; i++) if (mask[i]) { s = i; break; }
  if (s < 0) return [];
  const D = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const sx = s % w, sy = (s / w) | 0;
  let x = sx, y = sy, d = 4;
  const pts = [[x, y]];
  for (let steps = 0; steps < w * h * 4; steps++) {
    let found = false;
    for (let k = 1; k <= 8; k++) {
      const nd = (d + k) % 8, nx = x + D[nd][0], ny = y + D[nd][1];
      if (at(nx, ny)) {
        const bx = x + D[(nd + 7) % 8][0] - nx, by = y + D[(nd + 7) % 8][1] - ny;
        d = D.findIndex(([a, b]) => a === bx && b === by);
        x = nx; y = ny; found = true; break;
      }
    }
    if (!found || (x === sx && y === sy)) break;
    pts.push([x, y]);
  }
  return pts;
}
// Ramer-Douglas-Peucker, capped at ~36 points so decomposition stays fast.
export function simplify(pts, eps, maxPts = 36) {
  if (pts.length < 4) return pts;
  const rdp = (a, e) => {
    if (a.length < 3) return a;
    const [x1, y1] = a[0], [x2, y2] = a[a.length - 1], L = Math.hypot(x2 - x1, y2 - y1) || 1;
    let idx = 0, dm = 0;
    for (let i = 1; i < a.length - 1; i++) { const dd = Math.abs((y2 - y1) * a[i][0] - (x2 - x1) * a[i][1] + x2 * y1 - y2 * x1) / L; if (dd > dm) { dm = dd; idx = i; } }
    return dm > e ? [...rdp(a.slice(0, idx + 1), e).slice(0, -1), ...rdp(a.slice(idx), e)] : [a[0], a[a.length - 1]];
  };
  let e = eps, out;
  const half = pts.length >> 1;
  do { out = [...rdp(pts.slice(0, half + 1), e).slice(0, -1), ...rdp(pts.slice(half), e).slice(0, -1)]; e *= 1.5; } while (out.length > maxPts);
  return out;
}

