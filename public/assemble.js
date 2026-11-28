// Assemble: photo/sketch or description → separate vector parts (shared parts engine) → Gemini plans the assembly
// order, inventory and hardware → a wordless IKEA-style manual (cover, inventory, numbered steps with arrows, done)
// and an animated assembly.
import { api, el, load, shrink, vectorizeParts, f13Groups, geometry, partSvg } from './engine.js';
import { setSvg } from './rig.js';

const $ = (id) => document.getElementById(id);
if (/^#g=/.test(location.hash)) location.replace('/studio' + location.hash); // old Spawn studio share links
const SAMPLES = [['📷 Side table photo', '/samples/side-table.png'], ['📷 Bookcase photo', '/samples/bookcase.jpg'], ['📷 Wooden chair photo', '/samples/pine-chair.png'], ['📷 Cube shelf photo', '/samples/cube-shelf.jpg'], ['✏️ Stool sketch', '/samples/stool-sketch.png'], ['✏️ Chair sketch', '/samples/chair-sketch.png']];
const CHIPS = [
  ['Bookshelf', 'A bookshelf with two side panels, three shelves, a back panel and a top panel'],
  ['Bedside table', 'A bedside table with a top, four legs, a drawer box with a front panel and a round knob'],
  ['Bar stool', 'A bar stool with a round seat, four legs, a footrest ring and cross braces'],
  ['Kids desk', 'A kids desk with a desktop, two side panels, a back rail and a small shelf'],
  ['TV bench', 'A low TV bench with a top, a bottom panel, two sides, a middle divider and two sliding doors'],
  ['Coat rack', 'A standing coat rack with a round base, a central pole and six hooks at the top'],
];
const ABSURD = [['A time machine', 'A time machine for one person: a seat, a control panel with levers, a big clock dial, a frame and two glowing coils'], ["My cat's throne", "A royal throne for a cat: a cushioned seat, a tall back with a crown, two armrests and four carved legs"], ['A dragon-proof bookshelf', 'A dragon-proof bookshelf: a stone base, two iron side panels, three fireproof shelves and a heavy chained door'], ['A rocket for hamsters', 'A rocket for hamsters: a nose cone, a body tube with a round window, three fins, a hamster wheel inside and an exhaust nozzle'], ['Monday morning', 'Monday morning as a piece of furniture: a coffee machine, a mug holder, an alarm clock on a stand and a tiny desk'], ['A portal to Narnia', 'A wardrobe that is a portal to Narnia: two side panels, a top, two doors, a back panel with a snowy forest and a lamp post']];
const PAGE = { w: 210, h: 297 };

// ---------- Composer: photos tray (1-6), notes, or a description ----------
let shots = []; // [{ url (data URL, resized), blob }]; shots[0] is drawn
function setTab(t) {
  $('tabPhoto').setAttribute('aria-selected', t === 'photo'); $('tabWords').setAttribute('aria-selected', t === 'words');
  $('panePhoto').classList.toggle('hidden', t !== 'photo'); $('ask').classList.toggle('hidden', t !== 'words');
}
$('tabPhoto').onclick = () => setTab('photo');
$('tabWords').onclick = () => setTab('words');
function drawTray() {
  const drop = $('drop');
  $('tray').replaceChildren(...shots.map((s0, k) => el('div', { className: 'shot' + (k === 0 ? ' main' : '') },
    el('img', { src: s0.url, alt: k === 0 ? 'Main photo' : `Photo ${k + 1}`, title: k === 0 ? 'Main photo (drawn)' : 'Make this the main photo', onclick: () => { shots.unshift(...shots.splice(k, 1)); drawTray(); } }),
    k === 0 ? el('span', { className: 'badge', textContent: 'Main' }) : null,
    el('button', { className: 'x', type: 'button', title: 'Remove', ariaLabel: 'Remove photo', textContent: '×', onclick: () => { shots.splice(k, 1); drawTray(); } }))), ...(shots.length < 6 ? [drop] : []));
  $('tray').classList.toggle('empty', !shots.length);
  drop.querySelector('b').textContent = shots.length ? '+ Add photo' : '📷 Drop photos here';
  $('go').disabled = !shots.length;
}
async function addShots(files) {
  $('dropNote').textContent = '';
  for (const f of [...files]) {
    if (shots.length >= 6) { $('dropNote').textContent = 'Up to 6 photos.'; break; }
    if (f.type && !f.type.startsWith('image/') && f.type !== 'application/octet-stream') { $('dropNote').textContent = 'Only images: photos, sketches or renders.'; continue; }
    shots.push({ url: await shrink(f, shots.length ? 768 : 1024), blob: f });
  }
  drawTray();
}
for (const [label, url] of SAMPLES) $('samples').append(el('button', { className: 'chip', type: 'button', textContent: label, onclick: async () => { setTab('photo'); shots = []; await addShots([await fetch(url).then((r) => r.blob())]); go(); } }));
for (const [label, text] of ABSURD) $('absurd').append(el('button', { className: 'chip', type: 'button', textContent: label, onclick: () => { setTab('words'); $('desc').value = text; fromText(text); } }));
for (const [label, text] of CHIPS) $('chips').append(el('button', { className: 'chip', type: 'button', textContent: label, onclick: () => { setTab('words'); $('desc').value = text; fromText(text); } }));
$('ask').onsubmit = (e) => { e.preventDefault(); const v = $('desc').value.trim(); if (v) fromText(v); };
$('file').onchange = () => { addShots($('file').files); $('file').value = ''; };
const drop = $('drop');
drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
drop.ondragleave = () => drop.classList.remove('over');
drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); addShots(e.dataTransfer.files); };
addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files || [])].filter((x) => x.type.startsWith('image/')); if (f.length && !$('home').classList.contains('hidden')) { setTab('photo'); addShots(f); } });
const go = () => shots.length && fromPhotos(shots.map((x) => x.url), $('notes').value.trim());
$('go').onclick = go;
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

