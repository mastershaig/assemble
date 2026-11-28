# Spawn — say any game, play it in 3D, change it by chatting

**Big Berlin Hack · F13 track.** Type one sentence ("Subway Surfers in Berlin", "Fruit Ninja with sushi", "a wizard fighting slime monsters"). Spawn designs a coherent game, **F13's Espresso model draws every character, attack and prop as vectors**, we **extrude those vectors into lit, animated 3D models**, wrap them in a Gemini-painted world with a Lyria soundtrack, and you play it about 20 seconds later. Then keep chatting ("make it night", "the enemies are dragons", "turn it into a shooter") and the game changes live.

## Why it needs vector graphics

A PNG generator could not do any of this:

- **Extrusion to 3D.** Every SVG path becomes a bevelled 3D mesh. A flat image has no shapes to extrude.
- **Named parts animate.** Espresso names the parts of what it draws (`data-part="left-wing"`, `<!--hind leg-->`). We pivot legs, wings, tails, fins and wheels from those names, so animation comes from the drawing's own structure.
- **Real slicing.** In the Fruit Ninja template the blade cuts the 3D model along your swipe (two clipped copies of the vector geometry fly apart).
- **Photo skins that line up exactly.** Espresso's `photo: true` returns a photoreal image in the drawing's own frame. We project it onto the front of the extruded model using the SVG coordinates as UVs, so the shape (and its animation) stays vector while the surface looks real.

## The 8 game templates (each modeled on a hit)

| Template | Plays like | Controls |
|---|---|---|
| `lanes` | Subway Surfers, Coastline Rush, Truck Rush: run or drive into the screen on a built track (highway, ocean boardwalk, city street, neon, snow) | ← → or swipe, Space jump, click throw |
| `slicer` | Fruit Ninja: swipe to slice, avoid the bombs | hold and swipe |
| `hopper` | Crossy Road: hop across traffic | ↑ / click hop, ← → sidestep |
| `arena` | Vampire Survivors: hordes from every side | WASD move, mouse aim and fire |
| `flyer` | R-Type: side-scrolling shooter | Space rise, hold mouse to fire where you aim |
| `runner` | Mario-style run and jump | Space (double) jump, click to throw |
| `gallery` | FPS shooting range (Polygon Range / Duck Hunt): mouse-look, ammo and reload, accuracy, targets at 10–40 m that fire back | click to lock aim, mouse look, click fire, R reload |
| `stacker` | Stack / Tower Bloxx | Space or click to drop |

**Any other game is programmed on the spot.** If no template fits (Suika, breakout, snake, tower defense, golf…), the designer writes `custom_rules` and Gemini writes a custom game module against Spawn's engine API (F13 models, input, HUD, sound) in `lib/coder.mjs`. The module is checked for forbidden APIs (network, storage, eval), served as a same-origin script, and repaired automatically if it crashes (the error goes back to Gemini, like "Fix with AI"). In the studio, chat requests for a coded game rewrite its code directly.

Gemini picks the template whose fantasy fits the prompt. Every game has a hero with a fitting attack, enemies with their own attack, pickups with a real effect (heal, power, shield, score) and a how-to-play card. The action templates (runner, flyer, arena, gallery, lanes) end with a boss fight; slicer, hopper and stacker end at the goal.

## Partner technologies (each one is load-bearing)

| Partner | What it does in Spawn | Code |
|---|---|---|
| **F13 Espresso** | Draws every character, attack, pickup, prop and backdrop as SVG with named parts, plus aligned photo skins | `server.mjs` (`callF13`), `public/model.js` |
| **Google Gemini** | Game designer, a second "playtester" pass that fixes illogical designs, the studio chat that turns messages into edits, ground textures and sky panoramas (Gemini image), soundtracks (Lyria) | `lib/designer.mjs`, `lib/gemini-media.mjs` |
| **Gradium** | Announcer voice (TTS) and hold-to-talk voice commands (ASR over WebSocket) | `lib/gradium.mjs` |
| **Tavily** | A real, sourced fact about your hero on the game-over screen (and grounded narration in the Dive prototype) | `lib/tavily.mjs` |
| **ClickHouse** | High scores, plays per game and the "Spawned at Big Berlin Hack" board; journeys in Dive. Falls back to memory when not configured | `lib/clickhouse.mjs` |
| **Aikido** | Security scanning of this repo; all findings fixed (no HTML-string sinks, XML-parsed and sanitised SVGs, CSP with inline-script hashes, HSTS, frame and sniffing protection, request limits) | `server.mjs` (`securityHeaders`) |

## How a game is built

```
prompt ──► Gemini designer ──► Gemini playtester (fixes logic) ──► game spec (cast, attacks, template, palette, mood…)
              │
              ├─► F13 Espresso: hero, enemy, hero attack, enemy attack, pickup, prop, backdrop  (vectors first)
              │        └─► model.js: SVG paths → extruded meshes grouped by part name → pivots for legs/wings/tails
              │        └─► later: the same prompts with photo:true → photoreal skins swapped in live
              ├─► Gemini image: seamless ground texture + sky panorama
              ├─► Lyria: soundtrack
              └─► Gradium: announcer lines
three.js engine (spawn.js + genres.js): shared world (sky, fog, soft shadows, bloom, weather, parallax scenery)
plus the template's rules, camera and controls.
Studio chat ──► Gemini edit plan ──► redraw roles with F13 / set rules / repaint world / new music / switch template
```

