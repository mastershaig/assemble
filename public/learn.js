// Questlab: type a math or physics topic → a researched lesson played as a 2D quest. F13 draws the cast (rigged and animated
// from its named vector parts), every guardian is a question, right answers attack, wrong ones hurt and come back
// in the boss fight. Lessons are shareable links (#l=<id>).
import { rig, still } from './rig.js';

const $ = (id) => document.getElementById(id);
const CHIPS = ['Fractions with pizza', 'Times tables', 'Gravity and falling', 'Throwing a ball (projectiles)', 'Speed = distance ÷ time', 'Area and perimeter', "Newton's laws", 'Negative numbers', 'Simple machines: levers', 'Percentages and discounts'];
let age = '9-11';
const MAX_HEARTS = 5;

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k.startsWith('on')) el[k] = v; else if (k === 'class') el.className = v; else if (v != null && v !== false) el.setAttribute(k, v); }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k);
  return el;
}
const fill = (el, ...kids) => el.replaceChildren(...kids.flat().filter((k) => k != null && k !== false));
async function api(path, body) {
  const r = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error || `HTTP ${r.status}`);
  return d;
}
let toastT = 0;
function toast(t, ms = 2400) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), ms); }
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const session = [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('');
const safeHref = (u) => (/^https?:\/\//i.test(u || '') ? u : '#'); // lesson sources come from web search

// ---------- Voice (Gradium) + sound ----------
let muted = false, speaking = null;
const voices = new Map();
function voiceFor(text) {
  if (!voices.has(text)) voices.set(text, fetch('/api/voice', { method: 'POST', body: JSON.stringify({ text }) })
    .then((r) => (r.status === 200 ? r.blob() : null)).then((b) => b && URL.createObjectURL(b)).catch(() => null));
  return voices.get(text);
}
async function say(text) {
  if (!text || muted) return;
  const url = await voiceFor(text);
  if (url && !muted) { speaking?.pause(); speaking = new Audio(url); speaking.play().catch(() => {}); }
}
let ac;
function sfx(kind) {
  if (muted) return;
  ac ||= new AudioContext();
  const notes = { right: [[660, 0], [990, 0.08]], wrong: [[180, 0], [140, 0.12]], hit: [[300, 0], [120, 0.05]], win: [[523, 0], [659, 0.1], [784, 0.2], [1046, 0.3]], coin: [[1200, 0], [1600, 0.06]] }[kind] || [];
  for (const [f, t] of notes) {
    const o = ac.createOscillator(), g = ac.createGain(), at = ac.currentTime + t;
    o.type = kind === 'wrong' || kind === 'hit' ? 'sawtooth' : 'triangle';
    o.frequency.setValueAtTime(f, at);
    g.gain.setValueAtTime(0.12, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.22);
    o.connect(g).connect(ac.destination); o.start(at); o.stop(at + 0.25);
  }
}

// ---------- Home ----------
for (const c of CHIPS) $('chips').append(h('button', { class: 'chip', type: 'button', onclick: () => create(c) }, c));
$('askForm').onsubmit = (e) => { e.preventDefault(); const v = $('topic').value.trim(); if (v) create(v); };
for (const b of $('age').querySelectorAll('button')) b.onclick = () => { age = b.dataset.v; for (const x of $('age').querySelectorAll('button')) x.classList.toggle('on', x === b); };
$('topic').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('askForm').requestSubmit(); } };
// Progress lives in this browser: best stars per lesson and total XP (a kid's own device).
const PROG = 'questlab-progress';
const progress = () => { try { return JSON.parse(localStorage.getItem(PROG)) || { lessons: {}, xp: 0 }; } catch { return { lessons: {}, xp: 0 }; } };
function saveProgress(id, mastery, xp) {
  const p = progress();
  const stars = mastery >= 90 ? 3 : mastery >= 70 ? 2 : mastery >= 40 ? 1 : 0;
  const was = p.lessons[id] || { stars: 0, best: 0, plays: 0 };
  p.lessons[id] = { stars: Math.max(was.stars, stars), best: Math.max(was.best, mastery), plays: was.plays + 1 };
  p.xp += xp;
  try { localStorage.setItem(PROG, JSON.stringify(p)); } catch {}
  return stars;
}
{ const p = progress(), n = Object.keys(p.lessons).length, st = Object.values(p.lessons).reduce((a, l) => a + l.stars, 0); if (n) $('me').textContent = `· you: ${st} ⭐ in ${n} lesson${n > 1 ? 's' : ''}, ${p.xp} XP`; }
api('/api/lessons').then((rows) => {
  if (!rows.length) return $('lgrid').append(h('p', { class: 'muted' }, 'No lessons yet: pick a topic above.'));
  for (const r of rows) $('lgrid').append(h('div', { class: 'lcard', onclick: () => (location.hash = 'l=' + r.id) },
    h('em', {}, `${r.level || 'lesson'} · ${r.n} challenges`), h('b', {}, r.title), h('span', {}, r.topic),
    h('span', { style: 'letter-spacing:2px' }, progress().lessons[r.id] ? '⭐'.repeat(progress().lessons[r.id].stars) + '☆'.repeat(3 - progress().lessons[r.id].stars) : '☆☆☆')));
}).catch(() => {});

function show(id) { for (const s of ['home', 'play']) $(s).classList.toggle('hidden', s !== id); $('report').classList.add('hidden'); }

// ---------- Build: lesson + F13 cast ----------
let L = null;
const art = {};
function steps() {
  const box = h('div', { class: 'steps' });
  $('panel').append(box);
  return (label) => {
    const t0 = performance.now();
    const row = h('div', { class: 'step' }, h('i'), h('span', {}, label), h('small'));
    box.append(row);
    return { done: (note) => { row.classList.add('done'); row.querySelector('small').textContent = note ?? `${((performance.now() - t0) / 1000).toFixed(1)}s`; }, fail: () => row.classList.add('fail') };
  };
}

async function create(topic) {
  show('play');
  reset();
  $('ltitle').textContent = topic;
  $('panel').append(h('div', { class: 'card' }, h('div', { class: 'tagrow' }, h('span', { class: 'tag c' }, 'New lesson')), h('p', { class: 'q' }, topic)));
  const step = steps();
  const s1 = step('Researching sources (Tavily)'), s2 = step('Writing the lesson (Gemini)');
  // Both happen in one server call; tick the research step a little early so the checklist reads naturally.
  const t = setTimeout(() => s1.done(), 6000);
  try {
    L = await api('/api/lesson', { topic, age });
    clearTimeout(t); s1.done(); s2.done();
  } catch (e) {
    clearTimeout(t); s1.fail(); s2.fail();
    $('panel').append(h('div', { class: 'fb bad' }, h('b', {}, "Couldn't build that lesson"), e.message), h('button', { class: 'next', onclick: () => create(topic) }, 'Try again'));
    return;
  }
  history.replaceState(null, '', '#l=' + L.id);
  await build(step);
}

async function open(id) {
  show('play');
  reset();
  const step = steps();
  const s = step('Loading lesson');
  try { L = await api('/api/lesson?id=' + encodeURIComponent(id)); s.done(); } catch (e) { s.fail(); $('panel').append(h('p', { class: 'muted' }, e.message)); return; }
  await build(step);
}

