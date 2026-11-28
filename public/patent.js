// FIG.1 patent figures, two ways in:
//  · Photo or sketch → Gemini redraws it as patent line art → ImageTracer vectorises each part separately
//    (parts located by Gemini vision) → numbered figures, live exploded view, DXF for CAD.
//  · Description → F13 Espresso draws the invention as named vector parts → the same figures.
// Both: prior art from Google Patents (Tavily) compared visually by Gemini, and the drawing text of the application.
/* global ImageTracer */
import { trace, simplify } from './parts.js';
import { analyse, deepest } from './diagram.js';

const $ = (id) => document.getElementById(id);
// Old Spawn studio share links (/#g=…) still open the studio.
if (/^#g=/.test(location.hash)) location.replace('/studio' + location.hash);
const CHIPS = [
  ['Snap mousetrap', 'A mousetrap with a wooden base, a U-shaped wire striker driven by a coiled spring, a holding bar that keeps the striker cocked, and a bait pedal that releases the holding bar when a mouse touches it.'],
  ['Flip-top bottle', 'A reusable water bottle with a flip-top lid on a hinge, a silicone seal inside the lid, a push button that opens the lid, and a carry loop on the side of the lid.'],
  ['Folding step stool', 'A folding step stool with two steps, side rails that fold flat, a locking brace, and non-slip rubber feet.'],
  ['Pepper grinder', 'A pepper grinder with a transparent body holding peppercorns, a top knob that turns a ceramic burr grinder, and an adjustment nut to set coarseness.'],
  ['Bicycle bell', 'A bicycle bell with a domed metal bell cap, a spring-loaded thumb lever, an internal striker, and a clamp that fits around the handlebar.'],
  ['Desk stapler', 'A desk stapler with a base, an anvil plate, a hinged top arm holding a magazine of staples, a spring-loaded pusher, and a rubber foot.'],
];
const SAMPLES = [['📷 Stapler photo', '/samples/stapler.jpg'], ['📷 Corkscrew photo', '/samples/corkscrew.jpg'], ['📷 Garlic press photo', '/samples/garlic-press.jpg']];
const RES = 4; // px per mm for F13 analysis
const SHEET = { w: 215.9, h: 279.4, x: 25, y: 25, sw: 176, sh: 244 }; // US Letter; sight inside the 37 CFR 1.84 margins
const FIGBOX = { w: 150, h: 175 };

async function api(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error || `HTTP ${r.status}`);
  return d;
}
function el(tag, props = {}, ...kids) { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids.filter((k) => k != null)); return e; }
const load = (src) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });

// ---------- Home ----------
for (const [label, text] of CHIPS) $('chips').append(el('button', { className: 'chip', type: 'button', textContent: label, onclick: () => { $('desc').value = text; fromText(text); } }));
for (const [label, url] of SAMPLES) $('samples').append(el('button', { className: 'chip', type: 'button', textContent: label, onclick: async () => { const b = await fetch(url).then((r) => r.blob()); fromFile(b); } }));
$('ask').onsubmit = (e) => { e.preventDefault(); const v = $('desc').value.trim(); if (v) fromText(v); };
$('new').onclick = () => { $('result').classList.add('hidden'); $('home').classList.remove('hidden'); };
$('file').onchange = () => { const f = $('file').files[0]; if (f) fromFile(f); };
const drop = $('drop');
drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
drop.ondragleave = () => drop.classList.remove('over');
drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) fromFile(f); };
addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/')); if (f && !$('home').classList.contains('hidden')) fromFile(f); });

function stepper() {
  $('steps').replaceChildren(); $('steps').classList.remove('hidden');
  return (label) => {
    const t0 = performance.now(), row = el('div', { className: 'step' }, el('i'), el('span', { textContent: label }), el('small'));
    $('steps').append(row);
    return { done: (n) => { row.classList.add('done'); row.lastChild.textContent = n ?? `${((performance.now() - t0) / 1000).toFixed(1)}s`; }, fail: () => row.classList.add('fail') };
  };
}
function fail(e) { $('steps').append(el('p', { textContent: `Something went wrong: ${e.message}` })); setTimeout(() => { $('steps').classList.add('hidden'); $('home').classList.remove('hidden'); }, 4000); }

let P = null; // current project: { mode, plan, groups[], center, order[], drawOrder[], photo?, lineArt? }

