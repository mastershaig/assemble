// Smash Anything: type a thing, F13 draws it as named vector parts, every part becomes a Matter.js body,
// and a slingshot knocks it apart. Gravity can be Earth, Moon, Mars or Jupiter (the arc and the fall change).
/* global Matter, decomp */
import { parseSvg } from './rig.js';
import { piecesFrom, raster } from './parts.js';
// Text with bold segments, built as DOM nodes (no HTML parsing): rich(node, 'plain', ['bold'], 'plain').
const rich = (node, ...segs) => { node.replaceChildren(...segs.map((s) => (Array.isArray(s) ? Object.assign(document.createElement('b'), { textContent: s[0] }) : s))); return node; };

const { Engine, Bodies, Body, Composite, Vertices, Sleeping, Events, Common, Bounds } = Matter;
Common.setDecomp(decomp);

const $ = (id) => document.getElementById(id);
const WW = 1600, WH = 900, GROUND = 820, SLING = { x: 260, y: 640 }, MAXPULL = 170, K = 0.12, PX_PER_M = 50;
const STRUCT_X = 1130, STRUCT_H = 540, STRUCT_W = 720;
const PLANETS = {
  earth: { name: 'Earth', icon: '🌍', g: 9.8, sky: ['#7cc4ff', '#dff1ff'], ground: '#5b8c3a', top: '#7cc94a' },
  moon: { name: 'Moon', icon: '🌙', g: 1.62, sky: ['#05060d', '#1a1d2e'], ground: '#8d8f99', top: '#b9bbc4', stars: true },
  mars: { name: 'Mars', icon: '🔴', g: 3.71, sky: ['#c7663a', '#f1b58a'], ground: '#a4442a', top: '#c8603c' },
  jupiter: { name: 'Jupiter', icon: '🟠', g: 24.8, sky: ['#6b3f1d', '#d9a066'], ground: '#7a5230', top: '#a0703f' },
};
const AMMO = {
  cannonball: { label: '⚫ Cannonball', prompt: 'a heavy black iron cannonball, round, simple' },
  watermelon: { label: '🍉 Watermelon', prompt: 'a whole round watermelon' },
  bird: { label: '🐦 Angry bird', prompt: 'an angry round red bird, side view, facing right' },
  meteor: { label: '☄️ Meteor', prompt: 'a flaming round meteor rock' },
};
const CHIPS = ['a medieval castle', 'the Eiffel Tower', 'a pirate ship', 'a giant robot', 'a wedding cake', 'a skyscraper', 'a dinosaur skeleton', 'a lighthouse', 'a gingerbread house', 'the Colosseum'];

let planet = 'earth', ammoKind = 'cannonball', thing = '';
let toastT = 0;
function toast(t, ms = 2400) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), ms); }
async function api(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error || `HTTP ${r.status}`);
  return d;
}
const load = (src) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });

// ---------- Sound ----------
let ac;
function sfx(kind, vol = 1) {
  ac ||= new AudioContext();
  const t = ac.currentTime;
  if (kind === 'crash' || kind === 'thud') {
    const len = kind === 'crash' ? 0.5 : 0.18, buf = ac.createBuffer(1, ac.sampleRate * len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, kind === 'crash' ? 2 : 4);
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = buf; f.type = 'lowpass'; f.frequency.value = kind === 'crash' ? 1800 : 600; g.gain.value = 0.35 * vol;
    s.connect(f).connect(g).connect(ac.destination); s.start(t);
    return;
  }
  const o = ac.createOscillator(), g = ac.createGain();
  const f = { launch: [520, 180], win: [523, 1046] }[kind] || [440, 440];
  o.type = 'triangle'; o.frequency.setValueAtTime(f[0], t); o.frequency.exponentialRampToValueAtTime(f[1], t + 0.25);
  g.gain.setValueAtTime(0.15 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.32);
}

