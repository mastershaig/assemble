// The guide for a manual without a 3D plan (a car, a puppy, a time machine), built from F13's named vector parts.
// flatBook gives the guide page the same things it reads from a 3D plan: the plan, each step's contents, the stage
// (the 2D step picture, animated like the video), part pictures and the manual sheets. Parts shown on their own use a
// complete drawing of the part (F13 drawing a hidden wheel whole), kept in manual.partArt; the assembled picture keeps
// the parts as drawn in the photo.
import { el } from '../engine.js';
import { straighten } from '../outline.js';
import { setSvg } from '../svg.js';
import { drawScene, placedPart } from './scene2d.js';
import { completePartDrawing } from './f13-art.js';
import { sheet, sheetHead, partSheets } from './manual-book.js';

const BOX = { x: 10, y: 8, w: 190, h: 150 };
const VIEW = { w: 210, h: 166 };
const ARRIVE_MS = 1200;
const STEP_MINUTES = 2;
const MAX_COMPLETE_PARTS = 12;
const MAX_PART_ART_CHARS = 200_000;
const FITTING_KIND = { 'cam lock': 'cam', 'cam lock bolt': 'camScrew', 'shelf pin': 'pin', 'drawer runner': 'runner', 'wall bracket': 'bracket' };
const TOOL_ID = { 'allen key': 'allen', 'phillips screwdriver': 'screwdriver', 'flathead screwdriver': 'flathead', 'claw hammer': 'hammer', 'tape measure': 'tape', 'spirit level': 'level' };

const allParts = (manual) => manual.groups.map((_, i) => i);
const builtBefore = (manual, step) => manual.steps.slice(0, step).flatMap((s) => s.add);
const svgOf = (scene, view = VIEW) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${view.w} ${view.h}" preserveAspectRatio="xMidYMid meet">${scene}</svg>`;
const capitalised = (text) => String(text).replace(/^\w/, (c) => c.toUpperCase());
const twoDigits = (n) => String(n).padStart(2, '0');
const svgNode = (className, markup) => { const holder = el('div', { className }); setSvg(holder, markup); return holder; };

// Each part name once, in drawing order, with its count from the inventory.
function distinctParts(manual) {
  const seen = new Map();
  manual.groups.forEach((g, i) => { if (!seen.has(g.name)) seen.set(g.name, { name: g.name, first: i, count: manual.counts?.[i] ?? 1, area: 0 }); seen.get(g.name).area += g.area || 0; });
  return [...seen.values()];
}

export function flatPlan(manual) {
  return {
    spec: { name: capitalised(manual.title || 'Your build'), category: 'Drawn by F13 Espresso', variant: manual.plan?.object || '' },
    parts: distinctParts(manual),
    steps: manual.steps.map((step) => ({
      title: step.say || 'Add the next parts.',
      detail: '',
      minutes: STEP_MINUTES,
      tools: step.tool && step.tool !== 'none' ? [TOOL_ID[step.tool] || step.tool] : [],
      warnings: manual.people > 1 && step === manual.steps[0] ? ['two'] : [],
    })),
  };
}

// What a step needs: the parts arriving in it (each name once) and its fittings, shaped like the 3D plan's contents.
export function flatContents(manual, step) {
  const counts = new Map();
  for (const i of manual.steps[step]?.add || []) { const name = manual.groups[i].name; counts.set(name, (counts.get(name) || 0) + 1); }
  const letters = new Map(distinctParts(manual).map((p, k) => [p.name, String.fromCharCode(65 + (k % 26))]));
  const parts = [...counts].map(([name, count]) => ({ type: { id: name.toLowerCase(), label: letters.get(name), name: capitalised(name) }, count }));
  const hardware = (manual.steps[step]?.hardware || []).filter((item) => item?.type && +item.count > 0)
    .map((item) => ({ type: { id: item.type, kind: FITTING_KIND[item.type] || item.type, name: capitalised(item.type), spec: item.size || '' }, count: +item.count }));
  return { parts, hardware };
}

const fittingsIn = (manual) => manual.steps.reduce((sum, step) => sum + (step.hardware || []).reduce((n, item) => n + (+item.count || 0), 0), 0);