// ---------- From a description (F13) ----------
async function fromText(description) {
  $('home').classList.add('hidden'); $('result').classList.add('hidden');
  const step = stepper();
  const s1 = step('Gemini plans the figure and names the parts');
  let plan;
  try { plan = await api('/api/patent/plan', { description }); s1.done(`${plan.parts.length} parts`); } catch (e) { s1.fail(); return fail(e); }
  const groups = await f13Groups(plan, step).catch((e) => { fail(e); return null; });
  if (!groups) return;
  show({ mode: 'text', plan, groups, sub: `${groups.length} parts drawn by F13 Espresso as named vectors` });
}
async function f13Groups(plan, step) {
  const s2 = step('F13 Espresso draws each part as a separate named vector shape');
  const d = await api('/api/generate', { prompt: `${plan.object}: ${plan.parts.join(', ')}; technical patent-style line drawing, perspective view, each part a separate named shape, no text, no background`, subject: plan.object });
  s2.done();
  const s3 = step('Tracing the parts into black patent line art');
  let A = await analyse(d.svg, { wMm: FIGBOX.w, hMm: FIGBOX.h, res: RES });
  if (A.groups.length < 3) {
    const d2 = await api('/api/generate', { prompt: `${plan.object}, exploded technical drawing showing separately: ${plan.parts.join(', ')}. Flat vector, each part its own named shape, no text`, subject: plan.object });
    const B = await analyse(d2.svg, { wMm: FIGBOX.w, hMm: FIGBOX.h, res: RES });
    if (B.groups.length > A.groups.length) A = B;
  }
  const k = 1 / RES, { W, H, lab } = A;
  const groups = A.groups.map((g) => ({ name: /^part$/i.test(g.name) ? 'Component' : g.name, polys: [], solid: [], area: g.area, kind: 'f13' }));
  for (const r of [...A.regions].sort((a, b) => b.px.length - a.px.length)) {
    const mask = new Uint8Array(r.bw * r.bh);
    for (const p of r.px) mask[(((p / W) | 0) - r.my) * r.bw + (p % W) - r.mx] = 1;
    const ring = simplify(trace(mask, r.bw, r.bh), 1.2, 120);
    if (ring.length < 3) continue;
    groups[r.g].polys.push(ring.map(([x, y]) => [(r.mx + x + 0.5) * k, (r.my + y + 0.5) * k]));
    groups[r.g].solid.push(r.px.length * k * k < 6);
  }
  A.groups.forEach((g, i) => { const r = g.regions.sort((a, b) => b.px.length - a.px.length)[0]; const p = deepest(r, W, H, lab); groups[i].ax = p.x * k; groups[i].ay = p.y * k; });
  // Draw order: biggest first (white fills hide lines behind smaller parts on top).
  const order = [...A.regions].sort((a, b) => b.px.length - a.px.length).map((r) => r.g).filter((g, i, a) => a.indexOf(g) === i);
  s3.done(`${groups.length} numbered parts`);
  return order.map((i) => groups[i]).filter((g) => g.polys.length);
}

// ---------- From a photo or sketch ----------
async function shrink(blob, max = 1024) {
  const img = await load(URL.createObjectURL(blob));
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * s), height: Math.round(img.height * s) });
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.88);
}
async function fromFile(blob) {
  if (blob.type && !blob.type.startsWith('image/') && blob.type !== 'application/octet-stream') { $('dropNote').textContent = 'Please choose an image: a photo, sketch or render (PNG, JPEG or WebP).'; return; }
  $('home').classList.add('hidden'); $('result').classList.add('hidden');
  const step = stepper();
  const photo = await shrink(blob);
  const s1 = step('Gemini looks at your photo: object, parts, search terms');
  const s2 = step('Gemini redraws it as patent line art (same view and proportions)');
  let plan, art;
  try {
    [plan, art] = await Promise.all([
      api('/api/patent/photo', { image: photo }).then((p) => { s1.done(`${p.parts.length} parts`); return p; }),
      api('/api/patent/lineart', { image: photo }).then((a) => { s2.done(); return a.image; }),
    ]);
  } catch (e) { s1.fail(); s2.fail(); return fail(e); }
  const s3 = step('Gemini vision locates each part on the drawing');
  let found;
  try { found = (await api('/api/patent/locate', { image: art, parts: plan.parts })).parts || []; s3.done(`${found.length} parts found`); } catch (e) { s3.fail(); found = []; }
  const s4 = step('Vectorising every part separately (ImageTracer)');
  let groups;
  try { groups = await vectorizeParts(art, found); s4.done(`${groups.length} vector parts`); } catch (e) { s4.fail(); return fail(e); }
  show({ mode: 'photo', plan, groups, photo, lineArt: art, sub: 'Traced from your photo · parts located by Gemini vision · vectorised in the browser' });
}

