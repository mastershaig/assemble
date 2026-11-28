// Benchmark dashboard: reads /bench/results.json (metrics only) and draws the summary, bars and tables with DOM nodes.
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids.filter((k) => k != null)); return e; };
const pct = (v) => `${Math.round(v * 100)}%`;
const METRICS = [['overall', 'Overall score'], ['types', 'Hardware types (F1)'], ['counts', 'Hardware counts'], ['tools', 'Tools (F1)'], ['anchor', 'Wall anchoring'], ['steps', 'Number of steps']];

const R = await fetch('/bench/results.json').then((r) => r.json());
const t1 = R.runs.v1.test.summary, t2 = R.runs.v2.test.summary;
$('lead').textContent = `We took ${R.products} IKEA products across ${R.types} product types, read each official assembly manual (parts inventory, tools, safety pictures, number of steps), and compared it with the manual Assemble generates from the product photo alone. Half of the products (train) were used to improve the knowledge base; the other half (test, ${t2.n} products) was never seen while improving, so the scores below are honest.`;
const card = (big, label, delta) => el('div', { className: 'card' }, el('b', { textContent: big }), el('span', { textContent: label }), delta ? el('div', {}, el('em', { textContent: delta })) : null);
const d = (k) => `${t2[k] >= t1[k] ? '+' : ''}${Math.round((t2[k] - t1[k]) * 100)} pts vs v1`;
$('cards').append(card(pct(t2.overall), 'overall score on unseen products', d('overall')), card(pct(t2.types), 'hardware types found (F1)', d('types')), card(pct(t2.anchor), 'wall anchoring right', d('anchor')), card(pct(t2.steps), 'step-count match', d('steps')), card(String(R.products), `manuals benchmarked (${R.types} types)`));
for (const [k, label] of METRICS) {
  $('bars').append(el('div', { className: 'bar' }, el('span', { textContent: label }), el('div', { className: 'track' }, el('i', { className: 'v1', style: `width:${t1[k] * 100}%` }), el('i', { className: 'v2', style: `width:${t2[k] * 100}%` })), el('span', { textContent: `${pct(t1[k])} → ${pct(t2[k])}` })));
}
// By type.
const rows2 = R.runs.v2.test.rows, byType = new Map();
for (const r of rows2) { const k = r.type; if (!byType.has(k)) byType.set(k, []); byType.get(k).push(r); }
const head = (cols) => el('tr', {}, ...cols.map((c) => el('th', { textContent: c })));
$('bytype').append(head(['Product type', 'n', 'Overall', 'Types', 'Counts', 'Tools', 'Anchor', 'Steps']));
for (const [k, list] of [...byType].sort((a, b) => b[1].length - a[1].length)) {
  const m = (x) => list.reduce((a, r) => a + r[x], 0) / list.length;
  $('bytype').append(el('tr', {}, el('td', { textContent: k }), el('td', { className: 'n', textContent: list.length }), ...['overall', 'types', 'counts', 'tools', 'anchor', 'steps'].map((x) => el('td', { className: 'n', textContent: pct(m(x)) }))));
}
// Every product, switchable between runs and halves.
let view = 'v2-test';
const views = [['v2-test', 'v2 · test (unseen)'], ['v1-test', 'v1 · test'], ['v2-train', 'v2 · train'], ['v1-train', 'v1 · train']];
function drawRows() {
  const [run, half] = view.split('-'), rows = R.runs[run][half].rows;
  $('rows').replaceChildren(head(['Product', 'Type', 'Matched type', 'Overall', 'Types', 'Counts', 'Tools', 'Anchor', 'Steps (ours / IKEA)']), ...rows.sort((a, b) => b.overall - a.overall).map((r) => el('tr', {}, el('td', { textContent: r.name }), el('td', { textContent: r.type }), el('td', {}, el('span', { className: 'pill', textContent: r.category || '—' })), ...['overall', 'types', 'counts', 'tools'].map((x) => el('td', { className: 'n', textContent: pct(r[x]) })), el('td', { className: 'n', textContent: r.anchor ? '✓' : '✗' }), el('td', { className: 'n', textContent: `${r.predSteps} / ${r.gtSteps}` }))));
}
$('tabs').append(...views.map(([k, label]) => el('button', { type: 'button', textContent: label, ariaPressed: String(k === view), onclick: (e) => { view = k; for (const b of $('tabs').children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); drawRows(); } })));
drawRows();
$('method').append(...R.method.map((m) => el('li', { textContent: m })));
