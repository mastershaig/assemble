// One-off: describe every catalog product by its build and embed the descriptions, so a photo or a sentence can find
// the products that are built most like it. Output: lib/vendor/catalog-index.json.
// Run: node --env-file=.env --import ./lib/doh.mjs scripts/build-catalog-index.mjs
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PRODUCTS, toSpec } from '../lib/vendor/planner.mjs';
import { descriptorOf, isArchetype } from '../lib/descriptor.mjs';
import { embedTexts, EMBED_MODEL, EMBED_DIMENSIONS } from '../lib/embed.mjs';

const entries = PRODUCTS.map((product) => ({ slug: product.slug, spec: toSpec(product) })).filter(({ spec }) => isArchetype(spec.archetype));
const descriptors = entries.map(({ spec }) => descriptorOf(spec));
const started = Date.now();
const vectors = await embedTexts(descriptors);
const round = (v) => v.map((x) => Math.round(x * 1e4) / 1e4);
const index = { model: EMBED_MODEL, dimensions: EMBED_DIMENSIONS, items: entries.map(({ slug, spec }, k) => ({ slug, archetype: spec.archetype, d: descriptors[k], v: round(vectors[k]) })) };
await writeFile(join(import.meta.dirname, '..', 'lib', 'vendor', 'catalog-index.json'), JSON.stringify(index));
console.log(`indexed ${index.items.length} products in ${Math.round((Date.now() - started) / 1000)}s; example: ${descriptors[0]}`);