const draw = (prompt) => api('/api/generate', { prompt, subject: prompt });
async function sprite(prompt, height = 300) {
  const d = await draw(prompt);
  const r = await rig(d.svg, { frames: 8, height });
  const img = new Image(); img.src = r.sheet; await img.decode();
  return { img, frames: r.frames, fw: r.fw, fh: r.fh, thumb: thumb(img, r.fw, r.fh) };
}
function thumb(img, fw, fh) { const c = Object.assign(document.createElement('canvas'), { width: fw, height: fh }); c.getContext('2d').drawImage(img, 0, 0, fw, fh, 0, 0, fw, fh); return c.toDataURL('image/png'); }
// If a drawing fails, a glowing disc stands in so the lesson still plays.
function placeholder(color) {
  const c = Object.assign(document.createElement('canvas'), { width: 200, height: 200 }), g = c.getContext('2d');
  const gr = g.createRadialGradient(100, 110, 10, 100, 110, 90); gr.addColorStop(0, '#fff'); gr.addColorStop(0.4, color); gr.addColorStop(1, 'transparent');
  g.fillStyle = gr; g.fillRect(0, 0, 200, 200);
  return { img: c, frames: 1, fw: 200, fh: 200, thumb: c.toDataURL() };
}

async function build(step) {
  $('ltitle').textContent = L.title;
  document.title = `${L.title} · Questlab`;
  $('cast').classList.remove('hidden');
  $('cast').replaceChildren();
  phase = 'build';
  const castCard = (label, s) => $('cast').append(h('div', {}, h('img', { src: s.thumb, alt: '' }), h('span', {}, label.name, h('small', {}, label.role))));
  const job = async (key, prompt, label, height, color = L.accent) => {
    const s = step(`Drawing ${label.name} (F13 Espresso)`);
    try { art[key] = await sprite(prompt, height); s.done(); } catch { art[key] = placeholder(color); s.fail(); }
    if (label.role) castCard(label, art[key]);
  };
  const jobs = [
    job('hero', L.hero.prompt, { name: L.hero.name, role: 'you' }, 320),
    job('shot', L.hero.attack.prompt, { name: L.hero.attack.name }, 140),
    ...L.guardians.flatMap((g, i) => [job('g' + i, g.prompt, { name: g.name, role: 'guardian' }, 300, '#ff6b6b'), job('gs' + i, g.attack.prompt, { name: g.attack.name }, 140, '#ff6b6b')]),
    job('boss', L.boss.prompt, { name: L.boss.name, role: 'boss' }, 420, '#ff3d7f'),
    job('pickup', L.pickup.prompt, { name: L.pickup.name }, 140),
    (async () => {
      // Gemini paints a full-frame world; if that fails, F13 draws one.
      const s = step('Painting the world (Gemini)');
      try {
        const { url } = await api('/api/media', { kind: 'scene2d', subject: `${L.sky_view}, ${L.style}` });
        if (!url) throw new Error('no image');
        const img = new Image(); img.src = url; await img.decode(); art.backdrop = img; art.paintedBg = true; s.done();
      } catch {
        try { const d = await draw(`${L.sky_view}, wide landscape view, no characters, no text, ${L.style}`); const b = await still(d.svg, 1600); art.backdrop = new Image(); art.backdrop.src = b.src; await art.backdrop.decode(); s.done('F13'); } catch { s.fail(); }
      }
    })(),
  ];
  voiceFor(L.intro);
  await Promise.all(jobs);
  intro();
}

// ---------- The run ----------
let phase = 'idle';
let run = null;
function reset() {
  $('panel').replaceChildren();
  $('report').classList.add('hidden');
  for (const k of Object.keys(art)) delete art[k];
  run = null; ents = []; shots = []; bits = []; floats = []; aim = null; bubbles = [];
}

function intro() {
  $('panel').replaceChildren(
    h('div', { class: 'card' },
      h('div', { class: 'tagrow' }, h('span', { class: 'tag c' }, L.level || 'lesson'), h('span', { class: 'tag' }, `${L.challenges.length} challenges`)),
      h('p', { class: 'q' }, L.title),
      h('p', { class: 'muted' }, L.tagline),
      h('p', { class: 'muted' }, `You are ${L.hero.name}. Each guardian blocks the road with a question: answer right and ${L.hero.attack.name} knocks it out. Answer wrong and you take a hit, learn why, and face that question again in the fight with ${L.boss.name}.`),
      L.concepts.length ? h('div', { class: 'tagrow' }, L.concepts.map((c) => h('span', { class: 'tag', title: c.summary }, c.name))) : null,
      h('button', { class: 'next', onclick: () => start() }, '▶ Start the quest'),
    ));
  const sources = L.sources?.length ? h('div', { class: 'src' }, 'Sources:', L.sources.slice(0, 4).map((s) => h('a', { href: safeHref(s.url), target: '_blank', rel: 'noopener' }, s.site))) : null;
  if (sources) $('panel').append(sources);
  phase = 'intro';
  hero = { x: 0, y: 0, walk: false, flash: 0, kick: 0 };
}

function start(only) {
  $('cast').classList.add('hidden');
  const order = only?.length ? only : L.challenges.map((_, i) => i);
  run = { order, k: 0, hearts: MAX_HEARTS, xp: 0, streak: 0, first: new Map(), missed: [], boss: null, startT: performance.now() };
  ents = []; shots = []; bits = []; floats = [];
  hero = { x: 0, y: 0, walk: false, flash: 0, kick: 0 };
  // One guardian per challenge except the last, which belongs to the boss.
  for (let k = 0; k < order.length - 1; k++) ents.push({ kind: 'g', k, art: 'g' + (k % L.guardians.length), shot: 'gs' + (k % L.guardians.length), x: 700 + k * 760, hp: 1, alive: true, die: 0, flash: 0 });
  ents.push({ kind: 'boss', k: order.length - 1, art: 'boss', shot: 'gs0', x: 700 + (order.length - 1) * 760 + 160, hp: 1, alive: true, die: 0, flash: 0 });
  hud();
  say(L.intro);
  next();
}

const current = () => ents.find((e) => e.alive && !e.passed);
function next() {
  const e = current();
  if (!e) return victory();
  phase = 'walk';
  hero.target = e.x - (e.kind === 'boss' ? 430 : 330);
  hero.walk = true;
  $('panel').replaceChildren(h('p', { class: 'muted' }, `${L.hero.name} walks on…`));
  if (e.kind === 'boss' && !run.boss) {
    // The boss asks the final challenge plus up to 3 of the questions you missed (spaced recall).
    const queue = [run.order[e.k], ...run.missed.filter((i) => i !== run.order[e.k]).slice(0, 3)];
    run.boss = { queue, tries: new Map() };
    e.hp = e.max = queue.length;
  }
}
function arrived() {
  hero.walk = false;
  const e = current();
  phase = 'ask';
  if (e.kind === 'boss') { if (!run.bossIntro) { run.bossIntro = true; toast(`⚠️ ${L.boss.name} appears!`); } ask(run.boss.queue[0], e); }
  else ask(run.order[e.k], e);
  hud();
}

