# Assemble: photo in, assembly manual out

**Big Berlin Hack · F13 track.** Snap a photo of a piece of furniture (or anything else), add what you know, or just describe it in words. **F13 Espresso redraws it as separate, named vector parts**, Assemble works out the order a person would put them together, and you get a **wordless IKEA-style manual**: a cover, a parts inventory with counts and hardware (screws, dowels, cam locks), numbered steps where the next part flies in on an arrow, a finished page, a **step-by-step video with narration**, and a **3D view** you can orbit. Print it as PDF, or change it by chatting or speaking.

**Try it in 10 seconds, no keys needed:** the start page has a gallery of finished manuals (photos, sketches, words and absurd prompts) that open instantly from `public/examples/`. With keys, one click on any example runs the full pipeline live.

Tested on real images in `public/samples/` (public domain / CC0): a side table, an antique bookcase, a wooden chair, a cube shelf, a puppy (yes: VALPEN, 11 parts, assembled with dowels), and two line sketches, plus descriptions (bookshelf, bedside table…) and absurd prompts (a time machine, a throne for a cat).

**Benchmarked against real manuals.** 99 IKEA products across 66 types: on the 53 products never used while improving, the generated manual matches IKEA's on hardware types (F1 56%), counts (56%), tools (70%), wall anchoring (87%) and number of steps (40%); overall **62%**, up from 58% for the first version (v2 scored 61%; v3 traded a little anchoring and step accuracy for better hardware). Ground truth is read automatically from each official PDF; on 8 manuals read by hand it agreed 96%. Details: [docs/BENCHMARK.md](docs/BENCHMARK.md), interactive at `/bench`.

## Why it matters

Small furniture and DIY brands, marketplace sellers and makers ship products with poor or no instructions; good manuals take technical illustrators days, and every text manual must be translated for every market. Wordless manuals need no translation, which is why IKEA uses them. Assemble makes one from a photo in under a minute.

## How it works

```
photo(s) + notes ─┬─► F13 Espresso (reference image): the photo redrawn as an SVG, every piece a named part ─► per-part vectors
                  │      (fallback when F13 finds < 3 parts: Gemini manual-style line art → Gemini part boxes → ImageTracer per part)
                  ├─► Gemini vision: object, pieces, product name, furniture type (from the knowledge base)
                  └─► Tavily: the product looked up online (assembly instructions, hardware) as a hint for the planner
words ──► Gemini: object + pieces ──► F13 Espresso: SVG with a name on every part ──► per-part vectors
parts ──► Gemini planner + furniture knowledge base: assembly order, inventory counts, hardware, tools, people, safety notes
      ──► pages: cover · inventory + hardware · step N = built parts (grey) + next parts (black) flying in on arrows · done
      ──► video (Gradium narration) · 3D block model (Gemini → three.js) · chat and voice edits (Gemini, Gradium speech-to-text)
```

**F13 everywhere.** F13 Espresso draws every manual: from the photo itself (its new reference-image prompting) or from words. Its part names become the parts bar (hover one to highlight that part on every page), the labels in the video, and the inventory. Pages open in a zoom viewer (scroll or pinch, drag, double-click).

