// Benchmark step 1b: furniture from other brands, each with its product photo and official assembly PDF.
// One small adapter per brand; every adapter lists candidates (name, English type, product page) and resolves the
// photo and PDF from public pages only, slowly (about one request per second). Rows join products.json with a
// brand-prefixed slug, so the rest of the benchmark (truth, run, score) treats them uniformly.
// Copyrighted data goes to public/_eval/bench/ (git-ignored).
// Run: node --env-file=.env --import ./lib/doh.mjs scripts/bench/collect-brands.mjs [brand…]   (default: all)
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LIMITS, safeFetch } from './fetch-safe.mjs';

const DIR = join(import.meta.dirname, '..', '..', 'public', '_eval', 'bench');
const UA = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept-Language': 'en-US,en;q=0.8,de;q=0.6' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Only the brands' own sites and CDNs are fetched, and every body is read with a size cap (fetch-safe.mjs).
const HOSTS = ['jysk.de', '.jysk.de', '.jysk.com', 'www.ameriwoodhome.com', 'ameriwoodhome.com', 'cdn.shopify.com', '.dorelhome.com'];

// Network blips (DNS, 429, 5xx) are retried with a growing pause; 404s are not.
async function fetchRetrying(url, timeout, maxBytes) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await safeFetch(url, { hosts: HOSTS, maxBytes, headers: UA, timeout });
      if (res.ok) return res.bytes();
      if (res.status !== 429 && res.status < 500) throw Object.assign(new Error(`HTTP ${res.status} ${url}`), { final: true });
      throw new Error(`HTTP ${res.status} ${url}`);
    } catch (e) {
      if (e.final || attempt === 4) throw e;
      await sleep(5000 * attempt);
    }
  }
}
async function getText(url) {
  await sleep(1000);
  return (await fetchRetrying(url, 30000, LIMITS.html)).toString('utf8');
}
async function getBytes(url, maxBytes) {
  await sleep(600);
  return fetchRetrying(url, 60000, maxBytes);
}

// ---------- JYSK (jysk.de): product pages list their "Aufbauanleitung" PDF; categories come from the sitemap ----------
const JYSK_TYPES = {
  'esszimmer/esszimmerstuhle': 'Dining chair', 'wohnzimmer/couchtische-beistelltische': 'Coffee table', 'esszimmer/esstische': 'Dining table',
  'aufbewahrung/kleiderschranke': 'Wardrobe', 'aufbewahrung/bucherregale-und-raumteiler': 'Bookcase', 'aufbewahrung/kommoden': 'Chest of drawers',
  'esszimmer/sideboards': 'Sideboard', 'buro/schreibtische': 'Desk', 'aufbewahrung/wandregale': 'Wall shelf', 'wohnzimmer/tv-mobel': 'TV bench',
  'schlafzimmer/nachttische': 'Bedside table', 'aufbewahrung/schuhaufbewahrung': 'Shoe cabinet', 'schlafzimmer/betten/bettgestelle-lattenroste/bettgestelle': 'Bed frame',
  'esszimmer/konsolentische': 'Console table', 'garderobe/flurmobel/garderobenstander-schuhstander': 'Hallway shelf', 'badezimmer/badezimmermobel': 'Bathroom cabinet',
};
const PER_TYPE = 12; // products per brand and type
const CANDIDATES_PER_TYPE = 40; // product pages tried per type (many have no PDF)
const modelOf = (path) => path.split('/').pop().split('-').find((w, i) => i > 0 && w.length > 3 && !/^(regal|regale|schmal|breit|weiss|schwarz|eiche)$/.test(w)) || path.split('/').pop();