// Each black pixel of the line art belongs to the smallest part box that contains it (or the nearest box), then each
// part's pixels are traced on their own, so parts can move apart in the exploded view and export as separate CAD layers.
async function vectorizeParts(artUrl, found) {
  const img = await load(artUrl);
  const s = Math.min(1, 1000 / Math.max(img.width, img.height));
  const W = Math.round(img.width * s), H = Math.round(img.height * s);
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(img, 0, 0, W, H);
  const src = g.getImageData(0, 0, W, H).data;
  const black = new Uint8Array(W * H);
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let i = 0; i < W * H; i++) {
    const j = i * 4, lum = 0.3 * src[j] + 0.59 * src[j + 1] + 0.11 * src[j + 2];
    if (lum < 150) { black[i] = 1; const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  }
  if (x1 <= x0) throw new Error('the line drawing came back empty');
  const boxes = found.filter((f) => Array.isArray(f.box) && f.box.length === 4).map((f) => ({ name: f.name, y0: (f.box[0] / 1000) * H, x0: (f.box[1] / 1000) * W, y1: (f.box[2] / 1000) * H, x1: (f.box[3] / 1000) * W, pt: Array.isArray(f.point) ? [(f.point[1] / 1000) * W, (f.point[0] / 1000) * H] : null }));
  if (!boxes.length) boxes.push({ name: 'Device', x0, y0, x1, y1, pt: null });
  for (const b of boxes) b.area = Math.max(1, (b.x1 - b.x0) * (b.y1 - b.y0));
  const owner = new Int16Array(W * H).fill(-1);
  for (let i = 0; i < W * H; i++) {
    if (!black[i]) continue;
    const x = i % W, y = (i / W) | 0;
    let best = -1, ba = Infinity;
    boxes.forEach((b, k) => { if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && b.area < ba) { ba = b.area; best = k; } });
    if (best < 0) { let bd = Infinity; boxes.forEach((b, k) => { const dx = Math.max(b.x0 - x, 0, x - b.x1), dy = Math.max(b.y0 - y, 0, y - b.y1), d = dx * dx + dy * dy; if (d < bd) { bd = d; best = k; } }); }
    owner[i] = best;
  }
  const mm = FIGBOX.w / Math.max(x1 - x0, ((y1 - y0) * FIGBOX.w) / FIGBOX.h);
  const groups = [];
  for (let k = 0; k < boxes.length; k++) {
    let bx0 = W, by0 = H, bx1 = 0, by1 = 0, n = 0;
    for (let i = 0; i < W * H; i++) if (owner[i] === k) { const x = i % W, y = (i / W) | 0; n++; if (x < bx0) bx0 = x; if (y < by0) by0 = y; if (x > bx1) bx1 = x; if (y > by1) by1 = y; }
    if (n < 30) continue;
    const pad = 2, cw = bx1 - bx0 + 1 + pad * 2, ch = by1 - by0 + 1 + pad * 2;
    const crop = new ImageData(cw, ch);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const gx = bx0 + x - pad, gy = by0 + y - pad, on = gx >= 0 && gy >= 0 && gx < W && gy < H && owner[gy * W + gx] === k, j = (y * cw + x) * 4;
      crop.data[j] = crop.data[j + 1] = crop.data[j + 2] = on ? 0 : 255; crop.data[j + 3] = 255;
    }
    const td = ImageTracer.imagedataToTracedata(crop, { pal: [{ r: 0, g: 0, b: 0, a: 255 }, { r: 255, g: 255, b: 255, a: 255 }], numberofcolors: 2, colorquantcycles: 1, pathomit: 6, ltres: 0.6, qtres: 0.6, blurradius: 0, linefilter: true });
    const layer = td.layers[td.palette.findIndex((p) => p.r < 128)] || [];
    const polys = [];
    for (const path of layer) {
      const pts = [];
      for (const sg of path.segments) {
        if (!pts.length) pts.push([sg.x1, sg.y1]);
        if (sg.type === 'L') pts.push([sg.x2, sg.y2]);
        else { for (const t of [0.5, 1]) { const u = 1 - t; pts.push([u * u * sg.x1 + 2 * u * t * sg.x2 + t * t * sg.x3, u * u * sg.y1 + 2 * u * t * sg.y2 + t * t * sg.y3]); } }
      }
      if (pts.length >= 3) polys.push(pts.map(([x, y]) => [(bx0 + x - pad - x0) * mm, (by0 + y - pad - y0) * mm]));
    }
    if (!polys.length) continue;
    const b = boxes[k], pt = b.pt || [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    groups.push({ name: b.name, polys, kind: 'ink', area: n, ax: (pt[0] - x0) * mm, ay: (pt[1] - y0) * mm });
  }
  return groups.sort((a, b) => b.area - a.area);
}

