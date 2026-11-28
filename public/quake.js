// Quake-Proof: F13 draws a building from named parts; touching parts are glued with joints that break under stress.
// An earthquake shakes the ground, the game names the first part that failed and why, and the player reinforces it
// (steel braces = distance constraints, anchors = stronger foundations) on a budget until it survives.
/* global Matter, decomp */
import { piecesFrom } from './parts.js';
// Text with bold segments, built as DOM nodes (no HTML parsing): rich(node, 'plain', ['bold'], 'plain').
const rich = (node, ...segs) => { node.replaceChildren(...segs.map((s) => (Array.isArray(s) ? Object.assign(document.createElement('b'), { textContent: s[0] }) : s))); return node; };

const { Engine, Bodies, Body, Composite, Constraint, Vertices, Query, Common } = Matter;
Common.setDecomp(decomp);

const $ = (id) => document.getElementById(id);
const WW = 1600, WH = 900, GROUND = 820, CX = 900, MAXH = 600, MAXW = 760, PX_PER_M = 40;
const LEVELS = [5, 6, 7, 8, 9], BUDGET = 8, COST = { brace: 2, anchor: 1 };
const CHIPS = ['my school', 'a hospital', 'a skyscraper', 'a wooden house', 'a lighthouse', 'a Japanese pagoda', 'the Eiffel Tower', 'a castle tower', 'a water tower', 'a apartment block'];

let thing = '', build = null, bg = null, level = 0, reinf = [], tool = 'brace', xray = false, showCog = true;
let engine = null, ground = null, pieces = [], joints = [], phase = 'idle', T = 0, mag = 5, firstBreak = null, drag = null;
let bits = [], floats = [], shake = 0;

let toastT = 0;
function toast(t, ms = 2600) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), ms); }
async function api(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error || `HTTP ${r.status}`);
  return d;
}
const load = (src) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });

