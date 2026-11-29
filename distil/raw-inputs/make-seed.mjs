// Builds the proposed seed test set: realistic edit requests on real example manuals, labelled by the current
// production model (Gemini via /api/manual/edit) as a REFERENCE only. Not uploaded until the user approves.
import { readFile, writeFile } from 'node:fs/promises';
import { manualSummary } from '../../public/assemble/manual-edits.js';
const load = async (slug) => JSON.parse(await readFile(`public/examples/${slug}.json`, 'utf8'));
const REQUESTS = {
  'side-table': ['Merge steps 1 and 2', 'make it a two-person job', 'Use the allen key, no screwdriver', 'call it LILLBORD', 'the drawer should go in last', 'how many screws do I need?', 'step 2 caption: attach the legs firmly', 'uh can you swap step one and two', 'add wall anchoring'],
  'bookcase': ['Split the busiest step', 'it comes with 16 dowels and 8 cam locks, not screws', 'make the doors glass instead of wood', 'remove the plinth base', 'Give it a new name', 'zwei Personen bitte', 'put the shelves in step 3', 'only 2 shelves, not 3', 'add a note: anchor to the wall'],
  'bookshelf': ['merge everything into one step', 'make the back panel come first', 'use 12 nails for the back panel in its step', 'what tools are needed?', 'rename to BOKSTOD and make it a one person job', 'make it taller with 5 shelves', 'the top panel needs 4 cam locks', 'tools: hammer and screwdriver'],
};
const rows = [];
for (const [slug, requests] of Object.entries(REQUESTS)) {
  const ex = await load(slug);
  const summary = manualSummary({ ...ex, plan: ex.plan });
  for (const request of requests) {
    const r = await fetch('http://localhost:5173/api/manual/edit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ manual: summary, request }) });
    const out = await r.json();
    rows.push({ slug, request, manual: summary, gemini: out });
    console.log(slug, '|', request, '→', JSON.stringify(out.edits), '|', out.reply);
  }
}
await writeFile('distil/raw-inputs/seed-gemini-reference.json', JSON.stringify(rows, null, 1));
