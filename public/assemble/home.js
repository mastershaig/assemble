// The start page beyond the input bar: a live 3D showcase of finished guides (the piece builds itself, then the next
// one), the gallery of guides with filters.
import { el } from '../engine.js';
import { byId, setVisible, show } from './dom.js';
import { applyBlueprintColors } from './blueprint.js';

const SHOWCASE_MAX = 6;
const SHOWCASE_CANDIDATES = 24;
const HOLD_MS = 3200; // how long a finished piece stays before the next one builds
const STAGE_MARGINS = { t: 30, r: 24, b: 24, l: 24 };
const FILTERS = [
  ['all', 'All', () => true],
  ['furniture', 'Furniture', (x) => x.kind === 'photo' && !isForFun(x)],
  ['words', 'From words', (x) => x.kind === 'words'],
  ['other', 'Beyond furniture', (x) => isForFun(x)],
];
const FUN_SLUGS = new Set(['puppy', 'sports-car']); // not furniture: drawn by F13 as flat guides
const isForFun = (example) => example.kind === 'absurd' || FUN_SLUGS.has(example.slug);

let openExample = () => {};

// onOpenExample(slug) opens a saved guide (straight into the step-by-step view when it has a product spec).
export async function initHome({ onOpenExample }) {
  openExample = onOpenExample;
  const examples = await fetch('/examples/index.json').then((r) => (r.ok ? r.json() : [])).catch(() => []);
  showGallery(examples);
  startShowcase(examples);
}

// ---------- gallery ----------
function showGallery(examples) {
  if (!examples.length) return;
  show('gallery');
  let filter = 'all';
  const draw = () => {
    const test = FILTERS.find(([key]) => key === filter)[2];
    byId('gcards').replaceChildren(...examples.filter(test).map(card));
    for (const tab of byId('gtabs').children) tab.classList.toggle('on', tab.dataset.key === filter);
  };
  const filters = FILTERS.filter(([, , test]) => examples.some(test)); // no empty tabs
  byId('gtabs').replaceChildren(...filters.map(([key, label, test]) => {
    const count = examples.filter(test).length;
    return el('button', { className: 'cat-tab', type: 'button', role: 'tab', onclick: () => { filter = key; draw(); } }, label, el('span', { className: 'cat-n', textContent: String(count) }));
  }));
  [...byId('gtabs').children].forEach((tab, k) => { tab.dataset.key = filters[k][0]; });
  draw();
}


// A manual cover with a drawing-sheet caption: "KUBIK · FROM PHOTO · CUBE SHELF".
function card(example) {
  return el('button', { className: 'pcard', type: 'button', onclick: () => openExample(example.slug) },
    el('span', { className: 'pcard-art' }, el('img', { src: example.thumb, alt: `${example.title} manual cover`, loading: 'lazy' })),
    el('span', { className: 'pcard-text' }, el('b', { textContent: example.title })));
}

// ---------- 3D showcase ----------
let showcase = null; // { items: [{ slug, title, sub, plan|null, thumb }], index, stage, timer, visible }

async function startShowcase(examples) {
  const items = (await loadShowcaseItems(examples)).slice(0, SHOWCASE_MAX);
  if (!items.length) return setVisible('showcase-sec', false);
  showcase = { items, index: 0, stage: null, timer: null, visible: true };
  const open = () => openExample(showcase.items[showcase.index].slug);
  byId('heroName').onclick = open;
  byId('heroSheet').onclick = open;
  watchVisibility();
  pick(0);
}

// Guides with a product spec are built live by the 3D engine; the rest show their cover.
// The showcase plays its own short builds, whatever the gallery shows: compact pieces whose whole build reads at a
// glance (a 37-step bunk bed or a sofa's first cushions do not).
const SHOWCASE_SLUGS = ['cube-shelf-2x4', 'chest-of-drawers', 'tall-bookcase', 'square-side-table', 'black-bookcase', 'wooden-chair'];

