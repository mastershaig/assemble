// One assembly picture as SVG: parts already built, parts arriving this step (pulled out along a dashed arrow),
// optionally the parts still to come as a faint ghost, fitted into a box (mm).
import { partSvg } from '../engine.js';
import { escapeXml } from './svg-text.js';

const GHOST_OPACITY = 0.12;
const BUILT_OPACITY_WHILE_ADDING = 0.5;
const ARRIVAL_DISTANCE = 0.42; // of the drawing size
const UPWARD_BIAS = 0.35; // parts are usually lowered or pushed onto what is built
const MAX_SCALE = 2.6;
const HIGHLIGHT_BLUE = '#0058a3';
const LABEL_YELLOW = '#ffcc00', LABEL_LINE = '#c9a200';

const allParts = (groups) => groups.map((_, i) => i);

function weightedCenter(groups, parts) {
  let x = 0, y = 0, weight = 0;
  for (const i of parts) { x += groups[i].cx * groups[i].area; y += groups[i].cy * groups[i].area; weight += groups[i].area; }
  return { x: x / weight, y: y / weight };
}

function drawingSize(groups) {
  const x0 = Math.min(...groups.map((g) => g.bx0)), y0 = Math.min(...groups.map((g) => g.by0));
  const x1 = Math.max(...groups.map((g) => g.bx1)), y1 = Math.max(...groups.map((g) => g.by1));
  return Math.max(x1 - x0, y1 - y0);
}

// Arriving parts come from away from what is already built (or from above for the first part).
function arrivalOffsets(groups, built, arriving, size, progress) {
  const center = weightedCenter(groups, allParts(groups));
  const origin = built.length ? weightedCenter(groups, built) : { x: center.x, y: center.y + 1 };
  const offsets = {};
  for (const i of arriving) {
    let dx = groups[i].cx - origin.x, dy = groups[i].cy - origin.y;
    const length = Math.hypot(dx, dy);
    if (length < size * 0.05) { dx = 0; dy = -1; } else { dx /= length; dy /= length; }
    dy -= UPWARD_BIAS;
    const biased = Math.hypot(dx, dy), distance = size * ARRIVAL_DISTANCE * (1 - progress);
    offsets[i] = { x: (dx / biased) * distance, y: (dy / biased) * distance };
  }
  return offsets;
}

function fitToBox(groups, parts, offsets, box) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const i of parts) {
    const g = groups[i], o = offsets[i] || { x: 0, y: 0 };
    x0 = Math.min(x0, g.bx0 + o.x, g.bx0); y0 = Math.min(y0, g.by0 + o.y, g.by0);
    x1 = Math.max(x1, g.bx1 + o.x, g.bx1); y1 = Math.max(y1, g.by1 + o.y, g.by1);
  }
  const scale = Math.min(box.w / (x1 - x0), box.h / (y1 - y0), MAX_SCALE);
  return { scale, x: box.x + (box.w - (x1 - x0) * scale) / 2 - x0 * scale, y: box.y + (box.h - (y1 - y0) * scale) / 2 - y0 * scale };
}

// The part hovered in the parts bar is drawn in accent blue.
const isHighlighted = (group, highlight) => highlight != null && group.name.toLowerCase() === highlight;
const highlighted = (svg) => svg.replaceAll('"#000"', `"${HIGHLIGHT_BLUE}"`).replace('<path', '<path filter="none"');

export function placedPart({ group, x, y, scale, opacity = null, highlight = null }) {
  const body = partSvg(group, scale);
  const opacityAttr = opacity == null ? '' : ` opacity="${opacity}"`;
  return `<g${opacityAttr} transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${scale.toFixed(4)})">${isHighlighted(group, highlight) ? highlighted(body) : body}</g>`;
}

function motionArrow(group, offset, fit) {
  const at = (k) => [fit.x + (group.cx + offset.x * k) * fit.scale, fit.y + (group.cy + offset.y * k) * fit.scale];
  const [ax, ay] = at(0.78), [bx, by] = at(0.18);
  const angle = Math.atan2(by - ay, bx - ax), head = 4.2;
  const wing = (turn) => `${(bx - head * Math.cos(angle + turn)).toFixed(2)} ${(by - head * Math.sin(angle + turn)).toFixed(2)}`;
  return `<line x1="${ax.toFixed(2)}" y1="${ay.toFixed(2)}" x2="${bx.toFixed(2)}" y2="${by.toFixed(2)}" stroke="#000" stroke-width="1.1" stroke-dasharray="2.2 1.6"/>`
    + `<path d="M${bx.toFixed(2)} ${by.toFixed(2)} L${wing(-0.45)} L${wing(0.45)}Z" fill="#000"/>`;
}