// ---------- Sound ----------
let ac, rumble = null;
function crack(vol = 0.6) {
  ac ||= new AudioContext();
  const len = 0.12, buf = ac.createBuffer(1, ac.sampleRate * len, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = buf; f.type = 'highpass'; f.frequency.value = 900; g.gain.value = vol;
  s.connect(f).connect(g).connect(ac.destination); s.start();
}
function startRumble() {
  ac ||= new AudioContext();
  const len = 8, buf = ac.createBuffer(1, ac.sampleRate * len, ac.sampleRate), d = buf.getChannelData(0);
  let v = 0; for (let i = 0; i < d.length; i++) { v = v * 0.995 + (Math.random() * 2 - 1) * 0.05; d[i] = v; }
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = buf; f.type = 'lowpass'; f.frequency.value = 120; g.gain.value = 0;
  s.connect(f).connect(g).connect(ac.destination); s.start();
  rumble = { s, g };
}
function stopRumble() { if (rumble) { try { rumble.s.stop(); } catch {} rumble = null; } }

// ---------- Home ----------
for (const c of CHIPS) $('chips').append(Object.assign(document.createElement('button'), { className: 'chip', type: 'button', textContent: c, onclick: () => start(c) }));
$('ask').onsubmit = (e) => { e.preventDefault(); const v = $('thing').value.trim(); if (v) start(v); };
$('logo').onclick = () => { $('home').classList.remove('hidden'); $('result').classList.add('hidden'); };
$('xray').onclick = () => { xray = !xray; $('xray').classList.toggle('on', xray); };
$('cog').onclick = () => { showCog = !showCog; $('cog').classList.toggle('on', showCog); };
$('cog').classList.add('on');
for (const b of document.querySelectorAll('.tool')) b.onclick = () => {
  if (b.dataset.tool === 'undo') { if (phase === 'design' && reinf.length) { reinf.pop(); makeWorld(); hud(); } return; }
  tool = b.dataset.tool;
  for (const x of document.querySelectorAll('.tool')) x.classList.toggle('on', x === b);
};
$('mag').oninput = () => { mag = +$('mag').value; $('magv').textContent = mag.toFixed(1); magTip(); };
$('test').onclick = () => test();
function magTip() { $('magTip').textContent = mag < 5 ? ' · light: rattles windows' : mag < 6 ? ' · moderate: weak buildings crack' : mag < 7 ? ' · strong: damage to most buildings' : mag < 8 ? ' · major: serious damage' : ' · great: near total destruction'; }

// ---------- Build ----------
function stepper() {
  $('steps').replaceChildren();
  return (label) => {
    const t0 = performance.now(), row = document.createElement('div');
    row.className = 'step'; row.append(document.createElement('i'), document.createElement('span'), document.createElement('small')); row.querySelector('span').textContent = label;
    $('steps').append(row);
    return { done: (n) => { row.classList.add('done'); row.querySelector('small').textContent = n ?? `${((performance.now() - t0) / 1000).toFixed(1)}s`; }, fail: () => row.classList.add('fail') };
  };
}
async function start(t) {
  thing = t; level = 0; reinf = [];
  $('home').classList.add('hidden'); $('result').classList.add('hidden'); $('load').classList.remove('hidden');
  $('loadTitle').textContent = `Drawing ${t}…`;
  const step = stepper();
  const s1 = step(`F13 Espresso draws ${t} from named parts`), s3 = step('Gemini paints the city around it');
  const bgJob = api('/api/media', { kind: 'scene2d', subject: `a city skyline far in the background with an empty plot of flat ground in the middle (no building in the middle)` })
    .then(async (r) => { bg = r.url ? await load(r.url) : null; s3.done(); }).catch(() => { bg = null; s3.fail(); });
  try {
    const d = await api('/api/generate', { prompt: `${t}, a building standing on flat ground, front view, the whole building visible, made of distinct structural parts (foundation, walls, floors, columns, roof), clean vector illustration, no background, no text`, subject: t });
    s1.done();
    const s2 = step('Joining its parts with breakable joints');
    build = await piecesFrom(d.svg, { cx: CX, ground: GROUND, maxH: MAXH, maxW: MAXW, crackAt: 0.14, crackSize: 0.08, maxCracks: 4, maxPieces: 45 });
    s2.done(`${build.pieces.length} parts · ${build.contacts.length} joints`);
  } catch (e) {
    s1.fail(); $('loadTitle').textContent = `Couldn't draw that: ${e.message}`;
    setTimeout(() => { $('load').classList.add('hidden'); $('home').classList.remove('hidden'); }, 2500);
    return;
  }
  await Promise.race([bgJob, new Promise((r) => setTimeout(r, 25000))]);
  $('load').classList.add('hidden'); $('bar').classList.remove('hidden'); $('tools').classList.remove('hidden');
  $('what').textContent = `🏢 ${t}`;
  setLevel(0);
}
function setLevel(n) {
  level = n; reinf = []; mag = LEVELS[n];
  $('mag').value = mag; $('magv').textContent = mag.toFixed(1); magTip();
  makeWorld(); hud();
  toast(`Level ${n + 1}: make it survive a magnitude ${mag} earthquake`);
}
const spent = () => reinf.reduce((a, r) => a + COST[r.type], 0);
function hud() {
  $('level').textContent = `Level ${level + 1}/${LEVELS.length} · survive M${LEVELS[level]}`;
  $('budget').textContent = `${BUDGET - spent()} / ${BUDGET}`;
  $('test').disabled = phase !== 'design';
  $('test').textContent = phase !== 'design' && phase !== 'done' ? '🌋 Shaking…' : `🌋 Test magnitude ${mag.toFixed(1)}`;
}

// The world: pieces (slightly shrunk so glued neighbors don't fight), glue joints, foundations, and your reinforcements.
function makeWorld() {
  engine = Engine.create({ enableSleeping: false, positionIterations: 14, velocityIterations: 12, constraintIterations: 12 });
  ground = Bodies.rectangle(WW / 2, GROUND + 60, WW * 3, 120, { isStatic: true, friction: 1, label: 'ground' });
  ground.home = { ...ground.position };
  Composite.add(engine.world, ground);
  pieces = []; joints = []; firstBreak = null; bits = []; floats = [];
  for (const p of build.pieces) {
    const c = Vertices.centre(p.verts), k = Math.max(0.86, 1 - 3 / Math.min(p.w, p.h));
    const verts = p.verts.map((v) => ({ x: c.x + (v.x - c.x) * k, y: c.y + (v.y - c.y) * k }));
    let body = null;
    try { body = Bodies.fromVertices(0, 0, [verts], { friction: 0.8, restitution: 0.02, density: 0.002 }, true, 0.01, 6); } catch {}
    if (!body || !isFinite(body.position.x)) { pieces.push(null); continue; }
    Body.setPosition(body, c);
    Composite.add(engine.world, body);
    pieces.push({ ...p, body, ox: p.minX - c.x, oy: p.minY - c.y, start: { ...c }, hue: (pieces.length * 47) % 360 });
  }
  const rel = (b, p) => ({ x: p.x - b.position.x, y: p.y - b.position.y });
  const glue = (A, B, p, strength, kind, a, b) => {
    const c = Constraint.create({ bodyA: A, bodyB: B, pointA: rel(A, p), pointB: rel(B, p), length: 0, stiffness: 1, damping: 0.1, render: { visible: false } });
    Composite.add(engine.world, c);
    joints.push({ c, T: strength, kind, a, b, at: { ...p }, stress: 0, base: 0 });
  };
  const strength = (len) => 1.6 + Math.sqrt(len) * 0.55;
  for (const j of build.contacts) {
    const A = pieces[j.a]?.body, B = pieces[j.b]?.body;
    if (!A || !B) continue;
    for (const p of uniq(j.pts)) glue(A, B, p, strength(j.len), 'part', j.a, j.b);
  }
  const anchored = new Set(reinf.filter((r) => r.type === 'anchor').map((r) => r.piece));
  for (const f of build.foundations) {
    const B = pieces[f.a]?.body;
    if (!B) continue;
    const boost = anchored.has(f.a) ? 3 : 1;
    for (const p of uniq(f.pts)) glue(ground, B, p, strength(f.len) * 1.3 * boost, 'ground', f.a, -1);
  }
  // Braces: a steel member pinned between two points, as stiff as a real one and much stronger than glue.
  for (const r of reinf) {
    if (r.type !== 'brace') continue;
    const A = bodyAt(r.p1), B = bodyAt(r.p2);
    if (!A || !B || A === B) continue;
    const c = Constraint.create({ bodyA: A, bodyB: B, pointA: rel(A, r.p1), pointB: rel(B, r.p2), length: Math.hypot(r.p2.x - r.p1.x, r.p2.y - r.p1.y), stiffness: 0.95, damping: 0.1 });
    Composite.add(engine.world, c);
    joints.push({ c, T: 26, kind: 'brace', a: -2, b: -2, at: { ...r.p1 }, stress: 0, brace: r });
  }
  phase = 'design';
  T = 0;
}
const uniq = (pts) => (Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) < 6 ? [pts[0]] : pts);
function bodyAt(p) {
  if (p.y >= GROUND - 4) return ground;
  const bodies = pieces.filter(Boolean).map((q) => q.body);
  const hit = Query.point(bodies, p)[0];
  if (hit) return hit.parent || hit;
  // Forgiving: the nearest piece within 24px.
  let best = null, bd = 24;
  for (const q of pieces) if (q) { const d = Math.hypot(q.body.position.x - p.x, q.body.position.y - p.y) - Math.min(q.w, q.h) / 2; if (d < bd) { bd = d; best = q.body; } }
  return best;
}
const pieceOf = (body) => pieces.find((q) => q && q.body === body);
const nameOf = (i) => (i === -1 ? 'the ground' : `the ${pieces[i]?.name || 'part'}`);