// ---------- Challenge card ----------
let answerKeys = null;
function splitCode(q) {
  const i = q.indexOf(':');
  if (i > 0 && /___|\(|=|SELECT|\bdef\b|\[/.test(q.slice(i + 1))) return [q.slice(0, i + 1), q.slice(i + 1).trim()];
  return [q, null];
}
function snippet(code) {
  const pre = h('pre', { class: 'snip' });
  code.split(/(_{3,})/).forEach((part) => pre.append(/^_{3,}$/.test(part) ? h('mark', {}, '???') : part));
  return pre;
}
function fileName(ch) {
  const t = `${L.topic} ${L.title}`.toLowerCase();
  if (!ch.code) return 'answer';
  if (/sql|database|query/.test(t)) return 'query.sql';
  if (/python|pandas/.test(t)) return 'main.py';
  if (/javascript|js\b|react|node/.test(t)) return 'main.js';
  if (/excel|spreadsheet|sheets|lookup/.test(t)) return 'formula.xlsx';
  if (/regex|regular expression/.test(t)) return 'pattern.re';
  if (/git|bash|shell|linux|terminal/.test(t)) return 'terminal';
  return 'code';
}

function ask(i, e) {
  const ch = L.challenges[i];
  const boss = e.kind === 'boss';
  const [text, code] = ch.type === 'type' || /___/.test(ch.q) ? splitCode(ch.q) : [ch.q, null];
  const card = h('div', { class: 'card' });
  const fb = h('div');
  const tagrow = h('div', { class: 'tagrow' },
    boss ? h('span', { class: 'tag boss' }, `Boss · ${e.max - e.hp + 1}/${e.max}`) : h('span', { class: 'tag' }, `Guardian ${e.k + 1}/${run.order.length - 1}`),
    ch.concept ? h('span', { class: 'tag c' }, ch.concept) : null,
    boss && run.missed.includes(i) ? h('span', { class: 'tag' }, 'review') : null);
  card.append(tagrow, h('p', { class: 'q' }, text));
  if (code) card.append(snippet(code));
  let submit;
  const done = (ok, extra) => { answerKeys = null; card.querySelectorAll('button.opt, button.pill, button.run, textarea').forEach((b) => (b.disabled = true)); resolve(i, e, ok, extra, card, fb); };

  if (ch.type === 'choice') {
    const opts = shuffle(ch.options.map((o, j) => ({ o, j })));
    const list = h('div', { class: 'opts' });
    const btns = opts.map(({ o, j }, n) => h('button', { class: 'opt', type: 'button', onclick: () => pick(n) }, h('kbd', {}, 'ABCD'[n]), h('span', {}, o)));
    const pick = (n) => { if (btns[n].disabled) return; const ok = opts[n].j === ch.answer; btns[n].classList.add(ok ? 'right' : 'wrong'); if (!ok) btns[opts.findIndex((x) => x.j === ch.answer)].classList.add('right'); done(ok, { answer: ch.options[ch.answer] }); };
    list.append(...btns); card.append(list);
    setBubbles(e, opts.map(({ o }, n) => ({ label: 'ABCD'[n], text: o, onPick: () => pick(n), right: opts[n].j === ch.answer })));
    card.append(h('p', { class: 'muted', style: 'margin:0' }, '🎯 Tip: shoot the right bubble in the world!'));
    answerKeys = (k) => { const n = '1234'.indexOf(k) >= 0 ? '1234'.indexOf(k) : 'abcd'.indexOf(k.toLowerCase()); if (n >= 0 && n < btns.length) pick(n); };
  } else if (ch.type === 'truefalse') {
    const row = h('div', { class: 'tf' });
    const btns = [true, false].map((v) => h('button', { class: 'opt', type: 'button', onclick: () => pick(v) }, v ? '✓ True' : '✗ False'));
    const pick = (v) => { const ok = v === ch.answer; btns[v ? 0 : 1].classList.add(ok ? 'right' : 'wrong'); if (!ok) btns[ch.answer ? 0 : 1].classList.add('right'); done(ok, { answer: ch.answer ? 'True' : 'False' }); };
    row.append(...btns); card.append(row);
    setBubbles(e, [true, false].map((v) => ({ label: v ? '✓' : '✗', text: v ? 'True' : 'False', onPick: () => pick(v), right: v === ch.answer })));
    answerKeys = (k) => { if (/^[t1]$/i.test(k)) pick(true); if (/^[f2]$/i.test(k)) pick(false); };
  } else if (ch.type === 'order') {
    let pool = shuffle(ch.items);
    if (pool.every((x, n) => x === ch.items[n])) pool = [...pool.slice(1), pool[0]];
    const picked = [];
    const slots = h('div', { class: 'slots' }), poolEl = h('div', { class: 'order' });
    const runBtn = h('button', { class: 'run', type: 'button', disabled: true, onclick: () => submit() }, '▶ Run', h('small', {}, '⌘↵'));
    const paint = () => {
      slots.replaceChildren(...(picked.length ? picked.map((x, n) => h('button', { class: 'pill', type: 'button', onclick: () => { picked.splice(n, 1); pool.push(x); paint(); } }, h('b', {}, n + 1), x)) : [h('div', { class: 'ph' }, 'Click the items below in the right order')]));
      poolEl.replaceChildren(...pool.map((x, n) => h('button', { class: 'pill', type: 'button', onclick: () => { pool.splice(n, 1); picked.push(x); paint(); } }, x)));
      runBtn.disabled = pool.length > 0;
    };
    submit = () => { if (pool.length) return; done(picked.every((x, n) => x === ch.items[n]), { answer: ch.items.map((x, n) => `${n + 1}. ${x}`).join('  ') }); };
    paint();
    card.append(slots, poolEl, runBtn);
  } else if (ch.type === 'number') {
    const inp = h('input', { class: 'num', inputmode: 'decimal', autocomplete: 'off', placeholder: '?' });
    const runBtn = h('button', { class: 'run', type: 'button', onclick: () => submit() }, '✓ Check', h('small', {}, '↵'));
    submit = () => {
      const v = parseNum(inp.value);
      if (v == null) { inp.focus(); inp.classList.add('err'); return; }
      const ok = Math.abs(v - ch.answer) <= Math.max(ch.tolerance || 0, Math.abs(ch.answer) * 1e-3 + 1e-9);
      done(ok, { answer: `${fmt(ch.answer)}${ch.unit}` });
    };
    inp.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); submit(); } };
    const mic = h('button', { class: 'mic', type: 'button', title: 'Hold and say your answer' }, '🎙');
    mic.onpointerdown = () => micStart(mic, (text) => { const v = wordsToNum(text); if (v == null) return toast(`Heard “${text}”: say just the number`); inp.value = fmt(v); submit(); });
    card.append(h('div', { class: 'numrow' }, inp, ch.unit ? h('span', { class: 'unit' }, ch.unit) : null, mic), runBtn);
    setTimeout(() => inp.focus(), 50);
  } else if (ch.type === 'launch') {
    const mid = Math.round((ch.min + ch.max) / 2 + (ch.max - ch.min) * 0.2 * (Math.random() < 0.5 ? -1 : 1));
    const val = h('b', { class: 'lval' }, `${mid}${ch.unit}`);
    const sl = h('input', { type: 'range', class: 'slider', min: ch.min, max: ch.max, step: 1, value: mid });
    aim = { ch, e, value: mid, set: (v) => { v = Math.round(Math.min(ch.max, Math.max(ch.min, v))); aim.value = v; sl.value = v; val.textContent = `${v}${ch.unit}`; }, go: () => submit() };
    sl.oninput = () => { aim.value = +sl.value; val.textContent = `${sl.value}${ch.unit}`; };
    const runBtn = h('button', { class: 'run', type: 'button', onclick: () => submit() }, '🚀 Launch', h('small', {}, '↵'));
    submit = () => {
      if (runBtn.disabled) return;
      runBtn.disabled = true; sl.disabled = true;
      const v = +sl.value;
      const ok = Math.abs(v - ch.answer) <= ch.tolerance || (ch.param === 'angle' && Math.abs(90 - v - ch.answer) <= ch.tolerance && Math.abs(ch.answer - 45) > ch.tolerance);
      launch(e, ch, v, ok, () => done(ok, { answer: `${fmt(ch.answer)}${ch.unit}`, launched: true }));
    };
    sl.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); submit(); } };
    card.append(h('div', { class: 'launch' }, h('span', {}, ch.param === 'angle' ? '📐 Angle' : '💪 Power'), val), sl,
      h('p', { class: 'muted', style: 'margin:0' }, '🏹 Pull back from your hero in the world and let go (or use the slider). The dots show your aim!'), runBtn);
    setTimeout(() => sl.focus(), 50);
  } else {
    const ta = h('textarea', { spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', placeholder: ch.code ? 'Write your answer…' : 'Type your answer…', rows: 3 });
    const name = fileName(ch);
    const ed = h('div', { class: 'editor' + (ch.code ? '' : ' plain') }, h('header', {}, h('i'), h('i'), h('i'), h('span', {}, name)), h('div', { class: 'body' }, ch.code ? h('div', { class: 'ln' }, '1\n2\n3') : null, ta));
    const runBtn = h('button', { class: 'run', type: 'button', onclick: () => submit() }, '▶ Run', h('small', {}, '⌘↵'));
    submit = async () => {
      const v = ta.value.trim();
      if (!v) { ta.focus(); return; }
      runBtn.disabled = true; runBtn.firstChild.textContent = '⏳ Checking';
      let r;
      try { r = await api('/api/grade', { id: L.id, i, answer: v }); }
      catch { const n = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim(); r = { ok: [ch.answer, ...(ch.accept || [])].some((x) => n(x) === n(v)), feedback: '' }; }
      done(r.ok, { answer: ch.answer, feedback: r.feedback, code: ch.code });
    };
    ta.onkeydown = (ev) => { if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey || !ch.code)) { ev.preventDefault(); submit(); } };
    card.append(ed, runBtn);
    setTimeout(() => ta.focus(), 50);
  }
  run.submit = () => submit?.();
  card.append(fb);
  $('panel').replaceChildren(card);
}

