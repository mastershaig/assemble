// F13 SVG → lit, extruded 3D model whose named parts move (legs walk, wings flap, wheels spin, tails wag).
import * as THREE from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { Relief, inflateShape } from './inflate.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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

/**
 * Build a reusable template. height: world units.
 * photo: optional THREE.Texture of Espresso's photo, which sits exactly in the drawing's viewBox frame:
 * it is projected onto the front of every part, so the shape stays vector (and animated) while the skin is real.
 */
export function buildModel(svgText, height, { thickness = 0.14, photo = null, inflate = true, detail = 18 } = {}) {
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
  const body = new THREE.Group();             // whole-body gait (bob, pitch, stretch) lives here
  const inner = new THREE.Group();
  inner.scale.set(s, -s, s);
  inner.position.set(-center.x * s, all.max.y * s, -depth * s / 2);
  object.add(body); body.add(inner);

  // Group paths by part name, decide which parts move.
  const groups = new Map();
  data.paths.forEach((p, i) => {
    const name = nameUp(p.userData.node, root) || `_${i}`;
    if (!groups.has(name)) groups.set(name, { name, idx: [], box: new THREE.Box2() });
    const g = groups.get(name);
    g.idx.push(i); g.box.union(boxes[i]);
  });
  const total = data.paths.length;
  // Rounded 3D volume: every filled shape is inflated and stacked on what lies beneath it.
  const relief = inflate ? new Relief(all, 96) : null;
  const span = Math.max(size.x, size.y);
  const parts = [];
  const mat = (color, opacity) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.05, transparent: opacity < 1, opacity, side: THREE.DoubleSide });
  let skin = null;
  if (photo) {
    const [vx, vy, vw, vh] = (root.getAttribute('viewBox') || `0 0 ${photo.image.width} ${photo.image.height}`).split(/[\s,]+/).map(Number);
    const t = photo.clone();
    t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
    t.repeat.set(1 / vw, 1 / vh); t.offset.set(-vx / vw, -vy / vh);
    t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.needsUpdate = true;
    skin = new THREE.MeshStandardMaterial({ map: t, roughness: 0.72, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.05, transparent: false, envMapIntensity: 0.6 });
  }
  // Auto-rig: a root bone in the body and one bone per moving part at its joint; every mesh is skinned,
  // with weights blended near each joint so limbs bend there instead of rotating as rigid pieces.
  const rootBone = new THREE.Bone(); rootBone.name = 'body';
  rootBone.position.set(center.x, center.y, 0);
  inner.add(rootBone);
  const bones = [rootBone];
  const skinned = [];
  const skinGeo = (geo, bi, pivot, reach) => {
    const p = geo.attributes.position, n = p.count;
    const idx = new Uint16Array(n * 4), w = new Float32Array(n * 4);
    for (let k = 0; k < n; k++) {
      if (!bi) { w[k * 4] = 1; continue; }
      const d = Math.hypot(p.getX(k) - pivot.x, p.getY(k) - pivot.y);
      const t = THREE.MathUtils.smoothstep(d, reach * 0.12, reach);
      idx[k * 4] = bi; w[k * 4] = t; idx[k * 4 + 1] = 0; w[k * 4 + 1] = 1 - t;
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4));
  };
  // Performance: every part is collected and merged into ONE skinned mesh per character (one draw call),
  // with per-vertex colours for flat vector paths and the photo skin shared by all.
  const pending = [];
  const addSkinned = (geo, material, bi, pivot, reach) => {
    skinGeo(geo, bi, pivot, reach);
    if (Array.isArray(material)) { const m = new THREE.SkinnedMesh(geo, material); m.castShadow = true; m.frustumCulled = false; inner.add(m); skinned.push(m); return; }
    pending.push({ geo, material });
  };
  for (const g of groups.values()) {
    const named = !g.name.startsWith('_');
    let motion = named ? MOTIONS.find(([, re]) => re.test(g.name))?.[0] : null;
    const bs = g.box.getSize(new THREE.Vector2()), bc = g.box.getCenter(new THREE.Vector2());
    const share = (bs.x * bs.y) / (size.x * size.y);
    if (motion && motion !== 'spin' && motion !== 'nod' && (share > 0.2 || STILL.test(g.name))) motion = null;
    if (motion === 'nod' && share > 0.45) motion = null;
    if (motion === 'spin' && (bs.x / bs.y > 1.5 || bs.y / bs.x > 1.5)) motion = null;
    // Pivot: legs from the top, wheels at center, wings/tails at the edge nearest the body.
    const near = new THREE.Vector2(THREE.MathUtils.clamp(center.x, g.box.min.x, g.box.max.x), THREE.MathUtils.clamp(center.y, g.box.min.y, g.box.max.y));
    const pivot = motion === 'walk' ? new THREE.Vector2(bc.x, g.box.min.y) : motion === 'spin' ? bc : near;
    let bi = 0;
    const holder = motion ? new THREE.Bone() : null;
    if (holder) { holder.name = `${g.name.replace(/[^\w]+/g, '_')}_${bones.length}`; holder.position.set(pivot.x - center.x, pivot.y - center.y, 0); rootBone.add(holder); bi = bones.push(holder) - 1; }
    const reach = Math.max(bs.x, bs.y) * 0.45;
    for (const i of g.idx) {
      const path = data.paths[i];
      const st = path.userData.style;
      const z = (i / total) * depth;
      if (st.fill && st.fill !== 'none' && relief) {
        for (const shape of SVGLoader.createShapes(path)) {
          // With a photo skin, a gentle relief keeps the photo crisp; flat-colour vectors get fuller volume.
          const geo = inflateShape(shape, relief, span, skin ? 0.045 : 0.1, detail);
          if (!geo) continue;
          addSkinned(geo, skin || mat(path.color, st.fillOpacity ?? 1), bi, pivot, reach);
        }
      } else if (st.fill && st.fill !== 'none') {
        const shapes = SVGLoader.createShapes(path);
        if (shapes.length) {
          const geo = new THREE.ExtrudeGeometry(shapes, { depth: depth * 0.5, bevelEnabled: true, bevelThickness: depth * 0.08, bevelSize: depth * 0.05, bevelSegments: 2, curveSegments: 8 });
          // Cap UVs are the raw SVG coordinates (set before the pivot move), so the photo lines up exactly.
          geo.translate(0, 0, z * 0.12); // parts stacked tightly: no visible seams between layers
          const colorMat = mat(path.color, st.fillOpacity ?? 1);
          if (skin) { const hsl = {}; colorMat.color.getHSL(hsl); colorMat.color.setHSL(hsl.h, hsl.s * 0.25, Math.min(0.28, hsl.l * 0.5)); } // side walls: a dark, neutral edge so the photo reads as the surface
          addSkinned(geo, skin ? [skin, colorMat] : colorMat, bi, pivot, reach);
        }
      }
      if (!skin && st.stroke && st.stroke !== 'none') {
        for (const sp of path.subPaths) {
          const geo = SVGLoader.pointsToStroke(sp.getPoints(), st);
          if (!geo) continue;
          if (relief) { const p = geo.attributes.position; for (let k = 0; k < p.count; k++) p.setZ(k, relief.at(p.getX(k), p.getY(k)) + span * 0.004); }
          else geo.translate(0, 0, z * 0.12 + depth * 0.62);
          addSkinned(geo, mat(new THREE.Color().setStyle(st.stroke), st.strokeOpacity ?? 1), bi, pivot, reach);
        }
      }
    }
    if (holder) {
      holder.userData.motion = motion;
      holder.userData.rootX = bc.x;
      parts.push({ name: g.name, motion });
    }
  }
  if (pending.length) {
    const flat = pending.map(({ geo, material }) => {
      let g = geo.index ? geo.toNonIndexed() : geo;
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      const n = g.attributes.position.count, col = new Float32Array(n * 3);
      const c = skin && material === skin ? new THREE.Color(1, 1, 1) : (material.color || new THREE.Color(1, 1, 1));
      for (let k = 0; k < n; k++) col.set([c.r, c.g, c.b], k * 3);
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      for (const key of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color', 'skinIndex', 'skinWeight'].includes(key)) g.deleteAttribute(key);
      return g;
    });
    const merged = mergeGeometries(flat, false);
    const mat = skin ? skin : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.05, side: THREE.DoubleSide });
    if (skin) mat.vertexColors = true; // strokes keep their colour; photo-skinned fills are white × photo
    const m = new THREE.SkinnedMesh(merged, mat);
    m.castShadow = true; m.frustumCulled = false;
    inner.add(m); skinned.push(m);
  }
  const skeleton = new THREE.Skeleton(bones);
  object.updateMatrixWorld(true);
  for (const m of skinned) m.bind(skeleton);
  // Legs alternate by position.
  const legs = [];
  object.traverse((o) => o.userData.motion === 'walk' && legs.push(o));
  legs.sort((a, b) => a.userData.rootX - b.userData.rootX).forEach((o, i) => (o.userData.sign = i % 2 ? -1 : 1));
  return { object, parts, width: size.x * s, height, depth: depth * s, hasWalk: parts.some((p) => p.motion === 'walk'), hasFlap: parts.some((p) => p.motion === 'flap') };
}

