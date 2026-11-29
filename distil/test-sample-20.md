# 20 random generated test rows (for the user to check)

Each row: the manual (title · object · steps), the request, the expected tool calls and reply. Mark any row that is wrong.

1. **BOKHYLLA** · five-shelf bookcase with adjustable shelves · 3 steps
   Request: "ich stell das Ding alleine auf, mach mal bitte nur eine Person draus"
   → set_people {"value":1}
   Reply: Done, the manual now says one person is enough.

2. **GRIMSLÖV** · a flat-pack wardrobe assembly · 5 steps
   Request: "merge steps 1 and 2, change the caption of the last step to say hang the doors and check they close nicely, and add a note about soft surface"
   → merge_step {"step":2} + set_caption {"step":4,"value":"Hang both doors on the hinges and check they close nicely."} + set_notes {"value":["two people","anchor to wall","soft surface"]}
   Reply: Done! I merged steps 1 and 2, updated the last step's caption, and added the soft surface note.

3. **TV BÄNK** · low black TV bench with two doors · 4 steps
   Request: "um I broke one of the doors so I'm just gonna use it with one door, can you change the doors to one in the parts list please"
   → set_part_count {"part":"door","value":1}
   Reply: I've changed the parts list to one door since you'll be using just one.

4. **KLIPPAN** · four leg dining chair · 3 steps
   Request: "hey, uh, does this need two people to put together or can i do it alone"
   → no tool call
   Reply: You can do it alone — the manual says assembly needs just 1 person.

5. **KALLAX** · white cube shelf unit with four compartments · 3 steps
   Request: "hey so I'm putting this together on a hardwood floor, uh can you change the safety note to say hard floor instead of soft surface? and also add a note about, um, watching your fingers with the hammer"
   → set_notes {"value":["hard floor","watch your fingers with the hammer"]}
   Reply: I've updated the notes to mention a hard floor and watching your fingers with the hammer.

6. **KLIPPAN** · a flat-pack TV bench assembly · 5 steps
   Request: "uh can you call it like TVLUND instead, my mate said the name was wrong"
   → set_title {"value":"TVLUND"}
   Reply: Sure, I have renamed the manual to TVLUND.

7. **GRÖNÖ** · a TV bench with drawers assembly · 3 steps
   Request: "yeah so, um, first thing, call it VITTSJÖ instead, and also the first step caption should just say put the bottom panel and the side panels together with the divider, like, with the cam locks and dowels"
   → set_title {"value":"VITTSJÖ"} + set_caption {"step":1,"value":"Put the bottom panel and the side panels together with the divider, using the dowels and cam locks."}
   Reply: I've renamed the manual to VITTSJÖ and updated the caption for step 1.

8. **MALMÖ** · a pine wardrobe with two doors assembly · 4 steps
   Request: "ähm, das Ding ist echt schwer, kann das nicht einer allein aufbauen? also bitte nur eine Person"
   → set_people {"value":1}
   Reply: Sure, I've set the assembly to need only one person.

9. **HÄSTVEK** · a flat-pack wooden rocking horse assembly · 3 steps
   Request: "uh so i was counting the screws and i only got like 8 in the box, can you make it 8 screws total please"
   → set_hardware {"value":[{"type":"dowel","count":6,"size":"8x30 mm"},{"type":"cam lock bolt","count":4,"size":"6x40 mm"},{"type":"screw","count":8,"size":"4x35 mm"},{"type":"w
   Reply: Sure, I've updated the manual to list 8 screws in total.

10. **SKRIVBORD** · oak desk with two drawers · 3 steps
   Request: "how many screws do I need in total?"
   → no tool call
   Reply: You need 14 screws in total: 6 for the desktop in step 2 and 8 for the drawer runners in step 3.

11. **BRUKBAR** · a stackable cube storage shelf · 3 steps
   Request: "hey, uh, i wanna stack six cubes instead of four, and also, could you split the first step so the pins and the frames are separate steps, and the tools list, add a rubber mallet please, keep the others"
   → set_part_count {"part":"Cube frame","value":6} + split_step {"step":1} + set_tools {"value":["hammer","screwdriver","rubber mallet"]}
   Reply: I set the cube frames to 6, split step 1 into separate steps, and added a rubber mallet to the tools.

12. **SKRIVBORD** · a flat-pack desk with one drawer · 3 steps
   Request: "hi, can you rename this one to FLEX? and also the first step should say to attach the legs to the rails, not to the tabletop, that's wrong"
   → set_title {"value":"FLEX"} + set_caption {"step":1,"value":"Bolt the four legs to the support rails."}
   Reply: I've renamed the manual to FLEX and fixed the first step's caption.

13. **KATTTRON** · a flat-pack cat throne assembly · 3 steps
   Request: "ok um i lost the clips, can we just, like, drop the clips and use four screws instead, for the whole thing i mean the cushion step"
   → set_step_hardware {"step":3,"value":[{"type":"screw","count":4}]}
   Reply: No problem — I've swapped the clips in step 3 for four screws.

14. **GRUNDVIG** · a white desk with drawer unit · 3 steps
   Request: "could you split step 3 so the drawer box and, uh, the drawer front are separate steps? like each part its own step"
   → split_step {"step":3}
   Reply: Done! Step 3 is now split so the drawer box and drawer front each get their own step.

15. **BLÅVIKEN** · white bookcase with five shelves · 5 steps
   Request: "how many nails do I need?"
   → no tool call
   Reply: You need 20 nails (2x25 mm) for the back panel in step 4.

16. **DJURVALP** · flat-pack puppy · 3 steps
   Request: "the tail should be the last thing I attach"
   → no tool call
   Reply: The tail is already the last step in the manual, so it's all set.

17. **HAMSTERRAKET** · flat-pack rocket ship for hamsters with porthole windows · 4 steps
   Request: "merge everything into one step"
   → merge_step {"step":4} + merge_step {"step":3} + merge_step {"step":2}
   Reply: I've merged all four steps into a single step.

18. **FLÄRKE** · a flat-pack TV bench with drawers · 5 steps
   Request: "hey, um, merge steps 1 and 2 together, and then, uh, also we only need one person now I think, and, err, the tools should just be a screwdriver, no hammer"
   → merge_step {"step":2} + set_people {"value":1} + set_tools {"value":["screwdriver"]}
   Reply: I've merged steps 1 and 2, changed the assembly to need one person, and set the tools to just a screwdriver.

19. **GRANHULT** · pine wardrobe with two hanging doors · 6 steps
   Request: "wie viele Nägel brauche ich insgesamt? und dann ändere bitte die Nägel auf 30"
   → set_hardware {"value":[{"type":"dowel","count":12,"size":"8x30 mm"},{"type":"cam lock bolt","count":6,"size":"6x40 mm"},{"type":"cam lock","count":6,"size":"15 mm"},{"type":
   Reply: You need 24 nails in total, and I've updated the manual to 30 nails.

20. **SMÖRJA** · oak TV bench with two drawers · 5 steps
   Request: "der Text bei Schritt 5 ist verwirrend, kannste das klarer formulieren? erst die Schienen, dann die Schubladen"
   → set_caption {"step":5,"value":"First attach the drawer runners to the sides, then slide the drawer boxes with fronts onto the runners."}
   Reply: I've rewritten step 5 to make it clearer.