// ---------- Test ----------
function test() {
  if (phase !== 'design') return;
  // Settle under gravity first (joints can't break yet); stress is then measured relative to that resting state.
  phase = 'settle0'; T = 0; firstBreak = null;
  hud();
}
function quakeOffset(t) {
  const A = 1.4 * Math.pow(1.62, mag - 4), env = t < 1 ? t : t < 5 ? 1 : Math.max(0, 1 - (t - 5) / 2), f = 2.1;
  return { x: A * env * Math.sin(2 * Math.PI * f * t) + A * 0.4 * env * Math.sin(2 * Math.PI * f * 1.7 * t + 1), y: A * 0.25 * env * Math.sin(2 * Math.PI * f * 1.3 * t), env };
}
function standing() {
  let tot = 0, ok = 0;
  for (const q of pieces) if (q) { tot += q.area; const b = q.body; if (Math.hypot(b.position.x - q.start.x, b.position.y - q.start.y) < 26 && Math.abs(b.angle) < 0.25) ok += q.area; }
  return tot ? Math.round((ok / tot) * 100) : 0;
}
function stepWorld(dt) {
  if (phase === 'settle0') {
    T += dt; Engine.update(engine, 1000 / 60);
    if (T > 0.6) { for (const j of joints) { const a = Constraint.pointAWorld(j.c), b = Constraint.pointBWorld(j.c); j.base = Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - j.c.length); } phase = 'test'; T = 0; startRumble(); hud(); }
    return;
  }
  if (phase !== 'test' && phase !== 'settle') return;
  T += dt;
  const o = phase === 'test' ? quakeOffset(T) : { x: 0, y: 0, env: 0 };
  const prev = { ...ground.position };
  Body.setPosition(ground, { x: ground.home.x + o.x, y: ground.home.y + o.y });
  Body.setVelocity(ground, { x: ground.position.x - prev.x, y: ground.position.y - prev.y });
  if (rumble) rumble.g.gain.value = 0.9 * o.env * Math.min(1, (mag - 3) / 5);
  shake = o.env * Math.min(1, (mag - 3) / 5);
  Engine.update(engine, 1000 / 60);
  // Joints break when stretched past their strength (longer shared edges hold more).
  for (const j of joints) {
    if (j.broken) continue;
    const a = Constraint.pointAWorld(j.c), b = Constraint.pointBWorld(j.c);
    const stretch = Math.max(0, Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - j.c.length) - j.base);
    j.stress = Math.min(1, stretch / j.T);
    if (stretch > j.T) {
      j.broken = T; Composite.remove(engine.world, j.c);
      crack(j.kind === 'brace' ? 0.9 : 0.5);
      dust(a.x, a.y, 10);
      if (!firstBreak && j.kind !== 'brace') {
        firstBreak = j;
        floats.push({ text: j.kind === 'ground' ? `💥 ${nameOf(j.a)} tore off its foundation` : pieces[j.a]?.name === pieces[j.b]?.name ? `💥 ${nameOf(j.a)} cracked` : `💥 ${nameOf(j.a)} broke from ${nameOf(j.b)}`, x: a.x, y: a.y - 30, t: 0 });
      }
    }
  }
  if (phase === 'test' && T > 7) { phase = 'settle'; stopRumble(); }
  if (phase === 'settle' && T > 9) { phase = 'done'; verdict(); }
}
function dust(x, y, n) { for (let i = 0; i < n && bits.length < 300; i++) { const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * 4; bits.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 1, t: 0, life: 0.6 + Math.random() * 0.6, r: 2 + Math.random() * 4 }); } }

