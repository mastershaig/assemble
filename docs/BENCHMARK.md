# Benchmark: Assemble vs. 99 real IKEA manuals

- Products: 99 IKEA products with an official assembly PDF, found through IKEA's product search for 35 furniture queries (one product per model name). Items with nothing to assemble (lamps, baskets) are excluded.
- Ground truth: for each PDF the parts-inventory page (the page with the most "Nx" counts) and the first pages are read by Gemini vision into hardware types and counts, tools, wall-anchoring and two-person pictures; the number of steps is read from page thumbnails. Checked against 8 manuals read by hand (LACK, MARIUS, KALLAX ×2, BILLY, BEKVÄM, GLADOM, HEMNES): 96% hardware-type F1 and 96% count accuracy.
- Prediction: Assemble sees only the product photo (exactly as a user would upload it) and produces its assembly plan with the same code the app uses.
- Metrics: hardware-type F1 (screw, dowel, cam lock, bolt, nut, washer, nail, bracket, wall bracket, shelf pin, clip, foot, hinge, caster, plug…), count accuracy on the types both list (1 − relative error), tools F1, wall-anchor correctness, and step-count ratio (smaller ÷ larger). Overall = their mean.
- Split: products are split 50/50 by a hash of their name. v2 adds knowledge-base entries learned automatically from the TRAIN half only; v3 fixes problems found by analysing TRAIN errors only (the planner could not name feet, nuts, washers, plugs or cam lock bolts). The TEST half was never used while improving, so test scores measure generalisation.
- Data: IKEA photos and manuals are copyrighted and stay local (git-ignored); only these metrics are published.

## Results

| Run | n | Overall | Hardware types (F1) | Counts | Tools (F1) | Wall anchor | Steps |
|---|---|---|---|---|---|---|---|
| v1 · hand-written knowledge base · train | 46 | **57%** | 50% | 47% | 66% | 89% | 32% |
| v1 · hand-written knowledge base · **test (unseen)** | 53 | **58%** | 51% | 52% | 72% | 83% | 32% |
| v2 · + knowledge learned from the train half · train | 46 | **72%** | 71% | 67% | 79% | 87% | 57% |
| v2 · + knowledge learned from the train half · **test (unseen)** | 53 | **61%** | 52% | 53% | 66% | 91% | 43% |
| v3 · + full IKEA fitting vocabulary and joinery rules · train | 46 | **73%** | 73% | 59% | 82% | 91% | 60% |
| v3 · + full IKEA fitting vocabulary and joinery rules · **test (unseen)** | 53 | **62%** | 56% | 56% | 70% | 87% | 40% |

Interactive version with per-product and per-type tables: `/bench` in the running app.
