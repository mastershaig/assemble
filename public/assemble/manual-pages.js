// The printable manual as A4 SVG pages: cover, parts inventory, one page per step, finished piece.
import { drawScene, placedPart, sceneLayout } from './scene2d.js';
import { project } from './iso.js';
import { hardwareGlyph, personIcon, safetyNote } from './pictograms.js';
import { svgText } from './svg-text.js';

export const PAGE_SIZE = { w: 210, h: 297 }; // mm
const INVENTORY = { columns: 3, cellW: 58, cellH: 50, perPage: 12 };
const FIRST_PART_NUMBER = 100231, PART_NUMBER_STEP = 17;

export function buildPages(manual) {
  return [coverPage(manual), ...inventoryPages(manual), ...stepPages(manual), finishedPage(manual)].map(a4);
}

const a4 = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PAGE_SIZE.w} ${PAGE_SIZE.h}" width="${PAGE_SIZE.w}mm" height="${PAGE_SIZE.h}mm"><rect width="${PAGE_SIZE.w}" height="${PAGE_SIZE.h}" fill="#fff"/>${body}</svg>`;
const allParts = (manual) => manual.groups.map((_, i) => i);
const wholePiece = (manual, box) => drawScene(manual.groups, { built: allParts(manual), arriving: [], box, highlight: manual.highlight });

// Name, the finished piece, people and tools needed, safety notes.
const COVER_NOTES_PER_ROW = 2;

function coverPage(manual) {
  let svg = svgText(16, 34, manual.title, 22) + wholePiece(manual, { x: 18, y: 50, w: 174, h: 160 });
  svg += personIcon(18, 250);
  if (manual.people > 1) svg += personIcon(32, 250);
  manual.tools.forEach((tool, k) => { svg += hardwareGlyph(tool, 56 + k * 22, 250, 1.1); });
  // Safety notes stack right-aligned, two per row, so they never run into the tools.
  manual.notes.forEach((note, k) => { svg += safetyNote(note, 196 - ((k % COVER_NOTES_PER_ROW) + 1) * 30, 246 - Math.floor(k / COVER_NOTES_PER_ROW) * 30); });
  return svg + '<line x1="16" y1="280" x2="194" y2="280" stroke="#000" stroke-width="0.4"/>' + svgText(16, 288, 'Drawn with F13 Espresso · Assemble', 4, 400);
}

// Every part with its count, 12 per page, all at one common scale; hardware on the last inventory page.
function inventoryPages(manual) {
  const listed = allParts(manual).filter((i) => manual.counts[i] > 0);
  const scale = commonInventoryScale(manual, listed);
  const pages = [];
  for (let first = 0; first < Math.max(1, listed.length); first += INVENTORY.perPage) {
    const chunk = listed.slice(first, first + INVENTORY.perPage);
    let svg = chunk.map((part, k) => inventoryCell(manual, part, k, first + k, scale)).join('');
    if (first + INVENTORY.perPage >= listed.length) svg += hardwareCells(manual, chunk.length);
    pages.push(svg);
  }
  return pages;
}

function commonInventoryScale(manual, parts) {
  const { cellW, cellH } = INVENTORY;
  return Math.min(...parts.map((i) => { const g = manual.groups[i]; return Math.min((cellW - 12) / (g.bx1 - g.bx0), (cellH - 18) / (g.by1 - g.by0)); }));
}

function inventoryCell(manual, part, cell, partNumber, commonScale) {
  const { columns, cellW, cellH } = INVENTORY;
  const x = 14 + (cell % columns) * (cellW + 5), y = 18 + Math.floor(cell / columns) * (cellH + 6);
  return `<rect x="${x}" y="${y}" width="${cellW}" height="${cellH}" rx="3" fill="none" stroke="#000" stroke-width="0.4"/>`
    + partAlone(manual, part, { x: x + 6, y: y + 5, w: cellW - 12, h: cellH - 18 }, commonScale)
    + svgText(x + 5, y + cellH - 4, `${manual.counts[part]}x`, 7)
    + svgText(x + cellW - 4, y + cellH - 4, String(FIRST_PART_NUMBER + partNumber * PART_NUMBER_STEP), 3.6, 400, 'end');
}

// One part on its own, centred in a box; never more than 1.8× the common inventory scale so sizes stay comparable.
function partAlone(manual, part, box, commonScale) {
  const g = manual.groups[part];
  const scale = Math.min(box.w / (g.bx1 - g.bx0), box.h / (g.by1 - g.by0), 3, commonScale * 1.8);
  const x = box.x + (box.w - (g.bx1 - g.bx0) * scale) / 2 - g.bx0 * scale, y = box.y + (box.h - (g.by1 - g.by0) * scale) / 2 - g.by0 * scale;
  return placedPart({ group: g, x, y, scale, highlight: manual.highlight });
}

