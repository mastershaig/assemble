// FIG.1: invention description → planned parts, prior art from Google Patents (found with Tavily, drawings compared by
// Gemini vision), and the drawing-related text of a patent application (brief description, reference numerals).
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const DIR = join(import.meta.dirname, '..', 'cache', 'patent');
// Furniture knowledge base: real assembly patterns per furniture type (some verified against IKEA manuals).
// KB_PATH lets the benchmark compare knowledge-base versions; the cache keys include the KB's hash.
const KB_TEXT = await readFile(process.env.KB_PATH || join(import.meta.dirname, 'furniture-kb.json'), 'utf8');
const KB = JSON.parse(KB_TEXT);
const KB_V = createHash('sha1').update(KB_TEXT).digest('hex').slice(0, 8);
const kbBrief = KB.types.map((t) => `- ${t.type} (like ${t.examples[0]}): ${t.pieces.length ? `pieces ${t.pieces.join(', ')}; ` : ''}hardware ${t.hardware.map((h) => `${h.count}x ${h.type}`).join(', ')}; tools ${t.tools.join(', ')}; notes ${t.notes.join(', ')}${t.typicalSteps ? `; real manuals use about ${t.typicalSteps} steps` : ''}`).join('\n');
const kbEntry = (type) => { const k = String(type || '').toLowerCase().replace(/\s*\(.*$/, '').trim(); return k ? KB.types.find((t) => t.type.toLowerCase() === k) || KB.types.find((t) => k.startsWith(t.type.toLowerCase()) || t.type.toLowerCase().startsWith(k)) : undefined; };
export const kbTypes = () => KB.types.map((t) => ({ type: t.type, example: t.examples[0] }));
async function cached(kind, key, fn) {
  const file = join(DIR, `${kind}-${createHash('sha1').update(JSON.stringify(key)).digest('hex').slice(0, 20)}.json`);
  try { return JSON.parse(await readFile(file, 'utf8')); } catch {}
  const out = await fn();
  await mkdir(DIR, { recursive: true }).catch(() => {});
  await writeFile(file, JSON.stringify(out)).catch(() => {});
  return out;
}

async function gemini(system, parts, { json = true, temperature = 0.2, model } = {}) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY missing');
  const m = model || process.env.GEMINI_MODEL || 'gemini-3.5-flash';
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig: { ...(json && { responseMimeType: 'application/json' }), temperature } }),
        signal: AbortSignal.timeout(90_000),
      });
      const d = await res.json();
      const text = d.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
      if (!text) throw new Error(d.error?.message || 'Gemini gave no answer');
      return json ? JSON.parse(text) : text;
    } catch (e) { if (i >= 2) throw e; await new Promise((r) => setTimeout(r, 1200 * (i + 1))); }
  }
}

// 1. Plan: what the figure must show, named the way a patent names parts, and how to search for prior art.
const PLAN = `You are a patent drafter. From an inventor's description, plan the patent figures.
Reply with JSON only: {"title": "short formal title, e.g. 'Beverage Container Having a Flip-Top Lid'",
 "object": "the physical object in 3-8 plain words (for the illustrator)",
 "parts": ["5 to 10 physical parts that should appear as separate pieces, short noun phrases, outer parts first"],
 "query": "a Google Patents style search query, 4-8 keywords, for the closest prior art"}`;
export function plan(description) {
  return cached('plan', description, () => gemini(PLAN, [{ text: description }]));
}

