// The assistant beside the manual: greets with what it made, offers one-tap changes, and applies typed or spoken
// requests (Gemini turns each request into edits; a change to the object itself is redrawn by F13).
import { api, el } from '../engine.js';
import { byId } from './dom.js';
import { currentManual } from './session.js';
import { applyEdits, manualSummary } from './manual-edits.js';
import { kindsOfParts } from './assembly-plan.js';
import { bindTalkButton } from './dictation.js';
import { EDIT_SUGGESTIONS } from './catalog.js';

let onManualChanged = () => {}, onRedraw = () => {};

// onManualChanged(manual): re-render after edits; onRedraw(description): draw a new object from words.
export function initAssistant(handlers) {
  ({ onManualChanged, onRedraw } = handlers);
  byId('eform').onsubmit = (e) => {
    e.preventDefault();
    const request = byId('ein').value.trim();
    byId('ein').value = '';
    requestChange(request);
  };
  bindTalkButton(byId('emic'), {
    onText: (text) => { const box = byId('ein'); box.value = [box.value.trim(), text].filter(Boolean).join(' '); box.focus(); },
    onDenied: () => postMessage('ai', 'Allow the microphone to talk to the assistant.'),
    onMissed: (why) => postMessage('ai', why || "Didn't catch that."),
  });
}

export function postMessage(role, text) {
  byId('elog').append(el('div', { className: role, textContent: text }));
  byId('elog').scrollTop = 1e9;
}

export function greet(manual) {
  byId('elog').replaceChildren();
  const steps = manual.steps.length;
  const like = manual.category ? `, built like a ${manual.category}` : '';
  postMessage('ai', `Your manual is ready: ${steps} step${steps > 1 ? 's' : ''}, ${kindsOfParts(manual)} kinds of parts${like}. Tell me what to change, or tap a suggestion.`);
  byId('suggest').replaceChildren(...EDIT_SUGGESTIONS.map((text) => el('button', { type: 'button', textContent: text, onclick: () => requestChange(text) })));
}

async function requestChange(request) {
  const manual = currentManual();
  if (!manual || !request) return;
  postMessage('me', request);
  const thinking = el('div', { className: 'ai', textContent: '…' });
  byId('elog').append(thinking);
  try {
    const { edits = [], reply } = await api('/api/manual/edit', { manual: manualSummary(manual), request });
    thinking.remove();
    const redraw = edits.find((edit) => edit.type === 'redraw' && edit.description);
    applyEdits(manual, edits.filter((edit) => edit.type !== 'redraw'));
    onManualChanged(manual);
    postMessage('ai', reply || 'Done.');
    if (redraw) {
      postMessage('ai', 'Redrawing it with F13 Espresso…');
      onRedraw(redraw.description);
    }
  } catch (e) { thinking.textContent = `Couldn't change it: ${e.message}`; }
}
