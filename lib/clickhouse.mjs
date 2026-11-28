// ClickHouse: every dive is an event. Powers "First discovery!", the live leaderboard and shareable replays.
// Env: CLICKHOUSE_URL (https://host:8443), CLICKHOUSE_USER, CLICKHOUSE_PASSWORD. Without them, an in-memory stand-in.
const URL_ = () => process.env.CLICKHOUSE_URL;
const memory = [];

async function q(sql, params = {}, body) {
  const u = new URL(URL_());
  u.searchParams.set('query', sql);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(`param_${k}`, v);
  const res = await fetch(u, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${process.env.CLICKHOUSE_USER || 'default'}:${process.env.CLICKHOUSE_PASSWORD || ''}`).toString('base64') },
    body,
    signal: AbortSignal.timeout(8_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`ClickHouse ${res.status}: ${text.slice(0, 200)}`);
  return text;
}
const arr = (a) => '[' + a.map((s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`).join(',') + ']';

export async function init() {
  if (!URL_()) return console.log('ClickHouse: not configured, using memory');
  await q(`CREATE TABLE IF NOT EXISTS dive_events (
    ts DateTime64(3) DEFAULT now64(3),
    session String,
    path Array(String),
    requests Array(String),
    depth UInt8 MATERIALIZED length(path) - 1,
    ms UInt32
  ) ENGINE = MergeTree ORDER BY (path, ts)`);
  console.log('ClickHouse: ready');
}

// Records one arrival at a level; returns whether nobody had ever reached this exact path before.
export async function record({ session, path, requests, ms = 0 }) {
  path = path.map((s) => s.toLowerCase());
  if (!URL_()) {
    const first = !memory.some((e) => e.path.join('>') === path.join('>'));
    memory.push({ ts: Date.now(), session, path, requests, ms });
    return { first, explorers: new Set(memory.filter((e) => e.path.join('>') === path.join('>')).map((e) => e.session)).size };
  }
  const seen = JSON.parse(await q('SELECT count() AS n, uniqExact(session) AS s FROM dive_events WHERE path = {p:Array(String)} FORMAT JSON', { p: arr(path) })).data[0];
  await q('INSERT INTO dive_events (session, path, requests, ms) FORMAT JSONEachRow', {}, JSON.stringify({ session, path, requests, ms }));
  return { first: +seen.n === 0, explorers: +seen.s + 1 };
}

export async function leaderboard() {
  if (!URL_()) {
    const byPath = new Map();
    for (const e of memory) {
      const k = e.path.join('>');
      const r = byPath.get(k) || { path: e.path, depth: e.path.length - 1, first_ts: e.ts, sessions: new Set() };
      r.sessions.add(e.session); byPath.set(k, r);
    }
    const rows = [...byPath.values()].sort((a, b) => b.depth - a.depth || a.first_ts - b.first_ts).slice(0, 8).map((r) => ({ path: r.path, depth: r.depth, explorers: r.sessions.size }));
    return { rows, dives: memory.length, paths: byPath.size, explorers: new Set(memory.map((e) => e.session)).size };
  }
  const rows = JSON.parse(await q(`SELECT path, any(depth) AS depth, uniqExact(session) AS explorers, min(ts) AS first_ts
    FROM dive_events GROUP BY path ORDER BY depth DESC, first_ts ASC LIMIT 8 FORMAT JSON`)).data;
  const t = JSON.parse(await q('SELECT count() AS dives, uniqExact(path) AS paths, uniqExact(session) AS explorers FROM dive_events FORMAT JSON')).data[0];
  return { rows: rows.map((r) => ({ path: r.path, depth: +r.depth, explorers: +r.explorers })), dives: +t.dives, paths: +t.paths, explorers: +t.explorers };
}

// The F13 requests that rebuild a shared journey (they are cached, so replays are instant).
export async function replay(path) {
  path = path.map((s) => s.toLowerCase());
  if (!URL_()) return memory.findLast((e) => e.path.join('>') === path.join('>'))?.requests || null;
  const r = JSON.parse(await q('SELECT requests FROM dive_events WHERE path = {p:Array(String)} ORDER BY ts DESC LIMIT 1 FORMAT JSON', { p: arr(path) })).data[0];
  return r?.requests || null;
}

// ---------- Spawn: game plays and high scores ----------
const memScores = [];
export async function initScores() {
  if (!URL_()) return;
  await q(`CREATE TABLE IF NOT EXISTS game_scores (
    ts DateTime64(3) DEFAULT now64(3), game String, title String, idea String, session String, player String, score UInt32, morphs UInt8
  ) ENGINE = MergeTree ORDER BY (game, score, ts)`);
}
export async function addScore(s) {
  if (!URL_()) { memScores.push({ ...s, ts: Date.now() }); return; }
  await q('INSERT INTO game_scores (game, title, idea, session, player, score, morphs) FORMAT JSONEachRow', {}, JSON.stringify(s));
}
export async function scores(game) {
  if (!URL_()) {
    const top = memScores.filter((s) => s.game === game).sort((a, b) => b.score - a.score).slice(0, 5);
    const games = new Map();
    for (const s of memScores) { const g = games.get(s.game) || { game: s.game, title: s.title, plays: 0, best: 0 }; g.plays++; g.best = Math.max(g.best, s.score); games.set(s.game, g); }
    return { top, popular: [...games.values()].sort((a, b) => b.plays - a.plays).slice(0, 6), plays: memScores.length };
  }
  const top = JSON.parse(await q('SELECT player, score FROM game_scores WHERE game = {g:String} ORDER BY score DESC LIMIT 5 FORMAT JSON', { g: game })).data;
  const popular = JSON.parse(await q('SELECT game, any(title) AS title, count() AS plays, max(score) AS best FROM game_scores GROUP BY game ORDER BY plays DESC LIMIT 6 FORMAT JSON')).data;
  const t = JSON.parse(await q('SELECT count() AS plays FROM game_scores FORMAT JSON')).data[0];
  return { top, popular, plays: +t.plays };
}
