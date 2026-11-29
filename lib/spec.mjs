// From a photo (or words) to a buildable product spec, for any furniture, not just catalog products:
// describe it the way the catalog is described, find the catalog products built most like it (embedding similarity),
// let Gemini adapt the closest one to what it sees, and check the result by actually building the plan.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cached, hashOf } from './cache.mjs';
import { askGemini, imagePart } from './gemini.mjs';
import { KB_VERSION } from './kb.mjs';
import { referenceLine } from './research.mjs';
import { descriptorOf, isArchetype } from './descriptor.mjs';
import { embedTexts, cosine } from './embed.mjs';
import { planPieces } from './pieces.mjs';
import { customSpecFromPieces } from './custom-spec.mjs';
import { PRODUCTS, toSpec, buildPlan, parseSpec, searchCatalog } from './vendor/planner.mjs';

const CANDIDATES = 8;
const SHOWN = 3;
const SAME_KIND_BOOST = 0.05;
const SIZE_TOLERANCE = 0.6; // an adapted spec may differ from the estimated size by at most 60% per dimension

const DESCRIBE = `You look at furniture (a photo, or a description) and describe how it is BUILT, for matching against a catalog of flat-pack products.
Describe only the main piece of furniture; ignore everything else in the photo (plants, pots, decor, other furniture, the room).
If the main thing is not furniture a buyer assembles (a vehicle, an animal, a person, food, electronics, a toy, a building, something imaginary), reply {"furniture": false} and nothing else.
Reply with JSON only: {"archetype": "shelf" | "drawers" | "table" | "bed" | "cabinet" | "seat" | "sofa" | "other",
 "category": "what it is, like 'Shelving unit', 'Chest of drawers', 'Bedside table', 'Dining chair', 'Wardrobe'",
 "variant": "a short plain description, like 'Cube shelf, 4 x 4' or 'Chest of 3 drawers'",
 "size": {"w": 0, "h": 0, "d": 0},  // outer size in centimetres, estimated from proportions and typical sizes (beds: d = length)
 "params": {}}                       // only what you can see, using these keys for the archetype:
// shelf: style ("grid" for cube shelving, "bookcase" for sides with shelves), cols, rows, shelves, back, plinth, wall
// drawers: cols (1 or 2), rows, knobs ("none" | "knob" | "bar"), plinth, castors
// table: legs ("square" | "round"), attach ("screw" | "plate" | "apron"), shelf, round, drawers
// bed: type ("cot" | "bunk" | "loft" | "daybed" or omit), mattressW, mattressL, headH, footH
// cabinet: fronts ("doors" | "tilt" | "sliding"), doors, compartments, shelves, drawers, plinth, handles, wall
// seat: kind ("stool" | "chair" | "bench"), seat ("round" | "square"), stretchers, splay, arms
// sofa: seats, arms ("wide" | "slim" | "none"), legs ("round" | "block")
Rules: wardrobes, sideboards and cabinets with doors are "cabinet"; desks and benches without doors are "table"; nightstands with drawers are "drawers"; anything that is not furniture you assemble is "other".`;

const ADAPT = `You plan an assembly guide for a piece of furniture. You get what the person shows or says, and up to 8 real catalog products that are built in a similar way (their specs as JSON).
Pick the candidate whose construction is closest and ADAPT it: keep its archetype and structure, change size and parameters to match what you see (number of drawers, doors, shelves, cols and rows, legs, plinth, handles, back).
Reply with JSON only, in exactly the candidates' spec shape: {"chosen": "slug of the candidate you adapted", "name": "...", "variant": "...", "category": "...", "archetype": "...", "size": {"w": 0, "h": 0, "d": 0}, "minutes": 0, "people": 1, "difficulty": 2, "material": "...", "<archetype>": { ...its params }, "tips": {}, "watchOut": []}
name: a short plain English name for what it is (e.g. \"Corner sofa with chaise\"), never a brand or model name. Size in centimetres. Never use em dashes or en dashes.`;

