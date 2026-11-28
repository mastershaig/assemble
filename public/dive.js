// Dive — every F13 diagram becomes a 3D pop-up; click any part to fly inside it.
import * as THREE from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';

const $ = (id) => document.getElementById(id);
// Build DOM from parts instead of HTML strings: F13 part names and web facts are never parsed as markup.
function h(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids.flat().filter((k) => k != null && k !== false));
  return e;
}
const TOPICS = ['the human heart, labelled', 'a red bicycle', 'a smartphone', 'cross-section of a volcano', 'a labelled plant cell', 'an espresso machine', 'the layers of the Earth', 'a golden retriever puppy'];
const KEEP_LEVELS = 6;

// ---------- Scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#07060f');
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.001, 1e6);
scene.add(camera);
scene.add(new THREE.AmbientLight('#ffffff', 1.6));
const sun = new THREE.DirectionalLight('#ffffff', 2.2);
sun.position.set(0.6, 0.8, 1.4);
camera.add(sun); // light travels with the camera so every level is lit the same

// Stars ride with the camera so they're always around you.
{
  const n = 2500, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(20 + Math.random() * 60);
    pos.set([v.x, v.y, v.z], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const stars = new THREE.Points(g, new THREE.PointsMaterial({ color: '#8f88c9', size: 0.12, sizeAttenuation: true }));
  camera.add(stars);
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- State ----------
const levels = [];       // { group, inner, parts, size, center, name, viewSize, text }
let current = -1;        // index into levels
let zoomTotal = 1;       // how much smaller the current level is than the first
const look = new THREE.Vector3();
let flight = null;       // camera tween
let busy = false;
let muted = false;
let real = false;        // reality mode: show Espresso's photo instead of the vectors

// ---------- F13 ----------
async function draw(prompt, subject, depth, dive, photo = false) {
  const res = await fetch(dive ? '/api/dive' : '/api/generate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, subject, depth, photo, ...dive }),
  });
  const data = await res.json();
  if (!res.ok || !data.svg) throw new Error(data.code === 'unsupported_request' ? "F13 couldn't picture that one. Try another part." : data.error || 'F13 returned no drawing');
  $('badge').textContent = data.source === 'f13' ? `drawn by F13 Espresso · ${(data.ms / 1000).toFixed(1)}s${data.cached ? ' (cached)' : ''}` : 'demo drawings (no F13 key)';
  return data;
}

// The server's zoom director turns a clicked part into the next-smaller subject for F13.
function drawInside(lv, part, depth) {
  return drawInside_(lv, part, depth).then((d) => { if (d.line) voiceFor(d.line); return d; });
}
function drawInside_(lv, part, depth) {
  return draw('', part.name, depth, { part: part.name, parent: { title: lv.title, chain: levels.slice(0, levels.indexOf(lv) + 1).map((l) => l.name), parts: lv.parts.map((p) => p.name.toLowerCase()) } });
}

// ---------- SVG → 3D ----------
function cleanName(raw) {
  if (!raw) return null;
  const n = raw.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!/[a-z]{3}/i.test(n)) return null;
  if (/^(path|g|group|layer|shape|rect|circle|ellipse|polygon|polyline|line|svg|object|element|background|bg)\s*\d*$/i.test(n)) return null;
  if (/^[a-z]{1,3}\s?\d+$/i.test(n)) return null;
  return n.charAt(0).toUpperCase() + n.slice(1);
}

// Espresso names parts two ways: diagrams use data-part="left-ventricle",
// drawings wrap each piece in <g id="component-N"> with a <!--name--> comment inside.
function ownName(el) {
  if (!el.getAttribute) return null;
  const dp = el.getAttribute('data-part');
  if (dp) return cleanName(dp);
  const id = el.getAttribute('id') || '';
  if (/^component-\d+$/.test(id)) {
    const w = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_COMMENT);
    const c = w.nextNode();
    return c ? cleanName(c.nodeValue) : null;
  }
  return cleanName(el.getAttribute('data-name') || (/^ti-/.test(id) ? '' : id));
}
function nameUp(node, root) {
  for (let n = node; n && n !== root; n = n.parentNode) { const nm = ownName(n); if (nm) return nm; }
  return null;
}