**Furniture knowledge base.** `lib/furniture-kb.json` describes how 44 furniture types are really assembled (pieces, hardware, tools, typical number of steps, safety notes): 14 written by hand (five verified against IKEA's printed manuals: LACK, MARIUS, KALLAX, BILLY, BEKVÄM) and 30 learned automatically from the train half of the benchmark. `docs/EVAL.md` compares generated manuals with IKEA's official PDFs.

**Photos plus context.** Add up to six photos (other angles, the parts laid out, the box label) and notes, typed or dictated ("80 cm wide, 12 cam locks, the legs screw in by hand"). The first photo is drawn; all photos and notes inform the plan, and notes override guesses. When the photo or notes name a product, Tavily looks it up and the sources are linked on the result.

**Edit by chat or voice.** Type, or hold the mic and say a change ("merge steps 2 and 3", "use 8 screws", "call it SNÖFLINGA", "make the legs metal"): Gemini turns it into edits on the manual, or a new F13 drawing when the object itself changes. Regenerate makes a different version.

**Assemble anything.** A puppy, a time machine, a throne for a cat: everything gets a straight-faced flat-pack manual with a Swedish name.

**Video with a true 3D view.** Watch the video builds the piece from scratch, step by step, with captions and Gradium narration; pause, step, scrub, change speed. The 3D button has Gemini rebuild the piece from boxes and cylinders in centimetres, and three.js plays the same assembly in 3D: drag to orbit 360°, or let it auto-rotate.

## Partner technologies

| Partner | What it does | Code |
|---|---|---|
| **F13 Espresso** | Redraws the photo (reference-image prompting) or draws from words, as SVG with a name on every part: the part structure behind steps, inventory, labels and video | `lib/f13.mjs`, `public/engine.js` (`f13Groups`), `public/diagram.js` |
| **Google Gemini** | Reads photos and notes, redraws them as manual line art, locates parts, plans the assembly with the knowledge base, turns chat requests into edits, builds the 3D block model | `lib/vision.mjs`, `lib/manual.mjs`, `lib/gemini.mjs` |
| **Gradium** | Narration of the video explainer (TTS) and hold-to-talk dictation of notes and chat edits (STT) | `lib/gradium.mjs`, `lib/voice.mjs` |
| **Tavily** | Looks the product up online (assembly instructions, hardware) as a hint for the planner; sources linked on the result | `lib/research.mjs` |
| **Aikido** | Security scanning of this repo; all findings fixed (no innerHTML sinks, sanitised SVG, strict CSP with script hashes, SRI on CDN scripts, safe static serving, body limits, rate limiting). See [docs/SECURITY.md](docs/SECURITY.md) | `lib/http.mjs`, `lib/static.mjs`, `public/svg.js` |

## Run it

Requires Node 22+. No npm dependencies.

```
cp .env.example .env      # F13_API_KEY, GEMINI_API_KEY, GRADIUM_API_KEY, TAVILY_API_KEY
npm start                 # or: npm run start:doh  (DNS-over-HTTPS, for networks with broken DNS)
open http://localhost:5173
npm test                  # unit tests (node:test)
```

Every F13, Gemini, Gradium and Tavily answer is cached under `cache/`, so anything that ran once replays instantly. Without keys, the gallery of finished manuals still works.

## API

| Endpoint | Does |
|---|---|
| `POST /api/vision/describe {image, extras?, context?}` | Gemini vision: object, pieces, description, furniture category |
| `POST /api/vision/lineart {image}` | Gemini image: manual-style line art of the photo |
| `POST /api/vision/locate {image, parts}` | Gemini vision: where each piece is in the line art |
| `POST /api/vision/plan {description}` | Gemini: object and pieces from words |
| `POST /api/f13/draw {prompt, image?}` | F13 Espresso SVG with named parts, from words or a reference photo (rate-limited, retried, cached) |
| `POST /api/research {subject}` | Tavily: the product's assembly instructions and hardware found online, with sources |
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
| `lib/f13.mjs`, `lib/gemini.mjs`, `lib/gradium.mjs`, `lib/voice.mjs`, `lib/research.mjs`, `lib/cache.mjs` | Model and search clients, and the disk cache |
| `lib/http.mjs`, `lib/static.mjs` | Body limits, JSON parsing, CSP, safe static serving |
| `public/engine.js`, `public/diagram.js`, `public/outline.js`, `public/svg.js` | Parts engine: photo → per-part vectors, F13 SVG → named regions, outline tracing, safe SVG |
| `public/assemble/` | The app: `main.js` (wiring), `composer.js`, `pipeline.js`, `assembly-plan.js`, `manual-edits.js`, `manual-pages.js`, `scene2d.js`, `player.js`, `scene3d.js`, `assistant.js`, `dictation.js`, `narration.js`, `examples.js` … |
| `scripts/bench/` | The IKEA benchmark: collect, ground truth, run, score, learn the knowledge base, report |
| `test/` | Unit tests for the server, knowledge base, scoring, outline tracing and manual logic |

## Credits

Sample photos and sketches are public domain or CC0 (see `public/samples/CREDITS.md`). [three.js](https://threejs.org) and [ImageTracer](https://github.com/jankovicsandras/imagetracerjs) (MIT / public domain) run in the browser. IKEA manuals used for the benchmark are copyrighted and stay local; only metrics are published.
