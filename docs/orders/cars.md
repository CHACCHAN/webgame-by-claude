# The nine cars and three motorcycles

Survey of 2026-12-26/27 (Opus, read-only), one file of the orders in `docs/MODEL_ORDERS.md`, which says what may be begun and what is held by whom. **Look first whether "Wrong now" is still so**: other work went on
meanwhile. Paths under `/tmp` are the survey's own pictures and photographs; they may be gone (photographs: fetch them again by the title or list named; never commit one, nor a picture that holds its pixels).

## How it stands

State on 2026-12-26, 23:45. Branch real/cars, newest commit 107ecb76 (23:39), worktree /webgame-by-claude/.claude/worktrees/r-cars. All nine cars and three bikes were rebuilt that evening (GLBs 21:24 to 22:35).

WHAT HOLDS BESIDE A PHOTOGRAPH: the outlines, proportions and shut lines of all twelve; the window panes (they no longer mirror zebra stripes); cabins with shade, and a driver at the wheel; number plates; the steel of the Cybertruck; the wheels of Supra, FD, Impreza, SU7 and U9; the bikes as a whole, with rider, chain, discs and engine. In the chase view (a car about 340 of 1,920 px wide) most cars pass at a glance.

WHAT DOES NOT HOLD, in the order a stranger sees it:
1. Tail lamps by day. The photographs show deep, wet, saturated red and orange glass. Ours are pale pink discs (R34), a brown smear (S15) or almost black (Impreza). The player looks at them all the time.
2. Three wheels. The S15's spokes look like crumpled foil and the rim's edge is saw-toothed. The R34's are pale flat stars where the car has dark grey, rounded spokes. The Cybertruck's are faint, on a flat tyre.
3. Emblems that are plainly not the car's: a white pear on the FD's nose, empty ovals on Supra and Impreza, nothing on the R34's boot lid.
4. The AE86's clear front corner lamps, which are blank grey plates.
5. On the bikes: the helmet's hinge cover looks like a cartoon eye, some lettering is thin or misplaced, and the H2's tail lamp is two red grids.

FINDINGS OF EARLIER JUDGES THAT ARE CURED (checked in commits and pictures; do not order them again): zebra panes, the FD's high stop lamp and side vent seam, H2 plate, NSR mirrors, empty driver's seat, R34 bonnet duct lip, unbrushed Cybertruck steel, white sheets in rear windows (107ecb76). The U9's plate is only half cured (order u9-plate).

Photographs named 'Commons:' below are listed with author and licence in each vehicle's fitdata/<id>/ref/list.json. I fetched 1,280 px copies to /tmp/claude-1000/s/209548736370/scratchpad/real/survey/cars/ph/. They may vanish: fetch them again by title and never commit them.

## Orders