// ---------- Home ----------
for (const c of CHIPS) $('chips').append(Object.assign(document.createElement('button'), { className: 'chip', type: 'button', textContent: c, onclick: () => start(c) }));
function segs(box, entries, get, set) {
  box.replaceChildren(...entries.map(([k, label]) => Object.assign(document.createElement('button'), { type: 'button', textContent: label, className: get() === k ? 'on' : '', onclick: () => { set(k); for (const b of box.children) b.classList.toggle('on', b.textContent === label); } })));
}
const planetEntries = Object.entries(PLANETS).map(([k, p]) => [k, `${p.icon} ${p.name}`]);
const renderGravity = () => { for (const box of [$('gravity'), $('gravity2')]) segs(box, planetEntries, () => planet, setPlanet); };
segs($('ammo'), Object.entries(AMMO).map(([k, a]) => [k, a.label]), () => ammoKind, (k) => (ammoKind = k));
renderGravity();
$('ask').onsubmit = (e) => { e.preventDefault(); const v = $('thing').value.trim(); if (v) start(v); };
$('logo').onclick = () => { $('home').classList.remove('hidden'); $('result').classList.add('hidden'); };
$('again').onclick = () => build && rebuild();
let xray = false;
$('xray').onclick = () => { xray = !xray; $('xray').classList.toggle('on', xray); };

function setPlanet(k) {
  planet = k;
  if (engine) engine.gravity.y = PLANETS[k].g / 9.8;
  renderGravity();
}

// ---------- F13 drawing → physics pieces ----------
function stepper() {
  $('steps').replaceChildren();
  return (label) => {
    const t0 = performance.now(), row = document.createElement('div');
    row.className = 'step'; row.append(document.createElement('i'), document.createElement('span'), document.createElement('small')); row.querySelector('span').textContent = label;
    $('steps').append(row);
    return { done: (n) => { row.classList.add('done'); row.querySelector('small').textContent = n ?? `${((performance.now() - t0) / 1000).toFixed(1)}s`; }, fail: () => row.classList.add('fail') };
  };
}

// ---------- World ----------
let engine = null, pieces = [], ammo = null, ammoImg = null, bg = null, build = null;
let shots = 4, flying = null, settleT = 0, pull = null, slow = 0, shake = 0, bestRange = 0, firstHit = false;
let bits = [], floats = [];

async function start(t) {
  thing = t;
  $('home').classList.add('hidden'); $('result').classList.add('hidden');
  $('load').classList.remove('hidden');
  $('loadTitle').textContent = `Drawing ${t}…`;
  const step = stepper();
  const s1 = step(`F13 Espresso draws ${t} in vector parts`);
  const s3 = step('Gemini paints the world');
  const bgJob = api('/api/media', { kind: 'scene2d', subject: `the open landscape around ${t} (do NOT draw ${t} itself or any building in the middle), flat empty ground` }).then(async (r) => { bg = r.url ? await load(r.url) : null; s3.done(); }).catch(() => { bg = null; s3.fail(); });
  const ammoJob = api('/api/generate', { prompt: AMMO[ammoKind].prompt, subject: AMMO[ammoKind].prompt }).then((d) => ammoTexture(d.svg)).catch(() => null);
  try {
    const d = await api('/api/generate', { prompt: `${t}, standing on flat ground, front view, the whole thing visible, made of many distinct parts, clean vector illustration, no background, no text`, subject: t });
    s1.done();
    const s2 = step('Cutting it into physics pieces');
    build = await piecesFrom(d.svg, { cx: STRUCT_X, ground: GROUND, maxH: STRUCT_H, maxW: STRUCT_W });
    s2.done(`${build.pieces.length} pieces from ${build.partCount} named parts`);
  } catch (e) {
    s1.fail();
    $('loadTitle').textContent = `Couldn't draw that: ${e.message}`;
    setTimeout(() => { $('load').classList.add('hidden'); $('home').classList.remove('hidden'); }, 2500);
    return;
  }
  ammoImg = await ammoJob;
  await Promise.race([bgJob, new Promise((r) => setTimeout(r, 25000))]);
  $('load').classList.add('hidden');
  $('bar').classList.remove('hidden');
  $('what').textContent = `🎯 ${t}`;
  rebuild();
}

async function ammoTexture(svgText) {
  const svg = parseSvg(svgText);
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-99999px;top:0;width:400px;height:400px;visibility:hidden';
  svg.setAttribute('width', 400); svg.setAttribute('height', 400);
  host.append(svg); document.body.append(host);
  try { const b = svg.getBBox(); svg.setAttribute('viewBox', [b.x, b.y, b.width, b.height].join(' ')); return (await raster(svg, 160, Math.round(160 * b.height / b.width))).canvas; } finally { host.remove(); }
}

