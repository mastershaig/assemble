// Spawn — type a game, F13 draws it, we rig it, KAPLAY runs it, and you can change anything mid-game.
import kaplay from 'kaplay';
import { rig, still } from './rig.js';

const $ = (id) => document.getElementById(id);
const IDEAS = [
  'a cat escaping a robot vacuum in a kitchen',
  'a dragon flying through a thunderstorm',
  'a penguin catching fish, avoiding sharks',
  'a spaceship defending Berlin from alien UFOs',
  'a bee collecting honey while dodging wasps',
  'a skateboarding dog jumping over traffic cones',
];
const ROLES = ['hero', 'enemy', 'pickup', 'scene'];
const SIZE = { hero: 190, enemy: 150, pickup: 86 };

let spec = null;        // current game design
const art = {};         // role → { name (kaplay sprite), fw, fh, rig }
let version = 0, morphs = 0, muted = false;
let session = '';
try { session = localStorage.getItem('spawn-session') || crypto.randomUUID(); localStorage.setItem('spawn-session', session); } catch { session = crypto.randomUUID(); }

// Build DOM from parts: names come from AI models, so never parse them as HTML.
function h(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids.flat().filter((k) => k != null && k !== false));
  return e;
}
function show(id) { for (const s of ['home', 'build', 'play', 'over']) $(s).classList.toggle('hidden', s !== id && !(id === 'over' && s === 'play')); }
let toastT = 0;
function toast(t, ms = 2200) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), ms); }

// ---------- Server calls ----------
async function api(path, body) {
  const r = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error || `HTTP ${r.status}`);
  return d;
}
const draw = (prompt) => api('/api/generate', { prompt, subject: prompt });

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

// ---------- Build a game ----------
async function create(idea) {
  show('build');
  $('bTitle').textContent = 'Designing…';
  $('bTag').textContent = `“${idea}”`;
  $('cards').replaceChildren();
  $('playBtn').classList.add('hidden');
  $('bStatus').textContent = 'Gemini is designing your game…';
  try {
    spec = await api('/api/design', { idea });
    location.hash = 'g=' + spec.id;
    await assemble();
  } catch (e) {
    $('bStatus').textContent = '⚠ ' + e.message;
    setTimeout(() => show('home'), 2500);
  }
}

async function open(id) {
  show('build');
  $('bTitle').textContent = 'Loading…';
  try { spec = await api('/api/game?id=' + encodeURIComponent(id)); await assemble(); }
  catch (e) { $('bStatus').textContent = '⚠ ' + e.message; setTimeout(() => { location.hash = ''; show('home'); }, 2000); }
}

async function assemble() {
  $('bTitle').textContent = spec.title;
  $('bTag').textContent = spec.tagline;
  $('bStatus').textContent = 'F13 is drawing every character…';
  voiceFor(spec.intro); voiceFor(spec.win); voiceFor(spec.lose);
  const t0 = performance.now();
  const tick = setInterval(() => { $('bStatus').textContent = `F13 is drawing every character… ${((performance.now() - t0) / 1000).toFixed(1)}s`; }, 100);
  morphs = 0;
  const jobs = ROLES.map((role) => {
    const card = h('div', { className: 'card' },
      h('div', { className: 'role', textContent: role === 'scene' ? 'world' : role }),
      h('div', { className: 'name', textContent: role === 'scene' ? 'Backdrop' : spec[role].name }),
      h('div', { className: 'art' }, h('div', { className: 'waiting', textContent: `drawing “${spec[role].prompt}”…` })),
      h('div', { className: 'rigs' }));
    $('cards').append(card);
    return paint(role, spec[role].prompt, card).catch((e) => {
      card.querySelector('.art').replaceChildren(h('div', { className: 'waiting', textContent: '⚠ ' + e.message }));
      if (role !== 'scene') throw e;
    });
  });
  // The backdrop is a bonus: don't hold the game for it.
  await Promise.all(jobs.slice(0, 3));
  await Promise.race([jobs[3], new Promise((r) => setTimeout(r, 8000))]);
  clearInterval(tick);
  $('bStatus').textContent = `Drawn and rigged in ${((performance.now() - t0) / 1000).toFixed(1)}s`;
  $('playBtn').classList.remove('hidden');
  $('playBtn').focus();
}