function hardwareCells(manual, partCells) {
  const top = 18 + Math.ceil(partCells / INVENTORY.columns) * (INVENTORY.cellH + 6) + 4;
  return manual.hardware.map((item, k) => {
    const x = 14 + (k % 3) * 63, y = top + Math.floor(k / 3) * 34;
    return `<rect x="${x}" y="${y}" width="58" height="28" rx="3" fill="none" stroke="#000" stroke-width="0.4"/>` + hardwareGlyph(item.type, x + 5, y + 4, 1) + svgText(x + 30, y + 15, `${item.count}x`, 7) + svgText(x + 30, y + 23, item.size || '', 3.6, 400);
  }).join('');
}

// What is built so far (grey), the next parts arriving (black) with arrows, hardware and tool for this step.
const STEP_HARDWARE = { perRow: 3, maxRows: 2, w: 36, h: 30, right: 194 };

function stepPages(manual) {
  const built = [];
  return manual.steps.map((step, n) => {
    const fittings = (step.hardware || []).filter((item) => item && item.count).slice(0, STEP_HARDWARE.perRow * STEP_HARDWARE.maxRows);
    const rows = Math.ceil(fittings.length / STEP_HARDWARE.perRow);
    let svg = svgText(14, 34, n + 1, 26);
    fittings.forEach((item, k) => { svg += stepHardware(item, ...stepHardwareSlot(k)); });
    if (step.tool && step.tool !== 'none') svg += hardwareGlyph(step.tool, 52, 16, 1.1);
    const top = 54 + Math.max(0, rows - 1) * STEP_HARDWARE.h;
    const scene = { built: [...built], arriving: step.add, box: { x: 16, y: top + CALLOUT.r, w: 178, h: 274 - top - CALLOUT.r * 2 } };
    svg += drawScene(manual.groups, { ...scene, highlight: manual.highlight });
    if (step.callouts?.length) svg += callouts(step.callouts, sceneLayout(manual.groups, scene).fit);
    built.push(...step.add);
    return svg;
  });
}

// Fitting boxes fill the header from the right, three per row, at most two rows.
const stepHardwareSlot = (k) => [STEP_HARDWARE.right - ((k % STEP_HARDWARE.perRow) + 1) * STEP_HARDWARE.w, 14 + Math.floor(k / STEP_HARDWARE.perRow) * STEP_HARDWARE.h];
const stepHardware = (item, x, y) => `<rect x="${x}" y="${y}" width="32" height="26" rx="3" fill="none" stroke="#000" stroke-width="0.5"/>` + hardwareGlyph(item.type, x + 2, y + 3, 1) + svgText(x + 21, y + 18, `${item.count}x`, 5.5, 800, 'middle');

// Fitting magnifier: a circle with the fitting and its count, a thin line to where it goes (one per kind of fitting).
const CALLOUT = { r: 11, max: 3, distance: 26, page: { x0: 14, x1: 196, y0: 48, y1: 282 } };

function callouts(list, fit) {
  const seen = new Set();
  const chosen = list.filter((c) => { const key = c.items.map((i) => i.type).join(); if (seen.has(key)) return false; seen.add(key); return true; }).slice(0, CALLOUT.max);
  const centre = { x: 105, y: 170 };
  return chosen.map((c, k) => {
    const [px, py] = project(c.at);
    const at = { x: fit.x + px * fit.scale, y: fit.y + py * fit.scale };
    const away = Math.atan2(at.y - centre.y, at.x - centre.x) + (k - (chosen.length - 1) / 2) * 0.5;
    const bubble = clampToPage({ x: at.x + Math.cos(away) * CALLOUT.distance, y: at.y + Math.sin(away) * CALLOUT.distance });
    const item = c.items[0];
    return `<line x1="${at.x.toFixed(1)}" y1="${at.y.toFixed(1)}" x2="${bubble.x.toFixed(1)}" y2="${bubble.y.toFixed(1)}" stroke="#000" stroke-width="0.35"/>`
      + `<circle cx="${at.x.toFixed(1)}" cy="${at.y.toFixed(1)}" r="1.1" fill="#000"/>`
      + `<circle cx="${bubble.x.toFixed(1)}" cy="${bubble.y.toFixed(1)}" r="${CALLOUT.r}" fill="#fff" stroke="#000" stroke-width="0.6"/>`
      + hardwareGlyph(item.type, bubble.x - 6, bubble.y - 7, 0.75)
      + svgText(bubble.x + 3.5, bubble.y + 2, `${item.count}x`, 4.6, 800);
  }).join('');
}

const clampToPage = ({ x, y }) => ({
  x: Math.min(CALLOUT.page.x1 - CALLOUT.r, Math.max(CALLOUT.page.x0 + CALLOUT.r, x)),
  y: Math.min(CALLOUT.page.y1 - CALLOUT.r, Math.max(CALLOUT.page.y0 + CALLOUT.r, y)),
});

const CHECK_MARK = '<circle cx="105" cy="262" r="12" fill="none" stroke="#000" stroke-width="1.6"/><path d="M99 262l4.5 4.5L112 257" fill="none" stroke="#000" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';
const finishedPage = (manual) => wholePiece(manual, { x: 18, y: 40, w: 174, h: 200 }) + CHECK_MARK;
