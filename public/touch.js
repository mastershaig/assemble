// Touch Diagrams: F13 draws a diagram as named vector parts; we turn it into (1) an A4 tactile sheet with braille
// labels and a braille key (for swell paper or an embosser) and (2) a talking diagram that names the part under a finger.
import { parseSvg } from './rig.js';
import { partName, raster, trace, simplify } from './parts.js';

const $ = (id) => document.getElementById(id);
const CHIPS = ['a plant cell', 'the human heart', 'the water cycle', 'a flower', 'the solar system', 'a volcano', 'the human eye', 'an insect', 'the human skeleton', 'a leaf'];
const RES = 4; // px per mm when analysing the drawing
const AREA = { x: 8, y: 22, w: 174, h: 180 }; // diagram area on the A4 sheet (mm)

async function api(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error || `HTTP ${r.status}`);
  return d;
}
function el(tag, props = {}, ...kids) { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids.filter((k) => k != null)); return e; }

// ---------- Voice: Gradium, with the browser's voice as a fallback ----------
const voices = new Map();
let audio = null;
function speak(text) {
  if (!text) return;
  audio?.pause(); speechSynthesis.cancel();
  if (!voices.has(text)) voices.set(text, fetch('/api/voice', { method: 'POST', body: JSON.stringify({ text }) }).then((r) => (r.status === 200 ? r.blob() : null)).then((b) => b && URL.createObjectURL(b)).catch(() => null));
  const want = text;
  voices.get(text).then((url) => {
    if (want !== lastSaid) return;
    if (url) { audio = new Audio(url); audio.play().catch(() => {}); }
    else speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  });
  lastSaid = text;
}
let lastSaid = '';

// ---------- Braille (Grade 1 / uncontracted) ----------
const DOTS = { a: '1', b: '12', c: '14', d: '145', e: '15', f: '124', g: '1245', h: '125', i: '24', j: '245', k: '13', l: '123', m: '134', n: '1345', o: '135', p: '1234', q: '12345', r: '1235', s: '234', t: '2345', u: '136', v: '1236', w: '2456', x: '1346', y: '13456', z: '1356', '-': '36', '#': '3456' };
const DIGIT = { 1: 'a', 2: 'b', 3: 'c', 4: 'd', 5: 'e', 6: 'f', 7: 'g', 8: 'h', 9: 'i', 0: 'j' };
function cells(text) {
  const out = []; let num = false;
  for (const ch of text.toLowerCase()) {
    if (ch === ' ') { out.push(null); num = false; continue; }
    if (/\d/.test(ch)) { if (!num) out.push(DOTS['#']); num = true; out.push(DOTS[DIGIT[ch]]); continue; }
    num = false;
    if (DOTS[ch]) out.push(DOTS[ch]);
  }
  return out;
}
const UNI = (d) => String.fromCharCode(0x2800 + [...d].reduce((a, n) => a | (1 << ([0, 0, 1, 2, 3, 4, 5][n])), 0));
const unicode = (text) => cells(text).map((c) => (c ? UNI(c) : ' ')).join('');
// Standard braille size: dots 1.5 mm, 2.5 mm apart in a cell, cells 6 mm apart, lines 10 mm apart.
function brailleSvg(text, x, y) {
  let s = '';
  cells(text).forEach((c, i) => {
    if (!c) return;
    for (const n of c) { const d = +n, cx = x + i * 6 + (d > 3 ? 2.5 : 0), cy = y + ((d - 1) % 3) * 2.5; s += `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="0.75"/>`; }
  });
  return s;
}
const brailleWidth = (text) => Math.max(1, cells(text).length) * 6 - 3.5;

// ---------- Home ----------
for (const c of CHIPS) $('chips').append(el('button', { className: 'chip', type: 'button', textContent: c, onclick: () => make(c) }));
$('ask').onsubmit = (e) => { e.preventDefault(); const v = $('topic').value.trim(); if (v) make(v); };
$('new').onclick = () => { $('result').classList.add('hidden'); $('home').classList.remove('hidden'); history.replaceState(null, '', location.pathname); };

function stepper() {
  $('steps').replaceChildren(); $('steps').classList.remove('hidden');
  return (label) => {
    const t0 = performance.now(), row = el('div', { className: 'step' }, el('i'), el('span', { textContent: label }), el('small'));
    $('steps').append(row);
    return { done: (n) => { row.classList.add('done'); row.lastChild.textContent = n ?? `${((performance.now() - t0) / 1000).toFixed(1)}s`; }, fail: () => row.classList.add('fail') };
  };
}