// ---------- complete drawings of single parts ----------
// F13's drawing as a nested <svg> laid over a part's box in drawing units: full width of the part, its own aspect.
function viewBoxOf(svg) {
  const root = svg.match(/<svg\b[^>]*>/i)?.[0] || '';
  const box = root.match(/viewBox\s*=\s*["']([^"']+)["']/i)?.[1]?.trim().split(/[\s,]+/).map(Number);
  if (box?.length === 4 && box[2] > 0 && box[3] > 0) return box;
  const w = +root.match(/\bwidth\s*=\s*["']([\d.]+)/i)?.[1], h = +root.match(/\bheight\s*=\s*["']([\d.]+)/i)?.[1];
  return w > 0 && h > 0 ? [0, 0, w, h] : null;
}

const innerOf = (svg) => svg.replace(/^[\s\S]*?<svg\b[^>]*>/i, '').replace(/<\/svg>\s*$/i, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<script[\s\S]*?<\/script>/gi, '');

// F13 sometimes draws a part as a shaded, coloured illustration. Every shape is redrawn white with one dark outline, so
// all parts read as the same black-on-white manual line art (also for manuals saved before this).
const LINE_INK = '#0e2340';
const LINE_WIDTH = 0.004; // of the drawing's width
function asLineArt(svg) {
  const box = viewBoxOf(svg);
  const width = ((box ? box[2] : 100) * LINE_WIDTH).toFixed(2);
  const plain = svg
    .replace(/\s(?:fill|stroke|stroke-width|stroke-opacity|fill-opacity|opacity)\s*=\s*(["'])(?!none\1)[^"']*\1/gi, '')
    .replace(/\sstroke\s*=\s*(["'])none\1/gi, '')
    .replace(/\sstyle\s*=\s*(["'])[^"']*\1/gi, '')
    .replace(/<(linearGradient|radialGradient|filter|pattern)\b[\s\S]*?<\/\1>/gi, '');
  return plain.replace(/(<svg\b[^>]*>)/i, `$1<g fill="#fff" stroke="${LINE_INK}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round">`).replace(/<\/svg>\s*$/i, '</g></svg>');
}

function artOverBox(svg, { x0, y0, x1, y1 }) {
  const box = viewBoxOf(svg);
  if (!box) return '';
  const width = x1 - x0, height = width * (box[3] / box[2]), y = (y0 + y1) / 2 - height / 2;
  return `<svg x="${x0.toFixed(2)}" y="${y.toFixed(2)}" width="${width.toFixed(2)}" height="${height.toFixed(2)}" viewBox="${box.join(' ')}" preserveAspectRatio="xMidYMid meet" overflow="visible">${innerOf(svg)}</svg>`;
}

// For drawScene: an arriving part is drawn whole (F13's complete drawing) while it flies in.
const completeArt = (manual) => (group, x, y, scale) => {
  const svg = manual.partArt?.[group.name];
  if (!svg) return null;
  const art = artOverBox(asLineArt(svg), { x0: group.bx0, y0: group.by0, x1: group.bx1, y1: group.by1 });
  return art && `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${scale.toFixed(4)})">${art}</g>`;
};

// One part on its own: F13's complete drawing when there is one, else the part as drawn in the photo.
function partMarkup(manual, name) {
  const svg = manual.partArt?.[name];
  if (svg) return asLineArt(svg);
  const g = manual.groups.find((group) => group.name === name);
  if (!g) return svgOf('');
  const w = g.bx1 - g.bx0, h = g.by1 - g.by0, scale = Math.min(VIEW.w / w, VIEW.h / h);
  return svgOf(placedPart({ group: g, x: (VIEW.w - w * scale) / 2 - g.bx0 * scale, y: (VIEW.h - h * scale) / 2 - g.by0 * scale, scale }));
}

// F13 names every piece of its drawing. A "foreleg" drawing whose pieces include the ears, the eyes and a hind leg is the
// whole puppy, not the part: drawings that show OTHER_PARTS_LIMIT or more of the manual's other parts are not used (the part
// is then shown as traced from the photo).
const OTHER_PARTS_LIMIT = 2;
const GENERIC_WORDS = new Set(['fur', 'panel', 'part', 'trim', 'piece', 'cover', 'assembly', 'left', 'right', 'front', 'rear', 'inner', 'outer', 'upper', 'lower', 'side', 'main', 'small', 'large', 'set']);
const wordsOf = (text) => text.toLowerCase().split(/[^a-z]+/).filter(Boolean);
export function showsOtherParts(svg, name, partNames) {
  const own = new Set(wordsOf(name));
  const pieces = [...svg.matchAll(/<!--\s*([^>]*?)\s*-->/g)].map((m) => ` ${wordsOf(m[1]).join(' ')} `);
  const others = partNames.filter((other) => other.toLowerCase() !== name.toLowerCase()).filter((other) => {
    const keys = [wordsOf(other).join(' '), ...wordsOf(other).filter((w) => w.length >= 3 && !GENERIC_WORDS.has(w) && !own.has(w))];
    return pieces.some((piece) => keys.some((key) => key && piece.includes(` ${key} `)));
  });
  return others.length >= OTHER_PARTS_LIMIT;
}

const partNamesOf = (manual) => [...new Set(manual.groups.map((g) => g.name))];

// Drops part drawings that show the whole object, and of two parts drawn the same (a "muzzle" that came out as the nose)
// keeps the drawing only for the smaller part, which is what such a close-up shows. Also for manuals saved before this.
const SAME_DRAWING = 0.5; // share of piece names two drawings have in common (of the smaller one)
const MAX_SAVED_ART = 40; // saved guides come from links: bound the drawings compared pairwise below
function dropWrongArt(manual) {
  if (!manual.partArt) return;
  const names = partNamesOf(manual);
  Object.entries(manual.partArt).forEach(([name, svg], k) => {
    if (k >= MAX_SAVED_ART || typeof svg !== 'string' || svg.length > MAX_PART_ART_CHARS || showsOtherParts(svg, name, names)) delete manual.partArt[name];
  });
  const area = (name) => manual.groups.filter((g) => g.name === name).reduce((sum, g) => sum + (g.area || 0), 0);
  const drawn = Object.keys(manual.partArt);
  const pieces = new Map(drawn.map((name) => [name, piecesOf(manual.partArt[name])]));
  for (const a of drawn) for (const b of drawn) {
    if (a >= b || !manual.partArt[a] || !manual.partArt[b] || sameKind(a, b) || overlap(pieces.get(a), pieces.get(b)) < SAME_DRAWING) continue;
    delete manual.partArt[area(a) > area(b) ? a : b];
  }
}
const sameKind = (a, b) => wordsOf(a).at(-1) === wordsOf(b).at(-1); // a front and a rear wheel may share a drawing
const piecesOf = (svg) => new Set([...svg.matchAll(/<!--\s*([^>]*?)\s*-->/g)].map((m) => wordsOf(m[1]).join(' ')));
const overlap = (a, b) => (a.size && b.size ? [...a].filter((x) => b.has(x)).length / Math.min(a.size, b.size) : 0);

// The object in one word, its last noun: "Lada Niva off-road vehicle" → "vehicle", "brindle puppy" → "puppy".
const objectKind = (manual) => String(manual.plan?.object || manual.title || '').toLowerCase().replace(/[^a-z\s-]/g, ' ').trim().split(/\s+/).at(-1) || '';

// Asks F13 for a complete drawing of the biggest parts (the ones not drawn yet); onPart(name) as each arrives,
// onDone(added) once all are in.
export function fetchPartArt(manual, { onPart = () => {}, onDone = () => {} } = {}) {
  const kind = objectKind(manual);
  // Drawings made before parts were drawn as parts of this kind of object (a house door on a car) are made again.
  if (manual.partArtKind !== kind) { manual.partArt = {}; manual.partArtKind = kind; }
  const wanted = distinctParts(manual).sort((a, b) => b.area - a.area).slice(0, MAX_COMPLETE_PARTS).filter((p) => !manual.partArt?.[p.name]);
  if (!wanted.length) return;
  let added = 0;
  Promise.allSettled(wanted.map((p) => completePartDrawing(p.name, kind).then((svg) => {
    if (!svg || svg.length > MAX_PART_ART_CHARS || !viewBoxOf(svg) || showsOtherParts(svg, p.name, partNamesOf(manual))) return;
    manual.partArt = { ...manual.partArt, [p.name]: svg };
    added++;
    onPart(p.name);
  }))).then(() => onDone(added));
}

// ---------- the stage: the step picture, arriving parts flying in on dashed arrows ----------
export class FlatStage {
  constructor(host, manual) {
    this.host = host;
    this.manual = manual;
    this.mode = { kind: 'intro' };
    this.speed = 1;
    this.paused = false;
    this.highlight = null;
    this.progress = 1;
    this.frame = 0;
    this.lastAt = null;
  }

  setPlan(manual) { this.manual = manual; this.draw(); }
  setMode(mode) { this.mode = mode; this.replay(); }
  setHighlight(refs) { this.highlight = refs?.[0] || null; this.draw(); }
  setSpeed(speed) { this.speed = speed; }
  setPaused(paused) { this.paused = paused; if (!paused && this.progress < 1) this.animate(); }
  resetView() {}
  dispose() { cancelAnimationFrame(this.frame); this.host.replaceChildren(); }

  replay() {
    this.progress = this.mode.kind === 'step' ? 0 : 1;
    this.draw();
    if (this.progress < 1 && !this.paused) this.animate();
  }

  animate() {
    cancelAnimationFrame(this.frame);
    this.lastAt = null;
    const tick = (now) => {
      if (this.paused) return;
      this.progress = Math.min(1, this.progress + (this.lastAt == null ? 0 : (now - this.lastAt) * this.speed / ARRIVE_MS));
      this.lastAt = now;
      this.draw();
      if (this.progress < 1) this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  draw() {
    const { manual, mode } = this;
    const scene = mode.kind === 'step'
      ? drawScene(manual.groups, { built: builtBefore(manual, mode.index), arriving: manual.steps[mode.index]?.add || [], box: BOX, progress: easeInOut(this.progress), highlight: this.highlight, ghosts: false, animateFirst: true, artFor: this.progress < 1 ? completeArt(manual) : null })
      : drawScene(manual.groups, { built: allParts(manual), arriving: [], box: BOX, highlight: this.highlight });
    setSvg(this.host, svgOf(scene));
    this.host.firstElementChild?.classList.add('flat-board');
  }
}

const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

// The whole piece, assembled: the cover and the finished page.
export const assembledSvg = (manual) => svgOf(drawScene(manual.groups, { built: allParts(manual), arriving: [], box: BOX }));

// ---------- the manual sheets, in the same style as the 3D manual ----------
function flatSheets(manual, plan) {
  const cover = sheet('cover', sheetHead('Assembly manual'), el('h2', { className: 'msheet-title', textContent: plan.spec.name }),
    el('p', { className: 'msheet-meta', textContent: `${plan.steps.length} steps · ${manual.people > 1 ? `${manual.people} people` : '1 person'}` }),
    svgNode('msheet-art', assembledSvg(manual)),
    ...(manual.notes?.length ? [el('ul', { className: 'msheet-notes' }, ...manual.notes.map((note) => el('li', { textContent: String(note) })))] : []),
    el('footer', { className: 'msheet-foot', textContent: 'Drawn by F13 Espresso · Assemble' }));
  const listed = plan.parts.filter((p) => p.count > 0);
  const fittings = (manual.hardware || []).filter((h) => h?.type && +h.count > 0);
  const tile = (p, k) => el('div', { className: 'mpart' }, svgNode('mpart-art', partMarkup(manual, p.name)),
    el('span', { className: 'mpart-label', textContent: String.fromCharCode(65 + (k % 26)) }), el('b', { textContent: `${p.count}×` }), el('span', { className: 'mpart-name', textContent: p.name }));
  const fittingList = fittings.length ? el('ul', { className: 'mfittings' }, ...fittings.map((h) => el('li', {}, el('b', { textContent: `${h.count}×` }), ` ${capitalised(h.type)}${h.size ? ` · ${h.size}` : ''}`))) : null;
  const parts = partSheets(listed.map((p, k) => tile(p, k)), fittingList);
  const steps = plan.steps.map((step, i) => {
    const { hardware } = flatContents(manual, i);
    const line = hardware.map(({ type, count }) => `${count}× ${type.name}${type.spec ? ` ${type.spec}` : ''}`).join(' · ');
    const picture = drawScene(manual.groups, { built: builtBefore(manual, i), arriving: manual.steps[i].add, box: BOX, progress: 0, ghosts: false, artFor: completeArt(manual) });
    return sheet('step', el('div', { className: 'msheet-num', textContent: twoDigits(i + 1) }), el('h3', { className: 'msheet-step', textContent: step.title }),
      line ? el('p', { className: 'msheet-fit', textContent: line }) : null, svgNode('msheet-art', svgOf(picture)));
  });
  return { sheets: [cover, ...parts, ...steps], ready: Promise.resolve() };
}

// Everything the guide page reads, for a flat manual.
// A flat manual is one without a furniture 3D plan (a car, an animal). F13's parts were traced from pixels: wobble under
// 0.3 mm becomes a true straight line (manuals saved before tracing did this get it here). Gemini line art
// ('ink') keeps its lines: its strokes are thinner than that and their two sides would cross.
const STRAIGHT_MM = 0.3;
const straightened = new WeakSet();
function straightenParts(manual) {
  if (manual.spec) return;
  dropWrongArt(manual); // every time: part drawings keep arriving
  if (straightened.has(manual)) return;
  for (const g of manual.groups) if (g.kind === 'f13') { g.polys = g.polys.map((poly) => straighten(poly, STRAIGHT_MM)); g.smooth = true; }
  straightened.add(manual);
}

export function flatBook(manual) {
  straightenParts(manual);
  const plan = flatPlan(manual);
  return {
    flat: true,
    plan,
    contents: (step) => flatContents(manual, step),
    tip: () => null,
    totals: () => ({ minutes: plan.steps.length * STEP_MINUTES, fittings: fittingsIn(manual) }),
    partThumb: (id) => svgNode('pthumb flat', partMarkup(manual, plan.parts.find((p) => p.name.toLowerCase() === id)?.name || id)),
    drawing: () => Promise.resolve(assembledSvg(manual)),
    sheets: () => flatSheets(manual, plan),
    stage: (host) => new FlatStage(host, manual),
  };
}