function rebuild() {
  engine = Engine.create({ enableSleeping: true, positionIterations: 10, velocityIterations: 8 });
  engine.gravity.y = PLANETS[planet].g / 9.8;
  const ground = Bodies.rectangle(WW / 2, GROUND + 60, WW * 4, 120, { isStatic: true, friction: 1, label: 'ground' });
  Composite.add(engine.world, ground);
  pieces = [];
  for (const p of build.pieces) {
    const centre = Vertices.centre(p.verts);
    let body;
    try { body = Bodies.fromVertices(0, 0, [p.verts], { friction: 0.9, frictionStatic: 1.2, restitution: 0.04, density: 0.0015, slop: 0.03 }, true, 0.01, 6); } catch { body = null; }
    if (!body || !isFinite(body.position.x)) continue;
    Body.setPosition(body, centre);
    Sleeping.set(body, true);
    Composite.add(engine.world, body);
    pieces.push({ ...p, body, ox: p.minX - centre.x, oy: p.minY - centre.y, start: { x: centre.x, y: centre.y }, hue: (pieces.length * 47) % 360 });
  }
  shots = 4; flying = null; pull = null; bits = []; floats = []; bestRange = 0; firstHit = false; settleT = 0;
  Events.on(engine, 'collisionStart', onHit);
  newAmmo();
  hud();
}

function newAmmo() {
  ammo = Bodies.circle(SLING.x, SLING.y, 30, { density: 0.02, restitution: 0.25, friction: 0.6, frictionAir: 0, label: 'ammo' });
  Body.setStatic(ammo, true);
  Composite.add(engine.world, ammo);
}

function onHit(ev) {
  for (const pr of ev.pairs) {
    const a = pr.bodyA, b = pr.bodyB;
    const am = a.label === 'ammo' ? a : b.label === 'ammo' ? b : null;
    const other = am === a ? b : a;
    const piece = pieces.find((p) => p.body === other || p.body === other.parent);
    const sp = Math.hypot(pr.bodyA.velocity.x - pr.bodyB.velocity.x, pr.bodyA.velocity.y - pr.bodyB.velocity.y);
    if (am && piece && sp > 5) {
      if (!firstHit || sp > 12) { slow = 0.55; shake = 0.5; }
      firstHit = true;
      sfx('crash', Math.min(1, sp / 18));
      const c = pr.collision.supports[0] || am.position;
      dust(c.x, c.y, 26);
      floats.push({ text: `💥 ${piece.name}`, x: c.x, y: c.y - 40, t: 0 });
    } else if (piece && sp > 7 && Math.random() < 0.3) {
      sfx('thud', Math.min(0.6, sp / 25));
      const c = pr.collision.supports[0]; if (c) dust(c.x, c.y, 8);
    }
  }
}
function dust(x, y, n) { for (let i = 0; i < n && bits.length < 400; i++) { const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 7; bits.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2, t: 0, life: 0.5 + Math.random() * 0.6, r: 2 + Math.random() * 5 }); } }

function smashed() {
  let tot = 0, moved = 0;
  for (const p of pieces) {
    tot += p.area;
    const b = p.body;
    if (Math.hypot(b.position.x - p.start.x, b.position.y - p.start.y) > 22 || Math.abs(b.angle) > 0.3 || b.position.y > WH + 100) moved += p.area;
  }
  return tot ? Math.round((moved / tot) * 100) : 0;
}
function hud() {
  $('shots').textContent = `${AMMO[ammoKind].label.split(' ')[0]} ${'●'.repeat(shots)}${'○'.repeat(4 - shots)}`;
  const pc = smashed();
  $('pct').textContent = `${pc}%`; $('meter').firstChild.style.width = `${pc}%`;
}

function launch() {
  const v = { x: (SLING.x - pull.x) * K, y: (SLING.y - pull.y) * K };
  Body.setStatic(ammo, false);
  Sleeping.set(ammo, false); // a body resting in the sling falls asleep; wake it or it ignores the launch
  Body.setPosition(ammo, pull);
  Body.setVelocity(ammo, v);
  flying = { body: ammo, x0: pull.x, t: 0 };
  ammo = null; pull = null; shots--; settleT = 0;
  sfx('launch'); hud();
}