function buildLevel(svgText) {
  const data = new SVGLoader().parse(svgText);
  const root = data.xml;
  const desc = root.querySelector('desc')?.textContent?.trim() || '';
  const title = root.querySelector('title')?.textContent?.trim().toLowerCase() || '';

  // viewBox
  let [vx, vy, vw, vh] = (root.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
  if (!vw) {
    const b = new THREE.Box2();
    for (const p of data.paths) for (const sp of p.subPaths) for (const pt of sp.getPoints()) b.expandByPoint(pt);
    vx = b.min.x; vy = b.min.y; vw = b.max.x - b.min.x; vh = b.max.y - b.min.y;
  }
  const V = Math.max(vw, vh);

  const group = new THREE.Group();
  const inner = new THREE.Group();          // SVG units, y flipped, centered
  inner.scale.set(1 / V, -1 / V, 1 / V);
  inner.position.set(-(vx + vw / 2) / V, (vy + vh / 2) / V, 0);
  group.add(inner);

  const named = data.paths.map((p) => nameUp(p.userData.node, root));
  const hasParts = named.some(Boolean);
  const parts = new Map(); // one clickable part per name, however many shapes it spans
  const meshes = [];
  const total = data.paths.length;
  const depth = V * 0.012;
  data.paths.forEach((path, i) => {
    const name = named[i];
    const style = path.userData.style;
    const filled = style.fill && style.fill !== 'none';
    const stroked = style.stroke && style.stroke !== 'none';
    // Unnamed lines in a labelled diagram are label leader lines; unnamed full-frame fills are backdrops.
    if (!name && hasParts && !filled) return;
    if (!name && filled) {
      const b = new THREE.Box2();
      for (const sp of path.subPaths) for (const pt of sp.getPoints()) b.expandByPoint(pt);
      const s = b.getSize(new THREE.Vector2());
      if (s.x * s.y > vw * vh * 0.8) return;
    }
    let part = null;
    if (name) {
      const k = name.toLowerCase();
      if (!parts.has(k)) parts.set(k, { name, meshes: [], lift: 0, delay: parts.size * 60 });
      part = parts.get(k);
    }
    const base = (i / total) * V * 0.1;
    if (filled) {
      const shapes = SVGLoader.createShapes(path);
      if (shapes.length) {
        const geo = new THREE.ExtrudeGeometry(shapes, { depth, bevelEnabled: false, curveSegments: 8 });
        meshes.push(addMesh(inner, part, geo, path.color, style.fillOpacity ?? 1, base));
      }
    }
    if (stroked) {
      for (const sp of path.subPaths) {
        const geo = SVGLoader.pointsToStroke(sp.getPoints(), style);
        if (!geo) continue;
        meshes.push(addMesh(inner, part, geo, new THREE.Color().setStyle(style.stroke), style.strokeOpacity ?? 1, base + depth * 1.05));
      }
    }
  });
  let list = [...parts.values()].filter((p) => p.meshes.length);
  // Nothing named: every shape becomes its own clickable part.
  if (!list.length) meshes.forEach((m, i) => { const p = { name: `Part ${i + 1}`, meshes: [m], lift: 0, delay: i * 30 }; m.userData.part = p; list.push(p); });
  for (const m of meshes) m.userData.delay = m.userData.part?.delay ?? 0;
  return { group, inner, parts: list, meshes, V, vw, vh, desc, title };
}

function addMesh(inner, part, geo, color, opacity, base) {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide, transparent: true, opacity });
  mat.userData.baseOpacity = opacity;
  const m = new THREE.Mesh(geo, mat);
  m.userData.part = part;
  m.userData.base = base;
  m.position.z = base;
  inner.add(m);
  part?.meshes.push(m);
  return m;
}

// The photo Espresso returns sits exactly in the drawing's frame: lay it on a plane under the vectors.
function addPhoto(lv, url) {
  if (!url) return;
  const tex = new THREE.TextureLoader().load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(lv.vw / lv.V, lv.vh / lv.V),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
  );
  plane.position.z = 0.002;
  lv.group.add(plane);
  lv.photo = plane;
}

