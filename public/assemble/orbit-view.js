// The 360° view for anything that is not furniture: Gemini rebuilds the object from boxes and cylinders, the build plays
// once in the manual's step order, then the finished object turns; drag to look around it.
import { el } from '../engine.js';
import { load3dModel, close3dModel, render3dStep } from './scene3d.js';

const STEP_MS = 1200; // one step's parts flying in
let view = null; // { root, frame, playing: { start } | null, steps }

export async function openOrbitView(manual) {
  closeOrbitView();
  const host = el('div', { className: 'orbit-stage', ariaLabel: '3D model, drag to rotate' });
  const status = el('p', { className: 'orbit-status', textContent: 'Gemini is building a 3D model of it…' });
  const play = el('button', { className: 'orbit-btn', type: 'button', textContent: 'Play the build', disabled: true, onclick: () => startPlaying() });
  const root = el('div', { className: 'orbit', role: 'dialog', ariaLabel: '360° view' },
    el('header', { className: 'orbit-top' },
      el('b', { textContent: `${manual.title || 'Your build'} · 360°` }),
      el('span', { className: 'orbit-hint', textContent: 'Drag to rotate · scroll to zoom' }),
      play,
      el('button', { className: 'orbit-btn', type: 'button', textContent: 'Close', onclick: closeOrbitView })),
    host, status);
  document.body.append(root);
  view = { root, frame: 0, playing: null, steps: manual.steps.length };
  addEventListener('keydown', closeOnEscape);
  try {
    await load3dModel(manual, { host, general: true });
  } catch {
    status.textContent = 'The 3D model could not be made this time. Close and try again.';
    return;
  }
  if (view?.root !== root) return close3dModel(); // closed while loading
  status.remove();
  play.disabled = false;
  startPlaying();
  view.frame = requestAnimationFrame(tick);
}

function startPlaying() {
  if (view) view.playing = { start: performance.now() };
}

function tick(now) {
  if (!view) return;
  const last = view.steps - 1;
  if (view.playing) {
    const elapsed = (now - view.playing.start) / STEP_MS;
    const step = Math.min(last, Math.floor(elapsed));
    render3dStep(step, Math.min(1, elapsed - step));
    if (elapsed >= view.steps) view.playing = null;
  } else {
    render3dStep(last, 1);
  }
  view.frame = requestAnimationFrame(tick);
}

const closeOnEscape = (e) => { if (e.key === 'Escape') closeOrbitView(); };

export function closeOrbitView() {
  if (!view) return;
  cancelAnimationFrame(view.frame);
  removeEventListener('keydown', closeOnEscape);
  close3dModel();
  view.root.remove();
  view = null;
}