// Outbound fetches only ever go to Google Patents pages and Google's patent image host (no SSRF via search results or
// client-supplied items), over HTTPS, without following redirects to other hosts.
const IMG_HOST = 'patentimages.storage.googleapis.com';
const isPatentUrl = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && x.hostname === 'patents.google.com' && !x.port && !x.username && /^\/patent\/[A-Z]{2}[A-Z0-9]+(\/[a-z]{2})?\/?$/.test(x.pathname); } catch { return false; } };
const isPatentImg = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && x.hostname === IMG_HOST && !x.port && !x.username && /\.(png|jpe?g)$/i.test(x.pathname); } catch { return false; } };
// Follows at most 3 redirects, and only while every hop passes the same allowlist check.
async function safeFetch(u, allowed, opts = {}) {
  for (let hop = 0; hop < 4; hop++) {
    if (!allowed(u)) throw new Error('host not allowed');
    const r = await fetch(u, { ...opts, redirect: 'manual', signal: AbortSignal.timeout(15000) });
    if (r.status < 300 || r.status >= 400) return r;
    u = new URL(r.headers.get('location') || '', u).href;
  }
  throw new Error('too many redirects');
}
const IMG_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };
async function fetchImage(u) {
  if (!isPatentImg(u)) throw new Error('host not allowed');
  const r = await safeFetch(u, isPatentImg);
  if (!r.ok) throw new Error(`image ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > 8 * 1024 * 1024) throw new Error('image too large');
  return { type: IMG_TYPES[u.split('.').pop().toLowerCase()], buf };
}

// 2. Prior art: Tavily finds Google Patents pages; we read each page for its number, title, abstract and first drawing.
async function patentPage(url) {
  if (!isPatentUrl(url)) throw new Error('not a Google Patents page');
  const res = await safeFetch(url, isPatentUrl, { headers: { 'User-Agent': 'Mozilla/5.0 FIG1-hackathon' } });
  const html = await res.text();
  const ent = (t) => t && t.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const meta = (n) => ent(html.match(new RegExp(`<meta[^>]+(?:name|property)="${n}"[^>]+content="([^"]*)"`, 'i'))?.[1]);
  const img = html.match(/https:\/\/patentimages\.storage\.googleapis\.com\/[^"'\s]+?\.(?:png|jpg)/i)?.[0];
  const number = url.match(/patent\/([A-Z]{2}\w+?)(?:\/|$)/)?.[1];
  const date = meta('DC.date') || html.match(/"(\d{4}-\d{2}-\d{2})"/)?.[1];
  const title = (meta('DC.title') || meta('og:title') || '').replace(/\s+-\s+Google Patents$/, '').trim();
  const abstract = (meta('DC.description') || meta('description') || '').replace(/\s+/g, ' ').trim();
  return { url, number, title, date, abstract: abstract.slice(0, 700), img };
}
export function priorArt(query) {
  return cached('prior', query, async () => {
    const key = process.env.TAVILY_API_KEY;
    if (!key) return [];
    const r = await fetch('https://api.tavily.com/search', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, include_domains: ['patents.google.com'], max_results: 8, search_depth: 'advanced' }),
      signal: AbortSignal.timeout(20000),
    });
    const d = await r.json();
    const urls = [...new Set((d.results || []).map((x) => x.url).filter((u) => typeof u === 'string' && isPatentUrl(u)).map((u) => u.replace(/\/[a-z]{2}$/, '/en').replace(/(patent\/[A-Z0-9]+)$/, '$1/en')))].slice(0, 5);
    const pages = await Promise.all(urls.map((u) => patentPage(u).catch(() => null)));
    return pages.filter((p) => p && p.title && p.img);
  });
}

// 3. Visual comparison: our figure next to each prior-art drawing; Gemini judges overlap like an examiner would.
const COMPARE = `You are a patent examiner doing a quick visual prior-art check. Image 1 is the NEW invention's figure; the
following images are drawings from existing patents (in the order listed). Compare structure and parts, not drawing style.
Reply with JSON only: {"items": [{"number": "...", "similarity": 0-100, "shared": ["parts or features both have"], "different": ["what the new invention has that this one lacks, or vice versa"]}],
 "summary": "2 sentences: how crowded this space looks and which features of the new invention seem most distinctive"}`;
export function compare(figPng, title, parts, items) {
  // Cached per invention and prior-art set, so a demo shows the same verdict every time.
  return cached('compare', { title, parts, n: items.map((i) => i.number) }, () => compareOnce(figPng, title, parts, items));
}
async function compareOnce(figPng, title, parts, items) {
  const imgs = await Promise.all(items.slice(0, 4).map(async (it) => {
    try { const { buf, type } = await fetchImage(String(it?.img || '')); return { it: { number: String(it.number || '').slice(0, 40), title: String(it.title || '').slice(0, 300), abstract: String(it.abstract || '').slice(0, 700) }, data: buf.toString('base64'), mime: type }; } catch { return null; }
  }));
  const ok = imgs.filter(Boolean);
  const parts2 = [{ text: `New invention: ${title}. Its parts: ${parts.join(', ')}.\nExisting patents in order: ${ok.map((x, i) => `${i + 2}. ${x.it.number}: ${x.it.title}. ${x.it.abstract.slice(0, 300)}`).join('\n')}` },
    { inline_data: { mime_type: 'image/png', data: figPng.split(',')[1] } }, ...ok.map((x) => ({ inline_data: { mime_type: x.mime, data: x.data } }))];
  return gemini(COMPARE, parts2, { model: process.env.GEMINI_VISION_MODEL || 'gemini-3.5-flash' });
}

