// The step-by-step guide, one page: the build on a drawing board (cover → every step → done) with a chat to change it, and
// below it the manual made from the same build. Also the seller's manual page. Furniture with a product spec is built
// live in 3D; anything else (a car, a puppy) is F13's named vector parts, step by step in 2D. Both read a "book": the
// plan plus each step's contents, the stage, part pictures and the manual sheets.
import { api, el } from '../engine.js';
import { setSvg } from '../svg.js';
import { byId, setVisible } from './dom.js';
import { hardwareGlyph } from './pictograms.js';
import { fittingArt, toolArt as f13ToolArt, finishedRender, drawBuild } from './f13-art.js';
import { narrate, stopNarration } from './narration.js';
import { applyBlueprintColors } from './blueprint.js';
import { TOOL_INFO, WARN_TEXT, BIG_WARNINGS, GLYPH_FOR_KIND, GLYPH_FOR_TOOL, icon } from './guide-copy.js';
import { manualSheets } from './manual-book.js';
import { mountChat } from './guide-chat.js';
import { flatBook, fetchPartArt } from './flat-guide.js';
import { openOrbitView, closeOrbitView } from './orbit-view.js';
import { applyEdits, manualSummary } from './manual-edits.js';

const PHASES = ['cover', 'steps', 'done'];
const STEPPER = [['steps', 'Build'], ['done', 'Done']];
const twoDigits = (n) => String(n).padStart(2, '0');
const SLOW_SPEED = 0.5;

let vendor = null; // { Stage, buildPlan, stepContents, totals, floorSpace, tipFor, requestThumbnail }
let guide = null; // { book, plan, manual (flat only), phase, step, reached, stage, paused, slow, voice, onExit, extras, onSpec, onSeller, flatChat }

async function loadVendor() {
  if (vendor) return vendor;
  const [stage, plan, contents, thumbs, materials] = await Promise.all([
    import('../vendor/planner/engine/stage.js'), import('../vendor/planner/lib/plan/index.js'),
    import('../vendor/planner/lib/plan/contents.js'), import('../vendor/planner/engine/thumbs.js'), import('../vendor/planner/engine/materials.js'),
  ]);
  applyBlueprintColors(materials);
  vendor = { Stage: stage.Stage, buildPlan: plan.buildPlan, ...contents, requestThumbnail: thumbs.requestThumbnail, thumbnail: thumbs.thumbnail };
  return vendor;
}

// spec: a product spec; options.onExit() leaves the guide; options.extras: [{ label, run }] for the manual's extras.
// options.onSpec(spec): the chat changed the build (save it); options.onSeller(): open the seller manual page.
export async function openGuide(spec, { startStep = null, ...options } = {}) {
  const { buildPlan } = await loadVendor();
  closeGuide();
  startGuide(solidBook(buildPlan(spec)), options, startStep);
  letWheelScrollThePage(byId('gStage'));
}

// A manual without a 3D plan: F13's vector parts, step by step. options as openGuide, plus onChange(manual) when the
// chat changed it or complete part drawings arrived (save it) and onRedraw(description) when the chat asks F13 to
// draw it again.
// onArt(manual) instead of onChange when only complete part drawings arrived (null: don't save for that).
export function openFlatGuide(manual, { onChange = null, onArt = onChange, onRedraw = null, ...options } = {}) {
  closeGuide();
  startGuide(flatBook(manual), { ...options, manual, flatChat: { onChange, onRedraw } });
  fetchCompleteParts(manual, () => guide?.manual === manual, () => refreshFlat(manual), onArt);
}

// The parts F13 draws whole swap in as they arrive; the manual is saved once they are all in.
function fetchCompleteParts(manual, isShown, onPart, onChange) {
  fetchPartArt(manual, { onPart: () => { if (isShown()) onPart(); }, onDone: (added) => { if (added && isShown()) onChange?.(manual); } });
}

