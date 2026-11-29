// Pure geometry on binary pixel masks (no DOM): outline tracing and polyline simplification.

const NEIGHBOURS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

// Moore-neighbour boundary tracing: the outer outline of the first blob in a w×h mask, in pixel coordinates.
export function trace(mask, w, h) {
  const start = mask.findIndex((v) => v);
  if (start < 0) return [];
  const isSet = (x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x];
  const sx = start % w, sy = (start / w) | 0;
  let x = sx, y = sy, dir = 4;
  const points = [[x, y]];
  for (let steps = 0; steps < w * h * 4; steps++) {
    const next = nextBoundaryStep(x, y, dir, isSet);
    if (!next) break;
    ({ x, y, dir } = next);
    if (x === sx && y === sy) break;
    points.push([x, y]);
  }
  return points;
}

function nextBoundaryStep(x, y, dir, isSet) {
  for (let k = 1; k <= 8; k++) {
    const nd = (dir + k) % 8, nx = x + NEIGHBOURS[nd][0], ny = y + NEIGHBOURS[nd][1];
    if (!isSet(nx, ny)) continue;
    const back = NEIGHBOURS[(nd + 7) % 8];
    const bx = x + back[0] - nx, by = y + back[1] - ny;
    return { x: nx, y: ny, dir: NEIGHBOURS.findIndex(([a, b]) => a === bx && b === by) };
  }
  return null;
}

// Ramer-Douglas-Peucker on a closed ring (split in two halves), loosening the tolerance until at most maxPoints remain.
export function simplify(points, tolerance, maxPoints = 36) {
  if (points.length < 4) return points;
  const half = points.length >> 1;
  let eps = tolerance, out;
  do {
    out = [...rdp(points.slice(0, half + 1), eps).slice(0, -1), ...rdp(points.slice(half), eps).slice(0, -1)];
    eps *= 1.5;
  } while (out.length > maxPoints);
  return out;
}

function rdp(points, eps) {
  if (points.length < 3) return points;
  const { index, distance } = farthestFromChord(points);
  if (distance <= eps) return [points[0], points[points.length - 1]];
  return [...rdp(points.slice(0, index + 1), eps).slice(0, -1), ...rdp(points.slice(index), eps)];
}

function farthestFromChord(points) {
  const [x1, y1] = points[0], [x2, y2] = points[points.length - 1];
  const length = Math.hypot(x2 - x1, y2 - y1) || 1;
  let index = 0, distance = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const d = Math.abs((y2 - y1) * points[i][0] - (x2 - x1) * points[i][1] + x2 * y1 - y2 * x1) / length;
    if (d > distance) { distance = d; index = i; }
  }
  return { index, distance };
}

// Straightens a closed ring: repeatedly drops the vertex that bends the outline least (its distance from the line through
// its neighbours) while that bend is under tolerance. Near-straight runs of traced pixels become one true straight edge;
// real corners and curves (bends above tolerance) stay.
export function straighten(ring, tolerance) {
  const pts = ring.slice();
  const bend = (i) => {
    const n = pts.length, [ax, ay] = pts[(i - 1 + n) % n], [bx, by] = pts[i], [cx, cy] = pts[(i + 1) % n];
    const length = Math.hypot(cx - ax, cy - ay);
    return length ? Math.abs((cx - ax) * (ay - by) - (ax - bx) * (cy - ay)) / length : Math.hypot(bx - ax, by - ay);
  };
  while (pts.length > 3) {
    let best = -1, least = tolerance;
    for (let i = 0; i < pts.length; i++) { const d = bend(i); if (d < least) { least = d; best = i; } }
    if (best < 0) break;
    pts.splice(best, 1);
  }
  return pts;
}