// 4. The text that goes with the drawings.
const SPEC = `You draft the drawing-related sections of a US patent application. Use formal patent style.
Reply with JSON only: {"brief": ["FIG. 1 is ...", "FIG. 2 is ..."], "numerals": [{"n": 10, "name": "..."}],
 "detailed": "one paragraph of 'Detailed Description' that walks through FIG. 1 and FIG. 2 citing every reference numeral, e.g. 'The container 10 includes a body 12 ...'"}`;
export function spec(title, figures, parts) {
  return cached('spec', { title, figures, parts }, () => gemini(SPEC, [{ text: `Title: ${title}\nFigures: ${figures.join('; ')}\nReference numerals: ${parts.map((p) => `${p.n} ${p.name}`).join(', ')}` }]));
}

// Only Google's patent image host may be proxied (the page's CSP keeps images same-origin).
// The content type is set from the file extension (png/jpg), never copied from upstream.
export async function image(u) {
  return fetchImage(u);
}

// ---------- Photo mode ----------
const img64 = (dataUrl) => ({ mime: dataUrl.slice(5, dataUrl.indexOf(';')) || 'image/jpeg', data: dataUrl.split(',')[1] });
const hashOf = (s) => createHash('sha1').update(s).digest('hex').slice(0, 20);

// 1. What is in the photo: a plan like the description mode's, plus a description F13 can draw from.
const PHOTO_PLAN = `You are a patent drafter looking at a photo or sketch of an inventor's object.
Reply with JSON only: {"title": "short formal patent title", "object": "the object in 3-8 plain words",
 "parts": ["5 to 10 visible physical parts as short noun phrases, outer/biggest first"],
 "description": "2-3 sentences describing the object's shape, parts and how they connect, for an illustrator who cannot see the photo",
 "query": "a Google Patents style search query, 4-8 keywords, for the closest prior art"}`;
export function photoPlan(dataUrl, mode = 'patent', extras = [], context = '') {
  const ask = mode === 'manual'
    ? 'This is a product that is assembled by the buyer. For "parts", list ONLY the separate physical pieces that come in the box (panels, legs, shelves, seat, frames, drawers, doors, handles); never surfaces, holes, edges, bends, compartments or features of a piece. Identical pieces get one name (e.g. "leg", not four names).'
    : 'Plan the patent figures for this object.';
  const kb = mode === 'manual' ? `\n\nKnown furniture types and how they are really built (use the closest one to name the pieces the way manufacturers do):\n${kbBrief}\nAlso add to your JSON: "category": the closest type name exactly as listed, or "other".` : '';
  // Extra photos (other angles, the parts laid out, the box label) and the seller's notes give the planner more context.
  const more = extras.length ? `\n\nThe first image is the main photo; the ${extras.length} other image(s) show the same product from other angles, its parts or its packaging. Use all of them.` : '';
  const notes = context ? `\n\nNotes from the person making the manual (trust these over guesses): ${context}` : '';
  const key = mode === 'manual' ? `${KB_V}-${hashOf([dataUrl, ...extras].join('|') + context)}` : hashOf(dataUrl);
  return cached(mode === 'manual' ? 'photoplan-manual2' : 'photoplan', key, () => {
    const imgs = [dataUrl, ...extras].map((u) => { const i = img64(u); return { inline_data: { mime_type: i.mime, data: i.data } }; });
    return gemini(PHOTO_PLAN, [{ text: ask + kb + more + notes }, ...imgs]);
  });
}

// 2. Patent line art from the photo (Gemini image editing): same object, same view, black lines on white.
const LINE_STYLES = {
  patent: 'Redraw this exact object as a formal patent drawing (USPTO style): crisp uniform black ink outlines on a pure white background, the same viewpoint, proportions and parts as the photo, every visible edge drawn, no shading, no grey, no color, no texture, no background, no text, no labels, no numbers. Centered with white margin.',
  manual: 'Redraw this exact object as an IKEA-style assembly instruction illustration: simple clean uniform black outlines on a pure white background, a 3/4 isometric view of the whole object, every separate piece (panels, legs, shelves, drawers, doors, handles) clearly outlined so it reads as its own part, no shading, no grey, no color, no texture, no background, no floor, no text, no numbers. Centered with white margin.',
};
export function lineArt(dataUrl, style = 'patent') {
  return cached('lineart', style === 'patent' ? hashOf(dataUrl) : `${style}-${hashOf(dataUrl)}`, async () => {
    const i = img64(dataUrl);
    const prompt = LINE_STYLES[style] || LINE_STYLES.patent;
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image'}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: i.mime, data: i.data } }] }], generationConfig: { responseModalities: ['IMAGE'] } }),
        signal: AbortSignal.timeout(120_000),
      });
      const d = await res.json();
      const part = d.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
      if (part) return { image: `data:${part.inlineData.mimeType || 'image/png'};base64,${part.inlineData.data}` };
      if (attempt === 2) throw new Error(d.error?.message || 'Gemini gave no line art');
    }
  });
}

