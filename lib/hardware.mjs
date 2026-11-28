// The fitting vocabulary shared by the planner's rules and the benchmark: free-text hardware names → canonical types.
export function canon(t) {
  t = String(t || '').toLowerCase();
  if (/allen|hex key/.test(t)) return 'allen key';
  if (/wrench|spanner/.test(t)) return 'wrench';
  if (/cam.*(bolt|screw|stud)|connecting bolt/.test(t)) return 'cam lock bolt';
  if (/cam/.test(t)) return 'cam lock';
  if (/wall/.test(t) && /bracket|fitting|anchor|strap|fixture/.test(t)) return 'wall bracket';
  if (/shelf (pin|support)|pin/.test(t)) return 'shelf pin';
  if (/dowel/.test(t)) return 'dowel';
  if (/nail/.test(t)) return 'nail';
  if (/washer/.test(t)) return 'washer';
  if (/nut/.test(t)) return 'nut';
  if (/bolt/.test(t)) return 'bolt';
  if (/screw/.test(t)) return 'screw';
  if (/bracket|angle|plate/.test(t)) return 'bracket';
  if (/clip/.test(t)) return 'clip';
  if (/foot|feet|glide|leveller|leveler/.test(t)) return 'foot';
  if (/hinge/.test(t)) return 'hinge';
  if (/caster|castor|wheel/.test(t)) return 'caster';
  if (/runner|rail|slide/.test(t)) return 'drawer runner';
  if (/plug|cap|cover/.test(t)) return 'plug';
  if (/knob|handle/.test(t)) return 'handle';
  return 'other';
}
const BAG_TOOLS = new Set(['allen key', 'wrench']); // ship in the bag, but they are tools
export const isFitting = (type) => type !== 'other' && !BAG_TOOLS.has(type);

const TOOL_PATTERNS = [[/allen|hex/, 'allen key'], [/screwdriver/, 'screwdriver'], [/hammer/, 'hammer'], [/drill/, 'drill'], [/wrench|spanner/, 'wrench']];

export function toolSet(tools, hardware) {
  const found = new Set();
  for (const tool of tools || []) if (canonTool(tool)) found.add(canonTool(tool));
  for (const h of hardware || []) if (BAG_TOOLS.has(canon(h.type))) found.add(canon(h.type));
  return found;
}


// One canonical tool name for a free-text tool ("Allen key 4 mm" → "allen key"), or null.
export function canonTool(tool) {
  const match = TOOL_PATTERNS.find(([pattern]) => pattern.test(String(tool).toLowerCase()));
  return match ? match[1] : null;
}

// Names copied from a knowledge base or a parts list can carry a count ("side panel x2"): keep the name clean.
export const stripCount = (name) => String(name).replace(/\s*[x×]\s*\d+\s*$/i, '').trim();