async function fromText(description, variant = 0) {
  if (location.hash) history.replaceState(null, '', location.pathname);
  $('home').classList.add('hidden'); $('result').classList.add('hidden');
  const step = stepper();
  const s1 = step('Gemini lists the parts');
  let plan;
  try { plan = await api('/api/patent/plan', { description }); s1.done(`${plan.parts.length} parts`); } catch (e) { s1.fail(); return fail(e); }
  let groups;
  try { groups = await f13Groups(plan, step, { style: `IKEA-style assembly instruction drawing, isometric 3/4 view, simple clean outlines${variant ? `, alternative design ${variant}` : ''}` }); } catch (e) { return fail(e); }
  build({ plan, groups, step, description, variant, sub: `${groups.length} parts drawn by F13 Espresso as named vectors` });
}

async function fromPhotos(urls, context = '') {
  if (location.hash) history.replaceState(null, '', location.pathname);
  $('home').classList.add('hidden'); $('result').classList.add('hidden');
  const step = stepper();
  const photo = urls[0], extras = urls.slice(1);
  const s1 = step(`Gemini looks at ${urls.length > 1 ? `all ${urls.length} photos` : 'the photo'}${context ? ' and your notes' : ''}: object and parts`);
  const s2 = step('Gemini redraws it as a manual-style line drawing');
  let plan, art;
  try {
    [plan, art] = await Promise.all([
      api('/api/patent/photo', { image: photo, extras, context, mode: 'manual' }).then((p) => { s1.done(`${p.parts.length} parts`); return p; }),
      api('/api/patent/lineart', { image: photo, style: 'manual' }).then((a) => { s2.done(); return a.image; }),
    ]);
  } catch (e) { s1.fail(); s2.fail(); return fail(e); }
  const s3 = step('Gemini vision finds each part on the drawing');
  let found = [];
  try { found = (await api('/api/patent/locate', { image: art, parts: plan.parts })).parts || []; s3.done(`${found.length} found`); } catch { s3.fail(); }
  const s4 = step('Turning every part into its own vector drawing');
  let groups;
  try { groups = await vectorizeParts(art, found); s4.done(`${groups.length} parts`); } catch (e) { s4.fail(); return fail(e); }
  build({ plan, groups, step, photo, art, context, extras, sub: `From ${urls.length > 1 ? `${urls.length} photos` : 'your photo'}${context ? ' and your notes' : ''} · parts found by Gemini vision · vectorised in the browser` });
}

