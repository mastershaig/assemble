# Submission: Assemble (Big Berlin Hack · F13 track)

Copy-paste text for the submission form.

## Project name

Assemble

## One-liner

Upload a photo of any piece of furniture — from any brand, any shop — and get a step-by-step 3D assembly guide with a printable wordless manual: every board flies into place with the right dowels, cam locks and screws, drawn by F13 Espresso.

## Description

Image generation gives you a flat picture. F13 Espresso gives you **structure**: an SVG where every piece has a name. Assemble treats that output as data, not decoration — and builds an entire product experience on top of it.

Upload a photo of any piece of furniture, from any brand or shop. Gemini reads the photo and measures every board in centimetres. A joinery engine works out how each board joins the next — dowels, cam locks, screws, hinges, drawer runners — the order a person builds it in (the way real flat-pack manuals do it: dowels in, board on, locks turned), and checks that every step physically stands up. The result is a **3D guide** where each step's parts fly into place, hardware call-outs show where every fitting goes, and the matching A4 manual sheets sit below it, ready to print or add to a product listing. Drag to orbit it 360°.

**F13 Espresso is the engine.** It draws the finished build on every guide's cover and every fitting and tool icon (dowel, cam lock, hinge, allen key…) as named SVG parts. Those names drive the inventory counts, the hardware assignments, the step labels, the video captions and the quality gate: a part SVG that actually shows the whole piece is caught from the name mismatch and redrawn. Names → counts, fittings, order, animation, error correction: **F13's vector structure drives every layer of the product.**

You can change any guide by chatting or speaking: "make the legs splayed like in the photo", "four doors, not two", "add more screw details" — attach more photos so it sees what you mean. **Gradium** narrates the steps and takes voice input. **Tavily** looks the product up online as a hint for the planner.

**Benchmarked against 311 real assembly manuals** (IKEA, JYSK, Ameriwood; 128 product types). From the photo alone, the generated plan matches the official manual **63% overall** on products never seen during development; with the seller's fittings list, **83%**. Wall anchoring is correct 89% of the time. Ground truth from each PDF agrees 96% with manuals read by hand. Dashboard at `/bench`.

We also trained two models of our own with **distil labs**, scored on held-out data: a 2B chat-edit model that powers the guide's chat (76% exact edits vs Gemini's 72%, about half the latency, Gemini as fallback), and a 9B furniture planner trained on 142 real assembly manuals that scores 67.8% vs our planner's 63.1% on the 166 unseen benchmark products, on a par with Claude Opus (not yet switched on).

## Partner technologies

1. **F13 Espresso**: the core engine. Photo (reference image) or words → SVG with named parts. Draws the finished build, all fitting and tool icons. Its part names drive the inventory, the step plan, the quality gate, the labels and the video.
2. **Google Gemini** (gemini-3.5-flash, embeddings): reads photos, measures boards, adapts proven designs, plans assemblies, chat changes, the 360° block model, similarity search over 2,225 products.
3. **Gradium**: spoken narration (TTS) and hold-to-talk voice for notes and changes (STT).
4. **Tavily**: looks the product up online (assembly instructions, hardware) as a planner hint; sources linked on the result.
5. **Aikido**: security scanning; all findings fixed (see `docs/SECURITY.md`).
6. **distil labs**: two of our own models. A 2B chat-edit model, live in the app's chat (76% exact edits vs Gemini's 72% on held-out requests, about half the latency, Gemini as fallback), and a 9B furniture planner trained on 142 real manuals (67.8% vs our planner's 63.1% on 166 unseen products).

## Links

- Repo: https://github.com/mastershaig/assemble
- Video: _(add Loom/YouTube link)_
- Live: _(add the deployed link)_
- Run locally: `cp .env.example .env` (add keys) → `npm start` → http://localhost:5173. The gallery works without any keys.

## For the judges: what to click

1. **Chest of drawers** in the gallery → start building → step through → drag to orbit → scroll down to the manual sheets.
2. **Tall bookcase** → watch the shelves drop in with their dowels and cam locks.
3. **Change it**: type "make the legs splayed" or "add a back panel", or attach a second photo.
4. Upload your own furniture photo from any shop.
5. `/bench` for the benchmark dashboard (311 real manuals, 128 product types).

## Side challenges

- **Aikido · Most Secure Build:** screenshot of the final Aikido report (rescan first).
- **Gradium:** spoken narration plus speech-to-text editing.
