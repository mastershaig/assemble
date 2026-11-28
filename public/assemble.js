// Assemble: photo/sketch or description → separate vector parts (shared parts engine) → Gemini plans the assembly
// order, inventory and hardware → a wordless IKEA-style manual (cover, inventory, numbered steps with arrows, done)
// and an animated assembly.
import { api, el, load, shrink, vectorizeParts, f13Groups, geometry, partSvg } from './engine.js';

const $ = (id) => document.getElementById(id);
if (/^#g=/.test(location.hash)) location.replace('/studio' + location.hash); // old Spawn studio share links
const SAMPLES = [['📷 Side table photo', '/samples/side-table.png'], ['📷 Bookcase photo', '/samples/bookcase.jpg'], ['✏️ Stool sketch', '/samples/stool-sketch.png'], ['✏️ Chair sketch', '/samples/chair-sketch.png']];
const CHIPS = [
  ['Bookshelf', 'A bookshelf with two side panels, three shelves, a back panel and a top panel'],
  ['Bedside table', 'A bedside table with a top, four legs, a drawer box with a front panel and a round knob'],
  ['Bar stool', 'A bar stool with a round seat, four legs, a footrest ring and cross braces'],
  ['Kids desk', 'A kids desk with a desktop, two side panels, a back rail and a small shelf'],
  ['TV bench', 'A low TV bench with a top, a bottom panel, two sides, a middle divider and two sliding doors'],
  ['Coat rack', 'A standing coat rack with a round base, a central pole and six hooks at the top'],
];
const PAGE = { w: 210, h: 297 };

for (const [label, url] of SAMPLES) $('samples').append(el('button', { className: 'chip', type: 'button', textContent: label, onclick: async () => fromFile(await fetch(url).then((r) => r.blob())) }));
for (const [label, text] of CHIPS) $('chips').append(el('button', { className: 'chip', type: 'button', textContent: label, onclick: () => { $('desc').value = text; fromText(text); } }));
$('ask').onsubmit = (e) => { e.preventDefault(); const v = $('desc').value.trim(); if (v) fromText(v); };
$('file').onchange = () => { const f = $('file').files[0]; if (f) fromFile(f); };
const drop = $('drop');
drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
drop.ondragleave = () => drop.classList.remove('over');
drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) fromFile(f); };
addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/')); if (f && !$('home').classList.contains('hidden')) fromFile(f); });
$('new').onclick = () => { $('result').classList.add('hidden'); $('home').classList.remove('hidden'); };
$('print').onclick = () => print();

function stepper() {
  $('steps').replaceChildren(); $('steps').classList.remove('hidden');
  return (label) => {
    const t0 = performance.now(), row = el('div', { className: 'step' }, el('i'), el('span', { textContent: label }), el('small'));
    $('steps').append(row);
    return { done: (n) => { row.classList.add('done'); row.lastChild.textContent = n ?? `${((performance.now() - t0) / 1000).toFixed(1)}s`; }, fail: () => row.classList.add('fail') };
  };
}
function fail(e) { $('steps').append(el('p', { textContent: `Something went wrong: ${e.message}` })); setTimeout(() => { $('steps').classList.add('hidden'); $('home').classList.remove('hidden'); }, 4000); }

let M = null; // the manual: { plan, groups, steps: [{ add: [gi], hardware, tool }], inventory, hardware, tools, title }

async function fromText(description) {
  $('home').classList.add('hidden'); $('result').classList.add('hidden');
  const step = stepper();
  const s1 = step('Gemini lists the parts');
  let plan;
  try { plan = await api('/api/patent/plan', { description }); s1.done(`${plan.parts.length} parts`); } catch (e) { s1.fail(); return fail(e); }
  let groups;
  try { groups = await f13Groups(plan, step, { style: 'IKEA-style assembly instruction drawing, isometric 3/4 view, simple clean outlines' }); } catch (e) { return fail(e); }
  build({ plan, groups, step, sub: `${groups.length} parts drawn by F13 Espresso as named vectors` });
}