async function build({ plan, groups, step, photo, art, sub, description = null, variant = 0, context = '', extras = [] }) {
  // Names copied from the knowledge base can carry a count ("side panel x2"): keep the name clean.
  for (const g of groups) g.name = g.name.replace(/\s*[x×]\s*\d+\s*$/i, '').trim() || g.name;
  plan.parts = (plan.parts || []).map((p) => String(p).replace(/\s*[x×]\s*\d+\s*$/i, '').trim());
  geometry(groups);
  const s = step('Gemini plans the assembly order, inventory and hardware');
  let a;
  try { a = await api('/api/patent/assembly', { object: plan.object, parts: groups.map((g) => g.name), category: plan.category, variant, context }); s.done(`${a.steps?.length || 0} steps${a.category ? ` · matched “${a.category}”` : ''}`); }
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
  M = { photo, art, sub, description, variant, context, extras, plan, groups, steps, title: (a.title || plan.object).toUpperCase(), counts, hardware: (a.hardware || []).slice(0, 6), tools: (a.tools || []).filter((t) => t && t !== 'none').slice(0, 3), people: a.people || 1, category: a.category, like: a.like, notes: (a.notes || []).map(String).slice(0, 4) };
  showManual();
}
// Show the manual in M (freshly built, or a saved example opened instantly without any API call).
function showManual() {
  const { plan, groups, steps, photo, art, sub, extras = [] } = M;
  let tx = 0, ty = 0, tw = 0; for (const g of groups) { tx += g.cx * g.area; ty += g.cy * g.area; tw += g.area; }
  M.center = { x: tx / tw, y: ty / tw };
  pages();
  $('home').classList.add('hidden'); $('steps').classList.add('hidden'); $('result').classList.remove('hidden');
  $('rtitle').textContent = M.title;
  $('rsub').textContent = `${plan.object} · ${new Set(groups.map((g) => g.name)).size} kinds of parts · ${steps.length} steps${M.category ? ` · knowledge base: ${M.category}, like ${M.like}` : ''} · ${sub}`;
  $('source').classList.toggle('hidden', !photo);
  if (photo) for (const [id, src, alt] of [['srcPhoto', photo, 'Your photo'], ['srcArt', art, 'Manual-style line art made from the photo']]) { $(id).querySelector('img')?.remove(); $(id).prepend(el('img', { src, alt })); }
  $('source').querySelectorAll('.extra').forEach((f) => f.remove());
  if (photo) (extras || []).forEach((u, k) => $('source').append(el('figure', { className: 'extra' }, el('img', { src: u, alt: `Photo ${k + 2}` }), el('figcaption', { textContent: `Photo ${k + 2} (context)` }))));
  // Photo manuals can be redrawn by F13 as clean, named vector parts (from Gemini's description of the photo).
  $('f13redraw').classList.toggle('hidden', !(photo && plan.description));
  assistantReady();
  partsBar(!photo);
  window.scrollTo(0, 0);
}
// Saved examples: the whole manual (vector parts, steps, inventory) as JSON, so the demo works even offline.
const r1 = (v) => Math.round(v * 10) / 10;
function exportManual() {
  const { photo, art, sub, description, context, plan, groups, steps, title, counts, hardware, tools, people, category, like, notes } = M;
  return { v: 1, photo, art, sub, description, context, plan: { object: plan.object, parts: plan.parts, description: plan.description, category: plan.category }, title, counts, hardware, tools, people, category, like, notes,
    steps: steps.map((st) => ({ add: st.add, hardware: st.hardware || [], tool: st.tool || 'none', say: st.say || '' })),
    groups: groups.map((g) => ({ name: g.name, kind: g.kind, area: g.area, ax: r1(g.ax), ay: r1(g.ay), solid: g.solid, polys: g.polys.map((p) => p.map(([x, y]) => [r1(x), r1(y)])) })) };
}
async function openExample(slug) {
  $('home').classList.add('hidden');
  const step = stepper(); const s1 = step('Opening a saved example manual');
  try {
    const d = await fetch(`/examples/${slug}.json`).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
    M = { ...d, extras: [], groups: geometry(d.groups) };
    s1.done(); history.replaceState(null, '', `#example=${slug}`); G3 = null;
    showManual();
  } catch (e) { s1.fail(); fail(e); }
}
window.__export = () => JSON.stringify(exportManual());
// Dev helper: save the current manual as an instant example (server must run with ALLOW_EXAMPLE_SAVE=1).
window.__saveExample = async (slug, label, kind) => {
  const img = await load(URL.createObjectURL(new Blob([M.pages[0]], { type: 'image/svg+xml' })));
  const c = Object.assign(document.createElement('canvas'), { width: 420, height: 594 }); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 420, 594); g.drawImage(img, 0, 0, 420, 594);
  return api('/api/examples/save', { slug, label, kind, manual: exportManual(), thumb: c.toDataURL('image/jpeg', 0.82) });
};
// Gallery of saved examples on the start page; #example=<slug> opens one directly.
fetch('/examples/index.json').then((r) => (r.ok ? r.json() : [])).then((list) => {
  if (!list.length) return;
  $('gallery').classList.remove('hidden');
  $('gcards').replaceChildren(...list.map((x) => el('button', { className: 'gcard', type: 'button', onclick: () => openExample(x.slug) }, el('img', { src: x.thumb, alt: `${x.title} manual cover`, loading: 'lazy' }), el('div', {}, el('b', { textContent: x.title }), el('span', { textContent: x.label })))));
}).catch(() => {});
const fromHash = () => { const m = location.hash.match(/^#example=([a-z0-9-]+)$/); if (m) openExample(m[1]); };
fromHash(); addEventListener('hashchange', fromHash);
// The named parts (F13's data-part names in description mode), hover to highlight them on every page.
function partsBar(fromF13) {
  const names = [...new Set(M.groups.map((g) => g.name))];
  $('partsbar').replaceChildren(el('b', { textContent: fromF13 ? 'Named parts from F13 Espresso:' : 'Parts found in your photo:' }), ...names.map((n) => {
    const chip = el('span', { tabIndex: 0 }, n, fromF13 ? el('code', { textContent: `data-part` }) : null);
    const on = () => { M.hi = n.toLowerCase(); pages(); chip.classList.add('on'); };
    const off = () => { M.hi = null; pages(); chip.classList.remove('on'); };
    chip.onmouseenter = on; chip.onmouseleave = off; chip.onfocus = on; chip.onblur = off;
    return chip;
  }));
}

// ---------- Pan and zoom (pages lightbox and the 2D video) ----------
function panZoom(view, target, { min = 1, max = 10 } = {}) {
  const st = { z: 1, x: 0, y: 0 }, pts = new Map(); let pinch = null;
  const apply = () => { target.style.transform = `translate(${st.x}px, ${st.y}px) scale(${st.z})`; };
  const zoomAt = (mx, my, nz) => { nz = Math.min(max, Math.max(min, nz)); st.x = mx - ((mx - st.x) * nz) / st.z; st.y = my - ((my - st.y) * nz) / st.z; st.z = nz; apply(); };
  const local = (e) => { const r = view.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  view.addEventListener('wheel', (e) => { e.preventDefault(); const [mx, my] = local(e); zoomAt(mx, my, st.z * Math.exp(-e.deltaY * 0.0018)); }, { passive: false });
  view.addEventListener('pointerdown', (e) => { view.setPointerCapture(e.pointerId); pts.set(e.pointerId, local(e)); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: st.z }; } });
  view.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    const p = local(e), prev = pts.get(e.pointerId); pts.set(e.pointerId, p);
    if (pts.size === 2 && pinch) { const [a, b] = [...pts.values()]; zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1])) / pinch.d); }
    else { st.x += p[0] - prev[0]; st.y += p[1] - prev[1]; apply(); }
  });
  const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; };
  view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
  view.addEventListener('dblclick', (e) => { const [mx, my] = local(e); if (st.z > 1.5) { st.z = 1; st.x = 0; st.y = 0; apply(); } else zoomAt(mx, my, 3); });
  return { reset: () => { st.z = 1; st.x = 0; st.y = 0; apply(); }, set: (z, x, y) => { st.z = z; st.x = x; st.y = y; apply(); }, zoom: (f) => { const r = view.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, st.z * f); }, st };
}
let zp = null, zpage = 0;
function fitZoom() {
  const v = $('zview').getBoundingClientRect(), h = v.height - 24, w = (h * PAGE.w) / PAGE.h;
  const c = $('zcontent'); c.style.width = `${w}px`; c.style.height = `${h}px`;
  zp.set(1, (v.width - w) / 2, 12);
}
function openZoom(k) {
  zpage = Math.max(0, Math.min(M.pages.length - 1, k));
  $('zoom').classList.remove('hidden');
  setSvg($('zcontent'), M.pages[zpage]);
  zp ||= panZoom($('zview'), $('zcontent'), { min: 0.5, max: 12 });
  fitZoom();
}
$('zin').onclick = () => zp.zoom(1.4); $('zout').onclick = () => zp.zoom(1 / 1.4); $('zreset').onclick = () => fitZoom();
$('zprev').onclick = () => openZoom(zpage - 1); $('znext').onclick = () => openZoom(zpage + 1);
$('zclose').onclick = () => $('zoom').classList.add('hidden');
addEventListener('keydown', (e) => {
  if ($('zoom').classList.contains('hidden')) return;
  if (e.key === 'Escape') $('zclose').click(); else if (e.key === 'ArrowLeft') openZoom(zpage - 1); else if (e.key === 'ArrowRight') openZoom(zpage + 1); else if (e.key === '+' || e.key === '=') zp.zoom(1.4); else if (e.key === '-') zp.zoom(1 / 1.4);
});

