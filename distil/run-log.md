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
| Phase 4 | done — it1–it4 (2026-11-29 resume); stopped on plateau; best it3 9cf14449 |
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

## Phase 4 resumed (2026-11-29 ~03:45, subagent; user pre-approved: ≤ $20 more, keep ≥ $5 headroom, no deployments)
- Error analysis it1 (analysis/ea.py; seed group = 28 test rows whose request matches the 26 seed requests): 75 tce errors. ~28 are text paraphrases of caption/title/notes/redraw (judge accepts 24 of them; not real errors). Real errors, by mode: over-acting (extra call 8, extra redraw on a part-count change 5, invented call on already-true/off-topic 5 = 18; Gemini also wrong on ~10 of them), missing companion call (set_hardware with set_step_hardware, 6; references inconsistent), wrong tool 3, missed call 3, list args 6. Seed group real errors: drawer-last invented swap(3,3)+redraw; back panel first → move_part instead of swap; "tools: hammer and screwdriver" → no call; "not screws" kept screws; busiest step; new name.
- Decision it2: largest fixable mode = over-acting (calls the request did not ask for). One change: a ~1000-row top-up of minimal-change rows with look-alikes.
- Training noise: retrain it1 Dataset 86ff26b6 with base.random_seed 456 — dry run $1.23 → running total $34.32. SLM 2b27c0a5-9289-45f5-af49-1c5654863e85 https://app.distillabs.ai/slms/2b27c0a5-9289-45f5-af49-1c5654863e85
- it2 smoke-1 (128 train rows on 86ff26b6; 7 minimal-change request_kind values with look-alikes, + gen instruction on remarks/already-true check, stricter validator): dry run $0.11 → running total $34.43. Dataset 708d9460-5490-4881-8d47-1d218e87c612 https://app.distillabs.ai/datasets/708d9460-5490-4881-8d47-1d218e87c612
- it2 smoke-1 review: 210 new rows (74 no-call), blind agreement 192/210, clear errors 3 (1.4%), debatable 13 (count-vs-redraw convention, move vs swap), undecidable 0 → PASS (thresholds 10%/5%). synthgen-train-it2/smoke-1/review/summary.md
- it2 full-1 (1000 train rows on 86ff26b6, smoke-1 settings): dry run $0.79 → running total $35.22. Dataset 82543426-48b4-4f07-a42d-dc7d6a626522 https://app.distillabs.ai/datasets/82543426-48b4-4f07-a42d-dc7d6a626522
- it2 full-1 result: 1017 new rows. Local fix synthgen-train-it2/full-1/filter.py: dropped 15 redraw+set_part_count, 3 unparsable manual JSON; stripped trailing turns from 11; system messages removed → 999 kept (341 no-call). Uploaded with parent's 4051 train + the agreed 297 test rows (platform copy, identical) and the platform config/job description of 86ff26b6.
- 2a3a14c7-e0c3-48d5-969a-91835182831d — TRAIN DATASET it2 (local upload, logical parent 86ff26b6 + 82543426): 5050 train / 297 test. https://app.distillabs.ai/datasets/2a3a14c7-e0c3-48d5-969a-91835182831d
- Training it2 Qwen3.5-2B (same settings as it1: 4 epochs, lora_r 32): dry run $1.54 → running total $36.76. SLM 07c7ce49-b58d-4deb-b74e-2c17becc7553 https://app.distillabs.ai/slms/07c7ce49-b58d-4deb-b74e-2c17becc7553
- Planning it3 (while it2 trains). Finding: the seed/real-like group is mostly terse chip text; the app's six suggestion chips (public/assemble/catalog.js EDIT_SUGGESTIONS) are in the seed test rows, and the train set has 167/5050 requests of ≤4 words and 0 'field: value' forms. Hypothesis: train rows lack terse chip-style commands and property references (busiest step, everything, back panel first). Chip answers in the generation instructions follow the agreed seed labels (wall anchoring = wall bracket + note; busiest = most hardware pieces).
- it3 smoke-1 (128 rows, side branch on 2a3a14c7 — the it2 Dataset, the likely parent; full run goes on whichever Dataset is best after it2's verdict): dry run $0.11 → running total $36.87. Dataset df7efb08-1720-40b8-91dd-a0c3f07fe4e9 https://app.distillabs.ai/datasets/df7efb08-1720-40b8-91dd-a0c3f07fe4e9
- it3 smoke-1 review: 192 new rows (21 no-call), agreement 155/192; most disagreements follow the agreed seed conventions (wall anchoring = bracket+note, busiest step with one part); clear errors 1, undecidable 3 (busiest ties ×2) → PASS. synthgen-train-it3/smoke-1/review/summary.md
- it3 full-1 (800 rows, smoke-1 settings, generated on 2a3a14c7 ahead of it2's verdict; if it2 is rolled back the new rows are appended to 86ff26b6's train locally instead): dry run $0.65 → running total $37.52. Dataset 31183ba3-0e56-4cce-abff-bbc0fe046dad https://app.distillabs.ai/datasets/31183ba3-0e56-4cce-abff-bbc0fe046dad
- it3 full-1 result: 869 new rows; local filter synthgen-train-it3/full-1/filter.py dropped 20 busiest-step ties, 11 redraw+set_part_count, 1 manual JSON; stripped 4 → 837 clean rows (79 no-call) in synthgen-train-it3/full-1/new_rows_clean.jsonl, upload waits for it2's verdict.
- Leakage review (coordinator note, user asked): train requests that equal a test request after normalisation (analysis/overlap.py: lowercase, punctuation and filler words removed): it1 train 101/4051, it2 train 119/5050 (generic ones like "merge steps 1 and 2", "how many screws do I need?"), it3 new rows 514/837 (the chip phrases). Decision: the it3 upload drops every train row matching a test request (old and new). Reporting: every model is also scored on the CLEAN test subset = test rows whose request matches no train request of it1–it3 and no chip phrase: 264 of 297 rows (33 overlap rows listed in analysis/test_overlap_requests.json; 12 of them seed rows → 16 clean seed rows). CLEAN is the honest number.
- RESULTS (tce = tool_call_equivalence, judge = llm-as-a-judge; seed = 28 rows matching the seed requests; CLEAN = 264 rows without train/chip overlap; Gemini: all 74.1 / CLEAN 72.3 / seed 67.9 / CLEAN-seed 62.5):
  | model | SLM | all tce / judge | seed tce | CLEAN tce / judge | CLEAN-seed tce |
  | it1 (seed 123) | b81d5669 | 74.7 / 86.2 | 64.3 | 73.1 / 85.6 | 56.2 |
  | it1 retrain (seed 456) | 2b27c0a5 | 75.1 / 85.5 | 60.7 | 74.2 / 84.8 | 56.2 |
  | it2 (+999 minimal-change rows) | 07c7ce49 | 77.4 / 89.6 | 64.3 | 76.1 / 89.0 | 62.5 |
  Training noise (it1 vs retrain): 0.4 tce / 0.7 judge overall, 1.1 tce on CLEAN, 3.6 tce on seed (1 row of 28) → seed group is unstable (±1–2 rows).
- it2 VERDICT: KEEP, new best model. +2.5 tce / +3.8 judge over the it1 mean (≫ training noise), CLEAN +2.5 tce. Targeted slice: over-acting errors (extra call + invented call + extra redraw) 18 → 10 (extra redraws left are judge-ok); fixed 20 rows vs it1 incl. "the drawer should go in last", already-true "tail/scratching post last", 5 count changes that got a redraw. Broke 12, mostly caption paraphrase flips; real breaks: seed "zwei Personen bitte" → no call (over-correction toward no-call), seed "put the shelves in step 3" → set_step_hardware, "nur 4 Regalböden" → extra redraw. Missing companion call 6 → 9. vs Gemini: only-student 34, only-Gemini 23.
- Findings for it3: (1) terse/chip seed-style commands still weak (CLEAN-seed 62.5, = Gemini) — "zwei Personen bitte" broke; it3 rows already made for this. (2) missing companion set_hardware with set_step_hardware (9; references inconsistent, low priority). (3) caption/redraw paraphrase (exact-match only; judge accepts).
- it3 upload: leak filter (exact or trivial variant — same token set after normalisation, or containment within ±2 tokens — of any test request or chip phrase, incl. 'Give it a new Swedish name'): it2 train 5050 → 4866 (184 dropped), it3 clean rows 837 → 273 (564 dropped, nearly all chip phrases). 4866 + 273 = 5139 train, agreed 297 test, platform config/job description.
- 1d4641af-bd2a-484a-867b-0b41c7f51d79 — TRAIN DATASET it3 (local upload; logical parent 2a3a14c7 + 31183ba3). https://app.distillabs.ai/datasets/1d4641af-bd2a-484a-867b-0b41c7f51d79  NOTE: it3 differs from it2 by +273 terse rows AND −184 leaked rows (removal requested for honest eval), so compare on CLEAN.
- Training it3 Qwen3.5-2B (same settings): dry run $1.58 → running total $39.10. SLM 9cf14449-88a4-4123-8ebe-c9521b2abb6f https://app.distillabs.ai/slms/9cf14449-88a4-4123-8ebe-c9521b2abb6f
- it2 residual errors (tce and judge both fail, 24 rows) have no dominant pattern: step-vs-inventory hardware companion calls in both directions (~6, references inconsistent: test has 23 set_step_hardware-only vs 6 with set_hardware), off-topic still gets calls (2, incl. an invented tool 'book_table'), seed chips (wall anchoring bracket, busiest step), count misread, people/notes interplay. Student is above the teacher (glm-large 67.0) and Gemini. Per error-analysis table (no pattern, student ≥ teacher) → a training change is the next candidate.
- it4 (training change, run in parallel with it3): it2 Dataset 2a3a14c7 with tuning.lora_r 64 (was 32), everything else equal. Dry run $1.54 → running total $40.64. SLM e47573a5-f6f2-429a-b6b5-b68e2ca286be https://app.distillabs.ai/slms/e47573a5-f6f2-429a-b6b5-b68e2ca286be
- it3 RESULT (SLM 9cf14449): all tce 77.8 / judge 90.2; seed 75.0 / 96.4; CLEAN 75.8 / 89.0; CLEAN-seed 68.8; overlap 93.9. vs it2: all +0.4 tce, CLEAN −0.3 (both within training noise ~1), CLEAN-seed +1 row of 16 (noise). Seed +3 rows comes from chip rows (wall anchoring, busiest step) that are in the overlap set → not an honest gain, but it is what the app's chip buttons send. Fixed 13 / broke 12 vs it2 (mostly paraphrase flips; broke 3 count/hardware rows: "nur 10 Schrauben", "one door", "sechs Beine").
- it3 VERDICT: moved nothing beyond noise on CLEAN → keep the Dataset (rows correct, leak-free); it2 and it3 tie as best on the honest numbers; it3 is better on the six app chips (trained on those phrases). Hypothesis "terse commands are the gap" did not hold on the clean seed rows.
- it3 retrain with base.random_seed 456 (training noise for the it2/it3 tie and the redeploy choice): dry run $1.58 → running total $42.22. SLM e0bde0cc-3519-42cc-823e-022eeba4431f https://app.distillabs.ai/slms/e0bde0cc-3519-42cc-823e-022eeba4431f
- it4 RESULT (SLM e47573a5, it2 data, lora_r 64): all tce 77.1 / judge 85.9; seed 64.3; CLEAN 76.1 / 85.6; CLEAN-seed 62.5. vs it2 (same data, r32): tce −0.3 (noise), judge −3.7 (beyond training noise 0.7) → ROLL BACK the training change; r32 stays.
- Plateau: it3 and it4 both within noise of the best on CLEAN tce (two in a row) → Phase 4 stop condition met; waiting for the it3 seed-456 retrain to choose between it2 and it3 for the demo.
- it3 retrain RESULT (SLM e0bde0cc, seed 456): all 78.5 / 87.9; seed 71.4; CLEAN 76.5 / 86.4; CLEAN-seed 62.5. it3 two-seed mean: all 78.2 / 89.1, CLEAN 76.2 / 87.7, seed 73.2. it2: all 77.4 / 89.6, CLEAN 76.1 / 89.0, seed 64.3. → it2 = it3 on CLEAN; it3 higher on the seed rows in both seeds (+2–3 rows, all chip phrases it trained on).
- PHASE 4 STOP (plateau; 2026-11-29 ~06:50). BEST for the demo: it3 SLM 9cf14449-88a4-4123-8ebe-c9521b2abb6f (Dataset 1d4641af) — honest CLEAN tce 75.8 (two-seed mean 76.2) vs it1 mean 73.7 and Gemini 72.3; all-rows 77.8 / judge 90.2 vs it1 74.7 / 86.2 and Gemini 74.1; best on the app chips. Redeploy needs the user (dry run first, ~$5).
- Spending this session: seed-2 retrain 1.23, it2 smoke 0.11 + full 0.79 + train 1.54, it3 smoke 0.11 + full 0.65 + train 1.58, it4 train 1.54, it3 retrain 1.58 = $9.13. TOTAL $42.22 of $60 (headroom $17.78; ≥ $5 kept for a redeploy).
- distil feedback sent (positive; asks for system-message consistency between expand and upload, a train/test overlap report, per-group scores).

## Phase 5 redeploy for the demo (2026-11-29 ~09:00 CET, subagent; user approved "deploy the model")
- Deploy it3 SLM 9cf14449-88a4-4123-8ebe-c9521b2abb6f: dry run $5.00 (medium tier; balance $183.38) → running total $47.22 of $60. `create-from-slm` has no lifetime/idle flags.
- Deployment it3: e9450dd8-9472-4eed-a54d-24127402dbb5 created 2026-11-29T08:22:57Z (09:22 CET).
- Deployment e9450dd8 JOB_SUCCESS / endpoint_status running at 08:28Z. Serving endpoint assemble-edits-it3-wJDdEK (fallback google/gemini-3.5-flash, trace rate 1.0) https://app.distillabs.ai/inference-endpoints/assemble-edits-it3-wJDdEK . Linked the existing key assemble-edits-key (reused; account max 5 keys); key file copied to evaluate-deployment/it3/assemble-edits-key.json (chmod 600, git-ignored). Base URL https://inference.distillabs.ai/v1.
- Checks (evaluate-deployment/it3/check.mjs, production settings: trained system prompt, 13 tools, tool_choice auto, temp 0, thinking off, max_tokens 1024): (1) NATTBORD test manual + "Merge steps 1 and 2" → merge_step({"step":2}) + "Done, steps 1 and 2 are now merged into one step." — matches the reference, 3.9 s (first call, cold). (2) same manual + "What's the weather in Berlin today?" → no tool call, refusal pointing back to manual editing, 0.63 s. Endpoint records: 2/2 status 200, source=primary.
- Lifetime: no lifetime/idle flags exist on `deployment create-from-slm` or the endpoint; deployment stops 6 h after creation (≈ 14:23 CET; at latest ~14:28 if counted from JOB_SUCCESS) or after 1 h with no calls, and cannot be restarted. Last call 08:30:43Z → idle stop ≈ 10:30 CET unless a call comes in. Keeping it alive = any chat completion through the endpoint at least every ~30–45 min until the demo (not started by the agent). After it stops the endpoint answers from Gemini (app keeps working, just not the SLM). Permanent serving = contact@distillabs.ai.
- Network note: system DNS on the Mac failed during checks (getaddrinfo ENOTFOUND; distil CLI still worked); check.mjs uses public DNS servers.
- Spending total: $47.22 of $60 (deployment it3 $5.00). Headroom $12.78.
