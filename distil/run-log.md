# Run log — Assemble edit model

| | |
|---|---|
| Project | ~/Projects/f13-shatter/distil |
| Backend | CLI (`distil` 0.43.0, skill 16.4.0) — default; work is shell-scripted |
| Account | logged in (balance $200.00 at start) |
| Scope | scope.md |
| Phase 0 | done — Entry C (no traces); seed rows proposed, NOT uploaded |
| Phase 1 | done (approved) |
| Phase 2 | done (approved) |
| Phase 3 | done (test 38e4806e) | 
| Phase 4 | done (it1, target reached) |
| Phase 5 | done — serve decision with user |

## Lineage
- d2692aea-d3a9-4928-8dce-77f4e0e154a2 — root draft Dataset, empty splits, draft config.yaml + job_description.json (free upload). Will be replaced by the agreed root after gate 2.

## Job description versions
- v0 (draft): task_description, 13 tools, judge rubric — rules derived from production prompt EDIT_MANUAL in lib/manual.mjs and the edit semantics in public/assemble/manual-edits.js (merge = into previous step; lists replaced whole). Rules not in production prompt, added as proposals for the user to confirm: German input allowed (reply in English); unrelated requests → no call; already-true → no call.

## Seed reference (Gemini, production) — 26 requests, 3 manuals (side-table, bookcase, bookshelf)
Spot-check of Gemini labels: ~21/26 look right. Questionable: "add wall anchoring" (adds 'wall anchor', not in hardware vocabulary; arguably should be notes/wall bracket), "rename … one person job" (also rewrote notes unasked), "make it taller with 5 shelves" (count on 'Shelf edge'), "bookshelf: merge everything" (ok), "use 12 nails for the back panel" (kept others: ok). User must correct before these become test rows.

## Dry-run prices (free; nothing started)
| Job | Teacher | Rows | Price |
|---|---|---|---|
| generate test | glm-5.3 (large) | 300 | $45.00 |
| generate train | glm-5.3 (large) | 2,000 | $300 (over balance) |
| generate test | glm-5.3-flash | 300 | $5.85 |
| generate train | glm-5.3-flash | 2,000 | $39.00 |
| generate train | glm-5.3-flash | 5,000 | $97.50 |
Prices are on the EMPTY draft Dataset, where each row is estimated at 7,500 tokens. Generation is priced from the parent's average row size; with the 26 seed rows uploaded (~600 tokens each) the same runs should be roughly 10× cheaper — confirm by dry run after gate.

## Spending
$0.00

## Gates (user: "distil approved", 2026-11-28 ~00:30)
- Gate 1: 13 tools + rules approved; German/mixed allowed, English reply; unrelated/already-true → no call.
- Gate 2: train teacher glm-5.3-flash-low-thinking; test teacher + fixed judge glm-5.3-low-thinking; student Qwen3.5-2B only; budget $60, cap $100; deadline Sun 2026-11-29 14:00 CET. Baseline: google.gemini-3.5-flash.
- Gate 3: seed labels fixed by me (6 rows: side-table wall anchoring; bookcase glass doors (drop unasked caption), 2 shelves (count only), anchor note already true (no call); bookshelf rename (drop unasked notes), 5 shelves (redraw only)); 26 rows uploaded; +270 generated test rows with the large teacher.

## Lineage (agreed)
- a925c061-ada1-471f-bf71-1e536d2d7752 — ROOT: agreed config + job description, test=26 seed rows (fixed Gemini labels). https://app.distillabs.ai/datasets/a925c061-ada1-471f-bf71-1e536d2d7752
- f95db694-badd-46e7-83ed-8ecd02197ab2 — generate-synthetic-data-test (270, glm-5.3 large, mutators request_kind×phrasing×manual_kind, LLM validator). Dry run $2.74. https://app.distillabs.ai/datasets/f95db694-badd-46e7-83ed-8ecd02197ab2