// Draw one role with F13, rig it, load it into the engine, and preview it on its card.
async function paint(role, prompt, card) {
  const d = await draw(prompt);
  $('badge').textContent = `art by F13 Espresso${d.cached ? ' (cached)' : ''}`;
  const name = `${role}-${++version}`;
  if (role === 'scene') {
    const img = await still(d.svg);
    await loaded(k.loadSprite(name, img.src));
    art.scene = { name, fw: img.w, fh: img.h };
    if (state && !state.over && !k.get('scene').length && !$('play').classList.contains('hidden')) addBackdrop();
    card?.querySelector('.art').replaceChildren(h('img', { src: img.src, style: 'max-width:100%;max-height:150px;border-radius:8px' }));
    return;
  }
  const r = await rig(d.svg);
  await loaded(k.loadSprite(name, r.sheet, { sliceX: r.frames, anims: { go: { from: 0, to: r.frames - 1, loop: true, speed: 12 } } }));
  art[role] = { name, fw: r.fw, fh: r.fh, rig: r };
  if (card) {
    let H = 130, W = Math.round(H * r.fw / r.fh);
    if (W > 210) { H = Math.round(H * 210 / W); W = 210; }
    const box = h('div', { className: 'sprite', style: `width:${W}px;height:${H}px;max-width:100%;background-image:url(${r.sheet});background-size:${W * r.frames}px ${H}px` });
    let f = 0;
    const iv = setInterval(() => { if (!box.isConnected) return clearInterval(iv); box.style.backgroundPosition = `${-W * (f = (f + 1) % r.frames)}px 0`; }, 90);
    card.querySelector('.art').replaceChildren(box);
    const uniq = [...new Map(r.parts.map((p) => [p.name + p.motion, p])).values()].slice(0, 5);
    card.querySelector('.rigs').replaceChildren(...(uniq.length ? uniq.map((p) => h('span', { textContent: `${p.name} → ${p.motion}` })) : [h('span', { textContent: 'bounce' })]));
  }
}
const loaded = (asset) => new Promise((ok) => asset.onLoad(ok));