function startGuide(book, { onExit = () => {}, extras = [], photo = null, photos = photo ? [photo] : [], onSpec = null, onSeller = null, manual = null, flatChat = null }, startStep = null) {
  guide = { book, plan: book.plan, manual, phase: startStep != null ? 'steps' : 'cover', step: startStep ?? 0, reached: startStep != null ? 1 : 0, paused: false, slow: false, voice: false, onExit, extras, photo, photos, onSpec, onSeller, flatChat };
  renderShell();
  renderManual();
  setVisible('guide', true);
  // The done page shows F13's render of the finished piece: ask for it now, so it is ready when the last step is done.
  if (!book.flat) finishedRender(book.plan.spec.name, photo);
  document.body.classList.add('in-guide');
  guide.stage = book.stage(byId('gStage'));
  guide.stage.setPlan(manual || book.plan);
  go(guide.phase, guide.step);
}

// Everything the guide page reads, for furniture built in 3D.
function solidBook(plan) {
  return {
    flat: false,
    plan,
    contents: (step) => vendor.stepContents(plan, step),
    tip: (step) => vendor.tipFor(plan, step),
    totals: () => vendor.totals(plan),
    partThumb: (id, w, h) => partThumb(plan, id, w, h),
    drawing: () => buildDrawing(plan),
    sheets: () => manualSheets(plan, vendor, buildDrawing(plan)),
    stage: (host) => new vendor.Stage(host, { callout: true, interactive: true, onIntroDone: () => {}, onUserView: (moved) => setVisible('gReset', moved && guide?.phase === 'steps') }),
  };
}

// The page scrolls down to the manual with the wheel; zoom stays on pinch / ctrl + wheel (and drag still turns the model).
function letWheelScrollThePage(stageHost) {
  stageHost.addEventListener('wheel', (e) => { if (!e.ctrlKey) e.stopPropagation(); }, { capture: true });
}

export function closeGuide() {
  if (seller) closeSeller();
  closeOrbitView();
  if (!guide) return;
  stopNarration();
  guide.stage?.dispose();
  guide = null;
  setVisible('guide', false);
  byId('guide').classList.remove('seller');
  document.body.classList.remove('in-guide');
}

export const isGuideOpen = () => Boolean(guide);

// ---------- shell: top bar, sheet (3D) and panel ----------
const button = (className, label, onclick, iconName, text) => {
  const b = el('button', { className, type: 'button', onclick, ariaLabel: label, title: label });
  if (iconName) b.append(svgSpan(icon(iconName)));
  if (text) b.append(el('span', { textContent: text }));
  return b;
};
const svgSpan = (markup) => { const span = el('span', { className: 'gico' }); setSvg(span, markup); return span; };

