# Submission: Assemble (Big Berlin Hack · F13 track)

Copy-paste text for the submission form.

## Project name

Assemble

## One-liner

Upload a photo of any furniture and get a step-by-step 3D assembly guide with a printable wordless manual; anything else — a car, a puppy, a time machine — is drawn part by part by F13 Espresso and assembled like a scale-model kit.

## Description

Image generation gives you a flat picture. F13 Espresso gives you **structure**: an SVG where every piece has a name. Assemble treats that output as data, not decoration — and builds an entire product experience on top of it.

Upload a photo of any piece of furniture, from any brand or shop. Gemini reads the photo and measures every board in centimetres. A joinery engine works out how each board joins the next — dowels, cam locks, screws, hinges, drawer runners — the order a person builds it in (the way real flat-pack manuals do it: dowels in, board on, locks turned), and checks that every step physically stands up. The result is a **3D guide** where each step's parts fly into place, hardware call-outs show where every fitting goes, and the matching A4 manual sheets sit below it, ready to print or add to a product listing. Drag to orbit it 360°.

**F13 Espresso is the engine.** It draws the finished build on every guide, every fitting and tool icon (dowel, cam lock, hinge, allen key…), and for anything that is not furniture the *entire* guide: it redraws the photo (reference-image prompting) as an SVG where every piece is a separate, named vector part. Those parts come together step by step like a scale-model kit, each part drawn whole for the parts list, with a 360° block model from every side. F13's part names are also the quality gate: a "foreleg" SVG that names the ears and the tail is the whole puppy, so it is replaced by the part traced from the photo. Names → counts, fittings, order, animation, error correction: **F13's vector structure drives every layer of the product.**

You can change any guide by chatting or speaking: "make the legs splayed like in the photo", "four doors, not two", "add more screw details" — attach more photos so it sees what you mean. **Gradium** narrates the steps and takes voice input. **Tavily** looks the product up online as a hint for the planner.

**Benchmarked against 311 real assembly manuals** (IKEA, JYSK, Ameriwood; 128 product types). From the photo alone, the generated plan matches the official manual **63% overall** on products never seen during development; with the seller's fittings list, **83%**. Wall anchoring is correct 89% of the time. Ground truth from each PDF agrees 96% with manuals read by hand. Dashboard at `/bench`.

We also trained a 2B model with **distil labs** (Gemini as teacher) that turns chat requests into typed manual edits as accurately as Gemini (74.7% vs 74.1%) at half the latency.

## Partner technologies

1. **F13 Espresso**: the core engine. Photo (reference image) or words → SVG with named parts. Draws the finished build, all fitting icons, every part of non-furniture guides. Its part names drive the inventory, the step plan, the quality gate, the labels and the video.
2. **Google Gemini** (gemini-3.5-flash, embeddings): reads photos, measures boards, adapts proven designs, plans assemblies, chat changes, the 360° block model, similarity search over 2,225 products.
3. **Gradium**: spoken narration (TTS) and hold-to-talk voice for notes and changes (STT).
4. **Tavily**: looks the product up online (assembly instructions, hardware) as a planner hint; sources linked on the result.
5. **Aikido**: security scanning; all findings fixed (see `docs/SECURITY.md`).
6. **distil labs**: trained a 2B chat-edit model from Gemini's outputs — 74.7% correct at half the latency.

## Links

- Repo: https://github.com/mastershaig/assemble
- Video: _(add Loom/YouTube link)_
- Live: _(add the deployed link)_
- Run locally: `cp .env.example .env` (add keys) → `npm start` → http://localhost:5173. The gallery works without any keys.

## For the judges: what to click

1. **Chest of drawers** in the gallery → start building → step through → drag to orbit → scroll down to the manual sheets.
2. **Sports car** → the same guide for a non-furniture object, drawn entirely by F13 Espresso → **360°**.
3. **Change it**: type "make the legs splayed" or attach a second photo.
4. Upload your own furniture photo from any shop.
5. `/bench` for the benchmark dashboard (311 real manuals, 128 product types).

## Side challenges

- **Aikido · Most Secure Build:** screenshot of the final Aikido report (rescan first).
- **Gradium:** spoken narration plus speech-to-text editing.
