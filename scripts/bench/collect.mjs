// Benchmark step 1: collect products (one per product name) with their product photo and official assembly PDF.
// Data is copyrighted, so it goes to public/_eval/bench/ (git-ignored); only derived metrics are committed.
// Run: node --env-file=.env --import ./lib/doh.mjs scripts/bench/collect.mjs [maxProducts]
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LIMITS, safeFetch } from './fetch-safe.mjs';

const DIR = join(import.meta.dirname, '..', '..', 'public', '_eval', 'bench');
const MAX = +process.argv[2] || 200;
const UA = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept-Language': 'en-US,en' };
const QUERIES = ['side table', 'coffee table', 'dining table', 'desk', 'bookcase', 'shelving unit', 'wall shelf', 'chest of drawers', 'nightstand', 'wardrobe', 'tv bench', 'sideboard', 'stool', 'bar stool', 'step stool', 'dining chair', 'bed frame', 'bunk bed', 'children bed', 'shoe cabinet', 'cabinet with doors', 'storage bench', 'coat rack', 'clothes rack', 'kitchen cart', 'bench', 'plant stand', 'laptop table', 'toy storage', 'bathroom cabinet', 'magazine rack', 'folding table', 'console table', 'drawer unit', 'shelf unit with doors',
  'glass-door cabinet', 'display cabinet', 'high cabinet', 'wall cabinet', 'open wardrobe', 'loft bed', 'daybed', 'trundle bed', 'crib', 'changing table',
  'gaming desk', 'standing desk', 'computer desk', 'extendable table', 'bar table', 'tray table', 'nesting tables', 'stackable chair', 'chair', 'armchair frame',
  'bench with storage', 'shoe rack', 'hallway shelf', 'wall-mounted cabinet', 'room divider', 'cube storage', 'storage unit', 'mobile pedestal', 'filing cabinet', 'media storage',
  'kitchen island', 'pantry cabinet', 'bathroom shelf', 'mirror cabinet', 'headboard', 'dresser', 'bedside table', 'vanity table', 'garden bench', 'outdoor table'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Product, image and PDF URLs come from the search API's answer, so only IKEA's own hosts are fetched, with size caps.
const HOSTS = ['sik.search.blue.cdtapps.com', 'www.ikea.com'];
const get = async (url, maxBytes, headers = UA) => {
  const res = await safeFetch(url, { hosts: HOSTS, maxBytes, headers, timeout: 60_000 });
  return { ok: res.ok, body: res.ok ? await res.bytes() : null };
};
async function search(q) {
  const r = await get(`https://sik.search.blue.cdtapps.com/us/en/search-result-page?q=${encodeURIComponent(q)}&size=12&types=PRODUCT`, LIMITS.json, { ...UA, Accept: 'application/json' });
  const d = JSON.parse(r.body?.toString('utf8') || '{}');
  return (d.searchResultPage?.products?.main?.items || []).map((i) => i.product).filter(Boolean)
    .map((p) => ({ name: p.name, type: p.typeName, url: p.pipUrl, img: p.mainImageUrl, id: p.id || p.itemNoGlobal, query: q }));
}
async function pdfOf(url) {
  const h = (await get(url, LIMITS.html)).body?.toString('utf8') || '';
  return (h.match(/https:\/\/www\.ikea\.com\/[a-z]{2}\/[a-z]{2}\/assembly_instructions\/[^"'\s]+?\.pdf/) || [])[0] || null;
}

await mkdir(DIR, { recursive: true });
let out = [];
try { out = JSON.parse(await readFile(join(DIR, 'products.json'), 'utf8')); } catch {}
for (const p of out) p.brand ||= 'IKEA';
const seen = new Set(out.map((p) => p.name));
for (const q of QUERIES) {
  if (out.length >= MAX) break;
  let items = [];
  try { items = await search(q); } catch (e) { console.log('search failed', q, e.message); continue; }
  let took = 0;
  for (const p of items) {
    if (out.length >= MAX || took >= 3) break;
    if (!p.url || !p.img || seen.has(p.name)) continue;
    try {
      const pdf = await pdfOf(p.url);
      if (!pdf) continue;
      const slug = `${p.name}-${p.id}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const referer = { ...UA, Referer: 'https://www.ikea.com/' };
      const [img, doc] = await Promise.all([get(`${p.img}?f=xl`, LIMITS.image, referer), get(pdf, LIMITS.pdf, referer)]);
      if (!img.ok || !doc.ok) continue;
      await writeFile(join(DIR, `${slug}.jpg`), img.body);
      await writeFile(join(DIR, `${slug}.pdf`), doc.body);
      out.push({ slug, brand: 'IKEA', name: p.name, type: p.type, query: q, url: p.url, pdf });
      seen.add(p.name); took++;
      console.log(out.length, q, '→', p.name, '·', p.type);
      await writeFile(join(DIR, 'products.json'), JSON.stringify(out, null, 1));
      await sleep(400);
    } catch (e) { console.log('skip', p.name, e.message); }
  }
}
console.log('collected', out.length);