async function fromFile(blob) {
  if (blob.type && !blob.type.startsWith('image/') && blob.type !== 'application/octet-stream') { $('dropNote').textContent = 'Please choose an image: a photo, sketch or render.'; return; }
  $('home').classList.add('hidden'); $('result').classList.add('hidden');
  const step = stepper();
  const photo = await shrink(blob);
  const s1 = step('Gemini looks at the photo: object and parts');
  const s2 = step('Gemini redraws it as a manual-style line drawing');
  let plan, art;
  try {
    [plan, art] = await Promise.all([
      api('/api/patent/photo', { image: photo, mode: 'manual' }).then((p) => { s1.done(`${p.parts.length} parts`); return p; }),
      api('/api/patent/lineart', { image: photo, style: 'manual' }).then((a) => { s2.done(); return a.image; }),
    ]);
  } catch (e) { s1.fail(); s2.fail(); return fail(e); }
  const s3 = step('Gemini vision finds each part on the drawing');
  let found = [];
  try { found = (await api('/api/patent/locate', { image: art, parts: plan.parts })).parts || []; s3.done(`${found.length} found`); } catch { s3.fail(); }
  const s4 = step('Turning every part into its own vector drawing');
  let groups;
  try { groups = await vectorizeParts(art, found); s4.done(`${groups.length} parts`); } catch (e) { s4.fail(); return fail(e); }
  build({ plan, groups, step, photo, art, sub: 'From your photo · parts found by Gemini vision · vectorised in the browser' });
}

async function build({ plan, groups, step, photo, art, sub }) {
  geometry(groups);
  const s = step('Gemini plans the assembly order, inventory and hardware');
  let a;
  try { a = await api('/api/patent/assembly', { object: plan.object, parts: groups.map((g) => g.name), category: plan.category }); s.done(`${a.steps?.length || 0} steps${a.category ? ` · matched “${a.category}”` : ''}`); }
  catch { a = {}; s.fail(); }
  // Map the plan onto our parts; anything left out goes into the last step, so every part is assembled.
  const idx = (name) => { const n = String(name).toLowerCase(); let i = groups.findIndex((g) => g.name.toLowerCase() === n); if (i < 0) i = groups.findIndex((g) => g.name.toLowerCase().includes(n) || n.includes(g.name.toLowerCase())); return i; };
  const used = new Set();
  let steps = (a.steps || []).map((st) => ({ ...st, add: (st.add || []).map(idx).filter((i) => i >= 0 && !used.has(i) && used.add(i)) })).filter((st) => st.add.length);
  const left = groups.map((g, i) => i).filter((i) => !used.has(i));
  if (!steps.length) steps = groups.map((g, i) => i).sort((x, y) => groups[y].area - groups[x].area).map((i) => ({ add: [i], hardware: [], tool: 'none' }));
  else if (left.length) steps[steps.length - 1].add.push(...left);
  const count = (i) => { const v = (a.inventory || []).find((x) => idx(x.part) === i); if (v && +v.count === 0) return 0; return Math.max(1, Math.min(24, +v?.count || 1)); };
  // Identical pieces are drawn separately (four legs) but listed once in the inventory with their count.
  const counts = groups.map((g, i) => count(i)), firstOf = new Map();
  groups.forEach((g, i) => { const k = g.name.toLowerCase(); if (firstOf.has(k)) { counts[firstOf.get(k)] = Math.max(counts[firstOf.get(k)], counts[i] > 1 ? counts[i] : 0) || counts[firstOf.get(k)]; counts[i] = 0; } else firstOf.set(k, i); });
  M = { photo, plan, groups, steps, title: (a.title || plan.object).toUpperCase(), counts, hardware: (a.hardware || []).slice(0, 6), tools: (a.tools || []).filter((t) => t && t !== 'none').slice(0, 3), people: a.people || 1, category: a.category, like: a.like, notes: (a.notes || []).map(String).slice(0, 4) };
  let tx = 0, ty = 0, tw = 0; for (const g of groups) { tx += g.cx * g.area; ty += g.cy * g.area; tw += g.area; }
  M.center = { x: tx / tw, y: ty / tw };
  pages();
  $('steps').classList.add('hidden'); $('result').classList.remove('hidden');
  $('rtitle').textContent = M.title;
  $('rsub').textContent = `${plan.object} · ${groups.length} parts · ${steps.length} steps${M.category ? ` · knowledge base: ${M.category}, like ${M.like}` : ''} · ${sub}`;
  $('source').classList.toggle('hidden', !photo);
  if (photo) for (const [id, src, alt] of [['srcPhoto', photo, 'Your photo'], ['srcArt', art, 'Manual-style line art made from the photo']]) { $(id).querySelector('img')?.remove(); $(id).prepend(el('img', { src, alt })); }
  window.scrollTo(0, 0);
}