let D = null; // the current diagram

async function make(topic) {
  $('home').classList.add('hidden'); $('result').classList.add('hidden');
  const step = stepper();
  const s1 = step(`F13 Espresso draws ${topic} as named parts`);
  let svgText;
  try {
    const d = await api('/api/generate', { prompt: `${topic}, simple clear educational science diagram, each part drawn separately, bold outlines, no text, no labels, no background`, subject: topic });
    svgText = d.svg; s1.done();
  } catch (e) { s1.fail(); $('steps').append(el('p', { textContent: `Couldn't draw that: ${e.message}` })); setTimeout(() => { $('steps').classList.add('hidden'); $('home').classList.remove('hidden'); }, 2500); return; }
  const s2 = step('Finding parts and outlines');
  const A = await analyse(svgText);
  s2.done(`${A.groups.length} parts`);
  const s3 = step('Checking facts (Tavily) and writing labels (Gemini)');
  let info;
  try { info = await api('/api/describe', { topic, parts: A.groups.map((g) => g.name) }); s3.done(); }
  catch { info = { title: topic, summary: '', parts: A.groups.map((g) => ({ name: g.name, label: g.name.toLowerCase(), fact: '' })) }; s3.fail(); }
  const s4 = step('Laying out the tactile sheet with braille');
  D = { topic, ...A, info };
  A.groups.forEach((g, i) => { g.label = info.parts[i]?.label || g.name.toLowerCase(); g.fact = info.parts[i]?.fact || ''; });
  buildSheet();
  s4.done();
  setTimeout(() => { $('steps').classList.add('hidden'); show(); }, 400);
}