// The photo(s) the guide was made from, small in a corner of the drawing; a click shows them full size.
function referenceThumb(photos) {
  if (!photos?.length) return null;
  const open = () => {
    const close = () => { box.remove(); removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const box = el('div', { className: 'ref-view', role: 'dialog', ariaLabel: 'Your photos', onclick: close },
      ...photos.map((src) => el('img', { src, alt: 'Reference photo' })),
      el('span', { className: 'ref-view-hint', textContent: 'Click anywhere to close' }));
    addEventListener('keydown', onKey);
    document.body.append(box);
  };
  return el('button', { className: 'ref-photo', type: 'button', title: 'Your photo: click to see it full size', onclick: open },
    el('img', { src: photos[0], alt: '' }),
    el('span', { textContent: photos.length > 1 ? `Your photos · ${photos.length}` : 'Your photo' }));
}

function renderShell() {
  const { plan, extras } = guide;
  const top = el('header', { className: 'topbar' },
    el('button', { className: 'bp-logo', type: 'button', title: 'Back to Assemble', onclick: () => { const exit = guide.onExit; closeGuide(); exit(); } }, el('span', { ariaHidden: 'true' }), 'Assemble'),
    el('div', { className: 'tb-title' }, el('b', { textContent: plan.spec.name }), el('span', { textContent: plan.spec.variant || plan.spec.category })),
    el('nav', { className: 'stepper', id: 'gStepper', ariaLabel: 'Progress' }),
    el('div', { className: 'tb-actions' },
      // Not furniture: no 3D plan, so a 360° view of a block model built by Gemini.
      guide.book.flat && guide.manual ? el('button', { className: 'pill-btn', type: 'button', textContent: '360°', title: 'Look at it from every side', onclick: () => openOrbitView(guide.manual) }) : null,
      ...extras.map((x) => el('button', { className: 'pill-btn', type: 'button', textContent: x.label, onclick: x.run })),
      button('voice-btn', 'Voice', toggleVoice, 'mic', 'Voice')));
  const sheet = el('section', { className: 'sheet', ariaLabel: 'Assembly drawing' },
    el('div', { className: 'stage', id: 'gStage' }),
    el('div', { className: 'corner hidden', id: 'gCorner', ariaHidden: 'true' }, el('div', { className: 'num-wrap' }, el('span', { className: 'big-n', id: 'gNum' })), el('div', { className: 'hw-box', id: 'gHwBox' })),
    el('div', { className: 'stage-ctl hidden', id: 'gCtl' },
      button('icon-btn float', 'Replay (R)', () => guide.stage.replay(), 'replay'),
      button('icon-btn float', 'Pause', togglePause, 'pause'),
      el('button', { className: 'pill-btn float', id: 'gSlow', type: 'button', textContent: 'Slow', ariaPressed: 'false', onclick: toggleSlow }),
      Object.assign(button('pill-btn float hidden', 'Reset view', () => guide.stage.resetView(), 'rotate', 'Reset view'), { id: 'gReset' })),
    el('span', { className: 'drag-hint hidden', id: 'gDrag', textContent: 'Drag to turn it around' }),
    referenceThumb(guide.photos));
  const panel = el('aside', { className: 'panel' }, el('div', { className: 'panel-inner', id: 'gPanel' }));
  const manual = el('section', { className: 'gmanual', id: 'gManual', ariaLabel: 'Manual' },
    el('header', { className: 'gmanual-head' }, el('h2', { textContent: 'Manual' }),
      el('div', { className: 'gmanual-actions' },
        ...(guide.onSeller ? [el('button', { className: 'pill-btn primary-pill', type: 'button', textContent: 'Open the manual page →', onclick: guide.onSeller })] : []),
        el('button', { className: 'pill-btn', type: 'button', textContent: 'Print / PDF', onclick: printGuide }))),
    el('div', { className: 'msheets', id: 'gSheets' }));
  byId('guide').replaceChildren(el('div', { className: `guide${guide.book.flat ? ' flat' : ''}`, id: 'gRoot' }, top, el('main', { className: 'guide-main' }, sheet, panel)), manual);
  if (guide.manual) mountChat(byId('guide'), flatChat(() => guide?.manual, { ...guide.flatChat, refresh: () => refreshFlat(guide.manual) }));
  else mountChat(byId('guide'), { spec: () => guide?.plan.spec, photo: () => guide?.photo, onSpec: applySpec });
}

// The manual below the guide, from the same build.
function renderManual() {
  byId('gSheets').replaceChildren(...guide.book.sheets().sheets);
}

// The chat for a flat manual: Gemini answers with typed edits (merge steps, rename, move a part…); a redraw goes back
// to F13. refresh() re-renders the page, then onChange(manual) saves it.
function flatChat(manual, { onRedraw = null, onChange = null, refresh }) {
  return {
    photo: () => manual()?.photo || null,
    greeting: 'Ask for any change: merge or split steps, rename it, move a part to another step, change the fittings. Type, or hold the mic and speak.',
    placeholder: 'e.g. merge steps 2 and 3',
    send: async (request) => {
      const current = manual();
      if (!current) return null;
      const { edits = [], reply } = await api('/api/manual/edit', { manual: manualSummary(current), request });
      const redraw = edits.find((edit) => edit.type === 'redraw' && edit.description);
      applyEdits(current, edits.filter((edit) => edit.type !== 'redraw'));
      refresh();
      onChange?.(current);
      if (redraw && onRedraw) { setTimeout(() => onRedraw(redraw.description), 0); return 'Redrawing it with F13 Espresso…'; }
      return reply || 'Done.';
    },
  };
}

// A flat manual changed (chat edits, or complete part drawings arrived): new book, same step where possible.
function refreshFlat(manual) {
  if (guide?.manual !== manual) return;
  const book = flatBook(manual), edited = JSON.stringify(book.plan) !== JSON.stringify(guide.plan);
  guide.book = book;
  guide.plan = book.plan;
  byId('gRoot').querySelector('.tb-title b').textContent = guide.plan.spec.name;
  guide.stage.setPlan(manual);
  if (edited || guide.phase !== 'steps') go(guide.phase, Math.min(guide.step, guide.plan.steps.length - 1));
  else { renderSheetBits(); renderPanel(); }
  renderManual();
}

// The chat changed the spec: rebuild the build in place (same step where possible), its manual, and keep it.
function applySpec(spec) {
  if (!guide) return;
  const plan = vendor.buildPlan(spec);
  guide.book = solidBook(plan);
  guide.plan = plan;
  guide.stage.setPlan(plan);
  byId('gRoot').querySelector('.tb-title b').textContent = spec.name;
  go(guide.phase, Math.min(guide.step, plan.steps.length - 1));
  renderManual();
  guide.onSpec?.(spec);
}

// ---------- navigation ----------
function go(phase, step = guide.step) {
  guide.phase = phase;
  guide.step = Math.max(0, Math.min(guide.plan.steps.length - 1, step));
  guide.reached = Math.max(guide.reached, PHASES.indexOf(phase));
  byId('gRoot').dataset.phase = phase;
  guide.stage.setMode(stageMode());
  guide.stage.setHighlight(null);
  renderStepper();
  renderSheetBits();
  renderPanel();
  if (phase === 'steps' && guide.voice) readStep();
}

function stageMode() {
  const { phase, step } = guide;
  if (phase === 'cover') return { kind: 'intro', dims: true };
  if (phase === 'done') return { kind: 'assembled', turntable: true };
  return { kind: 'step', index: step };
}

const next = () => {
  const { phase, step, plan } = guide;
  if (phase === 'steps' && step < plan.steps.length - 1) return go('steps', step + 1);
  go(PHASES[Math.min(PHASES.length - 1, PHASES.indexOf(phase) + 1)], phase === 'cover' ? 0 : step);
};
const back = () => {
  const { phase, step } = guide;
  if (phase === 'steps' && step > 0) return go('steps', step - 1);
  if (phase === 'done') return go('steps', guide.plan.steps.length - 1);
  go(PHASES[Math.max(0, PHASES.indexOf(phase) - 1)]);
};

function renderStepper() {
  const { phase, step, plan, reached } = guide, now = PHASES.indexOf(phase);
  byId('gStepper').replaceChildren(...STEPPER.map(([id, label]) => {
    const index = PHASES.indexOf(id), state = index < now ? 'done' : index === now ? 'now' : 'next';
    const b = el('button', { className: `stp ${state}`, type: 'button', disabled: !(index <= reached && index !== now && id !== 'done'), onclick: () => go(id, id === 'steps' ? step : undefined) }, label);
    if (id === 'steps' && phase === 'steps') b.append(el('span', { className: 'stp-n', textContent: `${twoDigits(step + 1)}/${twoDigits(plan.steps.length)}` }));
    if (state === 'now') { const line = el('i'); line.style.transform = `scaleX(${id === 'steps' && phase === 'steps' ? (step + 1) / plan.steps.length : 1})`; b.append(el('span', { className: 'stp-line' }, line)); }
    return b;
  }));
}

function renderSheetBits() {
  const { phase, step, plan } = guide, steps = phase === 'steps';
  setVisible('gCorner', steps);
  setVisible('gCtl', steps);
  setVisible('gDrag', steps && step === 0 && !guide.book.flat);
  if (!steps) return;
  byId('gNum').textContent = twoDigits(step + 1);
  const { hardware } = guide.book.contents(step);
  byId('gHwBox').replaceChildren(...hardware.slice(0, 4).map(({ type, count }) => el('span', { className: 'hw-box-item' }, hwArt(type.kind, 36), el('b', { textContent: `${count}×` }))));
  setVisible('gHwBox', hardware.length > 0);
}

// Fittings and tools are drawn by F13 Espresso; our pictogram shows until its drawing arrives.
const glyph = (name, size) => svgSpan(`<svg viewBox="0 0 20 20" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">${hardwareGlyph(name, 0, 0, 1)}</svg>`);
const hwArt = (kind, size = 40) => fittingArt(kind, glyph(GLYPH_FOR_KIND[kind] || kind, size), size);
const toolArt = (id, size = 40) => f13ToolArt(id, glyph(GLYPH_FOR_TOOL[id] || id, size), size);

// ---------- panels ----------
function renderPanel() {
  const panel = { cover: coverPanel, steps: stepPanel, done: donePanel }[guide.phase]();
  byId('gPanel').replaceChildren(panel);
}

const pane = (className, head, body, foot) => el('div', { className: `pane ${className}` }, el('div', { className: 'pane-scroll' }, head, ...body), el('div', { className: 'pane-foot' }, ...foot));
const head = (eyebrow, title, sub, big = false) => el('header', { className: 'pane-head' }, el('p', { className: 'eyebrow', textContent: eyebrow }), el(big ? 'h1' : 'h2', { className: big ? 'product-name' : '', textContent: title }), sub ? el('p', { className: big ? 'product-variant' : 'sub', textContent: sub }) : null);
const primary = (text, onclick) => { const b = el('button', { className: 'btn primary big', type: 'button', onclick }, el('span', { textContent: text })); b.append(svgSpan(icon('next'))); return b; };
const roundBack = () => button('btn round', 'Back', back, 'back');
const sectionTitle = (text, count) => el('h3', { className: 'section-title' }, text, count != null ? el('span', { className: 'count-pill', textContent: String(count) }) : null);

function coverPanel() {
  const s = guide.plan.spec;
  return pane('cover', head(s.category, s.name, s.variant, true), [buildDrawingFigure()], [primary('Start building', next)]);
}

function partThumb(plan, partId, w, h) {
  const img = el('img', { className: 'pthumb', alt: '', width: w, height: h });
  vendor.requestThumbnail(`${plan.spec.name}:${partId}`, plan, { kind: 'part', ref: partId }, w, h, (url) => { img.src = url; });
  return img;
}

function stepPanel() {
  const { plan, step, book } = guide, s = plan.steps[step], c = book.contents(step), last = step === plan.steps.length - 1;
  const left = plan.steps.slice(step).reduce((sum, x) => sum + (x.minutes || 0), 0);
  const big = (s.warnings || []).filter((w) => BIG_WARNINGS[w] && !(w === 'wall' && s.warnings.includes('tip')));
  const small = (s.warnings || []).filter((w) => !BIG_WARNINGS[w]);
  const tip = book.tip(step);
  const need = (art, name, detail, qty, id) => {
    const li = el('li', {}, art, el('span', { className: 'need-name' }, name, detail ? el('small', { textContent: detail }) : null), qty ? el('span', { className: 'need-qty', textContent: `${qty}×` }) : null);
    if (id) { li.onmouseenter = () => guide.stage.setHighlight([id]); li.onmouseleave = () => guide.stage.setHighlight(null); }
    return li;
  };
  const needs = [
    ...c.parts.map(({ type, count }) => need(el('span', { className: 'need-art' }, book.partThumb(type.id, 96, 68)), el('span', {}, el('span', { className: 'letter sm', textContent: type.label }), ` ${type.name}`), '', count, type.id)),
    ...c.hardware.map(({ type, count }) => need(el('span', { className: 'need-art' }, hwArt(type.kind, 40)), type.notIncluded ? (type.kind === 'plug' ? 'Wall plug' : 'Wall screw') : type.name, type.spec, count, type.id)),
    ...(s.tools || []).map((t) => need(el('span', { className: 'need-art' }, toolArt(t, 40)), TOOL_INFO[t]?.name || t, '', 0)),
  ];
  return pane('step-pane', el('header', { className: 'pane-head' },
    el('div', { className: 'step-meta' }, el('span', { className: 'eyebrow', textContent: `Step ${twoDigits(step + 1)} / ${twoDigits(plan.steps.length)}` }), el('span', { className: 'time-pill' }, svgSpan(icon('clock', 14)), left < 60 ? ` ${left} min left` : ` ${Math.round(left / 6) / 10} h left`)),
    el('h2', { className: 'step-title', textContent: s.title }),
    s.detail ? el('p', { className: 'sub', textContent: s.detail }) : null), [
    ...(s.repeat > 1 ? [el('div', { className: 'callout repeat' }, el('span', { className: 'repeat-badge', textContent: `${s.repeat}×` }), el('span', { textContent: `Do this for all ${s.repeat} of them. Counts below are for one.` }))] : []),
    ...big.map((w) => el('div', { className: `callout warn ${w}` }, svgSpan(icon(w === 'two' ? 'people' : 'sparkle', 30)), el('div', {}, el('b', { textContent: BIG_WARNINGS[w][0] }), el('span', { textContent: BIG_WARNINGS[w][1] })))),
    ...(needs.length ? [sectionTitle('You need'), el('ul', { className: 'needs' }, ...needs)] : []),
    ...(small.length ? [el('div', { className: 'warn-row' }, ...small.map((w) => el('span', { className: 'warn-chip', textContent: WARN_TEXT[w] || w })))] : []),
    ...(tip ? [el('div', { className: 'callout tip' }, svgSpan(icon('sparkle', 18)), el('span', { textContent: tip }))] : []),
  ], [roundBack(), primary(last ? 'Done, finish' : 'Done, next step', next)]);
}

// Names arrive in capitals from some paths ("TEAL NIGHTSTAND"): one capital letter reads calmer.
const sentenceCase = (name) => { const s = String(name).toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };
// "1 h 13" fits the narrow stats box where "1 h 13 min" ran into the next column.
const shortMin = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ''}`);

function donePanel() {
  const { plan, book } = guide, t = book.totals(), tall = plan.spec.size?.h > 70;
  const item = (text) => el('li', {}, svgSpan(icon('check', 16)), ` ${text}`);
  return pane('done', el('header', { className: 'pane-head' }, el('h2', { className: 'done-title', textContent: `You built it: ${sentenceCase(plan.spec.name)}.` }), el('p', { className: 'sub center', textContent: 'Step back and admire it.' })), [
    book.flat ? flatFigure(book.drawing(), 'Your finished build, drawn by F13 Espresso') : finishedFigure(plan.spec.name),
    el('dl', { className: 'stats' }, el('div', {}, el('dt', { textContent: 'Typical time' }), el('dd', { textContent: shortMin(t.minutes || plan.spec.minutes) })), el('div', {}, el('dt', { textContent: 'Steps' }), el('dd', { textContent: String(plan.steps.length) })), el('div', {}, el('dt', { textContent: 'Fittings' }), el('dd', { textContent: String(t.fittings) }))),
    sectionTitle('Before you load it up'),
    el('ul', { className: 'after' }, ...(book.flat ? [item('Check every part sits firmly.'), item('Spare fittings are normal. Keep them with the manual.'), item('Flatten the box for recycling.')]
      : [...(tall ? [item('Double check it’s fixed to the wall.')] : []), item('Tighten every bolt again after a week. Wood settles.'), item('Spare fittings are normal. Tape the bag inside, with the Allen key.'), item('Flatten the box for recycling.')])),
  ], [roundBack(), primary('Build something else', () => { const exit = guide.onExit; closeGuide(); exit(); })]);
}

// F13 Espresso draws the finished 3D model (rendered off screen), so the drawing and the animation are the same build.
const BUILD_SHOT = { w: 720, h: 540 };
const drawings = new Map();
function buildDrawing(plan) {
  const key = `${plan.spec.name}:${plan.parts.length}:${plan.steps.length}:${JSON.stringify(plan.spec.size)}`;
  if (!drawings.has(key)) drawings.set(key, vendor.thumbnail(`build:${key}`, plan, { kind: 'assembled' }, BUILD_SHOT.w, BUILD_SHOT.h).then((shot) => drawBuild(plan.spec.name, shot)).catch(() => null));
  return drawings.get(key);
}

function buildDrawingFigure() {
  return flatFigure(guide.book.drawing(), 'This build, drawn by F13 Espresso');
}

// A drawing of the build (a promise of SVG) with its caption; a note shows until it arrives.
function flatFigure(drawing, caption) {
  const figure = el('figure', { className: 'f13-figure' }, el('figcaption', { textContent: 'F13 Espresso is drawing this build…' }));
  drawing.then((svg) => {
    if (!svg) { figure.remove(); return; }
    const art = el('span', { className: 'f13-svg' });
    setSvg(art, svg);
    figure.replaceChildren(art, el('figcaption', { textContent: caption }));
  });
  return figure;
}

// ---------- print and the seller's manual page ----------
// Print / PDF prints the same sheets as the manual below the guide, one per page.
export async function printGuide() {
  const book = guide?.book || seller?.book;
  if (!book) return;
  const { sheets, ready } = book.sheets();
  byId('guidePrint')?.remove();
  document.body.append(el('div', { id: 'guidePrint' }, ...sheets));
  await ready;
  print();
}

let seller = null; // { book }

// A clean page with just the manual, to attach to a product listing; it reloads from the saved guide's id.
export async function openSellerManual(spec, { onSpec = null, photo = null, ...options } = {}) {
  const { buildPlan } = await loadVendor();
  showSeller(solidBook(buildPlan(spec)), options, (showSheets) => ({
    spec: () => seller?.book.plan.spec, photo: () => photo,
    onSpec: (changed) => { seller.book = solidBook(buildPlan(changed)); showSheets(); onSpec?.(changed); },
  }));
}

// The same page for a flat manual; onChange(manual) after a chat edit or when complete part drawings arrive.
export function openFlatSeller(manual, { onChange = null, onArt = onChange, onRedraw = null, ...options } = {}) {
  let rerender = () => {};
  showSeller(flatBook(manual), options, (showSheets) => {
    rerender = () => { if (seller?.manual !== manual) return; seller.book = flatBook(manual); showSheets(); };
    return flatChat(() => seller?.manual, { onRedraw, onChange, refresh: rerender });
  });
  seller.manual = manual;
  fetchCompleteParts(manual, () => seller?.manual === manual, () => rerender(), onArt);
}

// chatFor(showSheets): the "Change it" chat options for this page, given a function that re-renders its sheets.
function showSeller(book, { onGuide = () => {}, onExit = () => {}, link = location.href } = {}, chatFor) {
  closeGuide();
  seller = { book };
  const copy = el('button', { className: 'pill-btn', type: 'button', textContent: 'Copy link' });
  copy.onclick = () => navigator.clipboard?.writeText(link).then(() => { copy.textContent = 'Link copied'; }, () => { copy.textContent = link; });
  const bar = el('header', { className: 'seller-bar' },
    el('button', { className: 'bp-logo', type: 'button', title: 'Back to Assemble', onclick: () => { closeSeller(); onExit(); } }, el('span', { ariaHidden: 'true' }), 'Assemble'),
    el('b', { className: 'seller-title', textContent: book.plan.spec.name }),
    el('div', { className: 'tb-actions' },
      el('button', { className: 'pill-btn primary-pill', type: 'button', textContent: 'Print / Save as PDF', onclick: printGuide }), copy,
      el('button', { className: 'pill-btn', type: 'button', textContent: book.flat ? 'Open the guide' : 'Open the 3D guide', onclick: () => { closeSeller(); onGuide(); } })));
  const page = el('div', { className: 'msheets document' });
  const showSheets = () => {
    if (!seller) return;
    bar.querySelector('.seller-title').textContent = seller.book.plan.spec.name;
    page.replaceChildren(...seller.book.sheets().sheets);
  };
  showSheets();
  byId('guide').replaceChildren(bar, page);
  byId('guide').classList.add('seller');
  // The same "Change it" chat as the guide: the manual is rebuilt from the change and saved as a new version.
  mountChat(byId('guide'), chatFor(showSheets));
  setVisible('guide', true);
  document.body.classList.add('in-guide');
}

function closeSeller() {
  seller = null;
  byId('guide').classList.remove('seller');
  setVisible('guide', false);
  document.body.classList.remove('in-guide');
}

// The finished piece, rendered by F13 Espresso (photo: true) while the person reads the done page.
function finishedFigure(name) {
  const figure = el('figure', { className: 'f13-figure render' }, el('figcaption', { textContent: 'F13 is rendering it…' }));
  finishedRender(name, guide.photo).then((src) => {
    if (src) figure.replaceChildren(el('img', { src, alt: `${name}, rendered by F13 Espresso` }), el('figcaption', { textContent: 'Your finished piece, rendered by F13 Espresso' }));
    else figure.remove();
  });
  return figure;
}

// ---------- controls ----------
function togglePause() {
  guide.paused = !guide.paused;
  guide.stage.setPaused(guide.paused);
}

function toggleSlow() {
  guide.slow = !guide.slow;
  byId('gSlow').setAttribute('aria-pressed', String(guide.slow));
  byId('gSlow').classList.toggle('on', guide.slow);
  guide.stage.setSpeed(guide.slow ? SLOW_SPEED : 1);
}

function readStep() {
  const s = guide.plan.steps[guide.step];
  narrate(`Step ${guide.step + 1}. ${s.title}. ${s.detail || ''}`, { rate: 1, isWanted: () => Boolean(guide?.voice) });
}

function toggleVoice(e) {
  guide.voice = !guide.voice;
  e.currentTarget.classList.toggle('on', guide.voice);
  e.currentTarget.querySelector('span:last-child').textContent = guide.voice ? 'Voice on' : 'Voice';
  if (guide.voice && guide.phase === 'steps') readStep(); else stopNarration();
}

addEventListener('keydown', (e) => {
  const gameOpen = byId('game') && !byId('game').classList.contains('hidden'); // "Build it yourself" opens over the guide
  if (!guide || gameOpen || e.target.closest?.('input, textarea')) return;
  if (e.key === 'ArrowRight') next();
  else if (e.key === 'ArrowLeft') back();
  else if (e.key.toLowerCase() === 'r' && guide.phase === 'steps') guide.stage.replay();
  else if (e.key === 'Escape') { const exit = guide.onExit; closeGuide(); exit(); }
  else return;
  e.preventDefault();
});