function resolve(i, e, ok, extra, card, fb) {
  aim = null;
  popBubbles(ok);
  if (!run.first.has(i)) run.first.set(i, ok);
  const boss = e.kind === 'boss';
  if (ok) {
    run.streak++;
    const gain = 100 + 25 * Math.min(run.streak - 1, 6) + (boss ? 50 : 0);
    run.xp += gain;
    sfx('right');
    if (extra.launched) hitEffect(e, gain); else attack(e, gain);
    if (boss) { run.boss.queue.shift(); e.hp--; } else e.passed = true; // decided now; the hit animation catches up
  } else {
    run.streak = 0;
    if (!run.missed.includes(i)) run.missed.push(i);
    sfx('wrong');
    card.classList.add('shake');
    counter(e);
    if (boss) {
      // Wrong in the boss fight: the question goes to the back of the queue (twice at most).
      const q = run.boss.queue.shift(), n = (run.boss.tries.get(q) || 0) + 1;
      run.boss.tries.set(q, n);
      if (n < 2) run.boss.queue.push(q); else { e.hp--; }
    }
    say(L.challenges[i].explain);
  }
  const ch = L.challenges[i];
  fb.replaceChildren(h('div', { class: 'fb ' + (ok ? 'ok' : 'bad') },
    h('b', {}, ok ? (run.streak >= 3 ? `✅ Correct! Streak ×${run.streak}` : '✅ Correct!') : '❌ Not quite'),
    !ok && extra.feedback ? h('div', {}, extra.feedback) : null,
    !ok ? h('div', {}, 'Answer: ', extra.code ? h('code', {}, extra.answer) : h('b', { style: 'display:inline' }, extra.answer)) : null,
    h('div', { style: 'margin-top:6px' }, ch.explain),
    !ok && !boss ? h('div', { class: 'muted', style: 'margin-top:6px' }, `${L.boss.name} will ask you this again.`) : null));
  const btn = h('button', { class: 'next', type: 'button', onclick: () => cont() }, 'Continue ↵');
  fb.append(h('div', { style: 'margin-top:10px' }, btn));
  phase = 'feedback';
  hud();
  const cont = () => {
    if (phase !== 'feedback') return;
    if (run.hearts <= 0) return defeat();
    if (boss) {
      if (e.hp <= 0) { e.alive = false; e.die = 0.001; boom(e); return setTimeout(victory, 900); }
      phase = 'ask'; return ask(run.boss.queue[0], e);
    }
    // A missed guardian still lets you pass (you have learned why), but it waits for you in the boss fight.
    if (!ok) { e.passed = true; e.flee = 0.001; }
    run.k++;
    next();
  };
  run.cont = cont;
  setTimeout(() => btn.focus(), 30);
}

function hud() {
  if (!run) return;
  $('hearts').textContent = '❤️'.repeat(Math.max(0, run.hearts)) + '🤍'.repeat(Math.max(0, MAX_HEARTS - run.hearts));
  $('xp').textContent = `${run.xp} XP`;
  const dots = run.order.map((i, n) => {
    const st = run.first.get(i);
    const now = current()?.k === n && phase !== 'walk';
    return h('i', { class: [st === true ? 'ok' : st === false ? 'bad' : now ? 'now' : '', n === run.order.length - 1 ? 'boss' : ''].join(' ') });
  });
  $('dots').replaceChildren(...dots);
}

