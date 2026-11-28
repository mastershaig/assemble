// Benchmark dashboard: reads /bench/results.json (metrics only) and draws the summary, bars and tables with DOM nodes.
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids.filter((k) => k != null)); return e; };
const pct = (v) => `${Math.round(v * 100)}%`;
const METRICS = [['overall', 'Overall score'], ['types', 'Hardware types (F1)'], ['counts', 'Hardware counts'], ['tools', 'Tools (F1)'], ['anchor', 'Wall anchoring'], ['steps', 'Number of steps']];

const results = await fetch('/bench/results.json').then((r) => r.json());
const runKeys = Object.keys(results.runs), latestKey = runKeys[runKeys.length - 1];
const baseline = results.runs.v1.test.summary, latest = results.runs[latestKey].test.summary;
const brands = results.brands?.length ? results.brands.join(', ') : 'IKEA';
$('lead').textContent = `We took ${results.products} products (${brands}) across ${results.types} product types, read each official assembly manual (parts inventory, tools, safety pictures, number of steps), and compared it with the manual Assemble generates from the product photo alone. Half of the products (train) were used to improve Assemble; the other half (test, ${latest.n} products in the comparison) was never used to fit anything, so the scores below measure how it does on products it has not seen.`;
const card = (big, label, delta) => el('div', { className: 'card' }, el('b', { textContent: big }), el('span', { textContent: label }), delta ? el('div', {}, el('em', { textContent: delta })) : null);
const deltaVsV1 = (k) => `${latest[k] >= baseline[k] ? '+' : ''}${Math.round((latest[k] - baseline[k]) * 100)} pts vs v1 (${latest.n} unseen products)`;
$('cards').append(
  card(pct(latest.overall), 'overall score on unseen products, photo only', deltaVsV1('overall')),
  card(pct(latest.steps), 'step-count match', deltaVsV1('steps')),
  card(pct(latest.types), 'fitting types found (F1)', deltaVsV1('types')),
  card(pct(latest.anchor), 'wall anchoring right', deltaVsV1('anchor')),
  ...(results.notes ? [card(pct(results.notes.test.summary.overall), "with the seller's fittings list in the notes", `steps ${pct(results.notes.test.summary.steps)} · tools ${pct(results.notes.test.summary.tools)}`)] : []),
  card(String(results.products), `manuals benchmarked (${results.types} types)`, results.latestAll ? `${pct(results.latestAll.test.summary.overall)} overall on all ${results.latestAll.test.summary.n} test products` : null),
);
const COLORS = ['#c3cad5', '#9aa7b8', '#6f8fbf', 'var(--accent)'];
const NOTES_COLOR = '#15803d';
const series = [...runKeys.map((k, i) => ({ label: results.runs[k].label, color: COLORS[i] || 'var(--accent)', summary: results.runs[k].test.summary })), ...(results.notes ? [{ label: results.notes.label, color: NOTES_COLOR, summary: results.notes.test.summary }] : [])];
$('legend').replaceChildren(...series.map((s) => el('span', {}, el('i', { style: `background:${s.color}` }), s.label)));
for (const [k, label] of METRICS) {
  const height = 16 / series.length;
  const track = el('div', { className: 'track multi' }, ...series.map((s, i) => el('i', { style: `width:${s.summary[k] * 100}%; top:${i * height}px; height:${height}px; background:${s.color}` })));
  $('bars').append(el('div', { className: 'bar' }, el('span', { textContent: label }), track, el('span', { textContent: series.map((s) => pct(s.summary[k])).join(' → ') })));
}
// Scores per product type (test half, latest run, every product).
const latestTestRows = (results.latestAll || results.runs[latestKey]).test.rows, byType = new Map();
for (const r of latestTestRows) { const k = r.type; if (!byType.has(k)) byType.set(k, []); byType.get(k).push(r); }
const head = (cols) => el('tr', {}, ...cols.map((c) => el('th', { textContent: c })));
$('bytype').append(head(['Product type', 'n', 'Overall', 'Types', 'Counts', 'Tools', 'Anchor', 'Steps']));
for (const [k, list] of [...byType].sort((a, b) => b[1].length - a[1].length)) {
  const mean = (x) => list.reduce((a, r) => a + r[x], 0) / list.length;
  $('bytype').append(el('tr', {}, el('td', { textContent: k }), el('td', { className: 'n', textContent: list.length }), ...['overall', 'types', 'counts', 'tools', 'anchor', 'steps'].map((x) => el('td', { className: 'n', textContent: pct(mean(x)) }))));
}
// Every product, switchable between runs and halves.
const tables = {
  ...Object.fromEntries(runKeys.flatMap((k) => [[`${k}-test`, { label: `${k} · test (unseen)`, rows: results.runs[k].test.rows }], [`${k}-train`, { label: `${k} · train`, rows: results.runs[k].train.rows }]])),
  ...(results.latestAll ? { all: { label: `${latestKey} · every test product`, rows: results.latestAll.test.rows } } : {}),
  ...(results.notes ? { notes: { label: `${latestKey} + seller notes · test`, rows: results.notes.testAll.rows } } : {}),
};
let view = results.latestAll ? 'all' : `${latestKey}-test`;
function drawRows() {
  const { rows } = tables[view];
  $('rows').replaceChildren(head(['Product', 'Brand', 'Type', 'Matched type', 'Overall', 'Types', 'Counts', 'Tools', 'Anchor', 'Steps (ours / manual)']), ...rows.sort((a, b) => b.overall - a.overall).map((r) => el('tr', {}, el('td', { textContent: r.name }), el('td', { textContent: r.brand || 'IKEA' }), el('td', { textContent: r.type }), el('td', {}, el('span', { className: 'pill', textContent: r.category || '—' })), ...['overall', 'types', 'counts', 'tools'].map((x) => el('td', { className: 'n', textContent: pct(r[x]) })), el('td', { className: 'n', textContent: r.anchor ? '✓' : '✗' }), el('td', { className: 'n', textContent: `${r.predSteps} / ${r.gtSteps}` }))));
}
$('tabs').append(...Object.entries(tables).map(([k, { label }]) => el('button', { type: 'button', textContent: label, ariaPressed: String(k === view), onclick: (e) => { view = k; for (const b of $('tabs').children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); drawRows(); } })));
drawRows();
$('method').append(...results.method.map((m) => el('li', { textContent: m })));
