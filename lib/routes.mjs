// API routes. Each handler validates its input, then either returns a JSON-able value (sent as 200) or writes the
// response itself (audio, images). Model failures come back as 200 {error}, which the pages show to the user.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { drawWithF13, isF13Configured } from './f13.mjs';
import * as gradium from './gradium.mjs';
import { httpError } from './http.mjs';
import { buildModel3d, editManual, planAssembly } from './manual.mjs';
import { planPieces } from './pieces.mjs';
import { customSpecFromPieces } from './custom-spec.mjs';
import { specFromPhoto, specFromWords } from './spec.mjs';
import { adaptSpec } from './adapt.mjs';
import { isResearchConfigured, researchProduct } from './research.mjs';
import { isLocalCall } from './session.mjs';
import { PUBLIC_ROOT } from './static.mjs';
import { MANUALS, storeFile } from './cache.mjs';
import { manualProblem } from '../public/assemble/manual-check.js';
import { lineArt, locateParts, planFromPhotos, planFromText } from './vision.mjs';
import { speak } from './voice.mjs';

const MAX_IMAGE_CHARS = 3_500_000;
const MAX_NOTES = 1500;
const MAX_THUMB_CHARS = 400_000; // a 420x594 JPEG cover
const MAX_EXAMPLES = 100;

export const isText = (s, max) => typeof s === 'string' && s.length > 0 && s.length <= max;
export const isDataImage = (s, max = MAX_IMAGE_CHARS) => isText(s, max) && /^data:image\/(png|jpeg|webp);base64,/.test(s);
const isList = (a) => Array.isArray(a);
const textOrEmpty = (s, max) => (typeof s === 'string' ? s.slice(0, max) : '');
const textOrNull = (s, max) => (typeof s === 'string' ? s.slice(0, max) : null);
const names = (a, max) => a.map(String).slice(0, max);
const orError = (promise) => promise.catch((e) => ({ error: e.message }));
const ensure = (ok, message) => { if (!ok) throw httpError(400, message); };

export const ROUTES = new Map([
  ['POST /api/f13/draw', drawRoute],
  ['POST /api/vision/plan', planRoute],
  ['POST /api/vision/describe', describeRoute],
  ['POST /api/vision/lineart', lineArtRoute],
  ['POST /api/vision/locate', locateRoute],
  ['POST /api/research', researchRoute],
  ['POST /api/manual/assembly', assemblyRoute],
  ['POST /api/manual/pieces', piecesRoute],
  ['POST /api/manual/spec', specRoute],
  ['POST /api/manual/custom-spec', customSpecRoute],
  ['POST /api/guide', guideRoute],
  ['POST /api/manual/adapt', adaptRoute],
  ['POST /api/manual/model3d', model3dRoute],
  ['POST /api/manual/edit', editRoute],
  ['POST /api/voice/speak', speakRoute],
  ['POST /api/voice/listen', listenRoute],
  ['POST /api/examples', saveExampleRoute],
  ['POST /api/manuals', saveManualRoute],
  ['GET /api/manuals', loadManualRoute],
]);

// Routes that call a paid provider (F13, Gemini, Gradium, Tavily): server.mjs applies the hourly quotas and the
// deployment-wide provider budget to these.
export const PAID_ROUTES = new Set([...ROUTES.keys()].filter((key) => !['POST /api/manual/custom-spec', 'POST /api/examples', 'POST /api/manuals', 'GET /api/manuals'].includes(key)));

async function drawRoute({ json }) {
  const { prompt, photo, image, reuse } = await json();
  ensure(isText(prompt, 2000) && (image === undefined || isDataImage(image)), 'bad request');
  if (!isF13Configured()) throw httpError(503, 'F13 is not configured');
  try {
    return { source: 'f13', ...(await drawWithF13(prompt, { image, photo: Boolean(photo), reuse: Boolean(reuse) })) };
  } catch (e) {
    throw Object.assign(httpError(e.status === 422 ? 422 : 502, e.message), { apiCode: e.code });
  }
}

async function planRoute({ json }) {
  const { description } = await json();
  ensure(isText(description, 1500), 'Describe the furniture');
  return orError(planFromText(description.trim()));
}