// ---------- Answer bubbles: the options float in the world and the kid shoots one ----------
let bubbles = [];
function setBubbles(e, list) {
  // Spread across the sky of the current view, above the hero's and the guardian's heads.
  const view0 = hero.target - W * 0.26, x0 = view0 + W * 0.08, x1 = view0 + W * 0.92, n = list.length;
  const cols = n > 2 && (x1 - x0) / n < 200 ? 2 : n, rows = Math.ceil(n / cols);
  const top = e.kind === 'boss' ? GROUND - 470 : GROUND - 400;
  bubbles = list.map((b, k) => {
    const c = k % cols, r = Math.floor(k / cols);
    return { ...b, x: x0 + ((c + 0.5) / cols) * (x1 - x0), y: top + r * 96 + (rows === 1 ? 40 : 0), w: Math.min(280, (x1 - x0) / cols - 18), h: 78, ph: k * 1.7, pop: 0 };
  });
}
function popBubbles(ok) {
  const hit = bubbles.find((b) => b.chosen) || null;
  for (const b of bubbles) {
    if (b === hit) burst(b.x, b.y, b.right ? '#4ade80' : '#ff6b6b', 20);
    b.pop = 0.001;
  }
  if (!hit && ok) { const r = bubbles.find((b) => b.right); if (r) burst(r.x, r.y, '#4ade80', 14); }
}
function wrapText(text, maxW, font) {
  g.font = font;
  const words = text.split(/\s+/), lines = [];
  let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  if (lines.length > 2) { lines.length = 2; lines[1] = lines[1].replace(/.{0,2}$/, '…'); }
  return lines;
}

// ---------- Voice answers (Gradium ASR): hold the mic and say the number ----------
let rec = null;
async function micStart(btn, onText) {
  if (rec) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } });
    const ctx = new AudioContext({ sampleRate: 24000 });
    const src = ctx.createMediaStreamSource(stream), proc = ctx.createScriptProcessor(4096, 1, 1), chunks = [];
    proc.onaudioprocess = (ev) => chunks.push(new Float32Array(ev.inputBuffer.getChannelData(0)));
    src.connect(proc); proc.connect(ctx.destination);
    rec = { stream, ctx, proc, chunks, btn, onText };
    speaking?.pause();
    btn.classList.add('on');
  } catch { toast('Allow the microphone to answer by voice'); }
}
async function micStop() {
  if (!rec) return;
  const { stream, ctx, proc, chunks, btn, onText } = rec;
  rec = null;
  btn.classList.remove('on');
  proc.disconnect(); stream.getTracks().forEach((t) => t.stop()); ctx.close();
  const n = chunks.reduce((a, c) => a + c.length, 0);
  if (n < 24000 * 0.3) return toast('Hold the 🎙 while you talk');
  const pcm = new Int16Array(n);
  let o = 0;
  for (const c of chunks) for (let i = 0; i < c.length; i++) pcm[o++] = Math.max(-1, Math.min(1, c[i])) * 0x7fff;
  toast('🎙 Listening…', 4000);
  try {
    const r = await fetch('/api/listen', { method: 'POST', body: pcm.buffer }).then((x) => x.json());
    if (!r.text) return toast("Didn't catch that, try again");
    toast(`🎙 “${r.text}”`);
    onText(r.text);
  } catch { toast("Didn't catch that, try again"); }
}
addEventListener('pointerup', micStop);
const NUMW = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
function wordsToNum(text) {
  const t = text.toLowerCase().replace(/[^a-z0-9.,/\s-]/g, ' ');
  const d = parseNum(t.match(/-?\d+([.,/]\d+)?/)?.[0] ?? '');
  if (d != null) return d;
  let total = 0, cur = 0, seen = false, neg = /\b(minus|negative)\b/.test(t);
  for (const w of t.split(/[\s-]+/)) {
    if (w in NUMW) { cur += NUMW[w]; seen = true; }
    else if (w === 'hundred') { cur = (cur || 1) * 100; seen = true; }
    else if (w === 'thousand') { total += (cur || 1) * 1000; cur = 0; seen = true; }
    else if (w === 'half' && seen) { cur += 0.5; }
  }
  return seen ? (neg ? -1 : 1) * (total + cur) : null;
}

// Kids type numbers many ways: "0.75", "0,75", "3/4", "1 1/2", "12 m".
function parseNum(s) {
  s = String(s).trim().replace(',', '.').replace(/[^\d.\/\s-]/g, ' ').trim();
  let m;
  if ((m = s.match(/^(-?\d+)\s+(\d+)\s*\/\s*(\d+)$/))) return +m[1] + (Math.sign(+m[1] || 1) * +m[2]) / +m[3];
  if ((m = s.match(/^(-?\d*\.?\d+)\s*\/\s*(\d*\.?\d+)$/))) return +m[2] ? +m[1] / +m[2] : null;
  if ((m = s.match(/^-?\d*\.?\d+/))) return +m[0];
  return null;
}
const fmt = (n) => (Number.isInteger(n) ? String(n) : String(+n.toFixed(3)));

// ---------- Physics launch: a real ballistic arc (same formula the kid is learning) ----------
const GRAV = 900;
let aim = null;
function launchV(e, ch, v) {
  const D = e.x - (hero.x + 50);
  const a0 = Math.min(75, Math.max(15, ch.param === 'angle' ? ch.answer : 45)) * Math.PI / 180;
  const base = Math.sqrt((D * GRAV) / Math.sin(2 * a0)); // speed that lands exactly on the target
  return ch.param === 'angle' ? { speed: base, ang: (v * Math.PI) / 180 } : { speed: base * (v / (ch.answer || 1)), ang: a0 };
}
function launch(e, ch, v, ok, after) {
  hero.kick = 1; sfx('coin');
  const { speed, ang } = launchV(e, ch, v);
  shots.push({ art: 'shot', ballistic: true, x: hero.x + 50, y: GROUND - 120, y0: GROUND - 120, vx: Math.cos(ang) * speed, vy: -Math.sin(ang) * speed, t: 0, dur: 99, trail: [],
    onHit: (s) => { if (!ok) { burst(s.x, GROUND - 10, '#cccccc', 14); floats.push({ text: s.x < e.x ? 'Too short!' : 'Too far!', x: s.x, y: GROUND - 80, t: 0, color: '#ffffff' }); } after(); } });
  shots.at(-1).target = ok ? e : null;
}

