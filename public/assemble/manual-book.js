// The manual as A4 sheets, made from the same 3D model as the guide: a cover with F13's drawing of the build, the parts
// inventory, then one sheet per step (its picture, title and fittings). Shared by the guide page, the seller manual
// page and Print / PDF.
import { el } from '../engine.js';
import { setSvg } from '../svg.js';
import { dims } from './guide-copy.js';

const STEP_SHOT = { w: 900, h: 640 };
const PART_SHOT = { w: 240, h: 170 };
const twoDigits = (n) => String(n).padStart(2, '0');
const sizeLine = ({ w, h, d }) => `${w} × ${d} × ${h} cm`;

// vendor: the engine's { thumbnail, requestThumbnail, stepContents, totals }; drawing: a promise of F13's SVG of the build.
// Returns the sheets at once. Each picture is rendered only when its sheet comes near the screen (a guide with 25 steps
// used to render every 900×640 picture up front and keep the page busy); reading `ready` renders the rest and settles
// when every picture is in (Print / PDF).
const NEAR_SCREEN = '800px';
export function manualSheets(plan, vendor, drawing) {
  const key = `${plan.spec.name}:${plan.parts.length}:${plan.steps.length}`;
  const pictures = lazyPictures();
  const sheets = [coverSheet(plan, drawing, pictures), ...partsSheet(plan, vendor, key, pictures), ...plan.steps.map((step, i) => stepSheet(plan, vendor, key, step, i, pictures))];
  return { sheets, get ready() { return pictures.all(); } };
}

// later(img, render): render runs once, when img nears the screen or when all() is asked for. push(promise): already running.
function lazyPictures() {
  const starts = [];
  const watching = new Map();
  const observer = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      observer.unobserve(entry.target);
      watching.get(entry.target)?.();
    }), { rootMargin: NEAR_SCREEN })
    : null;
  return {
    push(promise) { starts.push(() => promise); },
    later(img, render) {
      let started = null;
      const start = () => (started ||= render());
      starts.push(start);
      if (observer) { watching.set(img, start); observer.observe(img); } else start();
    },
    all() { observer?.disconnect(); return Promise.allSettled(starts.map((start) => start())); },
  };
}

export const sheet = (className, ...children) => el('section', { className: `msheet ${className}` }, ...children.filter(Boolean));
export const sheetHead = (label, title) => el('header', { className: 'msheet-head' }, el('span', { className: 'msheet-label', textContent: label }), title ? el('h3', { textContent: title }) : null);

// "In the box" as one sheet: on screen its parts grid scrolls when it is longer than the A4 page, and the fittings list
// stays at the bottom; printed, the sheet runs over as many pages as it needs. (Returns a list of sheets.)
export function partSheets(tiles, fittingList) {
  return [sheet('parts', sheetHead('In the box', 'Parts'), el('div', { className: 'mparts' }, ...tiles), fittingList)];
}

function coverSheet(plan, drawing, pictures) {
  const art = el('div', { className: 'msheet-art', textContent: 'F13 Espresso is drawing this build…' });
  pictures.push(Promise.resolve(drawing).then((svg) => { if (svg) setSvg(art, svg); else art.remove(); }));
  return sheet('cover', sheetHead('Assembly manual'), el('h2', { className: 'msheet-title', textContent: plan.spec.name }),
    el('p', { className: 'msheet-meta', textContent: `${sizeLine(plan.spec.size)} · ${plan.steps.length} steps${plan.spec.material ? ` · ${plan.spec.material}` : ''}` }), art,
    ...(plan.spec.watchOut?.length ? [el('ul', { className: 'msheet-notes' }, ...plan.spec.watchOut.map((note) => el('li', { textContent: note })))] : []),
    el('footer', { className: 'msheet-foot', textContent: 'Drawn by F13 Espresso · Assemble' }));
}

function partsSheet(plan, vendor, key, pictures) {
  const panels = plan.parts.filter((p) => !p.extra), hardware = plan.hardware.filter((h) => !h.notIncluded);
  const cell = (p) => {
    const img = el('img', { alt: '', width: PART_SHOT.w, height: PART_SHOT.h });
    pictures.later(img, () => new Promise((done) => vendor.requestThumbnail(`${key}:part:${p.id}`, plan, { kind: 'part', ref: p.id }, PART_SHOT.w, PART_SHOT.h, (url) => { img.src = url; done(); })));
    return el('div', { className: 'mpart' }, img, el('span', { className: 'mpart-label', textContent: p.label }), el('b', { textContent: `${p.qty}×` }), el('span', { className: 'mpart-name', textContent: `${p.name} · ${dims(p.size)}` }));
  };
  return partSheets(panels.map(cell), hardware.length ? el('ul', { className: 'mfittings' }, ...hardware.map((h) => el('li', {}, el('b', { textContent: `${h.qty}×` }), ` ${h.name}${h.spec ? ` · ${h.spec}` : ''}`))) : null);
}

function stepSheet(plan, vendor, key, step, i, pictures) {
  const { hardware } = vendor.stepContents(plan, i);
  const img = el('img', { alt: `Step ${i + 1}`, width: STEP_SHOT.w, height: STEP_SHOT.h });
  pictures.later(img, () => vendor.thumbnail(`${key}:step:${i}`, plan, { kind: 'step', index: i }, STEP_SHOT.w, STEP_SHOT.h).then((url) => { img.src = url; }));
  const fittings = hardware.map(({ type, count }) => `${count}× ${type.name || type.kind}${type.spec ? ` ${type.spec}` : ''}`).join(' · ');
  return sheet('step', el('div', { className: 'msheet-num', textContent: twoDigits(i + 1) }), el('h3', { className: 'msheet-step', textContent: step.title }),
    step.detail ? el('p', { className: 'msheet-detail', textContent: step.detail }) : null,
    fittings ? el('p', { className: 'msheet-fit', textContent: fittings }) : null, img);
}
