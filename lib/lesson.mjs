// Spawn Learn: any topic → a sourced lesson turned into a 2D quest. Tavily researches the topic, Gemini writes
// the challenges (grounded in those sources) and casts a world for it that F13 draws.
const SYSTEM = `You are a brilliant, warm math and physics teacher for kids and a game designer. You turn a topic into a short 2D adventure
where every obstacle is a challenge, like CodeMonkey but for MATH and PHYSICS. The learner is a kid of the given age: use simple words, short sentences,
concrete everyday examples (pizza slices, skateboards, rockets, balls, money, sports), and numbers suited to that age.
Use the research notes as ground truth; never contradict them. Teach, don't just test: build up from the idea itself, to working it out, to using it in a
real situation (word problems). Each challenge teaches one concept, with a friendly one-or-two-sentence explanation shown after the answer that shows HOW to get it
(the steps or the reason), not just the result.
Challenge types (mix them; at least 3 different types; 10 challenges total):
- "number": the kid works something out and types a number (arithmetic, fractions as decimals, area, speed = distance / time, force, energy...). "answer" = the number, "unit" = unit text or "", "tolerance" = allowed absolute error (0 for exact integers). Use at least 4 of these.
- "choice": 4 options, one correct. "answer" = index 0-3. Wrong options are the typical kid mistakes.
- "truefalse": a statement. "answer" = true|false. Great for physics misconceptions ("heavier things fall faster").
- "order": 3-5 items to put in order (smallest to biggest fraction, steps to solve, planets by gravity). "items" in the CORRECT order.
- "launch": ONLY for physics topics about motion, forces, gravity, projectiles, energy or speed: the kid sets one value with a slider and the game simulates it
  (a ball is thrown/launched at a target). Fields: "param": "angle|power", "min", "max", "answer" (the value that hits), "tolerance", "unit", "q" explaining the goal.
  For angle: "To reach the farthest, at what angle should you throw?" (answer 45, tolerance 5). Use 0-2 of these, only when they fit.
Then cast the adventure as a fun cartoon world that is a metaphor for the topic (fractions → a pizza chef fighting greedy pizza goblins; gravity → an astronaut
kid on the Moon; times tables → a ninja cat). Every sprite is drawn by a picture model that draws ONE thing per request as clean vector art with named parts:
"a cute cartoon <thing>, full body, <pose>, side view, facing right|left", no scenery, no text. Keep it friendly, nothing scary.
- hero: who the kid plays as (side view facing right, walking). hero attack: what the hero throws ("pointing right").
- guardians: 3 different silly opponents (side view facing left), each with an attack ("pointing left").
- boss: a bigger, funny final opponent (side view facing left). pickup: a small reward (front view).
Reply with JSON only:
{"title":"2-4 words","tagline":"max 10 words","level":"e.g. Ages 9-11",
 "intro":"excited announcer line for kids, max 22 words","outro":"max 14 words",
 "concepts":[{"name":"2-4 words","summary":"one simple sentence"}],
 "hero":{"name":"...","prompt":"...","attack":{"name":"...","prompt":"..."}},
 "guardians":[{"name":"...","prompt":"...","attack":{"name":"...","prompt":"..."}}],
 "boss":{"name":"...","prompt":"..."},
 "pickup":{"name":"...","prompt":"..."},
 "style":"2-5 words shared look",
 "sky_view":"the far background of this world, 6-14 words","ground":"#rrggbb","accent":"#rrggbb","sky":{"top":"#rrggbb","bottom":"#rrggbb"},
 "challenges":[{"type":"number|choice|truefalse|order|launch","concept":"one of the concept names","q":"the question","options":["..."],"items":["..."],"answer":0,"unit":"","tolerance":0,"param":"angle","min":0,"max":90,"explain":"1-2 sentences showing how"}]}`;