function placeLevel(lv, center, size) {
  lv.group.position.copy(center);
  lv.group.scale.setScalar(size);
  lv.center = center.clone();
  lv.size = size;
  lv.born = performance.now();
  scene.add(lv.group);
}

function setFade(lv, o, keep) {
  lv.fade = o; lv.keep = keep;
}

// ---------- Camera ----------
// Frame what is actually drawn (not the empty canvas around it), for any screen shape.
function viewLevel(lv, tilt = 0) {
  lv.group.updateMatrixWorld(true);
  const box = new THREE.Box3();
  for (const m of lv.meshes) box.expandByObject(m);
  if (box.isEmpty()) return viewFor(lv.center, lv.size, tilt);
  const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const d = Math.max(s.y / 2 / tan, s.x / 2 / (tan * camera.aspect)) * 1.55;
  c.z = lv.center.z;
  return { pos: new THREE.Vector3(c.x, c.y - Math.sin(tilt) * d, c.z + Math.cos(tilt) * d), look: c };
}

function viewFor(center, size, tilt = 0) {
  const fov = THREE.MathUtils.degToRad(camera.fov);
  const d = (size / 2) / Math.tan(fov / 2) / Math.min(1, camera.aspect) * 1.25;
  return { pos: new THREE.Vector3(center.x, center.y - Math.sin(tilt) * d, center.z + Math.cos(tilt) * d), look: center.clone() };
}

function fly(to, ms = 1600) {
  return new Promise((done) => {
    flight = { from: camera.position.clone(), fromLook: look.clone(), to, t0: performance.now(), ms, done };
  });
}
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

// Rescale the world so the current level is size 1 at the origin (keeps float precision sane forever).
function normalize(lv) {
  const f = 1 / lv.size, C = lv.center.clone();
  for (const l of levels) {
    l.group.position.sub(C).multiplyScalar(f);
    l.group.scale.multiplyScalar(f);
    l.center.sub(C).multiplyScalar(f);
    l.size *= f;
  }
  camera.position.sub(C).multiplyScalar(f);
  look.sub(C).multiplyScalar(f);
  if (flight) { flight.to.pos.sub(C).multiplyScalar(f); flight.to.look.sub(C).multiplyScalar(f); }
}

// ---------- Narration ----------
// Narration: Gemini TTS voice (prefetched per line), falling back to the browser's voice.
const voices = new Map();
function voiceFor(text) {
  if (!voices.has(text)) voices.set(text, fetch('/api/voice', { method: 'POST', body: JSON.stringify({ text }) })
    .then((r) => (r.status === 200 ? r.blob() : null)).then((b) => b && URL.createObjectURL(b)).catch(() => null));
  return voices.get(text);
}
let speaking = null;
async function say(text) {
  $('say').textContent = text || '';
  speaking?.pause(); speechSynthesis?.cancel();
  if (muted || !text) return;
  const url = await voiceFor(text);
  if ($('say').textContent !== text) return; // something newer is being said
  if (url) { speaking = new Audio(url); speaking.play().catch(() => {}); return; }
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1.05; u.pitch = 1.05;
  speechSynthesis.speak(u);
}
// Every part you open introduces itself, first person (the "talking organs" format).
function lineFor(lv, name, depth) {
  if (depth && lv.line) return lv.line;
  const d = (lv.desc || '').split(/(?<=[.!?])\s/).slice(0, depth ? 1 : 2).join(' ').replace(/;.*$/, '.');
  const me = name.toLowerCase();
  if (!depth) return d || `This is ${(lv.request || me).replace(/,?\s*labell?ed\b/i, '')}. Click any part to go inside it.`;
  return `I'm the ${me}. ` + (d || `Here's what I'm made of.`);
}