// ---------- Drawing ----------
// A scene: parts already assembled (grey), parts arriving this step (black, pulled out along an arrow), fit into a box.
function scene(done, arriving, box, t = 0) {
  const { groups } = M;
  const all = [...done, ...arriving];
  if (!done.length) t = 1; // the first parts are simply placed, nothing to attach them to yet
  const ghost = groups.map((g, i) => i).filter((i) => !all.includes(i));
  // Where arriving parts come from: away from what is already built (or from above for the first part).
  let bx = 0, by = 0, bw = 0; for (const i of done) { bx += groups[i].cx * groups[i].area; by += groups[i].cy * groups[i].area; bw += groups[i].area; }
  const base = bw ? { x: bx / bw, y: by / bw } : { x: M.center.x, y: M.center.y + 1 };
  let ox0 = Infinity, oy0 = Infinity, ox1 = -Infinity, oy1 = -Infinity;
  for (const g of groups) { ox0 = Math.min(ox0, g.bx0); oy0 = Math.min(oy0, g.by0); ox1 = Math.max(ox1, g.bx1); oy1 = Math.max(oy1, g.by1); }
  const size = Math.max(ox1 - ox0, oy1 - oy0);
  const off = {};
  for (const i of arriving) {
    const g = groups[i];
    let dx = g.cx - base.x, dy = g.cy - base.y; const L = Math.hypot(dx, dy);
    if (L < size * 0.05) { dx = 0; dy = -1; } else { dx /= L; dy /= L; }
    // Bias upward a little: parts are usually lowered or pushed onto what is built.
    dy -= 0.35; const L2 = Math.hypot(dx, dy); dx /= L2; dy /= L2;
    const dist = size * 0.42 * (1 - t);
    off[i] = { x: dx * dist, y: dy * dist };
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const i of [...all, ...ghost]) { const g = groups[i], o = off[i] || { x: 0, y: 0 }; x0 = Math.min(x0, g.bx0 + o.x, g.bx0); y0 = Math.min(y0, g.by0 + o.y, g.by0); x1 = Math.max(x1, g.bx1 + o.x, g.bx1); y1 = Math.max(y1, g.by1 + o.y, g.by1); }
  const s = Math.min(box.w / (x1 - x0), box.h / (y1 - y0), 2.6);
  const fx = box.x + (box.w - (x1 - x0) * s) / 2 - x0 * s, fy = box.y + (box.h - (y1 - y0) * s) / 2 - y0 * s;
  let svg = '';
  // Parts still to come, as a faint ghost, so every step shows the whole piece.
  for (const i of ghost) svg += `<g opacity="0.12" transform="translate(${(fx).toFixed(2)} ${(fy).toFixed(2)}) scale(${s.toFixed(4)})">${partSvg(groups[i], s)}</g>`;
  for (const i of done) svg += `<g opacity="0.38" transform="translate(${(fx).toFixed(2)} ${(fy).toFixed(2)}) scale(${s.toFixed(4)})">${partSvg(groups[i], s)}</g>`;
  for (const i of arriving) {
    const g = groups[i], o = off[i];
    if (Math.hypot(o.x, o.y) > size * 0.04) {
      // Motion arrow from the arriving part to where it goes.
      const ax = fx + (g.cx + o.x * 0.78) * s, ay = fy + (g.cy + o.y * 0.78) * s, bx2 = fx + (g.cx + o.x * 0.18) * s, by2 = fy + (g.cy + o.y * 0.18) * s;
      const ang = Math.atan2(by2 - ay, bx2 - ax), h = 4.2;
      svg += `<line x1="${ax.toFixed(2)}" y1="${ay.toFixed(2)}" x2="${bx2.toFixed(2)}" y2="${by2.toFixed(2)}" stroke="#000" stroke-width="1.1" stroke-dasharray="2.2 1.6"/>`;
      svg += `<path d="M${bx2.toFixed(2)} ${by2.toFixed(2)} L${(bx2 - h * Math.cos(ang - 0.45)).toFixed(2)} ${(by2 - h * Math.sin(ang - 0.45)).toFixed(2)} L${(bx2 - h * Math.cos(ang + 0.45)).toFixed(2)} ${(by2 - h * Math.sin(ang + 0.45)).toFixed(2)}Z" fill="#000"/>`;
    }
    svg += `<g transform="translate(${(fx + o.x * s).toFixed(2)} ${(fy + o.y * s).toFixed(2)}) scale(${s.toFixed(4)})">${partSvg(g, s)}</g>`;
  }
  return svg;
}
function partAlone(i, box) { const g = M.groups[i]; const s = Math.min(box.w / (g.bx1 - g.bx0), box.h / (g.by1 - g.by0), 3); const fx = box.x + (box.w - (g.bx1 - g.bx0) * s) / 2 - g.bx0 * s, fy = box.y + (box.h - (g.by1 - g.by0) * s) / 2 - g.by0 * s; return `<g transform="translate(${fx.toFixed(2)} ${fy.toFixed(2)}) scale(${s.toFixed(4)})">${partSvg(g, s)}</g>`; }

