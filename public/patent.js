// FIG.1: description → Gemini plans the parts → F13 draws them as named vector parts → black-line patent figures
// with reference numerals (FIG. 1 assembled, FIG. 2 exploded, live slider) → prior art from Google Patents compared
// visually by Gemini → brief description of the drawings and the numeral list.
import { trace, simplify } from './parts.js';
import { analyse, deepest } from './diagram.js';

const $ = (id) => document.getElementById(id);
const CHIPS = [
  ['Snap mousetrap', 'A mousetrap with a wooden base, a U-shaped wire striker driven by a coiled spring, a holding bar that keeps the striker cocked, and a bait pedal that releases the holding bar when a mouse touches it.'],
  ['Flip-top bottle', 'A reusable water bottle with a flip-top lid on a hinge, a silicone seal inside the lid, a push button that opens the lid, and a carry loop on the side of the lid.'],
  ['Folding step stool', 'A folding step stool with two steps, side rails that fold flat, a locking brace, and non-slip rubber feet.'],
  ['Pepper grinder', 'A pepper grinder with a transparent body holding peppercorns, a top knob that turns a ceramic burr grinder, and an adjustment nut to set coarseness.'],
  ['Bicycle bell', 'A bicycle bell with a domed metal bell cap, a spring-loaded thumb lever, an internal striker, and a clamp that fits around the handlebar.'],
  ['Desk stapler', 'A desk stapler with a base, an anvil plate, a hinged top arm holding a magazine of staples, a spring-loaded pusher, and a rubber foot.'],
];
const RES = 4; // px per mm for analysis
const SHEET = { w: 215.9, h: 279.4, x: 25, y: 25, sw: 176, sh: 244 }; // US Letter; sight inside the 37 CFR 1.84 margins
const FIGBOX = { w: 150, h: 175 };

async function api(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error || `HTTP ${r.status}`);
  return d;
}
function el(tag, props = {}, ...kids) { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids.filter((k) => k != null)); return e; }
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

for (const [label, text] of CHIPS) $('chips').append(el('button', { className: 'chip', type: 'button', textContent: label, onclick: () => { $('desc').value = text; make(text); } }));
$('ask').onsubmit = (e) => { e.preventDefault(); const v = $('desc').value.trim(); if (v) make(v); };
$('new').onclick = () => { $('result').classList.add('hidden'); $('home').classList.remove('hidden'); };

function stepper() {
  $('steps').replaceChildren(); $('steps').classList.remove('hidden');
  return (label) => {
    const t0 = performance.now(), row = el('div', { className: 'step' }, el('i'), el('span', { textContent: label }), el('small'));
    $('steps').append(row);
    return { done: (n) => { row.classList.add('done'); row.lastChild.textContent = n ?? `${((performance.now() - t0) / 1000).toFixed(1)}s`; }, fail: () => row.classList.add('fail') };
  };
}

let P = null; // current project

async function make(description) {
  $('home').classList.add('hidden'); $('result').classList.add('hidden');
  const step = stepper();
  const s1 = step('Gemini plans the figure and names the parts');
  let plan;
  try { plan = await api('/api/patent/plan', { description }); s1.done(`${plan.parts.length} parts`); }
  catch (e) { s1.fail(); return fail(e); }
  const s2 = step('F13 Espresso draws each part as a separate vector shape');
  let A;
  try {
    const prompt = `${plan.object}: ${plan.parts.join(', ')}; technical patent-style line drawing, perspective view, each part a separate named shape, no text, no background`;
    const d = await api('/api/generate', { prompt, subject: plan.object });
    s2.done();
    const s3 = step('Tracing parts into black patent line art');
    A = await analyse(d.svg, { wMm: FIGBOX.w, hMm: FIGBOX.h, res: RES });
    if (A.groups.length < 3) {
      const d2 = await api('/api/generate', { prompt: `${plan.object}, exploded technical drawing showing separately: ${plan.parts.join(', ')}. Flat vector, each part its own named shape, no text`, subject: plan.object });
      const B = await analyse(d2.svg, { wMm: FIGBOX.w, hMm: FIGBOX.h, res: RES });
      if (B.groups.length > A.groups.length) A = B;
    }
    s3.done(`${A.groups.length} numbered parts`);
  } catch (e) { s2.fail(); return fail(e); }
  for (const g of A.groups) if (/^part$/i.test(g.name)) g.name = 'Component';
  P = { description, plan, ...A };
  prepare();
  render();
  $('steps').classList.add('hidden'); $('result').classList.remove('hidden');
  $('rtitle').textContent = plan.title;
  $('rsub').textContent = `${P.groups.length} parts drawn by F13 · FIG. 1 perspective · FIG. 2 exploded`;
  window.scrollTo(0, 0);
  priorArt();
  writeSpec();
}
function fail(e) { $('steps').append(el('p', { textContent: `Something went wrong: ${e.message}` })); setTimeout(() => { $('steps').classList.add('hidden'); $('home').classList.remove('hidden'); }, 3000); }

