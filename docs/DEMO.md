# Touch Diagrams: demo, video and pitch

**One line:** F13 draws any diagram as named vector parts, and Touch turns it into a tactile sheet with braille and a talking diagram, so blind students get the same pictures as everyone else.

Before recording: open http://localhost:5173 once and click each showcase chip (plant cell, human heart, human eye, flower, water cycle, volcano) so everything is cached and opens in about a second. Turn the sound on (the talking diagram speaks).

## 2-minute video (submission)

1. **The problem (15 s).** Open a biology textbook page with a diagram. "A blind student gets almost nothing from this page. Turning one diagram into a tactile graphic takes a specialist hours, so most never get made."
2. **Type it (15 s).** On Touch, type "the human heart" (or click the chip). Show the checklist: F13 draws it as named parts, facts checked with Tavily, labels written by Gemini, sheet laid out.
3. **The tactile sheet (25 s).** Zoom into the sheet: thick outlines, a different texture for each chamber, braille letters on every part, leader lines for small ones, the braille key with texture swatches. "Every label comes from F13: it named 17 parts of the heart by itself." Click 🖨 Print / PDF and show the A4 preview. Say: "Print it on swell paper, heat it, and it's raised."
4. **The talking diagram (30 s).** Switch to 🔊 Talking diagram. Slowly drag across the heart: each part lights up and the voice names it ("left ventricle", "aorta"). Double-tap one for the fact. "On a tablet it also buzzes at every border."
5. **Any topic (15 s).** Click "a plant cell", then "the water cycle". Each appears in about a second (cached), each with its own key.
6. **Alt text (10 s).** Show the description box, click 🔊 Read aloud.
7. **Partners and close (10 s).** "F13 draws the parts; Tavily and Gemini make the words accurate; Gradium gives it a voice; Aikido kept it secure. Any diagram, touchable, in under a minute."

## 5-minute finalist pitch

1. **Story (45 s).** Blind and low-vision students are left out of STEM largely because the pictures never reach them. Tactile graphics work, but they are handmade.
2. **Live demo (2 min).** A topic the judges pick: sheet, print preview, talking diagram, alt text.
3. **Why F13 (45 s).** Tactile graphics are outlines plus labelled parts. Espresso returns exactly that: vector shapes, each with a name. An image model gives pixels with no parts and no names. Show the 🔍 part names in the key.
4. **Who uses it (30 s).** Teachers of the visually impaired, inclusive schools, braille transcription services, museums (touch tours), publishers making accessible editions.
5. **Next (30 s).** Teacher review step (edit labels and merge parts before printing), contracted braille (UEB Grade 2) and other languages, 3D-printable relief (STL), a library of reviewed diagrams per curriculum.

## Submission checklist

- [ ] Push the repo (several commits are local because venue DNS was down): `git -C ~/Projects/f13-shatter push`
- [ ] Public repo: https://github.com/mastershaig/dive (README covers setup, all APIs and tools)
- [ ] 2-minute video (Loom), link in the submission
- [ ] Partner tech listed: F13, Google Gemini, Tavily, Gradium, Aikido (rules need at least 4)
- [ ] Optional: host publicly so judges can try it (any Node 20 host; set the env vars)
- [ ] Note for judges: the F13 hackathon key expires Nov 30 12:47, so show the live build before then