// ---------- Analyse the F13 drawing: which named part covers each pixel ----------
async function analyse(svgText) {
  const svg = parseSvg(svgText);
  const host = el('div'); host.style.cssText = 'position:fixed;left:-99999px;top:0;width:800px;height:800px;visibility:hidden';
  svg.setAttribute('width', 800); svg.setAttribute('height', 800);
  host.append(svg); document.body.append(host);
  try {
    let bb = svg.getBBox();
    svg.setAttribute('preserveAspectRatio', 'none');
    // Crop to what is actually drawn (F13 drawings can carry empty margins), then size to fill the sheet area.
    {
      svg.setAttribute('viewBox', [bb.x, bb.y, bb.width, bb.height].join(' '));
      const tw = 400, th = Math.max(20, Math.round((400 * bb.height) / bb.width)), t = (await raster(svg, tw, th)).data;
      let x0 = tw, y0 = th, x1 = 0, y1 = 0;
      for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) { const j = (y * tw + x) * 4; if (t[j + 3] > 20 && !(t[j] > 240 && t[j + 1] > 240 && t[j + 2] > 240)) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; } }
      if (x1 > x0 && y1 > y0) { const sx = bb.width / tw, sy = bb.height / th; bb = { x: bb.x + (x0 - 2) * sx, y: bb.y + (y0 - 2) * sy, width: (x1 - x0 + 5) * sx, height: (y1 - y0 + 5) * sy }; }
    }
    svg.setAttribute('viewBox', [bb.x, bb.y, bb.width, bb.height].join(' '));
    const s = Math.min((AREA.w * RES) / bb.width, (AREA.h * RES) / bb.height);
    const W = Math.round(bb.width * s), H = Math.round(bb.height * s);
    const parts = [];
    for (const e of svg.querySelectorAll('[data-part], g[id^="component-"]')) if (!parts.some((p) => p.el.contains(e))) parts.push({ el: e, name: (partName(e) || 'part').replace(/^\w/, (c) => c.toUpperCase()) });
    // Group parts with the same name (12 chloroplasts are one key entry).
    const groupOf = new Map(), groups = [];
    for (const p of parts) { const k = p.name.toLowerCase(); if (!groupOf.has(k)) { groupOf.set(k, groups.length); groups.push({ name: p.name, area: 0 }); } p.g = groupOf.get(k); }
    const hide = (keep) => { for (const p of parts) p.el.style.display = keep === 'all' || p === keep ? '' : 'none'; };
    hide(null); const base = (await raster(svg, W, H)).data;
    // Unnamed near-white fills are the paper background, not a part.
    const white = (d, j) => d[j] > 240 && d[j + 1] > 240 && d[j + 2] > 240;
    const paper = new Uint8Array(base.length / 4);
    for (let j = 0; j < base.length; j += 4) if (base[j + 3] > 100 && white(base, j)) paper[j / 4] = 1;
    hide('all'); const full = await raster(svg, W, H); const hi = await raster(svg, W * 2, H * 2);
    const N = W * H, lab = new Int16Array(N).fill(-1), F = full.data;
    for (let k = 0; k < parts.length; k++) {
      hide(parts[k]);
      const r = (await raster(svg, W, H)).data;
      for (let i = 0; i < N; i++) { const j = i * 4; if (r[j + 3] > 100 && (base[j + 3] < 100 || Math.abs(r[j] - base[j]) + Math.abs(r[j + 1] - base[j + 1]) + Math.abs(r[j + 2] - base[j + 2]) > 48)) lab[i] = parts[k].g; }
    }
    hide('all');
    // Unnamed strokes and edges take the neighboring part.
    for (let pass = 0; pass < 6; pass++) for (let i = 0; i < N; i++) if (lab[i] < 0 && F[i * 4 + 3] > 100 && !paper[i]) {
      const x = i % W; lab[i] = x > 0 && lab[i - 1] >= 0 ? lab[i - 1] : x < W - 1 && lab[i + 1] >= 0 ? lab[i + 1] : i >= W && lab[i - W] >= 0 ? lab[i - W] : i < N - W && lab[i + W] >= 0 ? lab[i + W] : -1;
    }
    // Connected regions per part; specks merge into a neighbor.
    const comp = new Int32Array(N).fill(-1), regions = [];
    for (let i = 0; i < N; i++) {
      if (lab[i] < 0 || comp[i] >= 0) continue;
      const id = regions.length, px = [i]; comp[i] = id;
      for (let q = 0; q < px.length; q++) { const p = px[q], x = p % W; for (const nb of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) if (nb >= 0 && nb < N && comp[nb] < 0 && lab[nb] === lab[i]) { comp[nb] = id; px.push(nb); } }
      regions.push({ id, g: lab[i], px, alive: true });
    }
    for (const r of regions) {
      if (r.px.length >= 10) continue;
      let to = -1;
      for (const p of r.px) { const x = p % W; for (const nb of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) if (nb >= 0 && nb < N && comp[nb] >= 0 && comp[nb] !== r.id && regions[comp[nb]].alive) { to = comp[nb]; break; } if (to >= 0) break; }
      if (to >= 0) { for (const p of r.px) { comp[p] = to; lab[p] = regions[to].g; } regions[to].px.push(...r.px); }
      else for (const p of r.px) { comp[p] = -1; lab[p] = -1; }
      r.alive = false; r.px = [];
    }
    const live = regions.filter((r) => r.alive);
    for (const r of live) {
      groups[r.g].area += r.px.length;
      let mx = W, my = H, Mx = 0, My = 0;
      for (const p of r.px) { const x = p % W, y = (p / W) | 0; if (x < mx) mx = x; if (y < my) my = y; if (x > Mx) Mx = x; if (y > My) My = y; }
      Object.assign(r, { mx, my, bw: Mx - mx + 1, bh: My - my + 1 });
    }
    // Drop part names that ended up with no visible pixels.
    const used = groups.map((g, i) => (g.area > 0 ? i : -1)).filter((i) => i >= 0);
    const remap = new Map(used.map((g, n) => [g, n]));
    const G = used.map((i) => ({ ...groups[i], regions: [] }));
    for (const r of live) { r.g = remap.get(r.g); G[r.g].regions.push(r); }
    for (let i = 0; i < N; i++) lab[i] = lab[i] >= 0 && remap.has(lab[i]) ? remap.get(lab[i]) : -1;
    return { W, H, lab, groups: G, regions: live, color: hi.canvas };
  } finally { host.remove(); }
}