// Whoosh that drops in pitch the deeper you go.
let ac;
function whoosh(depth) {
  if (muted) return;
  try { ac ||= new AudioContext(); } catch { return; }
  const len = 1.6, buf = ac.createBuffer(1, ac.sampleRate * len, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
  src.buffer = buf; f.type = 'bandpass'; f.Q.value = 2.5;
  const top = 2400 / (1 + depth * 0.45);
  f.frequency.setValueAtTime(top * 0.3, t); f.frequency.exponentialRampToValueAtTime(top, t + 0.7); f.frequency.exponentialRampToValueAtTime(top * 0.15, t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(f).connect(g).connect(ac.destination); src.start();
}

// Record the canvas (used by Fly out) so every journey becomes a shareable clip.
function record() {
  const stream = renderer.domElement.captureStream(60);
  const type = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8e6 });
  const chunks = [];
  rec.ondataavailable = (e) => chunks.push(e.data);
  rec.start();
  return () => new Promise((done) => {
    rec.onstop = () => done(new Blob(chunks, { type }));
    rec.stop();
  });
}

// ---------- Flow ----------
async function start(topic) {
  $('start').classList.add('gone');
  status(`F13 is drawing ${topic}…`);
  try {
    const data = await waiting(`F13 is drawing ${topic}`, draw(topic, topic, 0));
    const lv = { ...buildLevel(data.svg), name: titleCase(topic), data, request: topic, fact: data.fact };
    placeLevel(lv, new THREE.Vector3(0, 0, 0), 1);
    levels.push(lv); current = 0;
    const v = viewLevel(lv);
    camera.position.copy(v.pos).add(new THREE.Vector3(0, -1.5, 2.5));
    look.copy(v.look);
    fly(v, 2200);
    say(lineFor(lv, lv.name, 0));
    showFact(lv.fact);
    hud();
    prefetch(lv);
    journey();
  } catch (e) {
    $('start').classList.remove('gone');
    alertMsg(e.message);
  } finally { status(); }
}

async function dive(part) {
  if (busy) return;
  busy = true;
  const parent = levels[current];
  // Diving somewhere new drops any deeper levels from an earlier dive.
  for (const l of levels.splice(current + 1)) disposeLevel(l);
  part.loading = true;
  try {
    const data = await waiting(`F13 is drawing the inside of the ${part.name.toLowerCase()}`, (part.next ||= drawInside(parent, part, current + 1)));
    const box = new THREE.Box3();
    for (const m of part.meshes) box.expandByObject(m);
    const c = box.getCenter(new THREE.Vector3());
    const s = box.getSize(new THREE.Vector3());
    const size = Math.max(s.x, s.y) * 0.95;
    const lv = { ...buildLevel(data.svg), name: part.name, data, portal: part, request: data.request || part.name };
    placeLevel(lv, new THREE.Vector3(c.x, c.y, box.max.z + size * 0.35), size);
    levels.forEach((l, k) => k < current && setFade(l, 0, null));
    setFade(parent, 0, null);
    levels.push(lv);
    current = levels.length - 1;
    zoomTotal *= 1 / size * parent.size;
    hud();
    lv.line = data.line;
    lv.fact = data.fact;
    say(lineFor(lv, part.name, current));
    showFact(lv.fact);
    whoosh(current);
    await fly(viewLevel(lv), 1900);
    normalize(lv);
    prefetch(lv);
    journey();
  } catch (e) {
    alertMsg(e.message);
    part.next = null;
  } finally { part.loading = false; status(); busy = false; }
}

async function goTo(i) {
  if (busy || i === current) return;
  busy = true;
  for (let k = 0; k < levels.length; k++) setFade(levels[k], k === i ? 1 : k < i ? 0 : 0.85, levels[k + 1]?.portal);
  zoomTotal *= levels[current].size / levels[i].size;
  current = i;
  hud();
  await fly(viewLevel(levels[i]), 1400);
  normalize(levels[i]);
  say(lineFor(levels[i], levels[i].name, i));
  showFact(levels[i].fact);
  setHash();
  busy = false;
}

