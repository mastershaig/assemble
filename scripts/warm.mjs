// Pre-generate every asset of the given games (F13 drawings + photo skins, Gemini ground/sky,
// Lyria music, Gradium voice lines) so a live demo loads instantly from the cache.
// Usage: node scripts/warm.mjs <gameId> [gameId…]   (server must be running on :5173)
const BASE = process.env.BASE || 'http://localhost:5173';
const post = (path, body) => fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

for (const id of process.argv.slice(2)) {
  const spec = await (await fetch(`${BASE}/api/game?id=${id}`)).json();
  if (spec.error) { console.log(id, 'not found'); continue; }
  const t0 = Date.now();
  const jobs = [];
  for (const role of ['hero', 'enemy', 'shot', 'foe', 'pickup', 'prop', 'scene']) {
    const prompt = spec[role]?.prompt;
    if (!prompt) continue;
    jobs.push(post('/api/generate', { prompt, subject: prompt, photo: false }).then(() => post('/api/generate', { prompt, subject: prompt, photo: true })));
  }
  jobs.push(post('/api/media', { kind: 'ground', subject: spec.ground_texture }));
  jobs.push(post('/api/media', { kind: 'sky', subject: spec.sky_view || spec.scene?.prompt }));
  jobs.push(post('/api/media', { kind: 'music', subject: spec.music || `${spec.title}: ${spec.tagline}` }));
  for (const text of [spec.intro, spec.win, spec.lose]) if (text) jobs.push(post('/api/voice', { text }));
  const res = await Promise.allSettled(jobs);
  console.log(`${id} ${spec.title} (${spec.genre}): ${res.filter((r) => r.status === 'fulfilled').length}/${res.length} warm in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
