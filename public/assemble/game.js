// "Build it yourself": the finished piece is a faint outline, its F13 parts lie scattered in two trays, and the
// player drags each part into place against the clock. Björn, a Swedish flat-pack assistant, comments (Gradium voice).
import { partSvg } from '../engine.js';
import { setSvg } from '../svg.js';
import { byId, setVisible, isHidden } from './dom.js';
import { narrate, stopNarration } from './narration.js';
import { escapeXml } from './svg-text.js';
import { drawingBounds, stageBox, playableParts, scatter, snapTarget, stepOfParts, nextStep, hintTarget, score, rankFor, clock } from './game-rules.js';

const GHOST_OPACITY = 0.14;
const HINT_MS = 1600;
const SVG_NS = 'http://www.w3.org/2000/svg';
const LINES = {
  start: (title) => `Hej! Let's build ${title}. Drag every part into place.`,
  snap: ['Bra!', 'Perfekt.', 'Ja, exactly there.', 'Very Swedish of you.', 'Snyggt!'],
  miss: ['Hmm, not quite.', 'Close. Try a little to the side.', 'That part does not go there, my friend.'],
  hint: 'Here. This one comes next.',
};
const FINISH_LINES = {
  'Flat-pack Grandmaster': 'Fantastiskt! You are a flat-pack grandmaster.',
  'Certified Allen Key Wielder': 'Very good! A true allen key wielder.',
  'Allen key apprentice': 'Not bad. You are an allen key apprentice.',
  'Left with spare screws': 'Done. But I think you have some spare screws left.',
  'Back to the showroom': 'Hmm. Maybe we go back to the showroom together.',
};

let game = null;
let voiceOn = true;

// Thin parts (legs, rails) are hard to hit by their outline alone: the whole bounding box (plus a margin) grabs them.
const GRAB_MARGIN_MM = 4;
const grabArea = (g) => `<rect x="${(g.bx0 - GRAB_MARGIN_MM).toFixed(2)}" y="${(g.by0 - GRAB_MARGIN_MM).toFixed(2)}" width="${(g.bx1 - g.bx0 + 2 * GRAB_MARGIN_MM).toFixed(2)}" height="${(g.by1 - g.by0 + 2 * GRAB_MARGIN_MM).toFixed(2)}" fill="#fff" fill-opacity="0"/>`;

export function initGame() {
  byId('gClose').onclick = closeGame;
  byId('gBack').onclick = closeGame;
  byId('gAgain').onclick = () => game && openGame(game.manual);
  byId('gHint').onclick = showHint;
  byId('gVoice').onclick = toggleVoice;
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !isHidden('game')) closeGame(); });
}

export function openGame(manual) {
  stopGame();
  const groups = manual.groups, bounds = drawingBounds(groups);
  const parts = playableParts(groups, bounds);
  game = {
    manual, groups, bounds, parts,
    stepOf: stepOfParts(groups, manual.steps || []),
    filled: new Set(groups.map((_, i) => i).filter((i) => !parts.includes(i))),
    loose: scatter(groups, parts, bounds),
    stats: { placed: 0, inOrder: 0, hints: 0, misses: 0 },
    started: performance.now(), timer: null, snaps: 0,
  };
  byId('gTitle').textContent = manual.title;
  setVisible('gEnd', false);
  setVisible('game', true);
  drawStage();
  game.timer = setInterval(updateStatus, 250);
  updateStatus();
  say(LINES.start(manual.title));
}

function closeGame() {
  stopGame();
  setVisible('game', false);
}

function stopGame() {
  if (game?.timer) clearInterval(game.timer);
  stopNarration();
}

// ---------- Stage: ghost target + draggable parts ----------
function drawStage() {
  const { groups, bounds, parts } = game, box = stageBox(bounds), scale = 1;
  const ghost = groups.map((g) => partSvg(g, scale)).join('');
  const fixed = groups.map((g, i) => (parts.includes(i) ? '' : `<g class="gfixed">${partSvg(g, scale)}</g>`)).join('');
  const loose = parts.map((i) => `<g class="gpart" data-part="${i}" tabindex="0" aria-label="${escapeXml(groups[i].name).replaceAll('"', '&quot;')}">${grabArea(groups[i])}${partSvg(groups[i], scale)}</g>`).join('');
  const markup = `<svg xmlns="${SVG_NS}" viewBox="${[box.x, box.y, box.w, box.h].map((v) => v.toFixed(1)).join(' ')}" preserveAspectRatio="xMidYMid meet">`
    + `<g opacity="${GHOST_OPACITY}">${ghost}</g><g id="gHintLayer"></g>${fixed}${loose}<g id="gTagLayer"></g></svg>`;
  setSvg(byId('gStage'), markup);
  game.svg = byId('gStage').querySelector('svg');
  for (const node of game.svg.querySelectorAll('.gpart')) {
    placeLoose(node);
    bindDrag(node);
  }
}

const partIndex = (node) => +node.dataset.part;

function setTransform(node, { dx, dy, rotate }) {
  const g = game.groups[partIndex(node)];
  node.style.transformBox = 'view-box';
  node.style.transformOrigin = `${g.cx}px ${g.cy}px`;
  node.style.transform = `translate(${dx}px, ${dy}px) rotate(${rotate}deg)`;
}

const placeLoose = (node) => setTransform(node, game.loose[partIndex(node)]);

// ---------- Dragging (pointer events: mouse, pen and touch) ----------
function bindDrag(node) {
  node.addEventListener('pointerdown', (e) => startDrag(node, e));
  node.addEventListener('pointerenter', () => showTag(node));
  node.addEventListener('pointerleave', () => { if (!node.classList.contains('dragging')) hideTag(); });
}

