// Assembly from geometry: where the pieces touch (joints), which fitting each joint takes, and an order a person
// would follow (base first, then what attaches to what is already built). Pure functions, tested in Node.
const TOUCH = 0.6; // cm: faces closer than this are in contact
const MAX_IDENTICAL_PER_STEP = 2; // real manuals add ~0.8 boards per step (49 manuals): one board, or a pair
const MANY_IDENTICAL = 5; // this many identical slender pieces (slats, rungs) are laid in one step, as real manuals do
const LOOSE_TOUCH = 2.5; // cm: the validator accepts pieces this close (sizes from a photo are estimates)
const PREP_DOWELS = 4; // more dowels than this get their own step, like real manuals
const MIN_OVERLAP = 1; // cm: contact must overlap at least this much in both other directions
const THIN_BOARD = 1; // cm: back panels and drawer bottoms are thinner than this
const SLENDER = 0.25; // a leg or rail is much narrower than it is long

function extent(piece) {
  const size = piece.shape === 'cylinder' ? [piece.size[0] * 2, piece.size[1], piece.size[0] * 2] : piece.size;
  const half = size.map((v) => Math.abs(v) / 2);
  const swap = Math.abs(Math.sin(((piece.rot?.[1] || 0) * Math.PI) / 180)) > 0.7; // turned 90°: depth and width swap
  const spread = swap ? [half[2], half[1], half[0]] : half;
  return { min: piece.pos.map((v, k) => v - spread[k]), max: piece.pos.map((v, k) => v + spread[k]), size: spread.map((v) => v * 2) };
}

const overlap = (a, b, k) => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]);

// The two boxes touch across axis k: face to face, overlapping in the other two axes.
function contact(a, b) {
  for (const k of [0, 1, 2]) {
    const gap = Math.max(a.min[k] - b.max[k], b.min[k] - a.max[k]);
    const others = [0, 1, 2].filter((o) => o !== k);
    if (gap <= TOUCH && gap >= -TOUCH && others.every((o) => overlap(a, b, o) >= MIN_OVERLAP)) {
      const centre = [0, 1, 2].map((o) => (o === k ? (a.max[k] < b.max[k] ? a.max[k] : b.max[k]) : (Math.max(a.min[o], b.min[o]) + Math.min(a.max[o], b.max[o])) / 2));
      const span = others.reduce((best, o) => (overlap(a, b, o) > overlap(a, b, best) ? o : best));
      return { axis: k, length: overlap(a, b, span), span, centre };
    }
  }
  return null;
}

export function findJoints(pieces) {
  const boxes = pieces.map(extent), joints = [];
  for (let a = 0; a < pieces.length; a++) for (let b = a + 1; b < pieces.length; b++) {
    const touch = contact(boxes[a], boxes[b]);
    if (touch) joints.push({ a, b, ...touch });
  }
  return joints;
}

const isDoor = (piece) => /\bdoors?\b/i.test(piece.part);
const isDrawer = (piece) => /\bdrawers?\b/i.test(piece.part);
const longest = (box) => Math.max(...box.size);
const LONG_BOARD = 60; // cm: boards this long carry cam locks where they meet another long board
const TALL_DOOR = 100; // cm: three hinges instead of two
const thinnest = (box) => Math.min(...box.size);
const SMALL_PART = 15; // cm: handles and knobs
const MAX_NAILS_PER_EDGE = 8;
// A drawer runs on one runner per side; its front, back and bottom do not touch the carcass in a fixed way.
const drawerToCarcass = (piece) => (/side/i.test(piece.part) ? [{ type: 'drawer runner', count: 1, size: '' }, { type: 'screw', count: 4, size: '3.5x15 mm' }] : []);
const isThin = (box) => thinnest(box) < THIN_BOARD;
// A leg or rail: long and narrow with a chunky cross-section (a board is long and narrow too, but flat).
// A slat or rung: much longer than it is wide, whatever its thickness.
const isLongAndNarrow = (box) => { const s = [...box.size].sort((x, y) => x - y); return s[1] / s[2] < SLENDER; };
const isSlender = (box) => { const s = [...box.size].sort((x, y) => x - y); return s[1] / s[2] < SLENDER && s[0] / s[1] > 0.2; };