async function researchRoute({ json }) {
  const { subject } = await json();
  ensure(isText(subject, 200), 'Name the product to look up');
  if (!isResearchConfigured()) return { summary: '', sources: [] };
  return orError(researchProduct(subject.trim()));
}

async function describeRoute({ json }) {
  const j = await json();
  ensure(isDataImage(j.image), 'Send a PNG, JPEG or WebP image');
  const extras = isList(j.extras) ? j.extras.filter((u) => isDataImage(u)).slice(0, 5) : [];
  return orError(planFromPhotos(j.image, extras, textOrEmpty(j.context, MAX_NOTES)));
}

async function lineArtRoute({ json }) {
  const { image, general } = await json();
  ensure(isDataImage(image), 'Send a PNG, JPEG or WebP image');
  return orError(lineArt(image, { general: general === true }));
}

async function locateRoute({ json }) {
  const { image, parts, general } = await json();
  ensure(isText(image, MAX_IMAGE_CHARS) && isList(parts), 'bad locate');
  return orError(locateParts(image, names(parts, 14), { general: general === true }));
}

async function assemblyRoute({ json }) {
  const j = await json();
  ensure(isText(j.object, 200) && isList(j.parts) && j.parts.length, 'bad assembly');
  const variant = Number.isInteger(j.variant) ? Math.min(99, Math.max(0, j.variant)) : 0;
  return orError(planAssembly(j.object, names(j.parts, 20), textOrNull(j.category, 80), variant, textOrEmpty(j.context, MAX_NOTES), { general: j.general === true, research: textOrEmpty(j.research, 800) }));
}

const COUNTED = ['doors', 'drawers', 'shelves', 'legs'];
const visibleCounts = (c) => (c && typeof c === 'object' ? Object.fromEntries(COUNTED.filter((k) => Number.isInteger(c[k]) && c[k] >= 0 && c[k] <= 50).map((k) => [k, c[k]])) : null);

async function piecesRoute({ json }) {
  const j = await json();
  ensure(isText(j.object, 200) && (j.image === undefined || isDataImage(j.image)), 'bad pieces request');
  return orError(planPieces({ object: j.object, category: textOrNull(j.category, 80), photo: j.image, notes: textOrEmpty(j.context, MAX_NOTES), research: textOrEmpty(j.research, 800), counts: visibleCounts(j.counts) }));
}

const planSummary = (plan) => (plan && typeof plan === 'object' ? { object: textOrEmpty(plan.object, 200), product: textOrEmpty(plan.product, 120), category: textOrNull(plan.category, 80) } : {});

const isNumbers = (v, n) => isList(v) && v.length >= n && v.length <= 3 && v.every((x) => Number.isFinite(x) && Math.abs(x) < 1e4);
const isPiece = (p) => p && isText(p.part, 60) && isNumbers(p.size, 2) && isNumbers(p.pos, 3) && (p.rot === undefined || isNumbers(p.rot, 3)) && (p.shape === undefined || ['box', 'cylinder'].includes(p.shape));

// The guide built from the pieces read off the photo (our joinery order and fittings): no model call, so it is instant.
async function customSpecRoute({ json }) {
  const { name, pieces, type } = await json();
  ensure(isText(name, 80) && isList(pieces) && pieces.length >= 3 && pieces.length <= 40 && pieces.every(isPiece), 'bad custom spec request');
  const spec = customSpecFromPieces({ name, pieces, type: textOrNull(type, 80) });
  return spec ? { spec, via: 'custom' } : { spec: null, via: 'none' };
}

async function specRoute({ json }) {
  const j = await json();
  ensure(isDataImage(j.image), 'Send a PNG, JPEG or WebP image');
  const extras = isList(j.extras) ? j.extras.filter((u) => isDataImage(u)).slice(0, 5) : [];
  return orError(specFromPhoto({ photo: j.image, extras, notes: textOrEmpty(j.context, MAX_NOTES), research: textOrEmpty(j.research, 800), plan: planSummary(j.plan) }));
}

