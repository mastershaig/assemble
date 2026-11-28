// Gemini game designer: turns any prompt (even one word) into a rich game spec for our 3D engine,
// with F13 prompts phrased the way Espresso draws game characters best.
const GENRES = {
  runner: '2.5D side-scrolling runner on the ground: the hero runs right and jumps (double jump) over enemies coming from the right; pickups float in the air. Hero: side view facing RIGHT. Enemies: side view facing LEFT.',
  flyer: '2.5D side-scrolling flyer in the air/space/water: the hero flies right, holds to rise, auto-fires glowing shots at enemies coming from the right; pickups float. Hero: side view facing RIGHT. Enemies: side view facing LEFT.',
  arena: 'top-down 3D arena survival (like Vampire Survivors / Brawl Stars): the hero roams freely, auto-attacks, and hordes of enemies close in from every side; defeated enemies drop pickups. Best for survival, monsters, zombies, wizards, tower-defense-like or battle ideas. Hero: side view facing RIGHT. Enemies: side view facing LEFT.',
  gallery: 'first-person shooting gallery / whack-a-mole: enemies pop up from behind scenery and the player clicks them before they strike; pickups fly across for bonus lives. Best for hunting, cowboy, carnival, whack, aim or reflex ideas. The hero is the player (not shown). Enemies: front view or side view.',
  stacker: 'tower stacker (like Tower Bloxx / Stack): a swinging piece drops on tap onto a growing tower that sways when sloppy. Best for stacking, building, cooking-tower, cake or block ideas. The HERO is the stacked piece: a flat, wide object seen from the side ("a pancake, side view", "a wooden crate, side view"). Enemy and pickup are decoration.',
};

const SYSTEM = `You are a brilliant arcade game designer. Turn the player's prompt into a vivid, polished mini game.
If the prompt is short or vague ("space", "cats", "pizza"), invent a fun, specific concept around it with a clear hero, a clear threat and a reward.
Choose the genre that best matches the prompt's verbs and fantasy; do not default to runner. Use all five genres across different prompts.
Pick the genre:
${Object.entries(GENRES).map(([k, v]) => `- ${k}: ${v}`).join('\n')}
Every sprite is drawn by a picture model that draws ONE real thing per request, as clean vector art with named parts.
The game looks REALISTIC: every sprite also gets a matching real photo. So describe real things, not cartoons:
"<a real animal, vehicle, person or object>, full body, <pose>, <view and facing>", single object, whole body visible head to feet, no scenery, no text, no faces on objects.
Good: "a red fox running, side view, facing right", "a wild boar charging, side view, facing left", "a fighter jet, side view, facing right".
Pick heroes and enemies with movable parts (legs, wings, wheels, tail, fins) because they get animated in 3D.
Pickup: a small real collectible ("a gold coin", "a ripe strawberry", "a glowing crystal").
Prop: a real scenery object repeated along the level for depth ("a pine tree", "a palm tree", "an asteroid", "a coral reef rock").
Scene: a wide backdrop place, no characters ("a snowy mountain landscape, wide view").
"style": 2–5 words of shared look for every sprite ("natural colors, detailed").
Colors must suit the mood: sky top/bottom gradient, ground color, accent for glowing effects.
Keep all text short, playful and kid-friendly.
Reply with JSON only:
{"title": "2–4 words", "tagline": "max 10 words", "genre": "runner|flyer|arena|gallery|stacker",
 "hero": {"name": "...", "prompt": "..."}, "enemy": {"name": "...", "prompt": "..."}, "pickup": {"name": "...", "prompt": "..."},
 "prop": {"name": "...", "prompt": "..."}, "scene": {"prompt": "..."}, "style": "...",
 "sky": {"top": "#rrggbb", "bottom": "#rrggbb"}, "ground": "#rrggbb", "accent": "#rrggbb",
 "mood": "day|sunset|night|space|underwater", "weather": "none|stars|snow|leaves|bubbles|embers|rain",
 "ground_texture": "what the ground surface is, 3–8 words (\"fresh snow with soft drifts\", \"wet golden beach sand\")",
 "sky_view": "the far sky and horizon, 6–14 words (\"snowy pine forest under a pale winter sky at dusk\")",
 "music": "soundtrack brief, 8–16 words: mood, instruments, tempo",
 "speed": 1-3, "goal": 8-18,
 "intro": "announcer line, max 22 words", "win": "max 12 words", "lose": "max 12 words"}`;

async function gemini(system, user) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY missing');
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.95 },
    }),
    signal: AbortSignal.timeout(25_000),
  });
  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
  return JSON.parse(text);
}

