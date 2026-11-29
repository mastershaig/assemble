// Physical pieces (boxes in centimetres) drawn the way real manuals draw them: an orthographic 3/4 view from the
// front right and above, every piece its own white solid with black edges. Pure functions (no DOM), tested in Node.
const DEG = Math.PI / 180;
const AZIMUTH = 35 * DEG, ELEVATION = 28 * DEG;
const TOWARD_VIEWER = [Math.sin(AZIMUTH) * Math.cos(ELEVATION), Math.sin(ELEVATION), Math.cos(AZIMUTH) * Math.cos(ELEVATION)];
const SCREEN_RIGHT = [Math.cos(AZIMUTH), 0, -Math.sin(AZIMUTH)];
const SCREEN_UP = [-Math.sin(ELEVATION) * Math.sin(AZIMUTH), Math.cos(ELEVATION), -Math.sin(ELEVATION) * Math.cos(AZIMUTH)];
const MIN_PIECES = 3;
const MAX_PIECES = 60; // the depth sort below compares every pair of pieces

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const project = (p) => [dot(p, SCREEN_RIGHT), -dot(p, SCREEN_UP)];

function rotateY([x, y, z], degrees) {
  const c = Math.cos(degrees * DEG), s = Math.sin(degrees * DEG);
  return [x * c + z * s, y, -x * s + z * c];
}

// A cylinder (radius, height) is drawn as its bounding box: legs and poles read fine that way in line art.
const boxSize = ({ shape, size }) => (shape === 'cylinder' ? [size[0] * 2, size[1], size[0] * 2] : size.slice(0, 3));

// The three faces of a box that face the viewer, as screen polygons.
const FACES = [
  { normal: [1, 0, 0], corners: [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]] },
  { normal: [-1, 0, 0], corners: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]] },
  { normal: [0, 1, 0], corners: [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]] },
  { normal: [0, -1, 0], corners: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]] },
  { normal: [0, 0, 1], corners: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
  { normal: [0, 0, -1], corners: [[-1, -1, -1], [-1, 1, -1], [1, 1, -1], [1, -1, -1]] },
];

export function visibleFaces(piece) {
  const half = boxSize(piece).map((v) => Math.abs(v) / 2), ry = piece.rot?.[1] || 0;
  const toWorld = (corner) => rotateY(corner.map((sign, k) => sign * half[k]), ry).map((v, k) => v + piece.pos[k]);
  return FACES.filter((face) => dot(rotateY(face.normal, ry), TOWARD_VIEWER) > 1e-6).map((face) => face.corners.map((corner) => project(toWorld(corner))));
}

const polygonArea = (poly) => Math.abs(poly.reduce((sum, [x, y], k) => { const [nx, ny] = poly[(k + 1) % poly.length]; return sum + x * ny - nx * y; }, 0)) / 2;

// World-space extent of a piece (rotation treated as its bounding box).
function extent(piece) {
  const half = boxSize(piece).map((v) => Math.abs(v) / 2);
  const ry = (piece.rot?.[1] || 0) * DEG, c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
  const spread = [half[0] * c + half[2] * s, half[1], half[0] * s + half[2] * c];
  return { min: piece.pos.map((v, k) => v - spread[k]), max: piece.pos.map((v, k) => v + spread[k]) };
}

const TOUCH = 0.05; // cm: boards that touch still count as separated
// The viewer looks from +x, +y, +z: a piece lying entirely on the far side of another along any axis is drawn first.
// For boards that do not overlap (real furniture) this ordering is exact, unlike sorting by centre point.
const isBehind = (a, b) => [0, 1, 2].some((k) => a.max[k] <= b.min[k] + TOUCH);

export function backToFront(pieces) {
  const boxes = pieces.map(extent);
  const centreDepth = (i) => dot(pieces[i].pos, TOWARD_VIEWER);
  const mustPrecede = pieces.map((_, i) => pieces.map((__, j) => j).filter((j) => j !== i && isBehind(boxes[j], boxes[i]) && !isBehind(boxes[i], boxes[j])));
  const order = [], done = new Set();
  while (order.length < pieces.length) {
    const ready = pieces.map((_, i) => i).filter((i) => !done.has(i) && mustPrecede[i].every((j) => done.has(j)));
    // A cycle (overlapping pieces) falls back to the farthest remaining centre.
    const candidates = ready.length ? ready : pieces.map((_, i) => i).filter((i) => !done.has(i));
    const next = candidates.reduce((best, i) => (centreDepth(i) < centreDepth(best) ? i : best));
    order.push(next); done.add(next);
  }
  return order.map((i) => pieces[i]);
}

// Groups for the manual engine, farthest piece first so nearer pieces cover it.
export function piecesToGroups(pieces) {
  if (!Array.isArray(pieces) || pieces.length < MIN_PIECES || pieces.length > MAX_PIECES) return null;
  return backToFront(pieces).map((piece) => {
    const polys = visibleFaces(piece);
    const [ax, ay] = project(piece.pos);
    return { name: piece.part, polys, solid: polys.map(() => false), kind: 'f13', area: polys.reduce((sum, poly) => sum + polygonArea(poly), 0), ax, ay, piece };
  });
}
