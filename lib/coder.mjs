// Gemini game coder: for ideas no template covers, write a custom game module against Spawn's engine API.
// The module is checked for forbidden APIs, saved as a same-origin script, and repaired from runtime errors.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const DIR = join(import.meta.dirname, '..', 'cache', 'gen');

const API = `You write ONE JavaScript ES module for a three.js arcade game engine. Output ONLY the module code, no markdown fences.
Shape:
export default function game(G, THREE) {
  // set up (camera framing, arena, rules) here
  return {
    hint: 'one-line controls hint',
    aims: true,                 // true if clicks are used for gameplay (otherwise clicks do nothing special)
    step(dt) { /* advance the game; dt in seconds */ },
    camera(dt) { /* position G.camera each frame, e.g. G.camera.position.set(0, 9, 14); G.camera.lookAt(0, 0, 0); */ },
    click(ndc) { /* optional: mouse/tap click, ndc = THREE.Vector2 in -1..1 */ },
    onGoal() { /* optional: called once when G.S.score reaches the goal; default: you may call G.end(true) */ },
    dispose() { /* remove anything you added to G.scene */ },
  };
}
Engine API (G):
- G.scene, G.camera (THREE.PerspectiveCamera), G.renderer. The world already has sky, fog, lights, shadows and a ground plane (G.ground, a 600x160 plane at y=0; hide it with G.ground.visible = false if not needed).
- G.add(role, x, y, z) → entity with F13-drawn 3D model. role is 'hero' | 'enemy' | 'pickup' | 'prop' | 'shot' | 'foe'. Entity fields: e.x, e.y, e.z (you update them), e.w, e.h (model width/height in world units), e.alive, e.inst.object (THREE.Object3D: set .position, .rotation, .scale from your x/y/z every step). Models stand on y=0, face +x (enemies drawn facing -x). Hero height ≈ 2.4 units, enemy ≈ 2.1, pickup ≈ 1.1, prop ≈ 4.2.
- G.hero is already created (an entity, role 'hero'); reposition it. G.ents is the list of all entities.
- G.kill(e) removes an entity with a death animation. G.flash(e) flashes it white.
- G.gain(x, y, z) adds 1 point (+ sparkle/sound). Reaching G.S.goal-equivalent calls onGoal. G.collect(e) picks up a pickup (applies its effect and scores).
- G.hurt() costs the player a life (with invulnerability frames). Game over is automatic at 0 lives.
- G.end(true) wins the game. G.burst(x, y, color, count, speed, z) spawns glowing particles: EXACT argument order, color is a CSS string or hex number, count is 4–30 (never more), z is LAST. G.sfx('jump'|'coin'|'hit'|'shoot'|'boom'|'win').
- G.makeShot('shot'|'foe', x, y, z) → a THREE.Group projectile (F13-drawn attack with a glow); move it yourself and G.scene.remove(it) when done.
- G.banner(text), G.toast(text, ms) show messages. G.hudUpdate() refreshes HUD.
- Input: G.keys (Set of KeyboardEvent.code currently held, e.g. 'ArrowLeft','KeyA','Space'), G.input.pressed (true for one step after a tap/Space), G.pointer.ndc (THREE.Vector2), G.pointer.down (bool).
- G.S: S.t (seconds), S.score, S.lives, S.paused, S.over, S.speed. G.spec: the game design (spec.goal = points to win, spec.hero.name, spec.enemy.name, spec.pickup.name, spec.custom_rules).
- G.W.accent is a hex color string for highlights.
Rules: plain modern JS, no imports, no network, no DOM access except via G, no eval/Function, no timers except via dt (setTimeout only for short visual effects). Keep it under 220 lines, readable, bug-free.
Make it genuinely fun and polished: clear goal, rising difficulty, juicy feedback (bursts, flashes, sounds), sensible camera, all F13 entities used meaningfully. Score with G.gain so the HUD and goal work.`;