// Centre of gravity (area-weighted) and the base it stands on: the core of building stability.
function cogAndBase() {
  let A = 0, x = 0, y = 0;
  for (const q of pieces) if (q) { A += q.area; x += q.body.position.x * q.area; y += q.body.position.y * q.area; }
  const feet = build.foundations.flatMap((f) => f.pts.map((p) => p.x));
  return { x: x / A, y: y / A, b0: Math.min(...feet), b1: Math.max(...feet) };
}

function verdict() {
  const pc = standing(), passed = pc >= 85 && mag >= LEVELS[level];
  const { y, b0, b1 } = cogAndBase();
  const box = $('result'); box.replaceChildren();
  const h2 = document.createElement('h2');
  h2.textContent = pc >= 85 ? `✅ It survived magnitude ${mag.toFixed(1)}!` : `💥 It collapsed: ${pc}% still standing`;
  box.append(h2);
  const facts = document.createElement('div');
  const hM = ((GROUND - y) / PX_PER_M).toFixed(1), bM = ((b1 - b0) / PX_PER_M).toFixed(1);
  if (pc < 85 && firstBreak) {
    const why = document.createElement('div'); why.className = 'why';
    const j = firstBreak, a = nameOf(j.a), b = nameOf(j.b), high = (GROUND - j.at.y) > MAXH * 0.55;
    const tip = j.kind === 'ground'
      ? ['The first thing to fail was where ', [a], ' meets the ground. Bolt it down with a ⚓ ', ['foundation anchor'], ', or run a diagonal 🔩 brace from the ground up to it.']
      : high
        ? ['It failed high up, where ', [a], ' meets ', [b], '. Tall parts sway the most at the top. A diagonal 🔩 ', ['brace'], " from lower down makes a triangle, and triangles can't change shape."]
        : ['The weakest link was the joint between ', [a], ' and ', [b], '. Tie them together with a 🔩 ', ['brace'], ' across that joint.'];
    rich(why, ['First failure:'], ' ', ...tip);
    box.append(why);
  }
  facts.className = 'fact';
  rich(facts, ['Physics:'], ' its centre of gravity sits ', [`${hM} m`], ' up over a base ', [`${bM} m`], ` wide. Earthquakes push the ground sideways; the higher the mass and the narrower the base, the bigger the sway. Engineers lower the mass, widen the base and add diagonal bracing.`);
  box.append(facts);
  const btns = document.createElement('div'); btns.className = 'btns';
  const mk = (label, fn, pri) => { const b = document.createElement('button'); b.textContent = label; if (pri) b.className = 'pri'; b.onclick = () => { box.classList.add('hidden'); fn(); }; btns.append(b); };
  if (passed && level < LEVELS.length - 1) mk(`Next: magnitude ${LEVELS[level + 1]} →`, () => setLevel(level + 1), true);
  else if (passed) mk('🏆 Earthquake engineer! Build something new', () => $('home').classList.remove('hidden'), true);
  mk(pc >= 85 ? '↺ Test again' : '🔧 Reset & reinforce', () => { makeWorld(); hud(); }, !passed);
  mk('✨ New building', () => $('home').classList.remove('hidden'));
  box.append(btns);
  box.classList.remove('hidden');
  hud();
}

