// Track kits for the lane runner (the look of Pixelfork's hit runners/drivers): endless segments of
// low-poly road, rails, trees, water and buildings that scroll toward the camera.
import * as THREE from 'three';

const SEG = 20, COUNT = 9;
const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });
const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; return o; };

function tree(m1, m2, s = 1) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * s, 0.25 * s, 1.2 * s, 6), m1); trunk.position.y = 0.6 * s; g.add(trunk);
  for (let k = 0; k < 3; k++) { const c = new THREE.Mesh(new THREE.ConeGeometry((1.3 - k * 0.3) * s, 1.4 * s, 7), m2); c.position.y = (1.4 + k * 0.75) * s; c.castShadow = true; g.add(c); }
  return g;
}
function windowsTexture(base) {
  const c = Object.assign(document.createElement('canvas'), { width: 64, height: 128 });
  const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, 64, 128);
  for (let y = 6; y < 128; y += 14) for (let x = 6; x < 64; x += 14) { g.fillStyle = Math.random() < 0.45 ? '#ffe9a8' : 'rgba(20,30,50,.85)'; g.fillRect(x, y, 8, 9); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
// Animated ocean: gentle waves in the vertex shader, depth tint and sparkle.
function ocean(color) {
  const geo = new THREE.PlaneGeometry(400, 400, 120, 120);
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.95 });
  const U = { uTime: { value: 0 } };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z += sin(position.x * 0.25 + uTime * 1.3) * 0.18 + cos(position.y * 0.3 + uTime) * 0.14;');
  };
  const w = new THREE.Mesh(geo, m); w.rotation.x = -Math.PI / 2; w.receiveShadow = true;
  w.userData.U = U;
  return w;
}

export const KITS = ['highway', 'boardwalk', 'city', 'neon', 'snow'];