// ---------- Engine ----------
const k = kaplay({ canvas: $('game'), width: 1280, height: 720, letterbox: true, global: false, background: [20, 18, 36], touchToMouse: true });
const hex = (c, f = [40, 40, 60]) => { const m = /^#?([0-9a-f]{6})$/i.exec(c || ''); return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : f; };
const scaleFor = (role) => SIZE[role] / art[role].fh;

let state = null;
// The backdrop can land after the game starts: it fades in whenever it's ready.
function addBackdrop() {
  const W = k.width(), H = k.height(), sky = hex(spec.scene?.sky, [30, 30, 60]);
  const s = Math.max(W / art.scene.fw, H / art.scene.fh);
  const bg = k.add([k.sprite(art.scene.name), k.pos(W / 2, H / 2), k.anchor('center'), k.scale(s), k.opacity(0), k.z(-10), 'scene']);
  k.add([k.rect(W, H), k.pos(0, 0), k.color(...sky), k.opacity(0.42), k.z(-9)]);
  k.tween(0, 1, 0.8, (v) => (bg.opacity = v));
}
function hud() {
  $('hScore').replaceChildren(String(state.score), h('small', { textContent: ` / ${spec.goal}` }));
  $('hLives').textContent = '❤️'.repeat(Math.max(0, state.lives)) + '🖤'.repeat(Math.max(0, 3 - state.lives));
}
function hint(t) { $('hint').textContent = t; $('hint').style.opacity = 1; setTimeout(() => ($('hint').style.opacity = 0), 3500); }

k.scene('play', () => {
  const W = k.width(), H = k.height();
  state = { score: 0, lives: 3, over: false, speed: 1, power: 0 };
  hud();
  $('hTitle').textContent = spec.title;
  const sky = hex(spec.scene?.sky, [30, 30, 60]), ground = hex(spec.scene?.ground, [60, 50, 80]);
  k.setBackground(...sky);
  if (art.scene) addBackdrop();
  const g = spec.genre;
  const sf = () => (0.8 + spec.speed * 0.25) * state.speed;
  state.speed = 0.75;
  k.loop(5, () => { state.speed = Math.min(2.2, state.speed + 0.1); });

  const actor = (role, p, extra = []) => {
    const o = k.add([k.sprite(art[role].name, { anim: 'go' }), k.pos(p), k.anchor('center'), k.scale(scaleFor(role)), k.rotate(0), k.area({ scale: 0.72 }), role, ...extra]);
    const seed = k.rand(0, 6);
    o.onUpdate(() => { o.angle = Math.sin(k.time() * 3 + seed) * (role === 'pickup' ? 10 : 5); });
    return o;
  };
  const squash = (o, base, sx, sy) => { o.scale = k.vec2(base * sx, base * sy); k.tween(o.scale, k.vec2(base), 0.25, (v) => (o.scale = v), k.easings.easeOutBack); };
  const dust = (p) => { for (let i = 0; i < 6; i++) k.add([k.circle(k.rand(5, 10)), k.pos(p.add(k.rand(-30, 30), -6)), k.color(255, 255, 255), k.opacity(0.7), k.move(k.vec2(k.rand(-1, 1), -0.4).unit(), k.rand(40, 120)), k.lifespan(0.4, { fade: 0.3 }), k.z(5)]); };
  const sparkle = (p, c = [255, 207, 63]) => { for (let i = 0; i < 12; i++) k.add([k.circle(k.rand(3, 7)), k.pos(p), k.color(...c), k.opacity(1), k.move(k.rand(0, 360), k.rand(150, 360)), k.lifespan(0.45, { fade: 0.35 }), k.z(15)]); };
  const pop = (p, text, color = [255, 255, 255]) => k.add([k.text(text, { size: 34 }), k.pos(p), k.anchor('center'), k.color(...color), k.move(k.UP, 90), k.opacity(1), k.lifespan(0.7, { fade: 0.4 }), k.z(20)]);

  const gain = (p) => { state.score++; hud(); pop(p, '+1', [255, 207, 63]); sparkle(p); if (state.score >= spec.goal) end(true); };
  const hurt = () => {
    if (state.over || state.hurtT > k.time()) return;
    state.lives--; state.hurtT = k.time() + 1; hud(); k.shake(10);
    hero.opacity = 0.4; k.wait(0.8, () => (hero.opacity = 1));
    if (state.lives <= 0) end(false);
  };

  let hero;
  if (g === 'runner') {
    const gy = H - 120;
    k.setGravity(2600);
    k.add([k.rect(W, 120), k.pos(0, gy), k.area(), k.body({ isStatic: true }), k.color(...ground), k.z(-5)]);
    hero = k.add([k.sprite(art.hero.name, { anim: 'go' }), k.pos(230, gy - 200), k.anchor('bot'), k.scale(scaleFor('hero')), k.rotate(0), k.area({ scale: 0.7 }), k.body(), k.opacity(1), 'hero']);
    const base = scaleFor('hero');
    const jump = () => { if (hero.isGrounded()) { hero.jump(1150); squash(hero, base, 0.8, 1.25); } };
    hero.onGround(() => { squash(hero, base, 1.25, 0.8); dust(hero.pos); });
    hero.onUpdate(() => { hero.angle = hero.isGrounded() ? 0 : Math.max(-14, Math.min(14, hero.vel.y * 0.012)); });
    k.onKeyPress(['space', 'up', 'w'], jump); k.onMousePress(jump);
    const spawnEnemy = () => {
      if (state.over) return;
      k.add([k.sprite(art.enemy.name, { anim: 'go' }), k.pos(W + 120, gy), k.anchor('bot'), k.scale(scaleFor('enemy')), k.area({ scale: 0.62 }), k.move(k.LEFT, 430 * sf()), k.offscreen({ destroy: true, distance: 300 }), 'enemy']);
      k.wait(k.rand(1.0, 2.0) / state.speed, spawnEnemy);
    };
    const spawnPickup = () => {
      if (state.over) return;
      actor('pickup', k.vec2(W + 80, gy - k.rand(150, 330)), [k.move(k.LEFT, 430 * sf()), k.offscreen({ destroy: true, distance: 300 })]);
      k.wait(k.rand(0.8, 1.6), spawnPickup);
    };
    k.wait(2.2, spawnEnemy); k.wait(0.6, spawnPickup);
    hint('Tap / Space to jump');
  } else if (g === 'flappy') {
    k.setGravity(1700);
    hero = k.add([k.sprite(art.hero.name, { anim: 'go' }), k.pos(260, H / 2), k.anchor('center'), k.scale(scaleFor('hero')), k.area({ scale: 0.65 }), k.body(), k.opacity(1), 'hero']);
    const base = scaleFor('hero');
    hero.use(k.rotate(0));
    hero.onUpdate(() => { hero.angle = Math.max(-25, Math.min(40, hero.vel.y * 0.05)); });
    const flap = () => { hero.jump(640); squash(hero, base, 0.85, 1.2); dust(hero.pos.add(-40, 30)); };
    k.onKeyPress(['space', 'up', 'w'], flap); k.onMousePress(flap);
    hero.onUpdate(() => { if (hero.pos.y > H + 40 || hero.pos.y < -60) { hurt(); hero.pos.y = H / 2; hero.vel = k.vec2(0, 0); } });
    const wave = () => {
      if (state.over) return;
      const gap = k.rand(190, H - 190), half = 150;
      for (let y = 60; y < H; y += 120) if (Math.abs(y - gap) > half) actor('enemy', k.vec2(W + 100, y), [k.move(k.LEFT, 330 * sf()), k.offscreen({ destroy: true, distance: 300 })]);
      actor('pickup', k.vec2(W + 100, gap), [k.move(k.LEFT, 330 * sf()), k.offscreen({ destroy: true, distance: 300 })]);
      k.wait(2.1 / state.speed, wave);
    };
    k.wait(2.0, wave);
    hint('Tap / Space to flap');
  } else {
    // shooter and catcher: hero slides along the bottom
    k.setGravity(0);
    hero = k.add([k.sprite(art.hero.name, { anim: 'go' }), k.pos(W / 2, H - 170), k.anchor('center'), k.scale(scaleFor('hero')), k.area({ scale: 0.7 }), k.opacity(1), 'hero']);
    hero.onUpdate(() => {
      let x = hero.pos.x;
      if (k.isKeyDown('left') || k.isKeyDown('a')) x -= 700 * k.dt();
      else if (k.isKeyDown('right') || k.isKeyDown('d')) x += 700 * k.dt();
      else if (k.isMouseDown() || state.mouse) x += (k.mousePos().x - x) * Math.min(1, 12 * k.dt());
      hero.pos.x = Math.max(60, Math.min(W - 60, x));
    });
    k.onMouseMove(() => (state.mouse = true));
    if (g === 'shooter') {
      k.loop(0.26, () => {
        if (state.over) return;
        const shots = state.power > k.time() ? [-0.25, 0, 0.25] : [0];
        for (const a of shots) k.add([k.circle(9), k.color(255, 207, 63), k.outline(3, k.rgb(255, 255, 255)), k.pos(hero.pos.x, hero.pos.y - 60), k.area(), k.move(k.vec2(a, -1).unit(), 950), k.offscreen({ destroy: true }), 'bullet']);
      });
      k.onCollide('bullet', 'enemy', (b, e) => { k.destroy(b); k.destroy(e); sparkle(e.pos, [255, 93, 143]); k.shake(3); gain(e.pos); });
      const wave = () => {
        if (state.over) return;
        const e = actor('enemy', k.vec2(k.rand(80, W - 80), -60), [k.move(k.DOWN, k.rand(110, 190) * sf()), k.offscreen({ destroy: true, distance: 200 })]);
        e.onUpdate(() => { if (e.pos.y > H - 110) { k.destroy(e); hurt(); } });
        if (k.chance(0.18)) actor('pickup', k.vec2(k.rand(80, W - 80), -60), [k.move(k.DOWN, 160), k.offscreen({ destroy: true, distance: 200 })]);
        k.wait(k.rand(0.6, 1.2) / state.speed, wave);
      };
      k.wait(0.8, wave);
      hero.onCollide('pickup', (p) => { k.destroy(p); state.power = k.time() + 6; pop(p.pos, 'TRIPLE SHOT!', [255, 93, 143]); });
      hint('Move with mouse / arrows — you fire automatically');
    } else {
      const drop = () => {
        if (state.over) return;
        const bad = k.chance(0.32);
        actor(bad ? 'enemy' : 'pickup', k.vec2(k.rand(70, W - 70), -60), [k.move(k.DOWN, k.rand(200, 300) * sf()), k.offscreen({ destroy: true, distance: 200 })]);
        k.wait(k.rand(0.45, 0.9) / state.speed, drop);
      };
      k.wait(0.6, drop);
      hero.onCollide('pickup', (p) => { k.destroy(p); gain(p.pos); });
      hint('Catch the good stuff — dodge the rest');
    }
  }
  hero.onCollide('enemy', (e) => { if (g !== 'shooter') k.destroy(e); hurt(); });
  if (g === 'runner' || g === 'flappy') hero.onCollide('pickup', (p) => { k.destroy(p); gain(p.pos); });
  state.hero = hero;
});

async function end(won) {
  if (state.over) return;
  state.over = true;
  say(won ? spec.win : spec.lose);
  k.wait(0.6, () => k.debug.paused = true);
  $('oTitle').textContent = won ? `🏆 ${spec.win}` : spec.lose;
  $('oScore').textContent = `${state.score} pts`;
  $('oBoard').replaceChildren(h('div', { textContent: 'Saving score…' }));
  $('oFact').replaceChildren();
  show('over');
  try {
    const s = await api('/api/score', { game: spec.id, title: spec.title, idea: spec.idea, session, player: 'You', score: state.score, morphs });
    $('oBoard').replaceChildren(h('div', {}, h('b', { textContent: `Top scores · ${spec.title}` })),
      ...(s.top || []).map((r, i) => h('div', {}, h('span', { textContent: `${i + 1}. ${r.player}` }), h('b', { textContent: String(r.score) }))));
  } catch { $('oBoard').replaceChildren(); }
  api('/api/fact', { subject: spec.hero.name + ' ' + spec.hero.prompt.replace(/^a cartoon /, '') }).then((f) => {
    if (f?.text) $('oFact').replaceChildren('🧠 Real fact: ', f.text, ' ', h('a', { href: f.url, target: '_blank', rel: 'noopener', textContent: f.site || 'source' }));
  }).catch(() => {});
}

function startGame() {
  show('play');
  frozen = 0;
  k.debug.paused = false;
  $('play').classList.remove('frozen');
  k.go('play');
  $('game').focus();
  say(spec.intro);
}

// ---------- Change anything mid-game ----------
// Time freezes while you think up a change and while F13 draws it.
let frozen = 0;
function freeze(on) {
  frozen = Math.max(0, frozen + (on ? 1 : -1));
  if (state?.over) return;
  k.debug.paused = frozen > 0;
  $('play').classList.toggle('frozen', frozen > 0);
}
$('morphIn').addEventListener('focus', () => freeze(true));
$('morphIn').addEventListener('blur', () => freeze(false));
async function morph(request) {
  if (!spec || !request.trim()) return;
  toast(`✨ “${request}”…`, 6000);
  freeze(true);
  try {
    const m = await api('/api/morph', { spec, request });
    toast(`F13 is drawing ${m.name}…`, 15000);
    await paint(m.role, m.prompt);
    spec[m.role] = m.role === 'scene' ? { ...spec.scene, prompt: m.prompt } : { name: m.name, prompt: m.prompt };
    morphs++;
    // Swap every live object of that role to the new drawing, with a little pop.
    for (const o of k.get(m.role)) {
      if (m.role === 'scene') { o.use(k.sprite(art.scene.name)); o.scale = k.vec2(Math.max(k.width() / art.scene.fw, k.height() / art.scene.fh)); continue; }
      o.use(k.sprite(art[m.role].name, { anim: 'go' }));
      const s = scaleFor(m.role);
      o.scale = k.vec2(s * 1.6);
      k.tween(s * 1.6, s, 0.35, (v) => (o.scale = k.vec2(v)), k.easings.easeOutBack);
    }
    toast(`✨ ${m.say || 'Done!'}`, 2500);
    say(m.say);
  } catch (e) { toast('⚠ ' + e.message, 3000); }
  finally { freeze(false); }
}
$('morphForm').onsubmit = (e) => { e.preventDefault(); const v = $('morphIn').value; $('morphIn').value = ''; morph(v); $('morphIn').blur(); $('game').focus(); };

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
    if (!$('play').classList.contains('hidden') && $('over').classList.contains('hidden')) morph(r.text);
    else { $('idea').value = r.text; create(r.text); }
  } catch { toast("Didn't catch that"); }
}
for (const id of ['mic', 'mic2']) $(id).addEventListener('pointerdown', () => micStart($(id)));
addEventListener('pointerup', micStop);