// Trajectory under the current planet's gravity (same integration Matter uses, no air).
function predict(p, v, steps = 110) {
  const g = engine.gravity.y * engine.gravity.scale * (1000 / 60) ** 2;
  const out = []; let x = p.x, y = p.y, vx = v.x, vy = v.y;
  for (let i = 0; i < steps; i++) { vy += g; x += vx; y += vy; if (i % 3 === 0) out.push([x, y]); if (y > GROUND || x > WW + 50) break; }
  return out;
}

// ---------- Loop ----------
const cv = $('c'), g = cv.getContext('2d');
let scale = 1, offX = 0, offY = 0, dpr = 1;
function resize() {
  dpr = Math.min(devicePixelRatio || 1, 2);
  const w = innerWidth, h = innerHeight;
  scale = Math.min(w / WW, h / WH);
  cv.style.width = `${WW * scale}px`; cv.style.height = `${WH * scale}px`;
  cv.width = Math.round(WW * scale * dpr); cv.height = Math.round(WH * scale * dpr);
}
addEventListener('resize', resize); resize();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (engine) {
    engine.timing.timeScale = slow > 0 ? 0.3 : 1;
    slow = Math.max(0, slow - dt); shake = Math.max(0, shake - dt);
    Engine.update(engine, 1000 / 60);
    // Collapse spreads: a moving piece wakes sleeping neighbors it touches.
    for (const p of pieces) {
      if (p.body.isSleeping || p.body.speed < 1.5) continue;
      for (const q of pieces) if (q.body.isSleeping && Bounds.overlaps(p.body.bounds, { min: { x: q.body.bounds.min.x - 4, y: q.body.bounds.min.y - 4 }, max: { x: q.body.bounds.max.x + 4, y: q.body.bounds.max.y + 4 } })) Sleeping.set(q.body, false);
    }
    if (flying) {
      flying.t += dt;
      const b = flying.body;
      bestRange = Math.max(bestRange, (b.position.x - SLING.x) / PX_PER_M);
      if ((b.speed < 0.4 && flying.t > 1) || b.position.x > WW + 200 || b.position.x < -200 || flying.t > 7) {
        settleT += dt;
        if (settleT > 1.2 || b.position.x > WW + 200) { Composite.remove(engine.world, b); flying = null; if (shots > 0) newAmmo(); else setTimeout(result, 1500); }
      }
    }
    for (const b of bits) { b.t += dt; b.vy += 0.25; b.x += b.vx; b.y += b.vy; }
    bits = bits.filter((b) => b.t < b.life);
    for (const f of floats) f.t += dt;
    floats = floats.filter((f) => f.t < 1.3);
    if (Math.random() < 0.1) hud();
    render();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function render() {
  const P = PLANETS[planet];
  g.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
  const sx = shake > 0 ? (Math.random() - 0.5) * 18 * shake : 0, sy = shake > 0 ? (Math.random() - 0.5) * 12 * shake : 0;
  g.translate(sx, sy);
  // Sky: Gemini's painted world on Earth, generated skies elsewhere (the planet you pick is visible at a glance).
  if (planet === 'earth' && bg) {
    const k = Math.max(WW / bg.width, (GROUND + 40) / bg.height);
    g.drawImage(bg, (WW - bg.width * k) / 2, GROUND + 40 - bg.height * k, bg.width * k, bg.height * k);
  } else {
    const gr = g.createLinearGradient(0, 0, 0, GROUND); gr.addColorStop(0, P.sky[0]); gr.addColorStop(1, P.sky[1]);
    g.fillStyle = gr; g.fillRect(-20, -20, WW + 40, GROUND + 40);
    if (P.stars) { g.fillStyle = '#fff'; for (let i = 0; i < 120; i++) { const x = (i * 137.5) % WW, y = (i * 71.3) % (GROUND - 100); g.globalAlpha = 0.3 + ((i * 13) % 7) / 10; g.fillRect(x, y, 2, 2); } g.globalAlpha = 1; g.fillStyle = '#3b82f6'; g.beginPath(); g.arc(1380, 150, 60, 0, Math.PI * 2); g.fill(); g.fillStyle = '#22c55e'; g.beginPath(); g.arc(1365, 140, 24, 0, Math.PI * 2); g.fill(); }
    if (planet === 'jupiter') { g.fillStyle = '#00000022'; for (let i = 0; i < 6; i++) g.fillRect(0, 60 + i * 110, WW, 30); }
  }
  g.fillStyle = P.ground; g.fillRect(-20, GROUND, WW + 40, WH - GROUND + 20);
  g.fillStyle = P.top; g.fillRect(-20, GROUND, WW + 40, 10);
  // Slingshot (back post).
  g.strokeStyle = '#5b3a1e'; g.lineWidth = 16; g.lineCap = 'round';
  g.beginPath(); g.moveTo(SLING.x - 18, GROUND); g.lineTo(SLING.x - 10, SLING.y + 70); g.lineTo(SLING.x - 34, SLING.y - 10); g.stroke();
  // Pieces.
  for (const p of pieces) {
    const b = p.body;
    g.save(); g.translate(b.position.x, b.position.y); g.rotate(b.angle);
    g.drawImage(p.tex, p.ox, p.oy, p.w, p.h);
    g.restore();
    if (xray) {
      g.strokeStyle = `hsl(${p.hue} 90% 60%)`; g.lineWidth = 2.5;
      for (const part of b.parts.length > 1 ? b.parts.slice(1) : [b]) { g.beginPath(); part.vertices.forEach((v, i) => (i ? g.lineTo(v.x, v.y) : g.moveTo(v.x, v.y))); g.closePath(); g.stroke(); }
      if (p.area > 900) { g.font = '700 13px "Bricolage Grotesque", sans-serif'; g.textAlign = 'center'; g.fillStyle = '#000b'; const w = g.measureText(p.name).width + 10; g.fillRect(b.position.x - w / 2, b.position.y - 9, w, 18); g.fillStyle = '#fff'; g.fillText(p.name, b.position.x, b.position.y + 4); }
    }
  }
  // Ammo (resting in the sling, being pulled, or flying).
  const drawAmmo = (pos, ang = 0) => {
    g.save(); g.translate(pos.x, pos.y); g.rotate(ang);
    if (ammoImg) { const r = 34, k = Math.max(ammoImg.width, ammoImg.height); g.drawImage(ammoImg, -r * ammoImg.width / k, -r * ammoImg.height / k, 2 * r * ammoImg.width / k, 2 * r * ammoImg.height / k); }
    else { g.fillStyle = '#222'; g.beginPath(); g.arc(0, 0, 30, 0, Math.PI * 2); g.fill(); }
    g.restore();
  };
  if (ammo) {
    const pos = pull || SLING;
    g.strokeStyle = '#3a210f'; g.lineWidth = 7;
    g.beginPath(); g.moveTo(SLING.x - 34, SLING.y - 10); g.lineTo(pos.x, pos.y); g.stroke();
    if (pull) {
      const v = { x: (SLING.x - pull.x) * K, y: (SLING.y - pull.y) * K };
      g.fillStyle = '#ffffff';
      predict(pull, v).forEach(([x, y], i) => { g.globalAlpha = Math.max(0.15, 1 - i / 34); g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill(); });
      g.globalAlpha = 1;
      physicsLabel(v);
    }
    drawAmmo(pos);
    g.strokeStyle = '#3a210f'; g.lineWidth = 7;
    g.beginPath(); g.moveTo(SLING.x + 30, SLING.y - 10); g.lineTo(pos.x, pos.y); g.stroke();
  }
  if (flying) drawAmmo(flying.body.position, flying.body.angle);
  // Slingshot (front post).
  g.strokeStyle = '#7a4f2a'; g.lineWidth = 16;
  g.beginPath(); g.moveTo(SLING.x - 10, SLING.y + 70); g.lineTo(SLING.x + 30, SLING.y - 10); g.stroke();
  // Dust and labels.
  g.fillStyle = planet === 'mars' ? '#f3c6a5' : '#e8e2d4';
  for (const b of bits) { g.globalAlpha = 1 - b.t / b.life; g.beginPath(); g.arc(b.x, b.y, b.r, 0, Math.PI * 2); g.fill(); }
  g.globalAlpha = 1;
  for (const f of floats) {
    g.globalAlpha = Math.max(0, 1 - f.t / 1.3);
    g.font = '800 30px "Bricolage Grotesque", sans-serif'; g.textAlign = 'center';
    g.lineWidth = 6; g.strokeStyle = '#000c'; g.strokeText(f.text, f.x, f.y - f.t * 50);
    g.fillStyle = '#ffd43b'; g.fillText(f.text, f.x, f.y - f.t * 50);
  }
  g.globalAlpha = 1;
  if (ammo && !pull && shots === 4 && !firstHit) {
    g.font = '800 26px "Bricolage Grotesque", sans-serif'; g.textAlign = 'center'; g.fillStyle = '#fff'; g.strokeStyle = '#000b'; g.lineWidth = 6;
    const t = 'Pull back the slingshot and let go!'; g.strokeText(t, SLING.x + 120, SLING.y - 120); g.fillText(t, SLING.x + 120, SLING.y - 120);
  }
}

// Live physics readout next to the sling: what the kid is actually changing.
function physicsLabel(v) {
  const P = PLANETS[planet];
  const speed = Math.hypot(v.x, v.y) * 60 / PX_PER_M, ang = Math.atan2(-v.y, v.x) * 180 / Math.PI;
  const range = Math.max(0, (speed * speed * Math.sin(2 * ang * Math.PI / 180)) / P.g);
  const lines = [`angle ${Math.round(ang)}°   speed ${speed.toFixed(1)} m/s`, `gravity ${P.g} m/s² (${P.name})`, `flat-ground range ≈ ${range.toFixed(1)} m`];
  g.font = '700 18px "Bricolage Grotesque", sans-serif'; g.textAlign = 'left';
  const x = 40, y = 120;
  g.fillStyle = '#000b'; g.fillRect(x - 10, y - 26, 330, lines.length * 26 + 16);
  g.fillStyle = '#fff'; lines.forEach((l, i) => g.fillText(l, x, y + i * 26));
}

// ---------- Input ----------
const toWorld = (e) => { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * WW, y: ((e.clientY - r.top) / r.height) * WH }; };
cv.addEventListener('pointerdown', (e) => {
  if (!ammo || flying) return;
  const p = toWorld(e);
  if (Math.hypot(p.x - SLING.x, p.y - SLING.y) < 140) { pull = { ...SLING }; cv.setPointerCapture(e.pointerId); ac ||= new AudioContext(); }
});
cv.addEventListener('pointermove', (e) => {
  if (!pull) return;
  const p = toWorld(e), dx = p.x - SLING.x, dy = p.y - SLING.y, L = Math.hypot(dx, dy), k = L > MAXPULL ? MAXPULL / L : 1;
  pull = { x: SLING.x + dx * k, y: Math.min(GROUND - 34, SLING.y + dy * k) };
});
cv.addEventListener('pointerup', () => { if (pull && Math.hypot(pull.x - SLING.x, pull.y - SLING.y) > 25) launch(); else pull = null; });

