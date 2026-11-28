// Spawn — type any game. Gemini designs it, F13 draws every asset as vectors, we extrude them into
// animated 3D models, and a three.js engine plays it. Change anything mid-game.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildModel, instance, animate, dispose, exportGLB } from './model.js';
import { GENRES } from './genres.js';
import { buildVolume } from './volume.js';

const $ = (id) => document.getElementById(id);
const IDEAS = ['Subway Surfers in Tokyo', 'Fruit Ninja with candy', 'Frog crossing a busy road', 'Zombie survival in a graveyard', 'Space shooter with alien swarms', 'Stack sushi as high as you can'];
const ROLES = ['hero', 'enemy', 'shot', 'foe', 'pickup', 'prop', 'scene'];
const HEIGHT = { hero: 2.4, enemy: 2.1, pickup: 1.1, prop: 4.2, shot: 0.9, foe: 0.8 };

let spec = null;
let world = {};           // Gemini-painted ground + sky and Lyria soundtrack (promises of URLs)
let music = null;
const tpl = {};             // role → 3D model template (scene → backdrop texture)
let morphs = 0, muted = false;
let session = '';
try { session = localStorage.getItem('spawn-session') || crypto.randomUUID(); localStorage.setItem('spawn-session', session); } catch { session = crypto.randomUUID(); }

// DOM from parts (names come from AI models, so they are never parsed as HTML).
function h(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids.flat().filter((k) => k != null && k !== false));
  return e;
}
// Screens: the landing page, or the studio (chat + live stage). Inside the stage: build view, game, or game-over.
function show(id) {
  $('home').classList.toggle('hidden', id !== 'home');
  $('studio').classList.toggle('hidden', id === 'home');
  $('build').classList.toggle('hidden', id !== 'build');
  $('over').classList.toggle('hidden', id !== 'over');
  if (id !== 'home') requestAnimationFrame(resize);
}

// ---------- Studio chat log ----------
function chatMsg(who, text) {
  const m = h('div', { className: `msg ${who}`, textContent: text });
  $('log').append(m); m.scrollIntoView({ block: 'end' });
  return m;
}
function steps() {
  const box = h('div', { className: 'steps' });
  $('log').append(box);
  return {
    add(label) {
      const t0 = performance.now();
      const el = h('div', { className: 'step' }, h('i'), h('span', { textContent: label }), h('small'));
      box.append(el); el.scrollIntoView({ block: 'end' });
      return {
        done(note) { el.classList.add('done'); el.querySelector('small').textContent = note ?? `${((performance.now() - t0) / 1000).toFixed(1)}s`; },
        fail(msg) { el.classList.add('fail'); el.querySelector('small').textContent = msg || 'failed'; },
      };
    },
  };
}
const SUGGEST = ['Make it night', 'Enemies are dragons', 'Make it harder', 'Turn it into a shooter', 'Epic orchestral music', 'Add snow'];
function suggestions(list = SUGGEST) {
  $('suggest').replaceChildren(...list.map((t) => h('button', { type: 'button', textContent: t, onclick: () => send(t) })));
}
const ask = (kind, subject) => (subject ? api('/api/media', { kind, subject }).then((r) => r.url).catch(() => null) : Promise.resolve(null));
let toastT = 0;
function toast(t, ms = 2200) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), ms); }
let bannerT = 0;
function banner(t, ms = 2600) { $('banner').textContent = t; $('banner').classList.add('on'); clearTimeout(bannerT); bannerT = setTimeout(() => $('banner').classList.remove('on'), ms); }
function hint(t) { $('hint').textContent = t; $('hint').style.opacity = 1; setTimeout(() => ($('hint').style.opacity = 0), 4000); }

async function api(path, body) {
  const r = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error || `HTTP ${r.status}`);
  return d;
}
const draw = (prompt, photo = true) => api('/api/generate', { prompt, subject: prompt, photo });

// ---------- Voice (Gradium) ----------
const voices = new Map();
let speaking = null;
function voiceFor(text) {
  if (!voices.has(text)) voices.set(text, fetch('/api/voice', { method: 'POST', body: JSON.stringify({ text }) })
    .then((r) => (r.status === 200 ? r.blob() : null)).then((b) => b && URL.createObjectURL(b)).catch(() => null));
  return voices.get(text);
}
async function say(text) {
  if (!text) return;
  speaking?.pause();
  if (muted) return;
  const url = await voiceFor(text);
  if (url) { speaking = new Audio(url); speaking.play().catch(() => {}); }
}

// ---------- Sound effects ----------
let ac;
function sfx(kind) {
  if (muted) return;
  try { ac ||= new AudioContext(); } catch { return; }
  const set = { jump: ['square', 300, 620, 0.12, 0.04], coin: ['triangle', 880, 1760, 0.12, 0.07], hit: ['sawtooth', 220, 60, 0.3, 0.1], shoot: ['square', 900, 300, 0.06, 0.015], boom: ['sawtooth', 160, 40, 0.25, 0.08], win: ['triangle', 520, 1040, 0.5, 0.1] }[kind];
  if (!set) return;
  const [type, f0, f1, len, vol] = set, t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len);
}

// ---------- Build a game ----------
async function create(idea) {
  game?.stop(); music?.pause();
  show('build');
  $('log').replaceChildren();
  chatMsg('me', idea);
  $('bTitle').textContent = 'Designing…';
  $('bTag').textContent = `“${idea}”`;
  $('cards').replaceChildren();
  $('playBtn').classList.add('hidden');
  $('bStatus').textContent = '';
  const st = steps();
  const s1 = st.add('Designing the game (Gemini)');
  try {
    spec = await api('/api/design', { idea });
    s1.done();
    location.hash = 'g=' + spec.id;
    chatMsg('ai', `${spec.title}: ${spec.tagline}\nA ${spec.genre} game. Drawing everything now…`);
    await assemble(st);
  } catch (e) {
    s1.fail(e.message);
    chatMsg('ai', '⚠ ' + e.message + ' Try another idea.');
  }
}
async function open(id) {
  game?.stop(); music?.pause();
  show('build');
  $('log').replaceChildren();
  $('bTitle').textContent = 'Loading…';
  const st = steps();
  const s1 = st.add('Loading shared game');
  try { spec = await api('/api/game?id=' + encodeURIComponent(id)); s1.done(); await assemble(st); }
  catch (e) { s1.fail(e.message); setTimeout(() => { location.hash = ''; show('home'); }, 2000); }
}

async function assemble(st) {
  fixes = 0;
  $('gname').textContent = spec.title;
  $('bTitle').textContent = spec.title;
  $('bTag').textContent = spec.tagline;
  for (const k of Object.keys(tpl)) delete tpl[k];
  const sv = st.add('Recording the announcer (Gradium)');
  Promise.all([voiceFor(spec.intro), voiceFor(spec.win), voiceFor(spec.lose)]).then(() => sv.done(), () => sv.fail());
  // Gemini paints the world in parallel with F13 drawing the cast.
  world = {
    ground: ask('ground', spec.ground_texture),
    sky: ask('sky', spec.sky_view || spec.scene?.prompt),
    music: ask('music', spec.music || `${spec.title}: ${spec.tagline}`),
  };
  const track = (label, p) => { const s = st.add(label); p.then((u) => (u === null ? s.fail('skipped') : s.done()), (e) => s.fail(e?.message)); };
  // No template fits: Gemini programs this game, in parallel with F13 drawing it.
  const codeJob = spec.genre === 'custom' ? loadCustom(st) : Promise.resolve();
  track('Painting the ground (Gemini)', world.ground);
  track('Painting the sky (Gemini)', world.sky);
  track('Composing the soundtrack (Lyria)', world.music);
  const t0 = performance.now();
  const tick = setInterval(() => { $('bStatus').textContent = `F13 is drawing your world… ${((performance.now() - t0) / 1000).toFixed(1)}s`; }, 100);
  morphs = 0;
  const label = { hero: 'hero', enemy: 'enemy', shot: 'hero attack', foe: 'enemy attack', pickup: 'pickup', prop: 'scenery', scene: 'world' };
  // Templates without attacks (hopper, slicer, stacker) don't need attack drawings.
  const usesAttacks = !['hopper', 'slicer', 'stacker'].includes(spec.genre);
  const jobs = ROLES.map((role) => {
    if (!usesAttacks && (role === 'shot' || role === 'foe')) return Promise.resolve();
    const card = h('div', { className: 'card' },
      h('div', { className: 'role', textContent: label[role] }),
      h('div', { className: 'name', textContent: role === 'scene' ? 'Backdrop' : spec[role]?.name || role }),
      h('div', { className: 'art' }, h('div', { className: 'waiting', textContent: 'F13 is drawing…' })),
      h('div', { className: 'rigs' }));
    $('cards').append(card);
    const s = st.add(role === 'scene' ? 'Drawing the backdrop (F13 Espresso)' : `Drawing ${spec[role]?.name || role} → 3D (F13 Espresso)`);
    return paint(role, spec[role]?.prompt, card).then(() => s.done(), (e) => {
      s.fail(e.message);
      card.querySelector('.art').replaceChildren(h('div', { className: 'waiting', textContent: '⚠ ' + e.message }));
      if (role === 'hero' || role === 'enemy' || role === 'pickup') throw e;
    });
  });
  try {
    await Promise.all([jobs[0], jobs[1], jobs[4], codeJob]);
    await Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 8000))]);
  } finally { clearInterval(tick); }
  $('bStatus').textContent = `Drawn, extruded to 3D and rigged in ${((performance.now() - t0) / 1000).toFixed(1)}s`;
  if (spec.genre === 'custom' && !/[?&]safe=1/.test(location.search)) await playtest(st);
  chatMsg('ai', `Your game is live! Photoreal skins pop in as F13 finishes them. Ask me to change anything.`);
  suggestions();
  setTimeout(startGame, 700);
}

