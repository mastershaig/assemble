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
// Returns the sheets at once (pictures fill in as they render) and `ready`, settled when every picture is in.
export function manualSheets(plan, vendor, drawing) {
  const key = `${plan.spec.name}:${plan.parts.length}:${plan.steps.length}`;
  const pictures = [];
  const sheets = [coverSheet(plan, drawing, pictures), ...partsSheet(plan, vendor, key, pictures), ...plan.steps.map((step, i) => stepSheet(plan, vendor, key, step, i, pictures))];
  return { sheets, ready: Promise.allSettled(pictures) };
}

export const sheet = (className, ...children) => el('section', { className: `msheet ${className}` }, ...children.filter(Boolean));
export const sheetHead = (label, title) => el('header', { className: 'msheet-head' }, el('span', { className: 'msheet-label', textContent: label }), title ? el('h3', { textContent: title }) : null);

// "In the box" over as many A4 pages as it needs: an A4 sheet holds three rows of three parts, and the fittings list
// goes on the last page (a page of its own when the last one is nearly full).
const PARTS_PER_SHEET = 9;
const ROOM_FOR_FITTINGS = 6; // parts that still leave room for the fittings list
export function partSheets(tiles, fittingList) {
  const pages = [];
  for (let k = 0; k < tiles.length || !pages.length; k += PARTS_PER_SHEET) pages.push(tiles.slice(k, k + PARTS_PER_SHEET));
  if (fittingList && pages.at(-1).length > ROOM_FOR_FITTINGS) pages.push([]);
  return pages.map((page, k) => sheet('parts', sheetHead(k ? 'In the box, continued' : 'In the box', 'Parts'),
    page.length ? el('div', { className: 'mparts' }, ...page) : null, k === pages.length - 1 ? fittingList : null));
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
    pictures.push(new Promise((done) => vendor.requestThumbnail(`${key}:part:${p.id}`, plan, { kind: 'part', ref: p.id }, PART_SHOT.w, PART_SHOT.h, (url) => { img.src = url; done(); })));
    return el('div', { className: 'mpart' }, img, el('span', { className: 'mpart-label', textContent: p.label }), el('b', { textContent: `${p.qty}×` }), el('span', { className: 'mpart-name', textContent: `${p.name} · ${dims(p.size)}` }));
  };
  return partSheets(panels.map(cell), hardware.length ? el('ul', { className: 'mfittings' }, ...hardware.map((h) => el('li', {}, el('b', { textContent: `${h.qty}×` }), ` ${h.name}${h.spec ? ` · ${h.spec}` : ''}`))) : null);
}

function stepSheet(plan, vendor, key, step, i, pictures) {
  const { hardware } = vendor.stepContents(plan, i);
  const img = el('img', { alt: `Step ${i + 1}`, width: STEP_SHOT.w, height: STEP_SHOT.h });
  pictures.push(vendor.thumbnail(`${key}:step:${i}`, plan, { kind: 'step', index: i }, STEP_SHOT.w, STEP_SHOT.h).then((url) => { img.src = url; }));
  const fittings = hardware.map(({ type, count }) => `${count}× ${type.name || type.kind}${type.spec ? ` ${type.spec}` : ''}`).join(' · ');
  return sheet('step', el('div', { className: 'msheet-num', textContent: twoDigits(i + 1) }), el('h3', { className: 'msheet-step', textContent: step.title }),
    step.detail ? el('p', { className: 'msheet-detail', textContent: step.detail }) : null,
    fittings ? el('p', { className: 'msheet-fit', textContent: fittings }) : null, img);
}
