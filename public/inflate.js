// "Inflate" F13 vector shapes into rounded 3D volume (in the spirit of Teddy / Monster Mash):
// each filled path becomes a pillow-like surface whose height grows with distance from its outline,
// stacked on top of whatever was drawn beneath it (a shared height field), front and back mirrored.
import * as THREE from 'three';
import { Delaunay } from 'd3-delaunay';

const inside = (x, y, poly) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
};
const segDist = (px, py, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy || 1e-9;
  const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / l));
  return Math.hypot(px - a.x - t * dx, py - a.y - t * dy);
};

/** A height field over the drawing, so later (upper) parts sit on earlier (lower) ones. */
export class Relief {
  constructor(box, n = 96) {
    this.box = box; this.n = n;
    this.h = new Float32Array(n * n);
    this.sx = (box.max.x - box.min.x) / (n - 1) || 1;
    this.sy = (box.max.y - box.min.y) / (n - 1) || 1;
  }
  at(x, y) {
    const fx = (x - this.box.min.x) / this.sx, fy = (y - this.box.min.y) / this.sy;
    const i = Math.max(0, Math.min(this.n - 2, Math.floor(fx))), j = Math.max(0, Math.min(this.n - 2, Math.floor(fy)));
    const u = Math.min(1, Math.max(0, fx - i)), v = Math.min(1, Math.max(0, fy - j)), n = this.n, h = this.h;
    return (h[j * n + i] * (1 - u) + h[j * n + i + 1] * u) * (1 - v) + (h[(j + 1) * n + i] * (1 - u) + h[(j + 1) * n + i + 1] * u) * v;
  }
}

/**
 * shape: THREE.Shape (SVG coords). relief: shared Relief. scale: overall drawing size (for roundness).
 * Returns a BufferGeometry with front+back pillow surfaces; uv = raw SVG coords (for photo projection).
 */
export function inflateShape(shape, relief, scale, puff = 0.11, detail = 18) {
  const { shape: outer, holes } = shape.extractPoints(detail >= 14 ? 12 : 5);
  if (outer.length < 3) return null;
  const rings = [outer, ...holes];
  const bb = new THREE.Box2().setFromPoints(outer);
  const size = bb.getSize(new THREE.Vector2());
  const span = Math.max(size.x, size.y);
  if (span <= 0) return null;
  // Interior samples on a grid, plus the outline itself. Tiny details get no interior (they stay flat decals);
  // bigger shapes get a mesh fine enough for smooth shading, with a cap so complex drawings stay fast.
  const tiny = span < scale * (detail >= 14 ? 0.035 : 0.08);
  const step = tiny ? Infinity : Math.max(span / detail, scale / (detail * 9));
  const pts = [];
  for (const r of rings) for (const p of r) pts.push([p.x, p.y]);
  const nb = pts.length;
  for (let y = bb.min.y + step / 2; y < bb.max.y; y += step) {
    for (let x = bb.min.x + step / 2; x < bb.max.x; x += step) {
      if (inside(x, y, outer) && !holes.some((h) => inside(x, y, h))) pts.push([x, y]);
    }
  }
  const del = Delaunay.from(pts);
  const tris = [];
  for (let t = 0; t < del.triangles.length; t += 3) {
    const a = del.triangles[t], b = del.triangles[t + 1], c = del.triangles[t + 2];
    const cx = (pts[a][0] + pts[b][0] + pts[c][0]) / 3, cy = (pts[a][1] + pts[b][1] + pts[c][1]) / 3;
    if (inside(cx, cy, outer) && !holes.some((h) => inside(cx, cy, h))) tris.push(a, b, c);
  }
  if (!tris.length) return null;
  // Height: rounded profile from distance to the outline, sitting on the relief beneath.
  // Long outlines are subsampled for the distance test (accurate enough, far cheaper).
  const thin = rings.map((r) => { const k = Math.max(1, Math.ceil(r.length / 90)); return r.filter((_, i) => i % k === 0); });
  const edgeDist = (x, y) => { let d = Infinity; for (const r of thin) for (let k = 0; k < r.length; k++) d = Math.min(d, segDist(x, y, r[k], r[(k + 1) % r.length])); return d; };
  const dist = pts.map(([x, y], i) => (i < nb ? 0 : edgeDist(x, y)));
  const dmax = Math.max(...dist) || 1;
  const H = Math.min(dmax * 1.1, scale * puff);
  const base = pts.map(([x, y]) => relief.at(x, y));
  const z = pts.map((_, i) => base[i] + H * Math.sqrt(Math.max(0, 1 - (1 - dist[i] / dmax) ** 2)));
  // Write this part into the relief so the next parts stack on it.
  const r = relief, n = r.n;
  const i0 = Math.max(0, Math.floor((bb.min.x - r.box.min.x) / r.sx)), i1 = Math.min(n - 1, Math.ceil((bb.max.x - r.box.min.x) / r.sx));
  const j0 = Math.max(0, Math.floor((bb.min.y - r.box.min.y) / r.sy)), j1 = Math.min(n - 1, Math.ceil((bb.max.y - r.box.min.y) / r.sy));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = r.box.min.x + i * r.sx, y = r.box.min.y + j * r.sy;
    if (!inside(x, y, outer) || holes.some((h) => inside(x, y, h))) continue;
    const d = edgeDist(x, y);
    const zz = r.h[j * n + i] * 0.98 + H * Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, d / dmax)) ** 2));
    if (zz > r.h[j * n + i]) r.h[j * n + i] = zz;
  }
  // Front (z) and mirrored back (-z) surfaces.
  const N = pts.length;
  const pos = new Float32Array(N * 2 * 3), uv = new Float32Array(N * 2 * 2);
  for (let i = 0; i < N; i++) {
    pos.set([pts[i][0], pts[i][1], z[i]], i * 3);
    pos.set([pts[i][0], pts[i][1], -z[i]], (N + i) * 3);
    uv.set([pts[i][0], pts[i][1]], i * 2);
    uv.set([pts[i][0], pts[i][1]], (N + i) * 2);
  }
  const idx = [];
  for (let t = 0; t < tris.length; t += 3) {
    idx.push(tris[t], tris[t + 2], tris[t + 1]); // front faces toward +z after the SVG y-flip
    idx.push(N + tris[t], N + tris[t + 1], N + tris[t + 2]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
