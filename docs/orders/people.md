# The town's people and the drivers

Survey of 2026-12-26/27 (Opus, read-only), one file of the orders in `docs/MODEL_ORDERS.md`, which says what may be begun and what is held by whom. **Look first whether "Wrong now" is still so**: other work went on
meanwhile. Paths under `/tmp` are the survey's own pictures and photographs; they may be gone (photographs: fetch them again by the title or list named; never commit one, nor a picture that holds its pixels).

## How it stands

State of the branch real/people at 43e5d5ff (last pack of shapes 74b0cacf, files of 21:22 on 12-26), judged on game pictures taken 20:28 to 23:27 the same evening beside photographs.

WHAT HOLDS beside a photograph: a crowd from about 4 to 7 m by night and in rain (/tmp/claude-1000/s/209548736370/scratchpad/real/work/people/b19/rain-sanchome-crowd-0_4.jpg beside refs/people/49336.jpg); proportions of the bodies; the walk (upright trunk, heel first, arms against the legs); the fall of coats and skirts; colours and variety of clothes (4096 outfits); umbrellas held in a fist and kept apart. Old findings that are cured: chequerboard clothes at quality low, sliding feet, skin through collars, holes at chest and crotch, umbrellas through each other, rings of pinstripes.

WHAT DOES NOT HOLD: everything nearer than about 4 m, that is whoever stands at the kerb beside the car, whoever crosses in front of it, and the photo mode. The first things a stranger points at: (1) the faces are one smooth mask with painted features, all of one family; (2) the hair is a helmet with a saw edge across the brow; (3) the neck is a plain tube as wide as the jaw, with torn neckbands; (4) the hands are mittens; (5) shoulders, chest and hems of the tops look like moulded shells; then ears, shoes, trousers at the foot, the face mask without ear loops, telephone and glasses, bags.

HOW THEY ARE MADE: no Blender file. The whole family is Python (numpy, scipy, numba, trimesh, embreex) in tools/blender/people: bodies as signed-distance solids, clothes cut as patterns and settled by an own cloth solver, faces sculpted from numbers; then a fixed net of rows x columns ('tube') is laid over each shape by rays, and the finer relief goes into two shared pictures. All shapes of a tube have the same net. A sculpt made in Blender can be handed in as a triangle mesh in place of the formula mesh (see the order on faces).

RELATED FIGURES: people in the shops are these same people stood still and baked into a picture of 512 px each (tools/blender/city/room_people.py): whatever is improved here reaches them only when they are baked again. The driver in the players' cars (branch real/cars, tools/blender/cars/driver.py) and the motorcycle rider (tools/blender/bikes/rider*.py) are NOT made from the town's people, they are own figures of the vehicles' family; the driver has an order below, the rider already holds best of all (helmet, leathers, gloves) and has none.

NOT TO BE STARTED BEFORE OPUS SAYS SO: on 12-26 23:47 somebody was still working in this worktree (uncommitted changes in people.py and looks.ts), and docs/MODEL_ORDERS.md section 3 says that pedestrians are not yet handed over.