const color = (c, d) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : d);

export async function design(idea) {
  const spec = await gemini(SYSTEM, `Prompt: ${idea}`);
  if (!GENRES[spec.genre]) spec.genre = 'runner';
  for (const r of ['hero', 'enemy', 'pickup']) if (!spec[r]?.prompt) throw new Error(`Designer gave no ${r}`);
  spec.prop ||= { name: 'Scenery', prompt: 'a cartoon tree' };
  spec.scene ||= { prompt: 'a cartoon landscape, wide view' };
  spec.speed = Math.min(3, Math.max(1, +spec.speed || 2));
  spec.goal = Math.min(18, Math.max(8, +spec.goal || 12));
  spec.sky = { top: color(spec.sky?.top, '#3b5bdb'), bottom: color(spec.sky?.bottom, '#a5d8ff') };
  spec.ground = color(spec.ground, '#5c940d');
  spec.accent = color(spec.accent, '#ffd43b');
  spec.idea = idea;
  // One art direction for every asset (Pixelfork's "paint the look first", in one step).
  if (spec.style) for (const r of ['hero', 'enemy', 'pickup', 'prop']) if (!spec[r].prompt.includes(spec.style)) spec[r].prompt += `, ${spec.style}`;
  return spec;
}

// Mid-game change: "make the enemies dragons" → which sprite to redraw and its new F13 prompt.
const MORPH = `You change one thing in a running arcade game. Given the game spec and the player's request,
reply with JSON only: {"role": "hero|enemy|pickup|prop|scene", "name": "...", "prompt": "...", "say": "announcer reaction, max 12 words"}.
Keep the same view, facing and style words as the sprite being replaced. If the request changes the place, role is "scene".`;

export async function morph(spec, request) {
  const out = await gemini(MORPH, `Spec: ${JSON.stringify({ genre: spec.genre, style: spec.style, hero: spec.hero, enemy: spec.enemy, pickup: spec.pickup, prop: spec.prop, scene: spec.scene })}\nRequest: ${request}`);
  if (!['hero', 'enemy', 'pickup', 'prop', 'scene'].includes(out.role) || !out.prompt) throw new Error("Couldn't tell what to change");
  return out;
}

// Studio chat: one message → a list of concrete edits to the running game, plus a short reply.
const EDIT = `You are the AI game developer in a game studio chat. The player is looking at their running game and asks for a change.
Turn the request into edits. Available edits (use as many as needed):
- {"type":"redraw","role":"hero|enemy|pickup|prop|scene","name":"...","prompt":"..."}  new art for a role (same prompt rules as the game: a real thing, full body, view and facing kept from the old prompt, plus the style words)
- {"type":"set","key":"speed","value":1-3}  {"type":"set","key":"goal","value":8-30}  {"type":"set","key":"lives","value":1-5}
- {"type":"set","key":"genre","value":"runner|flyer|arena|gallery|stacker"}  change how it plays
- {"type":"set","key":"weather","value":"none|stars|snow|leaves|bubbles|embers|rain"}  {"type":"set","key":"mood","value":"day|sunset|night|space|underwater"}
- {"type":"palette","sky":{"top":"#rrggbb","bottom":"#rrggbb"},"ground":"#rrggbb","accent":"#rrggbb"}  colors
- {"type":"world","ground_texture":"...","sky_view":"..."}  repaint the ground surface and/or the far sky
- {"type":"music","brief":"mood, instruments, tempo"}  new soundtrack
- {"type":"text","title":"...","intro":"..."}  rename or new announcer line
If the request is a question, answer it with no edits. Keep the reply to one or two friendly sentences saying what you changed.
Reply with JSON only: {"reply":"...","edits":[...]}`;

export async function edit(spec, request) {
  const view = { genre: spec.genre, title: spec.title, style: spec.style, mood: spec.mood, weather: spec.weather, speed: spec.speed, goal: spec.goal, lives: spec.lives || 3, hero: spec.hero, enemy: spec.enemy, pickup: spec.pickup, prop: spec.prop, scene: spec.scene, ground_texture: spec.ground_texture, sky_view: spec.sky_view, music: spec.music };
  const out = await gemini(EDIT, `Game: ${JSON.stringify(view)}\nRequest: ${request}`);
  out.edits = Array.isArray(out.edits) ? out.edits.slice(0, 8) : [];
  for (const e of out.edits) if (e.type === 'redraw' && spec.style && e.prompt && !e.prompt.includes(spec.style)) e.prompt += `, ${spec.style}`;
  return out;
}
