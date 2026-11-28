// Gemini game designer: turns any prompt (even one word) into a rich game spec for our 3D engine,
// with F13 prompts phrased the way Espresso draws game characters best.
const GENRES = {
  runner: '2.5D side-scrolling runner: the hero (a creature, person or vehicle that RUNS or DRIVES) runs right, jumps over enemies and the PLAYER aims and throws its attack (click); enemies come from the right and throw their own attack at the hero. Hero: side view facing RIGHT. Enemies: side view facing LEFT.',
  flyer: '2.5D side-scrolling flyer: the hero (something that FLIES or SWIMS: bird, dragon, plane, spaceship, fish, submarine) holds Space to rise and the PLAYER aims and fires its attack with the mouse; enemies fly in from the right and fire back. Hero: side view facing RIGHT. Enemies: side view facing LEFT.',
  arena: 'top-down 3D arena survival (like Vampire Survivors): the hero (a fighter: knight, wizard, sheriff, robot, animal) moves with WASD while the PLAYER aims and fires its attack with the mouse (twin-stick); hordes close in from every side and some throw their attack. Hero: side view facing RIGHT. Enemies: side view facing LEFT.',
  gallery: 'first-person shooting gallery: the player holds the HERO, which is a hand-held WEAPON or tool seen from the side pointing right (a water pistol, a slingshot, a bow, a laser blaster, a snowball launcher); targets pop up from behind cover and the player clicks them, firing the weapon\'s attack; targets left standing fire their attack at the player. Enemies: front view.',
  lanes: 'Subway Surfers / Temple Run lane runner: the camera is BEHIND the hero who runs INTO the screen on a 3-lane track, switching lanes and jumping over obstacles rushing at them, collecting coin trails, clicking to throw its attack forward. Great for chases, escapes, city/temple/jungle/sport runs, AND for racing/driving games (cars, trucks, bikes, karts: the hero is the vehicle seen from BEHIND, rear view; obstacles are traffic seen from the front). Hero: BACK view (seen from behind, moving away from the viewer). Enemies/obstacles: FRONT view facing the viewer.',
  slicer: 'Fruit Ninja slicer: good objects are tossed up from below and the player swipes to slice them in half; bombs/hazards must not be sliced; missing good ones costs lives. Great for food, cooking, fruit, candy, ninja, samurai, chopping ideas. Pickup: the sliceable thing (a whole fruit-like object, front view). Enemy: the hazard that must NOT be sliced (a bomb-like thing, front view). Hero: the blade or tool (side view).',
  hopper: 'Crossy Road hopper: the hero hops forward across rows of traffic moving left and right, sidestepping, collecting coins, never standing still too long. Great for crossing roads/rivers, chickens, frogs, city or farm ideas. Hero: BACK view. Enemies: vehicles or creatures moving sideways, side view facing LEFT.',
  custom: 'ANYTHING the other templates cannot express well (Suika/merge, breakout, pong, snake, tower defense, pinball, golf, maze, puzzle, rhythm, racing with real steering, sports…): a custom game is programmed from your description. Describe exactly how it plays in custom_rules. Views: whatever suits it (side view facing right is safest).',
  stacker: 'tower stacker: the HERO is the stacked piece, a flat wide object seen from the side ("a pancake, side view", "a wooden crate, side view", "a sushi roll, side view"); tap to drop it onto a growing tower that sways when sloppy. Attacks are not used (copy the hero as attack).',
};