// ---------- Custom-coded games ----------
let fixes = 0;
async function loadCustom(st) {
  const s = st?.add('Programming the game (Gemini)');
  try {
    await api('/api/code', { id: spec.id });
    const m = await import(`/gen/${spec.id}.js?v=${Date.now()}`);
    GENRES.custom = (G) => m.default(G, THREE);
    s?.done();
  } catch (e) { s?.fail(e.message); throw e; }
}
// Automated playtest: run the coded game hidden behind the build screen with simulated input, capture
// screenshots and errors, let Gemini vision judge them, and let the coder fix what it finds (up to 2 rounds).
let testing = null;
async function playtest(st) {
  for (let round = 1; round <= 2; round++) {
    const s = st.add(round === 1 ? 'Playtesting the game (Gemini vision)' : 'Playtesting again after the fix');
    const errors = [], shots = [];
    const wasMuted = muted; muted = true;
    testing = errors;
    try {
      requestAnimationFrame(resize);
      game?.stop();
      game = newGame();
      game.waiting = false; game.pause(false);
      const snap = () => new Promise((ok) => { snapNext = (img) => { shots.push(img); ok(); }; });
      const codes = ['ArrowLeft', 'ArrowRight', 'Space', 'ArrowUp'];
      for (let t = 0; t < 12; t++) {
        input.pressed = true;
        pointer.ndc.set(Math.random() * 1.2 - 0.6, Math.random() * 0.8 - 0.2); pointer.down = t % 4 === 0;
        if (pointer.down) game.click?.(pointer.ndc);
        const code = codes[t % codes.length]; keys.add(code); setTimeout(() => keys.delete(code), 200);
        await new Promise((r) => setTimeout(r, 260));
        if (t === 4 || t === 11) await snap();
      }
      pointer.down = false;
      game.stop();
      const r = await api('/api/playtest', { id: spec.id, shots, errors });
      if (r.ok) { s.done('passed'); break; }
      s.fail(`${r.problems.length} issue${r.problems.length === 1 ? '' : 's'} → fixed`);
      chatMsg('ai', `Playtest found: ${r.problems.join('; ')}. I fixed the code.`);
      const m = await import(`/gen/${spec.id}.js?v=${Date.now()}`);
      GENRES.custom = (G) => m.default(G, THREE);
    } catch (e) { s.fail(e.message); break; }
    finally { testing = null; muted = wasMuted; }
  }
}

// Pixelfork-style "Fix with AI": a crash in generated code goes back to Gemini, then the game reloads.
async function codeError(err) {
  if (testing) { if (testing.length < 5) testing.push(String(err?.message || err)); return; } // collected by the playtest
  if (!spec || spec.genre !== 'custom' || codeError.busy) return;
  codeError.busy = true;
  game?.stop();
  if (fixes >= 3) { chatMsg('ai', `⚠ The game keeps crashing (${err.message}). Try rephrasing the idea.`); codeError.busy = false; return; }
  fixes++;
  const st = steps();
  const s = st.add(`Found a bug: ${String(err.message).slice(0, 60)} → fixing (Gemini)`);
  try {
    await api('/api/codefix', { id: spec.id, error: `${err.message}\n${(err.stack || '').split('\n').slice(0, 4).join('\n')}` });
    const m = await import(`/gen/${spec.id}.js?v=${Date.now()}`);
    GENRES.custom = (G) => m.default(G, THREE);
    s.done();
    startGame();
  } catch (e) { s.fail(e.message); }
  finally { codeError.busy = false; }
}

// Draw one role with F13 and turn it into a 3D template (or a backdrop texture).
// Fast first (vectors only), then the photoreal version replaces it live when Espresso's photo is ready.
async function paint(role, prompt, card) {
  if (!prompt) throw new Error('nothing to draw');
  const fast = await draw(prompt, false);
  await apply(role, fast, card);
  // Then ask for the photoreal version (queued behind the fast drawings, so the game starts sooner).
  draw(prompt, true).then(async (d) => {
    if (!d.photo || spec?.[role]?.prompt !== prompt) return;
    await apply(role, d, card);
    // Characters become solid 3D: F13 also draws a front view, and the two silhouettes carve a visual hull.
    // (Two-view visual hulls looked blocky at affordable resolutions, so characters keep the crisp rigged model.)
  }).catch(() => {});
}

function frontPrompt(prompt) {
  const core = prompt.replace(/,?\s*(side view|rear view[^,]*|seen directly from behind|moving away from the viewer|facing (left|right)|pointing (left|right))/gi, '').replace(/^the back of /i, '');
  return `${core}, front view facing the viewer, full body, symmetrical`;
}
async function solidify(role, prompt, sidePhoto, card) {
  if (spec.genre === 'stacker' || spec.genre === 'slicer') return;
  const f = await draw(frontPrompt(prompt), true);
  if (!f.photo || spec?.[role]?.prompt !== prompt) return;
  const vol = await buildVolume(sidePhoto, f.photo, HEIGHT[role]);
  tpl[role] = vol;
  game?.swap(role);
  card?.querySelector('.rigs')?.prepend(h('span', { textContent: '🧊 solid 3D (2 views)' }));
}

async function apply(role, d, card) {
  $('badge').textContent = `art by F13 Espresso${d.cached ? ' (cached)' : ''} · extruded to 3D`;
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(d.svg);
  // Espresso's photo lies exactly over its drawing: it becomes the realistic skin of the 3D model.
  const photo = d.photo ? await new THREE.TextureLoader().loadAsync(d.photo).catch(() => null) : null;
  if (photo) photo.colorSpace = THREE.SRGBColorSpace;
  if (role === 'scene') {
    const tex = photo || await new THREE.TextureLoader().loadAsync(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tpl.scene = tex;
    game?.setBackdrop(tex);
  } else {
    // Heroes and enemies get full detail; scenery, pickups and projectiles are drawn many times, so they stay light.
    tpl[role] = buildModel(d.svg, HEIGHT[role], { photo, detail: role === 'hero' || role === 'enemy' ? 18 : 6 });
    game?.swap(role);
  }
  if (card) {
    card.querySelector('.art').replaceChildren(h('img', { src: d.photo || url, alt: '', style: 'max-width:100%;max-height:150px' }));
    const uniq = [...new Map((tpl[role]?.parts || []).map((p) => [p.name + p.motion, p])).values()].slice(0, 5);
    const bonesTxt = uniq.length ? uniq.map((p) => h('span', { textContent: `🦴 ${p.name} → ${p.motion}` })) : [h('span', { textContent: '3D volume' })];
    const glb = role !== 'scene' ? h('button', { type: 'button', className: 'glb', textContent: '⬇ GLB', title: 'Download as a rigged, animated GLB', onclick: () => exportGLB(tpl[role], spec[role]?.name || role).catch((e) => toast('⚠ ' + e.message)) }) : null;
    card.querySelector('.rigs').replaceChildren(...(role === 'scene' ? [h('span', { textContent: 'backdrop' })] : bonesTxt), ...(glb ? [glb] : []));
  }
}

// ---------- 3D engine ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('game'), antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
const basePixelRatio = Math.min(devicePixelRatio, 1.5);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 300);
let composer = null;
function resize() {
  const st = $('stage'), w = st.clientWidth || innerWidth, hh = st.clientHeight || innerHeight;
  renderer.setSize(w, hh, false);
  camera.aspect = w / hh; camera.updateProjectionMatrix();
  composer?.setSize(w, hh);
}
new ResizeObserver(resize).observe($('stage'));

let game = null;
let snapNext = null; // one-shot: grab the next rendered frame (no preserveDrawingBuffer cost)
function grabFrame(w = 480) { const c = $('game'), k = document.createElement('canvas'); k.width = w; k.height = Math.round(w * c.height / c.width); k.getContext('2d').drawImage(c, 0, 0, k.width, k.height); return k.toDataURL('image/jpeg', 0.75); }
const input = { held: false, pressed: false };
const press = () => { input.held = true; input.pressed = true; };
addEventListener('keydown', (e) => { if (['Space', 'ArrowUp', 'KeyW'].includes(e.code) && !e.target.closest?.('input')) { e.preventDefault(); if (!e.repeat) press(); } });
addEventListener('keyup', (e) => { if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) input.held = false; });
const keys = new Set();
addEventListener('keydown', (e) => { if (!e.target.closest?.('input')) keys.add(e.code); });
addEventListener('keyup', (e) => keys.delete(e.code));
const pointer = { ndc: new THREE.Vector2(), down: false };
const toNdc = (e) => { const r = $('game').getBoundingClientRect(); pointer.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); };
$('game').addEventListener('pointermove', toNdc);
$('game').addEventListener('pointerdown', (e) => { toNdc(e); pointer.down = true; if (!game?.aims) press(); game?.click?.(pointer.ndc); });
addEventListener('pointerup', () => (pointer.down = false));
addEventListener('pointerup', () => (input.held = false));