// The money shot: pull back through the whole stack at an angle.
async function tour() {
  if (busy || levels.length < 2) return;
  busy = true;
  speechSynthesis?.cancel(); speaking?.pause();
  const stop = record();
  whoosh(0);
  for (const l of levels) setFade(l, 1);
  for (let i = levels.length - 1; i >= 0; i--) {
    $('say').textContent = levels[i].name;
    await fly(viewFor(levels[i].center, levels[i].size * 1.4, 0.75), i === levels.length - 1 ? 1600 : 1300);
  }
  const root = levels[0];
  const orbitFrom = performance.now();
  await new Promise((done) => {
    const spin = () => {
      const t = (performance.now() - orbitFrom) / 5000;
      if (t >= 1 || !busy) return done();
      const d = viewFor(root.center, root.size * 1.4, 0.75);
      const off = d.pos.clone().sub(root.center).applyAxisAngle(new THREE.Vector3(0, 0, 1), ease(t) * Math.PI * 2);
      camera.position.copy(root.center).add(off);
      look.copy(root.center);
      requestAnimationFrame(spin);
    };
    spin();
  });
  $('say').textContent = levels.map((l) => l.name).join(' → ');
  stop().then((blob) => {
    const a = $('save');
    a.href = URL.createObjectURL(blob);
    a.download = `dive-${levels.map((l) => l.name).join('-').replace(/\W+/g, '-').toLowerCase()}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`;
    a.hidden = false;
  });
  for (let k = 0; k < levels.length; k++) setFade(levels[k], k === current ? 1 : k < current ? 0 : 0.85, levels[k + 1]?.portal);
  await fly(viewLevel(levels[current]), 1800);
  busy = false;
}

function disposeLevel(l) {
  scene.remove(l.group);
  l.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
}

// Show a ticking timer while F13 draws.
async function waiting(label, promise) {
  const t0 = performance.now();
  const tick = () => status(`${label}… ${((performance.now() - t0) / 1000).toFixed(1)}s`);
  tick();
  const iv = setInterval(tick, 100);
  try { return await promise; } finally { clearInterval(iv); status(); }
}

// Start drawing the insides of the biggest parts right away, so most dives are instant.
function prefetch(lv) {
  const i = levels.indexOf(lv);
  const big = [...lv.parts].sort((a, b) => b.meshes.length - a.meshes.length).slice(0, 2);
  for (const p of big) { p.next ||= drawInside(lv, p, i + 1); p.next.catch(() => (p.next = null)); }
}

// ---------- HUD ----------
const titleCase = (s) => s.replace(/,?\s*labell?ed\b/gi, '').replace(/^(a|an|the)\s+/i, '').replace(/^./, (c) => c.toUpperCase());
function hud() {
  $('crumbs').replaceChildren();
  levels.forEach((l, i) => {
    if (i) $('crumbs').append(h('span', { className: 'sep', textContent: '›' }));
    const b = document.createElement('button');
    b.textContent = l.name; b.className = i === current ? 'on' : '';
    b.onclick = () => goTo(i);
    $('crumbs').append(b);
  });
  $('zoom').replaceChildren(...(current > 0 ? [h('b', { textContent: `×${fmt(zoomTotal)}` }), h('span', { textContent: `zoom · depth ${current}` })] : []));
  $('tour').hidden = levels.length < 2;
  $('real').hidden = !levels[current];
  $('share').hidden = current < 0;
  if (real && !levels[current]?.photo) { real = false; $('real').classList.remove('on'); }
  if (!real) $('real').textContent = '📷 Reality';
  $('up').hidden = current < 1;
}
const fmt = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : Math.round(n).toString());
function status(t) { $('status').textContent = t || ''; $('status').classList.toggle('on', !!t); }
function alertMsg(t) { say(''); $('say').textContent = '⚠ ' + t; }

// ---------- Input ----------
const ray = new THREE.Raycaster();
const mouse = new THREE.Vector2();
let hovered = null, hoverTimer = 0;

function pick(e) {
  mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const lv = levels[current];
  if (!lv || busy) return null;
  const hit = ray.intersectObjects(lv.parts.flatMap((p) => p.meshes), false)[0];
  return hit?.object.userData.part || null;
}

