// Shatter — F13 draws it as vectors, we break it into its real parts, you rebuild it.
const { Engine, Bodies, Body, Composite } = Matter;
const NS = 'http://www.w3.org/2000/svg';
const $ = (id) => document.getElementById(id);
const stage = $('stage');

const PRESETS = ['the human heart', 'a bicycle', 'a plant cell', 'the solar system', 'a volcano cross-section', 'the human eye', 'a rocket', 'a flower', 'a house'];
const SHAPES = new Set(['path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'line', 'text', 'use', 'image']);
const SKIP = new Set(['defs', 'style', 'title', 'desc', 'metadata', 'clippath', 'mask', 'lineargradient', 'radialgradient', 'pattern', 'symbol', 'filter', 'script']);
const MAX_PIECES = 26;

let state = null;      // current puzzle
let partNames = {};    // F13 diagram.parts: svg id → human name
let engine = null;
let raf = 0;

// ---------- UI wiring ----------
for (const p of PRESETS) {
  const b = document.createElement('button');
  b.className = 'chip'; b.type = 'button'; b.textContent = p;
  b.onclick = () => { $('prompt').value = p; generate(p); };
  $('chips').append(b);
}
$('f').onsubmit = (e) => { e.preventDefault(); generate($('prompt').value.trim() || 'a rocket'); };
$('start').onclick = () => generate($('prompt').value.trim() || 'a rocket');
$('shatter').onclick = () => shatter();
$('again').onclick = () => generate(state.prompt, state.level + 1);
$('dl').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([state.svgText], { type: 'image/svg+xml' }));
  a.download = state.prompt.replace(/\W+/g, '-') + '.svg';
  a.click();
};

function show(card) {
  for (const id of ['intro', 'loading', 'ready', 'win']) $(id).classList.toggle('hidden', id !== card);
}

// ---------- Generate ----------
async function generate(prompt, level = 1) {
  show('loading');
  $('loadmsg').textContent = `F13 is drawing ${prompt}…`;
  $('go').disabled = true;
  try {
    const detail = level > 1 ? `, highly detailed with at least ${8 + level * 6} separate labeled parts` : '';
    const res = await fetch('/api/generate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: prompt + detail }),
    });
    const data = await res.json();
    if (!res.ok || !data.svg) throw new Error(data.error || 'No SVG returned');
    partNames = Object.fromEntries((data.diagram?.parts || []).map((p) => [p.id, p.name]));
    build(prompt, level, data.svg);
    $('badge').textContent = data.source === 'f13' ? `Drawn by F13 in ${(data.ms / 1000).toFixed(1)}s` : 'Demo drawing (no F13 key set)';
  } catch (e) {
    show('intro');
    $('intro').querySelector('p').textContent = 'Something went wrong: ' + e.message;
  } finally {
    $('go').disabled = false;
  }
}

// ---------- Parse the SVG into parts ----------
// Parse F13's SVG as XML and strip anything executable before it touches the page.
function sanitize(svgText) {
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.nodeName.toLowerCase() !== 'svg') throw new Error('Response was not an SVG');
  for (const bad of root.querySelectorAll('script, foreignObject, iframe')) bad.remove();
  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const a of [...el.attributes]) {
      if (/^on/i.test(a.name) || (/href$/i.test(a.name) && /^\s*javascript:/i.test(a.value))) el.removeAttribute(a.name);
    }
  }
  return document.importNode(root, true);
}

function cleanName(raw) {
  if (!raw) return null;
  const n = raw.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!/[a-z]{3}/i.test(n)) return null;
  if (/^(path|g|group|layer|shape|rect|circle|ellipse|polygon|polyline|line|svg|layer|object|element|piece)\s*\d*$/i.test(n)) return null;
  if (/^[a-z]{1,3}\s?\d+$/i.test(n)) return null;
  return n.charAt(0).toUpperCase() + n.slice(1);
}
const nameOf = (el) => cleanName(partNames[el.getAttribute('id')] || el.getAttribute('id') || el.getAttribute('data-name') || el.getAttribute('aria-label') || el.getAttribute('inkscape:label'));

function collect(node, out, flatten) {
  for (const c of node.children) {
    const tag = c.tagName.toLowerCase();
    if (SKIP.has(tag)) continue;
    if (tag === 'g' || tag === 'a' || tag === 'switch') {
      if (!flatten && nameOf(c)) out.push(c); else collect(c, out, flatten);
    } else if (SHAPES.has(tag)) out.push(c);
  }
  return out;
}

function inheritedName(el, root) {
  for (let n = el; n && n !== root; n = n.parentElement) { const nm = nameOf(n); if (nm) return nm; }
  return null;
}