// One joint, the way flat-pack furniture is really joined (counts grow with the length of the joint).
export function fittingsFor(joint, boxes, pieces) {
  const [a, b] = [boxes[joint.a], boxes[joint.b]];
  const door = [joint.a, joint.b].find((i) => isDoor(pieces[i]));
  if (door !== undefined) return [{ type: 'hinge', count: longest(boxes[door]) > TALL_DOOR ? 3 : 2, size: '35 mm' }, { type: 'screw', count: longest(boxes[door]) > TALL_DOOR ? 12 : 8, size: '3.5x15 mm' }];
  const drawerParts = [joint.a, joint.b].filter((i) => isDrawer(pieces[i]));
  if (drawerParts.length === 2) return [{ type: 'screw', count: 2, size: '3.5x25 mm' }]; // the drawer box itself
  if (drawerParts.length === 1) return drawerToCarcass(pieces[drawerParts[0]]);
  if ([joint.a, joint.b].some((i) => longest(boxes[i]) < SMALL_PART)) return [{ type: 'screw', count: 2, size: '4x25 mm' }]; // a handle or knob
  if (isThin(a) || isThin(b)) return [{ type: 'nail', count: Math.min(MAX_NAILS_PER_EDGE, Math.max(4, Math.round(joint.length / 15))), size: '20 mm' }];
  if (isSlender(a) || isSlender(b)) return [{ type: 'screw', count: 2, size: '4x40 mm' }];
  const dowels = Math.min(4, Math.max(2, Math.round(joint.length / 25))); // real joints: 2-4 dowels, whatever the length
  const structural = joint.length >= 30 && longest(a) >= LONG_BOARD && longest(b) >= LONG_BOARD; // shelf or top into a side
  return structural ? [{ type: 'dowel', count: dowels, size: '8x30 mm' }, { type: 'cam lock', count: 2, size: '15 mm' }] : [{ type: 'dowel', count: dowels, size: '8x30 mm' }];
}

// Base first: the biggest board lying lowest. Then always the next piece that attaches to what is built, preferring
// low, structural pieces (sides before shelves before the top), thin back panels last.
export function assemblyOrder(pieces, joints) {
  const boxes = pieces.map(extent);
  const neighbours = pieces.map((_, i) => joints.filter((j) => j.a === i || j.b === i).map((j) => (j.a === i ? j.b : j.a)));
  const volume = (i) => boxes[i].size.reduce((p, v) => p * v, 1);
  const order = [baseOf(boxes, pieces)], built = new Set(order);
  // Back panels after the carcass, doors and drawers last; otherwise low and well-connected first.
  const lateness = (i) => {
    const { part } = pieces[i];
    if (longest(boxes[i]) < SMALL_PART) return 4e6; // handles and knobs go on last
    if (isDrawer(pieces[i])) return /front/i.test(part) ? 3e6 : 2e6; // drawer box first, then its front
    if (isDoor(pieces[i])) return 2.5e6;
    if (isOneOfMany(pieces, boxes, i)) return 5e5; // slats and rungs go on once the frame stands
    return isThin(boxes[i]) ? 1e6 : 0; // back panel once the carcass stands
  };
  const score = (i) => lateness(i) + boxes[i].min[1] * 10 - neighbours[i].filter((n) => built.has(n)).length * 50 - volume(i) / 1e3;
  while (order.length < pieces.length) {
    const open = pieces.map((_, i) => i).filter((i) => !built.has(i));
    const attached = open.filter((i) => neighbours[i].some((n) => built.has(n)));
    // Late pieces (back panel, doors, drawers, handles) wait for every earlier group, even if they touch it first.
    const tier = Math.min(...open.map(lateness));
    const group = open.filter((i) => lateness(i) === tier);
    const pool = group.filter((i) => attached.includes(i)).length ? group.filter((i) => attached.includes(i)) : group;
    const next = pool.reduce((best, i) => (score(i) < score(best) ? i : best));
    order.push(next); built.add(next);
  }
  return order;
}