async function guideRoute({ json }) {
  const { q } = await json();
  ensure(isText(q, 600), 'Describe the furniture');
  return orError(specFromWords(q.trim()));
}

const MAX_SPEC_CHARS = 400 * 1024;

// The guide's chat: a request changes the product spec (checked to build) or gets an answer.
async function adaptRoute({ json }) {
  const { spec, request, photos } = await json();
  ensure(spec && typeof spec === 'object' && !Array.isArray(spec) && JSON.stringify(spec).length <= MAX_SPEC_CHARS && isText(request, 500), 'bad change request');
  const images = isList(photos) ? photos.filter((p) => isDataImage(p, 1_500_000)).slice(0, 3) : [];
  return orError(adaptSpec(spec, request.trim(), images));
}

async function model3dRoute({ json }) {
  const j = await json();
  ensure(isText(j.object, 200) && isList(j.parts) && j.parts.length, 'bad model request');
  const photo = isDataImage(j.image) ? j.image : null;
  return orError(buildModel3d(j.object, names(j.parts, 20), textOrNull(j.category, 80), photo, { general: j.general === true }));
}

async function editRoute({ json }) {
  const { manual, request } = await json();
  ensure(manual && typeof manual === 'object' && isText(request, 500) && JSON.stringify(manual).length <= 20000, 'bad edit');
  return orError(editManual(manual, request));
}

async function speakRoute({ json, res }) {
  const { text } = await json();
  ensure(typeof text === 'string' && text.length <= 2000, 'bad text');
  const wav = await speak(text).catch(() => null);
  if (!wav) { res.writeHead(204); res.end(); return; }
  res.writeHead(200, { 'Content-Type': 'audio/wav' });
  res.end(wav);
}

// Body: 16-bit mono PCM at 24 kHz.
async function listenRoute({ body }) {
  try {
    return { text: await gradium.transcribe(await body()) };
  } catch (e) {
    throw httpError(502, e.message);
  }
}

// Dev only (ALLOW_EXAMPLE_SAVE=1): save a finished manual as an instant example in public/examples/.
// Every generated guide is kept under an id made from its content, so a refresh or a shared link opens it again.
const MANUAL_ID = /^[a-f0-9]{12}$/;

async function saveManualRoute({ json }) {
  const { manual } = await json();
  const text = JSON.stringify(manual ?? null);
  const problem = manualProblem(manual, text);
  ensure(!problem, `bad manual: ${problem}`);
  const id = createHash('sha1').update(text).digest('hex').slice(0, 12);
  await storeFile(MANUALS, `${id}.json`, text); // the folder keeps a file and byte budget
  return { id };
}

async function loadManualRoute({ url }) {
  const id = url.searchParams.get('id') || '';
  ensure(MANUAL_ID.test(id), 'bad id');
  try { return JSON.parse(await readFile(join(MANUALS, `${id}.json`), 'utf8')); } catch { throw httpError(404, 'No such guide'); }
}

async function saveExampleRoute({ req, json }) {
  if (process.env.ALLOW_EXAMPLE_SAVE !== '1' || !isLocalCall(req)) throw httpError(404, 'not found'); // dev machine only
  const j = await json();
  ensure(/^[a-z0-9-]{2,40}$/.test(j.slug || '') && !manualProblem(j.manual) && isText(j.thumb, MAX_THUMB_CHARS) && j.thumb.startsWith('data:image/jpeg;base64,'), 'bad example');
  const dir = join(PUBLIC_ROOT, 'examples');
  const index = (await readExampleIndex(dir)).filter((x) => x.slug !== j.slug);
  ensure(index.length < MAX_EXAMPLES, 'too many examples'); // the home page loads the whole list
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `${j.slug}.json`), JSON.stringify(j.manual));
  index.push({ slug: j.slug, title: String(j.manual.title || '').slice(0, 40), label: String(j.label || '').slice(0, 80), kind: String(j.kind || '').slice(0, 20), thumb: j.thumb });
  await writeFile(join(dir, 'index.json'), JSON.stringify(index));
  return { ok: true, n: index.length };
}

const readExampleIndex = (dir) => readFile(join(dir, 'index.json'), 'utf8').then(JSON.parse, () => []);