// Generated code runs same-origin (served from /gen/, allowed by script-src 'self'), so anything that reaches the network,
// storage, other windows or a code-from-string path is refused before the module is saved.
const FORBIDDEN = /\b(fetch|XMLHttpRequest|WebSocket|EventSource|RTCPeerConnection|localStorage|sessionStorage|indexedDB|caches|document\.cookie|document\.write|document\.domain|eval|Function\s*\(|import\s*\(|importScripts|Worker\s*\(|SharedWorker|serviceWorker|postMessage|navigator\.sendBeacon|window\.open|location\s*=|location\.(href|assign|replace)|globalThis|\.constructor\b|createElement\s*\(\s*['"`](script|iframe|object|embed|link|form|a)['"`])|set(Timeout|Interval)\s*\(\s*['"`]/;

// Network blips happen: retry Gemini calls a couple of times before giving up.
async function withRetry(fn, tries = 3) {
  for (let i = 0; ; i++) { try { return await fn(); } catch (e) { if (i >= tries - 1) throw e; await new Promise((r) => setTimeout(r, 1200 * (i + 1))); } }
}
async function gemini(system, user) { return withRetry(() => geminiOnce(system, user)); }
async function geminiOnce(system, user) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY missing');
  const model = process.env.GEMINI_CODE_MODEL || 'gemini-3.5-flash';
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { temperature: 0.4 } }),
    signal: AbortSignal.timeout(120_000),
  });
  const d = await res.json();
  let code = d.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
  code = code.replace(/^```(?:js|javascript)?\s*/i, '').replace(/```\s*$/, '').trim();
  if (!code.includes('export default')) throw new Error(d.error?.message || 'Coder returned no module');
  const bad = code.match(FORBIDDEN);
  if (bad) throw new Error(`Generated code used a forbidden API: ${bad[0]}`);
  return code;
}

const designText = (spec) => JSON.stringify({ title: spec.title, idea: spec.idea, custom_rules: spec.custom_rules, goal: spec.goal, hero: spec.hero, enemy: spec.enemy, pickup: spec.pickup, prop: spec.prop, shot: spec.shot, foe: spec.foe, mood: spec.mood });

export async function write(spec) {
  const code = await gemini(API, `Write the game for this design:\n${designText(spec)}`);
  await mkdir(DIR, { recursive: true });
  await writeFile(join(DIR, `${spec.id}.js`), code);
  return code.length;
}

export async function fix(spec, error) {
  const old = await readFile(join(DIR, `${spec.id}.js`), 'utf8');
  const code = await gemini(API, `This game module crashed at runtime.\nDesign: ${designText(spec)}\nError: ${error}\n\nCurrent code:\n${old}\n\nReturn the full corrected module (if it is a change request rather than a crash, apply the change while keeping everything else working).`);
  await writeFile(join(DIR, `${spec.id}.js`), code);
  return code.length;
}

export async function file(id) {
  if (!/^[\w-]{6,20}$/.test(id)) return null;
  try { return await readFile(join(DIR, `${id}.js`)); } catch { return null; }
}

// Playtest review: Gemini vision looks at screenshots of the running game (plus any runtime errors) and judges
// whether it plays as designed. If not, the coder fixes the module with those findings.
const REVIEW = `You are a strict game QA tester looking at screenshots of a freshly generated browser game (taken ~1s and ~3s after it started, with simulated input).
Judge ONLY what you can see. Problems to look for: camera too close/far so the play area or the player is cut off or tiny; nothing visible or a blank/black screen;
the player character missing; objects floating, overlapping the camera, or stuck; the scene not matching the design; text or UI covering the action.
Reply with JSON only: {"ok": true|false, "problems": ["short, concrete, fixable problem", ...]}. ok=true if it looks playable and matches the design.`;

export async function review(spec, shots, errors) { return withRetry(() => reviewOnce(spec, shots, errors)); }
async function reviewOnce(spec, shots, errors) {
  const key = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_VISION_MODEL || 'gemini-3.5-flash';
  const parts = [{ text: `Design: ${designText(spec)}\nRuntime errors: ${errors.length ? errors.join(' | ') : 'none'}` }];
  for (const s of shots.slice(0, 3)) parts.push({ inline_data: { mime_type: 'image/jpeg', data: s.split(',')[1] } });
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: REVIEW }] }, contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } }),
    signal: AbortSignal.timeout(60_000),
  });
  const d = await res.json();
  const text = d.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '{}';
  const out = JSON.parse(text);
  if (errors.length && out.ok) { out.ok = false; out.problems = [...(out.problems || []), ...errors.map((e) => `runtime error: ${e}`)]; }
  return { ok: !!out.ok, problems: (out.problems || []).slice(0, 6) };
}
