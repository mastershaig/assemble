// The video explainer: builds the piece from scratch, step by step, with captions, optional narration,
// play / pause, step back and forth, scrubbing, speed, part labels, a gentle 3D tilt and the true 3D model.
import { el } from '../engine.js';
import { setSvg } from '../svg.js';
import { byId, show, hide, setVisible, isHidden } from './dom.js';
import { drawScene } from './scene2d.js';
import { panZoom } from './pan-zoom.js';
import { narrate, stopNarration } from './narration.js';
import { load3dModel, has3dModel, render3dStep, resize3d, toggleAutoRotate } from './scene3d.js';

const MOVE_SECONDS = 1.7, HOLD_SECONDS = 1.9, STEP_SECONDS = MOVE_SECONDS + HOLD_SECONDS; // parts move in, then hold
const OUTRO_SECONDS = 1.5, SEEK_SECONDS = 3, MAX_FRAME_SECONDS = 0.1;
const SPEEDS = { 1: 1.5, 1.5: 0.5, 0.5: 1 };
const STAGE_BOX = { x: 10, y: 8, w: 190, h: 150 };
const FLOOR_SHADOW = '<defs><radialGradient id="fl" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#000" stop-opacity=".14"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs><ellipse cx="105" cy="160" rx="80" ry="7" fill="url(#fl)"/>';

const video = { time: 0, playing: false, speed: 1, tilt: true, narrate: false, labels: true, show3d: false, lastFrameAt: 0, narratedStep: -1 };
let manual = null, stageZoom = null, animationFrame = 0;

const duration = () => manual.steps.length * STEP_SECONDS + OUTRO_SECONDS;
const easeOut = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const formatClock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export function openPlayer(current) {
  manual = current;
  show('player');
  byId('marks').replaceChildren(...manual.steps.map((_, k) => el('i', { style: `left:${((k * STEP_SECONDS) / duration()) * 100}%` })));
  byId('vparts').replaceChildren(...[...new Set(manual.groups.map((g) => g.name))].map((name) => el('span', { textContent: name })));
  stageZoom ||= panZoom(byId('stagewrap'), byId('zwrap'), { min: 1, max: 6 });
  stageZoom.reset();
  Object.assign(video, { time: 0, narratedStep: -1, lastFrameAt: 0 });
  setPlaying(true);
  cancelAnimationFrame(animationFrame);
  animationFrame = requestAnimationFrame(tick);
  byId('pp').focus();
}

function tick(now) {
  const elapsed = Math.min(MAX_FRAME_SECONDS, (now - (video.lastFrameAt || now)) / 1000);
  video.lastFrameAt = now;
  if (video.playing) {
    video.time = Math.min(duration(), video.time + elapsed * video.speed);
    if (video.time >= duration()) setPlaying(false);
  }
  renderFrame();
  animationFrame = requestAnimationFrame(tick);
}

function renderFrame() {
  const { steps } = manual;
  const step = Math.min(steps.length, Math.floor(video.time / STEP_SECONDS));
  const finished = step >= steps.length;
  const progress = finished ? 1 : easeOut((video.time - step * STEP_SECONDS) / MOVE_SECONDS);
  const built = steps.slice(0, step).flatMap((s) => s.add);
  drawStage(finished ? drawScene(manual.groups, { built: manual.groups.map((_, i) => i), arriving: [], box: STAGE_BOX })
    : drawScene(manual.groups, { built, arriving: steps[step].add, box: STAGE_BOX, progress, labels: video.labels, ghosts: false, animateFirst: true }));
  markPartChips(step, built);
  if (video.show3d && has3dModel()) render3dStep(step, progress);
  showCaption(step);
  if (video.narrate && video.narratedStep !== step && video.playing) {
    video.narratedStep = step;
    narrate(stepCaption(step), { rate: video.speed, isWanted: () => video.narrate && video.playing });
  }
}