| Order | Models | Weight |
| --- | --- | --- |
| [rear-lamps-as-glass](#rear-lamps-as-glass) | R34 (r34), Silvia S15 (s15), Impreza (raijin); then compare Supra (supra) | first |
| [s15-wheel](#s15-wheel) | Silvia S15 (s15) | first |
| [r34-wheel](#r34-wheel) | Skyline GT-R R34 (r34) | first |
| [cybertruck-wheel-and-rear-corner](#cybertruck-wheel-and-rear-corner) | Cybertruck (cybertruck) | first |
| [emblems-and-names](#emblems-and-names) | FD (shiden), Supra (supra), Impreza (raijin), R34 (r34); Silvia (s15) only to compare | second |
| [hayate-front-corner](#hayate-front-corner) | AE86 Trueno (hayate) | second |
| [rider-helmet-and-armour](#rider-helmet-and-armour) | The rider on all three bikes | second |
| [bike-lettering-and-livery](#bike-lettering-and-livery) | Hayabusa and NSR250R | second |
| [u9-plate](#u9-plate) | Yangwang U9 (u9) | second |
| [h2-tail-lamp](#h2-tail-lamp) | Ninja H2 (ninjah2) | later |
| [tyre-sidewalls](#tyre-sidewalls) | All road cars except the Cybertruck (own order) | later |

### rear-lamps-as-glass

**R34 (r34), Silvia S15 (s15), Impreza (raijin); then compare Supra (supra)**

- **Part**: Tail lamps: bowls, inner lenses, dividing frames, lens pictures
- **Wrong now**: By day the lamps look like printed discs under a grey film. R34: the outer lens is a pale salmon ring with fine white dots, and the inner lamp's orange middle is dull brown and fills about half of the disc. S15: the amber upper field is grey-brown, and a dark band as thick as a finger divides it from the red; only twelve small square dots glow. Impreza: the red turns almost black towards the middle of the car, and the clear upper window is a grey blur without a visible bulb bowl. The R34's high stop lamp is dark grey instead of red.
- **Seen in**: OURS: /tmp/claude-1000/s/209548736370/scratchpad/real/work/cars/pics6/e00-r34-rear34.jpg (740-1000, 320-460); e02-s15-rear34.jpg in the same folder (720-980, 350-410); e04-raijin-rear34.jpg (695-975, 320-410). PHOTOGRAPHS opened: Commons 'Nissan Skyline GT-R R34 V Spec II rear.jpg' (/tmp/claude-1000/s/209548736370/scratchpad/real/survey/cars/ph/r34-r2.jpg, 90-385 x 185-300: deep wine red with a small bright red centre, an orange centre in the inner lamp, a red high stop lamp). Commons 'Nissan Silvia Spec R b package (GF-S15).jpg' (ph/s15-b.jpg, 190-350 x 278-340: vivid orange-red over red, only a thin dark line between). Commons 'Subaru IMPREZA WRX STi (GDB) rear.JPG' (ph/imp-r.jpg, right side: bright red shell, clear window with visible bulbs). Commons 'Toyota E-JZA80 Supra RZ (24010610301).jpg' (ph/sup-r.jpg: the best close view of such lamps, four deep bowls with upright ribs behind a clear cover).
- **Target**: Real depth and saturated glass. R34: lens radii in our script are 95.0 mm (outer) and 75.5 mm (inner), measured on photographs; the dish is only 4 to 9 mm deep. Make a bowl with a stepped rim, a ribbed fan, and a small domed lens in the middle. The ring's picture must be darker towards the rim and carry no white dots. The inner lamp's orange must read as clear orange. S15: in our script the amber field ends at y = 803 mm and the red begins at about 789 mm, so the band is about 14 mm; measure it on r14 with the solved camera. Impreza: a clear chamber with a bright bowl and two bulbs, a red shell of even depth. The true depths of the bowls are NOT KNOWN: estimate them from close photographs and say so.
- **Files**: `tools/blender/cars/r34_details.py`, `tools/blender/cars/r34.py`, `tools/blender/cars/s15_details.py`, `tools/blender/cars/s15.py`, `tools/blender/cars/raijin_fittings.py`, `tools/blender/cars/raijin.py`, `tools/blender/cars/supra_fittings.py`, `tools/blender/cars/lens_glow.py`, `frontend/public/textures/lamps/r34.webp`, `frontend/public/textures/lamps/s15.webp`, `frontend/public/textures/lamps/raijin.webp`, `frontend/public/models/cars/r34.glb`, `frontend/public/models/cars/s15.glb`, `frontend/public/models/cars/raijin.glb`, `frontend/src/game/render/lampGlass.ts`, `frontend/src/game/render/rearOptics.ts`
- **Contract**: Keep the material names taillight, lens_amber, lens_turn, lens_clear, lens_red, lamp_cover, lamp_frit, lamp_silver, rubber_seal. `taillight` is multiplied by red in the game, so orange lenses need their own material. Lamp materials only on lamp parts. The lamp anchors must stay where carModels.test.ts PLACES has them (r34 tail 0.594, 0.7949, -2.1674; s15 0.6193, 0.761, -2.0999; raijin 0.6711, 0.7921, -2.047). The Impreza's white bulbs are found by their UV (raijin_fittings.py lens_uv, rearOptics.ts `combined`): keep that layout. If a taillight UV layout changes, run lens_glow.py again. Triangles now: r34 189,440, raijin 198,560, s15 173,100 of 200,000: the Impreza has almost no room, so save elsewhere first. Files at most 3 MB, textures at most 2,048 px.
- **Done when**: One sheet per car, before | after, rear 3/4 and tail lamp rows, laid beside the named photograph (photo not committed). Seen for two seconds at the size of the chase view, red reads as red and orange as orange. In the close view one sees a rim, a bowl and a lens, not a print. The lit state at night is unchanged or better. Tests: rearOptics, lampGlass, tailLamps, carModels.
- **Seen from**: Always in view while driving: 4 to 7 m behind the car. A lamp is 15 to 40 px at 1,920 wide, and 150 px and more in the garage and photo mode.
- **Weight**: first
- **State**: DONE in v3.9.0 (598570df, with the driver in the car's head). What was written on 12-26: the shapes were not being changed at 23:45. The shader of paint and trim was (carSurface.ts, uncommitted in r-cars). Part of the paleness is the game's: the cover mirrors the sky (see leaveToOpus). Agree with Opus who goes first; the shape and the lens picture are yours.

### s15-wheel

**Silvia S15 (s15)**

- **Part**: The 16 inch five-spoke wheel, all four
- **Wrong now**: The spokes look like crumpled foil: three to five wavy bright streaks on each spoke, different on every spoke. The outer edge of the rim is jagged all the way round, and each spoke meets the rim with a torn step.
- **Seen in**: OURS: /webgame-by-claude/docs/visuals/cars/remodel-s15.jpg, right column, row 前輪とフェンダー, about (1306-1581, 4014-4309). Still there in tonight's /tmp/claude-1000/s/209548736370/scratchpad/real/work/cars/pics6/e02-s15-front34.jpg (640-720, 380-520). PHOTOGRAPH opened: Commons 'Nissan Silvia Spec R b package (GF-S15).jpg' (/tmp/claude-1000/s/209548736370/scratchpad/real/survey/cars/ph/s15-b.jpg, wheels at 500-618 x 400-555 and 1100-1195 x 388-525): five smooth, broad spokes with one calm shallow hollow, bright silver, a clean round lip, five nuts, a small plain cap.
- **Target**: The same wheel with one calm highlight per spoke and a perfectly round lip. Dimensions as in the script (measured on r14): face radius to 220 mm, nut circle radius 57.15 mm, cap radius 33 mm, tyre radius 310 mm, tyre 205/55R16. Only surface quality is wrong, not the plan. Likely causes to test first (not proven): `ridges()` adds a 5 mm hollow with narrow bumps on a mesh of up to 30 mm triangles (fitkit.wheel_face h 0.030, lmax 0.030); the lip's rings and the separately turned lip do not share points; and the optimiser simplifies `spin_*` parts (0.00045, 0.006, 12).
- **Files**: `tools/blender/cars/s15_running.py`, `tools/blender/cars/fitkit.py`, `frontend/tools/blender-models.cjs`, `frontend/public/models/cars/s15.glb`
- **Contract**: Nodes wheel_fl/fr/rl/rr with spin_* children; one `tire` mesh per wheel (joinWheels expects twelve parts). Hub places front 0.74, 0.31, 1.2625 and rear 0.735, 0.31, -1.2625 within 2 mm (carModels.test.ts PLACES). Materials rim, rim_barrel, rim_metal, rim_black, cal_grey, cal_iron. Rim roughness not below 0.34. fitkit.wheel_face also makes other cars' wheels: change it only with new parameters, or check every car that uses it. Budget 200,000 triangles (now 173,100).
- **Done when**: A wheel close-up from the side and at 45 degrees, by day, dawn and night: no wavy streak, no jagged lip, all five spokes alike. car-flicker.cjs no worse than before. carModels tests pass.
- **Seen from**: Front 3/4 views, garage, photo mode, replay; also as a town car. About 80 px across in a 1,280 px picture, 280 px in a close-up.
- **Weight**: first
- **State**: s15_running.py was last changed in 12e86309 (24 to 25 December). Nobody is on it.

### r34-wheel

**Skyline GT-R R34 (r34)**

- **Part**: The 18 inch six-spoke wheel, hub and cap
- **Wrong now**: Pale beige-silver, flat-faced spokes like a cut-out star, with a light flat disc round the hexagon. The real wheel is dark grey, each spoke has a rounded back that catches one line of light, and it dives into a deep hub.
- **Seen in**: OURS: /tmp/claude-1000/s/209548736370/scratchpad/real/work/cars/pics6/e00-r34-front34.jpg (630-700, 380-520) and /tmp/claude-1000/s/209548736370/scratchpad/real/out/cars/r2/sheet-r34.jpg (right column, front wheel row, about 1400-1500 x 4100-4210). PHOTOGRAPHS opened: Commons 'Nissan Skyline GT-R R34 V Spec II rear.jpg' (ph/r34-r2.jpg, 560-690 x 345-515) and /tmp/claude-1000/s/209548736370/scratchpad/real/refs/cars/r34blue-daikoku1.jpg (450-540, 350-530).
- **Target**: Spokes with a rounded section and a raised spine, narrowing in the middle and widening into the lip. A hub that falls away towards the hexagonal collar. The cap reads black with a light GT-R mark, not red. Colour a dark to middle grey metallic paint: our swatch is #96989a, and the photographs are clearly darker; take the value from two daylight photographs. The script has a flange radius of 246.7 mm, spoke half width 13.2 to 20 mm, crown height only 4 mm and tyre 245/40R18. The true crown height and hub depth are NOT KNOWN: read them off side and 45 degree photographs of fitdata/r34/ref/list.json.
- **Files**: `tools/blender/cars/r34_running.py`, `tools/blender/cars/r34_details.py`, `tools/blender/cars/fitkit.py`, `tools/blender/cars/fitdata/r34/ref/list.json`, `frontend/public/models/cars/r34.glb`
- **Contract**: Nodes wheel_* / spin_*. Hubs 0.74, 0.33, 1.3325 and 0.745, 0.33, -1.3325 within 2 mm. Swatches rim, rim_barrel, rim_metal, rim_black, cal_gold, badge, badge_red in the rim atlas. The script's note at r34_running.py:32 says bare metal came out 'as dark as the road it mirrors': keep it a paint (metalness about 0.6), roughness at least 0.34. Car now 189,440 of 200,000 triangles.
- **Done when**: Laid beside r34-r2.jpg at the same angle, the spokes show one line of light and the same darkness against the tyre. Night picture: the wheel is still readable. carModels tests; flicker sheet.
- **Seen from**: Both wheels of a side fill a fifth of the car's length in every side and 3/4 view.
- **Weight**: first
- **State**: Not being changed. The R34 was last rebuilt on 26 December, 22:19.

### cybertruck-wheel-and-rear-corner

**Cybertruck (cybertruck)**

- **Part**: Wheel casting, all-terrain tyre, rear flare end, bumper's side, a slab hanging below
- **Wrong now**: The wheel is a flat dark disc with short stubs, and only the nuts are seen. The tyre's sidewall carries thin printed lines where the real one has thick raised blocks. At the lower rear end of the rear flare a small torn black shard sticks out. The bumper's side is a flat plate of nearly even height. A dark slab hangs under the bumper behind the rear wheel.
- **Seen in**: OURS: /tmp/claude-1000/s/209548736370/scratchpad/real/work/cars/pics6/e08-cybertruck-rear34.jpg (wheel 585-745 x 355-590, shard about 755-790 x 440-460, slab 830-880 x 535-580) and e08-cybertruck-front34.jpg (520-700, 345-585). PHOTOGRAPHS opened: Commons '2024 Tesla Cybertruck Foundation Series, rear left (Greenwich).jpg' (ph/cyb-r.jpg, wheel 605-840 x 445-690, bumper 830-1250 x 455-610); /tmp/claude-1000/s/209548736370/scratchpad/real/refs/vehicles2/cybertruck-steel.jpg (300-500, 335-680) and cybertruck-street.jpg in the same folder (620-780, 470-570).
- **Target**: Wheel: seven lobes round a sunk heptagon with six nuts (the script has this plan), each lobe with broad bevels and a clear fork, standing well out of a dark barrel, so that every fork is seen from 5 m. Tyre LT285/65R20 (radius 423.4 mm in our model): raised angular shoulder blocks and an angular ring of plates on the sidewall, as geometry or a strong normal map. Their height is NOT KNOWN: estimate it from the steel photograph. Flare: two bevelled faces with the joint line seen in cyb-r.jpg and a clean end on the bumper. Bumper's side: its lower edge rises to the rear in a wedge, closed underneath by a dark sloping block. Overall 5,683 x 2,027 x 1,791 mm, wheelbase 3,635 mm (docs/ASSETS.md car table).
- **Files**: `tools/blender/cars/cybertruck_running.py`, `tools/blender/cars/cybertruck_fittings.py`, `tools/blender/cars/cybertruck_panels.py`, `tools/blender/cars/cybertruck_surface.py`, `tools/blender/cars/car_common.py`, `frontend/public/models/cars/cybertruck.glb`
- **Contract**: Hubs 0.8773, 0.4234, +/-1.8175 within 2 mm. Materials rim, rim_deep, rim_nut, hub_end, clad, u_seal, satin_black, tire. The hanging slab is probably a dark filler wall of `core()` in cybertruck_running.py (the pieces at z -2.470 to -2.400 or -2.900 to -1.600): hide it above the bumper's lower edge without opening a view of the road. car_common.tyre and tyre_material serve every car: give the Cybertruck its own variant. 85,803 triangles now, so about 100,000 are free; file 1.46 of 3 MB.
- **Done when**: Rear 3/4 and wheel close-up beside cyb-r.jpg: the forks count seven at a glance, the sidewall throws small shadows, no shard, nothing hangs below the bumper that the photograph does not have. Look also from the front corner and from 0.3 m above the road. carModels tests (arches, cabin out of the wheel houses).
- **Seen from**: The largest car: rear corner and wheel are 150 to 200 px of a 1,280 px picture, and in the chase view the bumper is always there.
- **Weight**: first
- **State**: Rebuilt 22:28 on 26 December for the brushed steel. Wheel, tyre and bumper untouched since. Nobody is on them.

### emblems-and-names

**FD (shiden), Supra (supra), Impreza (raijin), R34 (r34); Silvia (s15) only to compare**

- **Part**: Emblems and model names front and rear
- **Wrong now**: FD: a white pear on a navy disc on the nose, and a triangle in a ring at the rear. Supra: an empty oval, and the name at the rear is a chrome thread of 4.6 mm that cannot be read. Impreza: two empty ovals, a blank red plate in the grille, nothing beside the lock at the rear. R34: the middle of the boot lid is empty, no pressed lettering below the lid, no 'V-spec II' at the bumper's upper edge.
- **Seen in**: OURS: /tmp/claude-1000/s/209548736370/scratchpad/real/out/cars/r2/sheet-shiden.jpg (1105-1160, 3010-3045); pics6/e04-raijin-front34.jpg (380-460, 375-440); pics6/e04-raijin-rear34.jpg (675-930, 375-400); pics6/e03-supra-rear34.jpg (rear, no name visible); pics6/e00-r34-rear34.jpg (740-1000, 320-460). PHOTOGRAPHS opened: Commons 'Mazda RX-7 TYPE RS (FD3S) rear.JPG' (ph/fd-r.jpg: name left, mark in the middle, maker's name right); 'Subaru IMPREZA WRX STi (GDB) front.JPG' and '... rear.JPG' (ph/imp-f.jpg, imp-r.jpg: six stars in the oval, pink STi letters in the grille and right of the lock); 'Toyota E-JZA80 Supra RZ (24010610301).jpg' (ph/sup-r.jpg: a bold dark grey brush script over the right lamp); 'Nissan Skyline GT-R R34 V Spec II rear.jpg' (ph/r34-r2.jpg: round mark in the lid's middle, faint pressed SKYLINE under the lid, 'V-spec II' at 325-370 x 320-332).
- **Target**: The marks as own strokes and polygons, never cut from a photo or a maker's file. Supra script: strokes thick and thin like a brush, dark grey, over the right tail lamp. R34: maker's mark in the middle of the lid at about the lock's height, SKYLINE pressed into the panel below the lid (relief under 1 mm, painted in body colour), V-spec II small at the upper right of the bumper. Impreza: six stars in the oval, STi in the grille and at the right rear. FD: the winged mark front and rear, the maker's name at the right rear. Sizes in mm are NOT KNOWN: read them off the photographs through the solved cameras in fitdata/<id>/.
- **Files**: `tools/blender/cars/shiden_fittings.py`, `tools/blender/cars/supra_fittings.py`, `tools/blender/cars/raijin_fittings.py`, `tools/blender/cars/r34_details.py`, `tools/blender/cars/fitkit.py`, `tools/blender/cars/skinkit.py`, `frontend/public/models/cars/shiden.glb`, `frontend/public/models/cars/supra.glb`, `frontend/public/models/cars/raijin.glb`, `frontend/public/models/cars/r34.glb`
- **Contract**: FIRST ask Opus in docs/HANDOVER.md section 0 for a yes. The scripts of FD, Supra and Impreza say on purpose 'nothing written', while the owner chose to have logos on trains and bikes (docs/ASSETS.md:602 and :695-696), and the R34, S15, SU7 and U9 already carry theirs. Materials badge, badge_red, badge_blue, c_metal, chrome; group 'badge'. fitkit.letters draws 0.355 of the height asked for. Strokes under 3 mm belong into a decal, not into geometry (s15_details.py badges()). Impreza has only 1,440 triangles left.
- **Done when**: Front and rear close-ups beside the photographs: a stranger names the make. From 5 m no row of dots and no flicker (car-flicker.cjs). carModels tests.
- **Seen from**: Read in the garage, photo mode and car select; in the chase view the rear marks are 10 to 30 px.
- **Weight**: second
- **State**: Untouched. The FD's pear has been there since the remodelling. Waits for the yes above.

### hayate-front-corner

**AE86 Trueno (hayate)**

- **Part**: Clear corner lamps in the front bumper, the bumper's lower half
- **Wrong now**: Outside each orange indicator sits a grey rectangle with a soft gradient, like brushed sheet metal; no glass, no bulb, no reflector. The black bumper below has three stacked ribs, while the photograph shows one broad smooth face with a single line and a lip.
- **Seen in**: OURS: /tmp/claude-1000/s/209548736370/scratchpad/real/work/cars/pics6/e05-hayate-front34.jpg (515-575, 420-445 the lamp; 330-600, 430-490 the ribs). PHOTOGRAPH opened: Commons '1986 Toyota Sprinter Trueno 3-door GT APEX.jpg' (/tmp/claude-1000/s/209548736370/scratchpad/real/survey/cars/ph/ae-f.jpg, lamp at about 600-690 x 575-620: clear ribbed glass, bright reflector, a red-tinted bulb).
- **Target**: A clear lens round the corner with visible thickness, a silver reflector with facets behind it, and one bulb. Our lamp field is y 440 to 505 mm, from x = 597.5 mm round to z = 1.872 m. Lower bumper: compare with at least three late-type photographs in fitdata/hayate/ref/list.json before changing it. Whether the ribs belong to another grade is NOT KNOWN. Car 4,205 x 1,625 x 1,335 mm, wheelbase 2,400 mm (docs/ASSETS.md).
- **Files**: `tools/blender/cars/hayate_fittings.py`, `tools/blender/cars/hayate.py`, `tools/blender/cars/hayate_surface.py`, `tools/blender/cars/fitdata/hayate/ref/list.json`, `frontend/public/models/cars/hayate.glb`
- **Contract**: The lamp now uses material `headlight` with half of its picture (front_bumper(), the loop over 'lens_indicator' and 'headlight'). The headlamp anchor must stay at 0.5546, 0.6973, 1.9408 (carModels.test.ts PLACES), so check it when you give the corner lamp another material (lens_clear is read by rearOptics.ts for reversing lamps at the back). Pop-up nodes popup_l / popup_r and popup_lens stay. 148,680 of 200,000 triangles.
- **Done when**: Front 3/4 and face rows beside ae-f.jpg: one sees glass with something behind it, by day and lit at night. carModels, rearOptics and lampGlass tests; headlights still start at the pop-up lamps in a night picture.
- **Seen from**: Front 3/4 in garage, title and replay, and as an oncoming or parked town car; about 60 x 25 px in a 1,280 px picture.
- **Weight**: second
- **State**: Rebuilt 21:58 on 26 December. The lamp has been like this since the remodelling. Nobody is on it.

### rider-helmet-and-armour

**The rider on all three bikes**

- **Part**: Helmet: hinge covers, vents, picture; shoulder and knee cups
- **Wrong now**: At the visor's hinge a plain white disc with a black dot stares like a cartoon eye. The vents are smooth black pills. The light patches on shoulder and knee cups are ovals cut from a few straight edges. The stripes on the helmet have soft smeared borders in the close view.
- **Seen in**: OURS: /webgame-by-claude/docs/visuals/bikes/remodel-hayabusa.jpg, right column, row ライダー (about 1290-1330, 4515-4550 the disc; 1450-1500, 4620-4680 the shoulder) and row 手と計器 (shoulder patch). Tonight's /tmp/claude-1000/s/209548736370/scratchpad/real/work/cars/pics6/e11-hayabusa-rear34.jpg (455-535, 80-150: the vents). PHOTOGRAPH: none of a rider in leathers was opened by me; Commons 'Rider and passenger dragging knee on Suzuki Hayabusa.jpg' is listed in fitdata/hayabusa/ref/list.json. Find two or three close photographs of racing helmets first.
- **Target**: A hinge cover shaped as part of the shell: larger, elongated, following the visor's edge, with a fine joint and a small recessed button in the shell's colour. Vents with an opening, a slider and a lip. Cups with a smooth outline (a curve, not under 40 segments) and a rolled edge. Stripe borders sharp to about 1 mm: the picture is 512 x 1,024 px for half a helmet. Our cover is 51 x 62 mm with a 16.4 mm button; real sizes are NOT KNOWN. Our own design, no helmet maker's mark.
- **Files**: `tools/blender/bikes/rider_gear.py`, `tools/blender/bikes/rider.py`, `tools/blender/bikes/rider_form.py`, `tools/blender/bikes/hayabusa.py`, `tools/blender/bikes/ninjah2.py`, `tools/blender/bikes/nsr250r.py`, `frontend/public/models/bikes/hayabusa.glb`, `frontend/public/models/bikes/ninjah2.glb`, `frontend/public/models/bikes/nsr250r.glb`
- **Contract**: Everything before the rider's own eye (helmet, neck, collar) stays in node `head`, which the rider's view does not draw. Nodes rider, head; materials rider_helmet, rider_visor, rider_suit, helmet_dark, mesh_dark, slider, slider_light, rider_light, rider_plate. Both halves of the helmet read one picture (helmet_uv). All three bikes must be rebuilt. Triangles: ninjah2 179,913, nsr250r 174,954, hayabusa 174,894 of 180,000, so the H2 needs savings first (the leathers have 20,500).
- **Done when**: Rider close-up from the side and from behind on all three bikes: no eye, no straight edges on the cups, crisp stripes. Rider's own view unchanged. bikeModels tests; file at most 3 MB.
- **Seen from**: The rider is in every picture of a bike, about 200 px high in the chase view; the helmet about 60 to 80 px, several hundred in photo mode.
- **Weight**: second
- **State**: Bikes rebuilt 21:35 to 22:08 on 26 December. The rider's shapes are unchanged since. Nobody is on them.

### bike-lettering-and-livery

**Hayabusa and NSR250R**

- **Part**: Painted words and stripes
- **Wrong now**: Hayabusa: GSX1300R on the tail is thin dark red, and its first letters vanish in the copper; SUZUKI on the tank is the same dark red. NSR: the big HONDA runs through the air slot, so the D is cut, and the red stripes end in clean curves where the real ones are torn like brush strokes.
- **Seen in**: OURS: /webgame-by-claude/docs/visuals/bikes/remodel-hayabusa.jpg, right column, row ライダー (about 1770-1840, 4745-4790 GSX1300R; 1300-1430, 4760-4810 SUZUKI). /tmp/claude-1000/s/209548736370/scratchpad/real/judge2/vehicles/raw/G09-nsr250r-front34.jpg (690-805, 315-455: the slot stands inside the word). PHOTOGRAPHS opened: Commons 'Suzuki GSX 1300 Hayabusa DSC00103.JPG' (ph/busa-a.jpg, 1105-1200 x 315-380 black italic GSX 1300R; 595-750 x 290-345 black SUZUKI). Commons '1991年式 NSR250R SE.JPG' (ph/nsr-a.jpg, 540-715 x 395-585: HONDA lies wholly below the slot at 645, 440; torn stripe ends at 525-640 x 330-410 and 930-945 x 130-200).
- **Target**: Hayabusa: GSX1300R and SUZUKI black in the copper scheme, bold and italic, all eight characters readable from 4 m; only the kanji keeps the dark red-brown (#5e2c30), as in busa-a.jpg. NSR: move and scale HONDA so that the slot is free; torn ends on the red stripes, traced by hand from nsr-a.jpg. Letter sizes: ours are 23 mm (GSX1300R), 27 mm (SUZUKI) and 46.5 x 392 mm (HONDA); the real ones are NOT KNOWN, so measure them through the solved cameras in fitdata.
- **Files**: `tools/blender/bikes/busa_face.py`, `tools/blender/bikes/hayabusa.py`, `tools/blender/bikes/nsr_parts.py`, `tools/blender/bikes/nsr_body.py`, `tools/blender/bikes/cage.py`, `tools/blender/bikes/fitdata/hayabusa/ref/list.json`, `tools/blender/bikes/fitdata/nsr250r/ref/list.json`, `frontend/src/game/vehicle/paints.ts`, `frontend/public/models/bikes/hayabusa.glb`, `frontend/public/models/bikes/nsr250r.glb`
- **Contract**: The paint schemes colour materials by name (paints.ts, parts: livery_silver, logo2, livery_red, accent2): keep these. If you split the Hayabusa's words from the kanji, give them a new name and tell Opus, because the blue scheme needs its colour too: Commons '2000 GSX1300R HAYABUSA Pearl Suzuki Deep Blue x Metallic Sonic Silver' shows white letters with a red R. Words on bikes only through cage.letters / cage.lay or busa_face.draped_text. bikeModels.test.ts asks for every part the schemes colour. Budget 180,000 triangles.
- **Done when**: Side views beside both photographs, both sides of the bike, every paint scheme in the garage: words complete, none cut by a slot or a joint. bikeModels and paintFinish tests.
- **Seen from**: Side and 3/4 views, garage, photo mode. HONDA is 100 px long in a 1,280 px picture.
- **Weight**: second
- **State**: The NSR's livery was measured again on 24 to 26 December (df42b780). Nobody is on it now.

### u9-plate

**Yangwang U9 (u9)**

- **Part**: Rear number plate in its recess
- **Wrong now**: Seen from behind and a little above, a dark bar cuts off the plate's upper row: one reads only the lower line '7 28'.
- **Seen in**: OURS: /tmp/claude-1000/s/209548736370/scratchpad/real/work/cars/pics6/e06-u9-rear34.jpg (890-950, 375-425), taken at 23:36 on 26 December. PHOTOGRAPH opened: Commons 'Yangwang U9 JMS 2025 rear.jpg' (/tmp/claude-1000/s/209548736370/scratchpad/real/survey/cars/ph/u9-r.jpg): the show plate sits low in the black recess, fully clear of the lamp bar above it.
- **Target**: The whole plate visible from the chase camera's height and from 1.5 m eye height at 5 m. It now stands at y = 705 mm, z = -2,305 mm, tilted 14.6 degrees (u9_tail.py:360). Lower it and, if needed, lean or set it further out, within the recess. The amount must be found by a line of sight from the lamp bar's lower edge. The plate is our game's Japanese size; no photograph shows a U9 with one.
- **Files**: `tools/blender/cars/u9_tail.py`, `tools/blender/cars/u9.py`, `tools/blender/textures/plates/u9.png`, `frontend/public/models/cars/u9.glb`
- **Contract**: skinkit.plate; the plate lamp and the camera above it stay clear of the upper row (note at u9_tail.py:361). carModels.test.ts expects a plate lamp ('...P') for the U9. 178,662 of 200,000 triangles.
- **Done when**: Chase, rear 3/4 and straight rear pictures: both rows readable, no part through the plate, plate lit at night. carModels and rearOptics tests.
- **Seen from**: In the middle of the chase view all the time, about 50 px wide.
- **Weight**: second
- **State**: A first repair is in real/cars (picture /tmp/claude-1000/s/209548736370/scratchpad/real/out/cars/r2/u9-plate-before-after.jpg). The bar over the upper row remains.

### h2-tail-lamp

**Ninja H2 (ninjah2)**

- **Part**: Tail lamp
- **Wrong now**: Two slanted red blocks with a grid of dots, apart from each other, like stickers on the tail's corners.
- **Seen in**: OURS: /tmp/claude-1000/s/209548736370/scratchpad/real/work/cars/pics6/e10-ninjah2-rear34.jpg (665-700, 185-210) and /webgame-by-claude/docs/visuals/bikes/remodel-ninjah2.jpg, right column, row ライダーの背中 (about 1640-1700, 5445-5475). PHOTOGRAPH opened: Commons 'Kawasaki Ninja H2 CARBON (2BL-ZXT02J) rear.jpg' (/tmp/claude-1000/s/209548736370/scratchpad/real/survey/cars/ph/h2-r.jpg, 365-510 x 15-120): ONE lamp across the tail, a dark red angular frame round a clear faceted middle.
- **Target**: One lamp body with a red frame of light round a clear, faceted middle with depth. That photograph is a later Carbon version; our bike is the 2015 one. Commons '2015 Kawasaki Ninja H2 (17568166468).jpg' (ph/h2-15.jpg, about 980-1025 x 165-215) shows only an upright red strip from the side. Whether the 2015 lamp has the same middle is NOT KNOWN: check it on p003 to p006 of the list first. Dimensions not known.
- **Files**: `tools/blender/bikes/h2_parts.py`, `tools/blender/bikes/h2_body.py`, `tools/blender/bikes/ninjah2.py`, `tools/blender/bikes/fitdata/ninjah2/ref/list.json`, `tools/blender/cars/lens_glow.py`, `frontend/public/textures/lamps/ninjah2.webp`, `frontend/public/models/bikes/ninjah2.glb`
- **Contract**: Material taillight (its light comes from lens_glow.py's picture in the same UV layout), lens_red; group 'tail_lamp'. The lamp places are checked by bikeModels.test.ts. The bike has 179,913 of 180,000 triangles: take out at least as many as you add, from parts nobody sees.
- **Done when**: Rear and rear 3/4, by day, lit and braking at night: one lamp, red frame, clear middle. bikeModels, tailLamps and lampGlass tests.
- **Seen from**: In the middle of the chase view of this bike, but only about 35 px wide.
- **Weight**: later
- **State**: H2 rebuilt 26 December for its plate. The lamp is untouched.

### tyre-sidewalls

**All road cars except the Cybertruck (own order)**

- **Part**: Tyre sidewall and shoulder
- **Wrong now**: Every car has the same smooth ring with NOCTURNE four times round it, no size to be found, no rib that guards the rim, no edge between sidewall and tread. Sporty and old cars wear the same tyre.
- **Seen in**: OURS: /webgame-by-claude/docs/visuals/cars/remodel-s15.jpg, right column, row 前輪とフェンダー (about 1235-1625, 3960-4360). PHOTOGRAPHS opened: Commons 'Toyota Sprinter Trueno GT APEX - Germany 02.jpg' (/tmp/claude-1000/s/209548736370/scratchpad/real/survey/cars/ph/ae-r.jpg, 860-960 x 480-735: size lettering and a tall soft sidewall) and Commons 'Nissan Skyline GT-R R34 V Spec II rear.jpg' (ph/r34-r2.jpg, 520-700 x 330-530: a low sidewall with a rim-guard rib).
- **Target**: Two or three sidewall kinds: tall touring (AE86; the script's default is 185/60R14), low sport with a rim-guard rib (R34 245/40R18, Supra front 235/45R17), modern electric cars. Invented maker's name twice and the size twice round the tyre, two or three fine ribs, a wear edge at the shoulder. Heights of ribs and letters are NOT KNOWN; 0.5 to 1 mm is my guess.
- **Files**: `tools/blender/cars/car_common.py`, `tools/blender/cars/skinkit.py`, `tools/blender/cars/s15_running.py`, `tools/blender/cars/r34_running.py`, `tools/blender/cars/supra_running.py`, `tools/blender/cars/hayate_running.py`, `tools/blender/cars/shiden_running.py`, `tools/blender/cars/raijin_running.py`, `tools/blender/cars/su7_running.py`, `tools/blender/cars/u9_running.py`
- **Contract**: car_common.tyre / tyre_material (2,048 x 1,024 set, UV: v 0 to 0.25 inner side, 0.25 to 0.75 tread, 0.75 to 1 outer side). Outer radius and width per car stay, because the physics and PLACES use them. Material name `tire`, one mesh per wheel. No real maker's name. File at most 3 MB: watch the normal map's size.
- **Done when**: Wheel row of the sheet for R34, AE86 and SU7: three different tyres, the size readable in photo mode, no moire from 10 m (car-flicker.cjs). All car tests, because every car is rebuilt.
- **Seen from**: Seen in the garage and photo mode; under 5 px of sidewall detail in the chase view.
- **Weight**: later
- **State**: The colour of the rubber was just changed by Opus (81ef5279). The shape is untouched. Do this last, together with another rebuild of all cars.

## Commands

- **0. Where to start**: git -C /webgame-by-claude/.claude/worktrees/r-cars log --oneline -5 ; git -C /webgame-by-claude merge-base --is-ancestor real/cars real/all && echo merged
  (I ran both at 23:45: real/cars was NOT in real/all (59 commits ahead). frontend/src/game/render/carSurface.ts was being edited there, uncommitted. Start your own branch and worktree only from the commit Opus names in docs/HANDOVER.md section 0.)
- **1. Build one car**: from <your worktree>/frontend: BLENDER=/opt/blender/blender /webgame-by-claude/tools/gate/run.sh cpu node tools/blender-models.cjs cars <id>     (ids: hayate raijin shiden supra r34 s15 cybertruck u9 su7)
  (docs/CAR_REMODEL.md:288 (same scripts give the same file to the byte); ids in frontend/tools/blender-models.cjs:60; the gate is /webgame-by-claude/tools/gate/run.sh (on main). Read, not run by me.)
- **2. Build one bike with its rider (about 5 minutes)**: from <your worktree>/frontend: BLENDER=/opt/blender/blender /webgame-by-claude/tools/gate/run.sh cpu node tools/blender-models.cjs bikes <id>     (ids: nsr250r ninjah2 hayabusa). For a trial put PARTS=<dir> before it, and ONLY=<part>,<part> to rebuild only these.
  (docs/CAR_REMODEL.md:241; PARTS / ONLY in frontend/tools/blender-models.cjs:20-21 and :464. Read, not run.)
- **3. Look without the graphics card: what paint and panes mirror**: from <your worktree>/frontend: npx tsx tools/car-mirrors.ts <out dir> <ids>
  (file exists; described in docs/CAR_REMODEL.md. Read, not run.)
- **4. Before/after sheet in the game's light**: from <your worktree>/frontend: npm run build && API_PROXY=http://127.0.0.1:9 npx vite preview   then   URL=http://127.0.0.1:4173/ MODELS=before@<old.glb>,now /webgame-by-claude/tools/gate/run.sh gpu node tools/car-sheet.cjs <id> <out.jpg>   (old file: git show <commit>:frontend/public/models/cars/<id>.glb > <old.glb>; bikes: .../models/bikes/<id>.glb)
  (header of frontend/tools/car-sheet.cjs:2-12; preview rule in AGENTS.md, Environment notes. Read, not run.)
- **5. Flicker from a distance**: from <your worktree>/frontend: URL=http://127.0.0.1:4173/ MODELS=before@<old.glb>,now /webgame-by-claude/tools/gate/run.sh gpu node tools/car-flicker.cjs <id> <out.jpg>   and again with SET='{"upscale":true,"upscaleMode":"quality"}'
  (docs/CAR_REMODEL.md and AGENTS.md (Cars, 'Looks'). Read, not run.)
- **6. Tests of the finished file**: from <your worktree>/frontend: /webgame-by-claude/tools/gate/run.sh cpu npx vitest run src/game/render
  (docs/CAR_REMODEL.md:289. It includes carModels, bikeModels, rearOptics, lampGlass, tailLamps, tailpipes, rideClearance, paintFinish and shadowHull tests (files listed by me; not run).)
- **7. What burns behind a tail lamp's lens (only if the lens' UV layout or picture changed)**: from <your worktree>: python3 tools/blender/cars/lens_glow.py <id>     -> frontend/public/textures/lamps/<id>.webp
  (tools/blender/cars/lens_glow.py:1-10; `import PIL, numpy` works with this python3 (tried).)
- **8. Cars only: the copies that drive in the traffic**: from <your worktree>/frontend: npx tsx tools/traffic-models.ts <id> && npx tsx tools/traffic-wrap.ts
  (docs/CAR_REMODEL.md:290; vitests compare the stamps. If another branch also changes the traffic, leave it and write 'needs step 8' into the handover.)
- **9. After the owner has seen the sheet (Opus does this)**: from frontend: node tools/thumbs.cjs <id>; course films and course art only if the look changed much
  (docs/CAR_REMODEL.md:291)

## Traps

- real/cars is not in main or real/all yet. The scripts on main are older (v3.8.0): starting there would throw away the third remodelling (checked with git merge-base).
- tools/gate/run.sh is on main (f3d659eb), not in the older worktrees: call it by its full path. Two heavy jobs of a kind at once are the limit; Blender with -t 4 (header of tools/gate/run.sh; docs/MODEL_ORDERS.md section 1).
- Triangle limits are nearly used up: raijin 198,560, supra 191,620, r34 189,440 of 200,000; ninjah2 179,913 of 180,000 (counted from the GLBs of real/cars; limits in carModels.test.ts and bikeModels.test.ts).
- `taillight` is multiplied by red in the game: an orange lens in that material goes brown. The picture of the light is a separate file in the same UV layout; run lens_glow.py after a change (tools/blender/cars/lens_glow.py:1-10).
- The Impreza's reversing bulbs are found by UV coordinates (tools/blender/cars/raijin_fittings.py lens_uv; rearOptics.ts).
- Lamp materials only on lamp parts: the game works out where the lamps are from their triangles (AGENTS.md, Cars; PLACES in carModels.test.ts).
- Hub places, tyre radius and width are fixed by the physics; the test allows 2 mm (carModels.test.ts:60).
- fitkit.letters draws 0.355 of the height asked for (docs/CAR_REMODEL.md:111 and :171).
- Nothing thinner than a pixel with its own colour or normal: from 3 m it becomes a row of dots. Put it into a decal (docs/CAR_REMODEL.md; tools/blender/cars/s15_details.py badges()).
- Roughness of rims at least 0.34, flat bare metal at least 0.45, or the low sun burns them out (docs/CAR_REMODEL.md:104 and :234).
- Faces leaning more than 22 degrees under the vertical go black at night; lower half of doors at most 20 degrees (docs/CAR_REMODEL.md:226-229).
- The dark liners behind the skin must be rebuilt after a change of the skin, or black teeth show through the paint (docs/CAR_REMODEL.md:267).
- Cabin parts inside a wheel house stop the build. Mark new wheel houses with wheelhouse.mark (docs/CAR_REMODEL.md:275-283).
- Bike part names must not start with body, wheel_, spin_, steer, popup_, anchor_ or headlight_target, nor contain exhaust, muffler or tailpipe. Every new group needs a simplify rule in blender-models.cjs (docs/CAR_REMODEL.md, section on bikes, :263).
- car_common, fitkit, skinkit, panelkit and nextkit serve all cars: a change there changes every car at its next build. Add parameters with the old value as default, and rebuild one other car to see that its file stays the same.
- tailpipes.ts, rideClearance.ts (ARCH) and rearOptics.ts hold measured places: measure again if a shape moved (docs/CAR_REMODEL.md:289).
- Reference pictures that mislead: refs/cars/gtr-shibuya-night.jpg carries a game's logo, refs/vehicles2/r34-dusk-rear.jpg is probably from a game too, r34-toy.jpg is a scale model, and fd-white-*.jpg is a modified car. fd-red-road.jpg has an earlier bumper than our series 8. Commons 'Moscow, Nissan Silvia (S15) ... 01.jpg' (r15) has other wheels.
- The R34's front bumper lens is right as a clear one: the 'V-spec II' in Commons 'Nissan GF-BNR34 Skyline GT-R V-spec II (22091110271).jpg' has clear lenses there. Do not make it orange.
- The photographs' pixels must never enter the repository, nor any overlay or mask picture that holds them (AGENTS.md; docs/MODEL_ORDERS.md section 1).
- A new or changed vehicle goes in only after the owner has seen its sheet (docs/MODEL_ORDERS.md section 1).

## For Opus, not for the modeller

- Say yes or no to the maker's marks on FD, Supra, Impreza and R34 (order emblems-and-names): the scripts leave them blank on purpose, while the owner's recorded choice covers trains and bikes.
- Merge real/cars and name the commit Astra starts from. At 23:45 it was 59 commits ahead of real/all, with carSurface.ts still being edited.
- The cover over tail lamps (material lamp_cover) lays a pale veil and mirrored landscape over unlit lenses, strongest on R34, S15 and Impreza. This is half of the pale-lamp fault.
- Tyres are still brown in low sun in the pictures of 23:36 (pics6 Cybertruck, AE86, Ninja H2), after 81ef5279.
- Window frames and mouldings, the U9's wing and the Cybertruck's black cladding turn brown in low sun (pics6: raijin, su7, u9, cybertruck). The photograph of the red U9 shows glossy black.
- Saw-toothed shadow edges along lower bumpers, sills and the U9's diffuser, and a jagged light/dark patch on the R34's lower rear bumper corner (pics6/e00-r34-rear34.jpg, 660-780 x 460-500; a wood-grain swirl at the same place by night). It looks like the shadow map, but the normals there were not checked with car-mirrors.ts.
- The R34's high stop lamp uses lens_red and still comes out grey by day. Check rearOptics / the mirrored sky if the model's part is found right.
- The Hayabusa's blue scheme needs its own colour for GSX1300R and SUZUKI once the words are split from the kanji (paints.ts).
- The H2's mirror-black paint looks matt and almost black in the pictures; the photographs of 2015 show a dark mirror.
- A car stands visibly too high just after entering the town in the probe's picture n-shiden-rear34.jpg (gap about 13 cm against 5.5 cm on the course, my estimate). It may be the suspension not yet settled.
- Thumbnails, course films and course art still show the earlier models: renew them once, after the last model is in.
- The driver has one face for all nine cars; only the coat changes. A design decision, not urgent.

## Not certain

- I ran no build, test, browser or Blender: the commands are from the documents and tool headers, except where the proof says I ran it.
- The causes named for the S15 wheel (relief function, mesh width, optimiser) and for the Cybertruck's hanging slab (core()) are my reading of the code, not proven.
- How much of the pale tail lamps is shape and picture and how much is the cover's mirror image: build one car (R34) first and decide then.
- The Cybertruck's torn shard at the flare's end could be a shadow edge instead of geometry. Look at it in Blender first.
- Whether the 2015 H2 has the tail lamp of the photographed Carbon version, and whether its silencer end should be compared with the 2015 photographs too.
- Which AE86 grade has the ribbed lower bumper; only one front photograph was compared.
- The NSR's generation: our model is told as MC21 (1990), and the main photograph is a 1991 SE. refs/vehicles2/nsr-road-*.jpg show round tail lamps and are probably another generation. The white wheels of our scheme were not checked against a maker's picture.
- The R34's exhaust end: ours is one straight round pipe, and the photographs show other, possibly aftermarket, ends. The original is not known to me.
- The lumps I saw on the Hayabusa's tail may be the real swelling of that tail, so I ordered no change of its surface.
- SU7 and the inside of the cabins were only looked at in passing. I found nothing there that a stranger would name first, but I did not compare them with photographs.
