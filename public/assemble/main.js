// Assemble: photos or a description → separate vector parts → Gemini plans the assembly → a wordless flat-pack
// manual (cover, inventory, numbered steps with arrows, finished page), a video explainer and a 3D view.
import { byId, showScreen } from './dom.js';
import { currentManual, setCurrentManual } from './session.js';
import { startProgress, showFailure } from './progress.js';
import { manualFromText, manualFromPhotos, replanManual } from './pipeline.js';
import { showResult, renderPages, showHeading } from './result.js';
import { initComposer, describeInWords } from './composer.js';
import { initAssistant, greet, postMessage } from './assistant.js';
import { initPageViewer } from './page-viewer.js';
import { initPlayer, openPlayer } from './player.js';
import { initGame, openGame } from './game.js';
import { openGuide, openFlatGuide, closeGuide, openSellerManual, openFlatSeller } from './guide.js';
import { reset3dModel } from './scene3d.js';
import { exportManual, loadExample, loadGenerated, saveExample, saveGenerated, exampleInHash, showExampleInHash, generatedInHash, sellerPageInHash, showGeneratedInHash, clearHash } from './examples.js';
import { initHome } from './home.js';

// Runs one way of making a manual behind the progress checklist, then shows the result.
async function make(makeManual) {
  clearHash();
  showScreen('progress');
  try {
    const manual = await makeManual(startProgress());
    present(manual);
    saveGenerated(manual).then(showGeneratedInHash).catch(() => {}); // a refresh brings this guide back
  } catch (error) { showFailure(error); }
}

async function openGenerated(id, { sellerPage = false } = {}) {
  showScreen('progress');
  const step = startProgress()('Opening your saved guide');
  try {
    const manual = await loadGenerated(id);
    step.done();
    if (sellerPage) { setCurrentManual(manual); openSellerPage(manual, id); } else present(manual);
  } catch (error) {
    step.fail();
    showFailure(error);
  }
}

// Every manual opens straight into the step-by-step guide: in 3D for furniture with a spec, else F13's parts in 2D.
// showResult still prepares the manual's A4 pages (and the old result screen stays underneath).
function present(manual, { isExample = false } = {}) {
  setCurrentManual(manual);
  showResult(manual);
  greet(manual);
  if (manual.spec) openManualGuide(manual);
  else openFlatManualGuide(manual, { isExample });
}

const fromText = (description, variant = 0) => make((addStep) => manualFromText(description, addStep, variant));
const fromPhotos = (urls, notes) => make((addStep) => manualFromPhotos(urls, notes, addStep));

function regenerate() {
  const manual = currentManual();
  if (!manual) return;
  postMessage('me', '↻ Regenerate');
  if (manual.description) fromText(manual.description, (manual.variant || 0) + 1);
  else make((addStep) => replanManual(manual, addStep));
}

// Photo manuals: F13 redraws the object from Gemini's description of the photo (plus the seller's notes).
function redrawWithF13() {
  const manual = currentManual();
  if (!manual?.plan?.description) return;
  describeInWords(`${manual.plan.description}${manual.context ? ` ${manual.context}` : ''}`);
}

async function openExample(slug) {
  showScreen('progress');
  const step = startProgress()('Opening a saved example manual');
  try {
    const manual = await loadExample(slug);
    step.done();
    showExampleInHash(slug);
    reset3dModel();
    present(manual, { isExample: true });
  } catch (error) {
    step.fail();
    showFailure(error);
  }
}

// The guide is the one result page: the steps, the printable manual made from the same build, the game.
// The manual as a page on screen (also the page a seller attaches to a listing); printing is one button on it.
async function openManualPage(manual) {
  const id = generatedInHash() || (await saveGenerated(manual).catch(() => null));
  if (id) openSellerPage(manual, id);
}

// The photos the manual was made from, shown small on the guide as a reference.
const referencePhotos = (manual) => [manual.photo, ...(manual.extras || [])].filter((src) => typeof src === 'string' && src.startsWith('data:image/'));

function openManualGuide(manual) {
  openGuide(manual.spec, {
    photo: manual.photo || null,
    photos: referencePhotos(manual),
    onExit: () => { clearHash(); showScreen('home'); },
    onSpec: (spec) => keepChangedSpec(manual, spec),
    onSeller: () => openManualPage(manual),
    extras: [
      { label: 'Manual', run: () => openManualPage(manual) },
      { label: 'Build it yourself', run: () => openGame(manual) },
    ],
  }).catch(showFailure);
}

