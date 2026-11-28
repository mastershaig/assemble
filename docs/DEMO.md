# Assemble: demo, video and pitch

**One line:** take a photo of any piece of furniture and get a wordless, IKEA-style assembly manual with an animated build, in about 30 seconds.

Before recording: every example chip on http://localhost:5173 has run once, so it replays from `cache/` in seconds. The **Finished manuals** gallery opens instantly even without keys or network, which is the fallback if venue Wi-Fi dies mid-pitch.

Demo inputs ready to use:
- Photos (`public/samples/`): side-table.png, bookcase.jpg, pine-chair.png, cube-shelf.jpg, stool-sketch.png, chair-sketch.png
- Notes to paste with a photo: `80 cm wide, comes with 8 dowels and 4 cam locks, legs screw in by hand`
- Words: `A bookshelf with two side panels, three shelves, a back panel and a top panel`
- Absurd: `A time machine for one person: a seat, a control panel with levers, a big clock dial, a frame and two glowing coils`
- Chat edits: `merge steps 1 and 2` · `make it a two-person job` · `use the allen key, no screwdriver` · `give it a new Swedish name`

## 2-minute video

1. **Problem (15 s).** Show a bad photocopied manual. "Small furniture brands ship products with instructions like this, and every text manual must be translated."
2. **Photo in (20 s).** Drop the side table photo. Checklist: Gemini reads it, redraws it as manual line art, finds every part, each part becomes a vector drawing, Gemini plans the assembly.
3. **The manual (30 s).** Scroll the pages: NATTBORD cover with people and tools, inventory with counts and hardware (dowels, screws, bolts), steps 1–4 with arrows (top comes down, four legs come in, the drawer slides in), finished page.
4. **▶ Play (20 s).** The assembly animates step by step.
5. **Words in (15 s).** Click "Bookshelf": F13 Espresso draws it part by part and the manual (BOKSUND) appears.
6. **Sketch in (10 s).** The stool sketch becomes a 5-step manual.
7. **Same engine, patents (5 s).** Flash /fig1: the same parts become numbered patent figures with an exploded view and prior art.
8. **Close (5 s).** "Wordless manuals for any product, from one photo."

## 5-minute pitch

1. **Story (45 s).** Flat-pack and DIY sellers, makers, small brands: manuals are slow, expensive and need translation.
2. **Live demo (2 min).** Photograph a chair or table in the room and build its manual live.
3. **Why it works (45 s).** Parts, not pixels: every part is its own vector (from F13's named parts or Gemini's part boxes), so we can count it, order it, move it on an arrow and animate it.
4. **Who pays (30 s).** Marketplace sellers, furniture brands, manufacturers shipping to many countries, and patent drafters (FIG.1 on the same engine).
5. **Next (30 s).** Multiple views per step, exact hardware positions from CAD, QR code on the box linking to the animated version.

## Submission checklist

- [ ] Push the repo (commits are local while venue DNS is down): `git -C ~/Projects/f13-shatter push`
- [ ] Public repo: https://github.com/mastershaig/dive (README covers setup, all APIs and tools)
- [ ] 2-minute video (Loom), link in the submission
- [ ] Partner tech listed: F13, Google Gemini, Gradium, Aikido (+ Tavily in FIG.1); paste from docs/SUBMISSION.md
- [ ] Aikido: Rescan in the dashboard, remove/snooze the testavi.com domain findings, screenshot the clean report
- [ ] Show the benchmark slide: 99 IKEA manuals, 58% → 62% on unseen products, ground truth 96% vs hand-read
- [ ] Note for judges: the F13 hackathon key expires Nov 30 12:47, so show the live build before then