// ---------- Report ----------
function victory() { if (phase === 'end') return; phase = 'end'; sfx('win'); hero.walk = false; say(L.outro); setTimeout(() => report(true), 1200); }
function defeat() { phase = 'end'; report(false); }
function report(won) {
  const n = run.order.length;
  const firstRight = run.order.filter((i) => run.first.get(i) === true).length;
  const mastery = Math.round((firstRight / n) * 100);
  const mins = Math.max(1, Math.round((performance.now() - run.startT) / 60000));
  const stars = run.order.length === L.challenges.length ? saveProgress(L.id, mastery, run.xp) : null;
  api('/api/score', { game: 'L-' + L.id, title: L.title, idea: L.topic, session, player: 'You', score: run.xp }).catch(() => {});
  const concepts = new Map();
  for (const i of run.order) { const c = L.challenges[i].concept || 'General'; const v = concepts.get(c) || [0, 0]; v[1]++; if (run.first.get(i)) v[0]++; concepts.set(c, v); }
  const answerOf = (ch) => (ch.type === 'choice' ? ch.options[ch.answer] : ch.type === 'truefalse' ? (ch.answer ? 'True' : 'False') : ch.type === 'order' ? ch.items.join(' → ') : ch.answer);
  const missed = run.order.filter((i) => run.first.get(i) !== true);
  fill($('rbox'), 
    h('h2', {}, won ? `🏆 ${L.title}: complete!` : '💫 Knocked out!'),
    stars != null && won ? h('div', { style: 'font-size:40px;letter-spacing:6px' }, '⭐'.repeat(stars) + '☆'.repeat(3 - stars)) : null,
    h('p', { class: 'muted', style: 'margin:0' }, won ? L.outro : `${L.boss.name} wins this round. Review the explanations below and try again: mistakes are how this works.`),
    h('div', { class: 'big' },
      h('div', {}, h('b', {}, `${mastery}%`), h('span', {}, 'mastery (right first time)')),
      h('div', {}, h('b', {}, `${run.xp}`), h('span', {}, 'XP')),
      h('div', {}, h('b', {}, `${mins} min`), h('span', {}, `${n} challenges`))),
    h('div', { class: 'bars' }, [...concepts].map(([c, [a, b]]) => h('div', { class: 'bar' }, h('span', {}, c), h('div', { class: 't' }, h('i', { style: `width:${(a / b) * 100}%` })), h('span', {}, `${a}/${b}`)))),
    h('div', { class: 'review' }, run.order.map((i) => {
      const ch = L.challenges[i], st = run.first.get(i);
      return h('details', {}, h('summary', {}, `${st === true ? '✅' : st === false ? '❌' : '⏭️'} ${ch.q}`), h('p', {}, h('b', {}, 'Answer: '), answerOf(ch)), h('p', {}, ch.explain));
    })),
    L.sources?.length ? h('div', { class: 'src' }, 'Learn more:', L.sources.slice(0, 5).map((s) => h('a', { href: safeHref(s.url), target: '_blank', rel: 'noopener' }, s.site))) : null,
    h('div', { class: 'btns' },
      missed.length ? h('button', { class: 'pri', onclick: () => { $('report').classList.add('hidden'); start(missed); } }, `🔁 Practice my ${missed.length} mistake${missed.length > 1 ? 's' : ''}`) : null,
      h('button', { class: missed.length ? '' : 'pri', onclick: () => { $('report').classList.add('hidden'); start(); } }, '▶ Play again'),
      h('button', { onclick: share }, '🔗 Share lesson'),
      h('button', { onclick: () => { location.hash = ''; show('home'); } }, '✨ Learn something new')));
  $('report').classList.remove('hidden');
}
async function share() { const url = `${location.origin}/learn.html#l=${L.id}`; try { await navigator.clipboard.writeText(url); toast('Link copied: anyone can play this lesson'); } catch { toast(url, 6000); } }

// ---------- 2D world ----------
const cv = $('stage'), g = cv.getContext('2d');
let W = 0, H = 0, S = 1, dpr = 1;
new ResizeObserver(() => {
  const r = cv.getBoundingClientRect();
  dpr = Math.min(devicePixelRatio || 1, 2);
  cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
  S = (cv.height / 600); W = cv.width / S; H = 600; // world units: the stage is always 600 tall
}).observe($('stagewrap'));

let hero = { x: 0, y: 0, walk: false, flash: 0, kick: 0 };
let ents = [], shots = [], bits = [], floats = [];
let camX = 0, shake = 0, T = 0;
const GROUND = 500;

function attack(e, gain) {
  hero.kick = 1;
  shots.push({ art: 'shot', x: hero.x + 70, y: GROUND - 150, tx: e.x, ty: GROUND - (e.kind === 'boss' ? 180 : 110), t: 0, dur: 0.45, onHit: () => hitEffect(e, gain) });
}
function hitEffect(e, gain) {
  {
    e.flash = 1; sfx('hit');
    burst(e.x, GROUND - 120, L.accent, 26);
    floats.push({ text: `+${gain} XP`, x: e.x, y: GROUND - 260, t: 0, color: L.accent });
    if (e.kind !== 'boss') { e.alive = false; e.die = 0.001; boom(e); if (run.streak > 0 && run.streak % 3 === 0) drop(e); }
  }
}
function counter(e) {
  shots.push({ art: e.shot, x: e.x - 60, y: GROUND - 140, tx: hero.x + 20, ty: GROUND - 120, t: 0, dur: 0.5, flip: false, onHit: () => {
    hero.flash = 1; shake = 0.4; run.hearts--; sfx('hit'); hud();
    burst(hero.x, GROUND - 120, '#ff6b6b', 22);
    floats.push({ text: '−1 ❤️', x: hero.x, y: GROUND - 250, t: 0, color: '#ff6b6b' });
  } });
}
function boom(e) { burst(e.x, GROUND - 100, '#ffffff', 18); burst(e.x, GROUND - 100, L.accent, 18); }
function drop(e) { ents.push({ kind: 'pickup', art: 'pickup', x: e.x, y: GROUND - 160, vy: -260, alive: true, die: 0, flash: 0, passed: true }); }
function burst(x, y, color, n) {
  for (let i = 0; i < n && bits.length < 300; i++) { const a = Math.random() * Math.PI * 2, s = 120 + Math.random() * 320; bits.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 120, life: 0.5 + Math.random() * 0.5, t: 0, color, r: 2 + Math.random() * 4 }); }
}

function step(dt) {
  T += dt;
  if (hero.walk) {
    hero.x = Math.min(hero.target, hero.x + 300 * dt);
    if (hero.x >= hero.target - 0.5 && phase === 'walk') arrived();
  }
  hero.flash = Math.max(0, hero.flash - dt * 2.5); hero.kick = Math.max(0, hero.kick - dt * 3);
  for (const e of ents) {
    e.flash = Math.max(0, e.flash - dt * 3);
    if (e.die) e.die += dt;
    if (e.flee) e.flee += dt;
    if (e.kind === 'pickup') {
      if (e.vy != null) { e.vy += 900 * dt; e.y = Math.min(GROUND - 30, e.y + e.vy * dt); if (e.y >= GROUND - 30) e.vy = null; }
      if (e.alive && Math.abs(hero.x - e.x) < 60) { e.alive = false; run.hearts = Math.min(MAX_HEARTS, run.hearts + 1); sfx('coin'); floats.push({ text: `${L.pickup.name}: +1 ❤️`, x: e.x, y: GROUND - 200, t: 0, color: '#4ade80' }); burst(e.x, GROUND - 50, '#4ade80', 16); hud(); }
    }
  }
  for (const s of shots) {
    s.t += dt;
    if (s.ballistic) {
      s.vy += GRAV * dt; s.x += s.vx * dt; s.y += s.vy * dt;
      s.trail.push([s.x, s.y]); if (s.trail.length > 40) s.trail.shift();
      const hitT = s.target && s.x >= s.target.x - 30;
      if (!s.hit && (hitT || (s.vy > 0 && s.y >= GROUND - 10) || s.x > camX + W + 200)) { s.hit = true; s.onHit(s); }
    } else if (s.t >= s.dur && !s.hit) { s.hit = true; s.onHit(); }
  }
  shots = shots.filter((s) => !s.hit);
  for (const b of bits) { b.t += dt; b.vy += 500 * dt; b.x += b.vx * dt; b.y += b.vy * dt; }
  bits = bits.filter((b) => b.t < b.life);
  for (const b of bubbles) if (b.pop) b.pop += dt;
  bubbles = bubbles.filter((b) => !b.pop || b.pop < 0.4);
  for (const f of floats) f.t += dt;
  floats = floats.filter((f) => f.t < 1.4);
  shake = Math.max(0, shake - dt);
  const want = hero.x - W * 0.26;
  camX += (want - camX) * Math.min(1, dt * 4);
}