const SYSTEM = `You are a brilliant arcade game designer. Turn the player's prompt into a vivid, polished mini game.
If the prompt is short or vague ("space", "cats", "pizza"), invent a fun, specific concept around it with a clear hero, a clear threat and a reward.
Every genre is modeled on a famous hit game (Mario run, R-Type, Vampire Survivors, Duck Hunt, Stack, Subway Surfers, Fruit Ninja, Crossy Road). Pick the hit whose fantasy best matches the prompt; if the prompt names a famous game or genre ("like Subway Surfers", "endless runner", "cross the road"), use that one. Do not default to the side runner. If the prompt clearly asks for a kind of game none of the templates are (Suika, breakout, snake, tower defense, golf, pong, maze, pinball…), use custom.
Pick the genre:
${Object.entries(GENRES).map(([k, v]) => `- ${k}: ${v}`).join('\n')}
Every sprite is drawn by a picture model that draws ONE real thing per request, as clean vector art with named parts.
The game looks REALISTIC: every sprite also gets a matching real photo. So describe real things, not cartoons:
"<a real animal, vehicle, person or object>, full body, <pose>, <view and facing>", single object, whole body visible head to feet, no scenery, no text, no faces on objects.
Good: "a red fox running, side view, facing right", "a wild boar charging, side view, facing left", "a fighter jet, side view, facing right".
Pick heroes and enemies with movable parts (legs, wings, wheels, tail, fins) because they get animated in 3D.
EVERYTHING MUST MAKE SENSE TOGETHER, like a real game a kid instantly understands:
- the hero is something you would want to play as, and it fits the genre's movement (runners run, flyers fly, gallery hero is a weapon)
- the hero's attack is what THAT hero would naturally throw or shoot (wizard → fireball, cowboy → lasso, penguin → snowball, dragon → flame, spaceship → laser bolt, knight → spinning sword); attack prompt: "a <projectile>, side view, pointing right"
- the enemy is a natural opponent of the hero in that world, and its attack is what THAT enemy would throw (zombie → bone, alien → green plasma ball, pirate → cannonball, wasp → stinger); prompt: "a <projectile>, side view, pointing left"
- the pickup helps the hero in a way that fits the story; effect is one of heal|power|shield|score
- the boss is a bigger, scarier version of the enemy.
Pickup: a small real collectible ("a gold coin", "a ripe strawberry", "a glowing crystal").
Prop: a real scenery object repeated along the level for depth ("a pine tree", "a palm tree", "an asteroid", "a coral reef rock").
Scene: a wide backdrop place, no characters ("a snowy mountain landscape, wide view").
"style": 2–5 words of shared look for every sprite ("natural colors, detailed").
Colors must suit the mood: sky top/bottom gradient, ground color, accent for glowing effects.
Keep all text short, playful and kid-friendly.
Reply with JSON only:
{"title": "2–4 words", "tagline": "max 10 words", "genre": "runner|flyer|arena|gallery|stacker|lanes|slicer|hopper|custom",
 "hero": {"name": "...", "prompt": "...", "attack": {"name": "...", "prompt": "..."}},
 "enemy": {"name": "...", "prompt": "...", "attack": {"name": "...", "prompt": "..."}},
 "pickup": {"name": "...", "prompt": "...", "effect": "heal|power|shield|score"},
 "how": ["3 short how-to-play lines a kid understands, mentioning the hero, its attack, the enemy and the pickup; the player AIMS attacks, nothing is automatic"],
 "prop": {"name": "...", "prompt": "..."}, "scene": {"prompt": "..."}, "style": "...",
 "sky": {"top": "#rrggbb", "bottom": "#rrggbb"}, "ground": "#rrggbb", "accent": "#rrggbb",
 "custom_rules": "for custom only: 3-6 sentences describing exactly how the game plays (controls, goal, how enemies/pickups behave, how you score and lose)",
 "track": "for lanes only: highway|boardwalk|city|neon|snow (the course the hero runs or drives on)",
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

// A second Gemini pass plays the role of a picky playtester: it fixes anything that doesn't make sense.
const CRITIC = `You are a strict game playtester. Check this game design for logic, as a kid would see it:
does the hero fit the genre's movement? is the hero's attack something THAT hero would use? is the enemy a natural threat in this world,
and its attack something THAT enemy would throw? does the pickup's effect fit? is anything absurd (a booth as a hero, a building that shoots)?
Fix every problem by rewriting the offending fields (keep the same JSON shape and prompt rules; keep fields that are fine).
Reply with JSON only: {"ok": true|false, "problems": ["..."], "spec": { ...the full corrected design... }}`;

export async function design(idea) {
  let spec = await gemini(SYSTEM, `Prompt: ${idea}`);
  try {
    const review = await gemini(CRITIC, `Genre rules:\n${Object.entries(GENRES).map(([k, v]) => `- ${k}: ${v}`).join('\n')}\n\nDesign:\n${JSON.stringify(spec)}`);
    if (review?.spec?.hero?.prompt && review.spec.enemy?.prompt) { spec = { ...spec, ...review.spec }; spec.review = review.problems || []; }
  } catch {}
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
  const pk = spec.pickup;
  pk.effect = ['heal', 'power', 'shield', 'score'].includes(pk.effect) ? pk.effect : 'score';
  spec.hero.attack ||= { name: 'Shot', prompt: 'a glowing energy orb, side view' };
  spec.enemy.attack ||= { name: 'Shot', prompt: 'a red glowing orb, side view' };
  spec.shot = spec.hero.attack; spec.foe = spec.enemy.attack;
  // Into-the-screen templates need the hero seen from BEHIND; Espresso follows the words, so make them unmistakable.
  if (spec.genre === 'lanes' || spec.genre === 'hopper') {
    const what = spec.hero.prompt.split(',')[0].replace(/^(a|an|the)\s+/i, '');
    spec.hero.prompt = `the back of a ${what}, rear view seen directly from behind, moving away from the viewer, full body`;
  }
  if (!Array.isArray(spec.how)) spec.how = [];
  // One art direction for every asset (Pixelfork's "paint the look first", in one step).
  if (spec.style) for (const r of ['hero', 'enemy', 'pickup', 'prop', 'shot', 'foe']) if (!spec[r].prompt.includes(spec.style)) spec[r].prompt += `, ${spec.style}`;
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
