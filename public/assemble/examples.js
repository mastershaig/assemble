// Saved example manuals (vector parts, steps, inventory as JSON) open instantly, even offline and without API keys.
import { api, el, load, geometry } from '../engine.js';
import { piecesToGroups } from './iso.js';
import { byId, show } from './dom.js';
import { manualProblem } from './manual-check.js';

const THUMB = { w: 420, h: 594, quality: 0.82 };
const roundTenth = (v) => Math.round(v * 10) / 10;
const roundPoints = (poly) => poly.map(([x, y]) => [roundTenth(x), roundTenth(y)]);

const compactGroup = (g) => ({ name: g.name, kind: g.kind, area: g.area, ax: roundTenth(g.ax), ay: roundTenth(g.ay), solid: g.solid, polys: g.polys.map(roundPoints) });

export function exportManual(manual) {
  const { photo, art, sub, description, context, research, pieces, coverGroups, check, spec, specVia, similar, minutes, plan, groups, steps, title, counts, hardware, tools, people, category, like, notes } = manual;
  return {
    v: 1, photo, art, sub, description, context, research,
    plan: { object: plan.object, parts: plan.parts, description: plan.description, category: plan.category, ...(plan.furniture === false ? { furniture: false } : {}) },
    title, counts, hardware, tools, people, category, like, notes,
    steps: steps.map((step) => ({ add: step.add, hardware: step.hardware || [], tool: step.tool || 'none', say: step.say || '', ...(step.kind ? { kind: step.kind } : {}), ...(step.callouts ? { callouts: step.callouts } : {}) })),
    groups: groups.map(compactGroup),
    ...(pieces ? { pieces, check } : {}),
    ...(spec ? { spec, specVia, similar, minutes } : {}),
    ...(spec ? { spec } : {}),
    ...(coverGroups ? { coverGroups: coverGroups.map(compactGroup) } : {}),
    ...(manual.partArt ? { partArt: manual.partArt, partArtKind: manual.partArtKind } : {}), // F13's complete drawings of single parts (flat guide)
  };
}

// Slugs and ids come from the address bar, so only well-formed ones are fetched, and only from this site.
const SLUG = /^[a-z0-9-]{2,40}$/;
const MANUAL_ID = /^[0-9a-f]{12}$/;
export const loadExample = (slug) => loadSaved('/examples/', SLUG, slug, (s) => `${s}.json`);
export const loadGenerated = (id) => loadSaved('/api/manuals', MANUAL_ID, id, (i) => `?id=${i}`);

async function loadSaved(base, pattern, key, tail) {
  if (!pattern.test(String(key))) throw new Error('This guide is not saved here any more.');
  const url = new URL(base + tail(encodeURIComponent(key)), location.origin);
  if (url.origin !== location.origin) throw new Error('This guide is not saved here any more.');
  const response = await fetch(url, { redirect: 'error', credentials: 'same-origin' });
  if (!response.ok) throw new Error(response.status === 404 ? 'This guide is not saved here any more.' : `HTTP ${response.status}`);
  const saved = await response.json();
  if (manualProblem(saved)) throw new Error('This guide cannot be opened: it is damaged or too large.');
  // Manuals drawn from pieces are redrawn from them (same order as when saved), so they keep their link to the 3D pieces.
  const groups = saved.pieces ? piecesToGroups(saved.pieces) : saved.groups;
  return { ...saved, extras: [], groups: geometry(groups), ...(saved.coverGroups ? { coverGroups: geometry(saved.coverGroups) } : {}) };
}

// Every generated guide is saved on the server; its id goes in the address (#m=<id>) so a refresh opens it again.
// A busy server (rate limit) or a network blip must not lose the link: the save is retried a few times.
const SAVE_RETRY_MS = [1000, 3000, 6000];
export async function saveGenerated(manual) {
  const body = { manual: exportManual(manual) };
  for (let attempt = 0; ; attempt++) {
    try {
      return (await api('/api/manuals', body)).id;
    } catch (error) {
      if (attempt >= SAVE_RETRY_MS.length || /bad manual/.test(error.message)) throw error;
      await new Promise((resolve) => setTimeout(resolve, SAVE_RETRY_MS[attempt]));
    }
  }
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
// #m=<id> opens a saved guide; #m=<id>/manual its seller manual page.
const MANUAL_HASH = /^#m=([a-f0-9]{12})(\/manual)?$/;
export const generatedInHash = () => location.hash.match(MANUAL_HASH)?.[1] ?? null;
export const sellerPageInHash = () => Boolean(location.hash.match(MANUAL_HASH)?.[2]);
export const showGeneratedInHash = (id, page = '') => history.replaceState(null, '', `#m=${id}${page}`);
export const clearHash = () => { if (location.hash) history.replaceState(null, '', location.pathname); };
