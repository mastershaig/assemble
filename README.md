# Touch Diagrams: make any diagram touchable

**Big Berlin Hack · F13 track.** A teacher types one line ("the human heart", "a plant cell", "the water cycle"). **F13's Espresso model draws it as clean vector parts, each one named**, and Touch turns that into:

1. **A print-ready tactile sheet** (A4 landscape, SVG or PDF) for swell paper or a braille embosser: bold 1 mm outlines, a different texture per part, a braille letter on every part (leader lines for small ones), a braille title and a braille key, at standard braille dot size and spacing, with small print for the sighted teacher.
2. **A talking diagram** for a tablet: touch a part and it is highlighted, the device gives a short buzz, and a voice says its name; double-tap for a one-sentence fact.
3. **A written description (alt text)** of the whole diagram for screen readers.

## The problem

Blind and low-vision students lose most of what a science textbook teaches through pictures. A major barrier to blind students in STEM is access to the figures in textbooks, which are often not available in any accessible format ([University of Washington](https://digital.lib.washington.edu/researchworks/handle/1773/2086)). Tactile graphics exist, but production is slow and costly because it needs specialist equipment and an experienced transcriber ([University of Edinburgh](https://www.ssc.education.ed.ac.uk/resources/vi&multi/Hinton/hinton8.html)). So teachers mostly do without.

## Why it needs F13 (and not an image generator)

A tactile sheet is made of exactly two things: **clean outlines** and **labels on named parts**. That is what Espresso returns.

- **Vector outlines.** Every part comes back as SVG shapes, so outlines are crisp at any size and can be traced, simplified and thickened to tactile line weights. A photo or PNG has no shapes to trace.
- **Named parts.** Espresso names what it draws (`data-part="cell-membrane"`, `<!--Left ventricle-->`). For the human heart it returned 17 parts: aorta, both atria and ventricles, the vena cavae, pulmonary artery and veins, four valves, papillary muscles and tendons. Those names become the braille key, the textures, the spoken labels and the facts. Nobody has to identify the parts by hand.

## How a diagram is built

```
topic ──► F13 Espresso: SVG with named parts
            └─► touch.js: render each named part on its own → which part covers every pixel
                 → merge same-named parts (12 chloroplasts = one key entry), drop specks, ignore the paper background
                 → per region: trace the outline (Moore tracing) → simplify (Douglas-Peucker) → 1 mm tactile path
                 → textures by size rank (plain, dots, diagonal, horizontal, grid, vertical, sparse dots)
                 → braille letter at each part's deepest interior point, or a leader line to the margin
                 → braille title + key (Grade 1 braille, 1.5 mm dots, 2.5 mm apart, 6 mm cells), A4 SVG
        ──► Tavily: research notes on the topic ──► Gemini: braille-friendly labels, one fact per part, long description
        ──► Gradium: spoken names and facts in the talking diagram (browser voice as fallback)
```

## Partner technologies (each one is load-bearing)

| Partner | What it does in Touch | Code |
|---|---|---|
| **F13 Espresso** | Draws the diagram as SVG with a name on every part, which drives the outlines, textures, braille key and talking labels | `server.mjs` (`callF13`), `public/touch.js` |
| **Google Gemini** | Writes short labels that fit braille, a fact per part a 12-year-old understands, and the alt text, grounded in Tavily's notes | `lib/describe.mjs` |
| **Tavily** | Researches the topic so labels and facts are accurate | `lib/describe.mjs` |
| **Gradium** | The voice of the talking diagram and the "read aloud" description | `lib/gradium.mjs`, `/api/voice` |
| **Aikido** | Security scanning of this repo; findings fixed (sanitised SVG parsing, CSP with inline-script hashes, HSTS, frame and sniffing protection, request limits) | `server.mjs` (`securityHeaders`) |

## Run it

Requires Node 20+.

```
cp .env.example .env      # fill in the keys you have
node --env-file=.env server.mjs
open http://localhost:5173
```

Showcase topics on the home page (plant cell, human heart, human eye, flower, water cycle, volcano) are cached: every F13 drawing and every Gemini/Tavily description is kept under `cache/`, so a diagram that was made once opens in about a second.

On a network with broken system DNS (we hit this at the venue), load the DNS-over-HTTPS fallback: `node --env-file=.env --import ./lib/doh.mjs server.mjs`.

### Printing

Print the sheet (🖨 Print / PDF, A4 landscape, no margins) onto **swell paper** (microcapsule paper) with an ordinary printer and pass it through a heater, or send the SVG to a braille embosser's graphics software. Black areas rise; textures stay distinguishable by touch.

### Environment

| Variable | Purpose |
|---|---|
| `F13_API_KEY`, `F13_API_URL`, `F13_MODEL` | F13 Espresso (OpenAI-compatible chat/completions endpoint, model `espresso`) |
| `GEMINI_API_KEY` (`GEMINI_MODEL`) | Labels, facts and descriptions (also the game studio) |
| `TAVILY_API_KEY` | Research notes for accurate facts |
| `GRADIUM_API_KEY` (`GRADIUM_VOICE`) | Voice |

## API (server.mjs)

| Endpoint | Does |
|---|---|
| `POST /api/generate {prompt, subject}` | F13 Espresso drawing, rate-limited (2 req/s), retried, cached on disk |
| `POST /api/describe {topic, parts[]}` | Tavily research + Gemini: `{title, summary, parts: [{name, label, fact}]}`, cached on disk |
| `POST /api/voice {text}` | Gradium TTS, WAV |

## Files

- `public/touch.html`, `public/touch.js`: Touch Diagrams (analysis, tactile sheet, braille, talking diagram)
- `public/parts.js`: shared F13-parts helpers (part names, rasterising, outline tracing, simplification)
- `lib/describe.mjs`: Tavily + Gemini descriptions; `lib/gradium.mjs`: voice
- `server.mjs`: static server, F13 proxy, routes, security headers

## Also in this repo: earlier experiments on the same F13 parts

We spent the first day exploring what named vector parts make possible. These still run:

- **`/studio`: Spawn**, a prompt-to-3D-game studio. F13 vectors are inflated into rigged, animated 3D characters (one bone per named part), with Gemini game design, chat edits, Lyria music, Gradium voice and ClickHouse scores (`public/index.html`, `public/spawn.js`, `public/genres.js`, `public/model.js`, `lib/designer.mjs`, `lib/coder.mjs`).
- **`/smash`: Smash Anything**: every named part of an F13 drawing becomes a Matter.js physics piece you knock down with a slingshot (`public/smash.js`).
- **`/learn`: Questlab**, kids' math and physics quests with F13-drawn casts (`public/learn.js`, `lib/lesson.mjs`).

## Credits

Braille follows standard Grade 1 (uncontracted) cells and common tactile-graphics dimensions. [three.js](https://threejs.org) and [Matter.js](https://brm.io/matter-js/) (MIT) power the experiments; Atkinson Hyperlegible (Braille Institute, OFL) is the Touch typeface. All diagrams are drawn at runtime by F13 Espresso.