// F13's part names on the arriving parts: tags stacked in a column right of the drawing, each with a lead line.
function partLabels(groups, arriving, offsets, fit, box) {
  const tags = [], seen = new Set();
  for (const i of arriving) {
    const g = groups[i], o = offsets[i];
    if (seen.has(g.name)) continue;
    seen.add(g.name);
    tags.push({ name: g.name, ax: fit.x + (g.bx1 + o.x) * fit.scale, ay: fit.y + ((g.by0 + g.by1) / 2 + o.y) * fit.scale });
  }
  tags.sort((p, q) => p.ay - q.ay);
  const columnX = Math.min(box.x + box.w - 2, Math.max(...tags.map((t) => t.ax)) + 8);
  let previousY = -Infinity, svg = '';
  for (const tag of tags) {
    const y = Math.max(tag.ay, previousY + 8), width = tag.name.length * 2.05 + 6, x = Math.min(columnX, box.x + box.w - width);
    previousY = y;
    svg += `<path d="M${tag.ax.toFixed(1)} ${tag.ay.toFixed(1)} L${(x - 1).toFixed(1)} ${y.toFixed(1)}" stroke="${LABEL_LINE}" stroke-width="0.5" fill="none"/><circle cx="${tag.ax.toFixed(1)}" cy="${tag.ay.toFixed(1)}" r="0.9" fill="${LABEL_LINE}"/>`;
    svg += `<rect x="${x.toFixed(1)}" y="${(y - 3.4).toFixed(1)}" width="${width.toFixed(1)}" height="6.4" rx="3.2" fill="${LABEL_YELLOW}"/><text x="${(x + 3).toFixed(1)}" y="${(y + 1.3).toFixed(1)}" font-family="IBM Plex Sans, Arial, sans-serif" font-size="3.5" font-weight="700" fill="#111">${escapeXml(tag.name)}</text>`;
  }
  return svg;
}

// progress: 0 = arriving parts fully pulled out, 1 = in place. On paper the first parts are simply placed;
// the video (animateFirst) brings them in too.
// Where everything goes in the box: arrival offsets and the fit (scale and translation from drawing to page).
export function sceneLayout(groups, { built, arriving, box, progress = 0, ghosts = true, animateFirst = false }) {
  const placed = [...built, ...arriving];
  const ghostParts = ghosts ? allParts(groups).filter((i) => !placed.includes(i)) : [];
  const size = drawingSize(groups);
  const offsets = arrivalOffsets(groups, built, arriving, size, !built.length && !animateFirst ? 1 : progress);
  const fit = fitToBox(groups, [...placed, ...(ghosts ? ghostParts : allParts(groups))], offsets, box);
  return { ghostParts, size, offsets, fit };
}

// artFor(group, x, y, scale): optional markup that replaces an arriving part (a complete drawing of a part the photo hides).
export function drawScene(groups, { built, arriving, box, progress = 0, labels = false, highlight = null, ghosts = true, animateFirst = false, artFor = null }) {
  const { ghostParts, size, offsets, fit } = sceneLayout(groups, { built, arriving, box, progress, ghosts, animateFirst });
  const at = { x: fit.x, y: fit.y, scale: fit.scale };
  const builtOpacity = arriving.length ? BUILT_OPACITY_WHILE_ADDING : 1;
  let svg = ghostParts.map((i) => placedPart({ group: groups[i], ...at, opacity: GHOST_OPACITY })).join('');
  // Groups are ordered back to front, so built parts are drawn in index order for correct overlaps.
  svg += [...built].sort((a, b) => a - b).map((i) => placedPart({ group: groups[i], ...at, opacity: builtOpacity, highlight })).join('');
  for (const i of arriving) {
    const offset = offsets[i];
    if (Math.hypot(offset.x, offset.y) > size * 0.04) svg += motionArrow(groups[i], offset, fit);
    const x = fit.x + offset.x * fit.scale, y = fit.y + offset.y * fit.scale;
    svg += artFor?.(groups[i], x, y, fit.scale) || placedPart({ group: groups[i], x, y, scale: fit.scale, highlight });
  }
  if (labels) svg += partLabels(groups, arriving, offsets, fit, box);
  return svg;
}