// ---------- Shared model + sheets ----------
function show({ mode, plan, groups, photo, lineArt, sub }) {
  for (const g of groups) {
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity, sx = 0, sy = 0, n = 0;
    for (const p of g.polys) for (const [x, y] of p) { bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x); by1 = Math.max(by1, y); sx += x; sy += y; n++; }
    Object.assign(g, { bx0, by0, bx1, by1, cx: sx / n, cy: sy / n, d: g.polys.map((p) => 'M' + p.map((q) => q.map((v) => v.toFixed(2)).join(' ')).join('L') + 'Z').join('') });
  }
  // Numerals 10, 12, 14…: biggest part first, as patent drafters usually number the main body first.
  const order = groups.map((g, i) => i).sort((a, b) => groups[b].area - groups[a].area);
  order.forEach((gi, n) => { groups[gi].n = 10 + n * 2; });
  let tx = 0, ty = 0, tw = 0; for (const g of groups) { tx += g.cx * g.area; ty += g.cy * g.area; tw += g.area; }
  P = { mode, plan, groups, order, center: { x: tx / tw, y: ty / tw }, photo, lineArt };
  render();
  $('steps').classList.add('hidden'); $('result').classList.remove('hidden');
  $('rtitle').textContent = plan.title;
  $('rsub').textContent = `${sub} · FIG. 1 view · FIG. 2 exploded`;
  $('source').classList.toggle('hidden', mode !== 'photo');
  if (mode === 'photo') {
    // Images are created only when there is something to show (no empty <img> in the page).
    for (const [id, src, alt] of [['srcPhoto', photo, 'Your photo'], ['srcArt', lineArt, 'Patent line art made from the photo']]) { $(id).querySelector('img')?.remove(); $(id).prepend(el('img', { src, alt })); }
  }
  $('pq').value = plan.query;
  window.scrollTo(0, 0);
  priorArt(plan.query);
  writeSpec();
}