async function gemini(system, user, temperature = 0.7) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY missing');
  const model = process.env.GEMINI_LESSON_MODEL || 'gemini-3.5-flash';
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { responseMimeType: 'application/json', temperature } }),
        signal: AbortSignal.timeout(90_000),
      });
      const d = await res.json();
      const text = d.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
      if (!text) throw new Error(d.error?.message || 'Gemini gave no lesson');
      return JSON.parse(text);
    } catch (e) { if (i >= 2) throw e; await new Promise((r) => setTimeout(r, 1200 * (i + 1))); }
  }
}

async function research(topic) {
  const key = process.env.TAVILY_API_KEY;
  if (!key) return { notes: '', sources: [] };
  try {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: `${topic}: key concepts explained`, include_answer: 'advanced', max_results: 6, search_depth: 'advanced', exclude_domains: ['youtube.com', 'tiktok.com', 'reddit.com', 'quora.com', 'facebook.com', 'instagram.com', 'pinterest.com', 'x.com'] }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return { notes: '', sources: [] };
    const d = await res.json();
    const results = (d.results || []).slice(0, 6);
    const notes = [d.answer, ...results.map((r, i) => `[${i + 1}] ${r.title}: ${(r.content || '').slice(0, 900)}`)].filter(Boolean).join('\n\n');
    return { notes, sources: results.map((r) => ({ title: r.title, url: r.url, site: new URL(r.url).hostname.replace(/^www\./, '') })) };
  } catch { return { notes: '', sources: [] }; }
}

// "degrees" → "°"; word units get a leading space ("45°", "3 m/s").
const unitOf = (u) => { u = String(u ?? '').trim().slice(0, 20); if (/^(deg(rees?)?|°)$/i.test(u)) return '°'; return u ? ' ' + u : ''; };
const color = (c, d) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : d);
const str = (s, n) => String(s ?? '').slice(0, n);