function parse(svgText) {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-10000px;top:0;width:800px;height:800px;visibility:hidden';
  const root = sanitize(svgText);
  host.append(root);
  document.body.append(host);
  root.setAttribute('width', 800); root.setAttribute('height', 800);
  let vb = root.viewBox.baseVal;
  if (!vb || !vb.width) {
    const b = root.getBBox();
    root.setAttribute('viewBox', `${b.x} ${b.y} ${b.width} ${b.height}`);
    vb = root.viewBox.baseVal;
  }
  const view = { x: vb.x, y: vb.y, w: vb.width, h: vb.height };

  let els = collect(root, [], false);
  if (els.length < 4) els = collect(root, [], true);

  const rootInv = root.getScreenCTM().inverse();
  const parts = [];
  els.forEach((el, order) => {
    let bb;
    try { bb = el.getBBox(); } catch { return; }
    if (!bb.width && !bb.height) return;
    const full = rootInv.multiply(el.getScreenCTM());
    const parent = rootInv.multiply(el.parentNode.getScreenCTM());
    const pts = [[bb.x, bb.y], [bb.x + bb.width, bb.y], [bb.x, bb.y + bb.height], [bb.x + bb.width, bb.y + bb.height]]
      .map(([x, y]) => new DOMPoint(x, y).matrixTransform(full));
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const box = { x: Math.min(...xs), y: Math.min(...ys) };
    box.w = Math.max(...xs) - box.x; box.h = Math.max(...ys) - box.y;
    parts.push({
      order, box, area: box.w * box.h,
      name: inheritedName(el, root),
      matrix: `matrix(${parent.a} ${parent.b} ${parent.c} ${parent.d} ${parent.e} ${parent.f})`,
      markup: el.outerHTML, // only used to spot identical twins
      node: el.cloneNode(true),
      fill: getComputedStyle(el).fill,
    });
  });
  const defs = [...root.querySelectorAll('defs, style')].map((d) => d.cloneNode(true));
  host.remove();

  // Huge backdrops and dust stay fixed; the rest become movable parts.
  const vArea = view.w * view.h;
  for (const p of parts) p.fixed = p.area > vArea * 0.6;
  const movable = parts.filter((p) => !p.fixed).sort((a, b) => b.area - a.area);
  movable.forEach((p, i) => { if (i >= MAX_PIECES || p.area < vArea * 0.0008) p.fixed = true; });
  return { view, parts, defs };
}

// ---------- Build the board ----------
function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.append(e);
  return e;
}

function build(prompt, level, svgText) {
  cancelAnimationFrame(raf);
  const { view, parts, defs } = parse(svgText);
  const r = stage.getBoundingClientRect();
  const W = r.width, H = r.height;
  stage.setAttribute('viewBox', `0 0 ${W} ${H}`);
  stage.replaceChildren(...defs);

  const s = Math.min((W * 0.9) / view.w, (H * 0.6) / view.h);
  const ox = (W - view.w * s) / 2 - view.x * s;
  const oy = 20 - view.y * s;
  const art = `translate(${ox} ${oy}) scale(${s})`;

  const ghost = el('g', { opacity: 0.13, style: 'filter:grayscale(1) brightness(1.6)', transform: art }, stage);
  const base = el('g', {}, stage);
  const targetLayer = el('g', { opacity: 0.45, 'pointer-events': 'none' }, stage);
  const top = el('g', {}, stage);

  const pieces = [];
  for (const p of parts.sort((a, b) => a.order - b.order)) {
    el('g', { transform: p.matrix }, ghost).append(p.node.cloneNode(true));
    const g = el('g', { class: 'piece' }, p.fixed ? base : top);
    const inner = el('g', { transform: art }, g);
    el('g', { transform: p.matrix }, inner).append(p.node.cloneNode(true));
    const piece = {
      ...p, g,
      hx: ox + s * (p.box.x + p.box.w / 2), hy: oy + s * (p.box.y + p.box.h / 2),
      w: Math.max(p.box.w * s, 14), h: Math.max(p.box.h * s, 14),
      placed: p.fixed, body: null,
    };
    if (p.fixed) g.classList.add('placed');
    g.dataset.i = pieces.length;
    pieces.push(piece);
  }
  // Identical-looking parts (two wheels, two windows) are interchangeable.
  for (const p of pieces) p.sig = p.markup.replace(/\sid="[^"]*"/g, '').replace(/-?\d+(\.\d+)?/g, '#') + Math.round(p.w / 4) + 'x' + Math.round(p.h / 4);

  window.__shatter = state = { prompt, level, svgText, pieces, W, H, base, top, targetLayer, art, started: 0, done: false, found: new Set() };
  const movable = pieces.filter((p) => !p.fixed);
  const named = [...new Set(movable.map((p) => p.name).filter(Boolean))];
  state.names = named;
  renderParts();
  $('count').textContent = `0/${movable.length}`;
  $('time').textContent = '0.0';
  $('readyTitle').textContent = prompt.charAt(0).toUpperCase() + prompt.slice(1);
  $('readyMsg').textContent = `${movable.length} parts${named.length ? `, ${named.length} with names to discover` : ''}. Rebuild it as fast as you can.`;
  show('ready');
  for (const p of pieces) place(p, p.hx, p.hy, 0);
}

