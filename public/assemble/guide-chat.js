// "Change it": a chat docked on the guide. A typed or spoken request ("4 drawers", "150 cm wide", "call it Hallway
// bench") goes to Gemini, which edits the product spec; the server checks it builds, and the guide rebuilds in place.
import { api, el, shrink } from '../engine.js';
import { setSvg } from '../svg.js';
import { bindTalkButton } from './dictation.js';
import { icon } from './guide-copy.js';

const MAX_REQUEST = 500;
const GREETING = 'Ask for any change: sizes, counts, doors, drawers, legs like in the photo, a new name. Type, or use the mic: click, speak, click again (or hold it while you speak). 📎 adds another photo.';
const MAX_EXTRA_PHOTOS = 2, PHOTO_SIZE = 1024;

// host: the guide element; spec(): the current spec; photo(): the product photo; onSpec(spec): apply a changed spec.
// send(request, photos) replaces the spec change for other kinds of manual: it applies the change and resolves to the reply.
export function mountChat(host, { spec = () => null, photo = () => null, onSpec = () => {}, send = null, greeting = GREETING, placeholder = 'e.g. make it 150 cm wide' }) {
  const extras = []; // photos the person attached in the chat (another angle, a close-up)
  const changeSpec = async (request, photos) => {
    if (!spec()) return null;
    const reply = await api('/api/manual/adapt', { spec: spec(), request, photos });
    if (reply.spec) onSpec(reply.spec);
    return reply.reply || (reply.spec ? 'Done.' : 'I could not change that.');
  };
  const change = send || changeSpec;
  const log = el('div', { className: 'gchat-log', ariaLive: 'polite' }, message('ai', greeting));
  const input = el('input', { className: 'gchat-input', maxLength: MAX_REQUEST, placeholder, autocomplete: 'off', ariaLabel: 'Change the build' });
  const mic = el('button', { className: 'gchat-mic', type: 'button', title: 'Click to speak', ariaLabel: 'Click to speak' });
  setSvg(mic, icon('mic', 16));
  const picker = el('input', { type: 'file', accept: 'image/*', hidden: true });
  const attach = el('button', { className: 'gchat-mic', type: 'button', title: 'Add another photo', ariaLabel: 'Add another photo', textContent: '📎', onclick: () => picker.click() });
  const form = el('form', { className: 'gchat-form' }, attach, picker, input, mic, el('button', { className: 'gchat-send', type: 'submit', textContent: 'Send' }));
  const panel = el('div', { className: 'gchat-panel hidden', role: 'dialog', ariaLabel: 'Change the build' },
    el('header', { className: 'gchat-head' }, el('b', { textContent: 'Change it' }), el('button', { className: 'gchat-close', type: 'button', ariaLabel: 'Close', textContent: '×', onclick: () => toggle(false) })), log, form);
  const opener = el('button', { className: 'gchat-open', type: 'button', textContent: 'Change it' });
  const toggle = (open) => { panel.classList.toggle('hidden', !open); opener.classList.toggle('hidden', open); if (open) input.focus(); };
  opener.onclick = () => toggle(true);

  const ask = async (request) => {
    if (!request) return;
    log.append(message('me', request));
    const thinking = message('ai', 'Working on it: rebuilding the guide takes about 15 seconds…');
    log.append(thinking);
    log.scrollTop = log.scrollHeight;
    try {
      const photos = [photo(), ...extras].filter(Boolean);
      thinking.textContent = (await change(request, photos)) || 'I could not change that.';
    } catch (error) {
      thinking.textContent = `Could not change it: ${error.message}`;
    }
    log.scrollTop = log.scrollHeight;
  };
  picker.onchange = async () => {
    const file = picker.files[0];
    picker.value = '';
    if (!file) return;
    let url;
    try { url = await shrink(file, PHOTO_SIZE); } catch (e) {
      log.append(message('ai', e.message || 'This image could not be read.'));
      return;
    }
    extras.push(url);
    if (extras.length > MAX_EXTRA_PHOTOS) extras.shift();
    log.append(el('div', { className: 'gchat-msg me' }, el('img', { src: url, alt: 'Attached photo', className: 'gchat-photo' })));
    // A photo is a request in itself: start right away, with whatever was typed, or "match this photo".
    const typed = input.value.trim();
    input.value = '';
    ask(typed || MATCH_PHOTO);
  };
  form.onsubmit = (e) => { e.preventDefault(); const request = input.value.trim(); input.value = ''; ask(request); };
  // What was said lands in the box, to read (and fix) before sending.
  bindTalkButton(mic, { onText: (text) => { input.value = [input.value.trim(), text].filter(Boolean).join(' '); input.focus(); }, onDenied: () => log.append(message('ai', 'Allow the microphone to talk to me.')), onMissed: (why) => log.append(message('ai', why || 'I did not catch that.')) });
  host.append(opener, panel);
}

const MATCH_PHOTO = 'Make it match the photo I just attached: change only what differs from it.';
const message = (role, text) => el('div', { className: `gchat-msg ${role}`, textContent: text });
