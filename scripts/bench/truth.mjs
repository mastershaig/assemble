// Benchmark step 2: ground truth from each official assembly manual. The parts-inventory page (the page with the most
// "Nx" counts in the PDF text) and the first pages (tools, warnings) are rendered and read by Gemini vision; the number
// of assembly steps comes from the step numbers in the PDF text.
// Run: node --env-file=.env --import ./lib/doh.mjs scripts/bench/truth.mjs [dir] [--only=slug1,slug2]
import { execFileSync } from 'node:child_process';
import { readFile, writeFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DIR = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : join(import.meta.dirname, '..', '..', 'public', '_eval', 'bench');
const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
export const TYPES = ['screw', 'dowel', 'cam lock', 'cam lock bolt', 'bolt', 'nut', 'washer', 'nail', 'wall bracket', 'bracket', 'clip', 'shelf pin', 'foot', 'glide', 'hinge', 'caster', 'drawer runner', 'handle', 'knob', 'allen key', 'wrench', 'plug', 'other'];

const text = (pdf, p) => execFileSync('pdftotext', ['-f', String(p), '-l', String(p), '-layout', pdf, '-'], { encoding: 'utf8' });
const pages = (pdf) => +execFileSync('pdfinfo', [pdf], { encoding: 'utf8' }).match(/Pages:\s+(\d+)/)[1];

// Steps: on each page after the inventory, the step numbers are the small integers standing alone (not the page number).
function countSteps(pdf, n, inv) {
  const found = new Set();
  for (let p = Math.max(1, inv + 1); p <= n; p++) {
    const ints = text(pdf, p).split('\n').map((l) => l.trim()).filter((l) => /^\d{1,2}$/.test(l)).map(Number).filter((k) => k !== p && k > 0 && k < 80);
    for (const k of ints) found.add(k);
  }
  let k = 0; while (found.has(k + 1)) k++;
  return k;
}

const PROMPT = `These images are pages of an IKEA assembly manual: the first pages (tools needed, warnings) and the parts inventory page.
Read them like an assembly expert and reply with JSON only:
{"hardware": [{"type": one of ${JSON.stringify(TYPES)}, "count": integer}],
 "tools": subset of ["screwdriver", "hammer", "drill", "allen key", "wrench", "none"] (tools the buyer must use; include "allen key" if one is supplied in the inventory),
 "wall_anchor": true if any picture shows fixing the furniture to the wall or warns about tipping over,
 "two_people": true if a picture shows two people assembling,
 "boards": number of large boards/panels/frames drawn in the inventory (0 if none are drawn)}
Use the counts printed under each item (e.g. "16x"). Combine identical types (two screw sizes → two entries of type "screw" are fine).`;

// Other brands: same JSON, but the parts list may be a text table ("A ×8 cam lock", "8 pcs") and pages are less uniform.
const BRAND_PROMPT = PROMPT.replace('pages of an IKEA assembly manual: the first pages (tools needed, warnings) and the parts inventory page', 'pages of a furniture assembly manual: the first pages (tools needed, warnings, parts and hardware lists)')
  .replace('Use the counts printed under each item (e.g. "16x").', 'Use the counts printed next to each hardware item (e.g. "16x", "x16", "16 pcs", "A ×16"). Count only hardware (fittings), not the wooden panels; ignore pages in other languages that repeat the same list.');
const STEPS_PROMPT = 'These are consecutive pages of an IKEA assembly manual, after the parts list. Each assembly step starts with a big bold step number (1, 2, 3...) in a page corner or panel. What is the highest step number shown? Reply with JSON only: {"steps": integer}';
const BRAND_STEPS_PROMPT = 'These are consecutive pages of a furniture assembly manual. Each assembly step is numbered (1, 2, 3... or "Step 1", often in a circle or box). What is the highest assembly step number shown? Reply with JSON only: {"steps": integer}';
// Inventory page: the page with the most hardware counts in its text.
const COUNT_IKEA = /(^|\s)\d+x(\s|$)/gm;
const COUNT_ANY = /(^|\s)(\d+\s?[x×]|[x×]\s?\d+|\d+\s?(pcs|pc|stk|st)\.?)(\s|$)/gim;

// Other brands spread warnings (tipping, two people) over the pages before the hardware table, so every page up to the one
// after it is read; scanned manuals without a text layer get their first eight pages.
const MAX_BRAND_PAGES = 12;
function brandPages(n, inventoryPage) {
  const last = Math.min(n, inventoryPage ? inventoryPage + 1 : 8, MAX_BRAND_PAGES);
  const pagesToRead = Array.from({ length: last }, (_, i) => i + 1);
  return inventoryPage > last ? [...pagesToRead, inventoryPage] : pagesToRead;
}

async function gemini(images, prompt = PROMPT) {
  const parts = [{ text: prompt }, ...images.map((b) => ({ inline_data: { mime_type: 'image/png', data: b.toString('base64') } }))];
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_VISION_MODEL || 'gemini-3.5-flash'}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0 } }), signal: AbortSignal.timeout(90000),
      });
      const d = await r.json();
      return JSON.parse(d.candidates[0].content.parts.map((p) => p.text).join(''));
    } catch (e) { if (i === 2) throw e; await new Promise((r) => setTimeout(r, 2000)); }
  }
}

