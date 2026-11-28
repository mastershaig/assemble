// Wordless pictograms: hardware and tool glyphs (20×20 box), IKEA-style safety notes (26×26 box) and people.
const HARDWARE_GLYPHS = [
  [['screwdriver'], '<path d="M10 2v8" stroke-width="1.6"/><rect x="7" y="10" width="6" height="8" rx="2" fill="#000"/>'],
  [['screw', 'bolt'], '<path d="M5 3h10v3H5z" fill="#000"/><path d="M8 6v12l2 2 2-2V6"/><path d="M8 9l4 1M8 12l4 1M8 15l4 1"/>'],
  [['dowel'], '<rect x="7" y="2" width="6" height="16" rx="3"/><path d="M7 7h6M7 13h6"/>'],
  [['cam'], '<circle cx="10" cy="10" r="7"/><path d="M6 10h8"/>'],
  [['nail'], '<path d="M5 3h10"/><path d="M10 3v14l-1 2"/>'],
  [['bracket'], '<path d="M4 4v12h12"/><path d="M4 4h4v8h8v4"/>'],
  [['hinge'], '<rect x="3" y="4" width="6" height="12"/><rect x="11" y="4" width="6" height="12"/><path d="M10 4v12"/>'],
  [['glue'], '<path d="M7 7h6v11H7z"/><path d="M9 7V3h2v4"/>'],
  [['allen'], '<path d="M6 3v12h8" stroke-width="2.4"/>'],
  [['hammer'], '<path d="M4 4h10v4H4z" fill="#000"/><path d="M10 8v10" stroke-width="2"/>'],
];
const UNKNOWN_GLYPH = '<circle cx="10" cy="10" r="6"/>';

export function hardwareGlyph(type, x, y, scale = 1) {
  const name = String(type).toLowerCase();
  const match = HARDWARE_GLYPHS.find(([words]) => words.some((w) => name.includes(w)));
  return `<g transform="translate(${x} ${y}) scale(${scale})" fill="none" stroke="#000" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round">${match ? match[1] : UNKNOWN_GLYPH}</g>`;
}

export const personIcon = (x, y) => `<g transform="translate(${x} ${y})" fill="#000"><circle cx="6" cy="4" r="3.2"/><path d="M1.5 20v-8a4.5 4.5 0 0 1 9 0v8z"/></g>`;

const outlined = (x, y, body) => `<g transform="translate(${x + 3} ${y + 3})" fill="none" stroke="#000" stroke-width="1.1">${body}</g>`;

// Safety notes: work on a soft surface, two people, anchor to the wall, otherwise a warning triangle.
export function safetyNote(kind, x, y) {
  const note = String(kind).toLowerCase();
  const frame = `<rect x="${x}" y="${y}" width="26" height="26" rx="3" fill="none" stroke="#000" stroke-width="0.6"/>`;
  if (note.includes('soft')) return frame + `<g transform="translate(${x + 3} ${y + 6})"><path d="M0 14h20" stroke="#000" stroke-width="1.2"/><path d="M1 13c3-3 15-3 18 0" fill="none" stroke="#000" stroke-width="1"/><rect x="5" y="4" width="10" height="6" fill="#000"/></g>`;
  if (note.includes('two') || note.includes('people')) return frame + personIcon(x + 3, y + 3) + personIcon(x + 13, y + 3);
  if (note.includes('wall') || note.includes('anchor')) return frame + outlined(x, y, '<path d="M2 0v20"/><rect x="6" y="3" width="9" height="15"/><path d="M2 5h4M2 15h4"/>');
  return frame + outlined(x, y, '<path d="M10 2l9 16H1z"/><path d="M10 8v5M10 15v1"/>');
}