function renderParts() {
  const items = state.names.map((n) => Object.assign(document.createElement('li'), { className: state.found.has(n) ? 'got' : '', textContent: state.found.has(n) ? n : '???' }));
  $('parts').replaceChildren(...(items.length ? items : [Object.assign(document.createElement('li'), { textContent: 'Rebuild the picture!' })]));
}

function place(p, x, y, angle) {
  p.g.setAttribute('transform', `translate(${x} ${y}) rotate(${(angle * 180) / Math.PI}) translate(${-p.hx} ${-p.hy})`);
}

// ---------- Physics ----------
function shatter() {
  show(null);
  const { W, H, pieces } = state;
  engine = Engine.create({ gravity: { y: 1.1 } });
  const wall = { isStatic: true, friction: 0.8 };
  Composite.add(engine.world, [
    Bodies.rectangle(W / 2, H + 50, W * 3, 100, wall),
    Bodies.rectangle(-50, H / 2, 100, H * 4, wall),
    Bodies.rectangle(W + 50, H / 2, 100, H * 4, wall),
    Bodies.rectangle(W / 2, -260, W * 3, 100, wall),
  ]);
  const movable = pieces.filter((p) => !p.placed);
  const cx = movable.reduce((a, p) => a + p.hx, 0) / movable.length;
  const cy = movable.reduce((a, p) => a + p.hy, 0) / movable.length;
  for (const p of movable) {
    p.body = Bodies.rectangle(p.hx, p.hy, p.w, p.h, {
      restitution: 0.35, friction: 0.5, frictionAir: 0.012,
      chamfer: { radius: Math.min(6, p.w / 3, p.h / 3) }, density: 0.002,
    });
    const dx = p.hx - cx, dy = p.hy - cy, d = Math.hypot(dx, dy) || 1;
    const f = 7 + Math.random() * 9;
    Body.setVelocity(p.body, { x: (dx / d) * f + (Math.random() - 0.5) * 4, y: (dy / d) * f - 6 - Math.random() * 6 });
    Body.setAngularVelocity(p.body, (Math.random() - 0.5) * 0.5);
    Composite.add(engine.world, p.body);
  }
  boom();
  state.started = performance.now();
  tick();
}

function tick() {
  if (drag) {
    const b = drag.p.body;
    Body.setVelocity(b, { x: (ptr.x - drag.ox - b.position.x) * 0.45, y: (ptr.y - drag.oy - b.position.y) * 0.45 });
    Body.setAngularVelocity(b, -b.angle * 0.25);
  }
  Engine.update(engine, 1000 / 60);
  for (const p of state.pieces) if (p.body && !p.placed && !p.tween) place(p, p.body.position.x, p.body.position.y, p.body.angle);
  if (!state.done) $('time').textContent = ((performance.now() - state.started) / 1000).toFixed(1);
  raf = requestAnimationFrame(tick);
}

// ---------- Drag & snap ----------
let drag = null;
const ptr = { x: 0, y: 0 };
function toStage(e) { const r = stage.getBoundingClientRect(); ptr.x = e.clientX - r.left; ptr.y = e.clientY - r.top; }

stage.addEventListener('pointerdown', (e) => {
  const g = e.target.closest('.piece');
  if (!g || !state) return;
  const p = state.pieces[g.dataset.i];
  if (!p.body || p.placed || p.tween) return;
  toStage(e);
  stage.setPointerCapture(e.pointerId);
  drag = { p, ox: ptr.x - p.body.position.x, oy: ptr.y - p.body.position.y };
  g.classList.add('dragging');
  state.top.append(g);
  // Show where this part (or its twin) belongs.
  state.targetLayer.replaceChildren();
  for (const q of state.pieces) if (!q.placed && q.sig === p.sig) {
    const t = el('g', { transform: `translate(${q.hx} ${q.hy}) translate(${-q.hx} ${-q.hy})` }, state.targetLayer);
    el('g', { transform: state.art }, t).append(...[...p.g.firstChild.childNodes].map((n) => n.cloneNode(true)));
    t.setAttribute('transform', `translate(${q.hx - p.hx} ${q.hy - p.hy})`);
  }
});
stage.addEventListener('pointermove', (e) => { if (drag) toStage(e); });
stage.addEventListener('pointerup', release);
stage.addEventListener('pointercancel', release);