function skyTexture(top, bottom) {
  const c = Object.assign(document.createElement('canvas'), { width: 4, height: 256 });
  const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, top); gr.addColorStop(1, bottom);
  g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// Natural ground: layered soft noise (dunes, snow drifts, grass patches) tinted with the level's color.
function groundTexture(color) {
  const c = Object.assign(document.createElement('canvas'), { width: 512, height: 512 });
  const g = c.getContext('2d');
  g.fillStyle = color; g.fillRect(0, 0, 512, 512);
  for (const [n, r, a] of [[60, 60, 0.05], [260, 18, 0.06], [2600, 2.2, 0.12]]) {
    for (let i = 0; i < n; i++) {
      const x = Math.random() * 512, y = Math.random() * 512, light = Math.random() < 0.5;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, light ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(60, 4); t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

function newGame() {
  game?.stop();
  renderer.setPixelRatio(basePixelRatio); renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  const W = { sky: spec.sky || { top: '#3b5bdb', bottom: '#a5d8ff' }, ground: spec.ground || '#5c940d', accent: spec.accent || '#ffd43b', mood: spec.mood, fly: spec.genre === 'flyer' };
  const floorY = W.fly ? -4 : 0;
  scene.background = skyTexture(W.sky.top, W.sky.bottom);
  scene.fog = new THREE.Fog(W.sky.bottom, 22, 80);
  const dark = ['night', 'space'].includes(W.mood);
  // Night is a real grade: darker exposure, moonlit blue, a night sky instead of the daytime panorama.
  renderer.toneMappingExposure = dark ? 0.62 : W.mood === 'sunset' ? 0.95 : 1.05;
  if (dark) {
    scene.background = skyTexture(W.mood === 'space' ? '#02010a' : '#070b1f', W.mood === 'space' ? '#120a2a' : '#26345e');
    scene.fog.color.set(W.mood === 'space' ? '#0a0618' : '#1a2446');
    const moon = new THREE.DirectionalLight('#9db4ff', 1.4); moon.position.set(8, 16, 4); scene.add(moon);
  }
  scene.add(new THREE.HemisphereLight(W.sky.top, W.ground, dark ? 1.0 : 1.7));
  const sun = new THREE.DirectionalLight(dark ? '#cdd8ff' : '#fff4e0', dark ? 1.6 : 2.6);
  sun.position.set(-6, 14, 10); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 14, bottom: -8, near: 1, far: 50 });
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight('#ffffff', dark ? 2.2 : 1.6); rim.position.set(6, 6, -12); scene.add(rim);
  const accentRim = new THREE.DirectionalLight(W.accent, 0.8); accentRim.position.set(-10, 3, -8); scene.add(accentRim);

  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(($('stage').clientWidth || innerWidth) / 2, ($('stage').clientHeight || innerHeight) / 2), dark ? 0.8 : 0.4, 0.6, dark ? 0.6 : 0.85));
  composer.addPass(new OutputPass());
  resize();

  // Ground stretches to the horizon and melts into the fog.
  const gtex = groundTexture(W.ground);
  let groundTex = gtex;
  gtex.repeat.set(90, 24);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 160), new THREE.MeshStandardMaterial({ map: gtex, roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, floorY, -74);
  ground.receiveShadow = true;
  const floorless = W.fly && ['space', 'night'].includes(W.mood);
  if (!floorless) scene.add(ground);
  const lip = new THREE.Mesh(new THREE.BoxGeometry(400, 0.3, 0.5), new THREE.MeshStandardMaterial({ color: new THREE.Color(W.ground).offsetHSL(0, 0, 0.12) }));
  lip.position.set(0, floorY + 0.02, 3.9);
  if (!W.fly && !GENRES[spec.genre]) scene.add(lip);

  // Backdrop: the F13 scene far away in the haze, edges feathered so it reads as distance, not a poster.
  const back = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  back.position.set(6, 0, -62);
  scene.add(back);

  // Weather particles.
  const weather = spec.weather && spec.weather !== 'none' ? spec.weather : (W.mood === 'space' ? 'stars' : 'none');
  const N = weather === 'stars' ? 900 : 450;
  const pg = new THREE.BufferGeometry(), pp = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) pp.set([THREE.MathUtils.randFloat(-30, 40), THREE.MathUtils.randFloat(-2, 18), THREE.MathUtils.randFloat(-30, 6)], i * 3);
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  const wcol = { stars: '#ffffff', snow: '#ffffff', leaves: '#ffa94d', bubbles: '#a5d8ff', embers: '#ff922b', rain: '#a5d8ff' }[weather] || '#ffffff';
  scene.add(new THREE.Points(pg, new THREE.PointsMaterial({ color: wcol, size: weather === 'stars' ? 0.12 : 0.18, transparent: true, opacity: weather === 'none' ? 0 : 0.85, depthWrite: false, blending: ['embers', 'stars'].includes(weather) ? THREE.AdditiveBlending : THREE.NormalBlending })));

  let mod = null; // game-type module (arena, lanes, slicer…); null for the built-in runner/flyer
  const S = { stride: 0, score: 0, lives: Math.min(5, Math.max(1, +spec.lives || 3)), over: false, t: 0, speed: 8 + spec.speed * 2, hurtT: 0, shotT: 0, spawnE: 2.2, spawnP: 0.8, paused: false, shake: 0, jumps: 0 };
  const ents = [];
  // Ground runners get a procedural stride; flyers without wings get a body wave; scenery stays still.
  const gaitFor = (role) => (role === 'prop' || role === 'pickup' || spec.genre === 'stacker' ? null : W.fly ? (tpl[role].hasFlap ? 'fly' : 'swim') : 'run');
  // Live-entity budget: beyond it, spawns get a cheap invisible stand-in so generated code keeps working
  // but the scene can't explode into hundreds of full 3D characters.
  const MAX_LIVE = 90;
  let live = 0;
  const add = (role, x, y, z = 0) => {
    if (!tpl[role] || (live >= MAX_LIVE && role !== 'hero')) {
      const o = new THREE.Group(); o.position.set(x, y, z);
      const e = { role, inst: { object: o, movers: [], body: o, phase: 0 }, x, y, z, vy: 0, alive: true, w: 1, h: 1, seed: 0, ph: 0, last: new THREE.Vector3(x, y, z), born: 1, ghostEnt: true };
      ents.push(e); live++;
      return e;
    }
    live++;
    const inst = instance(tpl[role], gaitFor(role));
    inst.object.position.set(x, y, z);
    inst.object.traverse((o) => { if (o.isMesh) o.castShadow = role === 'hero' || role === 'enemy'; });
    scene.add(inst.object);
    const e = { role, inst, x, y, z, vy: 0, alive: true, w: tpl[role].width, h: tpl[role].height, seed: Math.random() * 6, ph: Math.random() * 6, last: new THREE.Vector3(x, y, z), born: role === 'enemy' ? 0 : 1 };
    ents.push(e);
    return e;
  };
  // Keep the hero comfortably on screen whatever the stage width (the chat panel narrows it).
  const halfW = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 15 * camera.aspect;
  const hero = add('hero', -Math.min(5, halfW * 0.5), W.fly ? 4 : 0);
  hero.squash = 1;

  // Scenery at several depths: real perspective gives parallax for free.
  // Runner: on the ground, a couple in the foreground. Flyer: floating far behind, slowly tumbling.
  const spawnProps = () => { for (let i = 0; i < 14; i++) {
    const z = W.fly ? THREE.MathUtils.randFloat(-32, -11) : i < 2 ? THREE.MathUtils.randFloat(3, 4.2) : THREE.MathUtils.randFloat(-18, -4);
    const p = add('prop', THREE.MathUtils.randFloat(-25, 45), W.fly ? THREE.MathUtils.randFloat(-3, 12) : floorY, z);
    if (W.fly) p.spinZ = THREE.MathUtils.randFloat(-0.4, 0.4);
    p.inst.object.scale.setScalar(THREE.MathUtils.randFloat(0.7, 1.4) * (z > 0 ? 0.55 : 1));
    p.inst.object.rotation.y = THREE.MathUtils.randFloat(-0.35, 0.35);
    mod?.placeProp?.(p);
  } };
  if (tpl.prop && spec.genre !== 'custom') spawnProps(); // custom code places its own scenery

  // Glowing bursts (bloom makes them shine).
  const bits = [];
  const bitGeo = new THREE.IcosahedronGeometry(0.09, 0);
  const burst = (x, y, color, n = 16, sp = 7, z = 0.4) => {
    // Generated code sometimes swaps arguments (e.g. burst(x, y, z, 0x00ffff, …)); a colour-sized "count" would
    // spawn tens of thousands of meshes, so detect that order and always cap the particle count.
    if (typeof color === 'number' && (typeof n === 'string' || n > 255)) [z, color, n, sp] = [color, n, sp, 7];
    n = Math.max(0, Math.min(40, Math.round(+n || 0)));
    if (bits.length > 400) return;
    for (let i = 0; i < n; i++) {
      const b = new THREE.Mesh(bitGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.6), transparent: true }));
      b.position.set(x, y, z);
      const a = Math.random() * Math.PI * 2, v = sp * (0.4 + Math.random());
      b.userData = { vx: Math.cos(a) * v, vy: Math.sin(a) * v + 2, life: 0.6 };
      scene.add(b); bits.push(b);
    }
  };
  const shots = [];
  const shotGeo = new THREE.SphereGeometry(0.2, 12, 12);
  const shotMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(W.accent).multiplyScalar(2.4) });

  const maxLives = () => Math.max(S.lives, Math.min(5, +spec.lives || 3), S.maxLives || 0);
  const hud = () => {
    S.maxLives = maxLives();
    $('hScore').replaceChildren(String(S.score), h('small', { textContent: ` / ${spec.goal}` }));
    const hp = Math.round((Math.max(0, S.lives) / S.maxLives) * 100);
    $('hHp').textContent = `${hp} HP`;
    $('hpFill').style.width = hp + '%';
    $('hpFill').classList.toggle('low', hp <= 34);
    $('accRow').hidden = !S.shots;
    if (S.shots) $('hAcc').textContent = `${Math.round((100 * (S.hits || 0)) / S.shots)}%`;
  };
  $('wpn').hidden = true; $('xhair').hidden = true; S.shots = 0; S.hits = 0;
  hud();
  $('boss').classList.add('hidden');
  $('hTitle').textContent = spec.title;
  hint(W.fly ? 'Space / W to rise · hold the mouse to fire where you aim' : 'Space to jump (twice for double jump) · click to throw where you aim');

  const overlap = (a, b, k) => Math.abs(a.x - b.x) < (a.w + b.w) * 0.5 * k && Math.abs((a.y + a.h / 2) - (b.y + b.h / 2)) < (a.h + b.h) * 0.5 * k;
  // Deaths tumble and sink instead of vanishing; enemies pop in when they spawn; hits flash white.
  const dying = [];
  const kill = (e) => {
    if (!e.alive) return;
    e.alive = false; live--;
    if (e.role === 'enemy' || e.role === 'hero') { e.dieT = 0; e.dieSpin = (Math.random() - 0.5) * 6; dying.push(e); }
    else scene.remove(e.inst.object);
  };
  const flash = (e) => {
    e.inst.object.traverse((o) => { if (!o.isMesh) return; for (const m of [].concat(o.material)) if (m.emissive) { m.emissive.setRGB(1, 1, 1); m.emissiveIntensity = 0.9; } });
    e.flashT = 0.12;
  };
  const gain = (x, y, z = 0.4) => {
    if (S.over) return;
    S.score++; hud(); sfx('coin'); burst(x, y, W.accent, 14, 6, z);
    if (S.boss) { if (!W.fly && !mod) homing(x, y); }
    else if (S.score >= spec.goal && !S.goalHit) { S.goalHit = true; mod?.onGoal ? mod.onGoal() : bossFight(); }
  };
  // Shared boss UI for every game type.
  function bossUI(b) {
    S.boss = b; S.bossT = 0;
    $('boss').classList.remove('hidden');
    $('bossName').textContent = `${bossName.toUpperCase()} // BOSS`;
    banner(`Incoming threat: ${bossName} descending!`);
    $('bossHp').style.width = '100%';
    toast(`⚠ BOSS: ${bossName}!`, 2500); sfx('boom'); S.shake = 0.8;
    say(`Uh oh. The ${bossName} has arrived!`);
  }
  // Boss: a giant version of the enemy. Flyer: shoot it. Runner: every pickup launches a homing star at it.
  const bossName = `${spec.enemy.name} King`;
  function bossFight() {
    const b = add('enemy', 14, W.fly ? 3 : 0);
    b.boss = true; b.hp = b.maxHp = W.fly ? 18 : 6; b.big = 2.6;
    b.inst.object.scale.setScalar(b.big); b.w *= b.big; b.h *= b.big;
    bossUI(b);
  }
  function hitBoss(n = 1, target) {
    const b = target || S.boss; if (!b || !b.alive) return;
    b.hp -= n; sfx('boom'); S.shake = 0.2; flash(b);
    burst(b.x, b.y + b.h * 0.6, W.accent, 20, 10, (b.z || 0) + 0.4);
    $('bossHp').style.width = `${Math.max(0, (b.hp / b.maxHp) * 100)}%`;
    b.inst.object.scale.setScalar(b.big * 1.12);
    setTimeout(() => b.alive && b.inst.object.scale.setScalar(b.big), 90);
    if (b.hp <= 0) {
      kill(b); S.boss = null;
      for (let i = 0; i < 5; i++) setTimeout(() => burst(b.x + (Math.random() - 0.5) * 4, b.y + Math.random() * b.h, i % 2 ? W.accent : '#ffffff', 30, 12), i * 120);
      S.shake = 1.2; $('boss').classList.add('hidden');
      setTimeout(() => end(true), 900);
    }
  }
  // Attacks are F13-drawn too (fireball, cannonball, snowball…), with a glow at the core so bloom sells the hit.
  const foeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff4d4d').multiplyScalar(2.2) });
  const makeShot = (role, x, y, z = 0, vel = null) => {
    const g = new THREE.Group(); g.position.set(x, y, z);
    if (tpl[role]) { const m = instance(tpl[role]).object; m.position.y = -tpl[role].height / 2; g.add(m); }
    const glow = new THREE.Mesh(shotGeo, role === 'foe' ? foeMat : shotMat); glow.scale.setScalar(tpl[role] ? 0.55 : 1); g.add(glow);
    if (vel) { g.userData.vel = vel; if (vel.x < 0 && role === 'shot') g.rotation.y = Math.PI; if (vel.x > 0 && role === 'foe') g.rotation.y = Math.PI; }
    scene.add(g);
    return g;
  };
  // Player aim: where the pointer meets the play plane (z = 0).
  const aimRay = new THREE.Raycaster(), aimPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), aimPt = new THREE.Vector3();
  const aimFrom = (from, speed) => {
    aimRay.setFromCamera(pointer.ndc, camera);
    if (!aimRay.ray.intersectPlane(aimPlane, aimPt)) aimPt.set(from.x + 10, from.y, 0);
    const d = aimPt.clone().sub(from); d.z = 0;
    if (d.x < 0.5) d.x = 0.5; // keep throwing forward
    return d.normalize().multiplyScalar(speed);
  };
  const homing = (x, y) => { const s = makeShot('shot', x, y); s.scale.setScalar(1.5); s.userData.homing = true; shots.push(s); };
  const foes = [];
  const enemyFire = (from, n = 1) => {
    for (let k = 0; k < n; k++) {
      const tx = hero.x, ty = hero.y + hero.h * 0.5 + (k - (n - 1) / 2) * 1.4;
      const d = new THREE.Vector3(tx - from.x, ty - (from.y + from.h * 0.55), 0).normalize().multiplyScalar(W.fly ? 11 : 10);
      foes.push(makeShot('foe', from.x - from.w * 0.3, from.y + from.h * 0.55, 0, d));
    }
    sfx('shoot');
  };
  // Pickups do what the design says: heal, power up, shield, or extra score.
  const shield = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(W.accent).multiplyScalar(1.5), transparent: true, opacity: 0.22, depthWrite: false }));
  shield.visible = false; scene.add(shield);
  const collect = (e) => {
    kill(e);
    const fx = spec.pickup.effect, nm = spec.pickup.name;
    if (fx === 'heal') { S.lives = Math.min(5, S.lives + 1); hud(); toast(`❤️ ${nm}: +1 life`, 1200); }
    else if (fx === 'power') { S.power = S.t + 6; toast(`⚡ ${nm}: power up!`, 1200); }
    else if (fx === 'shield') { S.shield = S.t + 5; toast(`🛡 ${nm}: shield!`, 1200); }
    gain(e.x, e.y + e.h / 2, (e.z || 0) + 0.4);
    if (fx === 'score') gain(e.x, e.y + e.h, (e.z || 0) + 0.4);
  };
  const hurt = () => {
    if (S.over || S.hurtT > S.t) return;
    if (S.shield > S.t) { burst(hero.x, hero.y + 1, W.accent, 10, 5, (hero.z || 0) + 0.4); return; }
    S.lives--; S.hurtT = S.t + 1.3; S.shake = 0.5; hud(); sfx('hit'); flash(hero); hero.squash = 0.75;
    burst(hero.x, hero.y + 1, '#ff6b6b', 20, 8);
    if (S.lives <= 0) end(false);
  };

  const clock = new THREE.Clock();
  let raf = 0;
  // Adaptive quality: if this machine can't hold ~45 fps, step down resolution, then glow, then shadows.
  let ema = 1 / 60, tier = 0, judgeAt = 2.5;
  const degrade = () => {
    tier++;
    if (tier === 1) { renderer.setPixelRatio(1); resize(); }
    else if (tier === 2) { composer.passes[1].enabled = false; }
    else if (tier === 3) { renderer.shadowMap.enabled = false; scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => (m.needsUpdate = true)); }); }
    else if (tier === 4) { renderer.setPixelRatio(0.75); resize(); }
  };
  const loop = () => {
    raf = requestAnimationFrame(loop);
    const raw = clock.getDelta();
    const dt = Math.min(0.033, raw);
    if (!S.paused && raw < 0.5) { ema += (raw - ema) * 0.05; if (S.t > judgeAt && ema > 1 / 45 && tier < 4) { degrade(); judgeAt = S.t + 1.5; } }
    if (!S.paused && !S.over) step(dt);
    if (!S.paused && !S.over) S.stride += dt * (W.fly ? 7 : 1.15 * S.speed) * (mod?.stride ? mod.stride() : 1);
    const live = !S.paused && !S.over;
    for (const e of ents) {
      if (!e.alive || e.ghostEnt || e.role === 'prop' || e.role === 'pickup') continue;
      const o = e.inst.object;
      // Effort comes from how fast this character really moves (scrolling games: the world moves under them).
      let effort = 1;
      if (live && dt > 0) {
        const moved = o.position.distanceTo(e.last) / dt;
        e.last.copy(o.position);
        const scroll = !mod && !W.fly ? S.speed : 0;
        const sp = e === hero ? (mod ? (mod.heroSpeed ?? moved) : scroll) : (mod ? moved : scroll + moved * 0.2);
        effort = W.fly ? 1 : Math.min(1, sp / 7);
        e.ph += dt * (W.fly ? 7 : 1.6 + sp * 1.05);
        // Lean into motion (side views only lean forward/back).
        if (mod && e !== hero) o.rotation.z += ((Math.min(1, moved / 6)) * 0.08 - o.rotation.z) * Math.min(1, dt * 6);
      }
      if (e.born < 1 && live) { e.born = Math.min(1, e.born + dt * 3.5); const k = 1 - Math.pow(1 - e.born, 3); o.scale.setScalar((e.big || 1) * (0.2 + 0.8 * k) * (1 + Math.sin(e.born * Math.PI) * 0.15)); }
      if (e.flashT > 0) { e.flashT -= dt; if (e.flashT <= 0) o.traverse((m) => { if (m.isMesh) for (const mm of [].concat(m.material)) if (mm.emissive) mm.emissive.setRGB(0, 0, 0); }); }
      animate(e.inst, e === hero && !mod ? S.stride : e.ph, { air: e === hero && !W.fly && hero.y > 0.05, effort, t: S.t });
    }
    for (let i = dying.length - 1; i >= 0; i--) {
      const e = dying[i], o = e.inst.object;
      e.dieT += dt;
      const k = e.dieT / 0.45;
      o.rotation.z += e.dieSpin * dt; o.position.y -= dt * 1.5; o.scale.multiplyScalar(1 - dt * 2.2);
      if (k >= 1) { scene.remove(o); dying.splice(i, 1); }
    }
    const sh = S.shake > 0 ? (S.shake -= dt) * 0.6 : 0;
    S.shakeY = (Math.random() - 0.5) * sh;
    if (mod) { try { mod.camera?.(dt); } catch (e) { S.paused = true; codeError(e); } composer.render(); if (snapNext) { const f = snapNext; snapNext = null; f(grabFrame()); } return; }
    const fy = (hero.y - (W.fly ? 4 : 0)) * 0.25;
    camera.position.set(1.5 + (Math.random() - 0.5) * sh, 3.8 + fy + (Math.random() - 0.5) * sh, 15);
    camera.lookAt(1.5, 2.4 + fy * 1.2, 0);
    composer.render();
    if (snapNext) { const f = snapNext; snapNext = null; f(grabFrame()); }
  };

  let pruneT = 0;
  function step(dt) {
    // Forget dead entities once a second so per-frame loops stay short in long games.
    if ((pruneT += dt) > 1) { pruneT = 0; for (let i = ents.length - 1; i >= 0; i--) if (!ents[i].alive) ents.splice(i, 1); }
    if (mod) { S.t += dt; try { mod.step(dt); } catch (e) { S.paused = true; codeError(e); } input.pressed = false; fx(dt, 0); return; }
    S.t += dt;
    S.speed += dt * 0.1;
    const v = S.speed;
    groundTex.offset.x += (v * dt) * groundTex.repeat.x / 600;
    if (W.fly) {
      const rise = keys.has('Space') || keys.has('KeyW') || keys.has('ArrowUp');
      hero.vy = THREE.MathUtils.clamp(hero.vy + (rise ? 34 : -22) * dt, -10, 10);
      hero.y += hero.vy * dt;
      if (hero.y < 0.4) { hero.y = 0.4; hero.vy = 0; }
      if (hero.y > 8.5) { hero.y = 8.5; hero.vy = 0; }
      hero.inst.object.rotation.z = hero.vy * 0.04;
      if ((S.shotT -= dt) <= 0 && pointer.down) {
        const pw = S.power > S.t;
        S.shotT = pw ? 0.14 : 0.28;
        const from = new THREE.Vector3(hero.x + hero.w * 0.45, hero.y + hero.h * 0.5, 0);
        const base = aimFrom(from, 26);
        for (const a of pw ? [-0.18, 0, 0.18] : [0]) shots.push(makeShot('shot', from.x, from.y, 0, base.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), a)));
        sfx('shoot');
      }
    } else {
      if (input.pressed && S.jumps < 2) { hero.vy = S.jumps ? 15 : 18; S.jumps++; hero.squash = 0.7; sfx('jump'); burst(hero.x, hero.y + 0.2, '#ffffff', 6, 3); }
      hero.vy -= 46 * dt;
      hero.y += hero.vy * dt;
      if (hero.y <= 0) { if (hero.vy < -8) { hero.squash = 1.3; burst(hero.x, 0.1, '#ffffff', 8, 3); } hero.y = 0; hero.vy = 0; S.jumps = 0; }
      hero.inst.object.rotation.z = hero.y > 0 ? THREE.MathUtils.clamp(hero.vy * 0.025, -0.35, 0.35) : 0;
      // Click to throw the hero's attack where you aim (cooldown; faster with a power-up).
      if ((S.shotT -= dt) <= 0 && pointer.down) {
        S.shotT = S.power > S.t ? 0.25 : 0.55;
        const from = new THREE.Vector3(hero.x + hero.w * 0.4, hero.y + hero.h * 0.6, 0);
        shots.push(makeShot('shot', from.x, from.y, 0, aimFrom(from, 24))); sfx('shoot'); hero.squash = 0.88; S.shots++; hud();
      }
    }
    input.pressed = false;
    hero.squash += (1 - hero.squash) * Math.min(1, dt * 10);
    hero.inst.object.scale.set(1 / Math.sqrt(hero.squash), hero.squash, 1);
    hero.inst.object.position.set(hero.x, hero.y, 0);
    hero.inst.object.visible = S.hurtT < S.t || Math.floor(S.t * 12) % 2 === 0;

    if (S.boss) {
      const b = S.boss; S.bossT += dt;
      // Flyer: hovers and weaves. Runner: stomps in place, then charges every few seconds (jump over it!).
      const ph = S.bossT % 5.5, charging = !W.fly && ph > 3.8 && ph < 5.2;
      const home = 6.5 + Math.sin(S.bossT * 0.8) * 1.2;
      b.x += ((charging ? -9 : home) - b.x) * Math.min(1, dt * (charging ? 2.6 : 3));
      b.y = W.fly ? 1.5 + (Math.sin(S.bossT * 1.3) + 1) * 2 : charging ? 0 : Math.max(0, Math.sin(S.bossT * 4) * 1.2);
      if (charging && ph < 3.9) { banner('⚠ Charge incoming — jump!', 1000); S.shake = 0.3; }
      if (!charging && Math.floor(S.bossT / 2.4) !== Math.floor((S.bossT - dt) / 2.4)) enemyFire(b, 3);
      b.inst.object.position.set(b.x, b.y, 0);
      b.inst.object.rotation.y = Math.sin(S.bossT * 2) * 0.15;
      if (overlap(hero, b, 0.45)) hurt();
    }
    if ((S.spawnE -= dt) <= 0) {
      S.spawnE = THREE.MathUtils.randFloat(1.2, 2.2) * (11 / v) * (S.boss ? 1.6 : 1);
      const e = add('enemy', 24, W.fly ? THREE.MathUtils.randFloat(0.6, 7.5) : 0);
      e.base = e.y; e.hp = 1 + Math.floor(S.t / 25);
    }
    if ((S.foeT = (S.foeT ?? 2.5) - dt) <= 0) {
      S.foeT = THREE.MathUtils.randFloat(1.6, 2.8);
      const shooter = ents.filter((e) => e.alive && e.role === 'enemy' && !e.boss && e.x > hero.x + 5 && e.x < 15)[0];
      if (shooter) enemyFire(shooter);
    }
    for (let i = foes.length - 1; i >= 0; i--) {
      const f = foes[i];
      f.position.addScaledVector(f.userData.vel, dt);
      f.rotation.z += dt * 4;
      const hit = Math.abs(f.position.x - hero.x) < hero.w * 0.35 && Math.abs(f.position.y - (hero.y + hero.h * 0.5)) < hero.h * 0.4;
      if (hit) hurt();
      if (hit || f.position.x < -26 || f.position.y < -3 || f.position.y > 14) { scene.remove(f); foes.splice(i, 1); }
    }
    shield.visible = S.shield > S.t;
    if (shield.visible) { shield.position.set(hero.x, hero.y + hero.h * 0.5, 0); shield.scale.setScalar(hero.h * 0.75 * (1 + Math.sin(S.t * 8) * 0.04)); }
    if ((S.spawnP -= dt) <= 0) {
      S.spawnP = THREE.MathUtils.randFloat(0.6, 1.3);
      add('pickup', 24, W.fly ? THREE.MathUtils.randFloat(1, 8) : THREE.MathUtils.randFloat(2.2, 5.2));
    }
    for (const e of ents) {
      if (!e.alive || e === hero || e.boss) continue;
      if (e.role === 'prop') {
        e.x -= v * dt * (e.z > 0 ? 1.25 : 1);
        if (e.x < -30) e.x += 75;
        e.inst.object.position.x = e.x;
        if (e.spinZ) e.inst.object.rotation.z += e.spinZ * dt;
        continue;
      }
      e.x -= v * dt * (e.role === 'enemy' ? 1.15 : 1);
      if (e.role === 'enemy' && W.fly) e.y = e.base + Math.sin(S.t * 2.5 + e.seed) * 0.8;
      if (e.role === 'pickup') { e.inst.object.rotation.y += dt * 3.5; e.y += Math.sin(S.t * 4 + e.seed) * dt * 0.6; }
      e.inst.object.position.set(e.x, e.y, 0);
      if (e.x < -26) { kill(e); continue; }
      if (overlap(hero, e, e.role === 'pickup' ? 0.8 : 0.55)) { if (e.role === 'pickup') collect(e); else { kill(e); hurt(); } }
    }
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      if (s.userData.homing && S.boss) {
        const d = new THREE.Vector3(S.boss.x, S.boss.y + S.boss.h * 0.5, 0).sub(s.position);
        s.position.addScaledVector(d.normalize(), 22 * dt);
      } else if (s.userData.vel) s.position.addScaledVector(s.userData.vel, dt);
      else s.position.x += 30 * dt;
      s.children[0] && (s.children[0].rotation.z -= dt * 6);
      const fi = foes.findIndex((f) => f.position.distanceTo(s.position) < 0.7);
      if (fi >= 0) { burst(s.position.x, s.position.y, '#ffffff', 8, 4); scene.remove(foes[fi]); foes.splice(fi, 1); }
      const hit = ents.find((e) => e.alive && e.role === 'enemy' && Math.abs(e.x - s.position.x) < e.w * 0.4 && Math.abs(e.y + e.h / 2 - s.position.y) < e.h * 0.45);
      if (hit || s.position.x > 26 || s.position.y > 15 || s.position.y < -3 || (s.userData.homing && !S.boss)) { scene.remove(s); shots.splice(i, 1); }
      if (hit) { S.hits = (S.hits || 0) + 1; }
      if (hit?.boss) hitBoss(s.userData.homing ? 1 : 1);
      else if (hit && --hit.hp > 0) { flash(hit); hit.x += 0.6; burst(hit.x, hit.y + hit.h / 2, '#ffffff', 10, 5); sfx('hit'); }
      else if (hit) { kill(hit); sfx('boom'); S.shake = 0.15; burst(hit.x, hit.y + hit.h / 2, W.accent, 24, 9); gain(hit.x, hit.y + hit.h / 2); }
    }
    fx(dt, v);
  }

  // Shared effects: glowing bits and weather drift. v: scroll speed (0 in free-roam modes).
  function fx(dt, v) {
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i], u = b.userData;
      u.life -= dt; u.vy -= 14 * dt;
      b.position.x += u.vx * dt - v * dt * 0.3; b.position.z += (u.vz || 0) * dt; b.position.y += u.vy * dt;
      b.material.opacity = Math.max(0, u.life / 0.6);
      if (u.life <= 0) { scene.remove(b); b.material.dispose(); bits.splice(i, 1); }
    }
    const pa = pg.attributes.position;
    for (let i = 0; i < N; i++) {
      let x = pa.getX(i) - v * dt * (weather === 'stars' ? 0.15 : 0.5), y = pa.getY(i);
      if (weather === 'snow') y -= dt * 1.5; else if (weather === 'rain') y -= dt * 18; else if (weather === 'leaves') y -= dt * 1.2;
      else if (weather === 'bubbles' || weather === 'embers') y += dt * 1.6;
      if (x < -30) x += 70; if (y < -2) y += 20; if (y > 18) y -= 20;
      pa.setXY(i, x, y);
    }
    pa.needsUpdate = true;
  }

  async function end(won) {
    if (S.over) return;
    S.over = true;
    $('boss').classList.add('hidden');
    if (music) { const m = music; const fade = setInterval(() => { m.volume = Math.max(0, m.volume - 0.03); if (m.volume <= 0) { clearInterval(fade); m.pause(); } }, 60); }
    sfx(won ? 'win' : 'hit');
    say(won ? spec.win : spec.lose);
    $('oTitle').textContent = won ? `🏆 ${spec.win}` : spec.lose;
    $('oScore').textContent = `${S.score} pts`;
    $('oBoard').replaceChildren(h('div', { textContent: 'Saving score…' }));
    $('oFact').replaceChildren();
    setTimeout(() => show('over'), 700);
    try {
      const s = await api('/api/score', { game: spec.id, title: spec.title, idea: spec.idea, session, player: 'You', score: S.score, morphs });
      $('oBoard').replaceChildren(h('div', {}, h('b', { textContent: `Top scores · ${spec.title}` })),
        ...(s.top || []).map((r, i) => h('div', {}, h('span', { textContent: `${i + 1}. ${r.player}` }), h('b', { textContent: String(r.score) }))));
    } catch { $('oBoard').replaceChildren(); }
    api('/api/fact', { subject: spec.hero.prompt.replace(/^a cute (chubby )?cartoon /, '').split(',')[0].replace(/ character.*/, '') }).then((f) => {
      if (f?.text) $('oFact').replaceChildren('🧠 Real fact: ', f.text, ' ', h('a', { href: /^https?:/.test(f.url || '') ? f.url : '#', target: '_blank', rel: 'noopener', textContent: f.site || 'source' }));
    }).catch(() => {});
  }

  // Other game types plug into the same world.
  if (GENRES[spec.genre]) {
    try { mod = GENRES[spec.genre]({ S, hero, scene, camera, ground, ents, add, kill, burst, gain, hurt, sfx, W, tpl, input, keys, pointer, shotGeo, shotMat, makeShot, collect, shield, flash, renderer, groundTex, banner, spec, toast, end, hudUpdate: hud, bossUI, bossHit: (b) => hitBoss(1, b) }); } catch (e) { mod = null; setTimeout(() => codeError(e)); }
    if (mod) hint(mod.hint || '');
  }

  window.__dbg = { renderer, composer, scene, camera, ents }; // performance diagnostics from the console
  loop();
  const ctl = {
    click: (ndc) => mod?.click?.(ndc),
    get aims() { return mod ? mod.aims ?? true : true; },
    S, boss: () => bossFight(), win: () => end(true),
    pause(on) { S.paused = on; },
    stop() { cancelAnimationFrame(raf); mod?.dispose?.(); },
    setBackdrop(tex) {
      const img = tex.image, cw = 1600, ch = Math.round(cw * img.height / img.width);
      const c = Object.assign(document.createElement('canvas'), { width: cw, height: ch });
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, cw, ch);
      g.globalCompositeOperation = 'destination-in';
      const fx = g.createLinearGradient(0, 0, cw, 0);
      fx.addColorStop(0, 'rgba(0,0,0,0)'); fx.addColorStop(0.12, '#000'); fx.addColorStop(0.88, '#000'); fx.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = fx; g.fillRect(0, 0, cw, ch);
      const fy = g.createLinearGradient(0, 0, 0, ch);
      fy.addColorStop(0, 'rgba(0,0,0,0)'); fy.addColorStop(0.25, '#000'); fy.addColorStop(0.85, '#000'); fy.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = fy; g.fillRect(0, 0, cw, ch);
      const ft = new THREE.CanvasTexture(c); ft.colorSpace = THREE.SRGBColorSpace;
      back.material.map = ft; back.material.needsUpdate = true;
      const hgt = 62, wdt = hgt * cw / ch;
      back.scale.set(Math.max(wdt, 150), hgt, 1);
      back.position.y = floorY + hgt * 0.4;
      back.material.opacity = 0.6;
    },
    // Swap every live object of a role to its freshly drawn model, with a pop.
    swap(role) {
      if (role === 'prop' && spec.genre !== 'custom' && !ents.some((e) => e.alive && e.role === 'prop')) return spawnProps();
      for (const e of ents) {
        if (!e.alive || e.role !== role) continue;
        const old = e.inst.object;
        e.inst = instance(tpl[role], gaitFor(role));
        const o = e.inst.object;
        o.position.copy(old.position); o.rotation.copy(old.rotation);
        o.traverse((m) => { if (m.isMesh) m.castShadow = true; });
        const sc = old.scale.x;
        scene.remove(old); scene.add(o);
        o.visible = !e.ghost;
        e.w = tpl[role].width; e.h = tpl[role].height;
        const t0 = performance.now();
        const pop = () => { const k = Math.min(1, (performance.now() - t0) / 400); o.scale.setScalar(sc * (1 + 0.7 * Math.sin(k * Math.PI) * (1 - k))); if (k < 1) requestAnimationFrame(pop); };
        pop();
        burst(e.x, e.y + e.h / 2, W.accent, 18, 6);
      }
    },
  };
  if (tpl.scene) ctl.setBackdrop(tpl.scene);

  // Gemini-painted ground (mirrored so tiles never show a seam) and sky panorama, whenever they land.
  const loader = new THREE.TextureLoader();
  world.ground?.then((url) => url && loader.loadAsync(url)).then((t) => {
    if (!t || game !== ctl) return;
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
    t.repeat.set(70, 18); t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    ground.material.map = t; ground.material.color.set('#ffffff'); ground.material.needsUpdate = true;
    groundTex = t;
  }).catch(() => {});
  world.sky?.then((url) => url && !dark && loader.loadAsync(url)).then((t) => {
    if (!t || game !== ctl) return;
    t.colorSpace = THREE.SRGBColorSpace;
    scene.background = t;
  }).catch(() => {});
  return ctl;
}