// ---------- Home / over ----------
for (const t of IDEAS) $('chips').append(h('button', { className: 'chip', type: 'button', textContent: t, onclick: () => { $('idea').value = t; create(t); } }));
$('askForm').onsubmit = (e) => { e.preventDefault(); create($('idea').value.trim() || IDEAS[0]); };
$('playBtn').onclick = startGame;
$('again').onclick = startGame;
$('newGame').onclick = () => { location.hash = ''; show('home'); loadPopular(); };
$('share').onclick = async () => { try { await navigator.clipboard.writeText(location.href); toast('🔗 Link copied — anyone can play your game'); } catch { toast(location.href, 5000); } };

async function loadPopular() {
  try {
    const s = await api('/api/scores?game=');
    if (!s.popular?.length) return;
    $('popular').classList.remove('hidden');
    $('popular').replaceChildren(h('h3', { textContent: `Spawned at Big Berlin Hack · ${s.plays} plays` }),
      ...s.popular.map((g) => h('a', { onclick: () => { location.hash = 'g=' + g.game; open(g.game); } }, g.title + ' ', h('b', { textContent: `★${g.best}` }))));
  } catch {}
}

const shared = location.hash.match(/^#g=([\w-]+)/);
if (shared) open(shared[1]); else loadPopular();
