// The finished-manual screen: title, how it was made, source photos, parts bar and the page thumbnails.
import { el } from '../engine.js';
import { setSvg } from '../svg.js';
import { byId, setVisible, showScreen } from './dom.js';
import { buildPages } from './manual-pages.js';
import { openPageViewer } from './page-viewer.js';
import { kindsOfParts } from './assembly-plan.js';

// The tab bar on top of the manual: the 3D guide, these pages, the game and the video, each one click away.
const TAB_TARGETS = { tabGuide: 'stepbuild', tabGame: 'build', tabVideo: 'play' };
let tabsWired = false;

function wireTabs() {
  if (tabsWired) return;
  tabsWired = true;
  for (const [tab, target] of Object.entries(TAB_TARGETS)) byId(tab).onclick = () => byId(target).click();
  byId('tabPages').onclick = () => window.scrollTo(0, 0);
}

export function showResult(manual) {
  wireTabs();
  setVisible('tabGuide', Boolean(manual.spec));
  renderPages(manual);
  showScreen('result');
  showHeading(manual);
  showSources(manual);
  // A manual with a product spec gets the step-by-step 3D guide as its main action; the video stays secondary.
  setVisible('stepbuild', Boolean(manual.spec));
  byId('play').className = manual.spec ? 'btn' : 'pri';
  // When F13 could not draw the photo itself, it can still redraw it from Gemini's description of the photo.
  setVisible('f13redraw', Boolean(manual.photo && manual.plan.description && drawnByGemini(manual)));
  window.scrollTo(0, 0);
}

export function showHeading(manual) {
  byId('rtitle').textContent = manual.title;
  byId('rsub').textContent = subtitle(manual);
  showResearchSources(manual.research);
}

// Where Tavily's hint for the planner came from: links open the source pages (only http(s) URLs are linked).
function showResearchSources(research) {
  const links = (research?.sources || []).filter((s) => /^https?:\/\//.test(s.url || ''));
  setVisible('rsources', links.length > 0);
  byId('rsources').replaceChildren('Looked up online with Tavily: ', ...links.map((s) => el('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', textContent: s.site || 'source', title: s.title })));
}

function subtitle(manual) {
  const knowledge = manual.category ? ` · planned as a ${manual.category}` : '';
  const checked = manual.check ? ` · physics check: ${manual.check.attached}/${manual.check.of} steps attach to what is built` : '';
  return `${manual.plan.object} · ${kindsOfParts(manual)} kinds of parts · ${manual.steps.length} steps${knowledge} · ${manual.sub}${checked}`;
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

const drawnByGemini = (manual) => manual.groups.some((g) => g.kind === 'ink');

function showSources(manual) {
  const { photo, art, extras } = manual;
  const source = byId('source');
  setVisible('source', Boolean(photo));
  source.querySelectorAll('.extra').forEach((figure) => figure.remove());
  if (!photo) return;
  byId('srcArt').querySelector('figcaption').textContent = manual.pieces ? 'F13 drawing of your photo' : drawnByGemini(manual) ? 'Line art → vector parts' : 'F13 drawing → named parts';
  setVisible('srcArt', Boolean(art));
  for (const [id, src, alt] of [['srcPhoto', photo, 'Your photo'], ['srcArt', art, 'The drawing made from the photo']].filter(([, src]) => src)) {
    byId(id).querySelector('img')?.remove();
    byId(id).prepend(el('img', { src, alt }));
  }
  (extras || []).forEach((url, k) => source.append(el('figure', { className: 'extra' }, el('img', { src: url, alt: `Photo ${k + 2}` }), el('figcaption', { textContent: `Photo ${k + 2} (context)` }))));
}

