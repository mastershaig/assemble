// Benchmark dashboard: reads /bench/results.json (metrics only) and draws the summary, bars and tables with DOM nodes.
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids.filter((k) => k != null)); return e; };
const pct = (v) => `${Math.round(v * 100)}%`;
const METRICS = [['overall', 'Overall score'], ['types', 'Hardware types (F1)'], ['counts', 'Hardware counts'], ['tools', 'Tools (F1)'], ['anchor', 'Wall anchoring'], ['steps', 'Number of steps']];

const results = await fetch('/bench/results.json').then((r) => r.json());
const runKeys = Object.keys(results.runs), latestKey = runKeys[runKeys.length - 1];
const baseline = results.runs.v1.test.summary, latest = results.runs[latestKey].test.summary;
$('lead').textContent = `We took ${results.products} IKEA products across ${results.types} product types, read each official assembly manual (parts inventory, tools, safety pictures, number of steps), and compared it with the manual Assemble generates from the product photo alone. Half of the products (train) were used to improve the knowledge base; the other half (test, ${latest.n} products) was never seen while improving, so the scores below are honest.`;
const card = (big, label, delta) => el('div', { className: 'card' }, el('b', { textContent: big }), el('span', { textContent: label }), delta ? el('div', {}, el('em', { textContent: delta })) : null);
const deltaVsV1 = (k) => `${latest[k] >= baseline[k] ? '+' : ''}${Math.round((latest[k] - baseline[k]) * 100)} pts vs v1 (${latest.n} unseen products)`;
$('cards').append(card(pct(latest.overall), 'overall score on unseen products', deltaVsV1('overall')), card(pct(latest.types), 'hardware types found (F1)', deltaVsV1('types')), card(pct(latest.anchor), 'wall anchoring right', deltaVsV1('anchor')), card(pct(latest.steps), 'step-count match', deltaVsV1('steps')), card(String(results.products), `manuals benchmarked (${results.types} types)`));
const COLORS = ['#9aa7b8', '#6f8fbf', 'var(--accent)'];
$('legend').replaceChildren(...runKeys.map((k, i) => el('span', {}, el('i', { style: `background:${COLORS[i] || 'var(--accent)'}` }), results.runs[k].label)));
for (const [k, label] of METRICS) {
  const track = el('div', { className: 'track multi' }, ...runKeys.map((r, i) => el('i', { style: `width:${results.runs[r].test.summary[k] * 100}%; top:${i * (16 / runKeys.length)}px; height:${16 / runKeys.length}px; background:${COLORS[i] || 'var(--accent)'}` })));
  $('bars').append(el('div', { className: 'bar' }, el('span', { textContent: label }), track, el('span', { textContent: runKeys.map((r) => pct(results.runs[r].test.summary[k])).join(' → ') })));
}
// Scores per product type (test half, latest run).
const latestTestRows = results.runs[latestKey].test.rows, byType = new Map();
for (const r of latestTestRows) { const k = r.type; if (!byType.has(k)) byType.set(k, []); byType.get(k).push(r); }
const head = (cols) => el('tr', {}, ...cols.map((c) => el('th', { textContent: c })));
$('bytype').append(head(['Product type', 'n', 'Overall', 'Types', 'Counts', 'Tools', 'Anchor', 'Steps']));
for (const [k, list] of [...byType].sort((a, b) => b[1].length - a[1].length)) {
  const mean = (x) => list.reduce((a, r) => a + r[x], 0) / list.length;
  $('bytype').append(el('tr', {}, el('td', { textContent: k }), el('td', { className: 'n', textContent: list.length }), ...['overall', 'types', 'counts', 'tools', 'anchor', 'steps'].map((x) => el('td', { className: 'n', textContent: pct(mean(x)) }))));
}
// Every product, switchable between runs and halves.
let view = `${latestKey}-test`;
const views = runKeys.flatMap((k) => [[`${k}-test`, `${k} · test (unseen)`], [`${k}-train`, `${k} · train`]]);
function drawRows() {
  const [run, half] = view.split('-'), rows = results.runs[run][half].rows;
  $('rows').replaceChildren(head(['Product', 'Type', 'Matched type', 'Overall', 'Types', 'Counts', 'Tools', 'Anchor', 'Steps (ours / IKEA)']), ...rows.sort((a, b) => b.overall - a.overall).map((r) => el('tr', {}, el('td', { textContent: r.name }), el('td', { textContent: r.type }), el('td', {}, el('span', { className: 'pill', textContent: r.category || '—' })), ...['overall', 'types', 'counts', 'tools'].map((x) => el('td', { className: 'n', textContent: pct(r[x]) })), el('td', { className: 'n', textContent: r.anchor ? '✓' : '✗' }), el('td', { className: 'n', textContent: `${r.predSteps} / ${r.gtSteps}` }))));
}
$('tabs').append(...views.map(([k, label]) => el('button', { type: 'button', textContent: label, ariaPressed: String(k === view), onclick: (e) => { view = k; for (const b of $('tabs').children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); drawRows(); } })));
drawRows();
$('method').append(...results.method.map((m) => el('li', { textContent: m })));
