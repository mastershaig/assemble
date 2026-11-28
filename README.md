# Assemble: photo in, assembly manual out

**Big Berlin Hack · F13 track.** Upload a photo or sketch of a piece of furniture, or describe it in words. Assemble splits it into separate vector parts, works out the order they go together, and draws a **wordless IKEA-style manual**: a cover, a parts inventory with counts and hardware (screws, dowels, bolts), numbered steps where the next part arrives with an arrow while the rest of the piece is shown faintly, a finished page, and an **animated assembly**. Print it as PDF.

**Try it in 10 seconds, no keys needed:** the start page has a gallery of finished manuals (photos, sketches, words and absurd prompts) that open instantly from `public/examples/`. With keys, one click on any example chip runs the full pipeline live.

Tested end to end on real images in `public/samples/` (public domain / CC0): a side table, an antique bookcase, a modern wooden chair and a cube shelf (photos), and two line sketches (stool, Windsor chair), plus text descriptions (bookshelf, bedside table, bar stool…) and absurd ones (a time machine, a throne for a cat).

**Benchmarked against 99 real IKEA manuals** (66 product types): on the 53 products never used while improving, Assemble's manual matches IKEA's on hardware types (F1 56%), counts (56%), tools (70%), wall anchoring (87%) and step count (40%), overall **62%, up from 58%** for the first version. Ground truth is read automatically from each official PDF and agrees 96% with manuals read by hand. Details: [docs/BENCHMARK.md](docs/BENCHMARK.md), interactive at `/bench`.

## Why it matters

Small furniture and DIY brands, flat-pack sellers on marketplaces and makers ship products with poor or no instructions; good manuals take technical illustrators days, and every text-based manual has to be translated for every market. Wordless manuals avoid translation entirely, which is why IKEA uses them.

## How it works

```
photo / sketch ──► Gemini vision: object + parts ─┐
               ──► Gemini image: manual-style line art (same view) ─┴─► Gemini vision: where each part is
                                                                       ─► every pixel → its part → ImageTracer vectors per part
words ──► Gemini: parts ──► F13 Espresso: SVG with a name on every part ──► per-part outlines
parts ──► Gemini: assembly order, inventory counts, hardware (type, size, count), tools, people
      ──► pages: cover · inventory + hardware · step N = built parts (grey) + next parts (black) flying in on arrows · done
      ──► ▶ Play: the same steps animated
```

