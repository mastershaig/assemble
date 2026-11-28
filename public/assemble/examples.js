// Saved example manuals (vector parts, steps, inventory as JSON) open instantly, even offline and without API keys.
import { api, el, load, geometry } from '../engine.js';
import { piecesToGroups } from './iso.js';
import { byId, show } from './dom.js';

const THUMB = { w: 420, h: 594, quality: 0.82 };
const roundTenth = (v) => Math.round(v * 10) / 10;
const roundPoints = (poly) => poly.map(([x, y]) => [roundTenth(x), roundTenth(y)]);

const compactGroup = (g) => ({ name: g.name, kind: g.kind, area: g.area, ax: roundTenth(g.ax), ay: roundTenth(g.ay), solid: g.solid, polys: g.polys.map(roundPoints) });

export function exportManual(manual) {
  const { photo, art, sub, description, context, research, pieces, coverGroups, check, plan, groups, steps, title, counts, hardware, tools, people, category, like, notes } = manual;
  return {
    v: 1, photo, art, sub, description, context, research,
    plan: { object: plan.object, parts: plan.parts, description: plan.description, category: plan.category },
    title, counts, hardware, tools, people, category, like, notes,
    steps: steps.map((step) => ({ add: step.add, hardware: step.hardware || [], tool: step.tool || 'none', say: step.say || '', ...(step.kind ? { kind: step.kind } : {}), ...(step.callouts ? { callouts: step.callouts } : {}) })),
    groups: groups.map(compactGroup),
    ...(pieces ? { pieces, check } : {}),
    ...(coverGroups ? { coverGroups: coverGroups.map(compactGroup) } : {}),
  };
}

export async function loadExample(slug) {
  const response = await fetch(`/examples/${slug}.json`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const saved = await response.json();
  // Manuals drawn from pieces are redrawn from them (same order as when saved), so they keep their link to the 3D pieces.
  const groups = saved.pieces ? piecesToGroups(saved.pieces) : saved.groups;
  return { ...saved, extras: [], groups: geometry(groups), ...(saved.coverGroups ? { coverGroups: geometry(saved.coverGroups) } : {}) };
}

// Dev helper: save the manual as an instant example (the server must run with ALLOW_EXAMPLE_SAVE=1).
export async function saveExample(manual, slug, label, kind) {
  const cover = await load(URL.createObjectURL(new Blob([manual.pages[0]], { type: 'image/svg+xml' })));
  const canvas = Object.assign(document.createElement('canvas'), { width: THUMB.w, height: THUMB.h });
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, THUMB.w, THUMB.h);
  context.drawImage(cover, 0, 0, THUMB.w, THUMB.h);
  return api('/api/examples', { slug, label, kind, manual: exportManual(manual), thumb: canvas.toDataURL('image/jpeg', THUMB.quality) });
}

export async function showGallery(onOpen) {
  const list = await fetch('/examples/index.json').then((r) => (r.ok ? r.json() : [])).catch(() => []);
  if (!list.length) return;
  show('gallery');
  byId('gcards').replaceChildren(...list.map((example) => el('button', { className: 'gcard', type: 'button', onclick: () => onOpen(example.slug) },
    el('img', { src: example.thumb, alt: `${example.title} manual cover`, loading: 'lazy' }),
    el('div', {}, el('b', { textContent: example.title }), el('span', { textContent: example.label })))));
}

const EXAMPLE_HASH = /^#example=([a-z0-9-]+)$/;
export const exampleInHash = () => location.hash.match(EXAMPLE_HASH)?.[1] ?? null;
export const showExampleInHash = (slug) => history.replaceState(null, '', `#example=${slug}`);
export const clearHash = () => { if (location.hash) history.replaceState(null, '', location.pathname); };
