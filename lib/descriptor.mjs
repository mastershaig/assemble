// One short line that describes a piece of furniture by its build: kind, type, size and the parameters that change
// how it goes together. Catalog products and photos are described the same way, so their embeddings can be compared.
const ARCHETYPES = ['shelf', 'drawers', 'table', 'bed', 'cabinet', 'seat', 'sofa'];
const PARAM_KEYS = {
  shelf: ['style', 'cols', 'rows', 'shelves', 'fixedShelf', 'back', 'plinth', 'wall', 'inserts'],
  drawers: ['cols', 'rows', 'knobs', 'plinth', 'castors'],
  table: ['legs', 'attach', 'shelf', 'round', 'drawers', 'leaves'],
  bed: ['type', 'mattressW', 'mattressL', 'headH', 'footH', 'drawer', 'under'],
  cabinet: ['fronts', 'doors', 'compartments', 'shelves', 'drawers', 'plinth', 'handles', 'wall', 'slides'],
  seat: ['kind', 'seat', 'stretchers', 'splay', 'arms'],
  sofa: ['seats', 'arms', 'legs', 'chaise', 'corner'],
};

export const isArchetype = (a) => ARCHETYPES.includes(a);

const word = (key, value) => (value === true ? key : value === false ? `no ${key}` : `${key} ${value}`);

export function descriptorOf(spec) {
  const params = spec[spec.archetype] || {};
  const listed = (PARAM_KEYS[spec.archetype] || []).filter((k) => params[k] !== undefined).map((k) => word(k, params[k]));
  const { w, h, d } = spec.size || {};
  const variant = spec.variant && !String(spec.variant).toLowerCase().startsWith(String(spec.category || '').toLowerCase()) ? spec.variant : '';
  const type = [spec.category, variant].filter(Boolean).join(', ') || spec.variant || '';
  return `${spec.archetype}; ${type}; ${Math.round(w)}x${Math.round(h)}x${Math.round(d)} cm${listed.length ? `; ${listed.join(', ')}` : ''}`;
}