function playMusic() {
  world.music?.then((url) => {
    if (!url || muted) return;
    if (music?.src?.endsWith(url) && !music.paused) return;
    music?.pause();
    music = new Audio(url); music.loop = true; music.volume = 0.32;
    music.play().catch(() => {});
  });
}
function howTo() {
  const lines = (spec.how?.length ? spec.how : [`You are the ${spec.hero.name}.`, `Avoid the ${spec.enemy.name}.`, `Collect ${spec.pickup.name}.`]).slice(0, 3);
  const fxText = { heal: '+1 life', power: 'power-up', shield: 'shield', score: 'bonus points' }[spec.pickup.effect] || 'bonus';
  $('how').replaceChildren(
    h('div', { className: 'how-title', textContent: spec.title }),
    h('div', { className: 'how-cast' },
      h('span', { textContent: `🦸 ${spec.hero.name}` }), h('span', { textContent: `→ ${spec.shot?.name || 'attack'}` }),
      h('span', { textContent: `👾 ${spec.enemy.name}` }), h('span', { textContent: `→ ${spec.foe?.name || 'attack'}` }),
      h('span', { textContent: `✨ ${spec.pickup.name}` }), h('span', { textContent: `→ ${fxText}` })),
    ...lines.map((l) => h('div', { className: 'how-line', textContent: l })),
    h('div', { className: 'how-line', style: 'color:#fff;font-weight:700', textContent: '🎮 ' + ({ runner: 'Space jump (double jump) · click to throw where you aim', flyer: 'Space/W rise · hold mouse to fire where you aim', arena: 'WASD move · hold mouse to aim and fire', gallery: 'Click targets before they fire back', stacker: 'Space / click to drop · line them up', lanes: '← → or swipe to switch lanes · Space to jump · click to throw', slicer: 'Hold and swipe to slice · avoid the bombs', hopper: '↑ / click to hop · ← → sidestep · keep moving' }[spec.genre] || '') }));
  $('how').append(h('div', { className: 'how-go', textContent: '▶ Click or press any key to start' }));
  $('how').classList.remove('hidden', 'fade');
}
// The game waits on the how-to card until the player is ready.
function ready() {
  if (!game || !game.waiting) return;
  game.waiting = false;
  // Grab a screenshot for the game library a few seconds in.
  const sid = spec.id;
  setTimeout(() => { if (spec?.id === sid) snapNext = (img) => api('/api/thumb', { id: sid, img }).catch(() => {}); }, 3500);
  game.pause(frozen > 0);
  $('how').classList.add('fade');
  say(spec.intro);
}
addEventListener('keydown', (e) => { if (!e.target.closest?.('input, textarea')) ready(); });
$('game').addEventListener('pointerdown', ready);
function startGame() {
  show('play');
  userPaused = false; $('pause').textContent = '⏸';
  requestAnimationFrame(applyDevice);
  howTo();
  frozen = document.activeElement === $('chatIn') ? 1 : 0;
  $('stage').classList.toggle('frozen', frozen > 0);
  game = newGame();
  game.waiting = true;
  game.pause(true);
  window.__spawn = game; // handy for demos and debugging in the console
  if (music) music.volume = 0.32;
  playMusic();
  $('game').focus();
}