// Deepest point inside a region (chamfer distance), to place a braille label where it has the most room.
function deepest(r, W, H, lab) {
  const w = r.bw + 2, h = r.bh + 2, d = new Float32Array(w * h);
  const inR = new Set(r.px);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const gx = r.mx + x - 1, gy = r.my + y - 1; d[y * w + x] = gx >= 0 && gy >= 0 && gx < W && gy < H && inR.has(gy * W + gx) ? 1e9 : 0; }
  for (let y = 1; y < h; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (d[i]) d[i] = Math.min(d[i], d[i - 1] + 1, d[i - w] + 1, d[i - w - 1] + 1.4, d[i - w + 1] + 1.4); }
  for (let y = h - 2; y >= 0; y--) for (let x = w - 2; x >= 1; x--) { const i = y * w + x; if (d[i]) d[i] = Math.min(d[i], d[i + 1] + 1, d[i + w] + 1, d[i + w + 1] + 1.4, d[i + w - 1] + 1.4); }
  let best = 0, bi = 0;
  for (let i = 0; i < d.length; i++) if (d[i] > best && d[i] < 1e8) { best = d[i]; bi = i; }
  return { x: r.mx + (bi % w) - 1, y: r.my + ((bi / w) | 0) - 1, r: best };
}

// ---------- The tactile sheet (A4 landscape, mm units) ----------
const PATTERNS = {
  dots: '<pattern id="p-dots" width="3.2" height="3.2" patternUnits="userSpaceOnUse"><circle cx="1.6" cy="1.6" r="0.55" fill="#000"/></pattern>',
  diag: '<pattern id="p-diag" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="3" stroke="#000" stroke-width="0.5"/></pattern>',
  horiz: '<pattern id="p-horiz" width="3" height="3" patternUnits="userSpaceOnUse"><line x1="0" y1="1.5" x2="3" y2="1.5" stroke="#000" stroke-width="0.5"/></pattern>',
  cross: '<pattern id="p-cross" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 2H4M2 0V4" stroke="#000" stroke-width="0.45"/></pattern>',
  vert: '<pattern id="p-vert" width="3" height="3" patternUnits="userSpaceOnUse"><line x1="1.5" y1="0" x2="1.5" y2="3" stroke="#000" stroke-width="0.5"/></pattern>',
  sparse: '<pattern id="p-sparse" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="0.7" fill="#000"/></pattern>',
};
const ORDER = ['dots', 'diag', 'horiz', 'cross', 'vert', 'sparse'];
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