let explode = 0.45;
function layout(ex) {
  const { groups, center } = P;
  // Parts move away from the centre of mass, more vertically than sideways (stacked parts lift off each other).
  const off = groups.map((g) => ({ x: (g.cx - center.x) * 0.8 * ex, y: (g.cy - center.y) * 1.5 * ex }));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  groups.forEach((g, i) => { x0 = Math.min(x0, g.bx0 + off[i].x); y0 = Math.min(y0, g.by0 + off[i].y); x1 = Math.max(x1, g.bx1 + off[i].x); y1 = Math.max(y1, g.by1 + off[i].y); });
  const boxW = SHEET.sw - 56, boxH = SHEET.sh - 52;
  const s = Math.min(boxW / (x1 - x0), boxH / (y1 - y0), 3);
  const fx = SHEET.x + 28 + (boxW - (x1 - x0) * s) / 2 - x0 * s, fy = SHEET.y + 12 + (boxH - (y1 - y0) * s) / 2 - y0 * s;
  const T = (x, y) => [fx + x * s, fy + y * s];
  // Reference numerals in two tidy columns left and right of the figure, ordered by height, each with a lead line.
  const [cxs] = T(center.x, center.y);
  const left = Math.max(SHEET.x + 5, fx + x0 * s - 9), right = Math.min(SHEET.x + SHEET.sw - 5, fx + x1 * s + 9);
  const raw = P.order.map((gi) => { const g = groups[gi], o = off[gi]; const [ax, ay] = T(g.ax + o.x, g.ay + o.y); return { n: g.n, ax, ay, side: ax < cxs ? 'L' : 'R' }; });
  const L = raw.filter((r) => r.side === 'L'), R = raw.filter((r) => r.side === 'R');
  while (Math.abs(L.length - R.length) > 2) { const [from, to, side] = L.length > R.length ? [L, R, 'R'] : [R, L, 'L']; from.sort((a, b) => (side === 'R' ? b.ax - a.ax : a.ax - b.ax)); const m = from.shift(); m.side = side; to.push(m); }
  const labels = [];
  for (const [col, x] of [[L, left], [R, right]]) {
    col.sort((a, b) => a.ay - b.ay);
    let prev = -Infinity; const mine = [];
    for (const c of col) { const ly = Math.max(c.ay, prev + 8); prev = ly; mine.push({ ...c, lx: x, ly }); }
    const over = prev - (SHEET.y + SHEET.sh - 26);
    if (over > 0) for (const l of mine) l.ly -= over;
    labels.push(...mine);
  }
  return { off, s, fx, fy, T, labels };
}
function figure(ex, figNo) {
  const { groups, center } = P, { off, s, fx, fy, T, labels } = layout(ex);
  let body = '';
  if (ex > 0.02) for (let i = 0; i < groups.length; i++) { const g = groups[i], o = off[i]; if (Math.hypot(o.x, o.y) < 3) continue; const [a, b] = T(g.cx, g.cy), [c, d] = T(g.cx + o.x, g.cy + o.y); body += `<line x1="${a.toFixed(2)}" y1="${b.toFixed(2)}" x2="${c.toFixed(2)}" y2="${d.toFixed(2)}" stroke="#000" stroke-width="0.25" stroke-dasharray="4 1.2 0.6 1.2"/>`; }
  groups.forEach((g, i) => {
    const o = off[i];
    body += `<g transform="translate(${(fx + o.x * s).toFixed(2)} ${(fy + o.y * s).toFixed(2)}) scale(${s.toFixed(4)})">`;
    if (g.kind === 'ink') body += `<path d="${g.d}" fill="#000" fill-rule="evenodd"/>`;
    else g.polys.forEach((p, k) => { const d = 'M' + p.map((q) => q.map((v) => v.toFixed(2)).join(' ')).join('L') + 'Z'; body += g.solid[k] ? `<path d="${d}" fill="#000"/>` : `<path d="${d}" fill="#fff" stroke="#000" stroke-width="${(0.42 / s).toFixed(3)}" stroke-linejoin="round"/>`; });
    body += '</g>';
  });
  for (const l of labels) {
    const sx = l.lx + (l.side === 'L' ? 4 : -4);
    body += `<path d="M${sx.toFixed(2)} ${l.ly.toFixed(2)} Q${((sx + l.ax) / 2 + 2).toFixed(2)} ${((l.ly + l.ay) / 2 - 2).toFixed(2)} ${l.ax.toFixed(2)} ${l.ay.toFixed(2)}" fill="none" stroke="#000" stroke-width="0.3"/>`;
    body += `<text x="${(l.lx + (l.side === 'L' ? 2.5 : -2.5)).toFixed(2)}" y="${(l.ly + 1.6).toFixed(2)}" font-family="Arial, Helvetica, sans-serif" font-size="4.4" text-anchor="${l.side === 'L' ? 'end' : 'start'}" fill="#000">${l.n}</text>`;
  }
  void center;
  body += `<text x="${(SHEET.x + SHEET.sw / 2).toFixed(2)}" y="${(SHEET.y + SHEET.sh - 10).toFixed(2)}" font-family="Arial, Helvetica, sans-serif" font-size="7" font-style="italic" font-weight="bold" text-anchor="middle" fill="#000">FIG. ${figNo}</text>`;
  return body;
}
function sheet(n, total, content) {
  const cross = (x, y) => `<path d="M${x - 3} ${y}H${x + 3}M${x} ${y - 3}V${y + 3}" stroke="#000" stroke-width="0.2"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SHEET.w} ${SHEET.h}" width="${SHEET.w}mm" height="${SHEET.h}mm" role="img" aria-label="Patent drawing sheet ${n} of ${total}"><rect width="${SHEET.w}" height="${SHEET.h}" fill="#fff"/>${cross(12, 12)}${cross(SHEET.w - 8, SHEET.h - 6)}<text x="${SHEET.w / 2}" y="16" font-family="Arial, Helvetica, sans-serif" font-size="3.6" text-anchor="middle" fill="#000">${n}/${total}</text>${content}</svg>`;
}
function render() {
  P.svg1 = sheet(1, 2, figure(0, 1));
  P.svg2 = sheet(2, 2, figure(explode, 2));
  $('sheet1').innerHTML = P.svg1;
  $('sheet2').innerHTML = P.svg2;
  $('nums').replaceChildren(...P.order.map((gi) => P.groups[gi]).flatMap((g) => [el('span', { className: 'num', textContent: g.n }), el('span', { textContent: g.name.toLowerCase() })]));
}
$('ex').oninput = () => { explode = +$('ex').value / 100; $('exv').textContent = `${$('ex').value}%`; if (P) { P.svg2 = sheet(2, 2, figure(explode, 2)); $('sheet2').innerHTML = P.svg2; } };
$('play').onclick = () => {
  const t0 = performance.now();
  const tick = (t) => { const p = Math.min(1, (t - t0) / 1800), v = Math.round(100 * (p < 0.5 ? p * 2 : 2 - p * 2) * 0.9); $('ex').value = p < 1 ? v : 45; $('ex').oninput(); if (p < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
};

// ---------- CAD export (DXF R12: every part on its own layer, numerals as text, both figures) ----------
function dxf() {
  const out = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', String(P.groups.length + 2)];
  const layerName = (g) => `${g.n}_${g.name.replace(/[^A-Za-z0-9]+/g, '_').toUpperCase()}`.slice(0, 31);
  for (const g of P.groups) out.push('0', 'LAYER', '2', layerName(g), '70', '0', '62', '7', '6', 'CONTINUOUS');
  out.push('0', 'LAYER', '2', 'NUMERALS', '70', '0', '62', '1', '6', 'CONTINUOUS', '0', 'LAYER', '2', 'ALIGNMENT', '70', '0', '62', '8', '6', 'CONTINUOUS', '0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');
  const f = (v) => v.toFixed(3);
  // Figures side by side in model space: FIG. 1 at x=0, FIG. 2 (exploded) to its right. DXF y points up.
  [[0, 0], [explode, 230]].forEach(([ex, dx], fi) => {
    const { off } = layout(ex);
    P.groups.forEach((g, i) => {
      for (const p of g.polys) {
        out.push('0', 'POLYLINE', '8', layerName(g), '66', '1', '70', '1');
        for (const [x, y] of p) out.push('0', 'VERTEX', '8', layerName(g), '10', f(dx + x + off[i].x), '20', f(-(y + off[i].y)));
        out.push('0', 'SEQEND', '8', layerName(g));
      }
      const tx = dx + g.ax + off[i].x, ty = -(g.ay + off[i].y);
      out.push('0', 'TEXT', '8', 'NUMERALS', '10', f(tx + 3), '20', f(ty + 3), '40', '3.5', '1', String(g.n));
      if (fi === 1 && Math.hypot(off[i].x, off[i].y) > 3) out.push('0', 'LINE', '8', 'ALIGNMENT', '10', f(dx + g.cx), '20', f(-g.cy), '11', f(dx + g.cx + off[i].x), '21', f(-(g.cy + off[i].y)));
    });
    out.push('0', 'TEXT', '8', 'NUMERALS', '10', f(dx), '20', f(-200), '40', '6', '1', `FIG. ${fi + 1}`);
  });
  out.push('0', 'ENDSEC', '0', 'EOF');
  return out.join('\n');
}

// ---------- Prior art ----------
async function svgToPng(svg, w = 900) {
  const img = await load(URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })));
  const c = Object.assign(document.createElement('canvas'), { width: w, height: Math.round((w * SHEET.h) / SHEET.w) });
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}
async function priorArt(query) {
  const box = $('prior');
  box.replaceChildren(el('p', { className: 'note', textContent: `Searching all patents on Google Patents for “${query}” (Tavily)…` }));
  let items = [];
  try { items = (await api('/api/patent/prior', { query })).items; } catch {}
  if (!items.length) { box.replaceChildren(el('p', { className: 'note', textContent: 'No close prior art with drawings found. Try other search words.' })); return; }
  const cards = items.slice(0, 4).map((it) => {
    const meter = el('div', { className: 'meter' }, el('i', { style: 'width:0' }));
    const tags = el('div', { className: 'tags', textContent: 'Comparing drawings…' });
    const card = el('div', { className: 'pa' },
      el('a', { href: it.url, target: '_blank', rel: 'noopener' }, el('img', { src: `/api/patimg?u=${encodeURIComponent(it.img)}`, alt: `Drawing from ${it.number}`, loading: 'lazy' })),
      el('div', {}, el('b', {}, el('a', { href: it.url, target: '_blank', rel: 'noopener', textContent: it.number })), el('small', { textContent: `${(it.date || '').slice(0, 4)} · ${it.title}` }), meter, tags));
    return { it, card, meter, tags };
  });
  const summary = el('div', { className: 'summary', textContent: 'Gemini is comparing your FIG. 1 with these drawings…' });
  box.replaceChildren(summary, ...cards.map((c) => c.card));
  try {
    const fig = await svgToPng(P.svg1);
    const r = await api('/api/patent/compare', { fig, title: P.plan.title, parts: P.groups.map((g) => g.name), items: items.slice(0, 4) });
    summary.textContent = r.summary || '';
    for (const c of cards) {
      const m = (r.items || []).find((x) => String(x.number || '').replace(/\W/g, '') === String(c.it.number).replace(/\W/g, '')) || r.items?.[cards.indexOf(c)];
      if (!m) { c.tags.textContent = ''; continue; }
      const v = Math.max(0, Math.min(100, +m.similarity || 0));
      c.meter.firstChild.style.width = `${v}%`; c.meter.firstChild.style.background = v > 70 ? 'var(--bad)' : v > 40 ? 'var(--warn)' : 'var(--ok)';
      c.tags.replaceChildren(el('div', {}, el('em', { textContent: `${v}% similar` })), el('div', { textContent: `Shared: ${(m.shared || []).slice(0, 3).join(', ') || '—'}` }), el('div', { textContent: `Different: ${(m.different || []).slice(0, 3).join(', ') || '—'}` }));
    }
  } catch (e) { summary.textContent = `Visual comparison unavailable: ${e.message}`; }
}
$('psearch').onsubmit = (e) => { e.preventDefault(); const q = $('pq').value.trim(); if (q && P) priorArt(q); };

