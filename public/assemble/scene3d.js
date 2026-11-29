// True 3D view: Gemini rebuilds the piece from boxes and cylinders (cm) and three.js plays the same assembly steps.
import { api } from '../engine.js';
import { byId } from './dom.js';

const CM = 0.01; // three.js units are metres
const DEFAULT_COLOR = '#e9e4da';
const ARRIVAL_DISTANCE = 0.45, ARRIVAL_LIFT = 0.25; // of the model size
let model = null; // { manual, host, renderer, scene, camera, controls, items, center, size, resize, THREE }

export const has3dModel = () => model !== null;
export const reset3dModel = () => close3dModel();

// host: the element the 3D view fills (the video's stage by default); onOrbit() when the person starts dragging.
// general: not furniture, so Gemini shapes the primitives to the object's silhouette.
export async function load3dModel(manual, { host = byId('stage3'), onOrbit = stopSpinButton, general = false } = {}) {
  if (model?.manual === manual && model.host === host) return;
  const parts = await fetchBlockModel(manual, general);
  const THREE = await import('three');
  const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
  // Not furniture: curved things read better with softened box edges than with sharp boards.
  const rounded = general ? (await import('three/addons/geometries/RoundedBoxGeometry.js')).RoundedBoxGeometry : null;
  close3dModel();
  const renderer = createRenderer(THREE, host);
  const scene = createScene(THREE);
  // Not furniture: every piece in the guide's own cream and ink, like the furniture 3D view, not the object's paint.
  const items = parts.map((part) => addPart(THREE, scene, general ? { ...part, color: null } : part, stepFinder(manual), rounded));
  const bounds = new THREE.Box3();
  items.forEach((item) => bounds.expandByObject(item.mesh));
  const center = bounds.getCenter(new THREE.Vector3()), size = bounds.getSize(new THREE.Vector3()).length();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
  camera.position.set(center.x + size * 1.1, center.y + size * 0.8, center.z + size * 1.5);
  const controls = createControls(OrbitControls, camera, renderer, center, size, onOrbit);
  const resize = () => fitRenderer(renderer, camera, host);
  addEventListener('resize', resize);
  resize();
  model = { manual, host, THREE, renderer, scene, camera, controls, items, center, size, resize };
}

export function close3dModel() {
  if (!model) return;
  removeEventListener('resize', model.resize);
  model.renderer.dispose();
  model.host.replaceChildren();
  model = null;
}

const stopSpinButton = () => byId('spin')?.setAttribute('aria-pressed', false);

async function fetchBlockModel(manual, general) {
  if (manual.pieces?.length) return validParts(manual.pieces); // precise manuals already have their pieces in 3D
  const names = [...new Set(manual.groups.map((g) => g.name))];
  const reply = await api('/api/manual/model3d', { object: manual.plan.object, parts: names, category: manual.category, image: manual.photo || undefined, general });
  const parts = validParts(reply.parts);
  if (!parts.length) throw new Error('no 3D parts');
  return parts;
}

// Pieces come from a model or a saved guide: only a bounded number of well-formed ones are built, with finite sizes
// and positions in a sane range (cm), a known shape and a #rrggbb colour.
const MAX_PARTS = 80, MAX_CM = 1000;
const finiteList = (v, n) => Array.isArray(v) && v.length >= n && v.length <= 3 && v.every((x) => Number.isFinite(Number(x)));
const clampList = (v, lo, hi) => v.map((x) => Math.min(hi, Math.max(lo, Number(x))));
function validParts(parts) {
  if (!Array.isArray(parts)) return [];
  return parts.slice(0, MAX_PARTS).filter((p) => p && typeof p === 'object').map((p) => ({
    ...p,
    part: typeof p.part === 'string' ? p.part.slice(0, 200) : '',
    shape: p.shape === 'cylinder' ? 'cylinder' : 'box',
    size: finiteList(p.size, 1) ? clampList(p.size, 0, MAX_CM) : [],
    pos: finiteList(p.pos, 3) ? clampList(p.pos, -MAX_CM, MAX_CM) : [0, 0, 0],
    rot: finiteList(p.rot, 3) ? clampList(p.rot, -360, 360) : [0, 0, 0],
    color: /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : null,
  }));
}

function createRenderer(THREE, host) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0xffffff);
  host.append(renderer.domElement);
  return renderer;
}