## Spending
- test generation 270: $2.74 (running total $2.74)
- 38e4806e-0916-4d86-9bc1-22c81d538204 — AGREED TEST SET (local fix, uploaded, no platform parent): from f95db694's 303 test rows → dropped 6 malformed rows (tool_calls inside the user message), stripped trailing tool-result/extra turns from 39 rows (app never feeds tool results back), removed system messages. 26 seed + 271 generated = 297 rows. Script: inline node in session (filter roles; keep user + first assistant). Self-review of 20 random generated rows: all correct; 42 German/mixed, 39 no-call; mechanical check (step ranges, exact part names, merge≥2): 0 issues. https://app.distillabs.ai/datasets/38e4806e-0916-4d86-9bc1-22c81d538204
- Teacher evaluations on 38e4806e: glm-large-run-1 ed51e0a9-a701-4280-9727-c47357f6c26d ($4.85), glm-large-run-2 73de277e-8d7e-458c-a50e-8cbd917d8ca6 ($4.85), gemini-3.5-flash (production baseline) 391277a8-e84f-4c32-8719-eebbfde735df ($9.17), glm-flash (train teacher) f6e6d391-95f7-4403-9e87-3e139e5ac814 ($0.63)
- 933f5e8d-73d4-455a-8d00-2a833ddca93a — generate-synthetic-data-train 4000 rows (glm-5.3-flash; + instruction: single user+assistant turn, no tool results) on 38e4806e. $4.62. https://app.distillabs.ai/datasets/933f5e8d-73d4-455a-8d00-2a833ddca93a
- Spending: +$19.50 teacher evals, +$4.62 train gen → running total $26.86
- Teacher eval results on 38e4806e (297 rows). tce = tool_call_equivalence, judge = llm-as-a-judge (reference-based):
  glm-large run-1 tce 67.0 / judge 60.9; run-2 tce 66.3 / judge 57.9 → noise ≈ 1 pt tce, ≈ 3 pts judge.
  glm-flash (train teacher) tce 65.0 / judge 46.8. gemini-3.5-flash (production) tce 74.1 / staged 89.6 / judge 28.6.
  NOTE: Gemini's judge score is depressed by format: in native tool-calling mode it returns calls with EMPTY text (247/297 rows), and the rubric requires a sentence; in production Gemini runs in JSON mode and always writes a reply. Fair comparison for edit correctness = tool_call_equivalence. Target (tce) = mean(gemini 74.1, glm-large 66.7) ≈ 70.
- 86ff26b6-3c92-473b-a90b-ee94203e20e5 — TRAIN DATASET it1 (local fix, uploaded): from 933f5e8d's 4075 train rows → dropped 8 malformed (calls in user msg), 12 unparsable manual JSON, 4 with step/part references outside the manual; stripped trailing tool results from 80; system messages removed. 4051 train rows + the agreed 297 test rows. https://app.distillabs.ai/datasets/86ff26b6-3c92-473b-a90b-ee94203e20e5
- Training it1 Qwen3.5-2B (4 epochs, lora_r 32): dry run $1.23.
- Spending: +$1.23 → running total $28.09
- SLM it1: b81d5669-9fc3-4f6c-9565-726b6c3ba165 https://app.distillabs.ai/slms/b81d5669-9fc3-4f6c-9565-726b6c3ba165
- it1 RESULT (SLM b81d5669, test 297): base Qwen3.5-2B tce 44.8 / judge 32.7 → tuned tce 74.7 / judge 86.2. Seed-26 (closest to real): tce 61.5 / judge 76.9 (gemini 65.4 / 19.2; glm-large 53.8 / 57.7); generated-271: tce 76.0 (gemini 74.9).
  Verdict: target (tce ≈ 70) reached; student ≥ Gemini on tce overall (within noise) and ≥ teacher. Seed group −3.9 pts vs Gemini = 1 row of 26, within noise for n=26.
  Main error seen: already-true request ("the drawer should go in last") → student invents swap(3,3) + redraw (costly). Exact-match tce also penalises paraphrased redraw descriptions (judge accepts them).
- Phase 4 STOP after it1: target reached; deadline (Sun 14:00) leaves no room for another iteration. Spending so far $28.09.
- Deployment it1: 334c1bf9-6cf1-4375-9866-f1f7b01cf1ba ($5.00) → running total $33.09
- Phase 5: deployment 334c1bf9-6cf1-4375-9866-f1f7b01cf1ba (JOB_SUCCESS); endpoint assemble-edits-mTLHhj (fallback google/gemini-3.5-flash) https://app.distillabs.ai/inference-endpoints/assemble-edits-mTLHhj ; key file evaluate-deployment/it1/assemble-edits-key.json (chmod 600, git-ignored via distil/**/*key*.json). Settings: trained system prompt, 13 tools, tool_choice auto, temperature 0, thinking off, max_tokens 1024, concurrency 2. Check rows: 2/2 correct, ~5 s each.
- Phase 5 RESULT (endpoint, 297 test rows, temperature 0, concurrency 2): 0 errors; records 299/299 source=primary (no fallback answers). Exact-call match vs reference 75.4% (platform tce 74.7% → parity OK); same calls as platform prediction on 84.2% of rows (temperature 0 vs platform sampling).
  Latency student: p50 1.05 s, p90 1.9 s, max 5.2 s (first calls cold). Gemini production (/api/manual/edit, 12 test requests): p50 1.7 s, p90 3.5 s.
- Deployment stops by itself after 1 h idle / 6 h max (cannot be restarted): for the Sunday demo it must be redeployed (dry run first, $5), then a new endpoint or the same name.
- Spending total: $33.09 of $60 budget (test gen 2.74, teacher evals 19.50, train gen 4.62, training 1.23, deployment 5.00). Balance ≈ $166.91.
- Phase 4: done (stopped after it1, target reached). Phase 5: done — awaiting user decision to serve.