renderer.domElement.addEventListener('pointermove', (e) => {
  const p = pick(e);
  if (p !== hovered) {
    hovered = p;
    clearTimeout(hoverTimer);
    // Pre-draw the inside while the user is still deciding, so the dive feels instant.
    if (p) hoverTimer = setTimeout(() => {
      p.next ||= drawInside(levels[current], p, current + 1);
      p.next.catch(() => (p.next = null));
    }, 350);
  }
  const tip = $('tip');
  if (p) {
    tip.style.display = 'block';
    tip.style.left = e.clientX + 'px'; tip.style.top = e.clientY + 'px';
    tip.replaceChildren(p.name, h('small', { textContent: 'click to go inside' }));
    renderer.domElement.style.cursor = 'pointer';
  } else {
    tip.style.display = 'none';
    renderer.domElement.style.cursor = '';
  }
});
renderer.domElement.addEventListener('click', (e) => { const p = pick(e); if (p) { $('tip').style.display = 'none'; dive(p); } });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && current > 0) goTo(current - 1); });

$('f').onsubmit = (e) => { e.preventDefault(); start($('topic').value.trim() || 'the human body'); };
for (const t of TOPICS) {
  const b = document.createElement('button');
  b.className = 'chip'; b.type = 'button'; b.textContent = t;
  b.onclick = () => start(t);
  $('chips').append(b);
}
$('tour').onclick = tour;
// Reality: ask F13 for the same picture with its photo, then cross-fade the vectors into it.
$('real').onclick = async () => {
  const lv = levels[current];
  if (!real && lv && !lv.photo) {
    $('real').textContent = '📷 Developing…';
    try {
      lv.photoReq ||= draw(lv.request, lv.name, current, null, true);
      const d = await lv.photoReq;
      if (!d.photo) throw new Error('No photo for this one');
      // The photo matches the drawing it came with: swap that drawing in while the photo covers it.
      const fresh = buildLevel(d.svg);
      lv.group.remove(lv.inner);
      lv.inner.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
      Object.assign(lv, fresh, { group: lv.group });
      lv.group.add(fresh.inner);
      fresh.group.remove(fresh.inner);
      addPhoto(lv, d.photo);
      for (const m of lv.meshes) { m.userData.delay = 0; m.material.opacity = 0; }
    } catch (e) { lv.photoReq = null; $('real').textContent = '📷 Reality'; return alertMsg(e.message); }
  }
  real = !real;
  $('real').classList.toggle('on', real);
  $('real').textContent = real ? '✏️ Drawing' : '📷 Reality';
};
addEventListener('keydown', (e) => { if (e.key === 'r' && !e.target.closest('input') && levels[current]) $('real').click(); });
$('up').onclick = () => current > 0 && goTo(current - 1);
$('mute').onclick = () => { muted = !muted; $('mute').textContent = muted ? '🔇' : '🔊'; if (muted) { speechSynthesis?.cancel(); speaking?.pause(); } };