// ---------- Geometry: each part's outline paths (mm, figure-local), centroid, numeral anchor ----------
function prepare() {
  const { W, H, groups, regions, lab } = P;
  const k = 1 / RES;
  // Numerals in patent style: 10, 12, 14… biggest (outermost) part first.
  const order = groups.map((g, i) => i).sort((a, b) => groups[b].area - groups[a].area);
  order.forEach((gi, n) => { groups[gi].n = 10 + n * 2; });
  for (const g of groups) { g.paths = []; g.cx = 0; g.cy = 0; g.w = 0; }
  for (const r of [...regions].sort((a, b) => b.px.length - a.px.length)) {
    const g = groups[r.g];
    const mask = new Uint8Array(r.bw * r.bh);
    for (const p of r.px) mask[(((p / W) | 0) - r.my) * r.bw + (p % W) - r.mx] = 1;
    const ring = simplify(trace(mask, r.bw, r.bh), 1.2, 120);
    if (ring.length < 3) continue;
    const pts = ring.map(([x, y]) => [(r.mx + x + 0.5) * k, (r.my + y + 0.5) * k]);
    g.paths.push({ d: 'M' + pts.map((p) => p.map((v) => v.toFixed(2)).join(' ')).join('L') + 'Z', area: r.px.length, solid: r.px.length * k * k < 6 });
    let sx = 0, sy = 0; for (const p of r.px) { sx += p % W; sy += (p / W) | 0; }
    g.cx += sx * k; g.cy += sy * k; g.w += r.px.length;
  }
  for (const g of groups) { g.cx /= g.w || 1; g.cy /= g.w || 1; }
  for (const g of groups) { const r = g.regions.sort((a, b) => b.px.length - a.px.length)[0]; const p = deepest(r, W, H, lab); g.ax = p.x * k; g.ay = p.y * k; }
  P.order = order;
  P.size = { w: W * k, h: H * k };
  let tx = 0, ty = 0, tw = 0; for (const g of groups) { tx += g.cx * g.w; ty += g.cy * g.w; tw += g.w; }
  P.center = { x: tx / tw, y: ty / tw };
  // Draw order: biggest first so smaller parts sit on top (their white fill hides lines behind them).
  P.drawOrder = [...P.regions].sort((a, b) => b.px.length - a.px.length).map((r) => r.g).filter((g, i, a) => a.indexOf(g) === i);
}