// ---------- Change anything mid-game ----------
let frozen = 0;
function freeze(on) {
  frozen = Math.max(0, frozen + (on ? 1 : -1));
  if (!game || game.S.over || game.waiting) return;
  game.pause(frozen > 0);
  $('stage').classList.toggle('frozen', frozen > 0);
}
$('chatIn').addEventListener('focus', () => freeze(true));
$('chatIn').addEventListener('blur', () => freeze(false));
$('chatIn').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('chatForm').requestSubmit(); } });
$('chatForm').onsubmit = (e) => { e.preventDefault(); const v = $('chatIn').value.trim(); $('chatIn').value = ''; if (v) send(v); };

function send(text) { if (!spec) create(text); else chatEdit(text); }

// ---------- Pixelfork-style studio controls ----------
let mode = 'build';
for (const b of $('mode').querySelectorAll('button')) b.onclick = () => { mode = b.dataset.m; for (const x of $('mode').querySelectorAll('button')) x.classList.toggle('on', x === b); $('chatIn').placeholder = mode === 'plan' ? 'Plan with Spawn… ask questions or brainstorm changes (nothing changes until you Build)' : 'Ask Spawn… “make it night”, “enemies are dragons”, “turn it into a racer”'; };
let userPaused = false;
$('pause').onclick = () => { if (!game || game.waiting || game.S.over) return; userPaused = !userPaused; freeze(userPaused); $('pause').textContent = userPaused ? '▶' : '⏸'; };
$('fs').onclick = () => $('stage').requestFullscreen?.();
let device = 'desktop';
function applyDevice() {
  const pv = $('preview'), st = $('stage');
  const H = pv.clientHeight - 70, W = pv.clientWidth - 28;
  st.style.width = device === 'phone' ? `${Math.min(W, H * 9 / 16)}px` : device === 'tablet' ? `${Math.min(W, H * 3 / 4)}px` : '100%';
}
for (const b of $('devices').querySelectorAll('button')) b.onclick = () => { device = b.dataset.d; for (const x of $('devices').querySelectorAll('button')) x.classList.toggle('on', x === b); applyDevice(); };
addEventListener('resize', applyDevice);
$('mechBtn').onclick = () => {
  if (!spec) return;
  const open = $('mech').classList.toggle('hidden') === false;
  if (!open) return;
  const set = (id, v) => { $(id).value = v; $(id + 'V').textContent = v; };
  set('mSpeed', spec.speed || 2); set('mGoal', spec.goal || 12); set('mLives', spec.lives || 3);
};
for (const id of ['mSpeed', 'mGoal', 'mLives']) $(id).oninput = () => ($(id + 'V').textContent = $(id).value);
$('mApply').onclick = () => {
  spec.speed = +$('mSpeed').value; spec.goal = +$('mGoal').value; spec.lives = +$('mLives').value;
  $('mech').classList.add('hidden');
  api('/api/save', { spec }).catch(() => {});
  chatMsg('ai', `Mechanics updated: speed ${spec.speed}, goal ${spec.goal}, lives ${spec.lives}.`);
  startGame();
};