// Simple hardware and tool glyphs, drawn in a 20×20 box at (x, y).
function glyph(type, x, y, k = 1) {
  const t = String(type).toLowerCase(), g = (b) => `<g transform="translate(${x} ${y}) scale(${k})" fill="none" stroke="#000" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round">${b}</g>`;
  if (t.includes('screw') || t.includes('bolt')) return g('<path d="M5 3h10v3H5z" fill="#000"/><path d="M8 6v12l2 2 2-2V6"/><path d="M8 9l4 1M8 12l4 1M8 15l4 1"/>');
  if (t.includes('dowel')) return g('<rect x="7" y="2" width="6" height="16" rx="3"/><path d="M7 7h6M7 13h6"/>');
  if (t.includes('cam')) return g('<circle cx="10" cy="10" r="7"/><path d="M6 10h8"/>');
  if (t.includes('nail')) return g('<path d="M5 3h10"/><path d="M10 3v14l-1 2"/>');
  if (t.includes('bracket')) return g('<path d="M4 4v12h12"/><path d="M4 4h4v8h8v4"/>');
  if (t.includes('hinge')) return g('<rect x="3" y="4" width="6" height="12"/><rect x="11" y="4" width="6" height="12"/><path d="M10 4v12"/>');
  if (t.includes('glue')) return g('<path d="M7 7h6v11H7z"/><path d="M9 7V3h2v4"/>');
  if (t.includes('allen')) return g('<path d="M6 3v12h8" stroke-width="2.4"/>');
  if (t.includes('screwdriver')) return g('<path d="M10 2v8" stroke-width="1.6"/><rect x="7" y="10" width="6" height="8" rx="2" fill="#000"/>');
  if (t.includes('hammer')) return g('<path d="M4 4h10v4H4z" fill="#000"/><path d="M10 8v10" stroke-width="2"/>');
  return g('<circle cx="10" cy="10" r="6"/>');
}
// IKEA-style info pictograms: soft surface, two people, anchor to wall, check stability.
function note(kind, x, y) {
  const t = String(kind).toLowerCase(), box = `<rect x="${x}" y="${y}" width="26" height="26" rx="3" fill="none" stroke="#000" stroke-width="0.6"/>`;
  if (t.includes('soft')) return box + `<g transform="translate(${x + 3} ${y + 6})"><path d="M0 14h20" stroke="#000" stroke-width="1.2"/><path d="M1 13c3-3 15-3 18 0" fill="none" stroke="#000" stroke-width="1"/><rect x="5" y="4" width="10" height="6" fill="#000"/></g>`;
  if (t.includes('two') || t.includes('people')) return box + person(x + 3, y + 3) + person(x + 13, y + 3);
  if (t.includes('wall') || t.includes('anchor')) return box + `<g transform="translate(${x + 3} ${y + 3})" fill="none" stroke="#000" stroke-width="1.1"><path d="M2 0v20"/><rect x="6" y="3" width="9" height="15"/><path d="M2 5h4M2 15h4"/></g>`;
  return box + `<g transform="translate(${x + 3} ${y + 3})" fill="none" stroke="#000" stroke-width="1.1"><path d="M10 2l9 16H1z"/><path d="M10 8v5M10 15v1"/></g>`;
}
const person = (x, y) => `<g transform="translate(${x} ${y})" fill="#000"><circle cx="6" cy="4" r="3.2"/><path d="M1.5 20v-8a4.5 4.5 0 0 1 9 0v8z"/></g>`;
const page = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PAGE.w} ${PAGE.h}" width="${PAGE.w}mm" height="${PAGE.h}mm"><rect width="${PAGE.w}" height="${PAGE.h}" fill="#fff"/>${body}</svg>`;
const T = (x, y, txt, size, w = 800, anchor = 'start') => `<text x="${x}" y="${y}" font-family="Noto Sans, Arial, sans-serif" font-size="${size}" font-weight="${w}" text-anchor="${anchor}" fill="#000">${String(txt).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</text>`;

