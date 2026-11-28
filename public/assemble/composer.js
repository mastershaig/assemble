// The start page composer: a tray of 1–6 photos (the first one is drawn, all inform the plan) with notes,
// or a description in words; plus one-tap example inputs.
import { el, shrink } from '../engine.js';
import { byId, isHidden } from './dom.js';
import { bindHoldToTalk } from './dictation.js';
import { SAMPLE_PHOTOS, WORD_EXAMPLES, ABSURD_EXAMPLES } from './catalog.js';

const MAX_PHOTOS = 6;
const MAIN_PHOTO_PX = 1024, CONTEXT_PHOTO_PX = 768;
let photos = []; // [{ url: resized data URL, blob }]; photos[0] is the main photo
let onPhotos = () => {}, onText = () => {};

// onPhotos(urls, notes) and onText(description) start making a manual.
export function initComposer(handlers) {
  ({ onPhotos, onText } = handlers);
  byId('tabPhoto').onclick = () => setTab('photo');
  byId('tabWords').onclick = () => setTab('words');
  byId('go').onclick = submitPhotos;
  byId('ask').onsubmit = (e) => { e.preventDefault(); const description = byId('desc').value.trim(); if (description) onText(description); };
  byId('file').onchange = () => { addPhotos(byId('file').files); byId('file').value = ''; };
  bindDropZone(byId('drop'));
  addEventListener('paste', pastePhotos);
  bindHoldToTalk(byId('notesMic'), { onText: appendToNotes, onDenied: () => { byId('dropNote').textContent = 'Allow the microphone to dictate notes.'; } });
  addExampleChips();
}

export function describeInWords(description) {
  setTab('words');
  byId('desc').value = description;
  onText(description);
}

function setTab(tab) {
  byId('tabPhoto').setAttribute('aria-selected', tab === 'photo');
  byId('tabWords').setAttribute('aria-selected', tab === 'words');
  byId('panePhoto').classList.toggle('hidden', tab !== 'photo');
  byId('ask').classList.toggle('hidden', tab !== 'words');
}

function addExampleChips() {
  const chip = (label, onclick) => el('button', { className: 'chip', type: 'button', textContent: label, onclick });
  byId('samples').append(...SAMPLE_PHOTOS.map(([label, url]) => chip(label, () => trySample(url))));
  byId('absurd').append(...ABSURD_EXAMPLES.map(([label, text]) => chip(label, () => describeInWords(text))));
  byId('chips').append(...WORD_EXAMPLES.map(([label, text]) => chip(label, () => describeInWords(text))));
}

// Sample photos are our own static files: only same-origin paths under /samples/ are ever fetched.
function sampleUrl(path) {
  const url = new URL(path, location.origin);
  if (url.origin !== location.origin || !/^\/samples\/[\w-]+\.(png|jpe?g|webp)$/.test(url.pathname)) throw new Error('Not a sample photo');
  return url;
}

async function trySample(path) {
  setTab('photo');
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
  for (const file of [...files]) {
    if (photos.length >= MAX_PHOTOS) { note.textContent = 'Up to 6 photos.'; break; }
    if (!isImage(file)) { note.textContent = 'Only images: photos, sketches or renders.'; continue; }
    photos.push({ url: await shrink(file, photos.length ? CONTEXT_PHOTO_PX : MAIN_PHOTO_PX), blob: file });
  }
  drawTray();
}

const isImage = (file) => !file.type || file.type.startsWith('image/') || file.type === 'application/octet-stream';

function drawTray() {
  const drop = byId('drop');
  byId('tray').replaceChildren(...photos.map(photoTile), ...(photos.length < MAX_PHOTOS ? [drop] : []));
  byId('tray').classList.toggle('empty', !photos.length);
  drop.querySelector('b').textContent = photos.length ? '+ Add photo' : 'Drop photos here';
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
  setTab('photo');
  addPhotos(images);
}

function appendToNotes(text) {
  const notes = byId('notes');
  notes.value = (notes.value ? `${notes.value.trim()} ` : '') + text;
  notes.focus();
}
