// Full-screen viewer for one manual page: zoom, pan, previous / next page, keyboard shortcuts.
import { setSvg } from '../svg.js';
import { byId, show, hide, isHidden } from './dom.js';
import { panZoom } from './pan-zoom.js';
import { PAGE_SIZE } from './manual-pages.js';

const ZOOM_STEP = 1.4, MARGIN = 12;
let pages = [], pageIndex = 0, zoomer = null;

export function openPageViewer(manualPages, index) {
  pages = manualPages;
  pageIndex = Math.max(0, Math.min(pages.length - 1, index));
  show('zoom');
  setSvg(byId('zcontent'), pages[pageIndex]);
  zoomer ||= panZoom(byId('zview'), byId('zcontent'), { min: 0.5, max: 12 });
  fitPage();
}

function fitPage() {
  const view = byId('zview').getBoundingClientRect();
  const height = view.height - MARGIN * 2, width = (height * PAGE_SIZE.w) / PAGE_SIZE.h;
  Object.assign(byId('zcontent').style, { width: `${width}px`, height: `${height}px` });
  zoomer.set(1, (view.width - width) / 2, MARGIN);
}

const turnPage = (delta) => openPageViewer(pages, pageIndex + delta);
const closeViewer = () => hide('zoom');

export function initPageViewer() {
  byId('zin').onclick = () => zoomer.zoomBy(ZOOM_STEP);
  byId('zout').onclick = () => zoomer.zoomBy(1 / ZOOM_STEP);
  byId('zreset').onclick = fitPage;
  byId('zprev').onclick = () => turnPage(-1);
  byId('znext').onclick = () => turnPage(1);
  byId('zclose').onclick = closeViewer;
  addEventListener('keydown', onKey);
}

function onKey(e) {
  if (isHidden('zoom')) return;
  const actions = { Escape: closeViewer, ArrowLeft: () => turnPage(-1), ArrowRight: () => turnPage(1), '+': () => zoomer.zoomBy(ZOOM_STEP), '=': () => zoomer.zoomBy(ZOOM_STEP), '-': () => zoomer.zoomBy(1 / ZOOM_STEP) };
  actions[e.key]?.();
}
