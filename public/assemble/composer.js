// The start page composer: a big drop zone (or the camera button, or paste) for 1–6 photos, one input bar for words; with photos, a
// tray (the first one is drawn, all inform the plan) and notes appear under the bar. Plus one-tap example inputs.
import { el, shrink } from '../engine.js';
import { byId, isHidden, setVisible } from './dom.js';
import { setSvg } from '../svg.js';
import { bindHoldToTalk } from './dictation.js';
import { SAMPLE_PHOTOS, WORD_EXAMPLES, ABSURD_EXAMPLES } from './catalog.js';

// The few examples offered as "Try" chips under the input bar.
const TRY_PHOTOS = ['Cube shelf', 'Side table', 'Wooden chair', 'Bookcase'];
const TRY_WORDS = ['Bookshelf', 'Bedside table'];
const TRY_ABSURD = []; // furniture only on the home page; anything else still works from a photo or words
const CAMERA_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.6"/></svg>';

const MAX_PHOTOS = 6;
const MAIN_PHOTO_PX = 1024, CONTEXT_PHOTO_PX = 768;
let photos = []; // [{ url: resized data URL, blob }]; photos[0] is the main photo
let onPhotos = () => {}, onText = () => {};

// onPhotos(urls, notes) and onText(description) start making a manual.
export function initComposer(handlers) {
  ({ onPhotos, onText } = handlers);
  byId('go').onclick = submitPhotos;
  byId('ask').onsubmit = (e) => { e.preventDefault(); submitBar(); };
  byId('file').onchange = () => { addPhotos(byId('file').files); byId('file').value = ''; };
  bindDropZone(byId('drop'));
  bindDropZone(byId('searchBox'));
  bindDropZone(byId('bigDrop'));
  addEventListener('paste', pastePhotos);
  bindHoldToTalk(byId('notesMic'), { onText: appendToNotes, onDenied: () => { byId('dropNote').textContent = 'Allow the microphone to dictate notes.'; } });
  addExampleChips();
}

export function describeInWords(description) {
  byId('desc').value = description;
  onText(description);
}

// The bar's arrow: with photos it makes the guide from them (what was typed joins the notes), otherwise from the words.
function submitBar() {
  const words = byId('desc').value.trim();
  if (photos.length) {
    if (words) appendToNotes(words);
    submitPhotos();
  } else if (words) onText(words);
  else byId('desc').focus();
}

function addExampleChips() {
  const chip = (label, onclick, isPhoto = false) => {
    const button = el('button', { className: 'chip', type: 'button', onclick, title: isPhoto ? 'Try this sample photo' : 'Try this description' });
    if (isPhoto) { const glyph = el('span', { ariaHidden: 'true' }); setSvg(glyph, CAMERA_ICON); if (glyph.firstElementChild) button.append(glyph.firstElementChild); }
    button.append(label);
    return button;
  };
  const pick = (list, labels) => list.filter(([label]) => labels.includes(label));
  byId('samples').append(...pick(SAMPLE_PHOTOS, TRY_PHOTOS).map(([label, url]) => chip(label, () => trySample(url), true)));
  byId('chips').append(...pick(WORD_EXAMPLES, TRY_WORDS).map(([label, text]) => chip(label, () => describeInWords(text))));
  byId('absurd').append(...pick(ABSURD_EXAMPLES, TRY_ABSURD).map(([label, text]) => chip(label, () => describeInWords(text))));
}

// Sample photos are our own static files: only same-origin paths under /samples/ are ever fetched.
function sampleUrl(path) {
  const url = new URL(path, location.origin);
  if (url.origin !== location.origin || !/^\/samples\/[\w-]+\.(png|jpe?g|webp)$/.test(url.pathname)) throw new Error('Not a sample photo');
  return url;
}

async function trySample(path) {
  photos = [];
  const response = await fetch(sampleUrl(path), { credentials: 'same-origin', redirect: 'error' });
  await addPhotos([await response.blob()]);
  submitPhotos();
}

function submitPhotos() {
  if (photos.length) onPhotos(photos.map((p) => p.url), byId('notes').value.trim());
}

async function addPhotos(files) {
  const note = byId('dropNote');
  note.textContent = '';
  setVisible('panePhoto', true);
  for (const file of [...files]) {
    if (photos.length >= MAX_PHOTOS) { note.textContent = 'Up to 6 photos.'; break; }
    if (!isImage(file)) { note.textContent = 'Only images: photos, sketches or renders.'; continue; }
    try { photos.push({ url: await shrink(file, photos.length ? CONTEXT_PHOTO_PX : MAIN_PHOTO_PX), blob: file }); } catch (e) { note.textContent = e.message || 'This image could not be read.'; }
  }
  drawTray();
}

const isImage = (file) => !file.type || file.type.startsWith('image/') || file.type === 'application/octet-stream';

function drawTray() {
  const drop = byId('drop');
  byId('tray').replaceChildren(...photos.map(photoTile), ...(photos.length < MAX_PHOTOS ? [drop] : []));
  setVisible('panePhoto', photos.length > 0);
  // With photos added the page is in photo mode: the tray, one notes box and "Make the guide"; no second drop zone or text bar.
  setVisible('bigDrop', photos.length === 0);
  setVisible('searchBox', photos.length === 0);
  byId('go').disabled = !photos.length;
}

function photoTile(photo, k) {
  const isMain = k === 0;
  const makeMain = () => { photos.unshift(...photos.splice(k, 1)); drawTray(); };
  const remove = () => { photos.splice(k, 1); drawTray(); };
  return el('div', { className: isMain ? 'shot main' : 'shot' },
    el('img', { src: photo.url, alt: isMain ? 'Main photo' : `Photo ${k + 1}`, title: isMain ? 'Main photo (drawn)' : 'Make this the main photo', onclick: makeMain }),
    isMain ? el('span', { className: 'badge', textContent: 'Main' }) : null,
    el('button', { className: 'x', type: 'button', title: 'Remove', ariaLabel: 'Remove photo', textContent: '×', onclick: remove }));
}

function bindDropZone(drop) {
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); addPhotos(e.dataTransfer.files); };
}

function pastePhotos(e) {
  const images = [...(e.clipboardData?.files || [])].filter((file) => file.type.startsWith('image/'));
  if (!images.length || isHidden('home')) return;
  addPhotos(images);
}

function appendToNotes(text) {
  const notes = byId('notes');
  notes.value = (notes.value ? `${notes.value.trim()} ` : '') + text;
  notes.focus();
}
