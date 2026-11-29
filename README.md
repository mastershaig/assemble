# Assemble

**One photo in. A full assembly guide out.**

Upload a photo of *any* piece of furniture — from any brand, any shop, any angle — and Assemble turns it into a **step-by-step 3D assembly guide** with a **printable wordless manual**, ready in under a minute. Every board flies into place in the right order, with the exact dowels, cam locks and screws it needs. Drag to orbit it 360°. Print the manual as PDF, or hand the link to a customer.

**No keys needed to explore:** the gallery on the start page opens seven finished guides instantly.

https://github.com/user-attachments/assets/placeholder-video

---

## The idea

Image generation gives you a flat picture. F13 Espresso gives you **structure**: an SVG where every piece has a name. That changes everything.

A part called `side-panel` can be counted ("2 × side panel"), fitted ("4 dowels + 2 cam locks join it to the bottom"), ordered ("step 1: stand the sides up"), animated ("the panel flies in from the left") and checked ("does the cabinet stand up after this step?"). Pixels can't do any of that.

Assemble is what happens when you treat F13's output as **data, not decoration**:

| F13 gives us | Assemble turns it into |
|---|---|
| A named SVG part | An inventory line with a count |
| Part names like `drawer-front` | The hardware that attaches it (cam locks + runner) |
| A reference-image redrawing | A per-part vector library for the whole guide |
| Part-name mismatches (a "shelf" SVG that shows the whole bookcase) | An automatic quality gate: bad drawings are caught and redrawn |

This is not a wrapper around an API. F13's vector output is the **engine** of the entire experience.

## Why it matters

Small furniture brands, marketplace sellers and makers ship products with poor or no instructions. A good manual takes a technical illustrator days, and every text version must be translated for every market. **Wordless manuals need no translation** — but until now only the biggest brands could afford them.

Assemble makes one from a photo.

## What you get

- **The 3D guide.** A cover with the finished piece, then one step at a time: boards fly in, hardware call-outs show where each dowel and cam lock goes, and the panel lists what you need. Drag to turn the whole thing around; replay, pause, slow it down.
- **The printable manual.** Below the guide: cover, everything-in-the-box page with counts, one sheet per step. Print as PDF or open the clean "Manual" page, ready to drop into a product listing.
- **Edit by chat or voice.** "Make the legs splayed like in the photo", "four doors, not two", "add more screw details" — the guide rebuilds. Attach more photos so it sees what you mean. Hold the mic to speak instead of type.
- **360° view.** Gemini rebuilds the piece from boxes and cylinders in centimetres; three.js plays the same assembly in 3D. Drag to orbit; auto-rotate.

## How it works

```
photo(s) + notes
  └─► Gemini vision: the main item only (cropped from the room), what it is,
      how many doors / drawers / shelves / legs it has
  └─► Gemini: every board with its size in cm, read off the photo
  └─► joinery engine: how each board joins the next (dowels, cam locks,
      screws, hinges, runners), the order a person builds it in, and a
      physics check that every step stands up
  └─► F13 Espresso: the finished build, every fitting and tool icon, drawn
      as named SVG parts
  └─► the planner engine turns that into the 3D guide + manual sheets
Tavily looks the product up online as a hint for the planner.
Gradium narrates the steps and takes voice input.
```

### F13 Espresso is everywhere

F13 draws the finished build on every guide's cover and every fitting and tool icon (dowel, cam lock, hinge, allen key, drill…). Its part names drive the inventory counts, the hardware assignments, the step labels, the video captions and the quality gate. When a drawing comes back wrong — a part SVG that actually shows the whole piece — F13's own part names catch the mismatch and the drawing is replaced by the part traced from the photo. Structured output as its own quality control.

### Benchmarked against 311 real assembly manuals

We collected 311 products with official assembly manuals from three brands (IKEA, JYSK, Ameriwood) across 128 product types. From the photo alone — exactly what a user uploads — the generated plan matches the real manual **63% overall** on products never seen during development. With the seller's fittings list (information a seller already has), that jumps to **83%**. Wall anchoring is correct **89% of the time**. Ground truth read automatically from each PDF agrees 96% with manuals read by hand.

Four iterations, each trained only on one half and tested on the other. Full methodology and per-product tables: [docs/BENCHMARK.md](docs/BENCHMARK.md), interactive at `/bench`.

| | Overall | Fittings | Counts | Tools | Wall anchor | Steps |
|---|---|---|---|---|---|---|
| Photo only (unseen products) | **65%** | 56% | 56% | 70% | 87% | 55% |
| + seller's fittings list | **84%** | 85% | 95% | 86% | 92% | 59% |

## Partner technologies

| Partner | Role | Where |
|---|---|---|
| **F13 Espresso** | The core. Redraws photos and draws from words as SVG with a name on every part. Draws the finished build, every fitting icon — its part names drive the inventory, the step plan, the quality gate, the labels and the video. | `lib/f13.mjs`, `public/engine.js`, `public/assemble/f13-art.js`, `flat-guide.js` |
| **Google Gemini** | Reads photos, measures boards, adapts proven designs, plans assemblies, chat edits, the 360° block model, embeddings for similarity search over 2,225 products | `lib/vision.mjs`, `lib/pieces.mjs`, `lib/spec.mjs`, `lib/adapt.mjs`, `lib/manual.mjs`, `lib/embed.mjs` |
| **Gradium** | Spoken step narration (TTS) and hold-to-talk voice for notes and chat changes (STT) | `lib/gradium.mjs`, `lib/voice.mjs` |
| **Tavily** | Looks the product up online (assembly instructions, hardware) as a planner hint; sources linked on the result | `lib/research.mjs` |
| **Aikido** | Security scanning; all findings fixed (no innerHTML, sanitised SVG, CSP with script hashes, SRI, body limits, rate limiting). See [docs/SECURITY.md](docs/SECURITY.md) | `lib/http.mjs`, `lib/static.mjs`, `public/svg.js` |