// ---------- Drawing ----------
// A scene: parts already assembled (grey), parts arriving this step (black, pulled out along an arrow), fit into a box.
function scene(done, arriving, box, t = 0, { labels = false, hi = null, ghosts = true, animateFirst = false } = {}) {
  const { groups } = M;
  const all = [...done, ...arriving];
  if (!done.length && !animateFirst) t = 1; // on paper the first parts are simply placed; the video brings them in too
  const ghost = ghosts ? groups.map((g, i) => i).filter((i) => !all.includes(i)) : [];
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
  for (const i of [...all, ...(ghosts ? ghost : groups.map((g, k) => k))]) { const g = groups[i], o = off[i] || { x: 0, y: 0 }; x0 = Math.min(x0, g.bx0 + o.x, g.bx0); y0 = Math.min(y0, g.by0 + o.y, g.by0); x1 = Math.max(x1, g.bx1 + o.x, g.bx1); y1 = Math.max(y1, g.by1 + o.y, g.by1); }
  const s = Math.min(box.w / (x1 - x0), box.h / (y1 - y0), 2.6);
  const fx = box.x + (box.w - (x1 - x0) * s) / 2 - x0 * s, fy = box.y + (box.h - (y1 - y0) * s) / 2 - y0 * s;
  let svg = '';
  // Parts still to come, as a faint ghost, so every step shows the whole piece.
  for (const i of ghost) svg += `<g opacity="0.12" transform="translate(${(fx).toFixed(2)} ${(fy).toFixed(2)}) scale(${s.toFixed(4)})">${partSvg(groups[i], s)}</g>`;
  const doneOp = arriving.length ? 0.5 : 1;
  for (const i of done) svg += `<g opacity="${doneOp}" transform="translate(${(fx).toFixed(2)} ${(fy).toFixed(2)}) scale(${s.toFixed(4)})">${tint(partSvg(groups[i], s), i, hi)}</g>`;
  for (const i of arriving) {
    const g = groups[i], o = off[i];
    if (Math.hypot(o.x, o.y) > size * 0.04) {
      // Motion arrow from the arriving part to where it goes.
      const ax = fx + (g.cx + o.x * 0.78) * s, ay = fy + (g.cy + o.y * 0.78) * s, bx2 = fx + (g.cx + o.x * 0.18) * s, by2 = fy + (g.cy + o.y * 0.18) * s;
      const ang = Math.atan2(by2 - ay, bx2 - ax), h = 4.2;
      svg += `<line x1="${ax.toFixed(2)}" y1="${ay.toFixed(2)}" x2="${bx2.toFixed(2)}" y2="${by2.toFixed(2)}" stroke="#000" stroke-width="1.1" stroke-dasharray="2.2 1.6"/>`;
      svg += `<path d="M${bx2.toFixed(2)} ${by2.toFixed(2)} L${(bx2 - h * Math.cos(ang - 0.45)).toFixed(2)} ${(by2 - h * Math.sin(ang - 0.45)).toFixed(2)} L${(bx2 - h * Math.cos(ang + 0.45)).toFixed(2)} ${(by2 - h * Math.sin(ang + 0.45)).toFixed(2)}Z" fill="#000"/>`;
    }
    svg += `<g transform="translate(${(fx + o.x * s).toFixed(2)} ${(fy + o.y * s).toFixed(2)}) scale(${s.toFixed(4)})">${tint(partSvg(g, s), i, hi)}</g>`;
  }
  // F13's part names on the parts that arrive in this step.
  if (labels) {
    // Tags stacked in a column right of the drawing, each with a thin lead line to its part (no overlaps).
    const seen = new Set(), tags = [];
    for (const i of arriving) {
      const g = groups[i], o = off[i]; if (seen.has(g.name)) continue; seen.add(g.name);
      tags.push({ name: g.name, ax: fx + (g.bx1 + o.x) * s, ay: fy + ((g.by0 + g.by1) / 2 + o.y) * s });
    }
    tags.sort((p, q) => p.ay - q.ay);
    const colX = Math.min(box.x + box.w - 2, Math.max(...tags.map((t) => t.ax)) + 8);
    let prev = -Infinity;
    for (const t of tags) {
      const ty = Math.max(t.ay, prev + 8); prev = ty;
      const w = t.name.length * 2.05 + 6, x = Math.min(colX, box.x + box.w - w);
      svg += `<path d="M${t.ax.toFixed(1)} ${t.ay.toFixed(1)} L${(x - 1).toFixed(1)} ${ty.toFixed(1)}" stroke="#c9a200" stroke-width="0.5" fill="none"/><circle cx="${t.ax.toFixed(1)}" cy="${t.ay.toFixed(1)}" r="0.9" fill="#c9a200"/>`;
      svg += `<rect x="${x.toFixed(1)}" y="${(ty - 3.4).toFixed(1)}" width="${w.toFixed(1)}" height="6.4" rx="3.2" fill="#ffcc00"/><text x="${(x + 3).toFixed(1)}" y="${(ty + 1.3).toFixed(1)}" font-family="Noto Sans, Arial, sans-serif" font-size="3.5" font-weight="700" fill="#111">${esc(t.name)}</text>`;
    }
  }
  return svg;
}
// Highlight one named part (hovered in the parts bar) in IKEA blue.
const tint = (svg, i, hi) => (hi != null && M.groups[i].name.toLowerCase() === hi ? svg.replaceAll('"#000"', '"#0058a3"').replace('<path', '<path filter="none"') : svg);
const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
function partAlone(i, box, common = Infinity) { const g = M.groups[i]; const fit = Math.min(box.w / (g.bx1 - g.bx0), box.h / (g.by1 - g.by0), 3); const s = Math.min(fit, common * 1.8); const fx = box.x + (box.w - (g.bx1 - g.bx0) * s) / 2 - g.bx0 * s, fy = box.y + (box.h - (g.by1 - g.by0) * s) / 2 - g.by0 * s; return `<g transform="translate(${fx.toFixed(2)} ${fy.toFixed(2)}) scale(${s.toFixed(4)})">${tint(partSvg(g, s), i, M.hi)}</g>`; }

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
  let cover = T(16, 34, M.title, 22) + scene(all, [], { x: 18, y: 50, w: 174, h: 170 }, 0, { hi: M.hi });
  cover += person(18, 250); if (M.people > 1) cover += person(32, 250);
  M.tools.forEach((t, k) => { cover += glyph(t, 60 + k * 26, 250, 1.1); });
  M.notes.forEach((n, k) => { cover += note(n, 196 - (k + 1) * 30, 246); });
  cover += `<line x1="16" y1="280" x2="194" y2="280" stroke="#000" stroke-width="0.4"/>` + T(16, 288, 'Drawn with F13 Espresso · Assemble', 4, 400);
  out.push(page(cover));
  // Inventory: every part with its count (12 per page), hardware on the last inventory page.
  const cols = 3, cw = 58, ch = 50, per = 12;
  const common = Math.min(...inventory.map((i) => { const g = groups[i]; return Math.min((cw - 12) / (g.bx1 - g.bx0), (ch - 18) / (g.by1 - g.by0)); }));
  for (let p0 = 0; p0 < Math.max(1, inventory.length); p0 += per) {
    const chunk = inventory.slice(p0, p0 + per), last = p0 + per >= inventory.length;
    let inv = '';
    chunk.forEach((i, kk) => {
      const k = p0 + kk, x = 14 + (kk % cols) * (cw + 5), y = 18 + Math.floor(kk / cols) * (ch + 6);
      inv += `<rect x="${x}" y="${y}" width="${cw}" height="${ch}" rx="3" fill="none" stroke="#000" stroke-width="0.4"/>` + partAlone(i, { x: x + 6, y: y + 5, w: cw - 12, h: ch - 18 }, common) + T(x + 5, y + ch - 4, `${M.counts[i]}x`, 7) + T(x + cw - 4, y + ch - 4, String(100231 + k * 17), 3.6, 400, 'end');
    });
    if (last) {
      const hy = 18 + Math.ceil(chunk.length / cols) * (ch + 6) + 4;
      M.hardware.forEach((h, k) => {
        const x = 14 + (k % 3) * 63, y = hy + Math.floor(k / 3) * 34;
        inv += `<rect x="${x}" y="${y}" width="58" height="28" rx="3" fill="none" stroke="#000" stroke-width="0.4"/>` + glyph(h.type, x + 5, y + 4, 1) + T(x + 30, y + 15, `${h.count}x`, 7) + T(x + 30, y + 23, h.size || '', 3.6, 400);
      });
    }
    out.push(page(inv));
  }
  // Steps: what is built so far (grey), the next parts arriving (black) with arrows, hardware and tool for this step.
  const built = [];
  steps.forEach((st, n) => {
    let body = T(14, 34, n + 1, 26);
    const hw = (st.hardware || []).filter((h) => h && h.count);
    hw.forEach((h, k) => { const x = 120 + k * 36; body += `<rect x="${x}" y="14" width="32" height="26" rx="3" fill="none" stroke="#000" stroke-width="0.5"/>` + glyph(h.type, x + 2, 17, 1) + T(x + 21, 32, `${h.count}x`, 5.5, 800, 'middle'); });
    if (st.tool && st.tool !== 'none') body += glyph(st.tool, 92, 16, 1.1);
    body += scene([...built], st.add, { x: 16, y: 54, w: 178, h: 220 }, 0, { hi: M.hi });
    out.push(page(body));
    built.push(...st.add);
  });
  // Done.
  let fin = scene(all, [], { x: 18, y: 40, w: 174, h: 200 }, 0, { hi: M.hi }) + `<circle cx="105" cy="262" r="12" fill="none" stroke="#000" stroke-width="1.6"/><path d="M99 262l4.5 4.5L112 257" fill="none" stroke="#000" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
  out.push(page(fin));
  M.pages = out;
  $('pages').replaceChildren(...out.map((svg, k) => { const d = el('div', { className: 'page', role: 'button', tabIndex: 0, onclick: () => openZoom(k), onkeydown: (e) => { if (e.key === 'Enter') openZoom(k); }, ariaLabel: k === 0 ? 'Cover' : k === out.length - 1 ? 'Finished' : 'Manual page' }); setSvg(d, svg); return d; }));
}

// ---------- Video player: play / pause, step back and forth, scrub, captions, voice, 3D tilt ----------
const MOVE = 1.7, HOLD = 1.9, STEP = MOVE + HOLD; // seconds per step: parts move in, then hold
let vid = { t: 0, playing: false, speed: 1, tilt: true, voice: false, last: 0, said: -1, d3: false, labels: true };
let vz = null;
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
  else svg = scene(built, steps[n].add, box, ease(local / MOVE), { labels: vid.labels, ghosts: false, animateFirst: true });
  vpartsUpdate(n, built);
  // A soft floor shadow gives the drawing depth; the 3D tilt slowly orbits the camera.
  setSvg($('stage'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 170" width="100%"><defs><radialGradient id="fl" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#000" stop-opacity=".14"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs><ellipse cx="105" cy="160" rx="80" ry="7" fill="url(#fl)"/>${svg}</svg>`);
  if (vid.d3 && G3) frame3d(n, n < steps.length ? ease(local / MOVE) : 1);
  $('stage').style.transform = vid.tilt ? `rotateX(${8 + 3 * Math.sin(vid.t * 0.5)}deg) rotateY(${-14 * Math.sin(vid.t * 0.35)}deg)` : 'none';
  $('capStep').textContent = n < steps.length ? n + 1 : '✓';
  $('capText').textContent = caption(n);
  $('scrub').value = Math.round((vid.t / total()) * 1000);
  const f = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
  $('clock').textContent = `${f(vid.t)} / ${f(total())} · step ${Math.min(n + 1, steps.length)} of ${steps.length}`;
  if (vid.voice && vid.said !== n && vid.playing) { vid.said = n; speak(caption(n)); }
}
function vpartsUpdate(n, built) {
  const st = M.steps[n], now = new Set((st?.add || []).map((i) => M.groups[i].name)), done = new Set(built.map((i) => M.groups[i].name));
  for (const c of $('vparts').children) c.className = now.has(c.textContent) ? 'now' : done.has(c.textContent) || n >= M.steps.length ? 'built' : '';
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
  $('vparts').replaceChildren(...[...new Set(M.groups.map((g) => g.name))].map((nm) => el('span', { textContent: nm })));
  vz ||= panZoom($('stagewrap'), $('zwrap'), { min: 1, max: 6 }); vz.reset();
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
$('labels').onclick = () => { vid.labels = !vid.labels; $('labels').setAttribute('aria-pressed', vid.labels); frame(); };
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
  controls.target.copy(center); controls.enableDamping = true; controls.autoRotate = true; controls.autoRotateSpeed = 1.2;
  controls.minDistance = size * 0.3; controls.maxDistance = size * 5; controls.zoomSpeed = 1.2;
  controls.addEventListener('start', () => { controls.autoRotate = false; $('spin').setAttribute('aria-pressed', false); });
  for (const ev of ['wheel', 'pointerdown', 'pointermove', 'dblclick']) renderer.domElement.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  controls.update();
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
    if (it.step > n) op = 0;
    else if (it.step === n) {
      const dir = it.final.clone().sub(base); dir.y = Math.max(dir.y, 0) + size * 0.25; if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0);
      dir.normalize(); it.mesh.position.addScaledVector(dir, size * 0.45 * (1 - e));
    }
    it.mesh.visible = op > 0; it.mesh.material.opacity = 1; it.edges.material.opacity = 1; it.mesh.castShadow = true;
  }
  controls.update();
  renderer.render(scene, camera);
}

