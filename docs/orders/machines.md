# Trains, tanks, fighters, the cockroach

Survey of 2026-12-26/27 (Opus, read-only), one file of the orders in `docs/MODEL_ORDERS.md`, which says what may be begun and what is held by whom. **Look first whether "Wrong now" is still so**: other work went on
meanwhile. Paths under `/tmp` are the survey's own pictures and photographs; they may be gone (photographs: fetch them again by the title or list named; never commit one, nor a picture that holds its pixels).

## How it stands

Checked 12-26/27, up to 00:01. I compared existing game pictures with photographs, read the scripts, tests and handover, and ran one build with three small Blender renders of the E5 (output outside the repository).

WHAT HOLDS. Proportions of the trains, the F-15 (fitted to photographs) and the five tanks (fitted through solved cameras) are recognisable at once. At a third of the screen the E235's side and the F-15's outline pass beside a photograph. The judges' older finding 'tanks look like 1/35 kits' is partly cured on branch real/cars: weathering, darker paint, numbers, black flaps on the Type 10 (commits e059a235, 08f18014, 2df78b6c, d95bc245, c6d0a9d6, b4a62480, 62150682). The F-15's bows are round, its mirrors have glass and the green HUD slab is gone (1bcfe379, 0390f7be, 3dc3958f, 306e41ee).

WHAT DOES NOT HOLD, most visible first:
1. Train roofs. The chase camera (15 m behind the leading bogie, 7.5 m up) shows the leading car's roof through the whole race, about a third of the lower picture. On the E235, the Keikyu and the E5 it is a smooth sheet with an air conditioner like a cushion. docs/MODEL_ORDERS.md does not mention roofs at all.
2. The E5/H5 nose: square-ended tip, pale windscreen, no bogie bay in the cheeks. Astra began this at 23:54.
3. The view from the F-15's seat: a cockpit made of a few boxes.
4. The running gear of all four tracked tanks: tyres the colour of the hull, flat discs, the track a thin ribbon.
5. The Su-47: built from published figures only, never fitted to a photograph. Nose, canopy and intakes have the wrong character.
6. The tanks' armour: surfaces are smooth where the real ones are full of bolts, handles, hinges and joints.

ALREADY ORDERED in docs/MODEL_ORDERS.md chapter 2, so not repeated as orders here; what I can add:
- L0 (2-2): the real nose has a cover seam across the tip, riveted hatches, a long ledge with a rivet row over the bogie bay, and blue stripes with sharp edges (refs/machines/l0-nose-close.jpg, l0-front34.jpg). Ours looks like a plain white tube in the only two pictures I found: docs/visuals/trains/08-loop.jpg, from far off, and the thumbnail.
- Commuter faces (2-3): good at a third of the screen. Up close they lack the rubber gutter line, the polished rounded window frames, door sills, and hoses and bellows in the gap between cars (e235-side.jpg, e235-gap.jpg, e235-side-roofline.jpg against pics3/58-e235-day-front34.jpg).

WHERE THE PICTURES LIE: ours under /tmp/claude-1000/s/209548736370/scratchpad/real/work/cars/ (pics2, pics3, pics4a, pics4b, pics4c, pics5), photographs under /tmp/claude-1000/s/209548736370/scratchpad/real/refs/machines/ (sources.txt has the Flickr ids). Both are temporary folders and can vanish. The photographs are about 1024 px wide, for looking only; no pixel of them may enter the repository.

## Orders