// The piece everything is built on: the largest flat board (a tabletop or seat is assembled upside down, a cabinet
// on its bottom); without one, the lowest piece.
// One of many identical slats or rungs: part of a surface laid onto the frame, never where the build starts.
const isOneOfMany = (pieces, boxes, i) => pieces.filter((p) => p.part === pieces[i].part).length >= MANY_IDENTICAL && isLongAndNarrow(boxes[i]);

function baseOf(boxes, pieces = []) {
  const all = boxes.map((_, i) => i);
  const indices = all.filter((i) => !pieces[i] || !isOneOfMany(pieces, boxes, i)).length ? all.filter((i) => !pieces[i] || !isOneOfMany(pieces, boxes, i)) : all;
  const flat = indices.filter((i) => boxes[i].size[1] < 0.25 * Math.min(boxes[i].size[0], boxes[i].size[2]));
  const footprint = (i) => boxes[i].size[0] * boxes[i].size[2];
  const lowest = (list) => [...list].sort((i, j) => boxes[i].min[1] - boxes[j].min[1])[0];
  if (!flat.length) return lowest(indices);
  const biggest = Math.max(...flat.map(footprint));
  // Cabinets stand on their lowest big board; frames without side panels (tables, stools, chairs) start upside down
  // from their top or seat.
  if (indices.some((i) => isPanel(boxes[i]))) return lowest(flat.filter((i) => footprint(i) >= 0.5 * biggest));
  return flat.sort((i, j) => footprint(j) - footprint(i))[0];
}
const isPanel = (box) => !isThin(box) && !isSlender(box) && box.size[1] >= 0.5 * longest(box) && Math.min(box.size[0], box.size[2]) < 0.15 * box.size[1];

const sum = (list) => {
  const byType = new Map();
  for (const f of list) { const key = `${f.type}|${f.size}`; byType.set(key, { ...f, count: (byType.get(key)?.count || 0) + f.count }); }
  return [...byType.values()];
};

// Steps for the manual: each piece (identical neighbours arriving together share a step) with the fittings of its joints
// to what is already built, and where each fitting goes (3D point) for the magnified callouts.
// When no contact was found (pieces slightly apart in the estimate), the usual fitting for that kind of piece.
function defaultFittings(box, piece) {
  if (longest(box) < SMALL_PART || /front/i.test(piece.part)) return [{ type: 'screw', count: 2, size: '4x25 mm' }];
  if (isThin(box)) return [{ type: 'nail', count: Math.max(8, Math.round((box.size[0] + box.size[1] + box.size[2]) / 10)), size: '20 mm' }];
  if (isSlender(box)) return [{ type: 'screw', count: 1, size: '8x40 mm' }];
  return [{ type: 'dowel', count: 2, size: '8x30 mm' }];
}

// A door hangs on one side panel: only its longest joint gets hinges.
function hingeJointOnly(i, joints, pieces) {
  if (!isDoor(pieces[i]) || !joints.length) return joints;
  return [joints.reduce((best, j) => (j.length > best.length ? j : best))];
}

// A shelf held only by the side panels (nothing standing on it, nothing under it) is adjustable: it rests on shelf pins.
function isLooseShelf(i, joints, pieces, boxes) {
  if (!/shelf/i.test(pieces[i].part) || /top|bottom/i.test(pieces[i].part)) return false;
  const mine = joints.filter((j) => (j.a === i || j.b === i) && !isThin(boxes[j.a === i ? j.b : j.a]));
  return mine.length > 0 && mine.every((j) => j.axis !== 1);
}