let catalogIndex = null;
async function loadIndex() {
  catalogIndex ??= JSON.parse(await readFile(join(import.meta.dirname, 'vendor', 'catalog-index.json'), 'utf8'));
  return catalogIndex;
}

const bySlug = new Map(PRODUCTS.map((product) => [product.slug, product]));
const catalogSpec = (slug) => (bySlug.has(slug) ? toSpec(bySlug.get(slug)) : null);

// ---------- describe, retrieve, adapt ----------

async function describe({ photo, extras = [], text = '', notes = '' }) {
  const ask = [text && `Description: ${text}`, notes && `Notes from the person (trust these): ${notes}`].filter(Boolean).join('\n') || 'Describe the furniture in the photo.';
  const images = photo ? [photo, ...extras].map(imagePart) : [];
  const reply = await askGemini(DESCRIBE, [{ text: ask }, ...images], { temperature: 0.1 });
  if (reply.furniture === false) return { furniture: false };
  if (!isArchetype(reply.archetype)) return null;
  const size = { w: +reply.size?.w || 60, h: +reply.size?.h || 60, d: +reply.size?.d || 40 };
  return { archetype: reply.archetype, category: reply.category || '', variant: reply.variant || '', size, [reply.archetype]: reply.params || {} };
}

const embedQuery = (descriptor) => cached('embed', descriptor, async () => ({ v: (await embedTexts([descriptor]))[0] }));

async function similarProducts(described, nameHint = '') {
  const descriptor = descriptorOf(described);
  const [{ v }, index] = await Promise.all([embedQuery(descriptor), loadIndex()]);
  const scored = index.items.map((item) => ({ slug: item.slug, score: cosine(v, item.v) + (item.archetype === described.archetype ? SAME_KIND_BOOST : 0) }));
  const top = scored.sort((a, b) => b.score - a.score).slice(0, CANDIDATES);
  // A name the photo or the person gave is a tie-breaker: its best catalog hit joins the candidates.
  const named = nameHint ? searchCatalog(nameHint, 1).find((hit) => hit.score >= 60) : null;
  if (named && !top.some((t) => t.slug === named.entry.slug)) top[top.length - 1] = { slug: named.entry.slug, score: top[top.length - 1].score };
  return { descriptor, top };
}

async function adapt({ photo, extras = [], text, notes, research, nameHint, candidates, repair }) {
  const specs = candidates.map((c) => ({ slug: c.slug, ...catalogSpec(c.slug) }));
  const ask = [
    text && `The person says: ${text}`, nameHint && `The product may be: ${nameHint}`, notes && `Notes from the person (trust these): ${notes}`,
    referenceLine(research).trim(), `Candidates:\n${JSON.stringify(specs.map(compactSpec))}`,
    repair && `Your previous answer did not build: ${repair}. Fix it and reply with the full JSON again.`,
  ].filter(Boolean).join('\n\n');
  const images = photo ? [photo, ...extras].map(imagePart) : [];
  const reply = await askGemini(ADAPT, [{ text: ask }, ...images], { temperature: 0.2 });
  const merged = withCandidateParams(reply, specs);
  const spec = restoreParams(parseSpec(merged), merged);
  return spec ? { spec: { ...spec, source: 'scan', ...(reply.brand ? { brand: String(reply.brand).slice(0, 40) } : {}) }, chosen: reply.chosen } : { spec: null, chosen: reply.chosen };
}

// parseSpec validates only the core parameters of each archetype and drops the rest (a chaise longue, depth, plinth
// height…); the builder understands them, so they come back after validation (buildPlan checks the result).
function restoreParams(spec, merged) {
  if (!spec) return spec;
  const key = spec.archetype;
  return typeof merged[key] === 'object' ? { ...spec, [key]: { ...merged[key], ...spec[key] } } : spec;
}

// The adapted spec starts from the chosen candidate's parameters: what Gemini leaves out (a chaise longue, a plinth)
// stays as in the proven product, what it states wins.
function withCandidateParams(reply, specs) {
  const base = specs.find((c) => c.slug === reply?.chosen);
  const key = reply?.archetype;
  if (!base || !key || base.archetype !== key || typeof base[key] !== 'object') return reply;
  const stated = Object.fromEntries(Object.entries(reply[key] || {}).filter(([, value]) => value !== null && value !== undefined && value !== ''));
  return { ...reply, [key]: { ...base[key], ...stated } };
}