function createScene(THREE) {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d4cc, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(1.2, 2.4, 1.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShadowMaterial({ opacity: 0.16 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  return scene;
}

// The manual step of every named part, so the 3D pieces arrive in the same order as on paper.
function stepFinder(manual) {
  const stepOf = new Map();
  manual.steps.forEach((step, k) => step.add.forEach((i) => { const name = manual.groups[i].name.toLowerCase(); if (!stepOf.has(name)) stepOf.set(name, k); }));
  return (part) => {
    const name = String(part).toLowerCase();
    if (stepOf.has(name)) return stepOf.get(name);
    for (const [known, step] of stepOf) if (known.includes(name) || name.includes(known)) return step;
    return manual.steps.length - 1;
  };
}

const ROUNDING = 0.3; // of a rounded box's thinnest side

function partGeometry(THREE, { shape, size }, rounded) {
  const [a, b, c] = (size || []).map(Number);
  const atLeast = (minimum, value, fallback) => Math.max(minimum, value || fallback) * CM;
  if (shape === 'cylinder') { const radius = atLeast(0.3, a, 1.5); return new THREE.CylinderGeometry(radius, radius, atLeast(0.5, b, 40), rounded ? 32 : 20); }
  const [w, h, d] = [atLeast(0.3, a, 10), atLeast(0.3, b, 2), atLeast(0.3, c, 10)];
  return rounded ? new rounded(w, h, d, 3, Math.min(w, h, d) * ROUNDING) : new THREE.BoxGeometry(w, h, d);
}

function addPart(THREE, scene, part, findStep, rounded = null) {
  const geometry = partGeometry(THREE, part, rounded);
  const color = /^#[0-9a-f]{6}$/i.test(part.color || '') ? part.color : DEFAULT_COLOR;
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.75, transparent: true }));
  mesh.castShadow = mesh.receiveShadow = true;
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, rounded ? 50 : 25), new THREE.LineBasicMaterial({ color: 0x111111, transparent: true }));
  mesh.add(edges);
  const [rx, ry, rz] = (part.rot || [0, 0, 0]).map((deg) => ((Number(deg) || 0) * Math.PI) / 180);
  mesh.rotation.set(rx, ry, rz);
  const final = new THREE.Vector3(...(part.pos || [0, 0, 0]).map((v) => (Number(v) || 0) * CM));
  mesh.position.copy(final);
  scene.add(mesh);
  return { mesh, edges, final, step: findStep(part.part) };
}

function createControls(OrbitControls, camera, renderer, center, size, onOrbit) {
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(center);
  Object.assign(controls, { enableDamping: true, autoRotate: true, autoRotateSpeed: 1.2, minDistance: size * 0.3, maxDistance: size * 5, zoomSpeed: 1.2 });
  controls.addEventListener('start', () => { controls.autoRotate = false; onOrbit(); });
  // Orbiting must not also pan or zoom the 2D stage underneath.
  for (const type of ['wheel', 'pointerdown', 'pointermove', 'dblclick']) renderer.domElement.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
  controls.update();
  return controls;
}

function fitRenderer(renderer, camera, box) {
  const width = box.clientWidth || 760, height = box.clientHeight || 420;
  renderer.setSize(width, height, false);
  Object.assign(renderer.domElement.style, { width: '100%', height: '100%' });
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

export const resize3d = () => model?.resize();

export function toggleAutoRotate() {
  if (!model) return null;
  model.controls.autoRotate = !model.controls.autoRotate;
  return model.controls.autoRotate;
}

// Step n: earlier parts in place, step-n parts flying in (progress 0 → 1) from away from the built part and above.
export function render3dStep(n, progress) {
  const { THREE, items, size, center, controls, renderer, scene, camera } = model;
  const built = items.filter((item) => item.step < n);
  const origin = built.length ? built.reduce((sum, item) => sum.add(item.final), new THREE.Vector3()).multiplyScalar(1 / built.length) : center.clone().setY(0);
  for (const item of items) {
    item.mesh.position.copy(item.final);
    item.mesh.visible = item.step <= n;
    if (item.step === n) item.mesh.position.addScaledVector(arrivalDirection(THREE, item.final, origin, size), size * ARRIVAL_DISTANCE * (1 - progress));
  }
  controls.update();
  renderer.render(scene, camera);
}

function arrivalDirection(THREE, final, origin, size) {
  const direction = final.clone().sub(origin);
  direction.y = Math.max(direction.y, 0) + size * ARRIVAL_LIFT;
  if (direction.lengthSq() < 1e-6) direction.set(0, 1, 0);
  return direction.normalize();
}
