// API routes. Each handler validates its input, then either returns a JSON-able value (sent as 200) or writes the
// response itself (audio, images). Model failures come back as 200 {error}, which the pages show to the user.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { drawWithF13, isF13Configured } from './f13.mjs';
import * as gradium from './gradium.mjs';
import { httpError } from './http.mjs';
import { buildModel3d, editManual, planAssembly } from './manual.mjs';
import { planPieces } from './pieces.mjs';
import { isResearchConfigured, researchProduct } from './research.mjs';
import { PUBLIC_ROOT } from './static.mjs';
import { lineArt, locateParts, planFromPhotos, planFromText } from './vision.mjs';
import { speak } from './voice.mjs';

const MAX_IMAGE_CHARS = 3_500_000;
const MAX_NOTES = 1500;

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
  ['POST /api/manual/model3d', model3dRoute],
  ['POST /api/manual/edit', editRoute],
  ['POST /api/voice/speak', speakRoute],
  ['POST /api/voice/listen', listenRoute],
  ['POST /api/examples', saveExampleRoute],
]);

async function drawRoute({ json }) {
  const { prompt, photo, image } = await json();
  ensure(isText(prompt, 2000) && (image === undefined || isDataImage(image)), 'bad request');
  if (!isF13Configured()) throw httpError(503, 'F13 is not configured');
  try {
    return { source: 'f13', ...(await drawWithF13(prompt, { image, photo: Boolean(photo) })) };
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
  const { image } = await json();
  ensure(isDataImage(image), 'Send a PNG, JPEG or WebP image');
  return orError(lineArt(image));
}

async function locateRoute({ json }) {
  const { image, parts } = await json();
  ensure(isText(image, MAX_IMAGE_CHARS) && isList(parts), 'bad locate');
  return orError(locateParts(image, names(parts, 14)));
}

async function assemblyRoute({ json }) {
  const j = await json();
  ensure(isText(j.object, 200) && isList(j.parts) && j.parts.length, 'bad assembly');
  const variant = Number.isInteger(j.variant) ? Math.min(99, Math.max(0, j.variant)) : 0;
  return orError(planAssembly(j.object, names(j.parts, 20), textOrNull(j.category, 80), variant, textOrEmpty(j.context, MAX_NOTES)));
}

async function piecesRoute({ json }) {
  const j = await json();
  ensure(isText(j.object, 200) && (j.image === undefined || isDataImage(j.image)), 'bad pieces request');
  return orError(planPieces({ object: j.object, category: textOrNull(j.category, 80), photo: j.image, notes: textOrEmpty(j.context, MAX_NOTES), research: textOrEmpty(j.research, 800) }));
}

async function model3dRoute({ json }) {
  const j = await json();
  ensure(isText(j.object, 200) && isList(j.parts) && j.parts.length, 'bad model request');
  const photo = isDataImage(j.image) ? j.image : null;
  return orError(buildModel3d(j.object, names(j.parts, 20), textOrNull(j.category, 80), photo));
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
  if (!wav) { res.writeHead(204); return res.end(); }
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
async function saveExampleRoute({ json }) {
  if (process.env.ALLOW_EXAMPLE_SAVE !== '1') throw httpError(404, 'not found');
  const j = await json();
  ensure(/^[a-z0-9-]{2,40}$/.test(j.slug || '') && j.manual && typeof j.thumb === 'string' && j.thumb.startsWith('data:image/jpeg;base64,'), 'bad example');
  const dir = join(PUBLIC_ROOT, 'examples');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `${j.slug}.json`), JSON.stringify(j.manual));
  const index = (await readExampleIndex(dir)).filter((x) => x.slug !== j.slug);
  index.push({ slug: j.slug, title: String(j.manual.title || '').slice(0, 40), label: String(j.label || '').slice(0, 80), kind: String(j.kind || '').slice(0, 20), thumb: j.thumb });
  await writeFile(join(dir, 'index.json'), JSON.stringify(index));
  return { ok: true, n: index.length };
}

const readExampleIndex = (dir) => readFile(join(dir, 'index.json'), 'utf8').then(JSON.parse, () => []);