// ---------- Loop ----------
function frame(now) {
  if (flight) {
    const t = Math.min(1, (now - flight.t0) / flight.ms), k = ease(t);
    camera.position.lerpVectors(flight.from, flight.to.pos, k);
    look.lerpVectors(flight.fromLook, flight.to.look, k);
    if (t >= 1) { const d = flight.done; flight = null; d(); }
  }
  camera.lookAt(look);

  levels.forEach((lv, i) => {
    const age = now - lv.born;
    const V = lv.V;
    const fade = lv.fade ?? 1;
    const vec = real ? 0 : 1;
    for (const p of lv.parts) {
      const isHover = p === hovered && i === current;
      p.lift += ((isHover && !real ? V * 0.06 : 0) - p.lift) * 0.18;
      p.hot = isHover || p.loading;
    }
    for (const m of lv.meshes) {
      const p = m.userData.part;
      // Pop-up entrance: parts drop into place one after another.
      const a = THREE.MathUtils.clamp((age - m.userData.delay) / 650, 0, 1);
      const enter = 1 - (1 - a) ** 3;
      const pulse = p?.loading ? Math.sin(now / 120) * V * 0.015 : 0;
      m.position.z = m.userData.base + (1 - enter) * V * 0.8 + (p?.lift || 0) + pulse;
      const o = (p && p === lv.keep && fade > 0 ? 0.35 : fade) * enter * vec;
      m.material.opacity += (m.material.userData.baseOpacity * o - m.material.opacity) * 0.12;
      m.material.emissive.setScalar(p?.hot ? 0.2 : 0);
      m.material.depthWrite = m.material.opacity > 0.95;
      m.visible = m.material.opacity > 0.01;
    }
    if (lv.photo) {
      const mat = lv.photo.material;
      mat.opacity += ((real ? fade : 0) - mat.opacity) * 0.1;
      lv.photo.visible = mat.opacity > 0.01;
    }
  });
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

camera.position.set(0, 0, 3);


// ---------- Facts (Tavily) ----------
function showFact(f) {
  const a = $('fact');
  a.hidden = !f;
  if (!f) return;
  a.href = /^https?:\/\//.test(f.url || '') ? f.url : '#';
  a.replaceChildren(h('b', { textContent: 'Real fact' }), ` · ${f.text} `, h('b', { textContent: `↗ ${f.site || 'source'}` }));
}

// ---------- Journeys (ClickHouse): first discoveries, leaderboard, shareable links ----------
let session = '';
try { session = localStorage.getItem('dive-session') || crypto.randomUUID(); localStorage.setItem('dive-session', session); } catch { session = crypto.randomUUID(); }
const pathNow = () => levels.slice(0, current + 1).map((l) => l.name);
function setHash() { history.replaceState(null, '', '#' + encodeURIComponent(pathNow().join('>'))); }

async function journey() {
  setHash();
  if (replaying) return;
  try {
    const r = await fetch('/api/journey', { method: 'POST', body: JSON.stringify({ session, path: pathNow(), requests: levels.slice(0, current + 1).map((l) => l.request) }) }).then((x) => x.json());
    if (r.first && current > 0) toast('🏆 First discovery!', `Nobody has ever reached ${pathNow().join(' → ')}`, true);
    else if (current > 0 && r.explorers > 1) toast(`Explorer #${r.explorers} here`, pathNow().join(' → '));
  } catch {}
}

let toastTimer = 0;
function toast(title, sub = '', big = false) {
  const t = $('toast');
  t.replaceChildren(title, sub ? h('small', { textContent: sub }) : null);
  t.classList.add('on');
  if (big) chime();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), big ? 4200 : 2600);
}
function chime() {
  if (muted) return;
  try { ac ||= new AudioContext(); } catch { return; }
  [660, 880, 1320].forEach((f, i) => {
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * 0.12;
    o.type = 'triangle'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.55);
  });
}

$('share').onclick = async () => {
  setHash();
  try { await navigator.clipboard.writeText(location.href); toast('Link copied', 'Anyone can replay this exact dive'); } catch { toast('Share this link', location.href); }
};

async function loadBoard() {
  try {
    const b = await fetch('/api/leaderboard').then((r) => r.json());
    if (!b.rows?.length) return;
    $('board').hidden = false;
    $('board').replaceChildren(
      h('h3', { textContent: `Deepest dives · ${b.dives} dives by ${b.explorers} explorers` }),
      b.rows.map((r) => h('a', { onclick: () => replay(r.path) }, h('b', { textContent: `${r.depth}↓` }), ' ' + r.path.map(titleCase).join(' → '))),
    );
  } catch {}
}

// Rebuild a shared dive level by level from the F13 requests stored for it.
let replaying = false;
async function replay(path) {
  const r = await fetch('/api/replay?path=' + encodeURIComponent(path.join('>'))).then((x) => x.json()).catch(() => ({}));
  if (!r.requests?.length) return toast('That dive is not in the log yet');
  replaying = true;
  try {
    reset();
    await start(r.requests[0]);
    for (let i = 1; i < r.requests.length; i++) {
      const part = levels[current].parts.find((p) => p.name.toLowerCase() === path[i].toLowerCase());
      if (!part) break;
      part.next = draw(r.requests[i], part.name, i).then((d) => ({ ...d, request: r.requests[i] }));
      await dive(part);
    }
  } finally { replaying = false; journey(); }
}

function reset() {
  for (const l of levels.splice(0)) disposeLevel(l);
  current = -1; zoomTotal = 1; real = false;
  hud();
}