function svgPoint(e) {
  const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(game.svg.getScreenCTM().inverse());
  return { x: point.x, y: point.y };
}

function startDrag(node, e) {
  if (node.classList.contains('placed')) return;
  e.preventDefault();
  // Re-inserting a node releases pointer capture, so bring it to the front first, then capture.
  game.svg.insertBefore(node, game.svg.querySelector('#gTagLayer')); // above the other loose parts, below the tag
  node.setPointerCapture(e.pointerId);
  node.classList.add('dragging');
  const i = partIndex(node), start = svgPoint(e), from = { ...game.loose[i] };
  const move = (ev) => {
    const at = svgPoint(ev);
    game.loose[i] = { ...from, dx: from.dx + at.x - start.x, dy: from.dy + at.y - start.y };
    placeLoose(node);
    showTag(node);
  };
  const end = () => {
    node.removeEventListener('pointermove', move);
    node.classList.remove('dragging');
    hideTag();
    drop(node);
  };
  node.addEventListener('pointermove', move);
  node.addEventListener('pointerup', end, { once: true });
  node.addEventListener('pointercancel', end, { once: true });
}

function drop(node) {
  const i = partIndex(node), g = game.groups[i], at = { x: g.cx + game.loose[i].dx, y: g.cy + game.loose[i].dy };
  const target = snapTarget(game.groups, i, at, game.filled, game.bounds);
  if (target < 0) return missed(at);
  snapInto(node, i, target);
}

// Identical parts are interchangeable: the dragged one moves to the free target it was dropped on.
function snapInto(node, i, target) {
  const g = game.groups[i], t = game.groups[target];
  const expected = nextStep(game.stepOf, game.parts, game.filled);
  game.filled.add(target);
  game.stats.placed++;
  if (game.stepOf[target] === expected) game.stats.inOrder++;
  node.classList.add('placed');
  setTransform(node, { dx: t.cx - g.cx, dy: t.cy - g.cy, rotate: 0 });
  game.snaps++;
  if (game.stats.placed === game.parts.length) return finish();
  if (game.snaps % 3 === 1) say(pick(LINES.snap));
}

function missed(at) {
  const { bounds } = game;
  const overTarget = at.x > bounds.x0 && at.x < bounds.x1 && at.y > bounds.y0 && at.y < bounds.y1;
  if (!overTarget) return; // just tidying the tray
  game.stats.misses++;
  if (game.stats.misses % 2 === 1) say(pick(LINES.miss));
}

// ---------- Hint, labels, status ----------
function showHint() {
  if (!game || !isHidden('gEnd')) return;
  const target = hintTarget(game.stepOf, game.parts, game.filled);
  if (target < 0) return;
  game.stats.hints++;
  const layer = game.svg.querySelector('#gHintLayer');
  setSvg(layer, `<g class="ghint" xmlns="${SVG_NS}">${partSvg(game.groups[target], 1)}</g>`);
  setTimeout(() => layer.replaceChildren(), HINT_MS);
  say(LINES.hint);
}

function showTag(node) {
  const i = partIndex(node), g = game.groups[i], loose = game.loose[i];
  const x = g.cx + loose.dx, y = g.by0 + loose.dy - game.bounds.size * 0.03;
  const size = game.bounds.size * 0.035, width = g.name.length * size * 0.58 + size;
  const layer = game.svg.querySelector('#gTagLayer');
  layer.replaceChildren(
    svgNode('rect', { x: x - width / 2, y: y - size * 1.1, width, height: size * 1.5, rx: size * 0.75, fill: '#ffcc00' }),
    svgNode('text', { x, y: y - size * 0.05, 'text-anchor': 'middle', 'font-size': size, 'font-weight': 700, fill: '#111' }, g.name),
  );
}

const hideTag = () => game?.svg.querySelector('#gTagLayer')?.replaceChildren();

function svgNode(tag, attrs, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, typeof v === 'number' ? v.toFixed(2) : v);
  if (text) node.textContent = text;
  return node;
}

const elapsed = () => (performance.now() - game.started) / 1000;
const currentScore = () => score({ ...game.stats, seconds: elapsed() });

function updateStatus() {
  byId('gProgress').textContent = `${game.stats.placed} / ${game.parts.length} parts`;
  byId('gTime').textContent = clock(elapsed());
  byId('gScore').textContent = `${currentScore()} pts`;
}

function finish() {
  clearInterval(game.timer);
  updateStatus();
  const points = currentScore(), rank = rankFor(points, game.parts.length), { inOrder, hints } = game.stats;
  byId('gRank').textContent = rank;
  byId('gStats').textContent = `${game.manual.title} built in ${clock(elapsed())} · ${points} points · ${inOrder} of ${game.parts.length} in manual order · ${hints} hint${hints === 1 ? '' : 's'}`;
  setVisible('gEnd', true);
  say(FINISH_LINES[rank]);
}

// ---------- Björn ----------
const pick = (lines) => lines[Math.floor(Math.random() * lines.length)];

function say(line) {
  byId('gSay').textContent = `Björn: ${line}`;
  if (voiceOn) narrate(line, { rate: 1, isWanted: () => voiceOn && !isHidden('game') });
}

function toggleVoice() {
  voiceOn = !voiceOn;
  if (!voiceOn) stopNarration();
  byId('gVoice').setAttribute('aria-pressed', voiceOn);
  byId('gVoice').textContent = voiceOn ? 'Voice on' : 'Voice off';
}