/** Builds a scrolling track. Returns { group, update(dt, speed), floorY, lanes } */
export function buildTrack(kit, W) {
  const group = new THREE.Group();
  const segs = [];
  const dark = ['night', 'space'].includes(W.mood);
  const extras = [];
  if (kit === 'boardwalk') {
    const sea = ocean('#1f8fb8'); sea.position.set(0, -1.6, -120); group.add(sea); extras.push(sea);
    const sand = mat('#e9d29a'), palmT = mat('#7a5a3a'), palmL = mat('#3f9e4a');
    for (let k = 0; k < 7; k++) {
      const isl = new THREE.Group();
      const s = THREE.MathUtils.randFloat(5, 11);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(s, s * 1.25, 1.6, 10), sand); top.position.y = -1.2; isl.add(top);
      for (let p = 0; p < 2; p++) { const t = tree(palmT, palmL, 1.3); t.position.set(THREE.MathUtils.randFloat(-s / 2, s / 2), -0.4, THREE.MathUtils.randFloat(-s / 2, s / 2)); isl.add(t); }
      isl.position.set((k % 2 ? 1 : -1) * THREE.MathUtils.randFloat(22, 50), 0, -k * 30 - 20);
      group.add(isl);
    }
  } else if (kit !== 'neon') {
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), mat(kit === 'snow' ? '#eef3f8' : kit === 'city' ? '#3d4048' : '#5aa04a'));
    grass.rotation.x = -Math.PI / 2; grass.position.set(0, -0.06, -120); grass.receiveShadow = true; group.add(grass);
  } else {
    const grid = new THREE.GridHelper(400, 160, '#ff3df2', '#3a1a6a'); grid.position.set(0, -0.05, -120); group.add(grid);
  }
  const road = mat(kit === 'snow' ? '#dfe6ee' : kit === 'neon' ? '#0d0a1f' : '#4a4f5a');
  const plank = mat('#b88a55'), plank2 = mat('#a97b48'), post = mat('#6b4a2b');
  const white = new THREE.MeshBasicMaterial({ color: '#f5f5f5' }), yellow = new THREE.MeshBasicMaterial({ color: '#ffcf3f' });
  const neonL = new THREE.MeshBasicMaterial({ color: new THREE.Color('#33f0ff').multiplyScalar(2.2) }), neonR = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3df2').multiplyScalar(2.2) });
  const railM = mat('#c9ced6', { metalness: 0.5, roughness: 0.4 }), trunk = mat('#6d4a2c'), leaves = mat(kit === 'snow' ? '#e8f0f4' : '#2f8a3a');
  const winTex = windowsTexture(dark ? '#1c2233' : '#5c6b84');
  const bld = new THREE.MeshStandardMaterial({ map: winTex, roughness: 0.7, emissive: dark ? '#ffe9a8' : '#000', emissiveMap: dark ? winTex : null, emissiveIntensity: dark ? 0.6 : 0 });
  for (let i = 0; i < COUNT; i++) {
    const s = new THREE.Group();
    if (kit === 'boardwalk') {
      for (let z = 0; z < SEG; z += 1) s.add(box(9.6, 0.25, 0.9, z % 2 ? plank : plank2, 0, -0.12, -z));
      for (const x of [-4.9, 4.9]) for (let z = 0; z < SEG; z += 5) { s.add(box(0.35, 3, 0.35, post, x, -1.2, -z)); s.add(box(0.2, 1.1, 0.2, post, x, 0.55, -z)); }
      for (const x of [-4.9, 4.9]) s.add(box(0.12, 0.12, SEG, post, x, 1.05, -SEG / 2));
    } else {
      s.add(box(kit === 'city' ? 9 : 9.6, 0.1, SEG, road, 0, -0.04, -SEG / 2));
      for (let z = 2; z < SEG; z += 5) for (const x of [-1.4, 1.4]) s.add(box(0.14, 0.02, 2.2, kit === 'neon' ? neonR : white, x, 0.02, -z));
      for (const x of [-4.6, 4.6]) s.add(box(0.16, 0.02, SEG, kit === 'neon' ? (x < 0 ? neonL : neonR) : kit === 'snow' ? white : yellow, x, 0.02, -SEG / 2));
      if (kit === 'highway' || kit === 'snow') {
        for (const x of [-5.4, 5.4]) { s.add(box(0.12, 0.5, SEG, railM, x, 0.7, -SEG / 2)); for (let z = 0; z < SEG; z += 4) s.add(box(0.15, 0.9, 0.15, railM, x, 0.45, -z)); }
        for (let k = 0; k < 5; k++) { const t = tree(trunk, leaves, THREE.MathUtils.randFloat(0.9, 1.6)); t.position.set((k % 2 ? 1 : -1) * THREE.MathUtils.randFloat(8, 26), 0, -Math.random() * SEG); s.add(t); }
      }
      if (kit === 'city') {
        const walk = mat('#9aa0aa');
        for (const x of [-5.6, 5.6]) s.add(box(2.2, 0.3, SEG, walk, x, 0.1, -SEG / 2));
        for (const side of [-1, 1]) for (let z = 0; z < SEG; z += 7) {
          const hgt = THREE.MathUtils.randFloat(8, 26), w = THREE.MathUtils.randFloat(5, 8);
          const b = box(w, hgt, 6, bld, side * (9 + w / 2), hgt / 2, -z - 3);
          b.material = bld.clone(); b.material.map = winTex.clone(); b.material.map.repeat.set(w / 4, hgt / 6); b.material.map.needsUpdate = true;
          s.add(b);
          const lamp = box(0.12, 3.4, 0.12, railM, side * 4.9, 1.7, -z); s.add(lamp);
          const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe2a0').multiplyScalar(dark ? 2.5 : 1.2) })); bulb.position.set(side * 4.6, 3.4, -z); s.add(bulb);
        }
      }
      if (kit === 'neon') for (let z = 0; z < SEG; z += 10) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(6.5, 0.12, 8, 40), z % 20 ? neonL : neonR); ring.position.set(0, 3, -z); s.add(ring);
      }
    }
    s.position.z = -i * SEG + SEG;
    group.add(s); segs.push(s);
  }
  return {
    group,
    floorY: 0,
    update(dt, v, t) {
      for (const s of segs) { s.position.z += v * dt; if (s.position.z > SEG * 1.5) s.position.z -= COUNT * SEG; }
      for (const e of extras) if (e.userData.U) e.userData.U.uTime.value = t;
    },
  };
}