function drawStage(sceneSvg) {
  setSvg(byId('stage'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 170" width="100%">${FLOOR_SHADOW}${sceneSvg}</svg>`);
  byId('stage').style.transform = video.tilt ? `rotateX(${8 + 3 * Math.sin(video.time * 0.5)}deg) rotateY(${-14 * Math.sin(video.time * 0.35)}deg)` : 'none';
}

function markPartChips(step, built) {
  const names = (parts) => new Set(parts.map((i) => manual.groups[i].name));
  const arriving = names(manual.steps[step]?.add || []), done = names(built), finished = step >= manual.steps.length;
  for (const chip of byId('vparts').children) chip.className = arriving.has(chip.textContent) ? 'now' : done.has(chip.textContent) || finished ? 'built' : '';
}

function showCaption(step) {
  const count = manual.steps.length;
  byId('capStep').textContent = step < count ? step + 1 : '✓';
  byId('capText').textContent = stepCaption(step);
  byId('scrub').value = Math.round((video.time / duration()) * 1000);
  byId('clock').textContent = `${formatClock(video.time)} / ${formatClock(duration())} · step ${Math.min(step + 1, count)} of ${count}`;
}

function stepCaption(n) {
  const step = manual.steps[n];
  if (!step) return 'Done. Enjoy it!';
  if (step.say) return step.say;
  const parts = step.add.map((i) => manual.groups[i].name).join(', ');
  const hardware = (step.hardware || []).map((h) => `${h.count} ${h.type}${h.count > 1 ? 's' : ''}`).join(' and ');
  const tool = step.tool && step.tool !== 'none' ? ` using the ${step.tool}` : '';
  return `Add the ${parts}${hardware ? ` with ${hardware}` : ''}${tool}.`;
}

function setPlaying(playing) {
  video.playing = playing;
  byId('pp').textContent = playing ? '⏸' : '▶';
  if (!playing) stopNarration();
}

function seek(time) {
  video.time = Math.max(0, Math.min(duration(), time));
  video.narratedStep = -1;
  renderFrame();
}

// Back: to the start of this step if well into it, else the previous step.
function stepBy(delta) {
  const step = Math.floor(video.time / STEP_SECONDS), intoStep = video.time - step * STEP_SECONDS;
  seek((delta < 0 && intoStep > 0.6 ? step : step + delta) * STEP_SECONDS);
}

function togglePlay() {
  if (video.time >= duration()) seek(0);
  setPlaying(!video.playing);
}

async function toggle3d() {
  const button = byId('tilt3d');
  if (video.show3d) video.show3d = false;
  else {
    button.textContent = '3D…';
    try { await load3dModel(manual); video.show3d = true; } catch (e) { byId('capText').textContent = `3D model unavailable: ${e.message}`; }
    button.textContent = '3D';
  }
  button.setAttribute('aria-pressed', video.show3d);
  setVisible('stage', !video.show3d);
  setVisible('stage3', video.show3d);
  setVisible('spin', video.show3d);
  if (video.show3d) { resize3d(); renderFrame(); }
}

function toggleNarration() {
  video.narrate = !video.narrate;
  video.narratedStep = -1;
  byId('voice').setAttribute('aria-pressed', video.narrate);
  byId('voice').textContent = video.narrate ? '🔊' : '🔇';
  if (!video.narrate) stopNarration();
}

function closePlayer() {
  setPlaying(false);
  cancelAnimationFrame(animationFrame);
  hide('player');
}

export function initPlayer() {
  byId('pp').onclick = togglePlay;
  byId('prev').onclick = () => stepBy(-1);
  byId('next').onclick = () => stepBy(1);
  byId('scrub').oninput = () => { setPlaying(false); seek((+byId('scrub').value / 1000) * duration()); };
  byId('speed').onclick = () => { video.speed = SPEEDS[video.speed]; byId('speed').textContent = `${video.speed}×`; };
  byId('tilt3d').onclick = toggle3d;
  byId('labels').onclick = () => { video.labels = !video.labels; byId('labels').setAttribute('aria-pressed', video.labels); renderFrame(); };
  byId('spin').onclick = () => { const spinning = toggleAutoRotate(); if (spinning !== null) byId('spin').setAttribute('aria-pressed', spinning); };
  byId('voice').onclick = toggleNarration;
  byId('close').onclick = closePlayer;
  addEventListener('keydown', onKey);
}

function onKey(e) {
  const typing = /INPUT|TEXTAREA/.test(e.target.tagName) && e.target.id !== 'scrub';
  if (isHidden('player') || typing) return;
  const actions = { ' ': togglePlay, ArrowLeft: () => stepBy(-1), ArrowRight: () => stepBy(1), j: () => seek(video.time - SEEK_SECONDS), l: () => seek(video.time + SEEK_SECONDS), Escape: closePlayer };
  if (!actions[e.key]) return;
  if ([' ', 'ArrowLeft', 'ArrowRight'].includes(e.key)) e.preventDefault();
  actions[e.key]();
}