// Chat → Gemini turns it into edits → F13 redraws, Gemini repaints, Lyria re-scores, the rules change, live.
async function chatEdit(text) {
  chatMsg('me', text);
  if (mode === 'plan') {
    // Plan: discuss first. Gemini answers and proposes changes; nothing is applied.
    const m = chatMsg('ai', '…');
    try {
      const r = await api('/api/edit', { spec, request: `PLAN MODE: do not change anything yet. Answer or brainstorm briefly, and suggest concrete changes the player could ask for. ${text}` });
      const ideas = (r.edits || []).map((e) => e.type === 'redraw' ? `redraw the ${e.role} as ${e.name}` : e.type === 'set' ? `set ${e.key} to ${e.value}` : e.type === 'music' ? `new music: ${e.brief}` : e.type).slice(0, 4);
      m.textContent = (r.reply || 'Here is a plan.') + (ideas.length ? `\n\nSuggested: ${ideas.join(' · ')}\nSwitch to Build to apply.` : '');
    } catch (x) { m.textContent = '⚠ ' + x.message; }
    return;
  }
  // Custom-coded games: the request goes straight to the coder, which rewrites the game code.
  if (spec.genre === 'custom') {
    const st2 = steps();
    const sc = st2.add('Changing the game code (Gemini)');
    freeze(true);
    try {
      await api('/api/codefix', { id: spec.id, error: `Not a crash: the player asks for this change: ${text}` });
      const m = await import(`/gen/${spec.id}.js?v=${Date.now()}`);
      GENRES.custom = (G) => m.default(G, THREE);
      sc.done();
      chatMsg('ai', 'Done! I rewrote the game code for that.');
      startGame();
    } catch (x) { sc.fail(x.message); chatMsg('ai', '⚠ ' + x.message); }
    finally { freeze(false); }
    return;
  }
  const st = steps();
  const s1 = st.add('Planning the change (Gemini)');
  freeze(true);
  try {
    const r = await api('/api/edit', { spec, request: text });
    s1.done();
    let restart = false;
    const jobs = [];
    for (const e of r.edits || []) {
      if (e.type === 'redraw' && ROLES.includes(e.role) && e.prompt) {
        const s = st.add(e.role === 'scene' ? 'Drawing a new backdrop (F13 Espresso)' : `Drawing ${e.name || e.role} → 3D (F13 Espresso)`);
        spec[e.role] = e.role === 'scene' ? { prompt: e.prompt } : { name: e.name || spec[e.role]?.name, prompt: e.prompt };
        jobs.push(paint(e.role, e.prompt).then(() => s.done(), (x) => s.fail(x.message)));
      } else if (e.type === 'set' && e.key) {
        spec[e.key] = e.value;
        if (['genre', 'mood', 'weather', 'lives', 'goal'].includes(e.key)) restart = true;
        if (e.key === 'speed' && game) game.S.speed = 8 + (+e.value || 2) * 2;
        st.add(`Set ${e.key} → ${e.value}`).done('');
      } else if (e.type === 'palette') {
        if (e.sky) spec.sky = { ...spec.sky, ...e.sky };
        if (e.ground) spec.ground = e.ground;
        if (e.accent) spec.accent = e.accent;
        restart = true;
        st.add('New colors').done('');
      } else if (e.type === 'world') {
        if (e.ground_texture) { spec.ground_texture = e.ground_texture; const s = st.add('Painting the ground (Gemini)'); world.ground = ask('ground', e.ground_texture); jobs.push(world.ground.then(() => s.done())); }
        if (e.sky_view) { spec.sky_view = e.sky_view; const s = st.add('Painting the sky (Gemini)'); world.sky = ask('sky', e.sky_view); jobs.push(world.sky.then(() => s.done())); }
        restart = true;
      } else if (e.type === 'music' && e.brief) {
        spec.music = e.brief;
        const s = st.add('Composing new music (Lyria)');
        world.music = ask('music', e.brief);
        world.music.then(() => { s.done(); playMusic(); });
      } else if (e.type === 'text') {
        if (e.title) { spec.title = e.title; $('gname').textContent = e.title; }
        if (e.intro) spec.intro = e.intro;
        st.add('Updated the text').done('');
      }
    }
    await Promise.all(jobs);
    chatMsg('ai', r.reply || 'Done!');
    say(r.reply);
    morphs++;
    api('/api/save', { spec }).catch(() => {});
    if (restart || !game || game.S.over) startGame();
  } catch (x) { s1.fail(x.message); chatMsg('ai', '⚠ ' + x.message); }
  finally { freeze(false); }
}