export async function lesson(topic, age = '9-11') {
  const { notes, sources } = await research(`${topic} for kids`);
  const L = await gemini(SYSTEM, `Topic: ${topic}\nLearner age: ${age}\n\nResearch notes:\n${notes || '(none: rely on well-established knowledge)'}`);
  if (!L.hero?.prompt || !Array.isArray(L.challenges)) throw new Error('Lesson designer gave an incomplete lesson');
  // Validate every challenge so the game never meets a malformed one.
  const ch = [];
  for (const c of L.challenges) {
    const q = str(c.q, 300), explain = str(c.explain, 400), concept = str(c.concept, 60);
    if (!q) continue;
    if (c.type === 'choice' && Array.isArray(c.options) && c.options.length >= 2 && Number.isInteger(+c.answer) && c.options[+c.answer] != null) ch.push({ type: 'choice', q, explain, concept, options: c.options.slice(0, 4).map((o) => str(o, 140)), answer: +c.answer });
    else if (c.type === 'truefalse' && [true, false, 'true', 'false'].includes(c.answer)) ch.push({ type: 'truefalse', q, explain, concept, answer: c.answer === true || c.answer === 'true' });
    else if (c.type === 'order' && Array.isArray(c.items) && c.items.length >= 3) ch.push({ type: 'order', q, explain, concept, items: c.items.slice(0, 5).map((o) => str(o, 100)) });
    else if (c.type === 'number' && Number.isFinite(+c.answer)) ch.push({ type: 'number', q, explain, concept, answer: +c.answer, unit: unitOf(c.unit), tolerance: Math.max(0, +c.tolerance || 0) });
    else if (c.type === 'launch' && Number.isFinite(+c.answer) && ['angle', 'power'].includes(c.param)) {
      const min = Number.isFinite(+c.min) ? +c.min : 0, max = Number.isFinite(+c.max) && +c.max > min ? +c.max : c.param === 'angle' ? 90 : 100;
      ch.push({ type: 'launch', q, explain, concept, param: c.param, min, max, answer: Math.min(max, Math.max(min, +c.answer)), tolerance: Math.max(1, +c.tolerance || (max - min) / 18), unit: unitOf(c.unit || (c.param === 'angle' ? '°' : '')) });
    }
    else if (c.type === 'type' && c.answer != null && String(c.answer).trim()) ch.push({ type: 'type', q, explain, concept, answer: str(c.answer, 200), accept: (Array.isArray(c.accept) ? c.accept : []).slice(0, 8).map((a) => str(a, 200)), code: !!c.code });
  }
  if (ch.length < 5) throw new Error('Lesson designer gave too few usable challenges');
  const sideR = (p) => (/facing (right|left)/i.test(p) ? p : `${p}, side view, facing right`);
  const sideL = (p) => (/facing (right|left)/i.test(p) ? p : `${p}, side view, facing left`);
  const style = str(L.style, 60);
  const styled = (p) => (style && !p.includes(style) ? `${p}, ${style}` : p);
  const guardians = (Array.isArray(L.guardians) ? L.guardians : []).filter((g) => g?.prompt).slice(0, 3)
    .map((g) => ({ name: str(g.name, 40), prompt: styled(sideL(g.prompt)), attack: { name: str(g.attack?.name || 'Shot', 40), prompt: styled(g.attack?.prompt || 'a glowing red orb, side view, pointing left') } }));
  if (!guardians.length) throw new Error('Lesson designer gave no guardians');
  return {
    topic, age, title: str(L.title, 60), tagline: str(L.tagline, 90), level: str(L.level, 20),
    intro: str(L.intro, 200), outro: str(L.outro, 140),
    concepts: (L.concepts || []).slice(0, 8).map((c) => ({ name: str(c.name, 60), summary: str(c.summary, 240) })),
    hero: { name: str(L.hero.name, 40), prompt: styled(sideR(L.hero.prompt)), attack: { name: str(L.hero.attack?.name || 'Shot', 40), prompt: styled(L.hero.attack?.prompt || 'a glowing energy orb, side view, pointing right') } },
    guardians,
    boss: { name: str(L.boss?.name || guardians[0].name + ' King', 40), prompt: styled(sideL(L.boss?.prompt || guardians[0].prompt)) },
    pickup: { name: str(L.pickup?.name || 'Gem', 40), prompt: styled(L.pickup?.prompt || 'a glowing gem, front view') },
    style, sky_view: str(L.sky_view || topic, 160),
    sky: { top: color(L.sky?.top, '#1b2a4a'), bottom: color(L.sky?.bottom, '#5a7bb5') }, ground: color(L.ground, '#3d5a3a'), accent: color(L.accent, '#ffd43b'),
    challenges: ch.slice(0, 12), sources,
  };
}

// Free-text answers ("type" challenges): exact/variant match first, then Gemini judges meaning (and code equivalence).
const norm = (s) => String(s).toLowerCase().replace(/[\s;'"`]+/g, ' ').replace(/\s*([(),=<>*+\-/.])\s*/g, '$1').trim();
export async function grade(ch, answer) {
  const a = norm(answer);
  if (!a) return { ok: false, feedback: 'Type an answer first.' };
  if ([ch.answer, ...(ch.accept || [])].some((x) => norm(x) === a)) return { ok: true, feedback: '' };
  const out = await gemini(`You grade a learner's typed answer. Accept it if it is correct in meaning, or for code if it would produce the same result as the model answer
(ignore case, whitespace, quoting style, harmless extra clauses, small typos in natural language). Reject partially correct or wrong answers.
Reply with JSON only: {"ok": true|false, "feedback": "one short sentence for the learner: what is right or what is missing (do not just repeat the model answer)"}`,
  `Question: ${ch.q}\nModel answer: ${ch.answer}\nAlso accepted: ${(ch.accept || []).join(' | ')}\nLearner's answer: ${String(answer).slice(0, 400)}`, 0.1);
  return { ok: !!out.ok, feedback: str(out.feedback, 240) };
}