// ---------- Input (design phase) ----------
const cv = $('c'), g = cv.getContext('2d');
const toWorld = (e) => { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * WW, y: ((e.clientY - r.top) / r.height) * WH }; };
cv.addEventListener('pointerdown', (e) => {
  if (phase !== 'design') return;
  const p = toWorld(e);
  if (tool === 'anchor') {
    const b = bodyAt(p), q = b && b !== ground && pieces.indexOf(pieceOf(b));
    if (q == null || q < 0 || !build.foundations.some((f) => f.a === q)) return toast('Anchors go on a part that stands on the ground');
    if (reinf.some((r) => r.type === 'anchor' && r.piece === q)) return toast('Already anchored');
    if (spent() + COST.anchor > BUDGET) return toast('Out of budget: undo something first');
    reinf.push({ type: 'anchor', piece: q }); makeWorld(); hud(); toast(`⚓ ${nameOf(q)} bolted down`);
    return;
  }
  drag = { p1: p, p2: p }; cv.setPointerCapture(e.pointerId);
});
cv.addEventListener('pointermove', (e) => { if (drag) drag.p2 = toWorld(e); });
cv.addEventListener('pointerup', () => {
  if (!drag) return;
  const { p1, p2 } = drag; drag = null;
  if (Math.hypot(p2.x - p1.x, p2.y - p1.y) < 40) return;
  const A = bodyAt(p1), B = bodyAt(p2);
  if (!A || !B) return toast('Both ends of a brace must be on the building or the ground');
  if (A === B) return toast('Span a brace across two different parts');
  if (spent() + COST.brace > BUDGET) return toast('Out of budget: undo something first');
  reinf.push({ type: 'brace', p1, p2 }); makeWorld(); hud();
});

// ---------- Render ----------
let scale = 1, dpr = 1;
function resize() {
  dpr = Math.min(devicePixelRatio || 1, 2);
  scale = Math.min(innerWidth / WW, innerHeight / WH);
  cv.style.width = `${WW * scale}px`; cv.style.height = `${WH * scale}px`;
  cv.width = Math.round(WW * scale * dpr); cv.height = Math.round(WH * scale * dpr);
}
addEventListener('resize', resize); resize();