// Other brands' manuals are often scans without a text layer, with many pages of multilingual warnings first: Gemini
// looks at small thumbnails of the first pages and names the page with the hardware (fittings) list.
const FINDER_PAGES = 24;
const FINDER_PROMPT = 'These are the first pages of a furniture assembly manual, in order, numbered from 1. Which page shows the hardware list: small fittings (screws, dowels, cam locks, bolts…) drawn with their counts (e.g. "x16", "16x", "A ×16")? Reply with JSON only: {"page": integer, 0 if none}';
async function findHardwarePage(pdf, n, tmp) {
  const thumbs = [];
  for (let p = 1; p <= Math.min(n, FINDER_PAGES); p++) { execFileSync('pdftoppm', ['-r', '24', '-f', String(p), '-l', String(p), '-png', '-singlefile', pdf, join(tmp, `f${p}`)]); thumbs.push(await readFile(join(tmp, `f${p}.png`))); }
  try { const { page } = await gemini(thumbs, FINDER_PROMPT); return +page > 0 && +page <= n ? +page : 0; } catch { return 0; }
}

export async function truthFor(pdf, { brand = 'IKEA' } = {}) {
  const isIkea = brand === 'IKEA';
  const n = pages(pdf);
  let inv = 0, best = 0;
  for (let p = 1; p <= Math.min(n, 20); p++) { const c = (text(pdf, p).match(isIkea ? COUNT_IKEA : COUNT_ANY) || []).length; if (c > best) { best = c; inv = p; } }
  const tmp = await mkdtemp(join(tmpdir(), 'bench-'));
  if (!isIkea) inv = (await findHardwarePage(pdf, n, tmp)) || (best >= 2 ? inv : 0);
  const want = isIkea ? [...new Set([1, 2, 3, inv].filter((p) => p >= 1 && p <= n))] : brandPages(n, inv);
  const imgs = [];
  for (const p of want) { execFileSync('pdftoppm', ['-r', '60', '-f', String(p), '-l', String(p), '-png', '-singlefile', pdf, join(tmp, `p${p}`)]); imgs.push(await readFile(join(tmp, `p${p}.png`))); }
  const g = await gemini(imgs, isIkea ? PROMPT : BRAND_PROMPT);
  // Step numbers are drawn as graphics, so count them on small thumbnails of the pages after the inventory.
  const thumbs = [];
  const firstStepPage = isIkea || inv ? inv + 1 : 2;
  for (let p = firstStepPage; p <= Math.min(n, firstStepPage + 31); p++) { execFileSync('pdftoppm', ['-r', '28', '-f', String(p), '-l', String(p), '-png', '-singlefile', pdf, join(tmp, `t${p}`)]); thumbs.push(await readFile(join(tmp, `t${p}.png`))); }
  let steps = countSteps(pdf, n, inv);
  if (thumbs.length) { try { const s2 = await gemini(thumbs, isIkea ? STEPS_PROMPT : BRAND_STEPS_PROMPT); if (+s2.steps > 0 && +s2.steps < 100) steps = +s2.steps; } catch {} }
  return { pages: n, inventoryPage: inv, steps, hardware: g.hardware || [], tools: g.tools || [], wall_anchor: !!g.wall_anchor, two_people: !!g.two_people, boards: +g.boards || 0 };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let list;
  try { list = JSON.parse(await readFile(join(DIR, 'products.json'), 'utf8')); } catch { list = []; }
  if (only.length) list = only.map((slug) => list.find((p) => p.slug === slug) || { slug });
  const out = {};
  try { Object.assign(out, JSON.parse(await readFile(join(DIR, 'truth.json'), 'utf8'))); } catch {}
  const todo = list.filter((p) => !out[p.slug] || only.length);
  let k = 0;
  const worker = async () => {
    while (todo.length) {
      const p = todo.shift();
      try { out[p.slug] = await truthFor(join(DIR, `${p.slug}.pdf`), { brand: p.brand || 'IKEA' }); console.log(++k, p.slug, JSON.stringify({ steps: out[p.slug].steps, hw: out[p.slug].hardware.map((h) => `${h.count}x ${h.type}`).join(', '), tools: out[p.slug].tools, anchor: out[p.slug].wall_anchor, two: out[p.slug].two_people })); }
      catch (e) { console.log('fail', p.slug, e.message); }
      await writeFile(join(DIR, 'truth.json'), JSON.stringify(out, null, 1));
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  console.log('truth for', Object.keys(out).length);
}