function sprite2d(key, x, yBottom, height, { frame = 0, flash = 0, alpha = 1, rot = 0, flip = false } = {}) {
  const a = art[key];
  if (!a) return;
  const w = height * (a.fw / a.fh);
  g.save();
  g.globalAlpha = alpha;
  g.translate(x, yBottom);
  if (rot) g.rotate(rot);
  if (flip) g.scale(-1, 1);
  const pad = a.frames > 1 ? height * 0.085 : 0; // rig frames leave room under the feet
  g.translate(0, pad);
  g.drawImage(a.img, (frame % a.frames) * a.fw, 0, a.fw, a.fh, -w / 2, -height, w, height);
  if (flash > 0) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = alpha * flash * 0.8; g.drawImage(a.img, (frame % a.frames) * a.fw, 0, a.fw, a.fh, -w / 2, -height, w, height); }
  g.restore();
}
function shadow(x, w) { g.fillStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.ellipse(x, GROUND + 4, w, w * 0.18, 0, 0, Math.PI * 2); g.fill(); }

function render() {
  g.setTransform(S, 0, 0, S, 0, 0);
  const sky = L?.sky || { top: '#1b2a4a', bottom: '#5a7bb5' };
  const gr = g.createLinearGradient(0, 0, 0, GROUND);
  gr.addColorStop(0, sky.top); gr.addColorStop(1, sky.bottom);
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  const sx = shake > 0 ? (Math.random() - 0.5) * 16 * shake : 0, sy = shake > 0 ? (Math.random() - 0.5) * 10 * shake : 0;
  g.translate(sx, sy);
  // Far layer: the F13 backdrop, tiled with every other copy mirrored so the seams match.
  if (art.backdrop) {
    const bh = art.paintedBg ? GROUND + 40 : GROUND * 0.95, bw = bh * (art.backdrop.width / art.backdrop.height), off = -((camX * 0.3) % (bw * 2));
    g.globalAlpha = art.paintedBg ? 1 : 0.92;
    for (let x = off - bw * 2; x < W + bw; x += bw * 2) {
      g.drawImage(art.backdrop, x, GROUND + (art.paintedBg ? 40 : 0) - bh, bw, bh);
      g.save(); g.translate(x + bw * 2, 0); g.scale(-1, 1); g.drawImage(art.backdrop, 0, GROUND + (art.paintedBg ? 40 : 0) - bh, bw, bh); g.restore();
    }
    g.globalAlpha = 1;
    const haze = g.createLinearGradient(0, GROUND - 120, 0, GROUND);
    haze.addColorStop(0, 'rgba(0,0,0,0)'); haze.addColorStop(1, 'rgba(0,0,0,.35)');
    g.fillStyle = haze; g.fillRect(0, GROUND - 120, W, 120);
  }
  // Ground: the lesson's color with a bright lip and scrolling stripes.
  const ground = L?.ground || '#3d5a3a';
  g.fillStyle = ground; g.fillRect(0, GROUND, W, H - GROUND);
  g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(0, GROUND, W, 5);
  g.fillStyle = 'rgba(0,0,0,.14)';
  for (let x = -((camX) % 90) - 90; x < W + 90; x += 90) { g.beginPath(); g.moveTo(x, GROUND + 5); g.lineTo(x + 40, GROUND + 5); g.lineTo(x + 10, H); g.lineTo(x - 30, H); g.fill(); }

  g.save();
  g.translate(-camX, 0);
  const tf = (fps) => Math.floor(T * fps);
  // Guardians, boss and pickups.
  for (const e of ents) {
    if (e.kind === 'pickup') { if (e.alive) { shadow(e.x, 18); sprite2d('pickup', e.x, e.y + 20 + Math.sin(T * 4) * 5, 60); } continue; }
    if (e.die > 0.8 || e.flee > 1.2) continue;
    const big = e.kind === 'boss', ht = big ? 300 : 210;
    const alpha = e.die ? Math.max(0, 1 - e.die / 0.8) : e.flee ? Math.max(0, 1 - e.flee / 1.2) : 1;
    const x = e.x + (e.flee ? e.flee * 420 : 0), y = GROUND - (e.die ? -e.die * 40 : 0);
    if (x - camX > W + 300 || x - camX < -300) continue;
    shadow(x, big ? 110 : 70);
    sprite2d(e.art, x, y + Math.sin(T * 2 + e.x) * 3, ht, { frame: tf(5), flash: e.flash, alpha, rot: e.die ? e.die * 1.2 : 0 });
    if (big && e.max && !e.die) {
      const bw = 200; g.fillStyle = '#000a'; g.fillRect(x - bw / 2, GROUND - ht - 40, bw, 12);
      g.fillStyle = '#ff3d7f'; g.fillRect(x - bw / 2 + 2, GROUND - ht - 38, (bw - 4) * Math.max(0, e.hp / e.max), 8);
    }
    // The question mark hovering over whoever blocks the road.
    if (e === current() && (phase === 'ask' || phase === 'feedback') && !e.die) {
      g.font = '800 44px "Bricolage Grotesque", sans-serif'; g.textAlign = 'center';
      g.fillStyle = L.accent; g.fillText('?', x, GROUND - ht - 50 + Math.sin(T * 5) * 6);
    }
  }
  // Hero.
  if (art.hero) {
    shadow(hero.x, 70);
    const bob = hero.walk ? 0 : Math.sin(T * 3) * 3;
    sprite2d('hero', hero.x - hero.kick * 14 - hero.flash * 20, GROUND + bob, 230, { frame: hero.walk ? tf(11) : 0, flash: hero.flash });
  }
  // Projectiles on an arc, with a glow trail.
  for (const s of shots) {
    if (s.ballistic) {
      g.strokeStyle = L.accent + '88'; g.lineWidth = 4; g.beginPath(); s.trail.forEach(([tx, ty], n) => (n ? g.lineTo(tx, ty) : g.moveTo(tx, ty))); g.stroke();
    }
    const p = Math.min(1, s.t / s.dur), x = s.ballistic ? s.x : s.x + (s.tx - s.x) * p, y = s.ballistic ? s.y : s.y + (s.ty - s.y) * p - Math.sin(p * Math.PI) * 60;
    g.save(); g.globalCompositeOperation = 'lighter';
    const glow = g.createRadialGradient(x, y, 0, x, y, 50); glow.addColorStop(0, s.art === 'shot' ? L.accent : '#ff6b6b'); glow.addColorStop(1, 'transparent');
    g.fillStyle = glow; g.globalAlpha = 0.6; g.fillRect(x - 50, y - 50, 100, 100); g.restore();
    sprite2d(s.art, x, y + 30, 70, { frame: tf(12) });
  }
  // Aiming guide for launch challenges: the first part of the real trajectory, as dots (like Angry Birds).
  if (aim && phase === 'ask') {
    const { speed, ang } = launchV(aim.e, aim.ch, aim.value);
    let x = hero.x + 50, y = GROUND - 120, vx = Math.cos(ang) * speed, vy = -Math.sin(ang) * speed;
    const D = aim.e.x - x;
    g.fillStyle = '#ffffff';
    for (let n = 0; n < 60; n++) {
      for (let k = 0; k < 3; k++) { vy += GRAV * 0.01; x += vx * 0.01; y += vy * 0.01; }
      if (x - (hero.x + 50) > D * 0.45 || y > GROUND) break;
      g.globalAlpha = 1 - n / 40; g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    // Target ring on the guardian.
    g.strokeStyle = L.accent; g.lineWidth = 4; g.setLineDash([10, 8]); g.beginPath(); g.arc(aim.e.x, GROUND - 100, 60 + Math.sin(T * 4) * 4, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
  }
  // Answer bubbles.
  for (const b of bubbles) {
    const a = b.pop ? Math.max(0, 1 - b.pop / 0.35) : 1;
    if (a <= 0) continue;
    const sc = b.pop ? 1 + b.pop * 1.5 : b.hover ? 1.06 : 1;
    const y = b.y + Math.sin(T * 2.2 + b.ph) * 8;
    g.save(); g.globalAlpha = a; g.translate(b.x, y); g.scale(sc, sc);
    g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 16; g.shadowOffsetY = 6;
    g.fillStyle = b.hover ? '#fffbea' : '#ffffff';
    g.beginPath(); g.roundRect(-b.w / 2, -b.h / 2, b.w, b.h, 22); g.fill();
    g.shadowColor = 'transparent';
    g.lineWidth = 5; g.strokeStyle = b.hover ? L.accent : '#1e1e2e22'; g.stroke();
    g.fillStyle = L.accent; g.beginPath(); g.arc(-b.w / 2 + 30, 0, 18, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#1a1600'; g.font = '800 20px "Bricolage Grotesque", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(b.label, -b.w / 2 + 30, 1);
    const lines = wrapText(b.text, b.w - 72, '700 19px "Bricolage Grotesque", sans-serif');
    g.fillStyle = '#1e1e2e'; g.textAlign = 'left';
    lines.forEach((ln, k) => g.fillText(ln, -b.w / 2 + 56, (k - (lines.length - 1) / 2) * 22));
    g.restore();
  }
  g.textBaseline = 'alphabetic';
  // Slingshot band while the kid pulls back.
  if (sling && aim) {
    const hx = hero.x + 50, hy = GROUND - 120;
    g.strokeStyle = '#ffffffcc'; g.lineWidth = 5; g.beginPath(); g.moveTo(hx, hy); g.lineTo(sling.x, sling.y); g.stroke();
    g.fillStyle = L.accent; g.beginPath(); g.arc(sling.x, sling.y, 14, 0, Math.PI * 2); g.fill();
  }
  // Particles.
  g.save(); g.globalCompositeOperation = 'lighter';
  for (const b of bits) { g.globalAlpha = 1 - b.t / b.life; g.fillStyle = b.color; g.beginPath(); g.arc(b.x, b.y, b.r, 0, Math.PI * 2); g.fill(); }
  g.restore();
  for (const f of floats) {
    g.globalAlpha = Math.max(0, 1 - f.t / 1.4);
    g.font = '800 30px "Bricolage Grotesque", sans-serif'; g.textAlign = 'center';
    g.lineWidth = 6; g.strokeStyle = '#000a'; g.strokeText(f.text, f.x, f.y - f.t * 60);
    g.fillStyle = f.color; g.fillText(f.text, f.x, f.y - f.t * 60);
    g.globalAlpha = 1;
  }
  g.restore();
  if (phase === 'build' || phase === 'intro') {
    g.font = '800 34px "Bricolage Grotesque", sans-serif'; g.textAlign = 'center'; g.fillStyle = '#fff';
    g.fillText(phase === 'build' ? 'F13 is drawing your world…' : L.title, W / 2, 110);
    if (phase === 'intro') { g.font = '400 20px "Bricolage Grotesque", sans-serif'; g.fillStyle = '#ffffffcc'; g.fillText(L.tagline, W / 2, 145); }
  }
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!document.hidden && W) { step(dt); render(); }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// ---------- Stage input: shoot bubbles, pull the slingshot ----------
let sling = null;
const toWorld = (ev) => { const r = cv.getBoundingClientRect(); return { x: ((ev.clientX - r.left) * dpr) / S + camX, y: ((ev.clientY - r.top) * dpr) / S }; };
const bubbleAt = (p) => bubbles.find((b) => !b.pop && Math.abs(p.x - b.x) < b.w / 2 && Math.abs(p.y - b.y) < b.h / 2 + 10);
cv.addEventListener('pointermove', (ev) => {
  const p = toWorld(ev);
  for (const b of bubbles) b.hover = false;
  const b = phase === 'ask' && bubbleAt(p);
  if (b) b.hover = true;
  cv.style.cursor = b ? 'pointer' : aim && phase === 'ask' ? 'grab' : 'default';
  if (sling && aim) {
    sling = p;
    const dx = hero.x + 50 - p.x, dy = p.y - (GROUND - 120), len = Math.hypot(dx, dy);
    if (aim.ch.param === 'angle') { if (len > 20) aim.set((Math.atan2(dy, Math.max(1, dx)) * 180) / Math.PI); }
    else aim.set(aim.ch.min + (Math.min(260, len) / 260) * (aim.ch.max - aim.ch.min));
  }
});
cv.addEventListener('pointerdown', (ev) => {
  if (phase !== 'ask') return;
  const p = toWorld(ev);
  const b = bubbleAt(p);
  if (b) { b.chosen = true; hero.kick = 1; b.onPick(); return; }
  if (aim) { sling = p; cv.setPointerCapture(ev.pointerId); cv.style.cursor = 'grabbing'; }
});
cv.addEventListener('pointerup', () => { if (sling && aim) { sling = null; aim.go(); } sling = null; });

// ---------- Controls ----------
addEventListener('keydown', (e) => {
  // Inputs, text areas and sliders handle their own Enter (submitting); never let that same press also hit Continue.
  if (/^(TEXTAREA|INPUT)$/.test(e.target.tagName)) return;
  if (phase === 'feedback' && e.key === 'Enter') { e.preventDefault(); run?.cont?.(); return; }
  if (phase === 'ask') {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); run?.submit?.(); return; }
    if (e.key.length === 1) answerKeys?.(e.key);
  }
});
$('mute').onclick = () => { muted = !muted; $('mute').textContent = muted ? '🔇' : '🔊'; if (muted) speaking?.pause(); };
$('share').onclick = () => L && share();
window.__learn = () => ({ phase, run, L, ents, hero });

function route() {
  const m = location.hash.match(/^#l=([\w-]+)/);
  if (m) { if (L?.id !== m[1]) open(m[1]); }
  else show('home');
}
addEventListener('hashchange', route);
route();
