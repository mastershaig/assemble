# Evaluation: Assemble vs. IKEA's official manuals

Method: we fed IKEA's own product photo (from ikea.com) for three classic products into Assemble and compared the generated manual with IKEA's official assembly PDF for the same product. The photos and PDFs are copyrighted, so they are kept in a local, git-ignored folder (`public/_eval/`) and are not part of this repository. Run on 2026-11-28.

| Product (IKEA manual) | IKEA official | Assemble, first run | Assemble, after prompt fixes |
|---|---|---|---|
| **LACK side table** (AA-207276) | top + 4 legs · 4× double-ended screw · no tools · one step, repeated 4× · "work on a soft surface" | 7 "parts" incl. non-pieces (apron border, upper surface) · 4 steps · 4 screws + 8 bolts · screwdriver + allen key | top + 4 legs (+ invented mounting plates) · **2 steps** · still invents hardware (screws + bolts, tools) · **soft surface ✓** |
| **MARIUS stool** (AA-302068) | 2 U-shaped leg frames + seat · 4 screws, 4 sleeves, 1 bolt, 1 nut, wrench · Phillips screwdriver · 2 steps | 6 "parts" incl. features (ventilation holes, leg bends) · 5 steps · 4 screws ✓ + 8 bolts · screwdriver ✓ | seat, 4 legs, caps, bracket · **3 steps** · **4 screws ✓, screwdriver ✓, soft surface ✓** · legs as 4 pieces instead of 2 frames |
| **KALLAX shelf unit** (AA-2703433) | panels and shelves · 8 long screws, 22 dowels, allen key, 4 small screws, 2 wall brackets · ~20 steps · anchor to wall | 9 parts incl. features (frame, compartments) · 6 steps · dowels, screws, cam locks · allen key ✓ · 2 wall brackets ✓ · 2 people ✓ | **pieces only** (dividers, sides, ends, shelves, 2 wall brackets ✓) · 3 steps · dowels ✓, screws ✓, allen key ✓ |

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
3. Manuals now carry IKEA-style **notes**: soft surface, two people, anchor to wall, check stability.

Positioning that follows from this: Assemble produces a **first-draft manual and video in seconds**; the seller confirms the hardware list before printing.
