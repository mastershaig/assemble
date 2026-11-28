// F13 SVG → lit, extruded 3D model whose named parts move (legs walk, wings flap, wheels spin, tails wag).
import * as THREE from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';

const MOTIONS = [
  ['spin', /\b(wheel|tire|tyre|propeller|rotor|fan|gear|cog|turbine)s?\b/i],
  ['walk', /\b(leg|foot|feet|paw|hoof|hooves|arm|hand|claw|shoe|boot|flipper|foreleg)s?\b/i],
  ['flap', /\b(wing|fin|sail|ear)s?\b/i],
  ['wag', /\b(tail|antenna|frill|flag|scarf|hair|mane|tentacle|tongue|whisker|feather|tassel|leaf|leaves)s?\b/i],
  ['flicker', /\b(flame|fire|exhaust|jet|thrust|spark)s?\b/i],
];
const STILL = /\b(body|chest|torso|trunk|hull|fuselage|head)\b/i;

function partName(el) {
  const dp = el.getAttribute?.('data-part');
  if (dp) return dp.replace(/[-_]+/g, ' ');
  if (/^component-\d+$/.test(el.getAttribute?.('id') || '')) {
    const w = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_COMMENT);
    const c = w.nextNode();
    return c ? c.nodeValue.trim() : null;
  }
  return null;
}
function nameUp(node, root) {
  for (let n = node; n && n !== root; n = n.parentNode) { const nm = partName(n); if (nm) return nm; }
  return null;
}

/** Build a reusable template. height: world units. Returns { object, parts, size }. */
export function buildModel(svgText, height, { thickness = 0.09 } = {}) {
  const data = new SVGLoader().parse(svgText);
  const root = data.xml;
  const all = new THREE.Box2();
  const boxes = data.paths.map((p) => {
    const b = new THREE.Box2();
    for (const sp of p.subPaths) for (const pt of sp.getPoints()) b.expandByPoint(pt);
    all.union(b);
    return b;
  });
  const size = all.getSize(new THREE.Vector2()), center = all.getCenter(new THREE.Vector2());
  const s = height / size.y;
  const depth = size.y * thickness;

  const object = new THREE.Group();           // origin at the model's feet, facing +x
  const inner = new THREE.Group();
  inner.scale.set(s, -s, s);
  inner.position.set(-center.x * s, all.max.y * s, -depth * s / 2);
  object.add(inner);

  // Group paths by part name, decide which parts move.
  const groups = new Map();
  data.paths.forEach((p, i) => {
    const name = nameUp(p.userData.node, root) || `_${i}`;
    if (!groups.has(name)) groups.set(name, { name, idx: [], box: new THREE.Box2() });
    const g = groups.get(name);
    g.idx.push(i); g.box.union(boxes[i]);
  });
  const total = data.paths.length;
  const parts = [];
  const mat = (color, opacity) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.05, transparent: opacity < 1, opacity, side: THREE.DoubleSide });
  for (const g of groups.values()) {
    const named = !g.name.startsWith('_');
    let motion = named ? MOTIONS.find(([, re]) => re.test(g.name))?.[0] : null;
    const bs = g.box.getSize(new THREE.Vector2()), bc = g.box.getCenter(new THREE.Vector2());
    const share = (bs.x * bs.y) / (size.x * size.y);
    if (motion && motion !== 'spin' && (share > 0.2 || STILL.test(g.name))) motion = null;
    if (motion === 'spin' && (bs.x / bs.y > 1.5 || bs.y / bs.x > 1.5)) motion = null;
    // Pivot: legs from the top, wheels at center, wings/tails at the edge nearest the body.
    const near = new THREE.Vector2(THREE.MathUtils.clamp(center.x, g.box.min.x, g.box.max.x), THREE.MathUtils.clamp(center.y, g.box.min.y, g.box.max.y));
    const pivot = motion === 'walk' ? new THREE.Vector2(bc.x, g.box.min.y) : motion === 'spin' ? bc : near;
    const holder = new THREE.Group();
    holder.position.set(pivot.x, pivot.y, 0);
    inner.add(holder);
    for (const i of g.idx) {
      const path = data.paths[i];
      const st = path.userData.style;
      const z = (i / total) * depth;
      if (st.fill && st.fill !== 'none') {
        const shapes = SVGLoader.createShapes(path);
        if (shapes.length) {
          const geo = new THREE.ExtrudeGeometry(shapes, { depth: depth * 0.5, bevelEnabled: true, bevelThickness: depth * 0.08, bevelSize: depth * 0.05, bevelSegments: 2, curveSegments: 8 });
          geo.translate(-pivot.x, -pivot.y, z * 0.5);
          const m = new THREE.Mesh(geo, mat(path.color, st.fillOpacity ?? 1));
          m.castShadow = true;
          holder.add(m);
        }
      }
      if (st.stroke && st.stroke !== 'none') {
        for (const sp of path.subPaths) {
          const geo = SVGLoader.pointsToStroke(sp.getPoints(), st);
          if (!geo) continue;
          geo.translate(-pivot.x, -pivot.y, z * 0.5 + depth * 0.62);
          holder.add(new THREE.Mesh(geo, mat(new THREE.Color().setStyle(st.stroke), st.strokeOpacity ?? 1)));
        }
      }
    }
    if (motion) {
      holder.userData.motion = motion;
      holder.userData.rootX = bc.x;
      parts.push({ name: g.name, motion });
    }
  }
  // Legs alternate by position.
  const legs = [];
  object.traverse((o) => o.userData.motion === 'walk' && legs.push(o));
  legs.sort((a, b) => a.userData.rootX - b.userData.rootX).forEach((o, i) => (o.userData.sign = i % 2 ? -1 : 1));
  return { object, parts, width: size.x * s, height, depth: depth * s };
}

/** A live copy of a template with its own animated parts. */
export function instance(template) {
  const object = template.object.clone(true);
  const movers = [];
  object.traverse((o) => { if (o.userData.motion) movers.push(o); });
  return { object, movers, phase: Math.random() * 10 };
}

export function animate(inst, t, rate = 1) {
  const p = t * 9 * rate + inst.phase;
  for (const o of inst.movers) {
    const m = o.userData.motion, s = o.userData.sign || 1;
    if (m === 'walk') o.rotation.z = 0.32 * Math.sin(p) * s;
    else if (m === 'flap') o.rotation.z = 0.35 * Math.sin(p * 1.2);
    else if (m === 'wag') o.rotation.z = 0.2 * Math.sin(p * 1.6);
    else if (m === 'spin') o.rotation.z = -p * 1.4;
    else if (m === 'flicker') o.scale.setScalar(1 + 0.18 * Math.sin(p * 3));
  }
}

export function dispose(obj) {
  obj.traverse((o) => { o.geometry?.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); });
}
