// Assemble: photos or a description → separate vector parts → Gemini plans the assembly → a wordless IKEA-style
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
import { reset3dModel } from './scene3d.js';
import { exportManual, loadExample, saveExample, showGallery, exampleInHash, showExampleInHash, clearHash } from './examples.js';

// Runs one way of making a manual behind the progress checklist, then shows the result.
async function make(makeManual) {
  clearHash();
  showScreen('progress');
  try { present(await makeManual(startProgress())); } catch (error) { showFailure(error); }
}

function present(manual) {
  setCurrentManual(manual);
  showResult(manual);
  greet(manual);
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
    present(manual);
  } catch (error) {
    step.fail();
    showFailure(error);
  }
}

function afterEdit(manual) {
  renderPages(manual);
  showHeading(manual);
  reset3dModel();
}

function openExampleInHash() {
  const slug = exampleInHash();
  if (slug) openExample(slug);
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
  byId('regen').onclick = regenerate;
  byId('f13redraw').onclick = redrawWithF13;
  showGallery(openExample);
  openExampleInHash();
  addEventListener('hashchange', openExampleInHash);
  // Dev helpers for building the examples gallery.
  window.__export = () => JSON.stringify(exportManual(currentManual()));
  window.__saveExample = (slug, label, kind) => saveExample(currentManual(), slug, label, kind);
}

init();