// ---------- Voice commands (Gradium speech-to-text) ----------
let rec = null;
async function micStart() {
  if (rec) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } });
    const ctx = new AudioContext({ sampleRate: 24000 });
    const src = ctx.createMediaStreamSource(stream);
    const proc = ctx.createScriptProcessor(4096, 1, 1);
    const chunks = [];
    proc.onaudioprocess = (e) => chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    src.connect(proc); proc.connect(ctx.destination);
    rec = { stream, ctx, proc, chunks };
    speaking?.pause();
    $('mic').classList.add('on'); $('mic').textContent = '🎙 Listening…';
  } catch { toast('Microphone blocked', 'Allow the mic to talk to Dive'); }
}
async function micStop() {
  if (!rec) return;
  const { stream, ctx, proc, chunks } = rec;
  rec = null;
  $('mic').classList.remove('on'); $('mic').textContent = '🎙 Hold to talk';
  proc.disconnect(); stream.getTracks().forEach((t) => t.stop()); ctx.close();
  const n = chunks.reduce((a, c) => a + c.length, 0);
  if (n < 24000 * 0.3) return;
  const pcm = new Int16Array(n);
  let o = 0;
  for (const c of chunks) for (let i = 0; i < c.length; i++) pcm[o++] = Math.max(-1, Math.min(1, c[i])) * 0x7fff;
  heard('…');
  try {
    const r = await fetch('/api/listen', { method: 'POST', body: pcm.buffer }).then((x) => x.json());
    if (!r.text) return heard('');
    heard(`“${r.text}”`);
    setTimeout(() => heard(''), 1400);
    command(r.text);
  } catch { heard(''); }
}
function heard(t) { $('heard').textContent = t; $('heard').classList.toggle('on', !!t); }

const words = (t) => t.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/[\s-]+/).filter((w) => w.length > 2 && !['the', 'and', 'into', 'inside', 'show', 'please', 'what', 'about', 'let', 'lets', 'see', 'can', 'you', 'zoom', 'dive', 'into'].includes(w));
function command(text) {
  const t = text.toLowerCase();
  if (/\b(fly out|zoom out|show me everything|whole journey)\b/.test(t)) return tour();
  if (/\b(go back|back up|go up|previous)\b/.test(t) && current > 0) return goTo(current - 1);
  if (/\b(reality|real one|real thing|photo)\b/.test(t) && levels[current]) return $('real').click();
  const fresh = t.match(/^(?:new dive|start over|start with|show me|draw|let'?s (?:see|explore))\s+(.+)/);
  if (current < 0 || (fresh && !bestPart(t))) {
    const topic = (fresh ? fresh[1] : text).replace(/[.?!]+$/, '');
    $('start').classList.add('gone');
    reset();
    return start(topic);
  }
  const p = bestPart(t);
  if (p) return dive(p);
  toast(`No “${text}” here`, 'Try saying one of the part names');
}
function bestPart(t) {
  const said = new Set(words(t));
  let best = null, score = 0;
  for (const p of levels[current]?.parts || []) {
    const w = words(p.name);
    const s = w.filter((x) => said.has(x) || [...said].some((y) => y.startsWith(x.slice(0, 5)) || x.startsWith(y.slice(0, 5)))).length / Math.max(1, w.length);
    if (s > score) { score = s; best = p; }
  }
  return score >= 0.5 ? best : null;
}

$('mic').addEventListener('pointerdown', micStart);
addEventListener('pointerup', micStop);
addEventListener('keydown', (e) => { if (e.code === 'Space' && !e.repeat && !e.target.closest('input')) { e.preventDefault(); micStart(); } });
addEventListener('keyup', (e) => { if (e.code === 'Space' && !e.target.closest('input')) micStop(); });

// Shared link? Replay it. Otherwise show the live leaderboard on the start screen.
if (location.hash.length > 1) {
  const path = decodeURIComponent(location.hash.slice(1)).split('>');
  $('start').classList.add('gone');
  replay(path).catch(() => $('start').classList.remove('gone'));
} else loadBoard();