// ---------- Result ----------
function result() {
  const pc = smashed(), P = PLANETS[planet];
  const stars = pc >= 85 ? 3 : pc >= 55 ? 2 : pc >= 25 ? 1 : 0;
  if (stars) sfx('win');
  const other = planet === 'moon' ? PLANETS.jupiter : PLANETS.moon;
  const ratio = P.g / other.g;
  const box = $('result');
  box.replaceChildren();
  const h2 = document.createElement('h2'); h2.textContent = `You smashed ${pc}% of ${thing}`;
  const st = document.createElement('div'); st.className = 'stars'; st.textContent = '⭐'.repeat(stars) + '☆'.repeat(3 - stars);
  const fact = document.createElement('div'); fact.className = 'fact';
  rich(fact, ['Physics:'], ' your longest shot flew ', [`${bestRange.toFixed(1)} m`], ` on ${P.name} (gravity ${P.g} m/s²). On ${other.name} gravity is ${other.g} m/s², so the very same throw would fly about `, [`${ratio.toFixed(1)}×`], ' as far: range = speed² × sin(2·angle) ÷ gravity.');
  const btns = document.createElement('div'); btns.className = 'btns';
  const mk = (label, fn, pri) => { const b = document.createElement('button'); b.textContent = label; if (pri) b.className = 'pri'; b.onclick = () => { box.classList.add('hidden'); fn(); }; btns.append(b); };
  mk(`${other.icon} Try it on ${other.name}`, () => { setPlanet(Object.keys(PLANETS).find((k) => PLANETS[k] === other)); rebuild(); }, true);
  mk('↺ Again', rebuild);
  mk('✨ Smash something new', () => $('home').classList.remove('hidden'));
  box.append(h2, st, fact, btns);
  box.classList.remove('hidden');
}

window.__smash = () => ({ engine, pieces, build, planet, shots });
