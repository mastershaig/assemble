// The finished-manual screen: title, how it was made, source photos, parts bar and the page thumbnails.
import { el } from '../engine.js';
import { setSvg } from '../svg.js';
import { byId, setVisible, showScreen } from './dom.js';
import { buildPages } from './manual-pages.js';
import { openPageViewer } from './page-viewer.js';
import { kindsOfParts } from './assembly-plan.js';

export function showResult(manual) {
  renderPages(manual);
  showScreen('result');
  showHeading(manual);
  showSources(manual);
  // Photo manuals can be redrawn by F13 as clean, named vector parts (from Gemini's description of the photo).
  setVisible('f13redraw', Boolean(manual.photo && manual.plan.description));
  showPartsBar(manual);
  window.scrollTo(0, 0);
}

export function showHeading(manual) {
  byId('rtitle').textContent = manual.title;
  byId('rsub').textContent = subtitle(manual);
}

function subtitle(manual) {
  const knowledge = manual.category ? ` · knowledge base: ${manual.category}, like ${manual.like}` : '';
  return `${manual.plan.object} · ${kindsOfParts(manual)} kinds of parts · ${manual.steps.length} steps${knowledge} · ${manual.sub}`;
}

export function renderPages(manual) {
  manual.pages = buildPages(manual);
  const last = manual.pages.length - 1;
  byId('pages').replaceChildren(...manual.pages.map((svg, k) => {
    const open = () => openPageViewer(manual.pages, k);
    const page = el('div', { className: 'page', role: 'button', tabIndex: 0, onclick: open, onkeydown: (e) => { if (e.key === 'Enter') open(); }, ariaLabel: k === 0 ? 'Cover' : k === last ? 'Finished' : 'Manual page' });
    setSvg(page, svg);
    return page;
  }));
}

function showSources({ photo, art, extras }) {
  const source = byId('source');
  setVisible('source', Boolean(photo));
  source.querySelectorAll('.extra').forEach((figure) => figure.remove());
  if (!photo) return;
  for (const [id, src, alt] of [['srcPhoto', photo, 'Your photo'], ['srcArt', art, 'Manual-style line art made from the photo']]) {
    byId(id).querySelector('img')?.remove();
    byId(id).prepend(el('img', { src, alt }));
  }
  (extras || []).forEach((url, k) => source.append(el('figure', { className: 'extra' }, el('img', { src: url, alt: `Photo ${k + 2}` }), el('figcaption', { textContent: `Photo ${k + 2} (context)` }))));
}

// The named parts (F13's data-part names for drawings from words); hover one to highlight it on every page.
function showPartsBar(manual) {
  const fromF13 = !manual.photo;
  const names = [...new Set(manual.groups.map((g) => g.name))];
  const chips = names.map((name) => {
    const chip = el('span', { tabIndex: 0 }, name, fromF13 ? el('code', { textContent: 'data-part' }) : null);
    const highlight = (on) => { manual.highlight = on ? name.toLowerCase() : null; renderPages(manual); chip.classList.toggle('on', on); };
    chip.onmouseenter = chip.onfocus = () => highlight(true);
    chip.onmouseleave = chip.onblur = () => highlight(false);
    return chip;
  });
  byId('partsbar').replaceChildren(el('b', { textContent: fromF13 ? 'Named parts from F13 Espresso:' : 'Parts found in your photo:' }), ...chips);
}