// ---------- Edit by chat or voice, regenerate ----------
function say2(cls, text) { $('elog').append(el('div', { className: cls, textContent: text })); $('elog').scrollTop = 1e9; }
const summary = () => ({ title: M.title, object: M.plan.object, parts: M.groups.map((g, i) => ({ name: g.name, count: M.counts[i] })).filter((p, i, a) => a.findIndex((q) => q.name === p.name) === i),
  steps: M.steps.map((st, k) => ({ step: k + 1, parts: [...new Set(st.add.map((i) => M.groups[i].name))], hardware: st.hardware || [], tool: st.tool || 'none', say: st.say || '' })), hardware: M.hardware, tools: M.tools, notes: M.notes, people: M.people });
const partIdx = (name) => M.groups.map((g, i) => i).filter((i) => M.groups[i].name.toLowerCase() === String(name).toLowerCase());
function applyEdits(edits) {
  for (const e of edits) {
    const st = (k) => M.steps[(+k || 0) - 1];
    if (e.type === 'title' && e.value) M.title = String(e.value).toUpperCase().slice(0, 30);
    else if (e.type === 'say' && st(e.step)) st(e.step).say = String(e.value || '');
    else if (e.type === 'move' && st(e.step)) { const ids = partIdx(e.part); for (const s2 of M.steps) s2.add = s2.add.filter((i) => !ids.includes(i)); st(e.step).add.push(...ids); }
    else if (e.type === 'merge' && +e.step > 1 && st(e.step)) { const k = +e.step - 1; M.steps[k - 1].add.push(...M.steps[k].add); M.steps[k - 1].hardware = [...(M.steps[k - 1].hardware || []), ...(M.steps[k].hardware || [])]; M.steps.splice(k, 1); }
    else if (e.type === 'split' && st(e.step)) { const k = +e.step - 1, s0 = M.steps[k], names = [...new Set(s0.add.map((i) => M.groups[i].name))]; M.steps.splice(k, 1, ...names.map((n, j) => ({ ...s0, add: s0.add.filter((i) => M.groups[i].name === n), say: j === 0 ? s0.say : `Add the ${n}.` }))); }
    else if (e.type === 'swap' && st(e.a) && st(e.b)) { const a = +e.a - 1, b = +e.b - 1; [M.steps[a], M.steps[b]] = [M.steps[b], M.steps[a]]; }
    else if (e.type === 'count') { const ids = partIdx(e.part); if (ids.length) M.counts[ids[0]] = Math.max(0, Math.min(99, +e.value || 0)); }
    else if (e.type === 'hardware' && Array.isArray(e.value)) M.hardware = e.value.slice(0, 6);
    else if (e.type === 'step_hardware' && st(e.step) && Array.isArray(e.value)) st(e.step).hardware = e.value.slice(0, 4);
    else if (e.type === 'tools' && Array.isArray(e.value)) M.tools = e.value.filter((t) => t && t !== 'none').slice(0, 3);
    else if (e.type === 'notes' && Array.isArray(e.value)) M.notes = e.value.slice(0, 4);
    else if (e.type === 'people' && +e.value) M.people = Math.min(4, +e.value);
  }
  M.steps = M.steps.filter((x) => x.add.length);
  pages(); $('rtitle').textContent = M.title; G3 = null;
}
async function chatEdit(request) {
  if (!M || !request) return;
  say2('me', request);
  const thinking = el('div', { className: 'ai', textContent: '…' }); $('elog').append(thinking);
  try {
    const r = await api('/api/patent/edit', { manual: summary(), request });
    thinking.remove();
    const redraw = (r.edits || []).find((e) => e.type === 'redraw' && e.description);
    applyEdits((r.edits || []).filter((e) => e.type !== 'redraw'));
    say2('ai', r.reply || 'Done.');
    if (redraw) { say2('ai', 'Redrawing it with F13 Espresso…'); $('desc').value = redraw.description; fromText(redraw.description); }
  } catch (e) { thinking.textContent = `Couldn't change it: ${e.message}`; }
}
$('eform').onsubmit = (e) => { e.preventDefault(); const v = $('ein').value.trim(); $('ein').value = ''; chatEdit(v); };
$('regen').onclick = async () => {
  if (!M) return;
  const v = (M.variant || 0) + 1;
  say2('me', '↻ Regenerate');
  if (M.description) return fromText(M.description, v);
  // Photo: keep the drawing, plan a different assembly.
  const keep = M; $('home').classList.add('hidden'); $('result').classList.add('hidden');
  const step = stepper();
  build({ plan: keep.plan, groups: keep.groups, step, photo: keep.photo, art: keep.art, sub: keep.sub, context: keep.context, extras: keep.extras, variant: v });
};
// Voice: hold the mic, speak, release (Gradium speech-to-text), then it is sent as a change.
let rec = null;
// Hold-to-talk (Gradium speech-to-text): into the chat on the result page, into the notes box on the start page.
async function micStart(btn, target) {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } });
    const ctx = new AudioContext({ sampleRate: 24000 }), src = ctx.createMediaStreamSource(stream), proc = ctx.createScriptProcessor(4096, 1, 1), chunks = [];
    proc.onaudioprocess = (e) => chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    src.connect(proc); proc.connect(ctx.destination);
    rec = { stream, ctx, proc, chunks, btn, target }; btn.classList.add('on');
  } catch { if (target === 'chat') say2('ai', 'Allow the microphone to talk to the assistant.'); else $('dropNote').textContent = 'Allow the microphone to dictate notes.'; }
}
$('emic').onpointerdown = () => micStart($('emic'), 'chat');
$('notesMic').onpointerdown = () => micStart($('notesMic'), 'notes');
addEventListener('pointerup', async () => {
  if (!rec) return;
  const { stream, ctx, proc, chunks, btn, target } = rec; rec = null; btn.classList.remove('on');
  proc.disconnect(); stream.getTracks().forEach((t) => t.stop()); ctx.close();
  const n = chunks.reduce((a, c) => a + c.length, 0); if (n < 24000 * 0.4) return;
  const pcm = new Int16Array(n); let o = 0; for (const c of chunks) for (let i = 0; i < c.length; i++) pcm[o++] = Math.max(-1, Math.min(1, c[i])) * 0x7fff;
  try {
    const r = await fetch('/api/listen', { method: 'POST', body: pcm.buffer }).then((x) => x.json());
    if (!r.text) { if (target === 'chat') say2('ai', "Didn't catch that."); return; }
    if (target === 'chat') chatEdit(r.text); else { const t = $('notes'); t.value = (t.value ? t.value.trim() + ' ' : '') + r.text; t.focus(); }
  } catch { if (target === 'chat') say2('ai', "Didn't catch that."); }
});
// The assistant greets with what it made and offers one-tap changes.
const SUGGEST = ['Merge steps 1 and 2', 'Split the busiest step', 'Add wall anchoring', 'Make it a two-person job', 'Use the allen key, no screwdriver', 'Give it a new Swedish name'];
function assistantReady() {
  $('elog').replaceChildren();
  say2('ai', `Your manual is ready: ${M.steps.length} step${M.steps.length > 1 ? 's' : ''}, ${new Set(M.groups.map((g) => g.name)).size} kinds of parts${M.category ? `, built like a ${M.category}` : ''}. Tell me what to change, or tap a suggestion.`);
  $('suggest').replaceChildren(...SUGGEST.map((t) => el('button', { type: 'button', textContent: t, onclick: () => chatEdit(t) })));
}

$('f13redraw').onclick = () => { if (!M?.plan?.description) return; const d = `${M.plan.description}${M.context ? ` ${M.context}` : ''}`; $('desc').value = d; fromText(d); };
window.__man = () => M;
window.__g3 = () => G3;