function pages() {
  const { groups, steps } = M;
  const all = groups.map((g, i) => i);
  const inventory = all.filter((i) => M.counts[i] > 0);
  const out = [];
  // Cover: name, the finished piece, people and tools needed.
  let cover = T(16, 34, M.title, 22) + scene(all, [], { x: 18, y: 50, w: 174, h: 170 });
  cover += person(18, 250); if (M.people > 1) cover += person(32, 250);
  M.tools.forEach((t, k) => { cover += glyph(t, 60 + k * 26, 250, 1.1); });
  M.notes.forEach((n, k) => { cover += note(n, 196 - (k + 1) * 30, 246); });
  cover += `<line x1="16" y1="280" x2="194" y2="280" stroke="#000" stroke-width="0.4"/>` + T(16, 288, 'Drawn with F13 Espresso · Assemble', 4, 400);
  out.push(page(cover));
  // Inventory: every part with its count, then hardware.
  let inv = '';
  const cols = 3, cw = 58, ch = 50;
  inventory.forEach((i, k) => {
    const x = 14 + (k % cols) * (cw + 5), y = 18 + Math.floor(k / cols) * (ch + 6);
    inv += `<rect x="${x}" y="${y}" width="${cw}" height="${ch}" rx="3" fill="none" stroke="#000" stroke-width="0.4"/>` + partAlone(i, { x: x + 6, y: y + 5, w: cw - 12, h: ch - 18 }) + T(x + 5, y + ch - 4, `${M.counts[i]}x`, 7) + T(x + cw - 4, y + ch - 4, String(100231 + k * 17), 3.6, 400, 'end');
  });
  const hy = 18 + Math.ceil(inventory.length / cols) * (ch + 6) + 4;
  M.hardware.forEach((h, k) => {
    const x = 14 + (k % 3) * 63, y = hy + Math.floor(k / 3) * 34;
    inv += `<rect x="${x}" y="${y}" width="58" height="28" rx="3" fill="none" stroke="#000" stroke-width="0.4"/>` + glyph(h.type, x + 5, y + 4, 1) + T(x + 30, y + 15, `${h.count}x`, 7) + T(x + 30, y + 23, h.size || '', 3.6, 400);
  });
  out.push(page(inv));
  // Steps: what is built so far (grey), the next parts arriving (black) with arrows, hardware and tool for this step.
  const built = [];
  steps.forEach((st, n) => {
    let body = T(14, 34, n + 1, 26);
    const hw = (st.hardware || []).filter((h) => h && h.count);
    hw.forEach((h, k) => { const x = 120 + k * 36; body += `<rect x="${x}" y="14" width="32" height="26" rx="3" fill="none" stroke="#000" stroke-width="0.5"/>` + glyph(h.type, x + 2, 17, 1) + T(x + 21, 32, `${h.count}x`, 5.5, 800, 'middle'); });
    if (st.tool && st.tool !== 'none') body += glyph(st.tool, 92, 16, 1.1);
    body += scene([...built], st.add, { x: 16, y: 54, w: 178, h: 220 });
    out.push(page(body));
    built.push(...st.add);
  });
  // Done.
  let fin = scene(all, [], { x: 18, y: 40, w: 174, h: 200 }) + `<circle cx="105" cy="262" r="12" fill="none" stroke="#000" stroke-width="1.6"/><path d="M99 262l4.5 4.5L112 257" fill="none" stroke="#000" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
  out.push(page(fin));
  M.pages = out;
  $('pages').replaceChildren(...out.map((svg, k) => { const d = el('div', { className: 'page', role: 'img', ariaLabel: k === 0 ? 'Cover' : k === 1 ? 'Parts and hardware' : k === out.length - 1 ? 'Finished' : `Step ${k - 1}` }); d.innerHTML = svg; return d; }));
}

// ---------- Video player: play / pause, step back and forth, scrub, captions, voice, 3D tilt ----------
const MOVE = 1.7, HOLD = 1.9, STEP = MOVE + HOLD; // seconds per step: parts move in, then hold
let vid = { t: 0, playing: false, speed: 1, tilt: true, voice: false, last: 0, said: -1, d3: false };
let raf = 0;
const total = () => M.steps.length * STEP + 1.5;
const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
function caption(n) {
  const st = M.steps[n]; if (!st) return 'Done. Enjoy it!';
  if (st.say) return st.say;
  const names = st.add.map((i) => M.groups[i].name).join(', '), hw = (st.hardware || []).map((h) => `${h.count} ${h.type}${h.count > 1 ? 's' : ''}`).join(' and ');
  return `Add the ${names}${hw ? ` with ${hw}` : ''}${st.tool && st.tool !== 'none' ? ` using the ${st.tool}` : ''}.`;
}
function frame() {
  const { steps } = M, n = Math.min(steps.length, Math.floor(vid.t / STEP)), local = vid.t - n * STEP;
  const box = { x: 10, y: 8, w: 190, h: 150 };
  const built = steps.slice(0, n).flatMap((s) => s.add);
  let svg;
  if (n >= steps.length) svg = scene(M.groups.map((g, i) => i), [], box);
  else svg = scene(built, steps[n].add, box, ease(local / MOVE));
  // A soft floor shadow gives the drawing depth; the 3D tilt slowly orbits the camera.
  $('stage').innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 170" width="100%"><defs><radialGradient id="fl" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#000" stop-opacity=".14"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs><ellipse cx="105" cy="160" rx="80" ry="7" fill="url(#fl)"/>${svg}</svg>`;
  if (vid.d3 && G3) frame3d(n, n < steps.length ? ease(local / MOVE) : 1);
  $('stage').style.transform = vid.tilt ? `rotateX(${8 + 3 * Math.sin(vid.t * 0.5)}deg) rotateY(${-14 * Math.sin(vid.t * 0.35)}deg)` : 'none';
  $('capStep').textContent = n < steps.length ? n + 1 : '✓';
  $('capText').textContent = caption(n);
  $('scrub').value = Math.round((vid.t / total()) * 1000);
  const f = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
  $('clock').textContent = `${f(vid.t)} / ${f(total())} · step ${Math.min(n + 1, steps.length)} of ${steps.length}`;
  if (vid.voice && vid.said !== n && vid.playing) { vid.said = n; speak(caption(n)); }
}
function tick(now) {
  const dt = Math.min(0.1, (now - (vid.last || now)) / 1000); vid.last = now;
  if (vid.playing) { vid.t = Math.min(total(), vid.t + dt * vid.speed); if (vid.t >= total()) setPlaying(false); }
  frame();
  raf = requestAnimationFrame(tick);
}
function setPlaying(on) { vid.playing = on; $('pp').textContent = on ? '⏸' : '▶'; if (!on) stopVoice(); }
function seek(t) { vid.t = Math.max(0, Math.min(total(), t)); vid.said = -1; frame(); }
function stepTo(d) { const n = Math.floor(vid.t / STEP); const into = vid.t - n * STEP; seek((d < 0 && into > 0.6 ? n : n + d) * STEP); }
function play() {
  $('player').classList.remove('hidden');
  $('marks').replaceChildren(...M.steps.map((s, k) => el('i', { style: `left:${((k * STEP) / total()) * 100}%` })));
  vid.t = 0; vid.said = -1; vid.last = 0; setPlaying(true);
  cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
  $('pp').focus();
}
// Voice: Gradium via /api/voice (browser speech as a fallback).
let audio = null; const voices = new Map();
function speak(text) {
  stopVoice();
  if (!voices.has(text)) voices.set(text, fetch('/api/voice', { method: 'POST', body: JSON.stringify({ text }) }).then((r) => (r.status === 200 ? r.blob() : null)).then((b) => b && URL.createObjectURL(b)).catch(() => null));
  voices.get(text).then((url) => { if (!vid.voice || !vid.playing) return; if (url) { audio = new Audio(url); audio.playbackRate = Math.min(1.3, vid.speed); audio.play().catch(() => {}); } else speechSynthesis.speak(new SpeechSynthesisUtterance(text)); });
}
function stopVoice() { audio?.pause(); speechSynthesis.cancel(); }
$('play').onclick = () => M && play();
$('pp').onclick = () => { if (vid.t >= total()) seek(0); setPlaying(!vid.playing); };
$('prev').onclick = () => stepTo(-1);
$('next').onclick = () => stepTo(1);
$('scrub').oninput = () => { setPlaying(false); seek((+$('scrub').value / 1000) * total()); };
$('speed').onclick = () => { vid.speed = vid.speed === 1 ? 1.5 : vid.speed === 1.5 ? 0.5 : 1; $('speed').textContent = `${vid.speed}×`; };
$('tilt3d').onclick = async () => {
  if (vid.d3) { vid.d3 = false; } else {
    $('tilt3d').textContent = '3D…';
    try { await init3d(); vid.d3 = true; } catch (e) { $('capText').textContent = `3D model unavailable: ${e.message}`; }
    $('tilt3d').textContent = '3D';
  }
  $('tilt3d').setAttribute('aria-pressed', vid.d3);
  $('stage').classList.toggle('hidden', vid.d3); $('stage3').classList.toggle('hidden', !vid.d3); $('spin').classList.toggle('hidden', !vid.d3);
  if (vid.d3) { G3.resize(); frame(); }
};
$('spin').onclick = () => { if (!G3) return; G3.controls.autoRotate = !G3.controls.autoRotate; $('spin').setAttribute('aria-pressed', G3.controls.autoRotate); };
$('voice').onclick = () => { vid.voice = !vid.voice; vid.said = -1; $('voice').setAttribute('aria-pressed', vid.voice); $('voice').textContent = vid.voice ? '🔊' : '🔇'; if (!vid.voice) stopVoice(); };
$('close').onclick = () => { setPlaying(false); cancelAnimationFrame(raf); $('player').classList.add('hidden'); };
addEventListener('keydown', (e) => {
  if ($('player').classList.contains('hidden') || /INPUT|TEXTAREA/.test(e.target.tagName) && e.target.id !== 'scrub') return;
  if (e.key === ' ') { e.preventDefault(); $('pp').click(); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); stepTo(-1); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); stepTo(1); }
  else if (e.key === 'j') seek(vid.t - 3);
  else if (e.key === 'l') seek(vid.t + 3);
  else if (e.key === 'Escape') $('close').click();
});

