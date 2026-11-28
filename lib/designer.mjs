// Gemini game designer: turns any prompt (even one word) into a rich game spec for our 3D engine,
// with F13 prompts phrased the way Espresso draws game characters best.
const GENRES = {
  runner: '2.5D side-scrolling runner on the ground: the hero runs right and jumps (double jump) over enemies coming from the right; pickups float in the air. Hero: side view facing RIGHT. Enemies: side view facing LEFT.',
  flyer: '2.5D side-scrolling flyer in the air/space/water: the hero flies right, holds to rise, auto-fires glowing shots at enemies coming from the right; pickups float. Hero: side view facing RIGHT. Enemies: side view facing LEFT.',
};

const SYSTEM = `You are a brilliant arcade game designer. Turn the player's prompt into a vivid, polished mini game.
If the prompt is short or vague ("space", "cats", "pizza"), invent a fun, specific concept around it with a clear hero, a clear threat and a reward.
Pick the genre:
${Object.entries(GENRES).map(([k, v]) => `- ${k}: ${v}`).join('\n')}
Every sprite is drawn by a picture model that draws ONE real thing per request, as clean vector art with named parts.
The game looks REALISTIC: every sprite also gets a matching real photo. So describe real things, not cartoons:
"<a real animal, vehicle or object>, <pose>, <view and facing>", single object, no scenery, no text, no faces on objects.
Good: "a red fox running, side view, facing right", "a wild boar charging, side view, facing left", "a fighter jet, side view, facing right".
Pick heroes and enemies with movable parts (legs, wings, wheels, tail, fins) because they get animated in 3D.
Pickup: a small real collectible ("a gold coin", "a ripe strawberry", "a glowing crystal").
Prop: a real scenery object repeated along the level for depth ("a pine tree", "a palm tree", "an asteroid", "a coral reef rock").
Scene: a wide backdrop place, no characters ("a snowy mountain landscape, wide view").
"style": 2–5 words of shared look for every sprite ("natural colors, detailed").
Colors must suit the mood: sky top/bottom gradient, ground color, accent for glowing effects.
Keep all text short, playful and kid-friendly.
Reply with JSON only:
{"title": "2–4 words", "tagline": "max 10 words", "genre": "runner|flyer",
 "hero": {"name": "...", "prompt": "..."}, "enemy": {"name": "...", "prompt": "..."}, "pickup": {"name": "...", "prompt": "..."},
 "prop": {"name": "...", "prompt": "..."}, "scene": {"prompt": "..."}, "style": "...",
 "sky": {"top": "#rrggbb", "bottom": "#rrggbb"}, "ground": "#rrggbb", "accent": "#rrggbb",
 "mood": "day|sunset|night|space|underwater", "weather": "none|stars|snow|leaves|bubbles|embers|rain",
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