async function jyskCandidates() {
  const byType = new Map();
  for (const page of [1, 2, 3]) {
    const xml = await getText(`https://jysk.de/sitemap.xml?page=${page}`);
    for (const [, path] of xml.matchAll(/<loc>https:\/\/jysk\.de\/([^<]+)<\/loc>/g)) {
      const category = path.split('/').slice(0, -1).join('/');
      const type = JYSK_TYPES[category];
      if (!type) continue;
      if (!byType.has(type)) byType.set(type, []);
      byType.get(type).push(path);
    }
  }
  const out = [];
  for (const [type, paths] of byType) {
    const models = new Set();
    for (const path of paths) {
      const model = modelOf(path);
      if (models.has(model) || models.size >= CANDIDATES_PER_TYPE) continue;
      models.add(model);
      out.push({ brand: 'JYSK', type, name: model.toUpperCase(), url: `https://jysk.de/${path}` });
    }
  }
  return out;
}
async function jyskResolve(c) {
  const html = await getText(c.url);
  const pdf = (html.match(/https:\\?\/\\?\/cdn1\.jysk\.com\\?\/ttr\\?\/ai\\?\/\d+\.pdf/) || [])[0]?.replace(/\\\//g, '/');
  const img = (html.match(/og:image" content="([^"]+)"/) || [])[1];
  return pdf && img ? { pdf, img } : null;
}

// ---------- Ameriwood Home (Dorel Home, Shopify): products.json for the catalogue, product pages carry the PDF ----------
const AMERIWOOD_TYPES = {
  Beds: 'Bed frame', 'Bunk Beds': 'Bunk bed', 'Loft Beds': 'Loft bed', Daybeds: 'Daybed', 'Accent Cabinets': 'Cabinet', 'TV Stands': 'TV bench',
  Fireplaces: 'TV bench', 'Accent Tables': 'Side table', Desks: 'Desk', Dressers: 'Chest of drawers', Nightstands: 'Bedside table',
  Entryway: 'Hallway shelf', 'Dining Chairs and Stools': 'Dining chair',
};
async function ameriwoodCandidates() {
  const out = [];
  for (let page = 1; page <= 10; page++) {
    const { products = [] } = JSON.parse(await getText(`https://www.ameriwoodhome.com/products.json?limit=250&page=${page}`));
    if (!products.length) break;
    for (const p of products) {
      const type = AMERIWOOD_TYPES[p.product_type];
      if (type && p.images?.[0]?.src) out.push({ brand: 'Ameriwood', type, name: p.title.replace(/,.*$/, '').slice(0, 60), url: `https://www.ameriwoodhome.com/products/${p.handle}`, img: p.images[0].src });
    }
  }
  return out;
}
// A product page lists several Dorel documents: the assembly manual ("AI-…", "IM_…", "…MANUAL") and spec sheets
// ("Functional Drawing", "Line Art", "3 View"), which have nothing to assemble.
const SPEC_SHEET = /function|func_dwg|line art|3 view|drawing/i;
const ASSEMBLY_MANUAL = /[_ -](AI|IM)[-_ ]|manual/i;
const decoded = (url) => { try { return decodeURIComponent(url); } catch { return url; } };
async function ameriwoodResolve(c) {
  const html = await getText(c.url);
  const pdfs = [...new Set((html.match(/https:\\?\/\\?\/cdn\.dorelhome\.com\\?\/DorelHomeFiles\\?\/ProductDocuments\\?\/[^"\\]+?\.pdf/gi) || []).map((u) => u.replace(/\\\//g, '/')))];
  const manuals = pdfs.filter((u) => !SPEC_SHEET.test(decoded(u)));
  const pdf = manuals.find((u) => ASSEMBLY_MANUAL.test(decoded(u))) || manuals[0];
  return pdf ? { pdf, img: c.img } : null;
}

const ADAPTERS = {
  jysk: { brand: 'JYSK', candidates: jyskCandidates, resolve: jyskResolve },
  ameriwood: { brand: 'Ameriwood', candidates: ameriwoodCandidates, resolve: ameriwoodResolve },
};

async function collectBrand(key, products) {
  const { candidates, resolve } = ADAPTERS[key];
  const have = new Set(products.map((p) => p.slug));
  const pdfsSeen = new Set(products.map((p) => p.pdf));
  const perType = new Map();
  for (const p of products) if (p.brand === ADAPTERS[key].brand) perType.set(p.type, (perType.get(p.type) || 0) + 1);
  let added = 0;
  for (const c of await candidates()) {
    const slug = `${slugify(c.brand)}-${slugify(c.name)}-${slugify(c.url.split('/').pop()).slice(-24)}`;
    if (have.has(slug) || (perType.get(c.type) || 0) >= PER_TYPE) continue;
    try {
      const found = await resolve(c);
      if (!found || pdfsSeen.has(found.pdf)) continue;
      const [img, pdf] = await Promise.all([getBytes(found.img, LIMITS.image), getBytes(found.pdf, LIMITS.pdf)]);
      if (pdf.subarray(0, 4).toString() !== '%PDF') continue;
      await writeFile(join(DIR, `${slug}.jpg`), img);
      await writeFile(join(DIR, `${slug}.pdf`), pdf);
      products.push({ slug, brand: c.brand, name: c.name, type: c.type, query: c.type.toLowerCase(), url: c.url, pdf: found.pdf });
      have.add(slug); pdfsSeen.add(found.pdf); perType.set(c.type, (perType.get(c.type) || 0) + 1); added++;
      console.log(products.length, c.brand, c.type, '→', c.name);
      await writeFile(join(DIR, 'products.json'), JSON.stringify(products, null, 1));
    } catch (e) { console.log('skip', c.brand, c.name, e.message); }
  }
  return added;
}

await mkdir(DIR, { recursive: true });
let products = [];
try { products = JSON.parse(await readFile(join(DIR, 'products.json'), 'utf8')); } catch {}
for (const p of products) p.brand ||= 'IKEA';
const brands = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(ADAPTERS);
for (const key of brands) console.log(key, 'added', await collectBrand(key, products));
await writeFile(join(DIR, 'products.json'), JSON.stringify(products, null, 1));
console.log('products', products.length);