function buildSheet() {
  const { W, H, groups, regions, lab } = D;
  const k = 1 / RES, ox = AREA.x + (AREA.w - W * k) / 2, oy = AREA.y + (AREA.h - H * k) / 2;
  const mm = (x, y) => [ox + x * k, oy + y * k];
  // Key letters in order of size; the biggest part (usually the outline/container) stays plain.
  const rank = groups.map((g, i) => i).sort((a, b) => groups[b].area - groups[a].area);
  // Only as many parts as the braille key can hold get a letter (tactile guidelines favor fewer labels anyway);
  // the rest stay in the drawing and in the talking diagram.
  let room = 205 - 30, fit = 0;
  for (const gi of rank) { const h = wrapBraille(groups[gi].label, 13).length * 10 + 5.5; if (room - h < 8 && fit) break; room -= h; fit++; }
  rank.forEach((gi, n) => { const g = groups[gi]; g.letter = n < fit ? LETTERS[n] : ''; g.pattern = n === 0 || n >= fit ? null : ORDER[(n - 1) % ORDER.length]; });
  const extra = rank.length - fit;
  let body = '';
  // Shapes, biggest first so smaller parts sit on top (white fill hides the texture beneath).
  for (const r of [...regions].sort((a, b) => b.px.length - a.px.length)) {
    const g = groups[r.g];
    const mask = new Uint8Array(r.bw * r.bh);
    for (const p of r.px) mask[(((p / W) | 0) - r.my) * r.bw + (p % W) - r.mx] = 1;
    const ring = simplify(trace(mask, r.bw, r.bh), 1.4, 90);
    if (ring.length < 3) continue;
    const d = 'M' + ring.map(([x, y]) => mm(r.mx + x + 0.5, r.my + y + 0.5).map((v) => v.toFixed(2)).join(' ')).join('L') + 'Z';
    const areaMm = r.px.length * k * k;
    if (areaMm < 22) body += `<path d="${d}" fill="#000"/>`;
    else body += `<path d="${d}" fill="#fff"/>${g.pattern ? `<path d="${d}" fill="url(#p-${g.pattern})"/>` : ''}<path d="${d}" fill="none" stroke="#000" stroke-width="1" stroke-linejoin="round"/>`;
  }
  // Braille letter on each part: inside if there is room, else a leader line to the margin.
  const slots = { left: [], right: [] };
  let labels = '';
  for (const gi of rank.slice(0, fit)) {
    const g = groups[gi];
    const r = g.regions.sort((a, b) => b.px.length - a.px.length)[0];
    const p = deepest(r, W, H, lab);
    const [px, py] = mm(p.x, p.y);
    if (p.r * k >= 5.2) {
      labels += `<rect x="${(px - 3.6).toFixed(2)}" y="${(py - 4.6).toFixed(2)}" width="7.2" height="9.2" rx="1.6" fill="#fff" stroke="#000" stroke-width="0.35"/><g fill="#000">${brailleSvg(g.letter, px - 1.25, py - 2.5)}</g>`;
    } else {
      const side = px < ox + (W * k) / 2 ? 'left' : 'right';
      const sx = side === 'left' ? 4 : 180;
      let sy = Math.min(200, Math.max(26, py));
      while (slots[side].some((y) => Math.abs(y - sy) < 11)) sy += 11;
      slots[side].push(sy);
      labels += `<line x1="${px.toFixed(2)}" y1="${py.toFixed(2)}" x2="${(sx + (side === 'left' ? 7 : -1)).toFixed(2)}" y2="${sy.toFixed(2)}" stroke="#000" stroke-width="0.5"/><circle cx="${px.toFixed(2)}" cy="${py.toFixed(2)}" r="1.1" fill="#000"/>`;
      labels += `<rect x="${(sx - 0.6).toFixed(2)}" y="${(sy - 4.6).toFixed(2)}" width="7.2" height="9.2" rx="1.6" fill="#fff" stroke="#000" stroke-width="0.35"/><g fill="#000">${brailleSvg(g.letter, sx + 1.6, sy - 2.5)}</g>`;
    }
  }
  // Title (braille + small print for the sighted teacher) and the key.
  const title = (D.info.title || D.topic).toLowerCase().replace(/[^a-z0-9 -]/g, '').slice(0, 28);
  let key = `<g fill="#000">${brailleSvg(title, 10, 8)}</g><text x="10" y="19" font-size="3.4" font-family="Arial" fill="#555">${esc(D.info.title || D.topic)}</text>`;
  key += `<line x1="188" y1="8" x2="188" y2="202" stroke="#000" stroke-width="0.4"/><g fill="#000">${brailleSvg('key', 193, 10)}</g><text x="193" y="21" font-size="3.2" font-family="Arial" fill="#555">Key</text>`;
  // Each key row: braille letter, texture swatch, braille word (wrapped at 10 cells), small print for the teacher.
  let y = 30;
  for (const gi of rank.slice(0, fit)) {
    const g = groups[gi], lines = wrapBraille(g.label, 13);
    if (y + lines.length * 10 + 4 > 205) break;
    key += `<g fill="#000">${brailleSvg(g.letter, 193, y)}</g>`;
    key += g.pattern ? `<rect x="200" y="${y - 1}" width="8" height="7" fill="url(#p-${g.pattern})" stroke="#000" stroke-width="0.4"/>` : `<rect x="200" y="${y - 1}" width="8" height="7" fill="#fff" stroke="#000" stroke-width="0.4"/>`;
    lines.forEach((ln, i) => { key += `<g fill="#000">${brailleSvg(ln, 213, y + i * 10)}</g>`; });
    y += lines.length * 10;
    key += `<text x="193" y="${y + 0.5}" font-size="2.9" font-family="Arial" fill="#555">${g.letter} = ${esc(g.label)}</text>`;
    y += 5.5;
  }
  if (extra > 0) key += `<text x="193" y="${Math.min(207, y + 2)}" font-size="2.8" font-family="Arial" fill="#555">+${extra} smaller parts: see the talking diagram</text>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 297 210" width="297mm" height="210mm" role="img" aria-label="${esc(`Tactile diagram: ${D.info.title || D.topic}`)}"><defs>${Object.values(PATTERNS).join('')}</defs><rect width="297" height="210" fill="#fff"/>${body}${labels}${key}</svg>`;
  D.svg = svg;
}
function wrapBraille(text, max) {
  const out = []; let line = '';
  for (const w of text.split(' ')) { const t = line ? `${line} ${w}` : w; if (t.length <= max) line = t; else { if (line) out.push(line); line = w; while (line.length > max) { out.push(line.slice(0, max - 1) + '-'); line = line.slice(max - 1); } } }
  if (line) out.push(line);
  return out;
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- Result view ----------
function show() {
  $('result').classList.remove('hidden');
  $('rtitle').textContent = D.info.title || D.topic;
  $('sheet').innerHTML = D.svg;
  $('summary').textContent = D.info.summary || `A diagram of ${D.topic} with ${D.groups.length} labeled parts.`;
  const rank = [...D.groups].sort((a, b) => (a.letter || '~').localeCompare(b.letter || '~'));
  $('key').replaceChildren(...rank.map((g) => el('li', {}, el('span', { className: 'k', textContent: g.letter || '–' }), el('span', { className: 'br', textContent: unicode(g.label), ariaHidden: 'true' }), el('span', { textContent: g.label }))));
  $('partBtns').replaceChildren(...rank.map((g) => el('button', { type: 'button', textContent: g.label, onclick: () => focusPart(D.groups.indexOf(g), true), ariaPressed: 'false' })));
  $('now').textContent = ''; $('nowfact').textContent = 'Use the talking diagram tab to explore by touch, or pick a part.';
  setTab('sheet');
  drawTalk();
}
function setTab(t) {
  $('tabSheet').setAttribute('aria-selected', t === 'sheet'); $('tabTalk').setAttribute('aria-selected', t === 'talk');
  $('sheet').classList.toggle('hidden', t !== 'sheet'); $('talkview').classList.toggle('hidden', t !== 'talk');
  if (t === 'talk') { drawTalk(); speak(`${D.info.title || D.topic}. Move your finger over the picture. ${D.groups.length} parts to find.`); }
}
$('tabSheet').onclick = () => setTab('sheet');
$('tabTalk').onclick = () => setTab('talk');
$('print').onclick = () => { setTab('sheet'); setTimeout(() => print(), 50); };
$('dlsvg').onclick = () => { const a = el('a', { href: URL.createObjectURL(new Blob([D.svg], { type: 'image/svg+xml' })), download: `${(D.info.title || D.topic).replace(/\W+/g, '-').toLowerCase()}-tactile.svg` }); a.click(); };
$('copyAlt').onclick = () => navigator.clipboard.writeText($('summary').textContent).catch(() => {});
$('readAlt').onclick = () => speak($('summary').textContent);

// ---------- Talking diagram ----------
let current = -1;
const tc = $('tc'), tg = tc.getContext('2d');
function drawTalk() {
  if (!D) return;
  tc.width = D.W * 2; tc.height = D.H * 2;
  tg.fillStyle = '#fff'; tg.fillRect(0, 0, tc.width, tc.height);
  tg.drawImage(D.color, 0, 0);
  if (current >= 0) {
    // Highlight the touched part: dim everything else.
    const img = tg.getImageData(0, 0, tc.width, tc.height), d = img.data, W = D.W;
    for (let y = 0; y < tc.height; y++) for (let x = 0; x < tc.width; x++) {
      const g = D.lab[(y >> 1) * W + (x >> 1)], i = (y * tc.width + x) * 4;
      if (g !== current) { d[i] = d[i] * 0.35 + 255 * 0.65; d[i + 1] = d[i + 1] * 0.35 + 255 * 0.65; d[i + 2] = d[i + 2] * 0.35 + 255 * 0.65; }
    }
    tg.putImageData(img, 0, 0);
  }
}
function focusPart(g, sayFact) {
  if (g < 0 || !D.groups[g]) return;
  const part = D.groups[g], changed = g !== current;
  current = g;
  $('now').textContent = part.label;
  $('nowfact').textContent = part.fact;
  for (const b of $('partBtns').children) b.setAttribute('aria-pressed', b.textContent === part.label);
  if (changed) { navigator.vibrate?.(30); drawTalk(); }
  speak(sayFact && part.fact ? `${part.label}. ${part.fact}` : part.label);
}
const partAt = (e) => { const r = tc.getBoundingClientRect(), x = Math.floor(((e.clientX - r.left) / r.width) * D.W), y = Math.floor(((e.clientY - r.top) / r.height) * D.H); return x >= 0 && y >= 0 && x < D.W && y < D.H ? D.lab[y * D.W + x] : -1; };
let tapT = 0;
tc.addEventListener('pointermove', (e) => { const g = partAt(e); if (g >= 0 && g !== current) focusPart(g, false); else if (g < 0 && current >= 0 && e.pointerType !== 'mouse') { current = -1; navigator.vibrate?.(10); drawTalk(); } });
tc.addEventListener('pointerdown', (e) => { const g = partAt(e); if (g < 0) return; const now = performance.now(); focusPart(g, now - tapT < 400 || e.pointerType === 'mouse'); tapT = now; });

window.__touch = () => D;