// ---------- Sheets ----------
let explode = 0.7;
function figure(ex, figNo) {
  const { groups, size, center } = P;
  // Exploded offsets: every part moves away from the figure's centre of mass, proportionally to its distance.
  const off = groups.map((g) => ({ x: (g.cx - center.x) * 1.1 * ex, y: (g.cy - center.y) * 1.1 * ex }));
  // Fit the (possibly exploded) figure into the box above the FIG. label.
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const g of groups) for (const r of g.regions) { const o = off[groups.indexOf(g)], k = 1 / RES; x0 = Math.min(x0, r.mx * k + o.x); y0 = Math.min(y0, r.my * k + o.y); x1 = Math.max(x1, (r.mx + r.bw) * k + o.x); y1 = Math.max(y1, (r.my + r.bh) * k + o.y); }
  const boxW = SHEET.sw - 56, boxH = SHEET.sh - 52;
  const s = Math.min(boxW / (x1 - x0), boxH / (y1 - y0), 3);
  const fx = SHEET.x + 28 + (boxW - (x1 - x0) * s) / 2 - x0 * s, fy = SHEET.y + 12 + (boxH - (y1 - y0) * s) / 2 - y0 * s;
  const T = (x, y) => [fx + x * s, fy + y * s];
  let body = '';
  // Exploded views: dash-dot alignment lines show where each part came from.
  if (ex > 0.02) for (const g of groups) { const o = off[groups.indexOf(g)]; if (Math.hypot(o.x, o.y) < 3) continue; const [a, b] = T(g.cx, g.cy), [c, d] = T(g.cx + o.x, g.cy + o.y); body += `<line x1="${a.toFixed(2)}" y1="${b.toFixed(2)}" x2="${c.toFixed(2)}" y2="${d.toFixed(2)}" stroke="#000" stroke-width="0.25" stroke-dasharray="4 1.2 0.6 1.2"/>`; }
  for (const gi of P.drawOrder) {
    const g = groups[gi], o = off[gi];
    body += `<g transform="translate(${(fx + o.x * s).toFixed(2)} ${(fy + o.y * s).toFixed(2)}) scale(${s.toFixed(4)})">`;
    for (const p of g.paths) body += p.solid ? `<path d="${p.d}" fill="#000"/>` : `<path d="${p.d}" fill="#fff" stroke="#000" stroke-width="${(0.42 / s).toFixed(3)}" stroke-linejoin="round"/>`;
    body += '</g>';
  }
  // Reference numerals in two tidy columns left and right of the figure, ordered by height, each with a lead line.
  const [cxs] = T(center.x, center.y);
  const left = fx + x0 * s - 9, right = fx + x1 * s + 9;
  const raw = P.order.map((gi) => { const g = groups[gi], o = off[gi]; const [ax, ay] = T(g.ax + o.x, g.ay + o.y); return { n: g.n, ax, ay, side: ax < cxs ? 'L' : 'R' }; });
  // Balance the columns so neither gets crowded.
  const L = raw.filter((r) => r.side === 'L'), R = raw.filter((r) => r.side === 'R');
  while (Math.abs(L.length - R.length) > 2) { const [from, to, side] = L.length > R.length ? [L, R, 'R'] : [R, L, 'L']; from.sort((a, b) => (side === 'R' ? b.ax - a.ax : a.ax - b.ax)); const m = from.shift(); m.side = side; to.push(m); }
  const labels = [];
  for (const [col, x] of [[L, Math.max(SHEET.x + 5, left)], [R, Math.min(SHEET.x + SHEET.sw - 5, right)]]) {
    col.sort((a, b) => a.ay - b.ay);
    let prev = -Infinity;
    for (const c of col) { const ly = Math.max(c.ay, prev + 8); prev = ly; labels.push({ ...c, lx: x, ly }); }
    // If the column ran off the bottom, shift it up.
    const over = prev - (SHEET.y + SHEET.sh - 26);
    if (over > 0) for (const l of labels) if (col.includes(raw.find((r) => r.n === l.n))) l.ly -= over;
  }
  for (const l of labels) {
    const ex2 = l.lx + (l.side === 'L' ? 4 : -4), ey2 = l.ly;
    body += `<path d="M${ex2.toFixed(2)} ${ey2.toFixed(2)} Q${((ex2 + l.ax) / 2 + 2).toFixed(2)} ${((ey2 + l.ay) / 2 - 2).toFixed(2)} ${l.ax.toFixed(2)} ${l.ay.toFixed(2)}" fill="none" stroke="#000" stroke-width="0.3"/>`;
    body += `<text x="${(l.lx + (l.side === 'L' ? 2.5 : -2.5)).toFixed(2)}" y="${(l.ly + 1.6).toFixed(2)}" font-family="Arial, Helvetica, sans-serif" font-size="4.4" text-anchor="${l.side === 'L' ? 'end' : 'start'}" fill="#000">${l.n}</text>`;
  }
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
  const names = P.order.map((gi) => P.groups[gi]);
  $('nums').replaceChildren(...names.flatMap((g) => [el('span', { className: 'num', textContent: g.n }), el('span', { textContent: g.name.toLowerCase() })]));
}
$('ex').oninput = () => { explode = +$('ex').value / 100; $('exv').textContent = `${$('ex').value}%`; if (P) { P.svg2 = sheet(2, 2, figure(explode, 2)); $('sheet2').innerHTML = P.svg2; } };
$('play').onclick = () => {
  const t0 = performance.now();
  const tick = (t) => { const p = Math.min(1, (t - t0) / 1600), v = Math.round(100 * (p < 0.5 ? p * 2 : 2 - p * 2) * 0.9); $('ex').value = p < 1 ? v : 70; $('ex').oninput(); if (p < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
};

// ---------- Prior art ----------
async function svgToPng(svg, w = 900) {
  const img = new Image(); img.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })); await img.decode();
  const c = Object.assign(document.createElement('canvas'), { width: w, height: Math.round((w * SHEET.h) / SHEET.w) });
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}
async function priorArt() {
  const box = $('prior');
  box.replaceChildren(el('p', { className: 'note', textContent: `Searching Google Patents for “${P.plan.query}” (Tavily)…` }));
  let items = [];
  try { items = (await api('/api/patent/prior', { query: P.plan.query })).items; } catch {}
  if (!items.length) { box.replaceChildren(el('p', { className: 'note', textContent: 'No close prior art found with drawings.' })); return; }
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

// ---------- Brief description of the drawings ----------
async function writeSpec() {
  const nums = P.order.map((gi) => ({ n: P.groups[gi].n, name: P.groups[gi].name.toLowerCase() }));
  const figures = [`FIG. 1: perspective view of the ${P.plan.object}`, `FIG. 2: exploded view of the ${P.plan.object}`];
  try {
    const s = await api('/api/patent/spec', { title: P.plan.title, figures, parts: nums });
    P.specText = [`BRIEF DESCRIPTION OF THE DRAWINGS`, ...(s.brief || []), '', 'DETAILED DESCRIPTION', s.detailed || '', '', 'REFERENCE NUMERALS', ...(s.numerals || nums).map((x) => `${x.n}  ${x.name}`)].join('\n');
    $('spec').replaceChildren(...(s.brief || []).map((t) => el('p', { textContent: t })), el('p', { className: 'note', textContent: s.detailed || '' }));
  } catch (e) { $('spec').replaceChildren(el('p', { className: 'note', textContent: `Couldn't write it: ${e.message}` })); }
}
$('copySpec').onclick = () => P?.specText && navigator.clipboard.writeText(P.specText).catch(() => {});
$('print').onclick = () => print();
const download = (svg, name) => el('a', { href: URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })), download: name }).click();
$('svg1').onclick = () => P && download(P.svg1, 'sheet-1-fig-1.svg');
$('svg2').onclick = () => P && download(P.svg2, 'sheet-2-fig-2.svg');

window.__fig = () => P;
