# Submission: Assemble (Big Berlin Hack · F13 track)

Copy-paste text for the submission form.

## Project name

Assemble: photos in, assembly manual out

## One-liner

Take a photo of any piece of furniture (or just describe it) and get a wordless, IKEA-style assembly manual with a parts inventory, numbered steps, an animated build video and a 3D view, in about 30 seconds.

## Description

Small furniture brands, marketplace sellers and makers ship products with bad or missing instructions: a good manual takes a technical illustrator days, and every text manual has to be translated for every market. IKEA solved this with wordless manuals, but only IKEA can afford them.

Assemble makes one from a photo. Gemini reads the photos and the seller's notes and redraws the object as clean manual line art. Every part then becomes its own vector drawing. For text, **F13 Espresso** draws the object directly as SVG with a name on every part. A planner backed by a furniture knowledge base (44 types, 30 of them learned from real IKEA manuals) works out the assembly order, hardware (screws, dowels, cam locks, shelf pins…), tools, wall anchoring and two-person steps.

The result is a printable A4 manual: cover, inventory, numbered steps where the next part flies in on an arrow, and a finished page. There is also a video explainer that builds the piece from scratch with captions and **Gradium** narration, plus a 3D view you can orbit 360°.

You can change the manual by chatting or speaking ("merge steps 2 and 3", "use the allen key, no screwdriver", "give it a new Swedish name"). It works on absurd prompts too: a time machine, a throne for a cat, a rocket for hamsters all get a straight-faced manual.

**Is it any good?** We benchmarked it against **99 real IKEA manuals** across 66 product types. Ground truth is read automatically from each official PDF and agrees 96% with manuals read by hand. On the 53 products never used while improving, the overall match went from 58% to 62%; wall anchoring is right 87% of the time. Dashboard at `/bench`.

## Partner technologies

1. **F13 Espresso**: text → SVG with named parts (`data-part`). It drives "From words", "Redraw with F13" and the F13 part labels in the parts bar and video.
2. **Google Gemini** (gemini-3.5-flash, gemini-3.1-flash-image): photo understanding, manual-style line art, part location, assembly planning, chat edits, 3D model.
3. **Gradium**: narration of the build video (TTS) and hold-to-talk dictation for notes and edits (STT).
4. **Aikido**: security scanning of the repo; all findings fixed (see `docs/SECURITY.md`).
5. **Tavily**: prior-art search in FIG.1 (the patent-figure mode on the same engine, `/fig1`).

## Links

- Repo: https://github.com/mastershaig/dive
- Video: _(add Loom/YouTube link)_
- Run locally: `cp .env.example .env` (add keys) → `node --env-file=.env server.mjs` → http://localhost:5173. The examples gallery works without any keys.

## For the judges: what to click

1. Open any card under **Finished manuals** (instant).
2. Click **📷 Wooden chair photo** to watch the live pipeline.
3. On the result: **▶ Watch the video** → **3D** (drag to rotate); hover a part in the parts bar; type "make it a two-person job" in the assistant.
4. **From words** → **A time machine**.
5. **Benchmark** in the header.

## Side challenges

- **Aikido · Most Secure Build:** screenshot of the final Aikido report (rescan first).
- **Gradium:** voice narration plus speech-to-text editing.