**Real volume, not cardboard.** Each filled vector shape is inflated into a rounded surface (in the spirit of Teddy and Monster Mash): height grows with distance from the outline, parts stack on a shared height field, and the front and back are mirrored, so characters read as sculpted 3D bodies.

**Auto-rigged, exportable characters.** Every F13 drawing is rigged automatically: a root bone in the body plus one bone per named moving part (legs, wings, tails, wheels) at its joint, with every mesh skinned and weights blended near each joint so limbs bend there. Each character card has **⬇ GLB**, which exports a rigged, animated glTF binary (skeleton, Run and Idle clips, photo texture) that Blender, Unity or three.js can load.

Animation on top of the rig is procedural. A vertex shader bends the lower body into a stride (so animals run even when F13 draws legs as part of the body), the body bounces, rocks and squashes per footfall, named parts swing with follow-through, effort follows each character's real speed, and there are hit flashes, pop-in spawns and tumble-and-sink deaths.

## Run it

Requires Node 20+.

```
cp .env.example .env      # fill in the keys you have
node --env-file=.env server.mjs
open http://localhost:5173
```

Everything degrades gracefully: without `F13_API_KEY` it uses hand-made sample drawings; without Gemini, Gradium, Tavily or ClickHouse keys those features switch off.

Pre-generate showcase games for a live demo (drawings, photo skins, ground, sky, music, voice):

```
node scripts/warm.mjs <gameId> [gameId…]
```

Every F13, Gemini and Gradium response is cached under `cache/`, so a game that has been built once replays instantly.

### Environment

| Variable | Purpose |
|---|---|
| `F13_API_KEY`, `F13_API_URL`, `F13_MODEL` | F13 Espresso (OpenAI-compatible chat/completions endpoint, model `espresso`) |
| `GEMINI_API_KEY` (`GEMINI_MODEL`, `GEMINI_TTS_MODEL`) | Designer, playtester, studio edits, images, Lyria, fallback voice |
| `GRADIUM_API_KEY` (`GRADIUM_VOICE`) | Voice and speech recognition |
| `TAVILY_API_KEY` | Facts |
| `CLICKHOUSE_URL`, `CLICKHOUSE_USER`, `CLICKHOUSE_PASSWORD` | Scores and plays (HTTPS interface) |

## API (server.mjs)

| Endpoint | Does |
|---|---|
| `POST /api/design {idea}` | Gemini designer + playtester → game spec (saved, returns `id`) |
| `GET /api/game?id=` | Load a saved game (share links are `/#g=<id>`) |
| `POST /api/edit {spec, request}` | Studio chat → `{reply, edits[]}` |
| `POST /api/save {spec}` | Persist an edited game |
| `POST /api/generate {prompt, photo}` | F13 Espresso drawing (and photo), rate-limited, retried, cached |
| `POST /api/media {kind: ground\|sky\|music, subject}` | Gemini image / Lyria, cached, served from `/media/` |
| `POST /api/voice {text}` | Gradium TTS (Gemini TTS fallback), WAV |
| `POST /api/listen` (PCM16 24 kHz) | Gradium speech-to-text |
| `POST /api/code {id}`, `POST /api/codefix {id, error}`, `GET /gen/<id>.js` | Gemini-written custom game module, auto-fix and code edits |
| `GET /api/games`, `POST /api/thumb`, `GET /thumbs/<id>.jpg` | Game library with screenshot thumbnails |
| `POST /api/fact {subject}` | Tavily fact with source |
| `POST /api/score`, `GET /api/scores?game=` | ClickHouse scores and featured plays |

## Files

- `server.mjs`: static server, F13 proxy, routes, security headers
- `lib/`: `designer.mjs` (Gemini design, playtester, edits), `gemini-media.mjs`, `gradium.mjs`, `tavily.mjs`, `clickhouse.mjs`
- `public/index.html`, `public/spawn.js`: studio UI, 3D world, runner and flyer
- `public/genres.js`: arena, gallery, stacker, lanes, slicer, hopper
- `public/model.js`: SVG → extruded, photo-skinned, part-animated 3D models
- `public/dive.html`, `public/dive.js`: earlier prototype, an infinite zoom into any F13 diagram
- `public/shatter.html`, `public/shatter.js`: first prototype, rebuild an F13 diagram from its parts
- `scripts/warm.mjs`: demo pre-generation

## Credits

[three.js](https://threejs.org) (MIT) for rendering, Bricolage Grotesque (Google Fonts, OFL). Game mechanics are inspired by the hits named above; no code or assets from them are used. All art is generated at runtime by F13 Espresso and Gemini.