async function loadShowcaseItems(examples) {
  // Bounded fan-out: at most a few dozen well-formed entries are fetched, however long the catalog is.
  const titles = new Map(examples.map((x) => [x?.slug, x]));
  const candidates = SHOWCASE_SLUGS.map((slug) => titles.get(slug) || { slug, title: '', label: '' }).slice(0, SHOWCASE_CANDIDATES);
  const vendor = await loadEngine();
  const loaded = await Promise.all(candidates.map(async (example) => {
    const saved = await fetch(`/examples/${example.slug}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const plan = vendor && saved?.spec ? safely(() => vendor.buildPlan(saved.spec)) : null;
    const sub = plan ? `${saved.spec.variant || example.label}, ${plan.steps.length} steps` : example.label;
    return { slug: example.slug, title: example.title || plainTitle(saved), sub, plan, thumb: example.thumb };
  }));
  return [...loaded.filter((item) => item.plan), ...loaded.filter((item) => !item.plan)];
}

const plainTitle = (saved) => { const t = String(saved?.spec?.name || saved?.title || '').toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };

let engine;
function loadEngine() {
  engine ??= Promise.all([import('../vendor/planner/engine/stage.js'), import('../vendor/planner/lib/plan/index.js'), import('../vendor/planner/engine/materials.js')])
    .then(([stage, plan, materials]) => { applyBlueprintColors(materials); return { Stage: stage.Stage, buildPlan: plan.buildPlan }; })
    .catch(() => null);
  return engine;
}

const safely = (make) => { try { return make(); } catch { return null; } };

async function pick(k) {
  clearTimeout(showcase.timer);
  showcase.index = k;
  const item = showcase.items[k];
  byId('heroName').textContent = item.title;
  showcase.stage?.dispose();
  showcase.stage = null;
  if (item.plan && (await showLive(item))) return;
  showCover(item);
}

// A fresh stage per piece (as the original does): it builds itself, holds, then the next tab plays.
async function showLive(item) {
  const vendor = await loadEngine();
  const stage = vendor && safely(() => new vendor.Stage(byId('heroStage'), { interactive: false, labels: false, margins: STAGE_MARGINS, onIntroDone: () => playSteps(item) }));
  if (!stage) return false;
  setVisible('heroImg', false);
  stage.setPlan(item.plan);
  stage.setMode({ kind: 'intro', dims: true });
  stage.setPaused(!showcase.visible);
  showcase.stage = stage;
  return true;
}

// After the intro the piece builds itself step by step, then the next guide plays.
const STEP_MS = 1700, LAST_HOLD_MS = 2200;
function playSteps(item) {
  const steps = item.plan.steps.length;
  let index = 0;
  const advance = () => {
    if (!showcase.stage) return;
    if (!showcase.visible) { showcase.timer = setTimeout(advance, STEP_MS); return; }
    if (index >= steps) { showcase.timer = setTimeout(() => pick((showcase.index + 1) % showcase.items.length), LAST_HOLD_MS); return; }
    showcase.stage.setMode({ kind: 'step', index: index++ });
    showcase.timer = setTimeout(advance, STEP_MS);
  };
  advance();
}

function showCover(item) {
  const img = byId('heroImg');
  img.src = item.thumb;
  img.alt = `${item.title} guide cover`;
  setVisible('heroImg', true);
  scheduleNext();
}

function scheduleNext() {
  clearTimeout(showcase.timer);
  if (showcase.items.length > 1) showcase.timer = setTimeout(() => { if (showcase.visible) pick((showcase.index + 1) % showcase.items.length); else scheduleNext(); }, HOLD_MS);
}

// Off screen (scrolled away, or another screen showing) the stage pauses instead of rendering for nobody.
function watchVisibility() {
  if (!('IntersectionObserver' in window)) return;
  new IntersectionObserver(([entry]) => {
    showcase.visible = entry.isIntersecting;
    showcase.stage?.setPaused(!showcase.visible);
  }).observe(byId('showcase'));
}