// ---------- Brief description of the drawings ----------
async function writeSpec() {
  const nums = P.order.map((gi) => ({ n: P.groups[gi].n, name: P.groups[gi].name.toLowerCase() }));
  const figures = [`FIG. 1: ${P.mode === 'photo' ? 'view' : 'perspective view'} of the ${P.plan.object}`, `FIG. 2: exploded view of the ${P.plan.object}`];
  $('spec').replaceChildren(el('p', { className: 'note', textContent: 'Writing…' }));
  try {
    const s = await api('/api/patent/spec', { title: P.plan.title, figures, parts: nums });
    P.specText = ['BRIEF DESCRIPTION OF THE DRAWINGS', ...(s.brief || []), '', 'DETAILED DESCRIPTION', s.detailed || '', '', 'REFERENCE NUMERALS', ...(s.numerals || nums).map((x) => `${x.n}  ${x.name}`)].join('\n');
    $('spec').replaceChildren(...(s.brief || []).map((t) => el('p', { textContent: t })), el('p', { className: 'note', textContent: s.detailed || '' }));
  } catch (e) { $('spec').replaceChildren(el('p', { className: 'note', textContent: `Couldn't write it: ${e.message}` })); }
}
$('copySpec').onclick = () => P?.specText && navigator.clipboard.writeText(P.specText).catch(() => {});
$('print').onclick = () => print();
const download = (data, name, type) => el('a', { href: URL.createObjectURL(new Blob([data], { type })), download: name }).click();
const slug = () => (P?.plan.title || 'invention').replace(/\W+/g, '-').toLowerCase();
$('svg1').onclick = () => P && download(P.svg1, `${slug()}-sheet-1.svg`, 'image/svg+xml');
$('svg2').onclick = () => P && download(P.svg2, `${slug()}-sheet-2.svg`, 'image/svg+xml');
$('dxf').onclick = () => P && download(dxf(), `${slug()}.dxf`, 'application/dxf');

window.__fig = () => P;
window.__dxf = () => dxf();