export function geometricSteps(pieces) {
  const boxes = pieces.map(extent), joints = findJoints(pieces), order = assemblyOrder(pieces, joints);
  const built = new Set(), steps = [];
  const pins = { type: 'shelf pin', count: 2, size: '5 mm' };
  for (const i of order) {
    const mine = hingeJointOnly(i, joints.filter((j) => (j.a === i && built.has(j.b)) || (j.b === i && built.has(j.a))), pieces);
    const loose = isLooseShelf(i, joints, pieces, boxes);
    const fittings = mine.map((joint) => ({ joint, items: loose ? [pins] : fittingsFor(joint, boxes, pieces) })).filter((f) => f.items.length);
    if (!fittings.length && built.size) fittings.push({ joint: { centre: pieces[i].pos, length: 0 }, items: defaultFittings(boxes[i], pieces[i]) });
    const previous = steps[steps.length - 1];
    const copies = pieces.filter((p) => p.part === pieces[i].part).length;
    const perStep = isOneOfMany(pieces, boxes, i) ? copies : MAX_IDENTICAL_PER_STEP;
    const sameKind = previous && previous.pieces.length < perStep && pieces[previous.pieces[0]].part === pieces[i].part && !mine.some((j) => previous.pieces.includes(j.a === i ? j.b : j.a));
    if (sameKind) { previous.pieces.push(i); previous.fittings.push(...fittings); } else steps.push({ pieces: [i], fittings });
    built.add(i);
  }
  const ordered = repairOrder(pieces, steps);
  return ordered.flatMap((step) => rhythm(step));
}

// Where a joint's fittings go: across the contact plane (axis = its normal), spread along its longer side (span).
const jointLine = (joint) => ({ axis: joint.axis ?? 1, length: joint.length || 0, span: joint.span ?? (joint.axis === 0 ? 2 : 0) });

// Standard rhythm for panel joints: push the dowels into what is built, fit the new board, then turn the cam locks.
function rhythm(step) {
  const all = step.fittings.flatMap((f) => f.items.map((item) => ({ item, at: f.joint.centre, joint: f.joint })));
  const of = (types) => all.filter(({ item }) => types.includes(item.type));
  const dowels = of(['dowel']), cams = of(['cam lock']), rest = all.filter(({ item }) => !['dowel', 'cam lock'].includes(item.type));
  const make = (pieces, list, kind) => ({ pieces, kind, hardware: sum(list.map(({ item }) => item)), callouts: list.map(({ item, at, joint }) => ({ at, items: [item], ...jointLine(joint) })) });
  const dowelCount = dowels.reduce((n, { item }) => n + item.count, 0);
  if (!cams.length && dowelCount <= PREP_DOWELS) return [make(step.pieces, all, null)];
  return [
    ...(dowels.length ? [make([], dowels, 'dowels')] : []),
    make(step.pieces, rest, null),
    ...(cams.length ? [make([], cams, 'lock')] : []),
  ];
}

const touches = (a, b, tolerance) => [0, 1, 2].every((k) => Math.max(a.min[k] - b.max[k], b.min[k] - a.max[k]) <= tolerance);

// The physical check: every new piece must touch what is already built (or a piece arriving with it that does).
export function validateSteps(pieces, steps) {
  const boxes = pieces.map(extent), built = new Set(), failed = [];
  steps.forEach((step, n) => {
    const arriving = step.pieces || [];
    if (built.size && arriving.length) {
      const attached = new Set(arriving.filter((i) => [...built].some((b) => touches(boxes[i], boxes[b], LOOSE_TOUCH))));
      for (const i of arriving) if (!attached.has(i) && arriving.some((j) => attached.has(j) && touches(boxes[i], boxes[j], LOOSE_TOUCH))) attached.add(i);
      if (attached.size < arriving.length) failed.push(n);
    }
    arriving.forEach((i) => built.add(i));
  });
  return { checked: steps.filter((s) => s.pieces?.length).length, failed };
}

// A step that would float in the air moves later, to the first place where it attaches.
function repairOrder(pieces, steps) {
  let order = [...steps];
  for (let attempt = 0; attempt < steps.length * 2; attempt++) {
    const { failed } = validateSteps(pieces, order);
    if (!failed.length) break;
    const [bad] = order.splice(failed[0], 1);
    const fits = order.findIndex((_, k) => k >= failed[0] && !validateSteps(pieces, [...order.slice(0, k + 1), bad]).failed.includes(k + 1));
    order.splice(fits < 0 ? order.length : fits + 1, 0, bad);
    if (fits < 0) break; // nothing it attaches to: keep it last rather than loop
  }
  return order;
}
