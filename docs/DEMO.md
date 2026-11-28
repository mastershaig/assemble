# FIG.1: demo, video and pitch

**One line:** upload a photo of your invention (or describe it) and get numbered patent figures as real vectors, a live exploded view, CAD (DXF), and the closest existing patents with their drawings compared to yours.

Before recording: open http://localhost:5173 and run each sample once (📷 Stapler, 📷 Corkscrew, 📷 Garlic press, and the "Snap mousetrap" description) so every step is cached and instant.

## 2-minute video (submission)

1. **Problem (15 s).** "Patent drawings follow strict rules and cost inventors hundreds of dollars, and you still don't know if your idea is already patented."
2. **Photo in (20 s).** Drop the stapler photo. Show the checklist: Gemini reads the photo, redraws it as patent line art, locates the parts, and each part is vectorised separately.
3. **Figures (20 s).** Your photo → line art → FIG. 1 sheet with numerals 10–22 in clean columns, inside US sheet margins. "Every part is its own vector."
4. **Exploded view (15 s).** Drag the slider (or ▶ Animate): parts lift apart along dash-dot alignment lines. FIG. 2 is ready.
5. **Prior art (25 s).** Scroll the panel: real Google Patents results with their own drawings, e.g. US 6,244,491 "Hand held stapler", 85% similar, with shared and different features. Type a new search ("stapler anvil") to show it searches all patents.
6. **Export (10 s).** ⬇ CAD (DXF), open it in any CAD viewer to show one layer per part, then 🖨 Print / PDF.
7. **F13 from words (10 s).** Click "Snap mousetrap": F13 Espresso draws it from the description as named parts, with the same figures and exploded view.
8. **Close (5 s).** "F13 draws the parts, Gemini sees and writes, Tavily searches every patent. FIG. 1 in a minute."

## 5-minute finalist pitch

1. **Story (45 s).** A solo inventor with a prototype and a phone. Drawings cost $75–150 per page; a missed prior-art patent costs much more.
2. **Live demo (2 min).** The judges' own object: take a photo of something on the table, run it, export the DXF.
3. **Why it's different (45 s).** Parts, not pixels: every part is a vector group (from F13's named parts or from Gemini's part boxes), which makes numerals, the exploded view and CAD layers possible. Prior art is checked visually against real patent drawings.
4. **Who pays (30 s).** Solo inventors and startups before they hire an attorney; patent illustrators as a first-draft tool; IP firms for quick prior-art screening.
5. **Next (30 s).** More views per invention (front, side, section), claim-aware numbering, EPO and PCT sheet formats, STEP export.

## Submission checklist

- [ ] Push the repo (commits are local while venue DNS is down): `git -C ~/Projects/f13-shatter push`
- [ ] Public repo: https://github.com/mastershaig/dive (README covers setup, all APIs and tools)
- [ ] 2-minute video (Loom), link in the submission
- [ ] Partner tech listed: F13, Google Gemini, Tavily, Aikido (rules need at least 4); Gradium is used in Touch Diagrams in the same repo
- [ ] Note for judges: the F13 hackathon key expires Nov 30 12:47, so show the live build before then
