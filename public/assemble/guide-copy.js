// Words and small drawings for the step-by-step guide: tool names and workarounds, warning labels, icons.
export const TOOL_INFO = {
  allen: { name: 'Allen key', hint: 'The small L-shaped key', alt: "It comes in the box, usually in the bag with the screws." },
  screwdriver: { name: 'Phillips screwdriver', hint: 'Cross-shaped tip', alt: "A drill on its lowest setting works. Do the last turn by hand so the screw doesn't strip." },
  flathead: { name: 'Flat screwdriver', hint: 'Straight tip', alt: 'A coin works for turning the round metal locks.' },
  hammer: { name: 'Hammer', hint: 'For dowels and nails', alt: 'Wooden dowels go in with a firm push or a rubber mallet. Nails for the back panel need a hammer.' },
  drill: { name: 'Drill', hint: 'Only to fix it to the wall', alt: "Borrow one from a neighbour. You only need it to screw this to the wall so it can't tip over." },
  level: { name: 'Spirit level', hint: 'Handy, not essential', alt: 'A level app on your phone works just as well.' },
  tape: { name: 'Tape measure', hint: 'To check the corners are straight', alt: "A piece of string works. Measure corner to corner both ways: if they match, it's straight." },
  pencil: { name: 'Pencil', hint: 'For marking the wall', alt: 'Any pen will do.' },
  wrench: { name: 'Spanner', hint: 'Comes in the box', alt: 'Adjustable pliers work too.' },
  knife: { name: 'Box cutter', hint: 'To open the box', alt: "Scissors work. Only cut through the tape, so the panels don't get scratched." },
};

export const WARN_TEXT = {
  two: 'Two people', loose: "Don't tighten fully yet", hand: 'Tighten by hand only', wall: 'Fix it to the wall',
  square: 'Keep it square', floor: 'Protect the surface', face: 'Holes face inwards', tip: 'Tip-over risk',
};

export const BIG_WARNINGS = {
  two: ['Grab a second person', "It's heavy or awkward for one."],
  tip: ['This stops it tipping over', 'Kids climb. Always fix it to the wall.'],
  wall: ["You'll need to drill", "The screws and plugs for your wall aren't in the box."],
};

// Our hardware pictograms use these words; the plan's fitting kinds map onto them.
export const GLYPH_FOR_KIND = {
  dowel: 'dowel', camScrew: 'bolt', cam: 'cam lock', screw: 'screw', nail: 'nail', pin: 'shelf pin', legScrew: 'screw', bolt: 'bolt',
  plate: 'bracket', bracket: 'bracket', runner: 'bracket', knob: 'cam', handle: 'bracket', hinge: 'hinge', allen: 'allen', wrench: 'allen',
  angle: 'bracket', nut: 'bolt', washer: 'cam', foot: 'cam', glide: 'cam', cap: 'cam', strap: 'bracket',
};
export const GLYPH_FOR_TOOL = { allen: 'allen', screwdriver: 'screwdriver', flathead: 'screwdriver', hammer: 'hammer', drill: 'screwdriver', level: 'bracket', tape: 'bracket', pencil: 'nail', wrench: 'allen', knife: 'nail' };

const ICON_PATHS = {
  back: '<path d="M15 6l-6 6 6 6"/>', next: '<path d="M9 6l6 6-6 6"/>', replay: '<path d="M4 12a8 8 0 1 0 2.3-5.7"/><path d="M4 4v4h4"/>',
  pause: '<path d="M8 5v14M16 5v14"/>', play: '<path d="M7 5l12 7-12 7z"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  person: '<circle cx="12" cy="7" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>', people: '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20v-1a6 6 0 0 1 12 0v1M15 20v-1a4.5 4.5 0 0 1 6-4"/>',
  ruler: '<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>', box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>',
  wrench: '<path d="M14 6a4 4 0 0 0 5 5l-9 9-3-3 9-9a4 4 0 0 1-2-2z"/>', check: '<path d="M5 12l5 5 9-10"/>', sparkle: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2 2M16 16l2 2M18 6l-2 2M8 16l-2 2"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', rotate: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v4h-4"/>',
  grid: '<rect x="4" y="4" width="6" height="6"/><rect x="14" y="4" width="6" height="6"/><rect x="4" y="14" width="6" height="6"/><rect x="14" y="14" width="6" height="6"/>',
  home: '<path d="M4 11l8-7 8 7v9H4z"/>',
};

export const icon = (name, size = 20) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ''}</svg>`;

export function fmtMin(m) {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

// Panel sizes in the parts list: largest first, mm → cm.
export function dims(size) {
  const v = [...size].sort((a, b) => b - a).map((x) => Math.round(x / 10));
  return v[2] < 1 ? `${v[0]} × ${v[1]} cm` : `${v[0]} × ${v[1]} × ${Math.max(1, v[2])} cm`;
}