I ran only reading commands (git, my own reader of people.bin's header, picture crops). Results of tests, times and costs quoted here come from the notes of the branch's worker.

## Orders

| Order | Models | Weight |
| --- | --- | --- |
| [faces-eighteen-heads](#faces-eighteen-heads) | The town's people, slot 'head' (m:a-h, m:old, w:a-h, w:old and their '-under' twins) | first |
| [hair-twelve-cuts](#hair-twelve-cuts) | The town's people, slot 'hair' (m: short, parted, messy, thin, cap; w: bob, medium, long, tied, bun, perm, beanie) | first |
| [neck-throat-and-neckbands](#neck-throat-and-neckbands) | The town's people: neck part of 'head', tubes 'collar', 'under', 'bib' of the tops, hoods | first |
| [hands-with-fingers](#hands-with-fingers) | The town's people, slot 'hand' (m:rest, m:grip, w:rest, w:grip) | first |
| [tops-shoulders-folds-hems](#tops-shoulders-folds-hems) | The town's people, slot 'top' (19 shapes) | first |
| [ears](#ears) | The town's people, tube 'ear' of the heads | second |
| [shoes](#shoes) | The town's people, slot 'shoes' (m: leather, sneaker; w: pump, sneaker, leather, boot) | second |
| [trousers-on-the-shoe](#trousers-on-the-shoe) | The town's people, slot 'bottom' (m: slacks, jeans, wide, tapered; w: slim, straight, flow) | second |
| [mask-with-ear-loops](#mask-with-ear-loops) | The town's people, slot 'face' (m:mask, w:mask) | second |
| [telephone-and-glasses](#telephone-and-glasses) | The town's people, slot 'thing' (telephone) and slot 'face' (glasses) | second |
| [bags-soft](#bags-soft) | The town's people, slot 'bag' (tote, shopper, shoulder, briefcase, pack; cube only for the delivery man) | later |
| [driver-in-the-cars-head](#driver-in-the-cars-head) | Driver of the nine player cars (node 'driver' in each car's GLB), branch real/cars | later |

### faces-eighteen-heads

**The town's people, slot 'head' (m:a-h, m:old, w:a-h, w:old and their '-under' twins)**

- **Part**: Face from hairline to chin: skull, cheeks, eyes with lids, nose, mouth, jaw
- **Wrong now**: From 1.3 to 4 m the face is one smooth mask. Cheek and temple are a single flat plane with no cheekbone, no nasolabial fold, no hollow under the eye; the nose has no nostrils and no wings; the mouth is the same closed faint patch on everybody; the eyes are evenly wide open and dark, without upper lid thickness; brows are painted strokes. Men's stubble is a sandy patch ending in a hard edge. All 18 read as one family: each is the same formula with about 20 numbers that move the width by only 0.955-1.055, the jaw by 0.92-1.10 and the height by 0.955-1.06, and every face is exactly the same left and right.
- **Seen in**: /tmp/claude-1000/s/209548736370/scratchpad/real/survey/people/z3c.jpg (crowd by night: five faces, front row left at 0-190,100-310 and right at 840-1040,330-640). /tmp/claude-1000/s/209548736370/scratchpad/real/work/people/b16/dawn-eastexit-face-0.jpg (cheek and chin with the stubble edge at 1040-1110,560-620). Cut beside a photograph: /tmp/claude-1000/s/209548736370/scratchpad/real/survey/people/d1.jpg. Photograph: /tmp/claude-1000/s/209548736370/scratchpad/real/refs/people/portraits/heads.jpg (six heads: a round heavy one, a long one, wings of the nose, lids, folds, unequal halves).
- **Target**: Mean Japanese adult head as used by the code (docstring of tools/blender/people/people_head.py, AIST head and face survey): man 232 mm high, 161 wide, 189 long, 147 over the cheekbones, 114 at the corners of the jaw, eyes 64 apart and 29 wide, nose 53 long and 37 wide, mouth 50; woman 218, 153, 178, 139, 105, 61, 29, 50, 34, 47. Keep these as the mean, but spread the individuals: at least a round heavy face, a long narrow one, a square jaw, a receding chin, a full cheek, sunken cheeks of an old man. The spread (standard deviations) is NOT KNOWN here: look it up in the survey or say 'estimated'. Shapes needed at 1.3 m: cheekbone, hollow under the eye, fold from nose to mouth, wings and tip of the nose with dark nostrils, upper lid as an edge 1-2 mm proud (estimate), lower lid, closed lips with a parting line and a philtrum, chin with a crease under the lip, small left-right differences. No likeness of anybody; photographs are only looked at.
- **Files**: `tools/blender/people/people_head.py`, `tools/blender/people/people_shapes.py`, `tools/blender/people/people_fit.py`, `tools/blender/people/people_ink.py`, `tools/blender/people/people.py`, `frontend/public/models/people/people.bin`, `frontend/public/models/people/cloth.webp`, `frontend/public/models/people/dye.webp`, `frontend/src/game/city/people/figures.ts`, `frontend/src/game/city/people/looks.ts`, `frontend/src/game/city/people/PeopleView.ts`
- **Contract**: Tube 'head': 35 rows x 53 columns at the finest level, 3 536 triangles, square of 512 x 512 px in the shared picture; the same net for all heads. The net is laid by rays from the head's middle and its axis outwards (Cover.meet in people_fit.py, head() in people_head.py): the surface it meets may be any triangle mesh (vertices, quads), so a Blender sculpt can replace fine(name); but one ray finds one surface, so undercuts (nostrils, behind the lips) must go into relief and shade of the picture. Eyes are painted, not balls: in the picture's brightness, more than 1.24 is the white of an eye, dark is the iris, and PeopleView.ts reads it that way. Head weights go to the two head bones and the neck; there is no jaw, lid or face bone. Names in SHAPES['head'] and FACES stay; new heads are added at the end. '-under' = the same head without the tube 'ear', to be made again after every head. After a head also bake --only head,face. Must keep passing: figures.test.ts (each level under 0.62 of the triangles of the one before, level 3 under 400: it has 398 now), view.test.ts, people.test.ts.
- **Done when**: Sheets 'close' (1.5 m), 'face' and 'other' (0.72 m) of people-sheet.cjs by dawn and night beside heads.jpg: at 1.5 m nobody says mask first; eighteen heads side by side in one light are told apart by their outline alone (render them as black silhouettes from the front and at 60 degrees). A crowd at 3-5 m (see.cjs) still has eyes, brows and lips at the strength of 49336.jpg: contrasts were measured for 4 m, paler ones turn the face into a mask again. From behind and with a bent head nothing opens. Tests above green, picture not larger than 4096 x 3600.
- **Seen from**: Seen on every drive through Shinjuku: by night at Kabukicho 191 people within 40 m and 51 within 15 m (log of b19). Nearest 1.3-5 m at a kerb or crossing; 0.7 m in photo mode. The finest level is drawn up to 9 m at ultra, 5.4 m below ultra.
- **Weight**: first
- **State**: Last bake of heads committed in 74b0cacf (12-26 21:22). At 23:47 the worker was changing only the painted hairs round the bald crown of m:old (napes() in people.py, not committed) and which looks wear 'thin' (looks.ts). Nobody was changing the shape of faces.

### hair-twelve-cuts

**The town's people, slot 'hair' (m: short, parted, messy, thin, cap; w: bob, medium, long, tied, bun, perm, beanie)**

- **Part**: Hairline, fringe, outline of the head of hair, crown, ponytail and bun, ends on nape and shoulders
- **Wrong now**: The hair is a helmet: an even thick shell with a closed outline. Short and parted cuts begin in one straight saw edge across the brow like the rim of a cap; fringes are broad black teeth; on the crown the strips show as flat brush strokes lying in every direction; messy hair stands about 2-3 cm too thick; bobs have black slits; a ponytail or bun is a smooth sausage ending in a blunt fork. In front of the ear a dark painted patch ends in a hard square edge. Fair hair looks like straw.
- **Seen in**: /tmp/claude-1000/s/209548736370/scratchpad/real/survey/people/z3c.jpg (saw edge at 0-190,80-130; teeth at 850-1040,350-410; helmet at 550-740,60-190). /tmp/claude-1000/s/209548736370/scratchpad/real/out/people/cure-mask.jpg (strokes on the crown, 230-520,90-330). /tmp/claude-1000/s/209548736370/scratchpad/real/survey/people/hd0.jpg (tied and bun) and nb3.jpg (bob from behind). Photograph: /tmp/claude-1000/s/209548736370/scratchpad/real/refs/people/portraits/heads.jpg: single strands over the brow through which skin is seen, a parting, flat hair over the ear, loose hairs along the outline, a ponytail that thins out.
- **Target**: No published dimension of haircuts is known; take them from photographs with the head's size as the scale (AIST, see faces). What must be there: a hairline that is not a line (single hairs 5-15 mm before the full growth, estimate), skin between the strands of a fringe, strands that start at a whorl or a parting and all follow the same flow, 5-10 mm over the skull at the sides of short cuts (estimate), loose strands breaking the outline, tips that thin out. Ponytail: a bunch gathered at a band, 15-25 mm thick there (estimate), falling in locks.
- **Files**: `tools/blender/people/people_hair.py`, `tools/blender/people/people_groom.py`, `tools/blender/people/people_head.py`, `tools/blender/people/people_shapes.py`, `tools/blender/people/people.py`, `tools/blender/people/people_fit.py`, `frontend/src/game/city/people/looks.ts`, `frontend/src/game/city/people/PeopleView.ts`
- **Contract**: Three tubes: 'hair' = tight dark shell, 18 rows x 27 columns, 884 triangles, 448 x 256 px; 'locks' = strips, 5 600 triangles, exactly 400 strips for EVERY cut, own picture 1024 px wide; 'tail' 15 x 13, 336 triangles, 64 x 96 px. Shell and locks are cut out by the picture, not by see-through material. Cuts that cover the ears use a '-under' head (list UNDER in looks.ts). Hair must stay outside skull, collar, hood and mask, also with the head bent (clip 'ground'). Same tests as for faces.
- **Done when**: Sheet 'hair' of people-sheet.cjs from front, side and back, by dawn and night, beside heads.jpg and refs/people/37929.jpg. Measurable: no straight run longer than 15 mm in the lower edge of a fringe or hairline; skin visible through the fringe; outline broken by single strands at 1.5 m, not flickering at 6 m (a series of eight pictures with SERIES=8). No strip in a hood or coat. 400 strips a cut, triangles not above today's 27 304 at the finest level for all slots together.
- **Seen from**: As faces, and more often: from behind the wheel most people are seen from the side or the back, where hair is all there is of the head.
- **Weight**: first
- **State**: BEING CHANGED on 12-26 23:30-23:47, not committed: 'thin' (locks shortened at the bald edge, single hairs painted), 'bob' (locks no longer hang lower than the others), and women in hoodies now wear 'tied' (looks.ts). Take that commit first and look again at thin, bob, medium and tied over hoods before starting.

### neck-throat-and-neckbands

**The town's people: neck part of 'head', tubes 'collar', 'under', 'bib' of the tops, hoods**

- **Part**: Neck, throat, collar bones; where shirts, jumpers and hoods meet the neck
- **Wrong now**: The neck is a plain tube almost as wide as the jaw, without the two cords from ear to breastbone, without larynx, hollow of the throat or collar bones; the jaw runs into it with no shade line, so people in open jackets look long-necked. Neckbands meet the skin in a torn saw edge, with teeth 5-10 mm long at 1.3 m. A hood lies round the neck as a stack of 5-10 mm terraces.
- **Seen in**: /tmp/claude-1000/s/209548736370/scratchpad/real/survey/people/z3c.jpg (tube necks at 60-190,300-440 and 850-1030,580-770). /tmp/claude-1000/s/209548736370/scratchpad/real/out/people/cure-mask.jpg (saw edge of the rib collar at 280-490,590-640 left, 1050-1230,570-610 right). /tmp/claude-1000/s/209548736370/scratchpad/real/survey/people/hd0.jpg and nb3.jpg (hoods in terraces). Photograph: /tmp/claude-1000/s/209548736370/scratchpad/real/refs/people/portraits/heads.jpg, lower row (jaw edge, cord of the neck, collar lying clean on it); refs/people/37929.jpg.
- **Target**: Neck girth as in the code: man 365 mm, woman 315 mm (neck() in people_body.py; survey AIST 1991-92 and 2004-06). Jaw corners 114 mm / 105 mm apart (AIST, people_head.py): in front view the neck must be visibly narrower than the jaw. Needed: jaw edge with a shade under it, cords of the sternomastoid to the breastbone, larynx on men, hollow between the collar bones, collar bones under open collars. Neckbands: rib band of even height and one clean edge lying on the skin with 1-3 mm of thickness (estimate; real widths of rib bands not known here). Hood: one soft double cloth with an opening edge, two or three big folds.
- **Files**: `tools/blender/people/people_body.py`, `tools/blender/people/people_head.py`, `tools/blender/people/people_tops.py`, `tools/blender/people/people_cut.py`, `tools/blender/people/people_lay.py`, `tools/blender/people/people.py`
- **Contract**: The neck is part of the head's net (rows below the chin) and must stay inside every collar when the head bends. Collar: 45 rows x 7 columns, 48 x 256 px; 'under' 29 x 7; 'bib' 15 x 13. CAUTION: people_body.py and people_kit.py are part of the key of the kept distance fields; one character changed there settles every garment anew (about half an hour). Prefer to shape the neck in people_head.py. The cure bands() in people.py works at packing time on the baked collar: take it out if your shape makes it needless, or it works twice.
- **Done when**: Sheets 'tops', 'close', and a man looking at his telephone from behind: band edges smooth to 1 mm at 1.3 m, no skin through cloth and no gap in any clip of the walk, stand and telephone poses; jaw edge readable at 4 m by night. Tests of the people folder green.
- **Seen from**: As faces; the neckband is in the middle of every near picture.
- **Weight**: first
- **State**: bands() (skin through collars) committed and holds. Hoods were being looked at by the worker at 23:42 (work/people/hood.ts), so far only by giving women in hoodies tied hair.

### hands-with-fingers

**The town's people, slot 'hand' (m:rest, m:grip, w:rest, w:grip)**

- **Part**: Palm, four fingers, thumb, nails; the grip on telephone, bag and umbrella
- **Wrong now**: A mitten: all four fingers are one tube of 9 rows x 11 columns with grooves drawn between them, 320 triangles for both hands together. It ends in one straight cut edge, has no knuckles, and one single nail patch painted across all four fingers. Round a telephone it is a slab with a polygon outline, so that the telephone seems glued to it.
- **Seen in**: /tmp/claude-1000/s/209548736370/scratchpad/real/survey/people/h1.jpg (four hands, the last from /tmp/claude-1000/s/209548736370/scratchpad/real/work/people/b15/night-sanchome-face-0.jpg at 700-920,950-1080). Also z3.jpg of work/people, woman's raised hand at 290-335,235-300. Photograph: /tmp/claude-1000/s/209548736370/scratchpad/real/refs/people/portraits/p42841.jpg (bent separate fingers round a telephone).
- **Target**: AIST hand data (about 1990, 327 men, 203 women, airc.aist.go.jp/dhrt/hand/data): hand length from wrist to tip of the middle finger man 189.6 mm (SD 8.1), woman 175.4 (7.3); index finger 71.3 (3.7) and 66.5 (3.5). I had these through a web search, the site refused my direct reading: check them there. The code has palm 82 mm, index 72, middle 80, ring 75, little 58, woman x 0.905 (hand_parts() in people_shapes.py); real lengths of middle, ring and little finger and the hand's breadth: not known here, same source has them. Needed: four fingers that can be told apart in outline, each with its own bend, gaps between their tips, knuckles, nails on each finger, thumb with its ball.
- **Files**: `tools/blender/people/people_shapes.py`, `tools/blender/people/people_fit.py`, `tools/blender/people/people_ink.py`, `tools/blender/people/people_walk.py`, `tools/blender/people/people.py`, `frontend/src/game/city/people/figures.ts`, `frontend/src/game/city/people/figures.test.ts`, `frontend/src/game/city/people/PeopleView.ts`
- **Contract**: Tubes 'palm' (80 x 96 px) and 'thumb' (5 x 7 points, 96 triangles, 40 x 48 px), mirrored for the right hand, weighted to the arm's bones; no finger bones exist, so each pose is a shape of its own. The solid already has four rods for fingers (hand_parts), only the one net over them loses them: separate tubes per finger are the straight way. A new tube needs an entry in TUBES (people_fit.py) and must be known to figures.ts: agree on that with Opus. It also costs triangles on every level, and level 3 has 398 of fewer than 400: from level 1 or 2 on the hand must fall back to one tube. The finest level holds 27 304 triangles for all slots together: the locks (5 600) or sleeves (2 400) can give some, or ask Opus for more. Handles go through grip(): bag, umbrella and telephone hang on it.
- **Done when**: Hand sheet at 1 m and 2.5 m (rest, grip on bag handle, umbrella shaft, telephone) beside p42841.jpg: four fingers countable at 2.5 m; no finger through the thing held; index and hand length within 3 mm of the figures above. figures.test.ts green on all four levels.
- **Seen from**: Hands hang free on nearly everybody. Those who look at a telephone hold them at chest height towards the kerb, 1.5-5 m from the camera.
- **Weight**: first
- **State**: Unchanged since the first round; nobody was working on it at 23:47.

### tops-shoulders-folds-hems

**The town's people, slot 'top' (19 shapes)**

- **Part**: Set-in sleeve, chest and back, elbow, waist and hem of shirts, tees, knits, jackets, blousons, coats
- **Wrong now**: The sleeve is set in with a hard step or a puffed cap that stands off the shoulder; the chest is a smooth breastplate without folds from shoulder and armpit; at the elbow lie bunches of thin parallel lines; over the hems of tees, knits and coats run horizontal comb ripples; dark blousons look like rubber. A tee's back is one inflated surface.
- **Seen in**: /tmp/claude-1000/s/209548736370/scratchpad/real/survey/people/m1.jpg (middle: band and step at the shoulder). /tmp/claude-1000/s/209548736370/scratchpad/real/survey/people/c2.jpg (white tee: comb ripples at the hem). z3.jpg of work/people (tee at 230-440,210-450). /tmp/claude-1000/s/209548736370/scratchpad/real/survey/people/cv.jpg (coats from behind). Photograph: /tmp/claude-1000/s/209548736370/scratchpad/real/refs/people/37929.jpg; the two side by side: survey/people/c5.jpg (cloth hangs from the shoulder point, a few big slanting folds, breaks at elbow and waist).
- **Target**: Bodies under them: man 1.715 m, shoulder points 397 mm apart at 1.39 m, chest 880, waist 740, seat 910 mm round; woman 1.585 m, 356 mm at 1.28 m, 820, 640, 890 (people_body.py docstring, AIST 1991-92 and size survey 2004-06). Finished sizes of the garments: not known here; the pattern lengths and room stand in people_cut.py without a source: use a shop's size table for each kind and cite it. Folds to have: from the shoulder point and the armpit across chest and back, two or three broken folds at the elbow, slack over the belt, a hem that hangs in few wide waves; a shoulder seam as a fine line, not a step.
- **Files**: `tools/blender/people/people_cut.py`, `tools/blender/people/people_solve.py`, `tools/blender/people/people_tops.py`, `tools/blender/people/people_lay.py`, `tools/blender/people/people_ink.py`, `tools/blender/people/people.py`, `frontend/public/models/people/people.bin`, `frontend/public/models/people/cloth.webp`, `frontend/public/models/people/dye.webp`
- **Contract**: Nets fixed for all tops: 'low' (trunk under the armholes) 26 x 57 points, 2 800 triangles, 448 x 208 px; 'front_l', 'front_r' 10 x 12, 112 x 104 px; 'back' 10 x 23, 208 x 104 px; 'sleeve' 26 x 25, 2 400 triangles for both, 176 x 224 px. The settled cloth (every third point of the solver's grid) IS the model, the finer folds go into the picture. Folds must work in every step of the walk. Rucksack and shoulder straps lie on the tops: after a top bake --only top,bag. armholes(), blots() and the like in people.py are cures at packing time: remove a cure together with its cause.
- **Done when**: Sheets 'tops' and 'backs' by dawn, night and under a lamp from above, beside 37929.jpg: no step at the shoulder over 2 mm, no more than three parallel ripples of one spacing anywhere, folds visible at 4 m. poke.py: no body through cloth. Triangles and picture not above today's. Tests of the people folder green.
- **Seen from**: The largest surface of every person, from 1.3 m to about 25 m.
- **Weight**: first
- **State**: Pinstripes cured in 20a27a02 (code), holes at chest and neck cured earlier. No work on patterns or folds was going on at 23:47.

### ears

**The town's people, tube 'ear' of the heads**

- **Part**: The outer ear
- **Wrong now**: Two or three nested paper shells with a slit, stuck flat on the head: 5 rows x 16 points, 240 triangles for both, 80 x 64 px. No lobe that hangs, no canal, no root that runs into the cheek; a visible edge where it leaves the head.
- **Seen in**: /tmp/claude-1000/s/209548736370/scratchpad/real/survey/people/m1.jpg (left and right picture) and th1z.jpg, ti4.jpg in the same folder (CPU previews of the newest shapes, large). Photograph: /tmp/claude-1000/s/209548736370/scratchpad/real/refs/people/portraits/heads.jpg, upper right and lower left head: rolled rim, forked inner ridge, bowl, flap before the canal, lobe.
- **Target**: The code says a man's ear is 63 x 33 mm, a woman's x 0.915, older ones up to 5 per cent larger (docstring and first line of ear() in people_head.py; no source named there). Ear length and breadth are common survey items: look for them in the AIST head data, else keep 63 x 33 and call it estimated. The ear leans back and its hind edge stands off the head; the amount in mm is not known here.
- **Files**: `tools/blender/people/people_head.py`, `tools/blender/people/people_fit.py`, `tools/blender/people/people_ink.py`, `tools/blender/people/people.py`
- **Contract**: One tube, mirrored, laid as a leaf over its own plane (ear()); only level 0 has 5 rows, so at the finest level a denser net is allowed if the levels keep their ratio (each under 0.62 of the one before) and level 3 does not grow. Heads named '-under' have no ear. Glasses, mask loops and hair strips end here: their places are worked out on the skull, look at them again.
- **Done when**: Sheet 'close' and a side view at 0.7 m beside heads.jpg: rim, ridge, bowl, flap and lobe readable at 1.5 m; no open edge between ear and head from behind (90-180 degrees); level triangles inside the tests.
- **Seen from**: Every short-haired or tied head seen from the side, from about 3 m on; clear in photo mode.
- **Weight**: second
- **State**: Untouched since the first round. Bake together with the faces (same slot, same pass).

### shoes

**The town's people, slot 'shoes' (m: leather, sneaker; w: pump, sneaker, leather, boot)**

- **Part**: Upper, sole, heel, opening, laces
- **Wrong now**: The sneaker is a loaf: no sole line to be seen at 2 m, laces a painted ladder, no tongue, no padded collar. The woman's pump reads as a closed skin-coloured sock with a brown toe cap: the opening has no edge and no heel can be seen. All shoes are 15 x 17 points in one tube.
- **Seen in**: /tmp/claude-1000/s/209548736370/scratchpad/real/survey/people/s1.jpg (four pairs cut from /tmp/claude-1000/s/209548736370/scratchpad/real/work/people/b17/dawn-eastexit-crowd-0_4.jpg; the pump is the last, at 1020-1140,820-900 there). Photograph: /tmp/claude-1000/s/209548736370/scratchpad/real/refs/people/37929.jpg, lower half (soles with a light line, heel counters, collars, laces) and survey/people/c5.jpg.
- **Target**: In the code: sole thickness leather 26, sneaker 30, pump 22, boot 28 mm, waist lifted 10 mm (shoe() in people_body.py and people_shapes.py; no source named). Real outer lengths, heel heights and sole heights: not known here; take them from makers' tables for size 25.5-26 cm (men) and 23.5-24 cm (women) and cite them, no brands on the shoes. Needed: a sole as a body of its own standing 2-4 mm proud with a groove (estimate), heel block with a visible waist, toe cap, tongue, collar thickness; pump: a cut edge of 1-2 mm thickness (estimate) round a bare instep, and a heel.
- **Files**: `tools/blender/people/people_shapes.py`, `tools/blender/people/people_body.py`, `tools/blender/people/people_fit.py`, `tools/blender/people/people_ink.py`, `tools/blender/people/people.py`, `frontend/src/game/city/people/figures.test.ts`
- **Contract**: Tube 'shoe': 15 rows x 17 columns, 896 triangles for both, 160 x 144 px, the first 0.155 of its rows lie inside the edge. The ankle joint's height belongs to the skeleton and the clips: a heel much higher than today's 18-22 mm needs new clips and is Opus' decision. Ground contact is tested: figures.test.ts wants the standing foot still and never lower than 12 mm under the ground (m:leather and w:pump). shoe() of people_body.py is in the key of the kept fields: a change there settles all garments anew.
- **Done when**: Sheet 'shoes' (1.3 m) and a crossing at 3 m beside 37929.jpg: sole line, heel and opening readable at 2 m, laces crossing over a tongue; w:pump recognised as a shoe with a heel by somebody who is not told. figures.test.ts green.
- **Seen from**: 1.5-6 m, on every pavement and crossing; most visible when people step off the kerb into the headlights.
- **Weight**: second
- **State**: A dark torn mark behind the feet was cured (885d4873). Shape untouched, nobody working on it.

### trousers-on-the-shoe

**The town's people, slot 'bottom' (m: slacks, jeans, wide, tapered; w: slim, straight, flow)**

- **Part**: Leg from the knee down and the hem on the shoe
- **Wrong now**: The wide pair ends as a trumpet with a rope-like roll round the ankle; the others fall as straight pipes down to the shoe, without the soft break and without folds behind the knee.
- **Seen in**: /tmp/claude-1000/s/209548736370/scratchpad/real/work/people/b17/dawn-eastexit-crowd-0_4.jpg at 380-480,560-790 (khaki wide pair); enlarged at the left of /tmp/claude-1000/s/209548736370/scratchpad/real/survey/people/s1.jpg. Photograph: /tmp/claude-1000/s/209548736370/scratchpad/real/refs/people/37929.jpg, man in grey (one or two soft breaks over the instep, hem lying on the shoe) and survey/people/c5.jpg.
- **Target**: Thigh 540 and calf 370 mm round for the man, 520 and 340 for the woman (AIST, people_body.py docstring). Hem widths of such trousers: not known here; take a shop's size table per cut and cite it. Hem of slacks and jeans touches the instep in front and hangs free of the ground behind; one break in front for slacks, two or three small ones for jeans, wide cuts fall straight and fold once.
- **Files**: `tools/blender/people/people_legs.py`, `tools/blender/people/people_bottoms.py`, `tools/blender/people/people_cut.py`, `tools/blender/people/people_solve.py`, `tools/blender/people/people_lay.py`, `tools/blender/people/people.py`
- **Contract**: Tubes 'seat' 10 rows x 45 columns, 384 x 96 px; 'leg' 34 x 29, 3 696 triangles for both, 200 x 384 px; the same net for all cuts, skirts have a tube of their own (26 x 49). Shares of the bones at the fork come from leg_weights in people_ink.py and were cured with care: do not touch them. The break must work with a straight and with a bent knee, since the clip bends the same cloth.
- **Done when**: Sheet 'legs' and a walk of eight pictures (SERIES=8) beside 37929.jpg: no roll thicker than 15 mm at the hem, no hem under the ground or through the shoe in any frame, break readable at 4 m. figures.test.ts and poke.py clean.
- **Seen from**: 2-15 m; legs move and draw the eye on every crossing.
- **Weight**: second
- **State**: Holes and dark marks at the fork cured. No work going on.

### mask-with-ear-loops

**The town's people, slot 'face' (m:mask, w:mask)**

- **Part**: Pleated face mask
- **Wrong now**: A stiff shell in front of the face that simply stops on the cheek: no ear loops can be seen at all, although the notes say it has them. In the code the sides shrink to one single band of about 7 mm in front of the ear, there are no two cords. The side edge can break into jagged teeth. In profile it is a right-angled beak; there is no bent nose wire and the pleats hardly show.
- **Seen in**: /tmp/claude-1000/s/209548736370/scratchpad/real/out/people/cure-mask.jpg, left half: side edge torn at 420-450,425-510 and nothing between it and the ear; right half: corner in the air at 1040-1060,400. /tmp/claude-1000/s/209548736370/scratchpad/real/survey/people/m1.jpg, left picture. No photograph of a mask at this distance is in refs/people: get one (free to look at, never committed) before starting.
- **Target**: A pleated non-woven mask of common size is 175 mm wide and 90 mm high when flat (Iris Ohyama PK-NV40L, irisohyama.co.jp; another maker 175 x 95 mm at misumi-ec.com); smaller ones vary with the maker. Elastic: round cord 4 mm or flat band 6 mm (Iris Ohyama DAILY FIT MASK). Unfolded height and length of the loops: not known. In the code it is 80-94 mm high and spans 56-65 degrees to each side. Needed: three pleats open over nose and mouth and closed at the welded side seams, wire bent over the bridge of the nose, chin tucked in, small gaps at the cheeks, two loops from upper and lower corner to behind the ear.
- **Files**: `tools/blender/people/people_shapes.py`, `tools/blender/people/people_fit.py`, `tools/blender/people/people_head.py`, `tools/blender/people/people.py`, `frontend/src/game/city/people/looks.ts`
- **Contract**: Tube 'mask': 6 rows x 15 columns, 140 triangles, 96 x 64 px, one shape per sex laid over the furthest of all faces of that sex: it must clear every head, new ones too. It is rigid on the head bone. Loops need more columns or strips of their own; a new tube costs on every level (see hands). The slot holds mask OR glasses, never both.
- **Done when**: Front, 60 and 90 degrees at 1.5 m on three broad and three narrow heads: two loops per side visible and ending behind the ear (or in the hair), no jagged edge, no cheek through the cloth, wire and pleats readable. Same at 0.72 m without teeth in the edge.
- **Seen from**: Worn by a part of the crowd all over the town; 1.3-10 m. White or black, so it is the brightest or darkest thing in the face.
- **Weight**: second
- **State**: Cured lately: cheeks through the mask (picture of 23:02). Not in work. Bake after the faces, never before (2-5 minutes).

### telephone-and-glasses

**The town's people, slot 'thing' (telephone) and slot 'face' (glasses)**

- **Part**: Telephone body; spectacle frame
- **Wrong now**: Telephone: a black slab whose four corners are each cut off in one flat of 6 x 6 mm, eight points round, no rim, no camera, no buttons; at an angle it reads as a six-cornered shard. Glasses: everybody wears the same two big wire rings; their inner edges stand 28 mm apart, wider than any common bridge, joined by one straight wire; the wire is 2.7 mm thick everywhere; the side piece is one straight line that ends beside the ear; no nose pads.
- **Seen in**: Telephone: /tmp/claude-1000/s/209548736370/scratchpad/real/out/people/face-dawn.jpg at 85-160,610-660 and the first and last hand in /tmp/claude-1000/s/209548736370/scratchpad/real/survey/people/h1.jpg. Glasses: /tmp/claude-1000/s/209548736370/scratchpad/real/survey/people/z3c.jpg at 835-1040,420-480. Photographs: /tmp/claude-1000/s/209548736370/scratchpad/real/refs/people/portraits/p42841.jpg (telephone in the hand) and heads.jpg (upper middle and lower left: frame with a thicker upper bar, pads, hinge, side pieces over the ear).
- **Target**: Telephone now 73.6 x 149 x 9.0 mm (telephone() in people_shapes.py); a common one is 71.6 x 147.6 x 7.80 mm (iPhone 15, support.apple.com, as a size only: no maker's mark or recognisable camera of a brand). Corner radius: not known, measure it on a photograph. Glasses now 47 x 36 mm per glass (glasses()); bridges are mostly 14-24 mm, side pieces 120-150 mm (allaboutvision.com/ja). Rim thickness: not known. Wanted: rounded corners in at least three steps, a rim, a neutral camera block, screen inset; two or three frames (thin wire, dark plastic, half rim) with bridge, pads, hinge, and side pieces that bend down behind the ear.
- **Files**: `tools/blender/people/people_shapes.py`, `tools/blender/people/people_fit.py`, `tools/blender/people/people.py`, `frontend/src/game/city/people/looks.ts`, `frontend/src/game/city/people/PeopleView.ts`
- **Contract**: 'thing': 5 rows x 9 columns, 64 triangles, 64 x 64 px; the lit screen is marked by share b of the picture on its front face: keep that. 'wire': 34 x 5, 16 x 160 px, one line from the left ear to the right, where thickness 0 hides the way between. One shape per sex now; more shapes are added at the end of SHAPES['face'], and looks.ts (Opus) must hand them out with dice of their own. The glasses' lens is not a model.
- **Done when**: Telephone at 1.5 m and 3 m from front, back and edge: corners read as round, thickness as under a centimetre, fingers round it. Glasses at 0.72 and 1.5 m on six heads: pupils within the glasses' middle third, frame touching nose and ears, no wire through a temple. Tests of the people folder green.
- **Seen from**: Telephones: one of the ways to stand and wait, at every crossing and station, 1.5-8 m. Glasses: a part of the crowd, readable to about 6 m.
- **Weight**: second
- **State**: 74d3a967 claims round corners for the telephone; the pictures and the code still show one flat cut a corner. Nobody working on it.

### bags-soft

**The town's people, slot 'bag' (tote, shopper, shoulder, briefcase, pack; cube only for the delivery man)**

- **Part**: Tote and paper bag first, then shoulder bag
- **Wrong now**: Tote and shopper are hard boxes with a dark lid: the bag stands stiff at a slant from the hand, its sides do not sag, the opening is a dark plane, the handles are one round line. Briefcase and rucksack hold at 3-5 m.
- **Seen in**: /tmp/claude-1000/s/209548736370/scratchpad/real/work/people/b19/night-ichiban-crowd-0_4.jpg at 910-980,890-1080; /tmp/claude-1000/s/209548736370/scratchpad/real/work/people/b17/dawn-eastexit-crowd-0_4.jpg at 1000-1040,690-820. Photographs: /tmp/claude-1000/s/209548736370/scratchpad/real/refs/people/37929.jpg and 49336.jpg (bags hang from two handles, sag and fold).
- **Target**: Outer sizes in the code, depth x height x length: tote 110 x 330 x 330, shopper 120 x 340 x 260, briefcase 84 x 280 x 390, shoulder bag 72 x 176 x 244, rucksack 300 wide x 450 high x 156 deep, delivery cube 400 x 430 x 300 mm (bag() in people_shapes.py; no source named). Real sizes: not known here; use a maker's table per kind and cite it. Wanted: two flat handles that go up to the hand, a sagging upper edge, two or three folds from the handles down, a bottom weighed down by what is in it.
- **Files**: `tools/blender/people/people_shapes.py`, `tools/blender/people/people_fit.py`, `tools/blender/people/people_walk.py`, `tools/blender/people/people.py`
- **Contract**: 'case' 9 rows x 17 columns, 256 triangles, 128 x 96 px; 'strap' 25 x 5, 16 x 128 px. Hand bags hang from grip() on the bones of the right arm, straps are laid over the baked tops: bake --only top,bag after a top. Arms that hold a strap are solved poses (STRAP, STRAPS in people_walk.py). No brand on any bag.
- **Done when**: Sheet 'bags' and a walk from the side beside the photographs: bag hangs plumb under the hand in every frame, opening shows two cloth edges and not a lid, nothing goes through the leg. Tests green.
- **Seen from**: 2-10 m, a large part of the crowd; hand height is at the height of a car's window.
- **Weight**: later
- **State**: Shapes unchanged since the first round, nobody working on them.

### driver-in-the-cars-head

**Driver of the nine player cars (node 'driver' in each car's GLB), branch real/cars**

- **Part**: Head, hair, collar, then jacket and trousers
- **Wrong now**: A doll: two lumps as cheeks, a pointed nose and pushed-out lips, brows as thick black bars, hair as a rubber cap with a rolled rim, belt with a torn edge, jacket and trousers without folds or seams. The hands on the wheel are good. In the game he is dim behind the windscreen: at 5-6 m by night one sees a dark cap and a reddish face.
- **Seen in**: /tmp/claude-1000/s/209548736370/scratchpad/real/work/cars/drv-face.png, drv-front.png, drv-side.png, drv-hands.png (sheet: /tmp/claude-1000/s/209548736370/scratchpad/real/survey/people/drv.jpg). In the game: /tmp/claude-1000/s/209548736370/scratchpad/real/out/cars/r2/driver-before-after.jpg, lower right, windscreen at 1290-1470,670-715. Photograph for the head: /tmp/claude-1000/s/209548736370/scratchpad/real/refs/people/portraits/heads.jpg. No photograph of a driver through a windscreen was found in refs.
- **Target**: A man of 1.70 m sitting: sitting height 920 mm, shoulder points 400 mm apart, upper arm 300, forearm 240 to the wrist (docstring of driver.py, AIST 1991-92); head as in the order on faces. Best way: when the town's faces and hair are done, give him one of those heads and cuts as a fixed mesh, instead of a second sculpt. Jacket with zip, collar, shoulder seam and folds at elbow and belt.
- **Files**: `tools/blender/cars/driver.py`, `tools/blender/bikes/cast.py`, `tools/blender/people/people_head.py`, `docs/CAR_REMODEL.md`, `frontend/src/game/render/carModels.test.ts`
- **Contract**: driver.py exists only in branch real/cars (worktree /webgame-by-claude/.claude/worktrees/r-cars), called as driver.sit(soup, seat, wheel, roof) at the end of each <car>_cabin.py. One node 'driver' of its own, materials d_skin, d_lip, d_hair, d_eye, d_coat, d_trouser, d_belt, d_shirt; the coat's colour per car in COATS. The game shows it on the road and hides it in the garage, the waiting room and on ghosts (CarVisual, option driven). Tests: carModels.test.ts 'seats a driver under its roof, on the road only' (whole figure inside the car's box, over 0.6 m high, more than 0.2 m off the middle) and the wheel-house test. All nine cars must be built again with BLENDER=/opt/blender/blender node tools/blender-models.cjs cars (in frontend), then the traffic's models (tools/traffic-models.ts, tools/traffic-wrap.ts).
- **Done when**: The four preview views beside a photograph, and in the game by day and night from 3 and 6 m in front of the R34 and the SU7. Download of the cars not more than about 0.1 MB a car above today. A remodelled vehicle goes in only after the owner has seen its sheet.
- **Seen from**: Own car: in the replay and photo mode, 3-8 m, behind glass. Rivals and other players: 5-20 m. Never in the chase camera from the front.
- **Weight**: later
- **State**: Committed in real/cars (263e6b4f, 27a83b3e). That branch was in work at 23:39 on 12-26 (107ecb76, one file open). Belongs to the cars' family: agree with that order book, so that it is not given out twice.

## Commands

- **0. Where to work**: git -C /webgame-by-claude worktree list; git -C /webgame-by-claude/.claude/worktrees/r-people log -3; git -C /webgame-by-claude/.claude/worktrees/r-people status --short
  (I ran them on 12-26 23:47: branch real/people, HEAD 43e5d5ff, two files changed and not committed (frontend/src/game/city/people/looks.ts, tools/blender/people/people.py). Do not work in this tree while its worker does; take a branch of your own from its last commit.)
- **1. Python for the people (not Blender)**: in tools/blender/people: python3 -m venv <venv> && <venv>/bin/pip install -r requirements.txt   (the pictures and previews also need pillow and opencv-python)
  (tools/blender/people/people.py docstring: 'Runs in a Python with numpy, scipy, numba, trimesh and embreex (requirements.txt), not in Blender'; requirements.txt read. The worker's own venv lies in a scratch folder (/tmp/claude-1000/-webgame-by-claude/93f2b4ea-09fd-4db5-9636-5af98a3916c4/scratchpad/people/venv) and may vanish. Not run by me.)
- **2. Unpack the kept bakes (saves about an hour)**: mkdir -p <work> && tar xzf /tmp/claude-1000/s/209548736370/scratchpad/real/work/people/keep/shapes.tar.z -C <work>
  (I listed the archive: gzip, folders cloth/ (31 entries) and shapes/ (108 entries), over.json; 256 MB, of 21:42. Use described in /tmp/claude-1000/s/209548736370/scratchpad/real/notes/people-round2.md line 169. It lies in /tmp: copy it somewhere durable first.)
- **3. Environment for the solver and the rays**: export NUMBA_CACHE_DIR=<work>/numba PEOPLE_KEEP=<work>/fields NUMBA_NUM_THREADS=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
  (/tmp/claude-1000/s/209548736370/scratchpad/real/work/people/keep/tools/env.sh; PEOPLE_KEEP is read in people_cut.py:112-114 and people_head.py:359-364)
- **4. Settle one garment anew (only when its pattern or the body changed)**: in tools/blender/people: <venv>/bin/python people_cut.py <work>/cloth m:shirt
  (end of people_cut.py ('people_cut.py <folder> <garment> …'). The older line in its docstring ('blender -b -P people_cut.py') is out of date. About 60 s a garment, from the notes.)
- **5. Lay changed shapes again and pack everything**: in tools/blender/people: /webgame-by-claude/tools/gate/run.sh cpu <venv>/bin/python people.py --work <work> --out ../../../frontend/public/models/people --only top:m:shirt,head,face --jobs 4
  (people.py docstring and argparse at people.py:573-576 (--work, --out, --only, --jobs are all there is). --only takes a slot or slot:sex:name. Times from the notes: top 4-12 s, trousers 3-5 s, hair 2-11 s, bag 2 s, mask 2-5 min, head about 2 min, packing 1 min.)
- **6. Write the two pictures**: in frontend: node tools/people-atlas.cjs <work>
  (header of frontend/tools/people-atlas.cjs; docs/SHINJUKU.md:368-369. Makes cloth.webp and dye.webp from the raw bytes in <work>.)
- **7. Look without the game and without the graphics card**: <venv>/bin/python who.py out.jpg 0,60,100,180 1.35,1.80,900 "m/stand:2/top=knit#5b6470;bottom=jeans#33394a;shoes=sneaker#efefec;head=a;hair=short#1c1817"
  (/tmp/claude-1000/s/209548736370/scratchpad/real/work/people/keep/tools/who.py (usage in its first line: out, yaws, 'y0,y1,px', then people); it calls figc.py beside it. figc.py, poke.py, env.sh, pk.sh and unders.py carry the absolute paths of the worker's scratch folder: copy them and change P. Not run by me.)
- **8. Look in the game (graphics card)**: in frontend: npm run build && API_PROXY=http://127.0.0.1:9 npx vite preview --port 4173 ; then /webgame-by-claude/tools/gate/run.sh gpu env URL=http://127.0.0.1:4173/ ONLY=close,face,other,hair,tops,backs,legs,shoes,bags node tools/people-sheet.cjs <out dir>
  (header and SHEETS table of frontend/tools/people-sheet.cjs (close = faces from 1.5 m, face and other = from 0.72 m, shoes = 1.3 m; also row, near, street, crossing, lens). HERE='x,z,yaw' puts them at a real place.)
- **9. Real crowds of the town through the game's camera**: URL=<preview> node see.cjs <plan.json> <out dir>
  (/tmp/claude-1000/s/209548736370/scratchpad/real/work/people/keep/tools/see.cjs; plans beside it one folder up in work/people (plan22.json made the newest pictures b19). Holds an absolute path of the worktree.)
- **10. Tests**: in frontend: npx tsc -b && npx vitest run src/game/city/people && npm run build ; before handing over also node tools/gpu-errors.cjs
  (AGENTS.md 'Commands'; the nine test files in frontend/src/game/city/people. For 43e5d5ff the notes report the whole suite green, and work/people/ck-gpu43.log says '0 distinct errors / warnings', which I read. I ran no test.)
- **11. The threads of the cloth (only if fabrics change; ultra only)**: in frontend: node tools/people-weave.cjs   (writes weave.avif)
  (frontend/tools/people-weave.cjs exists; docs/ASSETS.md from line 497. Not run by me; read its header first.)

## Traps

- tools/blender/people/people_body.py and people_kit.py are part of the key under which the bodies' distance fields are kept (PEOPLE_KEEP). One changed character and every garment is settled anew: half an hour. (notes/people-round2.md, Traps; people_cut.py:112-114)
- Order after a head: head, then the '-under' twins, then pack, then pictures. If the twins are not made again they no longer share the head's square and the picture grows. After a head also --only head,face, because mask and glasses lie on the skull; after a top --only top,bag. (notes/people-round2.md; docs/SHINJUKU.md 361-364)
- people.py cures baked shapes while it packs: armholes, bands, blots, shod, bared, napes, strands. A better shape can be spoiled by the cure for the old one: take the cure out together with its cause.
- All shapes of a tube have the same net; nets() in people.py stops otherwise. The faces of the net must look outwards. Every hair cut has exactly 400 strips.
- The net is laid by rays from an axis: one ray, one surface. Nostrils, the inside of lips, the back of an ear, cloth folded over itself are not found; they need relief in the picture or a tube of their own.
- figures.test.ts: each level under 0.62 of the triangles of the one before, level 3 under 400 (398 now, so nothing is free there), feet still and not lower than 12 mm under the ground.
- In the picture's brightness more than 1.24 means the white of an eye. Skin painted brighter turns into an eye (AGENTS.md, section on Shinjuku's people).
- Contrast of lips, brows and eyes was measured on street photographs at 4 m. What looks right at half a metre is a mask at 4 m: judge at both distances. (notes/people.md, second worker)
- The shared picture is 4096 x 3600 px; pack() stops above 4096 x 4096. About 496 rows are free, and it should not grow: it is already above the owner's rule of 2048 px.
- Never pack while a page loads the files: people.bin and the pictures are read apart and the clothes come out in patches. The bin and both WebP belong to one pack and one commit. (notes/people-round2.md, Traps)
- Look at heads bent forward (clip 'ground', telephone) and from behind, and at skirts and coats in every step of the walk: most old faults showed only there.
- The preview tools (who.py, figc.py, poke.py, see.cjs), the kept bakes and all pictures named here lie under /tmp, with absolute paths of a scratch folder inside. They vanish with a cleanup: copy what you need into your branch first, without photographs.
- Photographs in refs/people are free stock to look at (sources.txt beside them). No pixel of them may go into a model, a texture or a commit.
- docs/SHINJUKU.md:368 names an option --sheet that people.py does not have (people.py:573-576), and the docstring of people_cut.py still says it runs in Blender. Go by the code.
- Heavy jobs only through /webgame-by-claude/tools/gate/run.sh cpu|gpu <command>. The script is on main, not in the r-people worktree: call it by its absolute path. The machine stood still for 48 minutes on 12-26 for lack of memory.
- The driver of the cars is built into nine GLBs: a change of driver.py means nine car builds and then the traffic's models again (AGENTS.md; docs/CAR_REMODEL.md:46 in branch real/cars).

## For Opus, not for the modeller

- Skin in open shade by day is grey-brown and dull; by night a lit face has a hard line down its middle between the lit and the dark side (PeopleView.ts, the flesh's material and PEOPLE.warm). No pores or sheen on brow and nose: the picture holds relief and shade only, gloss is the shader's.
- Glasses have no lens that mirrors anything; a telephone's screen throws no light on the face over it.
- Nobody blinks, speaks or changes his face: the format has 27 body, 4 arm and 2 head bones and no morphs. Open mouths or smiles would have to be heads of their own or new code.
- Rebake the shops' people after every new pack: frontend/tools/city/room-people.ts, then tools/blender/city/room_people.py and rooms_people.py. Nothing notices that they are old. From 1.5 m they have dolls' faces, lean and do nothing (notes/rooms.md).
- looks.ts: who wears which new head, frame, hair or bag. Dice stand in a fixed order: add at the end, or everybody changes clothes.
- New tubes (fingers, mask loops): figures.ts, the shader's reading of slots, and the test 'level 3 under 400 triangles' (398 now).
- A decision about the budget: whether hands, ears and heads may add triangles to the 27 304 of the finest level. The notes give the people +0.6 to 0.9 ms of the card at ultra with a crowd before the camera, 2-6 per cent of a frame at high where 5 are allowed.
- The distance up to which the finest level is drawn (REACH[0] 10 m x NEAR 0.6 or 1 in PeopleView.ts and People.ts: 5.4 m below ultra, 9 m at ultra).
- Ragged shade of hair strips on the back, red-brown halos round bare legs, a dark patch beside a standing foot, the speckle of the knit pattern at ultra: shadow maps, light and the weave picture, not shape.
- Umbrellas are drawn by code in PeopleView.ts, not by a model.
- How many people are where, files of walkers one behind the other, empty pavements by day: trips and ways, not modelling.
- Merge order: real/people, real/cars and the new modelling branch; the bin, both WebP and the code that reads them must arrive in one commit.

## Not certain

- When real/people is finished and merged, and from which commit the modeller shall start: at 12-26 23:47 HEAD was 43e5d5ff with uncommitted work on hair and looks. Every line of mine about hair must be looked at again after that commit.
- The owner's limit of 2048 px for textures against this picture of 4096 x 3600 px: nobody has decided it. I assume 'do not let it grow'.
- Whether more triangles are granted for hands, ears and faces. Without that they must come out of the 27 304 (locks 5 600, legs 3 696, sleeves 2 400).
- Whether the mask's loops are missing or only too thin to be drawn: the code narrows the mask to one band of about 7 mm that ends 81 degrees from the front; in no picture I opened can a loop be seen.
- Sizes without a source: ear 63 x 33 mm, finger lengths except the index, soles, all bags, thickness of rims and neckbands, finished sizes of the garments. Values marked 'estimate' in the orders are mine and no measurement.
- The AIST hand figures and the sizes of mask, telephone and bridges come from results of a web search, not from the pages themselves; the AIST site refused my direct request (403). Check them before building on them.
- How the spread of real faces is (standard deviations of the AIST head survey): not read.
- Some evidence is older than the newest pack: b15 (20:28) and b16 (21:01) were taken before the files of 21:22. The shapes named there (faces, hands) I saw unchanged in newer pictures (z3.jpg 23:27, cure-mask.jpg 23:02), but the exact spots were not photographed again.
- I did not look at the people at quality low, on WebGL 2, or at the traffic's own drivers (cabin figures of the town's cars in branch real/traffic).
- The motorcycle rider: I saw him only small (out/cars/r2/evs-bikes-now.jpg, h2-before-after.jpg). From behind, the forearms end in blunt stumps at the elbow and the back is very smooth, but no photograph of a rider is among the references, so I gave no order. The bike is always seen from behind with him in the middle of the picture: the vehicles' survey should decide.
- Whether driver and rider are already in the cars' order book: that survey was still being written when I finished.