function release() {
  if (!drag) return;
  const { p } = drag;
  drag = null;
  p.g.classList.remove('dragging');
  state.targetLayer.replaceChildren();
  const pos = p.body.position;
  const snap = Math.max(34, Math.min(p.w, p.h) * 0.35);
  // Nearest free home among identical twins.
  let best = null, bestD = Infinity;
  for (const q of state.pieces) if (!q.placed && q.sig === p.sig) {
    const d = Math.hypot(pos.x - q.hx, pos.y - q.hy);
    if (d < bestD) { bestD = d; best = q; }
  }
  if (!best || bestD > snap) return;
  if (best !== p) { // swap identities with the twin so the right home is filled
    [p.hx, best.hx] = [best.hx, p.hx]; [p.hy, best.hy] = [best.hy, p.hy];
    [p.name, best.name] = [best.name, p.name]; [p.order, best.order] = [best.order, p.order];
    const tmp = p.g.firstChild.firstChild.getAttribute('transform');
    p.g.firstChild.firstChild.setAttribute('transform', best.g.firstChild.firstChild.getAttribute('transform'));
    best.g.firstChild.firstChild.setAttribute('transform', tmp);
    // geometry is equal, so swapping the wrapper matrix keeps visuals identical
  }
  lockIn(p);
}

function lockIn(p) {
  Composite.remove(engine.world, p.body);
  p.placed = true; p.tween = true;
  const from = { x: p.body.position.x, y: p.body.position.y, a: p.body.angle };
  const t0 = performance.now();
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / 160), e = 1 - (1 - k) ** 3;
    place(p, from.x + (p.hx - from.x) * e, from.y + (p.hy - from.y) * e, from.a * (1 - e));
    if (k < 1) return requestAnimationFrame(step);
    p.tween = false;
    p.g.classList.add('placed', 'flash');
    // keep the original stacking order
    const after = [...state.base.children].find((c) => state.pieces[c.dataset.i].order > p.order);
    state.base.insertBefore(p.g, after || null);
    onPlaced(p);
  };
  step();
}

function onPlaced(p) {
  const movable = state.pieces.filter((q) => !q.fixed);
  const n = movable.filter((q) => q.placed).length;
  $('count').textContent = `${n}/${movable.length}`;
  blip(n / movable.length);
  if (p.name) {
    const isNew = !state.found.has(p.name);
    state.found.add(p.name);
    renderParts();
    const pop = document.createElement('div');
    pop.className = 'pop';
    pop.textContent = (isNew ? '✨ ' : '') + p.name;
    pop.style.left = p.hx + 'px'; pop.style.top = p.hy + 'px';
    $('pops').append(pop);
    setTimeout(() => pop.remove(), 1500);
  }
  if (n === movable.length) win();
}

function win() {
  state.done = true;
  const t = ((performance.now() - state.started) / 1000).toFixed(1);
  const key = 'shatter-best:' + state.prompt;
  let best = null;
  try { best = parseFloat(localStorage.getItem(key)); if (!best || +t < best) localStorage.setItem(key, t); } catch {}
  $('winMsg').textContent = `${state.prompt} rebuilt in ${t}s` + (best && best < +t ? ` · your best: ${best}s` : ' · new best!');
  confetti();
  setTimeout(() => show('win'), 700);
}

function confetti() {
  const colors = state.pieces.map((p) => p.fill).filter((f) => f && f !== 'none' && !f.startsWith('url'));
  const layer = el('g', {}, stage);
  const bits = [];
  for (let i = 0; i < 70; i++) {
    const b = Bodies.circle(state.W / 2 + (Math.random() - 0.5) * 200, state.H * 0.3, 4 + Math.random() * 5, { restitution: 0.6 });
    Body.setVelocity(b, { x: (Math.random() - 0.5) * 30, y: -10 - Math.random() * 15 });
    Composite.add(engine.world, b);
    bits.push([b, el('circle', { r: b.circleRadius, fill: colors[i % colors.length] || '#ffcf3f' }, layer)]);
  }
  const upd = () => { for (const [b, c] of bits) { c.setAttribute('cx', b.position.x); c.setAttribute('cy', b.position.y); } if (layer.isConnected) requestAnimationFrame(upd); };
  upd();
  setTimeout(() => { for (const [b] of bits) Composite.remove(engine.world, b); layer.remove(); }, 5000);
}

// ---------- Sound ----------
let ac;
function audio() { try { return (ac ||= new AudioContext()); } catch { return null; } }
function blip(progress) {
  const a = audio(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain();
  o.type = 'triangle'; o.frequency.value = 440 + progress * 660;
  g.gain.setValueAtTime(0.18, a.currentTime); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.2);
  o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + 0.2);
}
function boom() {
  const a = audio(); if (!a) return;
  const buf = a.createBuffer(1, a.sampleRate * 0.5, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
  const s = a.createBufferSource(), g = a.createGain();
  s.buffer = buf; g.gain.value = 0.35; s.connect(g).connect(a.destination); s.start();
}
