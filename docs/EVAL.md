# Evaluation: Assemble vs. IKEA's official manuals

Method: we fed IKEA's own product photo (from ikea.com) for three classic products into Assemble and compared the generated manual with IKEA's official assembly PDF for the same product. The photos and PDFs are copyrighted, so they are kept in a local, git-ignored folder (`public/_eval/`) and are not part of this repository. Run on 2026-11-28.

| Product (IKEA manual) | IKEA official | Assemble, first run | Assemble, after prompt fixes |
|---|---|---|---|
| **LACK side table** (AA-207276) | top + 4 legs · 4× double-ended screw · no tools · one step, repeated 4× · "work on a soft surface" | 7 "parts" incl. non-pieces (apron border, upper surface) · 4 steps · 4 screws + 8 bolts · screwdriver + allen key | top + 4 legs (+ invented mounting plates) · **2 steps** · still invents hardware (screws + bolts, tools) · **soft surface ✓** |
| **MARIUS stool** (AA-302068) | 2 U-shaped leg frames + seat · 4 screws, 4 sleeves, 1 bolt, 1 nut, wrench · Phillips screwdriver · 2 steps | 6 "parts" incl. features (ventilation holes, leg bends) · 5 steps · 4 screws ✓ + 8 bolts · screwdriver ✓ | seat, 4 legs, caps, bracket · **3 steps** · **4 screws ✓, screwdriver ✓, soft surface ✓** · legs as 4 pieces instead of 2 frames |
| **KALLAX shelf unit** (AA-2703433) | panels and shelves · 8 long screws, 22 dowels, allen key, 4 small screws, 2 wall brackets · ~20 steps · anchor to wall | 9 parts incl. features (frame, compartments) · 6 steps · dowels, screws, cam locks · allen key ✓ · 2 wall brackets ✓ · 2 people ✓ | **pieces only** (dividers, sides, ends, shelves, 2 wall brackets ✓) · 3 steps · dowels ✓, screws ✓, allen key ✓ |

## Round 2: with the furniture knowledge base

`lib/furniture-kb.json` holds assembly patterns for 14 furniture types; five are verified against IKEA's printed inventory pages (LACK, MARIUS, KALLAX, BILLY, BEKVÄM). The photo planner first matches the photo to a type, then the assembly planner follows that type's real pattern.

| Product | IKEA official | Assemble with knowledge base |
|---|---|---|
| **LACK** | top + 4 legs · 4 double-ended screws · no tools · 1 step · soft surface | matched *side table with screw-in legs* · top + 4 legs ✓ · **1 step ✓** · 4 double-ended screws ✓ · **no tools ✓** · soft surface ✓ |
| **MARIUS** | seat + 2 U-frames · 4 screws, bolt, nut · screwdriver · 2 steps | matched *tubular metal stool* · **seat + 2 U-shaped leg frames ✓** · **2 steps ✓** · bolt + nut + 4 screws ✓ · screwdriver ✓ |
| **KALLAX** | sides, dividers, shelves · 22 dowels, 8 + 4 screws, allen key, 2 wall brackets · anchor to wall | pieces match ✓ · 24 dowels (≈) · 8 + 4 screws ✓ · allen key ✓ · 2 wall brackets ✓ · two people + anchor ✓ · 3 steps (IKEA ~20) |
| **BILLY** (AA-2289108) | 16 dowels, 12 cam lock bolts, 12 cam locks, 18 shelf pins, 2 screws, 2 wall brackets, nails · anchor to wall | matched *bookcase with adjustable shelves* · pieces match ✓ · **16 dowels ✓ · 12 cam locks ✓ · 2 screws ✓** · 2 brackets ✓ · nails ✓ · screwdriver + hammer ✓ · two people + anchor ✓ |
| **BEKVÄM** (AA-2559719) | 2 side frames, 2 steps, handle rail · 8 screws, 3 bolts, 2 dowels, allen key | pieces match ✓ (top step, lower step, 2 side frames, rail) · 2 steps |

**Caveat: round 2 is in-sample.** These five products are the ones whose manuals were used to write the verified knowledge-base entries, so this table shows the knowledge base is applied correctly, not how well it generalises. See the out-of-sample check below.

The remaining gaps are the same in kind (hidden hardware for products outside the knowledge base, fewer sub-steps for complex units), and shrink as verified types are added.

## Out-of-sample check: IKEA GLADOM tray table (not in the knowledge base)

| IKEA official (AA-2544925) | Assemble |
|---|---|
| two leg frames joined crosswise + tray · 1 long screw + 3 short screws · allen key · ~3 steps · soft surface | leg frame + cross support bar + removable tray · **4 screws ✓ (1 + 3)** · **allen key ✓** · soft surface ✓ · 2 steps · misses that the legs are two frames crossed |

## More out-of-sample checks: HEMNES bookcase and KALLAX 2×2 (manuals supplied by the user)

| IKEA official | Assemble from the product photo |
|---|---|
| **HEMNES bookcase** (AA-2326990): 2 sides, top, bottom, plinth, fixed shelf, adjustable shelves, back · 16 dowels, 12 cam-lock bolts, 12 cam locks, 4 adjustable feet, 13 + 11 screws, 9 clips, 8 shelf supports, 2 wall brackets, allen key · anchor to wall | matched *bookcase with adjustable shelves* · pieces ✓ · **12 cam locks ✓** · 12 dowels (16) · supports/brackets ≈ · two people + anchor ✓ · misses adjustable feet and screws, uses nails for the back (HEMNES uses clips) · 3 steps |
| **KALLAX 2×2** (AA-1009450): sides, top/bottom, shelf, 2 dividers · 8 connector screws, 14 dowels, 4 small screws, 2 wall brackets, allen key, felt pads | matched *cube shelf unit* · **pieces exact ✓** · **8 screws ✓ · 2 wall brackets ✓** · 12 dowels (14) · allen key ✓ · misses small screws and felt pads · 2 steps |

Pattern across all out-of-sample products: structure and main hardware are right; small extras (feet, pads, small screws, clips) and the number of sub-steps are where it falls short.

## What it gets right

- A believable assembly order on all three (base first, legs or panels next, finishing parts last), and clear step drawings with motion arrows.
- Tools and safety notes when they can be inferred from the shape (allen key for flat-pack panels, wall brackets and two people for a tall shelf, soft surface for tables).

## Where it falls short (and why)

- **Hidden hardware is guessed.** A product photo does not show screws or dowels, so counts and types are estimates; LACK's double-ended screws are not visible from outside. Fix direction: let the seller enter the hardware list (it is on their bill of materials), or read it from a parts photo.
- **Fewer, coarser steps than IKEA for complex products** (KALLAX: 3 vs ~20). A real manual repeats sub-steps per panel; ours groups them.
- **Identical pieces vs. joined pieces.** MARIUS ships two welded U-frames; from the photo we see four legs.

## Changes made from this evaluation

1. The photo planner now lists only **separate pieces in the box** (no surfaces, holes, bends, compartments).
2. The assembly planner uses **as few steps as a real manual** and **conservative hardware** (no invented bolts or cam locks; screw-in legs need no tools).
3. Manuals now carry standard assembly **notes**: soft surface, two people, anchor to wall, check stability.

Positioning that follows from this: Assemble produces a **first-draft manual and video in seconds**; the seller confirms the hardware list before printing.
