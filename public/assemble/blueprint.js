// The 3D engine's line-art colours, recoloured for Assemble's blueprint look: paper boards with navy edges and
// signal-yellow fittings. The engine exports its colours as shared objects that materials copy when they are made,
// so this runs once, before the first stage is created.
const NAVY = '#0e2340', NAVY_SOFT = '#8d99ab', PAPER = '#fbfaf6', SIGNAL = '#ffcf1a';
let applied = false;

export function applyBlueprintColors({ INK, INK_OLD, TINT_NEW, FACE }) {
  if (applied) return;
  applied = true;
  INK.set(NAVY);
  INK_OLD.set(NAVY_SOFT);
  TINT_NEW.set('#fff1b8');
  for (const key of ['board', 'fiber', 'wood', 'soft']) FACE[key].set(PAPER);
  FACE.metal.set('#eef1f5');
  FACE.glass.set('#e6eef6');
  FACE.hwMetal.set(SIGNAL);
  FACE.hwWood.set('#ffdf6e');
  FACE.hwPlastic.set('#fff3c2');
  FACE.wall.set('#f1f0ec');
}