// 3. Where each part is in the line art (for reference numerals and the exploded view).
const LOCATE = `You are labeling a patent drawing. For each listed part, find it in the image.
Reply with JSON only: {"parts": [{"name": "as given", "box": [ymin, xmin, ymax, xmax], "point": [y, x]}]}
Coordinates are integers 0-1000 relative to the image. "point" is a spot ON the part's lines where a reference lead line should touch.
Leave out parts you cannot see.`;
export function locate(dataUrl, parts) {
  return cached('locate', { h: hashOf(dataUrl), parts }, () => { const i = img64(dataUrl); return gemini(LOCATE, [{ text: `Parts: ${parts.join(', ')}` }, { inline_data: { mime_type: i.mime, data: i.data } }]); });
}

// ---------- Assemble: the order of assembly, the inventory and the hardware ----------
const ASSEMBLY = `You write wordless IKEA-style assembly instructions. You get an object and the names of the parts that appear in its drawing.
Plan a realistic assembly sequence a person can follow, using ONLY those part names (exactly as given).
Reply with JSON only: {"title": "a short product-style name, 1-2 words, like IKEA names (invented, Scandinavian-sounding)",
 "inventory": [{"part": "exact part name", "count": 1}],
 "hardware": [{"type": "screw|dowel|cam lock|cam lock bolt|bolt|nut|washer|nail|plug|shelf pin|clip|foot|glide|caster|hinge|drawer runner|bracket|wall bracket|allen key|wrench|glue", "count": 8, "size": "e.g. 4x30 mm"}],
 "tools": ["allen key|screwdriver|hammer|none"],
 "steps": [{"add": ["exact part names placed in this step"], "hardware": [{"type": "...", "count": 4}], "tool": "allen key|screwdriver|hammer|none", "say": "one clear instruction sentence for a video caption, max 18 words, e.g. 'Screw the four legs into the corners of the tabletop by hand.'"}],
 "people": 1, "notes": ["soft surface" | "two people" | "anchor to wall" | "check stability" — only those that apply]}
The first step starts from the biggest base part. Every part name appears in exactly one step (a part may be split over several steps only by listing it once). Use as many steps as a real manual for this product would: simple pieces 1-3 (a table with screw-in legs is ONE step), flat-pack cabinets, shelves and beds typically 8-25 because each sub-assembly (fitting dowels, cam locks, joining one panel, back panel, doors, drawers, wall anchoring) gets its own step.
If a listed name is not a separate piece (a surface, holes, an edge, a bend, a compartment), put it in the same step as the piece it belongs to and give it count 0 in the inventory.
IKEA-style manuals list every small fitting in the inventory: include feet or glides, shelf pins, plugs, washers, clips and the supplied allen key whenever this kind of product uses them.
Hardware must be realistic and follow how flat-pack furniture is really joined: panel furniture (cabinets, bookcases, drawer units, wardrobes, beds, panel desks) uses dowels + cam lock bolts + cam locks, plus screws, and nails or clips for thin back panels; tubular metal furniture uses bolts with nuts and washers; furniture standing on the floor usually gets plastic feet or glides; visible screw holes get plugs; tall units get wall brackets. Screw-in legs use double-ended screws (type "screw") and no tools. Do not add hardware a product of this kind would not use.
Large or tall furniture (shelves, wardrobes, bookcases taller than a table) gets "anchor to wall" and "two people"; anything assembled upside down or with a fragile top gets "soft surface".`;
export function assembly(object, parts, category, variant = 0, context = '') {
  const hit = kbEntry(category);
  const ref = hit
    ? `\n\nThis is a "${hit.type}", like ${hit.examples.slice(0, 4).join(' / ')}. How such furniture is really assembled (follow this pattern, adapted to the parts given):${hit.pieces.length ? `\npieces: ${hit.pieces.join(', ')}` : ''}\nhardware: ${hit.hardware.map((h) => `${h.count}x ${h.type}`).join(', ')}\ntools: ${hit.tools.join(', ') || 'none'}${hit.steps.length ? `\nsteps: ${hit.steps.map((x, k) => `${k + 1}. ${x}`).join(' ')}` : ''}${hit.typicalSteps ? `\nReal manuals for this type use about ${hit.typicalSteps} numbered steps: use a similar number (split sub-assemblies into their own steps).` : ''}\nnotes: ${hit.notes.join(', ') || 'none'}`
    : `\n\nReference: how common furniture types are really assembled (pick the closest pattern):\n${kbBrief}`;
  return cached('assembly3', { object, parts, category, kb: KB_V, ...(variant ? { variant } : {}), ...(context ? { context } : {}) }, async () => ({ ...(await gemini(ASSEMBLY, [{ text: `Object: ${object}\nParts in the drawing: ${parts.join(', ')}${ref}${context ? `\n\nNotes from the person making the manual (follow them; they override the pattern above): ${context}` : ''}${variant ? `\n(Alternative take #${variant}: plan it differently where sensible.)` : ''}` }], { temperature: variant ? 0.8 : 0.3 })), category: hit?.type || null, like: hit?.examples[0] || null }));
}

// ---------- Assemble: a simple 3D reconstruction (boxes and cylinders, centimetres) for the 360° view ----------
const MODEL3D = `You reconstruct a piece of furniture as simple 3D primitives for an assembly animation.
Units: centimetres. Axes: x to the right, y up, z toward the viewer. The floor is y = 0 and the object is centred on x = 0, z = 0.
Use realistic dimensions for this kind of furniture. Every repeated piece is its own primitive (four legs = four entries with the same "part").
Reply with JSON only: {"parts": [{"part": "exact name from the given list", "shape": "box" | "cylinder", "size": [w, h, d] for a box or [radius, height] for a cylinder (height along y before rotation), "pos": [x, y, z] (centre), "rot": [rx, ry, rz] in degrees, "color": "#rrggbb"}]}
Panels and boards are thin boxes (1.5 to 2 cm). Tubular legs are cylinders (radius 1 to 2 cm). Every listed part must appear at least once; nothing else.`;
export function model3d(object, parts, category, dataUrl) {
  const hit = kbEntry(category);
  return cached('model3d', { object, parts, category, h: dataUrl ? hashOf(dataUrl) : null }, () => {
    const msg = [{ text: `Object: ${object}${hit ? ` (a ${hit.type}, like ${hit.examples[0]}; typical pieces: ${hit.pieces.join(', ')})` : ''}\nParts (use exactly these names): ${parts.join(', ')}${dataUrl ? '\nMatch the proportions in the photo.' : ''}` }];
    if (dataUrl) { const i = img64(dataUrl); msg.push({ inline_data: { mime_type: i.mime, data: i.data } }); }
    return gemini(MODEL3D, msg, { temperature: 0.2 });
  });
}

// ---------- Assemble: edit a manual by chat or voice ----------
const EDIT_MANUAL = `You edit a wordless assembly manual from a short request (typed or spoken). You get the manual as JSON.
Reply with JSON only: {"reply": "one friendly sentence saying what you changed", "edits": [ ... ]}. Possible edits:
{"type":"title","value":"NEWNAME"} · {"type":"say","step":1,"value":"new caption"} · {"type":"move","part":"exact part name","step":2}
{"type":"merge","step":2} (merge step 2 into step 1) · {"type":"split","step":2} (split step 2: each part its own step)
{"type":"swap","a":1,"b":2} (swap the order of two steps) · {"type":"count","part":"exact part name","value":4}
{"type":"hardware","value":[{"type":"screw","count":8,"size":"4x30 mm"}]} (whole list) · {"type":"step_hardware","step":2,"value":[{"type":"screw","count":4}]}
{"type":"tools","value":["allen key"]} · {"type":"notes","value":["two people"]} · {"type":"people","value":2}
{"type":"redraw","description":"a full new description of the object for the illustrator"} (only if the request changes what the object looks like or adds/removes pieces)
Steps are numbered from 1. Use exact part names from the manual. If the request is a question, answer it in "reply" with no edits.`;
export function editManual(manual, request) {
  return gemini(EDIT_MANUAL, [{ text: `Manual: ${JSON.stringify(manual)}\nRequest: ${request}` }], { temperature: 0.2 });
}