function beam(p1, p2, broken) {
  g.lineCap = 'round';
  g.strokeStyle = broken ? '#7a2a2a' : '#2b2f36'; g.lineWidth = 12; g.beginPath(); g.moveTo(p1.x, p1.y); g.lineTo(p2.x, p2.y); g.stroke();
  g.strokeStyle = broken ? '#c0504d' : '#8b95a5'; g.lineWidth = 5; g.beginPath(); g.moveTo(p1.x, p1.y); g.lineTo(p2.x, p2.y); g.stroke();
  for (const p of [p1, p2]) { g.fillStyle = '#ffd43b'; g.beginPath(); g.arc(p.x, p.y, 7, 0, Math.PI * 2); g.fill(); g.fillStyle = '#5a4a12'; g.beginPath(); g.arc(p.x, p.y, 3, 0, Math.PI * 2); g.fill(); }
}

function render() {
  g.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
  const sx = shake * (Math.random() - 0.5) * 10, sy = shake * (Math.random() - 0.5) * 6;
  g.translate(sx, sy);
  if (bg) { const k = Math.max(WW / bg.width, (GROUND + 40) / bg.height); g.drawImage(bg, (WW - bg.width * k) / 2, GROUND + 40 - bg.height * k, bg.width * k, bg.height * k); }
  else { const gr = g.createLinearGradient(0, 0, 0, GROUND); gr.addColorStop(0, '#8ec5ff'); gr.addColorStop(1, '#e6f3ff'); g.fillStyle = gr; g.fillRect(0, 0, WW, GROUND); }
  const gx = ground ? ground.position.x - ground.home.x : 0, gy = ground ? ground.position.y - ground.home.y : 0;
  g.fillStyle = '#6b5a45'; g.fillRect(-40 + gx, GROUND + gy, WW + 80, WH - GROUND + 40);
  g.fillStyle = '#8a7558'; g.fillRect(-40 + gx, GROUND + gy, WW + 80, 8);
  if (!engine) return;
  for (const q of pieces) {
    if (!q) continue;
    const b = q.body;
    g.save(); g.translate(b.position.x, b.position.y); g.rotate(b.angle); g.drawImage(q.tex, q.ox, q.oy, q.w, q.h); g.restore();
    if (xray) {
      g.strokeStyle = `hsl(${q.hue} 90% 60%)`; g.lineWidth = 2;
      for (const part of b.parts.length > 1 ? b.parts.slice(1) : [b]) { g.beginPath(); part.vertices.forEach((v, i) => (i ? g.lineTo(v.x, v.y) : g.moveTo(v.x, v.y))); g.closePath(); g.stroke(); }
      if (q.area > 1500) { g.font = '700 13px "Bricolage Grotesque", sans-serif'; g.textAlign = 'center'; const w = g.measureText(q.name).width + 10; g.fillStyle = '#000b'; g.fillRect(b.position.x - w / 2, b.position.y - 9, w, 18); g.fillStyle = '#fff'; g.fillText(q.name, b.position.x, b.position.y + 4); }
    }
  }
  // Braces.
  for (const j of joints) if (j.kind === 'brace') beam(Constraint.pointAWorld(j.c), Constraint.pointBWorld(j.c), !!j.broken);
  // Joint stress: during a test (and in x-ray) every glue joint glows green → red as it's stretched.
  if (xray || phase === 'test' || phase === 'settle') {
    for (const j of joints) {
      if (j.kind === 'brace') continue;
      const a = j.broken ? j.at : Constraint.pointAWorld(j.c);
      if (j.broken) { if (phase !== 'design') { g.strokeStyle = '#ff3b3b'; g.lineWidth = 3; g.beginPath(); g.moveTo(a.x - 6, a.y - 6); g.lineTo(a.x + 6, a.y + 6); g.moveTo(a.x + 6, a.y - 6); g.lineTo(a.x - 6, a.y + 6); g.stroke(); } continue; }
      g.fillStyle = `hsl(${120 - 120 * j.stress} 90% 50%)`; g.beginPath(); g.arc(a.x, a.y, 4 + j.stress * 4, 0, Math.PI * 2); g.fill();
    }
  }
  // Centre of gravity over the base.
  if (showCog && build) {
    const { x, y, b0, b1 } = cogAndBase(), inside = x > b0 && x < b1;
    g.strokeStyle = '#22c55e'; g.lineWidth = 6; g.beginPath(); g.moveTo(b0, GROUND + 14); g.lineTo(b1, GROUND + 14); g.stroke();
    g.setLineDash([8, 8]); g.strokeStyle = inside ? '#ffffffcc' : '#ff4d4d'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x, GROUND + 14); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#111'; g.beginPath(); g.arc(x, y, 13, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#ffd43b'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); g.moveTo(x - 11, y); g.lineTo(x + 11, y); g.moveTo(x, y - 11); g.lineTo(x, y + 11); g.stroke();
  }
  // Brace being drawn.
  if (drag) {
    const ok = bodyAt(drag.p1) && bodyAt(drag.p2) && bodyAt(drag.p1) !== bodyAt(drag.p2);
    g.globalAlpha = 0.85; beam(drag.p1, drag.p2, !ok); g.globalAlpha = 1;
    g.font = '800 18px "Bricolage Grotesque", sans-serif'; g.textAlign = 'center'; g.fillStyle = '#fff'; g.strokeStyle = '#000b'; g.lineWidth = 5;
    const m = { x: (drag.p1.x + drag.p2.x) / 2, y: (drag.p1.y + drag.p2.y) / 2 - 16 }, t = `${(Math.hypot(drag.p2.x - drag.p1.x, drag.p2.y - drag.p1.y) / PX_PER_M).toFixed(1)} m brace · cost ${COST.brace}`;
    g.strokeText(t, m.x, m.y); g.fillText(t, m.x, m.y);
  }
  // Seismograph.
  if (phase === 'test' || phase === 'settle') {
    g.fillStyle = '#000b'; g.fillRect(WW / 2 - 210, 70, 420, 80);
    g.strokeStyle = '#ff6b6b'; g.lineWidth = 2; g.beginPath();
    for (let i = 0; i < 200; i++) { const t = T - (200 - i) / 60; const o = t > 0 && t < 7 ? quakeOffset(t).x : 0; const x = WW / 2 - 200 + i * 2, y = 115 + o * 1.4; i ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
    g.font = '800 22px "Bricolage Grotesque", sans-serif'; g.textAlign = 'left'; g.fillStyle = '#fff'; g.fillText(`M ${mag.toFixed(1)}`, WW / 2 - 200, 95);
    g.textAlign = 'right'; g.fillText(`${standing()}% standing`, WW / 2 + 200, 95);
  }
  g.fillStyle = '#e8e2d4';
  for (const b of bits) { g.globalAlpha = 1 - b.t / b.life; g.beginPath(); g.arc(b.x, b.y, b.r, 0, Math.PI * 2); g.fill(); }
  g.globalAlpha = 1;
  for (const f of floats) {
    g.globalAlpha = Math.max(0, 1 - f.t / 3);
    g.font = '800 26px "Bricolage Grotesque", sans-serif'; g.textAlign = 'center'; g.lineWidth = 6; g.strokeStyle = '#000c';
    g.strokeText(f.text, f.x, f.y - f.t * 20); g.fillStyle = '#ffd43b'; g.fillText(f.text, f.x, f.y - f.t * 20);
  }
  g.globalAlpha = 1;
  if (phase === 'design' && !reinf.length) {
    g.font = '800 22px "Bricolage Grotesque", sans-serif'; g.textAlign = 'center'; g.fillStyle = '#fff'; g.strokeStyle = '#000b'; g.lineWidth = 6;
    const t = 'Test it first, or drag a 🔩 brace across the building'; g.strokeText(t, CX, 60); g.fillText(t, CX, 60);
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  stepWorld(1 / 60);
  for (const b of bits) { b.t += dt; b.vy += 0.15; b.x += b.vx; b.y += b.vy; }
  bits = bits.filter((b) => b.t < b.life);
  for (const f of floats) f.t += dt;
  floats = floats.filter((f) => f.t < 3);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.__quake = () => ({ engine, pieces, joints, build, phase, reinf, mag, standing: standing(), firstBreak, setMag: (m) => { mag = m; }, test, makeWorld, addBrace: (p1, p2) => { reinf.push({ type: 'brace', p1, p2 }); makeWorld(); hud(); } });