We trained two of our own models with **distil labs** (a large GLM-5.3 model as teacher), each scored on held-out data it never saw:

- **Chat edits (live in the app):** a Qwen3.5-2B that turns a typed or spoken request into typed manual edits. It makes the exact right edit **76%** of the time vs Gemini's **72%**, with about half the latency (≈1 s); requests that resemble training examples were removed from the test set so the score is not flattered. The app asks it first and falls back to Gemini (`lib/edit-model.mjs`).
- **Furniture planner (trained, not yet switched on):** a Qwen3.5-9B trained on 142 real assembly manuals (IKEA, JYSK, Ameriwood; train half only). On the 166 unseen products of our benchmark it scores **67.8%** vs our planner's **63.1%** (+4.7, 95% CI +2.6 to +6.9), on a par with Claude Opus (68.8%). Synthetic manuals made it worse; real manuals are what helped.

Pipelines and run logs: `distil/` and `distil-planner/`.

## Run it

Requires Node 22+. **Zero npm dependencies.**

```bash
cp .env.example .env      # F13_API_KEY, GEMINI_API_KEY, GRADIUM_API_KEY, TAVILY_API_KEY
npm start                 # or: npm run start:doh  (DNS-over-HTTPS for broken networks)
open http://localhost:5173
npm test                  # 82 unit tests (node:test)
```

Every F13, Gemini, Gradium and Tavily response is cached under `cache/`, so anything that ran once replays instantly. `NO_CACHE=1` to ask again. Without any keys the gallery still works.

## API

| Endpoint | What it does |
|---|---|
| `POST /api/vision/describe` | Gemini vision: the object, its pieces, furniture category |
| `POST /api/vision/lineart` | Gemini: manual-style line art of the photo |
| `POST /api/vision/locate` | Gemini: where each piece is in the image |
| `POST /api/vision/plan` | Gemini: object and pieces from a text description |
| `POST /api/f13/draw` | F13 Espresso: SVG with named parts, from words or a reference photo |
| `POST /api/research` | Tavily: assembly instructions and hardware found online |
| `POST /api/manual/assembly` | The full assembly plan: steps, inventory, hardware, tools, safety |
| `POST /api/manual/edit` | Chat or voice request → typed edits on the manual |
| `POST /api/manual/model3d` | 3D block model in centimetres for the 360° view |
| `POST /api/voice/speak` | Gradium TTS |
| `POST /api/voice/listen` | Gradium speech-to-text |

## Code map

| Path | What it is |
|---|---|
| `server.mjs`, `lib/routes.mjs`, `lib/http.mjs`, `lib/static.mjs` | Server: security headers, rate limits, API routes, safe static files |
| `lib/vision.mjs`, `lib/pieces.mjs`, `lib/spec.mjs`, `lib/custom-spec.mjs`, `lib/adapt.mjs` | Reading the photo, measuring boards, building a product spec |
| `lib/manual.mjs`, `lib/rules.mjs`, `lib/kb.mjs` | Assembly planning, step rules, the furniture knowledge base |
| `lib/f13.mjs`, `lib/gemini.mjs`, `lib/embed.mjs`, `lib/gradium.mjs`, `lib/research.mjs`, `lib/cache.mjs` | Model clients, search, disk cache |
| `public/assemble/pipeline.js` | The pipeline: photo → guide, with fallbacks |
| `public/assemble/joinery.js`, `precise.js`, `iso.js` | Joints, fittings, build order, physics checks |
| `public/assemble/guide.js`, `manual-book.js`, `guide-chat.js` | The guide page, manual sheets, chat |
| `public/assemble/flat-guide.js`, `orbit-view.js`, `scene3d.js`, `f13-art.js` | The guide renderer, 360° view, F13 drawings |
| `public/vendor/planner/` | The 3D planner engine (MIT, see `THIRD_PARTY_NOTICES.md`) |
| `scripts/bench/` | Benchmark: collect, ground truth, run, score, report |
| `distil/`, `distil-planner/` | Our two distil labs models: training data, runs and scores |
| `lib/edit-model.mjs` | Calls our chat-edit model, with Gemini as fallback |
| `test/` | 82 unit tests |

## For the judges

1. Open **Chest of drawers** in the gallery → start building → drag to orbit → scroll down to the manual sheets.
2. Open **Tall bookcase** → watch the shelves drop in with their dowels and cam locks.
3. On any guide, type a change: "make the legs splayed" or "add a back panel" or attach a second photo.
4. Upload your own furniture photo from any shop.
5. Open `/bench` for the interactive benchmark dashboard (311 manuals, 128 product types).

## Credits

Sample photos are public domain / CC0 (see `public/samples/CREDITS.md`). [three.js](https://threejs.org) and [ImageTracer](https://github.com/jankovicsandras/imagetracerjs) run in the browser. Third-party code and its licence: `THIRD_PARTY_NOTICES.md`. Brand manuals and photos used for the benchmark are copyrighted and stay local; only metrics are published.