// ---------- Push-to-talk (Gradium speech-to-text) ----------
let rec = null;
async function micStart(btn) {
  if (rec) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } });
    const ctx = new AudioContext({ sampleRate: 24000 });
    const src = ctx.createMediaStreamSource(stream);
    const proc = ctx.createScriptProcessor(4096, 1, 1);
    const chunks = [];
    proc.onaudioprocess = (e) => chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    src.connect(proc); proc.connect(ctx.destination);
    rec = { stream, ctx, proc, chunks, btn };
    if (btn.id === 'mic2') freeze(true);
    speaking?.pause();
    btn.classList.add('on');
  } catch { toast('Allow the microphone to talk'); }
}
async function micStop() {
  if (!rec) return;
  const { stream, ctx, proc, chunks, btn } = rec;
  rec = null;
  btn.classList.remove('on');
  if (btn.id === 'mic2') freeze(false);
  proc.disconnect(); stream.getTracks().forEach((t) => t.stop()); ctx.close();
  const n = chunks.reduce((a, c) => a + c.length, 0);
  if (n < 24000 * 0.3) return;
  const pcm = new Int16Array(n);
  let o = 0;
  for (const c of chunks) for (let i = 0; i < c.length; i++) pcm[o++] = Math.max(-1, Math.min(1, c[i])) * 0x7fff;
  toast('🎙 …', 4000);
  try {
    const r = await fetch('/api/listen', { method: 'POST', body: pcm.buffer }).then((x) => x.json());
    if (!r.text) return toast("Didn't catch that");
    toast(`🎙 “${r.text}”`);
    if (btn.id === 'mic2') send(r.text);
    else { $('idea').value = r.text; create(r.text); }
  } catch { toast("Didn't catch that"); }
}
for (const id of ['mic', 'mic2']) $(id).addEventListener('pointerdown', () => micStart($(id)));
addEventListener('pointerup', micStop);

