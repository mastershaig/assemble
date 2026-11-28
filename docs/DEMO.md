# Spawn — demo, video and pitch

Before recording, start the server (`node --env-file=.env server.mjs`) and warm the showcase games:
`node scripts/warm.mjs 4Fze0Z-y6y nghbRm7v1n VIUc99YVdH pZkFzTj8kZ 96M8VyXRuA 6BQcvmABiT CeCpSJV8Eo md-_DgZEN3`
Use a 1920×1080 browser window, sound on (the music and announcer sell it).

## 2-minute video (submission)

| Time | Show | Say |
|---|---|---|
| 0:00–0:10 | Landing page | "Spawn turns one sentence into a 3D game you can play in seconds, and you keep changing it by chatting. Every character is drawn by F13's new Espresso model." |
| 0:10–0:30 | Type **"Fruit Ninja with sushi"** (or click 🍣 Sushi Slicer). Studio opens: chat checklist on the left, cards filling on the right | "Gemini designs it and a second Gemini playtester fixes anything that doesn't make sense. F13 draws the knife, the sushi, the wasabi bombs, as vectors with named parts. Gemini paints the dojo, Lyria composes the music, Gradium records the announcer." |
| 0:30–0:50 | Play: swipe through sushi, it **splits in half** | "Because these are vectors, we extrude them into real 3D, and the blade cuts the actual geometry along your swipe." |
| 0:50–1:05 | Click 🚇 **Berlin U-Bahn Dash**: skater from behind, lanes, guards | "Every prompt maps to a hit-game template: Subway Surfers, Crossy Road, Vampire Survivors, R-Type, Duck Hunt, Stack." Switch lanes, jump, grab coins. |
| 1:05–1:25 | Type in chat: **"make the guards into dragons and make it night"** | "Chat changes the game live. Gemini turns my message into edits, F13 redraws the enemy, and the world relights." Show the dragons popping in. |
| 1:25–1:40 | Click 🐉 **Dragon Volcano Flight** or 🦊 **Snowy Fox Dash**, show running legs, photo skin | "F13 also returns a photo aligned to each drawing. We wrap it onto the 3D model, so it looks real but still animates from F13's named parts: legs, wings, tails." |
| 1:40–1:55 | Reach the boss (or show the boss bar), then game over: score + Tavily fact | "Every game has proper attacks, enemies that fire back, a boss, scores in ClickHouse, and a real fact from Tavily at the end." |
| 1:55–2:00 | Back to landing | "Spawn. Say any game." |

Tip: to show a boss quickly while recording, open the browser console and run `__spawn.boss()`.

## 5-minute finalist pitch

1. **Hook (20 s).** Ask the audience for a game idea. Type it. While it builds: "This is drawn by F13 as we speak."
2. **Problem (30 s).** Image models give you a flat picture with no control. You can't animate it, cut it or turn it into 3D. Game makers spend days on assets.
3. **Play their game (60 s).** It's live. Hand the mouse to a volunteer.
4. **The vector trick (60 s).** Show the build checklist: one F13 drawing → extruded 3D model → named parts → animation and slicing → aligned photo skin. "None of this works with pixels."
5. **Chat edits (45 s).** Ask the audience for a change ("make it underwater"). It happens live.
6. **Templates (30 s).** Eight hit-game templates, a designer plus a playtester so games make sense, a boss in every action game.
7. **Partners (20 s).** F13 draws everything; Gemini designs, plays it back for logic, paints and scores the music; Gradium voices it and listens; Tavily adds real facts; ClickHouse keeps scores; Aikido kept it secure.
8. **What's next (15 s).** Publish and share links already work. Next: multiplayer rooms and exporting to phones.

## Submission checklist

- [ ] Public repo: https://github.com/mastershaig/dive (README covers setup, all APIs and tools)
- [ ] 2-minute video (Loom), link in the submission
- [ ] Partner tech listed: F13, Google Gemini, Gradium, Tavily, ClickHouse, Aikido (rules need at least 4)
- [ ] Optional: host publicly so judges can play (any Node 20 host; set the env vars)
- [ ] Note for judges: the F13 hackathon key expires Nov 30 12:47, so the live build must be shown before then
