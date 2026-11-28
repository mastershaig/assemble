# Assemble: photo in, assembly manual out

**Big Berlin Hack · F13 track.** Upload a photo or sketch of a piece of furniture, or describe it in words. Assemble splits it into separate vector parts, works out the order they go together, and draws a **wordless IKEA-style manual**: a cover, a parts inventory with counts and hardware (screws, dowels, bolts), numbered steps where the next part arrives with an arrow while the rest of the piece is shown faintly, a finished page, and an **animated assembly**. Print it as PDF.

**Try it in 10 seconds, no keys needed:** the start page has a gallery of finished manuals (photos, sketches, words and absurd prompts) that open instantly from `public/examples/`. With keys, one click on any example chip runs the full pipeline live.

Tested end to end on real images in `public/samples/` (public domain / CC0): a side table, an antique bookcase, a modern wooden chair and a cube shelf (photos), and two line sketches (stool, Windsor chair), plus text descriptions (bookshelf, bedside table, bar stool…) and absurd ones (a time machine, a throne for a cat).

**Benchmarked against 99 real IKEA manuals** (66 product types): on the 53 products never used while improving, Assemble's manual matches IKEA's on hardware types (F1 56%), counts (56%), tools (70%), wall anchoring (87%) and step count (40%), overall **62%, up from 58%** for the first version. Ground truth is read automatically from each official PDF and agrees 96% with manuals read by hand. Details: [docs/BENCHMARK.md](docs/BENCHMARK.md), interactive at `/bench`.

## Why it matters

Small furniture and DIY brands, flat-pack sellers on marketplaces and makers ship products with poor or no instructions; good manuals take technical illustrators days, and every text-based manual has to be translated for every market. Wordless manuals avoid translation entirely, which is why IKEA uses them.

## How it works

```
photo / sketch ──► Gemini vision: object + pieces ─┐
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

## Partner technologies

| Partner | What it does | Code |
|---|---|---|
| **F13 Espresso** | Draws furniture from words as SVG with a name on every part: the part structure behind steps, inventory, labels and video. Also redraws photo manuals as named parts | `lib/f13.mjs`, `public/engine.js` (`f13Groups`), `public/diagram.js` |
| **Google Gemini** | Reads photos and notes, redraws them as manual line art, locates parts, plans the assembly with the knowledge base, turns chat requests into edits, builds the 3D block model | `lib/vision.mjs`, `lib/manual.mjs`, `lib/gemini.mjs` |
| **Gradium** | Narration of the video explainer (TTS) and hold-to-talk dictation of notes and chat edits (STT) | `lib/gradium.mjs`, `lib/voice.mjs` |
| **Aikido** | Security scanning of this repo; all findings fixed (no innerHTML sinks, sanitised SVG, strict CSP with script hashes, SRI on CDN scripts, safe static serving, body limits, rate limiting). See [docs/SECURITY.md](docs/SECURITY.md) | `lib/http.mjs`, `lib/static.mjs`, `public/svg.js` |

## Run it

Requires Node 22+. No npm dependencies.

```
cp .env.example .env      # F13_API_KEY, GEMINI_API_KEY, GRADIUM_API_KEY
npm start                 # or: npm run start:doh  (DNS-over-HTTPS, for networks with broken DNS)
open http://localhost:5173
npm test                  # unit tests (node:test)
```

Every F13, Gemini and Gradium answer is cached under `cache/`, so anything that ran once replays instantly. Without keys, the gallery of finished manuals still works.

## API

| Endpoint | Does |
|---|---|
| `POST /api/vision/describe {image, extras?, context?}` | Gemini vision: object, pieces, description, furniture category |
| `POST /api/vision/lineart {image}` | Gemini image: manual-style line art of the photo |
| `POST /api/vision/locate {image, parts}` | Gemini vision: where each piece is in the line art |
| `POST /api/vision/plan {description}` | Gemini: object and pieces from words |
| `POST /api/f13/draw {prompt}` | F13 Espresso SVG with named parts (rate-limited, retried, cached) |
| `POST /api/manual/assembly {object, parts, category?, variant?, context?}` | Assembly plan: steps, inventory, hardware, tools, people, Swedish name |
| `POST /api/manual/edit {manual, request}` | Chat or voice request → typed edits |
| `POST /api/manual/model3d {object, parts, category?, image?}` | 3D block model in centimetres |
| `POST /api/voice/speak {text}` / `POST /api/voice/listen` (PCM) | Gradium TTS / speech-to-text |

## Code map

| Path | What it is |
|---|---|
| `server.mjs` | Bootstrap: security headers, rate limit, route table, static files |
| `lib/routes.mjs` | Every API route with its input validation |
| `lib/vision.mjs`, `lib/manual.mjs`, `lib/kb.mjs` | Understanding the photo, planning the assembly, the furniture knowledge base |
| `lib/f13.mjs`, `lib/gemini.mjs`, `lib/gradium.mjs`, `lib/voice.mjs`, `lib/cache.mjs` | Model clients and the disk cache |
| `lib/http.mjs`, `lib/static.mjs` | Body limits, JSON parsing, CSP, safe static serving |
| `public/engine.js`, `public/diagram.js`, `public/outline.js`, `public/svg.js` | Parts engine: photo → per-part vectors, F13 SVG → named regions, outline tracing, safe SVG |
| `public/assemble/` | The app: `main.js` (wiring), `composer.js`, `pipeline.js`, `assembly-plan.js`, `manual-edits.js`, `manual-pages.js`, `scene2d.js`, `player.js`, `scene3d.js`, `assistant.js`, `dictation.js`, `narration.js`, `examples.js` … |
| `scripts/bench/` | The IKEA benchmark: collect, ground truth, run, score, learn the knowledge base, report |
| `test/` | Unit tests for the server, knowledge base, scoring, outline tracing and manual logic |

## Credits

Sample photos and sketches are public domain or CC0 (see `public/samples/CREDITS.md`). [three.js](https://threejs.org) and [ImageTracer](https://github.com/jankovicsandras/imagetracerjs) (MIT / public domain) run in the browser. IKEA manuals used for the benchmark are copyrighted and stay local; only metrics are published.