| Order | Models | Weight |
| --- | --- | --- |
| [train-roofs](#train-roofs) | e235 (with sobu, chuosobu), keikyu1000, e5 and h5 first; then tobu30000, tobu50000, tobu80000, tobu90000; e231, e233, jr209 only checked and refined | first |
| [e5-h5-nose](#e5-h5-nose) | e5, h5 | first |
| [f15-cockpit](#f15-cockpit) | f15j, f15j-dj, f15c, f15c-d | first |
| [tank-running-gear](#tank-running-gear) | m1a2, leopard2a5, t14, type10 (shared kit) | first |
| [su47-photo-fit](#su47-photo-fit) | su47 | second |
| [type10-armour](#type10-armour) | type10 | second |
| [m1a2-armour](#m1a2-armour) | m1a2 | second |
| [leopard2a5-armour](#leopard2a5-armour) | leopard2a5 | second |
| [t14-armour](#t14-armour) | t14 | second |
| [type16-body](#type16-body) | type16 | second |
| [f15-skin-nozzles-gear](#f15-skin-nozzles-gear) | f15j, f15j-dj, f15c, f15c-d | second |
| [roach-legs-shell](#roach-legs-shell) | roach | later |

### train-roofs

**e235 (with sobu, chuosobu), keikyu1000, e5 and h5 first; then tobu30000, tobu50000, tobu80000, tobu90000; e231, e233, jr209 only checked and refined**

- **Part**: Roof sheet, gutter and shoulder, air conditioner hood, roof fittings, joint between cars seen from above
- **Wrong now**: E235: from the nose to the tail the roof is one smooth cushion. No rib along the car, no cross joint, no gutter edge; the air conditioner is a pillow with rounded corners and four fields of six flat dark slots; three tiny pegs are all that stands on it. Keikyu: the same smooth sheet, the hood carries two flat fan rosettes and rows of small black tabs. E5: a mirror-smooth green tube with no joint; only a grey strip, two plates and the pantograph on the middle car.
- **Seen in**: Side by side: /tmp/claude-1000/s/209548736370/scratchpad/real/survey/machines/roof-pairs.jpg (left ours, middle and right photographs; holds photo pixels, never commit). Ours: /tmp/claude-1000/s/209548736370/scratchpad/real/work/cars/pics4b/70-e235-chase.jpg, 71-keikyu-chase.jpg, 72-e5-chase.jpg, all x 480-1030, y 470-1080. E5 roof in Blender: /tmp/claude-1000/s/209548736370/scratchpad/real/survey/machines/run/roof.png. Photographs: /tmp/claude-1000/s/209548736370/scratchpad/real/refs/machines/roof-e235-above.jpg (x 280-600, y 470-680), roof-e231-above.jpg (x 200-760, y 140-490), e5-above.jpg.
- **Target**: E235 from the photograph: fine ribs run the whole length of the roof from shoulder to shoulder. A black rubber band closes the gap between cars in the roof's curve. The hood is a flat barrel arch, not a pillow: near-vertical end plates with about three horizontal beads, a sharp edge to the top sheet, grille fields of dark mesh at both shoulders, a row of small openings along the side foot, bright metal ledges with wedge ends on the roof's shoulders beside it. Before each hood stand two black fittings: a flat cross plate on a short stem.
  Published or recorded figures: E235 roof 3,620 mm, 3,950 mm with the pantograph folded, AU737, one per car (ja.wikipedia, noted in e235_roof.py). Hood from a line-scan photograph: z +1.26 to -2.85, top 3.90 to 3.95 m; 4.1 x 2.2 m is an estimate. E231 roof 3,655 mm, 4,051.5 mm over the hood; AU726B sheet 4,100 x 2,140 x 376 mm (e231_roof.py). Keikyu 4,026.5 mm over the hood, 4.80 x 1.90 m estimated (roof_n1000.py). Tobu 30000 4,045 mm with three hoods, 4,080 mm folded pantograph (tobu30000_roof.py). E5 3,650 mm, 4,490 mm over the pantograph car (e5_shape.py, ja.wikipedia).
  NOT KNOWN: rib pitch and height of the E235, whether the Keikyu and each Tobu type have ribs at all, and where the E5's roof joints lie. Take them from photographs seen from above and write them down as estimates. The E231 script uses 0.10 m pitch and 12 mm height; do not copy that to other types unchecked.
- **Files**: `tools/blender/parts/e235_roof.py`, `tools/blender/parts/e231_roof.py`, `tools/blender/parts/roof_n1000.py`, `tools/blender/parts/tobu30000_roof.py`, `tools/blender/parts/tobu_modern_roof.py`, `tools/blender/parts/e5_roof.py`, `tools/blender/parts/e5_body.py`, `tools/blender/e235.py`, `tools/blender/keikyu1000.py`, `tools/blender/e5.py`, `tools/blender/tobu30000.py`, `tools/blender/tobu50000.py`, `tools/blender/tobu80000.py`, `tools/blender/tobu90000.py`, `frontend/public/models/trains/`
- **Contract**: Nodes car0 to car2 with carN_body, carN_body_em, carN_gear. Origin at the middle between the bogies on the ground, front +Z; a game point (x, y, z) is (x, -z, y) in Blender. Keep every material name: the game recognises roofs by name (/_roof$|_ac$|^er_(rib|light)$/ in frontend/src/game/render/TrainModel.ts:387 on real/cars, not yet on real/all) and the E5's body by 'e5_body'. A new rib material must end in _roof or be er_rib, or it stays clean beside a weathered sheet. At most 30 materials per car (comment at ALIAS in e235.py). Triangles and bytes per set up to 1.5 times today's: E235 121,902 / 2.71 MB, Keikyu 144,548, E5 126,344 / 1.18 MB, Tobu 110,712 to 147,152. A working model for ribs is roof_details() in e231_roof.py:628 (open strips of three faces per rib, stopped under the hood); e231, e233 and jr209 call it already. Pantograph heights stay. Rebuild all line variants together. The five train tests must pass.
- **Done when**: Blender view 'roof' and a cam: view 15 m behind the leading bogie and 7.5 m up, beside the photograph at the same angle, for each changed type: ribs, hood ends, gutter and joints can be counted in both. At 1920 x 1080 from that camera the ribs do not break into moire (if they do, make them lower towards the far end in the texture, or say so). Hood measures within the figures above. Train tests pass. Sheet before / after for the owner. In HANDOVER section 0 write '要焼き直し' for E235 and E233.
- **Seen from**: The player's own train in the chase view, all race long: hood about 8 to 12 m from the camera, roof about 550 px wide in a 1920 px picture. Also from every bridge and from above in the town (E235, E233 pass there).
- **Weight**: first
- **State**: DONE by Astra: E5, H5, E235 and Keikyu in v3.9.0, the Tobu trains (ccfc99f6) and JR's (7afa63de) after it (docs/PROGRESS.md, the sections on the trains). What was written on 12-26: it lies wholly inside what Astra holds (branch astra/trains), but the present order list there does not name roofs. Astra is on the E5 nose since 12-26 23:54; do the E5's roof joints in the same go, since roof and nose share one shell and one texture. On real/cars the game lays a stain over roofs (13133216); that is a shader and stays with Opus.

### e5-h5-nose

**e5, h5**

- **Part**: Nose: tip, coupler cover, cheeks and bogie bay, windscreen, painted borders, cover panels
- **Wrong now**: 1. The tip ends in a wide, nearly flat upright front, like a duck's bill; the photograph shows a rounded egg whose foremost point lies about on the green-white border. 2. The seam of the coupler cover: a thick black line below and only a hair line above, so it reads as a mouth; on the photograph it is one closed loop of even width. 3. The windscreen and side windows are pale grey-blue in a wide pale frame with four white balls; the photograph shows one low, wide, nearly black glass that runs round into the side windows, thin dark frame, lamps behind the glass at its upper edge. 4. The white cheek runs smoothly down to the skirt; the real cheek is a bulge that opens over the bogie, with a lip, and behind it a long row of hinged covers with bolts and louvred grilles. 5. In the game picture the green-white border at the cover is ragged in steps; in my Blender render it is straight.
- **Seen in**: Ours: /tmp/claude-1000/s/209548736370/scratchpad/real/survey/machines/run/cam_6.5_2.6_27_0.3_1.3_8_45.png and head.png (my renders of the present script, 12-27 00:00); in the game /tmp/claude-1000/s/209548736370/scratchpad/real/work/cars/pics4b/72-e5-front34.jpg, x 370-850, y 270-500. Photographs: /tmp/claude-1000/s/209548736370/scratchpad/real/refs/machines/e5-front34.jpg (nearly the same angle), e5-front.jpg (head-on, telephoto), e5-side34.jpg, e5-nose.jpg, e5-above.jpg.
- **Target**: Published (ja.wikipedia, noted in e5_shape.py): end car 26,500 mm, width 3,350 mm, height 3,650 mm, nose about 15 m. Measured earlier on photographs, each within 5 to 10 cm by the script's own word: cover 2.15 m wide, seam middle about 1.10 m up, canopy 1.70 m wide, windscreen foot 6.2 m behind the tip, lamps 0.16 m apart at 2.83 m, skirt bottom 0.30 m over the rail. On e5-front.jpg the seam loop measures 242 x 143 px (0.59 high to wide), the glass 186 px wide; that is a telephoto picture from slightly above, so use it only through a solved camera. The curves of the sections between the measured lines are the script's own invention and may be replaced. Not known: the true section curves, bolt count and panel sizes of the covers; take them from photographs.
- **Files**: `tools/blender/parts/e5_shape.py`, `tools/blender/parts/e5_body.py`, `tools/blender/parts/e5_under.py`, `tools/blender/e5.py`, `tools/blender/fitdata/e5/cams.json`, `tools/blender/fitdata/e5/ref/list.json`, `frontend/public/models/trains/e5.glb`, `frontend/public/models/trains/e5-h5.glb`
- **Contract**: Nose tip at z +14.0, bogies at +-8.75, joints as they are (TrainInfo.consist in frontend/src/game/vehicle/trains.ts). The nose is the table _NOSE in e5_shape.py (13 parameters by distance from the tip); paint, seams, windows and glass are drawn into one 2048 x 2048 set for the whole train body by paint_car and _nose in e5_body.py. The pale glass is not only the game's light: e5_body.py paints it as a pale mirror (GLASS_REFL 0.74/0.80/0.77, GLASS_METAL 0.92). Lamp positions changed: write the new TrainInfo.lamps values for Opus. H5 is the same script with --variant h5. Up to 1.5 times 126,344 triangles and 1.18 MB. Material and node names unchanged.
- **Done when**: Outline within 2 cm of at least six photographs through solved cameras (the figure of MODEL_ORDERS.md); if not reached, write the real one. Reflection stripes run over tip, cover and cheek without a kink except at the cusp line. The pair e5-front34.jpg / same camera: tip, loop, glass and cheek cannot be told apart at first glance. Border straight at 1280 px in the game. Train tests pass.
- **Seen from**: Garage and waiting room (full screen width), replay and photo mode, other players' trains. The driver himself does not see the nose: the front camera shows no part of the train.
- **Weight**: first
- **State**: DONE by Astra, in v3.9.0; the outline is off by 3.92 cm on average, not the 2 cm asked for. What was written on 12-26: begun by Astra at 23:54 (branch astra/trains, worktree .claude/worktrees/astra-trains, no own commit yet at 00:00; HANDOVER section 0 says shape scripts still unchanged, next step solving cameras from at least six photographs). The two modified GLBs in that tree are Opus' trial build and may be thrown away. Take this order as a list of what to check, not as a second job.

### f15-cockpit

**f15j, f15j-dj, f15c, f15c-d**

- **Part**: Everything the pilot sees from his seat: windscreen bow, instrument panel, coaming, head-up display, consoles, sills
- **Wrong now**: Two thick olive tubes stand one behind the other across the whole picture, three box mirrors hang on square sticks, the head-up display is an empty rectangular frame like a goal with a flat blue disc under it, the coaming is a dark boat without a detail. No instrument, no radar screen, no side console with anything on it, no sill.
- **Seen in**: Ours: /tmp/claude-1000/s/209548736370/scratchpad/real/work/cars/pics4c/b3-f15j-bumper.jpg, whole picture (taken 22:24, before the mirrors got their glass in 306e41ee; everything else is as now). Photographs: /tmp/claude-1000/s/209548736370/scratchpad/real/refs/machines/f15-cockpit-seat.jpg (the same view, museum F-15A), f15-cockpit-panel.jpg, f15-cockpit-down.jpg, f15-windscreen-out.jpg (combiner glass from inside), f15-canopy-side.jpg.
- **Target**: From the photographs: ONE windscreen bow, a flat riveted frame, narrow from the seat; the second arch stands behind the pilot. The windscreen is one curved pane. The head-up display is a box with a small control panel, two side brackets and two inclined combiner glasses one behind the other. The panel: radar screen upper left under a hood, round threat-warning scope upper right, about twenty round instruments with bezels and white marks between, armament panel lower left; side consoles with throttle quadrant left, stick in the middle, sills with handles.
  Own figures of the script: pilot's eye 4.23 m ahead of the origin, 3.43 m up (F15_EYE in jets.ts); panel box 0.74 m wide at present. Published dimensions of the panel and its instruments: not known to me; take proportions from the photographs against the seat's or panel's width and mark them as estimates. The museum aircraft is an A; differences to the C and to the J/DJ panel are not checked.
- **Files**: `tools/blender/jets/f15_shape.py`, `tools/blender/jets/f15_paint.py`, `tools/blender/jets/jet_atlas.py`, `tools/blender/jets/f15.py`, `frontend/src/game/vehicle/jets.ts`, `frontend/src/game/render/F15Model.test.ts`, `frontend/public/models/jets/f15j.glb`, `frontend/public/models/jets/f15j-dj.glb`, `frontend/public/models/jets/f15c.glb`, `frontend/public/models/jets/f15c-d.glb`
- **Contract**: Functions: canopy_frames (l.180), seat (l.664), pilot (l.695), cockpit (l.726) in f15_shape.py on real/cars. Materials airframe, glass, beacon, taxilight; everything else goes into one 2048 px atlas by zone name (panel, coaming, frame, hud, chrome). The instruments therefore need their own dense patch in that atlas: look whether there is room before modelling, or build bezels as geometry and paint only the marks. Do not put a visible coloured pane before the eye: a green slab stood there once and was taken out (comment in cockpit()). Test: both breaker horns of each seat stay under the canopy (F15Model.test.ts:113). Folded wheels stay under y 2.47, the cockpit floor (l.135-147). Today 46,044 to 51,308 triangles; a limit is written nowhere, ask Opus before going over 1.5 times. No JASDF or maker's emblem beyond what is there.
- **Done when**: Blender render from (0, 3.43, 4.23) looking ahead at the game's seat angle beside f15-cockpit-seat.jpg: bow, two combiner glasses, scopes, dials, sills are found at the same places. At 1920 x 1080 dials are round (no polygon corners) and marks can be seen. The runway stays free in the middle of the view. F15Model tests pass for all four files.
- **Seen from**: 0.4 to 1 m from the eye, the whole screen, for the whole race if the player drives from the seat. Through the glass from outside in the garage.
- **Weight**: first
- **State**: Shape scripts are held by Opus (HANDOVER section 0: tools/blender/jets). Last change 306e41ee on real/cars, 12-26 22:55; not yet in real/all. The worktree r-cars was clean at 23:57 and its worker is on shaders. Start only when Opus has merged real/cars and released the files in section 0.

### tank-running-gear

**m1a2, leopard2a5, t14, type10 (shared kit)**

- **Part**: Road wheels, tyres, sprocket, idler, track links
- **Wrong now**: Wheel and tyre have one colour, the hull's sand or khaki, so no black hoop is seen. The disc is nearly flat with cone-shaped bolts. The track is a thin smooth ribbon with painted shoes; its edge shows no connectors and no gaps.
- **Seen in**: Ours in /tmp/claude-1000/s/209548736370/scratchpad/real/work/cars/: pics3/63-m1a2-day-front34.jpg (x 200-1100, y 300-620), pics3/61-leopard-day-front34.jpg, pics4b/88-t14-front34.jpg, pics5/c5-type10-front34.jpg. Photographs in /tmp/claude-1000/s/209548736370/scratchpad/real/refs/machines/: m1-tan-side.jpg, m1-tan-front.jpg, leo-road.jpg, t14-front34.jpg, t10-side-close.jpg, t10-rear.jpg.
- **Target**: Photographs: a black rubber tyre clearly set off from the painted wheel, a deep dish with a rim lip, a hub cap with its ring of bolts, two discs per wheel with a gap for the guide horns. M1: large separate rubber blocks, end connectors standing out at both edges, rust on the steel between. Leopard: two pads per link. Type 10: narrow shoes, connectors at both edges.
  Measures in the scripts (fitted to photographs, keep): Leopard track 0.635 m wide, pitch 0.185, thickness 0.050, wheel radius 0.35, track centre 1.45. M1A2 wheel radius 0.34. T-14 wheel radius 0.358, pitch 0.17. Type 10 track 0.60 m wide, 0.05 thick, pitch 0.16, track centre 1.25. The kit's tyre depth is a default of 44 mm, not a measured one. Published wheel and tyre sizes: not found in the sources read.
- **Files**: `tools/blender/tanks/tank_kit.py`, `tools/blender/tanks/tank_atlas.py`, `tools/blender/tanks/m1a2.py`, `tools/blender/tanks/m1a2_parts.py`, `tools/blender/tanks/leopard2a5.py`, `tools/blender/tanks/leopard2a5_parts.py`, `tools/blender/tanks/t14.py`, `tools/blender/tanks/t14_parts.py`, `tools/blender/tanks/type10.py`, `tools/blender/tanks/leopard2a5_paint.py`, `frontend/src/game/vehicle/tanks.ts`, `frontend/src/game/render/TankModel.test.ts`, `frontend/public/models/tanks/`
- **Contract**: tank_kit.py on real/cars: RunningGear l.117, track_band l.249, _rolling_disc l.369, road_wheel l.401, sprocket l.409, idler l.432. Nodes roll_* per wheel with its origin on the axle, band_l, band_r; materials track_l, track_r (their texture is moved by the game), armor. The texture's repeat must stay links per tile x pitch = TankInfo.trackV: type10 1.273, leopard2a5 1.48, m1a2 1.536, t14 1.36. Leopard test: seven wheels a side, lowest track point within 1 mm of the ground, hub 0.400 above it. Colour cause: the rubber zone is dark (#292a27, tank_atlas.py l.28; repainted l.503-504) but weather() (l.325) then lays dust and mud over everything low, tyres too; only the Type 10's flaps get a smaller share (commit 62150682). Give the tyre zone a small share as well. Today 48,952 (type10) to 64,778 (m1a2) triangles; the links are the dear part. A limit is not written: agree on it with Opus.
- **Done when**: Front-quarter render of each tank beside its photograph: the black hoop is seen at 1280 px, bolts are round, connectors break the track's outline. In the side view the tyre's luminance is clearly under half of the wheel's. TankModel test passes. The track seen turning in the garage does not jump (trackV unchanged, or the new value handed to Opus).
- **Seen from**: Garage 5 to 8 m; in the race the chase camera (12.5 m behind, 5.4 m up) shows the rear run of both tracks all the time; beside a rival at 3 to 10 m.
- **Weight**: first
- **State**: Held by Opus (tools/blender/tanks). Newest: 62150682 on real/cars (12-26 22:48), not in real/all. What is done there is paint, not shape. Do this before the single tanks: the kit is shared, all four must be rebuilt after it. The Type 16 has its own wheels (order type16-body).

### su47-photo-fit

**su47**

- **Part**: Nose, canopy, intakes, panel lines, nose gear; then the cockpit
- **Wrong now**: Beside a photograph it is another aircraft: slender, pointed dark nose; a large round glass bubble; box-shaped intakes like an F-18's. Panel lines are soft and smeared. From the seat: a bow of about fourteen straight pieces, four identical drawn dials, three black screens with green crosses, an empty frame for the head-up display.
- **Seen in**: Ours: /tmp/claude-1000/s/209548736370/scratchpad/real/work/cars/pics4b/90-su47-front34.jpg and 90-su47-bumper.jpg. Photographs: /tmp/claude-1000/s/209548736370/scratchpad/real/refs/machines/su47-front34.jpg, su47-skin-close.jpg, su47-intake-skin.jpg, su47-rear.jpg.
- **Target**: From the photographs: a thick, bulbous WHITE radome with a probe; a low canopy with a long raked windscreen and a small sensor ball in a dark fairing before it; intakes shaped like a quarter circle, tucked under the wing root extension beside the cockpit; a deep, heavy forward fuselage, very dark blue-black; white fin tips; white cones on the two tail booms; rivet rows and chipped paint; twin taxi lamps on the nose leg; green wheel hubs. Published (su47_shape.py header): length 22.6 m, span 16.7 m, height 6.4 m, wing 56 m2. NOT KNOWN: everything between these (radome diameter, canopy height, intake size): solve cameras and measure. I found no photograph of the cockpit, so its layout is not known; do not invent a detailed one, smooth the bow and quieten the panel.
- **Files**: `tools/blender/jets/su47.py`, `tools/blender/jets/su47_shape.py`, `tools/blender/jets/su47_skin.py`, `tools/blender/jets/su47_paint.py`, `tools/blender/jets/su47_parts.py`, `tools/blender/jets/su47_scene.py`, `tools/blender/jets/fitdata/tools/`, `frontend/src/game/vehicle/jets.ts`, `frontend/src/game/render/JetModel.test.ts`, `frontend/public/models/jets/su47.glb`
- **Contract**: The header of su47_shape.py says it: 'No drawing was traced and no photo fitted'. Fit the way the F-15 was (tools/blender/jets/fitdata/tools: ba.py, cam.py, f15_gate.py, plan.py; data beside fitdata/f15c). Stations d = metres behind the probe's tip, game z = 8.6 - d. Nodes: body, gear_nose with steer_nose, gear_l / gear_r with spin_*, nozzle_l, nozzle_r, canard_l and stab_l (each holds both sides), lamps in navlight_all. Tests (JetModel.test.ts): nozzle place and radius, numerals lie on the skin without a second plate, seat box and tubes under the glass, wing roots without a kink, moving roots bridged with a gap, spray guard clear of the twin tyres. The left tail boom is the shorter. Gear folds are measured with su47.py --measure and go into JetInfo.gearFold; the eye (2.37 ahead, 3.555 up) goes with a moved canopy: hand both to Opus. Today 49,012 triangles, 0.70 MB. The real aircraft carries the maker's name on the nose: whether we may is the owner's decision, leave it off.
- **Done when**: Outline against at least four photographs through solved cameras, the difference in cm written down. A quarter view beside su47-front34.jpg: radome, canopy and intake have the same proportions. JetModel tests pass. Owner sees the sheet.
- **Seen from**: Garage and take-off film near; in the chase view (27 m behind, 8 m up) the tail; the seat view when chosen. One course only (Edwards).
- **Weight**: second
- **State**: Held by Opus (tools/blender/jets). Last change 0390f7be on real/cars (12-26 21:10, mirrors' glass). Nobody works on the shape. Order it after the release.

### type10-armour

**type10**

- **Part**: Turret modules, basket, hull sides, rubber skirt, stern
- **Wrong now**: Armour is smooth where the real one is covered with handles, hinges and bolts. Six shallow flaps with round corners per side. The basket is a half-height sheet with a painted diamond pattern. Stern grille with a few coarse bars and a thin cable.
- **Seen in**: Ours: /tmp/claude-1000/s/209548736370/scratchpad/real/work/cars/pics5/c5-type10-front34.jpg, c5-type10-rear34.jpg; in the race pics3/60-type10-day-chase.jpg (x 833-1090, y 665-960). Photographs in /tmp/claude-1000/s/209548736370/scratchpad/real/refs/machines/: t10-side-close.jpg, t10-turret-side-close.jpg, t10-turret-front.jpg, t10-rear.jpg; and refs/vehicles2/type10-front.jpg, type10-rear.jpg, type10-road.jpg.
- **Target**: Photographs: the turret's side is divided by four to five upright gaps, each module has six to ten welded U handles and bolts along its edges; a sensor box with three windows at the rear corner. Basket: tube frame on three bolted hinge blocks, real expanded metal, about 25 uprights. Hull side: pairs of hinge blocks on a level seam, rounded step pockets, plugs, a small latched opening. Below: four large straight-edged rubber sheets with a slightly wavy lower edge and one oval opening. Stern: slat grille over the full width, a thick laid steel rope with eyes, two louvred side boxes, tail lamps in guards, thin black mud flaps. A canvas boot at the gun, lamps in wire guards. Figures: 9.42 m over the gun, 3.24 m wide (docs/TANK_FIGURES.md:30). Handle sizes and spacing: not known, from photographs.
- **Files**: `tools/blender/tanks/type10.py`, `tools/blender/tanks/tank_kit.py`, `tools/blender/tanks/tank_atlas.py`, `tools/blender/tanks/fitdata/type10/`, `docs/TANK_FIGURES.md`, `frontend/src/game/vehicle/tanks.ts`, `frontend/public/models/tanks/type10.glb`
- **Contract**: type10.py on real/cars: _h_skirts l.216, _h_stern l.331, _turret_shell l.472, _rack l.503, _roof l.521, _contract l.700. The gun's places are the simulation's: ring z -0.02 / y 1.55, trunnions 0.42 up and 1.42 ahead, barrel 4.31, sight [0.82, 0.815, 1.13] (TankInfo.dims). The muzzle is the farthest point ahead. Small parts stand 10 to 15 mm proud, or they bake black. Atlas 2048 px, 48,952 triangles today. The black of the flaps depends on the zone camo_drop in tank_atlas.py: new rubber sheets keep that zone.
- **Done when**: Side and rear views beside t10-side-close.jpg and t10-rear.jpg at the same angle: module gaps, handles, hinge pairs and rubber sheets agree in number. gate.py shows no worse outline than before. The script's own _contract and the tank tests pass.
- **Seen from**: Garage near; chase view all race, about 255 px wide, mostly stern, turret roof and basket.
- **Weight**: second
- **State**: Held by Opus. Colour, dust and black flaps were done on 12-26 (b4a62480, 62150682 on real/cars, not in real/all); shape was not touched. After tank-running-gear.

### m1a2-armour

**m1a2**

- **Part**: Bow, skirts, engine deck, stern, turret fittings
- **Wrong now**: One even sand-yellow body with a square plate for a bow edge, lamp cages with white balls, very regular hinge boxes, an empty bustle rack. Large flat faces without a joint.
- **Seen in**: Ours: /tmp/claude-1000/s/209548736370/scratchpad/real/work/cars/pics3/63-m1a2-day-front34.jpg, 63-m1a2-day-rear34.jpg. Photographs in /tmp/claude-1000/s/209548736370/scratchpad/real/refs/machines/: m1-bow-close.jpg, m1-tan-front.jpg, m1-tan-side.jpg, m1-turret-side.jpg, m1-rear.jpg.
- **Target**: Photographs: large pierced towing brackets left and right on the bow with shackles; rounded fenders with a black rubber flap over the track; seven skirt panels with staggered hinges, the last cut away so that the sprocket shows; an engine deck that rises in steps; louvred doors at the stern, round tail lamps in cages, corner mud guards; a filled bustle rack; a tow cable along the turret's foot. Figures: hull 7.93 m, width 3.66 m, 9.77 m over the gun (docs/TANK_FIGURES.md:110-111). The photographs show M1A2s whose version I could not tell. Before modelling anything that belongs to the SEPv3 (sights, weapon station, smoke dischargers, auxiliary power unit) find photographs that are named SEPv3.
- **Files**: `tools/blender/tanks/m1a2.py`, `tools/blender/tanks/m1a2_parts.py`, `tools/blender/tanks/m1a2_shape.py`, `tools/blender/tanks/tank_atlas.py`, `tools/blender/tanks/fitdata/m1a2/`, `docs/TANK_FIGURES.md`, `frontend/src/game/vehicle/tanks.ts`, `frontend/public/models/tanks/m1a2.glb`
- **Contract**: m1a2_parts.py: skirt l.117, guarded_lamp l.157, deck_door l.168, exhaust l.180, bustle_rack l.196, outfit l.234. Gun: ring z 0.3 / y 1.85, barrel 3.72, trunnions 0.12 up and 1.79 ahead (TankInfo.dims). Nodes body, turret, gun, roll_*, band_l, band_r; materials armor, headlight, taillight, track_l, track_r. 64,778 triangles today, the most of the five.
- **Done when**: Front quarter beside m1-tan-front.jpg and stern beside m1-rear.jpg: brackets, fenders, panels and doors agree in number and place. gate.py no worse. Tank tests and the script's _contract pass.
- **Seen from**: Garage near; chase view: stern, deck and rack.
- **Weight**: second
- **State**: Held by Opus. Last 85bcc226 on real/cars (12-26 19:23): paint and wear only. After tank-running-gear.

### leopard2a5-armour

**leopard2a5**

- **Part**: Bow, wedge armour, skirts, small fittings
- **Wrong now**: The bow is bare with three box-like pads. No spare links, shackles, number plate, indicators or folding mirrors. The wedge armour has neither bolts nor clear shut lines. Green and orange-brown are brighter than on the photographs.
- **Seen in**: Ours: /tmp/claude-1000/s/209548736370/scratchpad/real/work/cars/pics3/61-leopard-day-front34.jpg, 61-leopard-day-rear34.jpg. Photographs: /tmp/claude-1000/s/209548736370/scratchpad/real/refs/machines/leo-front.jpg, leo-road.jpg, leo-side.jpg.
- **Target**: Photographs: rows of spare track links on the bow, tow hooks and shackles, a number plate, round glass headlamps in rings, indicators, mirrors on arms; wedge modules with visible bolts in rows and dark joints; heavy front skirts with hinges and bolt rows; tie-down eyes and smoke dischargers on the turret's side. leo-front and leo-road show vehicles with the long L/55 gun (A6 type): use them for bow, skirts and wheels, NOT for the barrel; ours is the 2A5 with the L/44. Figures: 9.67 m over the gun, 3.76 m wide, hull 7.72 m (docs/TANK_FIGURES.md:83-85). Bolt spacing: not known, count on photographs.
- **Files**: `tools/blender/tanks/leopard2a5.py`, `tools/blender/tanks/leopard2a5_parts.py`, `tools/blender/tanks/leopard2a5_shape.py`, `tools/blender/tanks/leopard2a5_paint.py`, `tools/blender/tanks/fitdata/leopard2a5/`, `docs/TANK_FIGURES.md`, `frontend/src/game/vehicle/tanks.ts`, `frontend/src/game/render/TankModel.test.ts`, `frontend/public/models/tanks/leopard2a5.glb`
- **Contract**: Gun: ring z 0.4 / y 1.7, barrel 4.21, trunnions 0.42 up and 1.08 ahead (TankInfo.dims). TankModel.test.ts: fourteen road wheels keep the tracks on the ground within 1 mm. Text on plates is painted by leopard2a5_paint.py and tools/blender/tanks/mark_pictures.py; what a plate says is Opus' decision. 59,382 triangles today.
- **Done when**: Front quarter beside leo-road.jpg: bow fittings and bolt rows are there in the same places. gate.py no worse. Tests pass.
- **Seen from**: Garage near; chase view: stern and turret roof; other players' and rivals' tanks from the front.
- **Weight**: second
- **State**: Held by Opus. Last 2df78b6c on real/cars (12-26 19:24): paint. After tank-running-gear.

### t14-armour

**t14**

- **Part**: Glacis, turret front, side panels, stern, lamps
- **Wrong now**: Glacis and stern are blank walls, lamps are glowing white rectangles without a housing, the turret's cheek is a flat face, the side panels have no hinges or latches.
- **Seen in**: Ours: /tmp/claude-1000/s/209548736370/scratchpad/real/work/cars/pics4b/88-t14-front34.jpg, pics3/62-t14-day-rear34.jpg (older than the newest paint, same shape). Photographs in /tmp/claude-1000/s/209548736370/scratchpad/real/refs/machines/: t14-front34.jpg, t14-front.jpg, t14-turret-close.jpg, t14-rear.jpg.
- **Target**: Photographs: glacis with a bordered rough coating and plates held by countersunk screws, the driver's row of wide periscopes, headlamps in caged housings; turret cheek with a deep pocket holding the sight behind doors, a triangular recess and a shaped gun collar; side panels in rows with hinges and latches and a second, lower hinged row; stern with tow cables looped on both sides, round covers and clamps. The real green is darker than in our older picture; the newest paint is c6d0a9d6, look at it before changing colour. Figures: 10.8 m over the gun, hull 8,732 mm, 3.9 m wide (docs/TANK_FIGURES.md:133-135). Sizes of the recesses: not known, from photographs.
- **Files**: `tools/blender/tanks/t14.py`, `tools/blender/tanks/t14_parts.py`, `tools/blender/tanks/t14_shape.py`, `tools/blender/tanks/tank_atlas.py`, `tools/blender/tanks/fitdata/t14/`, `docs/TANK_FIGURES.md`, `frontend/src/game/vehicle/tanks.ts`, `frontend/public/models/tanks/t14.glb`
- **Contract**: Gun: ring z 0 / y 2.05, barrel 4.96, trunnions 0.10 up and 1.41 ahead (TankInfo.dims). Materials headlight and taillight only on lamp faces; the housing round them is armor. 53,498 triangles today.
- **Done when**: Pairs with t14-front34.jpg and t14-rear.jpg: pocket, collar, lamp cages, panel rows and cables found at the same places. gate.py no worse. Tank tests and _contract pass.
- **Seen from**: Garage near; chase view: stern wall and turret rear all race.
- **Weight**: second
- **State**: Held by Opus. Last c6d0a9d6 on real/cars (12-26 20:47): paint and number. After tank-running-gear.

### type16-body

**type16**

- **Part**: Whole hull skin, bow fittings, mirrors, wheels and tyres
- **Wrong now**: A smooth box with knife edges. Bolts, hinges and handles are missing or only faintly painted, lamps are white square plates, no mirrors on arms, the tyres are brown with an even tread.
- **Seen in**: Ours: /tmp/claude-1000/s/209548736370/scratchpad/real/work/cars/pics3/64-type16-day-front34.jpg, 64-type16-day-rear34.jpg. Photographs in /tmp/claude-1000/s/209548736370/scratchpad/real/refs/machines/: t16-road.jpg, t16-close.jpg, t16-side.jpg, t16-rear.jpg.
- **Target**: Photographs: rows of domed bolts along every plate edge of bow and roof, plate joints, U handles, the driver's hatch with its raised frame of periscopes (side: as on t16-close.jpg), a side grille with fine upright slats and a stepped lower edge, round and rectangular mirrors on arms, clear lamps in recesses with orange indicators, tow points; tyres near black with large staggered blocks, moulded sidewall and bolted rims (no maker's name on the tyre). Figures: 8.45 x 2.98 m (docs/TANK_FIGURES.md:52). The model measures 8.13 m over the gun and the difference is noted there as unexplained (line 61): do not stretch it without measuring.
- **Files**: `tools/blender/tanks/type16.py`, `tools/blender/tanks/type16_shape.py`, `tools/blender/tanks/type16_wheels.py`, `tools/blender/tanks/type16_paint.py`, `tools/blender/tanks/type16_scene.py`, `tools/blender/tanks/fitdata/type16/`, `docs/TANK_FIGURES.md`, `frontend/src/game/vehicle/tanks.ts`, `frontend/public/models/tanks/type16.glb`
- **Contract**: It does not use the kit's atlas: own shape, wheels and paint scripts. Nodes body, turret, gun, wheel_<axle><l|r> with spin_*. Gun: ring z -0.56 / y 1.80, barrel 4.15, trunnions 0.45 up and 1.05 ahead, sight [-0.64, 0.68, 0.94]. type16_paint.py draws bolts as a height pattern (bolts(), l.94): make those that break the outline or lie near the camera real, keep the far ones painted. 26,772 triangles, half of the others: here is room.
- **Done when**: Pairs with t16-road.jpg and t16-rear.jpg: bolt rows readable at 1280 px, mirrors and hatch in place, tyres darker than the hull. type16.py's geometry_check and the tank tests pass.
- **Seen from**: Garage near; chase view: stern, rear wheels and turret roof.
- **Weight**: second
- **State**: Held by Opus. Last d95bc245 on real/cars (12-26 19:30): paint. Independent of the shared running gear, can go first or last among the tanks.

### f15-skin-nozzles-gear

**f15j, f15j-dj, f15c, f15c-d**

- **Part**: Exhaust nozzles, panel lines and fasteners, landing gear
- **Wrong now**: The nozzle is a smooth, lightly scalloped cone with fifteen thin rods. Panel lines are soft, wide and grey. The gear legs are plain tubes with a plain wheel.
- **Seen in**: Ours: /tmp/claude-1000/s/209548736370/scratchpad/real/work/cars/pics4b/89-f15j-chase.jpg (x 755-1165), 89-f15j-front34.jpg; /webgame-by-claude/docs/visuals/edwards/24-nozzles.jpg, 28-wheels.jpg (older sheets). Photographs in /tmp/claude-1000/s/209548736370/scratchpad/real/refs/machines/: f15-nozzle.jpg, f15-nozzles-both.jpg, f15-front-under.jpg, f15-gear-under.jpg, f15-canopy-side.jpg.
- **Target**: Photographs: separate overlapping petals with heat colours from straw to blue-grey, a ring of links and actuators open to view under the cut-back shroud, a ribbed liner; dark hair-fine panel lines with rows of fasteners, stencils, stains running back; legs with torque links, drag brace, brake lines, lamps on the nose leg, grooved tyres, pierced hubs. f15-nozzle.jpg shows an F-15E without outer flaps. Whether the Japanese aircraft fly with or without them I could not confirm: the script says 'off on these aircraft'; find a photograph of a JASDF F-15J first. Figures (f15_shape.py header): length 19.43, span 13.05, height 5.63, wheelbase 5.42, track 2.75 m, tyres 34.5x9.75-18 and 22x6.6-10. Petal count 15 is the script's; check it on f15-nozzles-both.jpg.
- **Files**: `tools/blender/jets/f15_shape.py`, `tools/blender/jets/f15_paint.py`, `tools/blender/jets/jet_atlas.py`, `tools/blender/jets/jet_kit.py`, `tools/blender/jets/fitdata/f15c/`, `frontend/src/game/render/F15Model.test.ts`, `frontend/public/models/jets/`
- **Contract**: nozzles() is at f15_shape.py l.507 on real/cars; one mesh 'nozzles' for both. Tests: exhausts open to z -7.3, wheels on the ground within 0.15 mm, folded legs inside the belly, diffusers open, thin wing and fin tips survive the packing, tip pods and light strips in place. The links must survive simplification for the parked aircraft (20 mm tolerance, comment in nozzles()). Panel lines are painted by groove() at 8.5 mm (f15_paint.py l.118) into one 2048 px atlas: the softness is a matter of texels per metre; look first at whether nose and tail can get more of the atlas. After a change of f15c.glb the parked aircraft must be baked again (npx tsx tools/parked-jets.ts, Opus).
- **Done when**: Rear quarter beside f15-nozzles-both.jpg: petals, links and heat colours. A nose-leg view beside f15-gear-under.jpg. At 1280 px panel lines are dark and at most 2 px wide. F15Model tests pass.
- **Seen from**: The nozzles are the middle of the chase view all race (27 m behind; aircraft about 410 px wide). Gear and skin in the garage and at take-off.
- **Weight**: second
- **State**: Held by Opus. Last 306e41ee on real/cars. Links were already made one piece and 60 segments round; what is left is the character. Do it together with f15-cockpit: same script, same atlas.

### roach-legs-shell

**roach**

- **Part**: Legs, pronotum, wing cases, antennae
- **Wrong now**: Legs are one flat orange-brown from hip to foot, the shell is even smooth plastic, the antennae are thick.
- **Seen in**: Ours: /tmp/claude-1000/s/209548736370/scratchpad/real/work/cars/pics4a/73-roach-chase.jpg, 73-roach-front34.jpg. Photographs: /tmp/claude-1000/s/209548736370/scratchpad/real/refs/machines/roach-side.jpg, roach-top.jpg, roach-front.jpg.
- **Target**: Photographs: amber thighs, dark red-brown shins with long nearly black spines in dark sockets, translucent hips, pale skin at the joints, feet of several segments with claws; pronotum amber with a dark double blotch and a pale rear rim; wing cases with fine dense parallel veins, dark at the base and paler to the tip; eyes black, kidney-shaped, glossy. The scale is in roach_anatomy.py (real millimetres, body 38 mm). Thickness of antennae and spines: not measured by me, from photographs against the body's length.
- **Files**: `tools/blender/creatures/roach.py`, `tools/blender/creatures/roach_legs.py`, `tools/blender/creatures/roach_body.py`, `tools/blender/creatures/roach_tex.py`, `tools/blender/creatures/roach_anatomy.py`, `tools/blender/creatures/roach_geom.py`, `frontend/src/game/render/RoachModel.ts`, `frontend/public/models/roach/roach.glb`
- **Contract**: Skinned model; bone names, wing_L/R, hind_L/R, the angles FLIGHT and HIND in roach_anatomy.py and the eye patch EYE_UV of the atlas stay (AGENTS.md 'The cockroach'; vitests compare). paint_leg and paint_spine are at roach_tex.py l.651 and 683, spine() at roach_legs.py l.17. Three 2048 px sets, 46,138 triangles, 3.59 MB today. The eyes are the headlights: white by day is the game's doing, not the model's.
- **Done when**: Views leg, head and top beside the photographs: colour changes along the leg, spines dark, rim and blotch on the pronotum, veins to be seen at 1280 px. roachFlight and roachLivery tests pass.
- **Seen from**: Chase view all race, the back and hind legs; garage near. A joke entry, chosen seldom.
- **Weight**: later
- **State**: DONE by Astra on 12-29 on the branch `astra/roach` (349203f9; sheet `docs/visuals/roach/01-legs-shell.jpg` there), not merged: waits for the owner's look. Left there: in flight the hind wings still cut the legs; the whole test run, all courses and the frame cost are to be done at the merge.

## Commands

- **Build a train with its line variants into the game's GLB (example E5, also makes H5)**: in <worktree>/frontend: BLENDER=/opt/blender/blender /webgame-by-claude/tools/gate/run.sh cpu node tools/blender-models.cjs trains e5
  (docs/MODEL_ORDERS.md chapter 2 'つくる・見る・確かめる' block; header of frontend/tools/blender-models.cjs (lines 1-30). Read, not run by me; HANDOVER section 0 says Opus ran it for e5/h5 on 12-26 and got the same shape and counts.)
- **Look at a train without touching the repository: own GLB, own textures folder, own views**: in any directory, from an existing output folder OUT: /webgame-by-claude/tools/gate/run.sh cpu /opt/blender/blender -t 4 -b --factory-startup --python <worktree>/tools/blender/e5.py -- --out OUT/e5.glb --tex OUT/tex --render OUT --views head,cam:6.5/2.6/27/0.3/1.3/8/45,roof --size 960x540 --samples 12
  (I ran exactly this against the astra-trains worktree on 12-27 at 00:00: 3 min 1 s including the wait at the gate, exit 0, three pictures. Options: tools/blender/e5.py:62-70. cam: is eye x/y/z, target x/y/z, lens in mm, in the game's axes.)
- **Other views of the E5 script**: --views hero,head,front34,side,sidenose,top,low,bogie,roof,rear34,skirt,gangway ; --variant h5
  (tools/blender/e5.py, VIEWS_E5 and view_spec (read))
- **Views of the E235 script**: in any directory: … --python <worktree>/tools/blender/e235.py -- --out <tmp.glb> --render <dir> --views roof,panto,side,head,front34,gangway-free names: hero, head, front34, side, side_moha, low, bogie, roof, rear34, skirt, panto, sign
  (tools/blender/e235.py view table (read, not run))
- **Build a tank**: in <worktree>/frontend: BLENDER=/opt/blender/blender /webgame-by-claude/tools/gate/run.sh cpu node tools/blender-models.cjs tanks type10   (ids: type10 type16 leopard2a5 m1a2 t14)
  (header of frontend/tools/blender-models.cjs lines 1-30 (read, not run))
- **Try a tank's shape alone and render it**: … --python <worktree>/tools/blender/tanks/type10.py -- --out <tmp.glb> --stage shape --render <dir> --views <names> --quick   (--stage full paints; --dump writes the triangles for the gate; --sheet)
  (argument parsing in tools/blender/tanks/*.py main() (read, not run))
- **Measure a tank against its photographs**: gate.py <tris.npz> <fit dir> <out dir> [photos]   in tools/blender/tanks/fitdata/tools/ ; fit dirs tools/blender/tanks/fitdata/{type10,type16,leopard2a5,m1a2,t14} hold annot.json, fit/ (cameras), masks/, ref/list.json
  (header of tools/blender/tanks/fitdata/tools/gate.py lines 2-6 (read, not run). The photographs themselves are not in the repository: fetch them again from ref/list.json.)
- **Build a fighter**: in <worktree>/frontend: BLENDER=/opt/blender/blender /webgame-by-claude/tools/gate/run.sh cpu node tools/blender-models.cjs jets f15c   (f15c also makes variant d, f15j makes dj, su47)
  (header and KINDS.jets of frontend/tools/blender-models.cjs (read, not run))
- **Look at a fighter**: f15.py: --id f15c|f15j --variant d|dj --out --stage --dump --render <dir> --views --size --quick ; su47.py: --out --render <dir> --views --samples --size --gear --atlas --textures --measure
  (tools/blender/jets/f15.py and su47.py argument parsing; view tables in f15_scene.py:14 and su47_scene.py:15 (read, not run))
- **Build the cockroach**: in <worktree>/frontend: BLENDER=/opt/blender/blender /webgame-by-claude/tools/gate/run.sh cpu node tools/blender-models.cjs creatures roach ; look: roach.py -- --out <tmp.glb> --render <dir> --views top,side,front34,below,head,leg --samples N --size WxH
  (frontend/tools/blender-models.cjs header and tools/blender/creatures/roach.py options (read, not run). The docstring of roach.py names an old path; the script lies in tools/blender/creatures/.)
- **Tests for trains**: in <worktree>/frontend: node_modules/.bin/vitest run src/game/__tests__/train.test.ts src/game/render/trainDelivery.test.ts src/game/render/TrainPath.test.ts src/game/camera/garageTrain.test.ts src/game/render/trainInterior.test.ts
  (docs/MODEL_ORDERS.md chapter 2; I checked that the files exist, I did not run them)
- **Tests for tanks, fighters, cockroach**: in <worktree>/frontend: node_modules/.bin/vitest run src/game/render/TankModel.test.ts  |  F15Model.test.ts JetModel.test.ts (same folder), parkedJets, jetlamps, edwards  |  roachFlight, roachLivery
  (test names read in frontend/src/game/render/ on branch real/cars; vitest takes a part of a file name as filter. Not run by me.)
- **Heavy work queue**: /webgame-by-claude/tools/gate/run.sh cpu <command>   (Blender always with -t 4; exit 75 = no place, ask again)
  (tools/gate/run.sh lines 1-12; I used it)

## Traps

- A gun's places (ring, trunnions, barrel, sight) are the simulation's: TankInfo.dims in frontend/src/game/vehicle/tanks.ts. A model is built to them, not the other way round (header of frontend/src/game/render/TankModel.ts; AGENTS.md 'Tanks'; docs/TANK_FIGURES.md).
- A small part flush with or inside another surface bakes black in the tanks' atlas: stand it 10 to 15 mm proud (AGENTS.md 'Tanks').
- Materials track_l and track_r must reach the file under exactly these names; Blender's '.001' endings break the contract (header of tools/blender/tanks/tank_kit.py; uniqueNames in frontend/tools/blender-models.cjs).
- The track texture repeats every links-per-tile x pitch metres and the game scrolls it by TankInfo.trackV. Change the pitch or tile and the track slides (tanks.ts, tank_kit.py track_band).
- Leopard: the lowest point of the tracks must lie within 1 mm of the ground under all fourteen road wheels (frontend/src/game/render/TankModel.test.ts).
- weather() in tools/blender/tanks/tank_atlas.py l.325 lays dust over every zone near the ground. A new black part (tyre, flap) comes out sand-coloured unless it gets a smaller share (example: commit 62150682).
- Roofs are recognised by material name: /_roof$|_ac$|^er_(rib|light)$/ (frontend/src/game/render/TrainModel.ts:387 on real/cars). trainInterior.ts and its test read names of materials and nodes too (docs/MODEL_ORDERS.md; HANDOVER section 0).
- Line variants of a train share the base model's common part on delivery: rebuild base and all variants together (frontend/src/game/render/trainDelivery.test.ts).
- At most 30 materials per train car (comment at ALIAS in tools/blender/e235.py).
- The E5/H5 have one 2048 x 2048 set for the whole painted body: more detail on the nose takes texels from the sides (tools/blender/parts/e5_body.py).
- e5.py writes its textures to a folder of the repository unless --tex names another. For a trial give both --out and --tex (tools/blender/e5.py l.62-67).
- No mesh may be shared between two nodes: the packing then distorts it; an L0 once came out squashed (comment in frontend/tools/blender-models.cjs near l.401).
- Very thin triangles fall together when positions are rounded in the packed file; the fighters' tests catch it (F15Model.test.ts:41, JetModel.test.ts:32; commit 3dc3958f: a mirror's bevel).
- The Su-47's numerals lie in the skin; a second plate over it fails JetModel.test.ts:61.
- The optimiser removes empty nodes (AGENTS.md, section on the cars).
- Normals are stored in 8 bits: sharp mirror images on large flat panels crumple (AGENTS.md, section TSL). Do not judge a panel's flatness by the game's reflection alone.
- The cockroach's open hind wings have normals stored scaled the other way because their bone is scaled (fan_normals, AGENTS.md 'The cockroach'); EYE_UV must stay where it is.
- handmask.py uses the process-wide random state: seed it before each photo. Never commit photographs, overlays or masks/*_chk.jpg (AGENTS.md 'Tanks').
- An outline mask grown from the model itself agrees with the model's mistakes: mask photographs by hand hints (AGENTS.md, section on the cars).
- A new or remodelled vehicle goes in only after the owner has seen its sheet (docs/HANDOVER.md section 2). No third-party meshes. Textures at most 2048 px, the trains' side strips excepted (docs/MODEL_ORDERS.md chapter 1).
- Two heavy jobs of each kind at once is what the machine bears; it stood still for 48 minutes on 12-26. Always through tools/gate/run.sh, Blender with -t 4 (AGENTS.md; header of tools/gate/run.sh).

## For Opus, not for the modeller

- Decide and write down: triangle and size limit for tanks and fighters. None is written anywhere; for trains it is 1.5 times today's.
- Release of the files: tools/blender/tanks and tools/blender/jets are held by Opus, and their newest models lie only on real/cars (62150682, 306e41ee and before), not in real/all. Merge first, then branch for Astra, or the paint work of 12-26 is lost.
- docs/MODEL_ORDERS.md does not name the train roofs. Add them before or beside the commuter faces.
- Roof stain on trains (weathered(), trainRoof; TrainModel.ts, roadFilm.ts on real/cars): soft cloudy blotches 1 to 2 m wide. Retune once the roofs have ribs and joints: dirt then belongs along ribs and behind the hood.
- Headlamps by day are drawn as white balls or plates (E5 windscreen, M1A2, Leopard, T-14, Type 16) and the cockroach's eyes are white.
- The E235's steel side is too dark and mirror-like in full daylight (pics3/58-e235-day-front34.jpg against refs/machines/e235-side.jpg).
- E5 paint: the real green is a metallic teal with fine flakes; ours has the body's plain finish.
- After model changes: TrainInfo.lamps, TankInfo.dims and trackV, JetInfo.eye and gearFold, if Astra hands over new values.
- Rebakes after new models: tools/traffic-trains.ts (E235, E233), tools/parked-jets.ts (f15c), tools/thumbs.cjs (each changed vehicle), course art and film of Edwards if the parked aircraft change.
- Su-47 livery: the real aircraft carries the maker's name in yellow on the nose. The owner decides whether we may show it. The same goes for what stands on the Leopard's number plate.
- Orange light patch on the road under the cockroach by day (render/rearGround.ts).
- A game picture of each of e231, e233, jr209, the four Tobu types and l0 in the chase view: none exists, so their roofs could not be judged.
- Copy what is needed from /tmp (picture list, refs/machines/sources.txt with the Flickr ids, but no photo pixels) into the repository: Astra must not depend on this session's temporary folder.

## Not certain

- Only the E5 script was run by me (build plus three renders). All other commands were read in scripts and headers, not run; no test, no browser, no game picture was made by me.
- The roofs of e231, e233, jr209, the Tobu types and the L0 were judged from code only (e231, e233, jr209 call the rib function, the others do not). I have not seen them in the game's chase view.
- Rib pitch and height on the E235, and whether Keikyu and Tobu roofs have ribs, are not known to me.
- roof-e235-above.jpg: I take it for an E235 because of the upright green bars at the doors; the page's caption did not decide it.
- Whether JASDF F-15Js fly with the nozzles' outer flaps. The script says without; I found no photograph to check it.
- The Su-47's cockpit: no photograph found, layout not known.
- Which version the photographed M1A2s are; ours is meant to be a SEPv3. leo-front.jpg and leo-road.jpg show long-barrelled A6-type Leopards, not a 2A5.
- The cockpit photograph is a museum F-15A; how the panels of the C, J and DJ differ I did not check.
- The wish for darker colours on the Leopard and T-14 rests on photographs in other light. The paint is newer than some of the pictures; compare through a solved camera before changing it (AGENTS.md 'Tanks' describes how).
- Published diameters of road wheels and tyre widths of the four tracked tanks were not in the sources read; the numbers given are the scripts' fitted ones.
- The state is that of 12-27 00:01. Astra and the worker on real/cars commit often: read HANDOVER section 0 and git log again before starting any order.
- Line numbers in tanks, jets and TrainModel.ts are those of branch real/cars (3f96ce90) and will shift.
