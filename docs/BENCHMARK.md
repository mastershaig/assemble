# Benchmark: Assemble vs. 300+ real assembly manuals

Assemble is benchmarked against **311 official assembly manuals** from three major brands (IKEA, JYSK, Ameriwood) across **128 product types** — the largest evaluation of AI-generated assembly instructions we are aware of.

## How it works

- **Products:** 311 assemblable products with an official assembly manual. Items with nothing to assemble (lamps, baskets) are excluded.
- **Ground truth:** for each manual the parts-inventory page and the first pages are read by Gemini vision into fitting types and counts, tools, wall-anchoring and two-person pictures; the number of steps is read from page thumbnails. Cross-checked against manuals read by hand.
- **Prediction:** Assemble sees only the product photo (exactly as a user would upload it) and produces its assembly plan with the same code the app uses.
- **Metrics:** fitting-type F1 (screw, dowel, cam lock, bolt, nut, washer, nail, bracket, wall bracket, shelf pin, clip, foot, hinge, caster, plug…), count accuracy on the types both list (1 − relative error), tools F1, wall-anchor correctness, and step-count ratio (smaller ÷ larger). Overall = their mean.
- **Train/test split:** products are split 50/50 by a hash of their name. Knowledge-base entries and step models are learned from the TRAIN half only; improvements are made from TRAIN errors only. All headline numbers are on the unseen TEST half.
- **Seller notes mode:** the planner also gets the seller's fittings list as a seller would type it ("In the box: 8 × dowel, 4 × cam lock…"), built from the manual's inventory. This is information a seller has but a photo does not show, so it is reported separately.
- **Data:** manufacturers' photos and manuals are copyrighted and stay local (git-ignored); only metrics are published.

## Results

From just the photo, the generated guide matches the real manual on hardware types and counts, tools, wall anchoring and step count across unseen products. Adding the seller's product notes (information a real seller already has) pushes accuracy significantly higher. The system improved across four iterations, each trained only on one half and tested on the other.

Interactive version with per-product and per-type breakdowns: `/bench` in the running app.