const compactSpec = ({ slug, name, variant, category, archetype, size, minutes, people, difficulty, material, ...rest }) => ({ slug, name, variant, category, archetype, size, minutes, people, difficulty, material, [archetype]: rest[archetype] });

// ---------- validation ----------

function buildProblem(spec, estimate) {
  try {
    const plan = buildPlan(spec);
    if (!plan.parts.length || !plan.steps.length) return 'the plan has no parts or no steps';
  } catch (error) {
    return `building the plan failed: ${String(error.message).slice(0, 200)}`;
  }
  if (estimate) for (const k of ['w', 'h', 'd']) if (Math.abs(spec.size[k] - estimate[k]) > estimate[k] * SIZE_TOLERANCE) return `size ${k}=${spec.size[k]} cm is far from the estimated ${estimate[k]} cm`;
  return null;
}

// The next candidate as it is, scaled to the estimated size.
function scaledCandidate(slug, size, name) {
  const spec = catalogSpec(slug);
  return spec && { ...spec, size: { ...size }, name: name || spec.name, source: 'scan' };
}

const shown = (top) => top.slice(0, SHOWN).map((t) => ({ slug: t.slug, name: bySlug.get(t.slug)?.name, variant: catalogSpec(t.slug)?.variant, score: Math.round(t.score * 1000) / 1000 }));

async function resolve({ described, photo, extras, text, notes, research, nameHint, loadPieces }) {
  if (described?.furniture === false) return { spec: null, via: 'none', similar: [] }; // a car or a cat keeps its F13 manual
  if (!described) return customFallback(loadPieces, nameHint);
  const { top } = await similarProducts(described, nameHint);
  let attempt = await adapt({ photo, extras, text, notes, research, nameHint, candidates: top });
  let problem = attempt.spec ? buildProblem(attempt.spec, described.size) : 'the reply was not a valid spec';
  if (problem) {
    attempt = await adapt({ photo, extras, text, notes, research, nameHint, candidates: top, repair: problem });
    problem = attempt.spec ? buildProblem(attempt.spec, described.size) : 'the reply was not a valid spec';
  }
  if (!problem) return { spec: attempt.spec, via: 'similar', chosen: attempt.chosen || null, similar: shown(top) };
  for (const candidate of top) {
    const spec = scaledCandidate(candidate.slug, described.size, attempt.spec?.name);
    if (spec && !buildProblem(spec, null)) return { spec, via: 'similar', chosen: candidate.slug, similar: shown(top) };
  }
  return customFallback(loadPieces, nameHint, shown(top));
}

// Our own pieces and joinery, when no catalog product can be adapted.
async function customFallback(loadPieces, name, similar = []) {
  const pieces = loadPieces ? await loadPieces().catch(() => null) : null;
  const spec = pieces ? customSpecFromPieces({ name, pieces }) : null;
  return spec ? { spec, via: 'custom', chosen: null, similar } : null;
}

// ---------- entry points ----------

export function specFromPhoto({ photo, extras = [], notes = '', research = '', plan = {} }) {
  const key = { kb: KB_VERSION, h: hashOf([photo, ...extras].join('|')), notes, research };
  return cached('spec', key, async () => {
    const described = await describe({ photo, extras, notes });
    const nameHint = plan.product && plan.product !== 'null' ? plan.product : '';
    const loadPieces = plan.object ? async () => (await planPieces({ object: plan.object, category: plan.category, photo, notes, research })).pieces : null;
    return (await resolve({ described, photo, extras, notes, research, nameHint, loadPieces })) || { spec: null, via: 'none', similar: [] };
  });
}

export function specFromWords(text) {
  return cached('guide', { kb: KB_VERSION, text }, async () => {
    const described = await describe({ text });
    return (await resolve({ described, text, nameHint: text })) || { spec: null, via: 'none', similar: [] };
  });
}