// Procedural gait in the vertex shader: works even when F13 draws legs as part of the body.
// Vertices below the hip swing in a stride (front and back half in opposite phase, feet lift on the
// forward swing); "swim" sends a wave along the body instead.
function gaitMaterial(material, U, meshToRoot) {
  const m = material.clone();
  const base = material.onBeforeCompile; // keep any shader patch of the original (e.g. the hull's two-view texturing)
  const baseKey = material.customProgramCacheKey?.() || '';
  m.onBeforeCompile = (sh, r) => {
    base?.call(material, sh, r);
    Object.assign(sh.uniforms, U, { uRoot: { value: meshToRoot }, uRootInv: { value: meshToRoot.clone().invert() } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uPhase, uAmp, uHip, uLift, uWave, uLen; uniform mat4 uRoot, uRootInv;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        vec4 r = uRoot * vec4(transformed, 1.0);
        float leg = clamp((uHip - r.y) / uHip, 0.0, 1.0);
        float side = r.x > 0.0 ? 0.0 : 3.14159;
        float sw = sin(uPhase + side);
        r.x += sw * uAmp * leg * leg;
        r.y += max(0.0, sw) * uLift * leg * leg;
        r.y += sin(r.x / uLen * 6.2831 - uPhase) * uWave * abs(r.x) / uLen;
        transformed = (uRootInv * r).xyz;
      }`);
  };
  m.customProgramCacheKey = () => 'spawn-gait|' + baseKey;
  return m;
}


/** A live copy of a template with its own animated parts. */
/** A live copy of a template with its own animated parts. gait: 'run' | 'swim' | null */
export function instance(template, gait = null) {
  const object = skeletonClone(template.object);
  const movers = [];
  object.traverse((o) => { if (o.userData.motion) movers.push(o); });
  const inst = { object, body: object.children[0], movers, phase: Math.random() * 10, gait, h: template.height, U: null };
  if (gait) {
    const h = template.height;
    inst.U = { base: gait === 'run' && !template.hasWalk, uPhase: { value: 0 }, uAmp: { value: gait === 'run' && !template.hasWalk ? h * 0.13 : 0 }, uHip: { value: h * 0.42 }, uLift: { value: h * 0.06 }, uWave: { value: gait === 'swim' ? h * 0.07 : 0 }, uLen: { value: Math.max(0.5, template.width) } };
    object.updateMatrixWorld(true);
    const toRoot = object.matrixWorld.clone().invert();
    object.traverse((o) => {
      if (!o.isMesh) return;
      const m2r = toRoot.clone().multiply(o.matrixWorld);
      o.material = Array.isArray(o.material) ? o.material.map((mm) => gaitMaterial(mm, inst.U, m2r)) : gaitMaterial(o.material, inst.U, m2r);
    });
  }
  return inst;
}

/**
 * Animate one frame. stride: gait phase in radians (advance it with speed), air: hero is mid-jump.
 * Named parts get follow-through: tails lag the stride, wings beat with a fast down-stroke, heads nod.
 */
export function animate(inst, stride, { air = false, effort = 1, t = 0 } = {}) {
  const p = stride + inst.phase;
  const h = inst.h;
  const k = Math.max(0.12, Math.min(1, effort)); // 0 = standing still, 1 = full run
  for (const o of inst.movers) {
    const m = o.userData.motion, s = o.userData.sign || 1;
    if (m === 'walk') o.rotation.z = air ? 0.5 * s : 0.5 * k * Math.sin(p) * s;
    else if (m === 'flap') { const w = Math.sin(p * 1.4); o.rotation.z = 0.6 * Math.sign(w) * Math.pow(Math.abs(w), 0.6); }
    else if (m === 'wag') o.rotation.z = 0.28 * Math.sin(p * 1.0 - 1.1) + 0.12 * Math.sin(p * 2.0 - 0.6);
    else if (m === 'spin') o.rotation.z = -p * 1.6;
    else if (m === 'flicker') o.scale.setScalar(1 + 0.2 * Math.sin(p * 3.3));
    else if (m === 'nod') o.rotation.z = 0.06 * Math.sin(p * 2 + 0.6);
  }
  const b = inst.body;
  if (inst.gait === 'run') {
    // Two bounces per stride, a slight rocking pitch, and squash on each footfall — scaled by effort,
    // plus breathing when standing still.
    const bounce = Math.abs(Math.sin(p));
    const breathe = Math.sin(t * 2.4 + inst.phase) * 0.018 * (1 - k);
    b.position.y = air ? 0 : bounce * h * 0.06 * k;
    b.rotation.z = air ? 0 : Math.sin(p) * 0.06 * k + Math.sin(t * 1.3 + inst.phase) * 0.02 * (1 - k);
    const sq = air ? 0 : Math.cos(p * 2) * 0.035 * k + breathe;
    b.scale.set(1 + sq * 0.6, 1 - sq + breathe * 2, 1);
    if (inst.U) { inst.U.uPhase.value = p; inst.U.uAmp.value = inst.U.base ? (air ? h * 0.04 : h * 0.13 * k) : 0; }
  } else if (inst.gait === 'swim') {
    b.position.y = Math.sin(p * 0.5) * h * 0.05;
    b.rotation.z = Math.sin(p * 0.5 + 0.8) * 0.06;
    if (inst.U) inst.U.uPhase.value = p * 0.7;
  } else {
    b.position.y = Math.sin(p * 0.6) * h * 0.02;
  }
}

export function dispose(obj) {
  obj.traverse((o) => { o.geometry?.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); });
}


// One pose function shared by the live game and the exported clips.
function angleFor(o, p, amp = 1) {
  const m = o.userData.motion, sg = o.userData.sign || 1;
  if (m === 'walk') return 0.5 * Math.sin(p) * sg * amp;
  if (m === 'flap') return 0.6 * Math.sin(p) * amp;
  if (m === 'wag') return 0.28 * Math.sin(p - 1.1) * amp;
  if (m === 'spin') return -p;
  return 0;
}

/** Export a character as a rigged, animated GLB (Run + Idle clips) that Blender, Unity or three.js can load. */
export async function exportGLB(template, name = 'character') {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  const obj = skeletonClone(template.object);
  const movers = [];
  obj.traverse((o) => { if (o.isBone && o.userData.motion) movers.push(o); });
  const clip = (label, amp, seconds) => {
    const N = 24, times = [];
    for (let k = 0; k <= N; k++) times.push((k / N) * seconds);
    const tracks = movers.map((b) => {
      const vals = [];
      for (let k = 0; k <= N; k++) { const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), angleFor(b, (k / N) * Math.PI * 2, amp)); vals.push(q.x, q.y, q.z, q.w); }
      return new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, times, vals);
    });
    return new THREE.AnimationClip(label, seconds, tracks);
  };
  const glb = await new GLTFExporter().parseAsync(obj, { binary: true, animations: movers.length ? [clip('Run', 1, 0.7), clip('Idle', 0.18, 2.4)] : [] });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' }));
  a.download = `${name.replace(/[^\w]+/g, '-').toLowerCase()}.glb`;
  a.click();
}