**Furniture knowledge base.** `lib/furniture-kb.json` describes how 44 furniture types are really assembled (pieces, hardware, tools, typical number of steps, safety notes): 14 written by hand (five verified against IKEA's printed manuals: LACK, MARIUS, KALLAX, BILLY, BEKVÄM) and 30 learned automatically from the train half of the benchmark. The photo is first matched to a type, and the plan follows that type's pattern. `docs/EVAL.md` compares generated manuals with IKEA's official PDFs, including an out-of-sample product.

**Photos plus context.** Add up to six photos (other angles, the parts laid out, the box label) and notes, typed or dictated ("80 cm wide, 12 cam locks, the legs screw in by hand"). The first photo is drawn; all photos and notes inform the plan, and notes override guesses.

**Edit by chat or voice.** Type or hold 🎙 and say a change ("merge steps 2 and 3", "use 8 screws", "call it SNÖFLINGA", "make the legs metal"): Gemini turns it into edits on the manual, or a new F13 drawing when the object itself changes. ↻ Regenerate makes a different version.

**F13's parts on screen.** For photos, ✏️ Redraw with F13 has F13 Espresso redraw the same object as named vector parts. The parts bar lists F13's `data-part` names; hovering one highlights that part in blue on every page. Pages open in a zoom viewer (scroll or pinch, drag, double-click). In the video, the parts arriving in each step carry their F13 names.

**Assemble anything.** Absurd prompts (a time machine, a throne for a cat, a rocket for hamsters) get a straight-faced manual with a Swedish name.

**Video explainer with a true 3D view.** ▶ Watch the video builds the piece from scratch, step by step, with captions (and optional Gradium narration); pause, step back and forth, scrub, change speed. The 3D button asks Gemini to rebuild the piece from boxes and cylinders in centimetres, and three.js plays the same assembly in 3D: drag to orbit 360°, or let it auto-rotate.

The parts engine (`public/engine.js`) is shared with **FIG.1**, which turns the same parts into numbered patent figures with an exploded view, DXF export and a visual prior-art check (`/fig1`, described below).

## Partner technologies

| Partner | What it does | Code |
|---|---|---|
| **F13 Espresso** | Draws furniture (and inventions) from words as SVG with named parts: the part structure behind steps, inventory and exploded views | `server.mjs` (`callF13`), `public/engine.js`, `public/diagram.js` |
| **Google Gemini** | Reads photos, redraws them as clean line art, locates parts, plans assembly order and hardware; in FIG.1 also compares patent drawings and writes the figure text | `lib/patent.mjs` |
| **Tavily** | Prior-art search across Google Patents (FIG.1) | `lib/patent.mjs` |
| **Gradium** | Narration of the video explainer (TTS) and hold-to-talk dictation of notes and chat edits (STT) | `lib/gradium.mjs`, `/api/voice`, `/api/listen` |
| **Aikido** | Security scanning of this repo; all findings fixed (no innerHTML sinks, sanitised SVG, strict CSP with script hashes, SRI on CDN scripts, SSRF allowlists, safe static serving, body limits, rate limiting). See [docs/SECURITY.md](docs/SECURITY.md) | `server.mjs` |

## Run it

```
cp .env.example .env      # fill in the keys you have
node --env-file=.env server.mjs
open http://localhost:5173          # Assemble   ·  /fig1 patent figures  ·  /touch tactile diagrams  ·  /studio game studio
```

Answers from F13, Gemini and Tavily are cached under `cache/`; a sample that ran once replays instantly. Add `--import ./lib/doh.mjs` on networks with broken system DNS.

---

# FIG.1: photo in, patent figures out (same engine)

**Big Berlin Hack · F13 track.** Upload a photo or sketch of an invention, or just describe it in words. FIG.1 makes **patent figures as real vectors**: black-line drawings within US patent sheet margins, every part numbered 10, 12, 14… with lead lines, a **live exploded view**, **CAD export (DXF, one layer per part)**, and a **visual prior-art check across all patents** on Google Patents.

Tested end to end on real photos (public-domain stapler, waiter's corkscrew and a 200-pixel garlic press, in `public/samples/`) and on text descriptions (snap mousetrap, flip-top bottle).

## The problem

- Patent drawings must follow strict rules: black, uniformly thick lines; reference numerals with lead lines; the same numeral for the same part in every figure; a sight of at most 17.6 × 24.4 cm ([37 CFR 1.84](https://www.ecfr.gov/current/title-37/chapter-I/subchapter-A/part-1/subpart-B/subject-group-ECFRc7605aa2d3f3782/section-1.84)). Non-compliant drawings stop an application until corrected ([USPTO](https://www.uspto.gov/incomplete-application)).
- Inventors pay for them: LegalZoom charges $399 for up to 4 sheets, illustrators $75–150 per page ([LegalZoom](https://www.legalzoom.com/business/intellectual-property/professional-patent-drawings-pricing.html), [DEV](https://dev.to/local_ai_28441e061d716cb1/hire-a-patent-illustrator-or-draw-it-yourself-cost-structure-decision-table-and-a-hybrid-workflow-eb6)), and before that they want to know whether something similar is already patented.

## What makes it different

- **Parts, not pixels.** Every part is its own vector group, so it can be numbered, pulled apart in the exploded view, and exported to CAD as its own layer.
- **Two ways in.** From a **photo**: Gemini redraws it as patent line art in the same view, Gemini vision locates each part, and each part is vectorised on its own (ImageTracer). From **words**: **F13 Espresso** draws the invention directly as named vector parts (F13's API takes text only, so photos go through Gemini first).
- **Prior art you can see.** Tavily searches Google Patents' full database; we read each result's number, title, abstract and first drawing, and Gemini compares those drawings with your FIG. 1 part by part ("85% similar · shared: staple magazine channel, pivoting upper lever arm · different: curved plastic handle cap").
- **The text too.** Gemini writes the Brief Description of the Drawings, a Detailed Description paragraph citing every numeral, and the numeral list, ready to paste.

## How it works

```
photo ──► Gemini vision: title, parts, search query ─┐
      ──► Gemini image: patent line art (same view) ─┼─► Gemini vision: part boxes ─► pixels → smallest box → per-part ImageTracer vectors
words ──► Gemini: parts ──► F13 Espresso: SVG with named parts ──► per-part outlines (render each part alone, trace, simplify)
                 └─► numerals 10, 12, 14… · FIG. 1 (assembled) · FIG. 2 (exploded, live slider, dash-dot alignment lines)
                     · US Letter sheets inside 37 CFR 1.84 margins · SVG / PDF / DXF (POLYLINE per outline, layer per part, TEXT numerals)
query ──► Tavily (patents.google.com) ──► number, title, abstract, first drawing ──► Gemini vision: similarity, shared, different
```

Draft figures for discussion with a patent attorney or draftsperson; not legal advice.

## Partner technologies (each one is load-bearing)

| Partner | What it does in FIG.1 | Code |
|---|---|---|
| **F13 Espresso** | Draws an invention from words as SVG with a name on every part: the part structure behind numerals, exploded view and CAD layers | `server.mjs` (`callF13`), `public/diagram.js`, `public/patent.js` |
| **Google Gemini** | Reads the photo, redraws it as patent line art, locates parts, compares prior-art drawings, writes the drawing text | `lib/patent.mjs` |
| **Tavily** | Searches Google Patents for prior art | `lib/patent.mjs` (`priorArt`) |
| **Aikido** | Security scanning; all findings fixed (no innerHTML sinks, sanitised SVG, strict CSP with script hashes, SRI on CDN scripts, SSRF allowlists, safe static serving, body limits, rate limiting). See [docs/SECURITY.md](docs/SECURITY.md) | `server.mjs` |

## Run it

Requires Node 22+ (no npm dependencies).

```
cp .env.example .env      # fill in the keys you have
node --env-file=.env server.mjs
open http://localhost:5173
```

Every F13, Gemini and Tavily answer is cached under `cache/`, so a sample that ran once replays instantly. On a network with broken system DNS (we hit this at the venue), add `--import ./lib/doh.mjs`.

### API (FIG.1)

| Endpoint | Does |
|---|---|
| `POST /api/patent/photo {image}` | Gemini vision: `{title, object, parts[], description, query}` |
| `POST /api/patent/lineart {image}` | Gemini image: patent line art of the photo |
| `POST /api/patent/locate {image, parts[]}` | Gemini vision: part boxes and lead-line points |
| `POST /api/patent/plan {description}` | Gemini: title, object, parts, query (description mode) |
| `POST /api/generate {prompt}` | F13 Espresso drawing, rate-limited, retried, cached |
| `POST /api/patent/prior {query}` | Tavily over Google Patents: number, title, date, abstract, first drawing |
| `POST /api/patent/compare {fig, title, parts, items}` | Gemini vision: similarity, shared, different, summary |
| `POST /api/patent/spec {title, figures, parts}` | Brief description, detailed description, numerals |
| `GET /api/patimg?u=` | Proxy for Google patent images only (same-origin images under the CSP) |

---

# Also built on the same engine: Touch Diagrams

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

Requires Node 22+ (no npm dependencies).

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
