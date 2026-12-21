# Sprite kit: "I want a golem" -> game-ready pixel art in the owner's style

## Why earlier art went wrong (audit, Dec 21)
| What the owner saw | Real cause | Guard in this kit |
|---|---|---|
| Cut, bent, detached limbs; "not the character I gave you"; head backwards (PR #90, #93) | Code posed ONE flat drawing per facing: cut limbs out, rotated pixels, took the front view's legs for every facing, invented filler pixels, cut at the wrong joint rows | Every facing and frame is drawn from one 3D model, so limbs stay joined and views agree. Checker: `PIECES`, `DETACHED`, `HOLES`, `VIEWS` |
| Monsters look out of place, ugly (Dec 15) | Drawn in code from ovals and boxes, 2 frames, flat 3-shade fills, side or front view instead of the 3/4 top-down view | Same 30-degree 3/4 camera as the owner's buildings, shaded from the form with the owner's 5-step ramps. Checker: `FLAT` |
| Muddy, dark villagers (PR #55) | Owner art shrunk by averaging/picking blocks | Nothing is shrunk: drawn at final size, whole pixels |
| Mixed styles (gen buildings vs owner art) | Each thread picked its own colours, outline and light | `style.json`: colours and outline sampled from the owner's art; light always top-left. Checker: `PALETTE`, `OUTLINE`, `ALPHA` |
| Jitter, jumping, feet sliding | Hand-tuned offsets per frame | Feet locked to the ground in 3D. Checker: `GROUND`, `POP`, `SEAM` |
| Ugly results merged before anyone looked (PR #90) | No preview step, no gate | Build fails (exit 1) on any check; previews + line-up next to owner art; nothing merges before the owner says yes |

## How a request becomes a sprite
1. Write `specs/<thing>.py`: the thing as a few parts (boulders, limbs, head), each built from shapes
   (`rock`, `box`), with a pivot and a parent; materials map to the owner's ramps (`stone`, `wood`,
   `leaf`, `thatch`, `cloth`, `earth`, `metal`) plus a few named accent colours (glow, eyes).
2. Add poses: `REST`, and an animation as a list of poses (joint turns in degrees, offsets in voxels).
3. `python3 build.py specs/<thing>.py ../../src/art/monsters/<thing> /tmp/<thing>-preview`
   renders 8 facings (game order S, SE, E, NE, N, NW, W, SW) x every frame, checks every frame and
   writes `<anim>.png` sheets + `meta.json`; previews: `<anim>.gif`, `<anim>-sheet.png`, `lineup.png`
   (next to the owner's villager and quarry), `report.txt`.
4. Show the owner the GIFs and line-up. Change the spec, not the pixels, until they approve.

`python3 style.py` re-reads the owner's art into `style.json` (run it when they add new art).
Limits: best for solid creatures and props (golems, beasts, statues, carts, monsters). Faces and
cloth with fine hand detail still look best drawn by the owner.

## Dec 21 update: build on the owner's body (owner's choice)
The 3D golem was rejected ("does not look like my characters"): it copied the buildings' brown outline,
a too-high camera and noisy blobs instead of the characters' black outline, near-front view and crisp
anatomy. Creatures now start from the owner's own 8-facing body (`onbody.py`): their pixels recoloured
to a new material by lightness rank (keeps their shading), plus hand-placed details per facing (eyes,
runes). Walk and idle use the villagers' pixel-shift method (`onbody_anim.ts` -> `src/peopleShift.ts`,
from PR #93; needs it merged). Checks are relative to the owner's rest art: a frame may not add strays,
slits or light outline pixels the drawing doesn't already have.

  python3 onbody.py specs/stone_golem_body.py ../../src/art/monsters/stonegolem /tmp/golem-preview

Lesson: stamping boulders on the shoulders to bulk it up looked glued on. A bigger, blockier golem
needs a golem body sheet drawn by the owner (same 32x64, 8 facings); this pipeline then does the rest.