// ---------- Home / over ----------
for (const t of IDEAS) $('chips').append(h('button', { className: 'chip', type: 'button', textContent: t, onclick: () => { $('idea').value = t; create(t); } }));
$('askForm').onsubmit = (e) => { e.preventDefault(); const v = $('idea').value.trim() || IDEAS[0]; device = homeDevice; create(homeDim === '2d' ? `${v} (2D side-view game)` : v); };
$('playBtn').onclick = startGame;
$('again').onclick = startGame;
$('newGame').onclick = () => { location.hash = ''; spec = null; game?.stop(); music?.pause(); show('home'); featured(); };
$('restart').onclick = () => spec && startGame();
$('logo').onclick = () => $('newGame').click();
$('mute').onclick = () => { muted = !muted; $('mute').textContent = muted ? '🔇' : '🔊'; if (muted) { music?.pause(); speaking?.pause(); } else playMusic(); };
$('share').onclick = async () => { if (!spec) return; await api('/api/save', { spec }).catch(() => {}); const url = `${location.origin}/studio#g=${spec.id}`; try { await navigator.clipboard.writeText(url); toast('🌐 Published · link copied — anyone can play it'); } catch { toast(url, 5000); } chatMsg('ai', `Published! Share this link: ${url}`); };

// One showcase per template, pre-generated so they open instantly.
const FEATURED = [
  ['4Fze0Z-y6y', '🚇 Berlin U-Bahn Dash', 'Subway Surfers'],
  ['Es2_IA9p24', '🦔 Hedgehog Beach Dash', 'Coastline Rush'],
  ['9awRUQqCGQ', '🚚 Highway Heavyweight', 'Truck Rush'],
  ['keDqZwBkvP', '🍉 Juicy Drop Merge', 'Suika Game'],
  ['nghbRm7v1n', '🍣 Sushi Slicer', 'Fruit Ninja'],
  ['VIUc99YVdH', '🐔 Roadside Fowl Frenzy', 'Crossy Road'],
  ['pZkFzTj8kZ', '🧙 Wizard Spell Clash', 'Vampire Survivors'],
  ['96M8VyXRuA', '🐉 Dragon Volcano Flight', 'R-Type'],
  ['6BQcvmABiT', '🦊 Snowy Fox Dash', 'Mario run'],
  ['CeCpSJV8Eo', '🦆 Carnival Duck Shoot', 'Duck Hunt'],
  ['md-_DgZEN3', '🥞 Pancake Stack', 'Stack'],
];
// Landing library: featured showcases or every game made here, with screenshots.
const GENRE_ICON = { custom: '✨', lanes: '🏃', slicer: '🔪', hopper: '🐸', arena: '⚔️', flyer: '🚀', runner: '🦘', gallery: '🎯', stacker: '🧱' };
const GENRE_NAME = { custom: 'AI-coded game', lanes: 'Track runner', slicer: 'Slicer', hopper: 'Hopper', arena: 'Arena survival', flyer: 'Flyer shooter', runner: 'Platform runner', gallery: 'FPS range', stacker: 'Stacker' };
let library = [], libFilter = 'featured';
async function featured() {
  library = await api('/api/games').catch(() => []);
  renderLibrary();
}
function renderLibrary() {
  const q = $('gsearch').value.trim().toLowerCase();
  const fids = FEATURED.map((f) => f[0]);
  let rows = libFilter === 'featured' ? fids.map((id) => library.find((g) => g.id === id)).filter(Boolean) : library;
  if (q) rows = rows.filter((g) => `${g.title} ${g.idea} ${g.genre}`.toLowerCase().includes(q));
  $('ggrid').replaceChildren(...rows.map((g) => {
    const like = FEATURED.find((f) => f[0] === g.id)?.[2];
    const thumb = h('div', { className: 'gthumb', textContent: g.thumb ? '' : GENRE_ICON[g.genre] || '🎮' });
    if (g.thumb) thumb.style.backgroundImage = `url(/thumbs/${g.id}.jpg?${Math.round(g.t)})`;
    return h('div', { className: 'gcard', onclick: () => { location.hash = 'g=' + g.id; open(g.id); } }, thumb,
      h('div', { className: 'gmeta' }, h('b', { textContent: g.title }), h('span', { textContent: `${GENRE_NAME[g.genre] || g.genre}${like ? ` · like ${like}` : ''}` })));
  }));
}
for (const b of $('gtabs').querySelectorAll('button')) b.onclick = () => { libFilter = b.dataset.f; for (const x of $('gtabs').querySelectorAll('button')) x.classList.toggle('on', x === b); renderLibrary(); };
$('gsearch').oninput = renderLibrary;
let homeDevice = 'desktop', homeDim = '3d';
for (const [id, set] of [['hDevice', (v) => (homeDevice = v)], ['hDim', (v) => (homeDim = v)]]) for (const b of $(id).querySelectorAll('button')) b.onclick = () => { set(b.dataset.v); for (const x of $(id).querySelectorAll('button')) x.classList.toggle('on', x === b); };
$('idea').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('askForm').requestSubmit(); } });
featured();

async function loadPopular() {
  try {
    const s = await api('/api/scores?game=');
    if (!s.popular?.length) return;
    $('popular').classList.remove('hidden');
    $('popular').replaceChildren(h('h2', { textContent: `Spawned at Big Berlin Hack · ${s.plays} plays` }),
      ...s.popular.map((g) => h('a', { onclick: () => { location.hash = 'g=' + g.game; open(g.game); } }, g.title + ' ', h('b', { textContent: `★${g.best}` }))));
  } catch {}
}

const shared = location.hash.match(/^#g=([\w-]+)/);
if (shared) open(shared[1]); else loadPopular();