// ---------- True 3D: Gemini rebuilds the piece from boxes and cylinders (cm); three.js plays the same steps ----------
let G3 = null;
async function init3d() {
  if (G3 && G3.manual === M) return;
  const names = [...new Set(M.groups.map((g) => g.name))];
  const r = await api('/api/patent/model3d', { object: M.plan.object, parts: names, category: M.category, image: M.photo || undefined });
  if (!Array.isArray(r.parts) || !r.parts.length) throw new Error('no 3D parts');
  const THREE = await import('three');
  const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
  if (G3) { G3.renderer.dispose(); $('stage3').replaceChildren(); }
  const box = $('stage3');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0xffffff);
  box.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d4cc, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(1.2, 2.4, 1.6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShadowMaterial({ opacity: 0.16 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  // Step of every named part, so the 3D pieces arrive in the same order as the manual.
  const stepOf = new Map(); M.steps.forEach((st, k) => st.add.forEach((i) => { const nm = M.groups[i].name.toLowerCase(); if (!stepOf.has(nm)) stepOf.set(nm, k); }));
  const findStep = (part) => { const p = String(part).toLowerCase(); if (stepOf.has(p)) return stepOf.get(p); for (const [k, v] of stepOf) if (k.includes(p) || p.includes(k)) return v; return M.steps.length - 1; };
  const items = [];
  const cm = 0.01;
  for (const q of r.parts) {
    const isCyl = q.shape === 'cylinder';
    const sz = (q.size || []).map(Number);
    const geo = isCyl ? new THREE.CylinderGeometry(Math.max(0.3, sz[0] || 1.5) * cm, Math.max(0.3, sz[0] || 1.5) * cm, Math.max(0.5, sz[1] || 40) * cm, 20) : new THREE.BoxGeometry(Math.max(0.3, sz[0] || 10) * cm, Math.max(0.3, sz[1] || 2) * cm, Math.max(0.3, sz[2] || 10) * cm);
    const mat = new THREE.MeshStandardMaterial({ color: /^#[0-9a-f]{6}$/i.test(q.color || '') ? q.color : '#e9e4da', roughness: 0.75, transparent: true });
    const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = true;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), new THREE.LineBasicMaterial({ color: 0x111111, transparent: true }));
    mesh.add(edges);
    const rot = (q.rot || [0, 0, 0]).map((d) => (Number(d) || 0) * Math.PI / 180); mesh.rotation.set(rot[0], rot[1], rot[2]);
    const pos = (q.pos || [0, 0, 0]).map((v) => (Number(v) || 0) * cm);
    const final = new THREE.Vector3(pos[0], pos[1], pos[2]);
    mesh.position.copy(final); scene.add(mesh);
    items.push({ mesh, edges, final, step: findStep(q.part) });
  }
  const bb = new THREE.Box3(); items.forEach((it) => bb.expandByObject(it.mesh));
  const center = bb.getCenter(new THREE.Vector3()), size = bb.getSize(new THREE.Vector3()).length();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
  camera.position.set(center.x + size * 1.1, center.y + size * 0.8, center.z + size * 1.5);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(center); controls.enableDamping = true; controls.autoRotate = true; controls.autoRotateSpeed = 1.2; controls.update();
  const resize = () => { const w = box.clientWidth || 760, h = box.clientHeight || 420; renderer.setSize(w, h, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'; camera.aspect = w / h; camera.updateProjectionMatrix(); };
  addEventListener('resize', resize);
  G3 = { manual: M, THREE, renderer, scene, camera, controls, items, center, size, resize };
}
function frame3d(n, e) {
  const { items, size, controls, renderer, scene, camera, THREE } = G3;
  // Where the arriving pieces come from: away from what is already built, and from above.
  const built = items.filter((it) => it.step < n);
  const base = built.length ? built.reduce((a, it) => a.add(it.final), new THREE.Vector3()).multiplyScalar(1 / built.length) : G3.center.clone().setY(0);
  for (const it of items) {
    let op = 1;
    it.mesh.position.copy(it.final);
    if (it.step > n) op = 0.07;
    else if (it.step === n) {
      const dir = it.final.clone().sub(base); dir.y = Math.max(dir.y, 0) + size * 0.25; if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0);
      dir.normalize(); it.mesh.position.addScaledVector(dir, size * 0.45 * (1 - e));
    }
    it.mesh.material.opacity = op; it.edges.material.opacity = op < 1 ? 0.15 : 1; it.mesh.castShadow = op === 1;
  }
  controls.update();
  renderer.render(scene, camera);
}

window.__man = () => M;
window.__g3 = () => G3;
