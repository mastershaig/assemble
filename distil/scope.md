# Scope: Assemble edit model (chat/voice edits → typed manual edits)

**The job.** In Assemble, after a manual is generated, the person types or speaks a change ("merge steps 1 and 2",
"zwei Personen bitte", "make the doors glass"). Today Gemini (gemini-3.5-flash, `lib/manual.mjs` editManual) turns
the request + a compact manual summary into `{reply, edits[]}`; the browser applies the edits
(`public/assemble/manual-edits.js`). The student replaces that call (Gemini stays as fallback).
Costly mistakes: an edit that silently does the wrong thing (wrong step number, dropping hardware when replacing a
list, a redraw for a cosmetic request — redraw costs a 30–50 s F13 redraw). A missed edit is cheaper (user repeats).

**Input inventory** (user message = `Manual: <json>\nRequest: <text>`, ~1.1–2.3k chars, ~300–600 tokens):
- common: one simple edit in English (merge/split/swap/move, rename, people, tools) — typed chip text or own words
- common: speech transcripts with filler words / small ASR errors ("uh can you swap step one and two")
- common: hardware changes stated as counts ("it comes with 16 dowels and 8 cam locks, not screws")
- rare but important: two or more edits in one request ("rename to X and make it one person")
- rare but important: look/structure changes → redraw (glass doors, 5 shelves, remove plinth)
- rare: German or mixed German/English requests; questions ("how many screws?"); already-true requests
- manuals: 2–9 steps, 3–12 part names, 0–6 hardware types, real furniture and absurd objects (time machine, puppy)

**Out of scope:** requests unrelated to the manual → polite sentence, no tool call. Generating new manuals.

**Outputs:** one assistant turn = short English sentence + 0–4 parallel tool calls from 13 tools
(set_title, set_caption, move_part, merge_step, split_step, swap_steps, set_part_count, set_hardware,
set_step_hardware, set_tools, set_notes, set_people, redraw). Correct = exactly the requested changes, right step/part
references, replaced lists keep untouched items.

**Task type:** `chat-completion` with tools declared (tool calls, possibly several per turn; task-types.md says tool
calling is chat-completion only).

**Available data:** no traces. Proposed seed: 26 realistic requests on 3 real example manuals, labelled by current
production Gemini as reference (`raw-inputs/seed-test-proposal.jsonl`) — needs user review (some Gemini labels are
wrong, see run-log). Production model: gemini-3.5-flash with the EDIT_MANUAL prompt.
