# Dive

**Click anything. Go inside. Forever.** This is a Big Berlin Hack entry for the F13 track.

Type a topic and F13's Espresso model draws it as vectors, which Dive turns into a 3D pop-up. Click any part and the camera flies inside it while F13 draws what that part is made of, one scale smaller each time. Each part narrates itself, **📷 Reality** cross-fades the drawing into F13's matching photo, and **✨ Fly out** pulls back through the whole journey and records it as a video.

## Run

```
cp .env.example .env   # add your keys
node --env-file=.env server.mjs
open http://localhost:5173
```

With no keys it runs on hand-made sample drawings (`mocks.mjs`).

## How it works

- `server.mjs` handles four jobs:
  - It proxies F13 Espresso, spacing requests to stay under 2 per second, retrying failures and caching every drawing in `cache/`.
  - The **zoom director** (Gemini Flash Lite) turns a clicked part into the next-smaller subject for F13 and writes the part's first-person line.
  - It detects when F13 redraws the parent picture and retries with different wording.
  - It turns narration into speech with Gemini TTS, returned as WAV and cached.
- `public/dive.js` (three.js) does the rest:
  - It reads the SVG, groups shapes into named parts (diagrams use `data-part`, drawings use `component-N` groups with `<!--name-->` comments) and extrudes them into 3D.
  - The camera flies in, then the world is rescaled around the new level, which keeps zooming forever without losing precision.
- `public/shatter.html` is an earlier prototype: a diagram breaks into its parts with physics and you rebuild it.