// The same guide page for a manual without a 3D plan. Chat edits are saved as a new version; complete part drawings
// too, except on a gallery example (its link stays #example=).
function openFlatManualGuide(manual, { isExample = false } = {}) {
  openFlatGuide(manual, {
    photo: manual.photo || null,
    photos: referencePhotos(manual),
    onExit: () => { clearHash(); showScreen('home'); },
    onChange: () => keepFlatChange(manual),
    onArt: isExample ? null : () => keepFlatChange(manual),
    onRedraw: (description) => { closeGuide(); describeInWords(description); },
    onSeller: () => openManualPage(manual),
    extras: [
      { label: 'Manual', run: () => openManualPage(manual) },
      { label: 'Build it yourself', run: () => openGame(manual) },
    ],
  });
}

function keepFlatChange(manual, page = '') {
  afterEdit(manual);
  saveGenerated(manual).then((id) => showGeneratedInHash(id, page)).catch(() => {});
}

// The chat changed the build: the manual keeps the new spec and is saved as a new version (a new #m= id).
function keepChangedSpec(manual, spec) {
  manual.spec = spec;
  manual.title = spec.name;
  saveGenerated(manual).then((id) => showGeneratedInHash(id)).catch(() => {});
}

// The seller's page: just the manual, to attach to a product listing; #m=<id>/manual reopens it after a refresh.
function openSellerPage(manual, id) {
  showGeneratedInHash(id, '/manual');
  const link = `${location.origin}${location.pathname}#m=${id}/manual`;
  if (!manual.spec) {
    openFlatSeller(manual, {
      link,
      onChange: () => keepFlatChange(manual, '/manual'),
      onRedraw: (description) => { closeGuide(); describeInWords(description); },
      onGuide: () => { showGeneratedInHash(id); openFlatManualGuide(manual); },
      onExit: () => { clearHash(); showScreen('home'); },
    });
    return;
  }
  openSellerManual(manual.spec, {
    link,
    photo: manual.photo || null,
    onSpec: (spec) => { manual.spec = spec; manual.title = spec.name; saveGenerated(manual).then((newId) => showGeneratedInHash(newId, '/manual')).catch(() => {}); },
    onGuide: () => { showGeneratedInHash(id); openManualGuide(manual); },
    onExit: () => { clearHash(); showScreen('home'); },
  }).catch(showFailure);
}

// #build/<slug>: a product from the built-in catalog, straight into its guide.
const CATALOG_HASH = /^#build\/([a-z0-9-]+)$/;
async function openCatalogGuide() {
  const slug = location.hash.match(CATALOG_HASH)?.[1];
  if (!slug) return;
  const { catalogSpec } = await import('../vendor/planner/lib/catalog.js');
  const spec = catalogSpec(slug);
  if (spec) openGuide(spec, { onExit: () => { clearHash(); showScreen('home'); } }).catch(showFailure);
}

function afterEdit(manual) {
  renderPages(manual);
  showHeading(manual);
  reset3dModel();
}

function openExampleInHash() {
  const slug = exampleInHash();
  if (slug) openExample(slug);
  const id = generatedInHash();
  if (id) openGenerated(id, { sellerPage: sellerPageInHash() });
}

function init() {
  initComposer({ onPhotos: fromPhotos, onText: fromText });
  initAssistant({ onManualChanged: afterEdit, onRedraw: describeInWords });
  initPageViewer();
  initPlayer();
  initGame();
  byId('new').onclick = () => showScreen('home');
  byId('print').onclick = () => print();
  byId('play').onclick = () => { if (currentManual()) openPlayer(currentManual()); };
  byId('build').onclick = () => { if (currentManual()) openGame(currentManual()); };
  byId('stepbuild').onclick = () => { if (currentManual()) present(currentManual()); };
  byId('regen').onclick = regenerate;
  byId('f13redraw').onclick = redrawWithF13;
  initHome({ onOpenExample: openExample });
  openExampleInHash();
  openCatalogGuide();
  addEventListener('hashchange', () => { openExampleInHash(); openCatalogGuide(); });
  // Dev helpers for building the examples gallery.
  window.__export = () => JSON.stringify(exportManual(currentManual()));
  window.__saveExample = (slug, label, kind) => saveExample(currentManual(), slug, label, kind);
}

init();
