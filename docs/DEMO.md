# Assemble: demo, video and pitch

**One line:** a photo of any piece of furniture becomes a step-by-step 3D assembly guide and a printable wordless manual — every board drawn by F13 Espresso, every fitting planned by the joinery engine.

**Before recording or pitching**
- Run the server with the cache on (no `NO_CACHE`), and open every gallery guide once so F13's drawings are cached.
- Run the photos you will show live once beforehand: a repeat run replays from `cache/` in seconds. F13 can take 30–160 s per drawing when it is busy.
- The gallery opens instantly even without keys or network: the fallback if the venue Wi-Fi dies.
- F13 hackathon key expires Nov 30 12:47.

## 2-minute video

1. **Hook (5 s).** "One photo. A full assembly guide." Show the finished chest-of-drawers guide for 2 seconds.
2. **Problem (10 s).** A bad photocopied manual. "Small brands ship products with instructions like this — and every text manual must be translated."
3. **Photo in (20 s).** Drop a photo of a chest of drawers from a shop page. The checklist runs: Gemini reads it, measures the boards, the joinery engine plans the build.
4. **The guide (30 s).** Start building: boards fly in, dowels go in, cam locks turn, drawers slide in. Drag to turn it around. The faint photo in the corner shows it is the same piece. Scroll down to the manual sheets: cover, inventory, step sheets. "Manual" opens the page a seller drops into their listing.
5. **Change it (10 s).** Type "make the legs splayed like in the photo": the guide rebuilds.
6. **Second product (15 s).** Open the tall bookcase from the gallery: shelves drop in with dowels and cam locks, the wall bracket goes on last. Hit **360°** to orbit the block model.
7. **Proof and close (10 s).** "Benchmarked against 311 real manuals from three brands. 83% match with the seller's notes. Wordless guides for any product, from one photo."

## 5-minute pitch

1. **Story (45 s).** Sellers, makers, small brands: manuals are slow, expensive and need translating. Wordless manuals solve it, but nobody can afford them.
2. **Live demo (2 min).** A furniture photo from any shop → the 3D guide. Show the orbit, the manual sheets, the edit. Then a second product from the gallery.
3. **Why it works (45 s).** F13 gives us structure, not pixels. A part called `side-panel` can be counted, fitted, ordered, animated and error-checked. That's the entire product: inventory from names, hardware from joints, animation from order, quality gate from name mismatches.
4. **Who pays (30 s).** Marketplace sellers, furniture brands, manufacturers shipping to many countries. A guide per product, no illustrator, no translation.
5. **Next (30 s).** QR code on the box linking to the animated guide, exact hardware positions from CAD files, more product families.

## Submission checklist

- [ ] Public repo: https://github.com/mastershaig/assemble
- [ ] 2-minute video, link in the submission
- [ ] Partners listed: F13, Google Gemini, Gradium, Tavily, Aikido, distil labs; paste from docs/SUBMISSION.md
- [ ] Aikido: Rescan, remove the testavi.com domain findings, screenshot the report
- [ ] Deployed link works, cache on
