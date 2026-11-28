// Gemini game designer: turns one sentence into a playable game spec for one of our engine's genres,
// with F13 prompts phrased the way Espresso draws game characters best.
const GENRES = {
  runner: 'side-scrolling runner: the hero runs right along the ground and jumps over enemies that come from the right; pickups float in the air. Hero faces RIGHT (side view), enemies face LEFT (side view).',
  flappy: 'flappy flyer: the hero flies and taps to flap upward through gaps between enemies coming from the right. Hero faces RIGHT (side view), enemies face LEFT.',
  shooter: 'vertical shooter: the hero sits at the bottom and fires upward at enemies descending from the top; pickups give power. Hero seen from the back or top, pointing UP; enemies front view.',
  catcher: 'catch-and-dodge: the hero moves left/right at the bottom catching falling pickups and avoiding falling enemies. Hero front view; pickups and enemies are small objects.',
};

const SYSTEM = `You design tiny, delightful arcade games from one sentence. Pick the best genre:
${Object.entries(GENRES).map(([k, v]) => `- ${k}: ${v}`).join('\n')}
Every sprite is drawn by a picture model that draws ONE real thing per request. Write each "prompt" as:
"a cute cartoon <thing> character with big eyes, <pose>, <view and facing>", a single object, no scenery, no text. Good: "a cute chubby cartoon cat character with big eyes, running, side view, facing right". Give objects a face too ("a cute cartoon robot vacuum character with angry eyes, side view, facing left"). Pickups: "a cute cartoon <thing> with a happy face".
Pick sprites with movable parts when it fits (legs, wheels, wings, tail) because they get animated.
"scene" is the backdrop: "a cartoon <place> interior/landscape, wide view" (no characters).
Pick colors that suit the scene. Keep all text short, playful and kid-friendly.
Reply with JSON only:
{"title": "2–4 words", "tagline": "max 10 words", "genre": "runner|flappy|shooter|catcher",
 "hero": {"name": "...", "prompt": "..."}, "enemy": {"name": "...", "prompt": "..."}, "pickup": {"name": "...", "prompt": "..."},
 "style": "3–6 words of shared art direction used for every sprite, e.g. \"soft pastel colors, rounded shapes\" or \"bright neon colors, chunky shapes\"",
 "scene": {"prompt": "...", "sky": "#rrggbb", "ground": "#rrggbb"},
 "speed": 1-3, "goal": 10-40, "verb": "jump|flap|fire|move",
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
      generationConfig: { responseMimeType: 'application/json', temperature: 0.9 },
    }),
    signal: AbortSignal.timeout(25_000),
  });
  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
  return JSON.parse(text);
}

export async function design(idea) {
  const spec = await gemini(SYSTEM, `Game idea: ${idea}`);
  if (!GENRES[spec.genre]) spec.genre = 'runner';
  for (const r of ['hero', 'enemy', 'pickup']) if (!spec[r]?.prompt) throw new Error(`Designer gave no ${r}`);
  spec.speed = Math.min(3, Math.max(1, +spec.speed || 2));
  spec.goal = Math.min(40, Math.max(10, +spec.goal || 20));
  spec.idea = idea;
  // One art direction for every asset (Pixelfork's "paint the look first", in one step).
  if (spec.style) for (const r of ['hero', 'enemy', 'pickup']) if (!spec[r].prompt.includes(spec.style)) spec[r].prompt += `, ${spec.style}`;
  return spec;
}

// Mid-game change: "make the enemies dragons" → which sprite to redraw and its new F13 prompt.
const MORPH = `You change one thing in a running arcade game. Given the game spec and the player's request,
reply with JSON only: {"role": "hero|enemy|pickup|scene", "name": "...", "prompt": "...", "say": "announcer reaction, max 12 words"}.
Keep the same view and facing rules as the sprite being replaced (copy its pose and facing words). If the request changes the place, role is "scene".`;

export async function morph(spec, request) {
  const out = await gemini(MORPH, `Spec: ${JSON.stringify({ genre: spec.genre, hero: spec.hero, enemy: spec.enemy, pickup: spec.pickup, scene: spec.scene })}\nRequest: ${request}`);
  if (!['hero', 'enemy', 'pickup', 'scene'].includes(out.role) || !out.prompt) throw new Error("Couldn't tell what to change");
  return out;
}
