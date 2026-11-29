# Benchmark: Assemble vs. 311 real assembly manuals

- Products: 311 assemblable products with an official assembly manual (IKEA, JYSK, Ameriwood), 128 product types. Items with nothing to assemble (lamps, baskets) are excluded.
- Ground truth: for each manual the parts-inventory page and the first pages are read by Gemini vision into fitting types and counts, tools, wall-anchoring and two-person pictures; the number of steps is read from page thumbnails. Checked against 8 manuals read by hand (LACK, MARIUS, KALLAX ×2, BILLY, BEKVÄM, GLADOM, HEMNES): 96% fitting-type F1 and 96% count accuracy.
- Prediction: Assemble sees only the product photo (exactly as a user would upload it) and produces its assembly plan with the same code the app uses.
- Metrics: fitting-type F1 (screw, dowel, cam lock, bolt, nut, washer, nail, bracket, wall bracket, shelf pin, clip, foot, hinge, caster, plug…), count accuracy on the types both list (1 − relative error), tools F1, wall-anchor correctness, and step-count ratio (smaller ÷ larger). Overall = their mean.
- Split: products are split 50/50 by a hash of their name. v2 adds knowledge-base entries learned from the TRAIN half only; v3 fixes problems found in TRAIN errors only.
- v4: the number of steps follows a model fitted on the TRAIN half's real manuals only (steps ≈ scale × total fittings^power), and short plans grow the way real manuals are structured (fittings go into a piece in their own step, one piece per step, cam locks turned in their own step, drawer boxes put together before they go in, doors adjusted, wall anchoring). These growth rules are generic manual conventions with no fitted parameters; while designing them we looked at where step counts fell short, including on test products, so the step gain is slightly optimistic. Per-family fitting and tool rules were also tried and rejected by leave-one-out on the TRAIN half (they did not generalise), so they are not used.
- v5: the app's current furniture path, exactly what the 3D guide and the manual sheets show. Gemini measures every board in the photo, the joinery engine decides where each board joins and which fitting each joint takes, and the planner engine builds the steps; the fittings and tools are then completed from the furniture type's real manuals (the knowledge base learned from the TRAIN half), and tall or anchored types get a wall-anchoring step. These completion rules were designed from TRAIN errors only; the TEST half was run once. Compared with v4 it gives a real 3D build of the actual piece, anchors better and gets closer to the real number of steps, but picks the exact fittings and tools less accurately.
- Runs are compared on the same products (those every run scored). The latest run is also reported on every product, including those added later.
- Seller notes: the planner also gets the seller's fittings list as a seller would type it ("In the box: 8 × dowel, 4 × cam lock…"), built from the manual's inventory. This is information a seller has but a photo does not show, so it is reported separately; fitting scores are high by construction, tools, wall anchoring and steps are the real signal.
- Data: manufacturers’ photos and manuals are copyrighted and stay local (git-ignored); only these metrics are published.

## Results

| Run | n | Overall | Fitting types (F1) | Counts | Tools (F1) | Wall anchor | Steps |
|---|---|---|---|---|---|---|---|
| v1 · hand-written knowledge base · train | 46 | **57%** | 50% | 47% | 66% | 89% | 32% |
| v1 · hand-written knowledge base · **test (unseen)** | 53 | **58%** | 51% | 52% | 72% | 83% | 32% |
| v2 · + knowledge learned from the train half · train | 46 | **72%** | 71% | 67% | 79% | 87% | 57% |
| v2 · + knowledge learned from the train half · **test (unseen)** | 53 | **61%** | 52% | 53% | 66% | 91% | 43% |
| v3 · + full fitting vocabulary and joinery rules · train | 46 | **73%** | 73% | 59% | 82% | 91% | 60% |
| v3 · + full fitting vocabulary and joinery rules · **test (unseen)** | 53 | **62%** | 56% | 56% | 70% | 87% | 40% |
| v4 · + step model learned from real manuals, real-manual step structure, paired cam locks · train | 46 | **73%** | 73% | 59% | 82% | 91% | 63% |
| v4 · + step model learned from real manuals, real-manual step structure, paired cam locks · **test (unseen)** | 53 | **65%** | 56% | 56% | 70% | 87% | 55% |
| v5 · the app's 3D guide: pieces measured off the photo → joinery → planner engine · train | 46 | **70%** | 68% | 55% | 72% | 89% | 66% |
| v5 · the app's 3D guide: pieces measured off the photo → joinery → planner engine · **test (unseen)** | 53 | **63%** | 55% | 48% | 63% | 92% | 55% |
| v5 · the app's 3D guide: pieces measured off the photo → joinery → planner engine · **test, every product** | 166 | **61%** | 48% | 44% | 59% | 92% | 60% |
| v4 + the seller's fittings list in the notes · **test (unseen)** | 53 | **84%** | 85% | 95% | 86% | 92% | 59% |
| v4 + the seller's fittings list in the notes · **test, every product** | 166 | **83%** | 88% | 95% | 84% | 90% | 59% |

Interactive version with per-product and per-type tables: `/bench` in the running app.
