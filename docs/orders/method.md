# The method: from photographs to a finished model

Survey of 2026-12-26/27 (Opus, read-only), one file of the orders in `docs/MODEL_ORDERS.md`, which says what may be begun and what is held by whom. **Look first whether "Wrong now" is still so**: other work went on
meanwhile. Paths under `/tmp` are the survey's own pictures and photographs; they may be gone (photographs: fetch them again by the title or list named; never commit one, nor a picture that holds its pixels).

## How it stands

This is not a family of models but the METHOD. The orders below are its twelve steps in working order (id = step), each with the number it must reach and what is missing or broken in the tools. M = /tmp/claude-1000/s/209548736370/scratchpad/real/survey/method (my working folder), S = /tmp/claude-1000/s/209548736370/scratchpad (the session's scratch folder; BOTH VANISH).

There are two generations of the method.

1) November (tanks, F-15, L0, the first cars): points read off photographs -> ba.py (cameras) -> masks -> gate.py (outline). The tools are committed under tools/blender/tanks/fitdata/tools, jets/fitdata/tools and fitdata/l0/tools, and they run: ba.py gave the Type 10's committed cameras and errors again exactly; handmask.py gave its masks again; gate.py ran in 2 s. What it reached is poor. Mean outline overlap (IoU) of the tanks: Type 10 0.864, Type 16 0.877, Leopard 2A5 0.920, M1A2 0.911, T-14 0.898. For the Type 10, 95 % of the outline lies within 36.5 cm, on a tank 3.24 m wide.

2) December (the nine cars and three bikes in the game since v3.8.0): cameras and all shut, lamp and window lines solved together (ba.py + curv.py + joint.py), a surface from numbers, panels cut along the solved lines, a small renderer without a graphics card for looking. This is the better method and the one to use. I ran its solving chain on the one car whose input survives (the Supra). On the two long-lens photographs the door line comes out at 1.3 and 1.4 mm rms, and today's Supra laid over them follows roof, bonnet, lamps, windows and door within about a line's width (M/cmp-supra.jpg). But these solving and looking tools are NOT in the repository: they lie only in /tmp, with fixed paths into folders that no longer exist. The solved cameras of the other cars are gone.

What holds beside a photograph: the outline and lines of the December cars on long lenses, and their proportions. What does not:
- Surfaces under reflections: U9 bonnet and rear haunch, R34 rear wing, SU7 bonnet.
- The tanks' outline and small parts: the real Type 10 is covered with bolts, module edges, grilles and hooks, and its lower skirt is rubber with a straight edge; ours is smooth and the skirt is scalloped round the wheels.
- Any proof by numbers for bikes, trains and the Su-47.

Where things stand: main is v3.8.0. The newest car, bike, tank and jet scripts, kits and GLBs are on branch real/cars (107ecb76 when I looked, tree .claude/worktrees/r-cars, still being worked in), not yet merged into real/all or main. docs/MODEL_ORDERS.md lets Astra begin with trains and the cockroach only (branch astra/trains); the rest waits for Opus to hand it over.

## Orders

| Order | Models | Weight |
| --- | --- | --- |
| [step-01-rescue-the-tools](#step-01-rescue-the-tools) | method, for every model | first |
| [step-02-photographs](#step-02-photographs) | method, for every model | first |
| [step-03-dimensions](#step-03-dimensions) | method, for every model | first |
| [step-04-cameras-and-lines](#step-04-cameras-and-lines) | method, for every model | first |
| [step-05-outlines](#step-05-outlines) | method, for every model | first |
| [step-06-gate](#step-06-gate) | method, for every model | first |
| [step-07-surface](#step-07-surface) | method, for every model; examples U9, R34, SU7 | first |
| [step-08-lines-and-panels](#step-08-lines-and-panels) | method, for every model | second |
| [step-09-small-parts](#step-09-small-parts) | method, for every model; example Type 10 | first |
| [step-10-textures-and-bake](#step-10-textures-and-bake) | method, for every model | second |
| [step-11-pack-and-test](#step-11-pack-and-test) | method, for every model | second |
| [step-12-look-and-owner](#step-12-look-and-owner) | method, for every model | first |

### step-01-rescue-the-tools

**method, for every model**

- **Part**: The December solving and looking tools, and a Python that runs them
- **Wrong now**: The better method cannot be started from the repository. Its tools lie only in /tmp, 145 of their scripts carry fixed paths to S/carsfork or to the deleted tree agent-ab2e7e565d18e76df, and their virtual environment is gone. A reboot or a clean-up ends the method.
- **Seen in**: M/cmp-supra.jpg (M = /tmp/claude-1000/s/209548736370/scratchpad/real/survey/method): left the photograph, middle the photograph with the model's lines in red, right the model. Made with rescued copies of these tools, so they work once the paths are replaced.
- **Target**: One folder in the repository, for example tools/blender/fit/, that takes a working folder from an environment variable and works for any vehicle. Take: S/bikes/ba/{ba,curv,joint,icp}.py plus clicks_supra.py and trace_supra.py as the worked example; S/carsfork/tools/{fetch,exif,contact,tile,cam,planar,unwrap,section,leanprof,linespkl,loops_plot,lineover,gapall,crop3d,insp,circle,rimfit}.py and mkc.{py,sh}; S/carsfork/soft/{soft,cmp,zeb,hitsoft,cmp3d,ov}.py; S/carsfork/js/{dump.cjs,arch.mts}; S/bikes/cam/{solve,trace}.py; the text of S/carsfork/HOWTO.md and KIT.md; and from my folder M/glbtris.mts (any packed GLB to triangles) and M/cargate2.py (outline of any model against masks, with k1). Also a requirements file: numpy scipy pillow opencv-python-headless numba shapely.
- **Files**: `docs/CAR_REMODEL.md`, `tools/blender/tanks/fitdata/tools/ba.py`, `tools/blender/tanks/fitdata/tools/gate.py`, `tools/blender/tanks/fitdata/tools/gv.py`, `tools/blender/jets/fitdata/tools/cam.py`, `tools/blender/fitdata/l0/tools/fit.py`, `tools/gate/run.sh`
- **Contract**: Only scripts, texts, point lists and numbers go in; no photograph, no overlay (_ov.jpg, _chk.jpg), nothing holding a photograph's pixels. Limit the numeric threads (OPENBLAS_NUM_THREADS=2): without it ba.py took 14 minutes of processor time in under two minutes and starved the others.
- **Done when**: From a fresh checkout and an empty working folder: environment made, Supra photographs fetched, ba.py, curv.py, joint.py run and give the DOOR line at 1.3 mm (photo n07) and 1.4 mm (n06); soft.py and cmp.py draw. No path under /tmp or a worktree is left (grep).
- **Seen from**: Not seen by a player; every later step depends on it.
- **Weight**: first
- **State**: Nobody has done it in the repository. HANDOVER section 0 (Opus, 23:47) announces only that notes and judgements move out of /tmp. S/carsfork, S/bikes and S/cars-b still existed at 23:59 on 12-26. Missing for good: build3_supra.py and gn2.py (the fit of all surface tables at once), the solver that made skin.npz of U9 and SU7, and the solved cameras of every December car. Only the Supra's can be computed again; the bikes have some camera data in S/bikes/cam.

### step-02-photographs

**method, for every model**

- **Part**: The set of reference photographs
- **Wrong now**: The tanks were measured on what was at hand: 5 or 6 photographs, taken near, most of them cropped and without lens data. The error of such a photograph becomes the error of the model.
- **Seen in**: M/gate-type10/t118_ov.jpg: a near photograph; the model's rear and bustle (red) stand far right of the photograph's tank (green). Against it M/cmp-supra.jpg, two photographs from about 18-19 m away, where the lines coincide.
- **Target**: About 8 photographs of ONE version (same generation, trim, stock parts): two long-lens three-quarter views (front and rear, from more than 12 m) that carry the shape; one long-lens side; straight front and rear; two near three-quarter views from standing eye height (lean of the flanks, bonnet); one near front corner. Uncropped with camera data where possible. Fetch at 3840 px for lines, or at exactly the width the annotation names (tanks: 1920). Free licences; credits in ref/list.json.
- **Files**: `tools/blender/tanks/fitdata/type10/ref/list.json`, `tools/blender/cars/fitdata/supra/ref/list.json`, `tools/blender/fitdata/e5/ref/list.json`, `tools/blender/fitdata/l0/ref/list.json`, `docs/ASSETS.md`
- **Contract**: Photographs are for measuring only and are never committed. fetch.py wants a plain array of entries; the lists of type10 and m1a2 wrap it in {_note, photos}. Do not send project names in requests: the User-Agent stays generic.
- **Done when**: A contact sheet in the working folder with, per photograph: version identified, distance, focal length or 'not known', cropped or not. At least two from more than 12 m. A list.json entry for each.
- **Seen from**: Not seen directly.
- **Weight**: first
- **State**: Lists exist for 9 cars, 3 bikes, 5 tanks, F-15C, E5 and L0. None for the Su-47 (published dimensions only) and none for the commuter trains. type10's list says fetch_width 1600 while its points and masks are for 1920: use 1920. Type 10 on Commons: no camera data in any of the six, five of six cropped.

### step-03-dimensions

**method, for every model**

- **Part**: Published dimensions that hold the scale
- **Wrong now**: Without fixed lengths the solution floats: size, distance and focal length trade against each other. The T-14's solution had to be scaled by 1.01917 afterwards, by hand.
- **Seen in**: M/type10-shape.log: the built Type 10 measures length 9.417, width 3.280, height 3.013 m, clearance 0.43 m. A model can keep its published figures and still miss the outline (IoU 0.864).
- **Target**: A short table before the first point is read: length, width, height, wheelbase or first-to-last road wheel, track, wheel and tyre diameter, plate size (330 x 165 mm Japan, 520 x 110 mm EU), each with its source. What no maker publishes is written 'estimated' or 'not known'; the tanks' table is the pattern.
- **Files**: `docs/TANK_FIGURES.md`, `docs/ASSETS.md`, `frontend/src/game/vehicle/tanks.ts`
- **Contract**: The game's figures rule where the simulation uses a place: wheel hubs within 2 mm (cars) or 12 mm (bikes) of the game's; a tank's gun trunnion, ring and muzzle from TankInfo.dims. If a photograph contradicts them, write it to Opus; do not move them.
- **Done when**: Overall dimensions of the finished model within 0.5 % of the published ones, printed by the build. Every number has a source or the word 'estimated'.
- **Seen from**: A wrong stance or wheelbase shows from every distance.
- **Weight**: first
- **State**: Tanks: complete in TANK_FIGURES.md. Cars and bikes: in the scripts and fitdata, not in one table. The scaling and shifting of a solved frame has no script (ba_raw.json to ba.json was done by hand for type16, leopard2a5, m1a2 and t14).

### step-04-cameras-and-lines

**method, for every model**

- **Part**: Cameras solved together with all visible lines
- **Wrong now**: The tanks' cameras rest on 9 to 18 points each and leave 1.3 to 7 px (Type 10: 3 to 5.7 px at 1920 wide, single points up to 17 px). Everything built on them inherits that.
- **Seen in**: M/ba-type10.log and M/ba-type10-pp.log (numbers); M/cmp-supra.jpg for what a good solution looks like.
- **Target**: December way: clicks_<id>.py (named points with a guess and a sigma, their pixels per photograph, focal guess, plate corners, wheel hubs) and trace_<id>.py (every shut line, window, lamp and arch as pixel rows) -> ba.py -> curv.py -> joint.py 6 rounds. Sigma 2 to 2.5 mm for long lenses, 5 to 8 mm for near photographs.
- **Files**: `tools/blender/tanks/fitdata/tools/ba.py`, `tools/blender/tanks/fitdata/type10/annot.json`, `tools/blender/tanks/fitdata/type10/fit/ba.json`, `tools/blender/jets/fitdata/tools/ba.py`, `tools/blender/fitdata/l0/tools/ba.py`
- **Contract**: Game frame: metres, +x the vehicle's left, +y up, +z forward, origin on the ground between the axles (tanks: the middle of the track contact). In Blender (x, -z, y). Do not add freedom to hide a bad point: correct or drop the point.
- **Done when**: Long-lens photographs: every line that matters at most 3 mm rms (reached for the Supra: door 1.3 and 1.4 mm, front arch 0.8 and 1.0 mm, bonnet side 0.5 mm). Near photographs at most 8 mm. No point worse than 3 sigma. Then lay a line that was not used in the fit over the photographs: within 1 px at 1280 wide.
- **Seen from**: Not seen directly; decides everything after it.
- **Weight**: first
- **State**: The committed ba.py knows no lens distortion, no principal point and no lines. I tried a free principal point on the Type 10: the errors hardly moved (4.97 to 4.36 px on one photograph, the others within 0.6 px), so the readings and the assumed left-right pairs limit it, not only the crop. The December joint solver has distortion (k1) and lines but no turret or gun angle: for tanks that must be added. curv.py stops with FileNotFoundError unless out/old/<id> holds a dumped earlier model as a starting skin; for a vehicle without one, mark the traces 'noskin'.

### step-05-outlines

**method, for every model**

- **Part**: The photograph's outline as a hand-drawn polygon
- **Wrong now**: The masks we judge against are wrong themselves. Type 10: photo t105's mask cuts away the dark lower rear hull, t118's takes in a bush at the left front fender, t112's follows the buildings behind the turret and loses the front skirt. R34: a driver and a lamp post belong to the car. Supra: the front of the side view is cut off.
- **Seen in**: M/gate-type10/t105_ov.jpg, t118_ov.jpg, t112_ov.jpg (green line); M/cargate/r34-all.png (green, second and sixth picture); M/cargate/supra-all.png (green, fourth and fifth picture).
- **Target**: A closed polygon per photograph, drawn all round at 3840 px or at least at full size, a point every 10 to 30 px and on every corner; holes (between wing and deck, under the gun) as their own polygons; 'not judged' areas only where something stands before the vehicle or the ground hides it. No GrabCut, and never one seeded by the model.
- **Files**: `tools/blender/tanks/fitdata/tools/handmask.py`, `tools/blender/tanks/fitdata/tools/mask.py`, `tools/blender/tanks/fitdata/tools/gv.py`, `tools/blender/tanks/fitdata/type10/masks`, `tools/blender/cars/fitdata/supra/polys.json`
- **Contract**: Polygons as JSON in fitdata/<id>/, masks as pure black, white and grey (128 = not judged) pictures. An end of the vehicle is never 'not judged': that takes it out of the fit.
- **Done when**: Drawn twice independently on one photograph, the two polygons differ by at most 2 px at 1920 wide (p95). Each mask looked at over its photograph at full size, all round.
- **Seen from**: Not seen directly; without it the gate means nothing.
- **Weight**: first
- **State**: gv.py makes grid crops for reading points. There is no tool that turns polygons with holes and unjudged areas into a mask: a few lines of cv2.fillPoly, to be written. handmask.py is GrabCut from hand hints and does not resize the photograph.

### step-06-gate

**method, for every model**

- **Part**: The gate: model outline against photograph outline
- **Wrong now**: A number exists for the tanks and the F-15 only, and for the tanks it is far from the goal. For the December cars no outline number was ever taken; for bikes, commuter trains and the Su-47 there is none either.
- **Seen in**: M/gate-type10/t107_ov.jpg: the turret about 70 px too far left, the muzzle ring too large. M/cargate/supra-all.png: today's Supra (red) against the November masks (green).
- **Target**: Per photograph the acceptance the project already wrote for cars: IoU at least 0.95, p95 of the outline distance at most 1.5 % of the vehicle's width in the picture (about 5 cm on a tank, 2.7 cm on a car's front), no zone off by more than 1 %, window, lamp, intake and arch lines within about 1 %. For trains docs/MODEL_ORDERS.md asks for 2 cm.
- **Files**: `tools/blender/tanks/fitdata/tools/gate.py`, `tools/blender/jets/fitdata/tools/f15_gate.py`, `tools/blender/fitdata/l0/tools/sil.py`, `docs/MODEL_ORDERS.md`, `docs/PROGRESS.md`
- **Contract**: The gate changes nothing and never makes the mask. If the outline is shifted or scaled the same way all round, the camera is wrong: solve it again before touching the shape.
- **Done when**: The table IoU / p95 px / p95 cm / p95 % for every photograph, before and after, in the commit message; the overlays looked at at full size. Baselines: Type 10 0.864, Type 16 0.877, Leopard 2A5 0.920, M1A2 0.911, T-14 0.898, F-15C 0.920. Supra measured by me today: mean 0.939; p95 0.94 % (n06) and 2.4 % (n07) on the long lenses.
- **Seen from**: The outline is the first thing seen, from 5 m to 50 m.
- **Weight**: first
- **State**: gate.py needs an npz from a script's --dump, which car, bike and train scripts do not have. M/glbtris.mts + M/cargate2.py do it from any packed GLB (I ran them on r34, raijin, hayate, supra). They still need: compare only the outer contour (inner edges and the line under the car now inflate p95), zones, and movable parts posed (pop-up lamps, turret). The same Supra with the same masks scores 0.890 with the November cameras and 0.939 with newly solved ones: the camera alone is worth five points. R34, Raijin and Hayate score 0.87 to 0.94 with their committed November cameras and masks: those files are not usable as a judge of the December cars.

### step-07-surface

**method, for every model; examples U9, R34, SU7**

- **Part**: The flow of the surface under reflections
- **Wrong now**: The paint mirrors a swirling, broken world. R34: a whirl over the rear wheel and wavy streaks along the door. U9: closed rings on the rear haunch behind the window and torn stripes on the bonnet. SU7: islands on the bonnet beside the lamps and before the driver's eye. Real panels carry long, calm, unbroken streaks.
- **Seen in**: /tmp/claude-1000/s/209548736370/scratchpad/real/out/cars/r34-beside-photographs.jpg: top left (game, rear wheel) against the middle picture (photograph at night, long clean lines). M/zeb-u9.jpg: top row, the rings behind the side window; M/zeb-r34.jpg; M/mirrors/u9-mirrors.png, su7-mirrors.png.
- **Target**: Curvature that changes slowly inside a panel; folds with a radius of at least 10 mm; flank and sill leaning down at most 20 degrees from vertical (beyond about 22 the paint is black at night). A surface from numbers (signed distance per region, sections as offsets from the plan outline), smooth switches through surfkit.capped and never np.where. The exact radii of the real panels are not known: judge by the photographs' reflections.
- **Files**: `tools/blender/cars/surfkit.py`, `tools/blender/cars/skinkit.py`, `tools/blender/cars/supra_surface.py`, `tools/blender/cars/fitdata/u9/skin.npz`, `tools/blender/cars/fitdata/su7/skin.npz`, `frontend/tools/crumples.cjs`, `tools/blender/parts/e5_shape.py`
- **Contract**: The outline and lines of steps 4 to 6 must not move: run the gate again after every smoothing. Judge the PACKED file, because the packer thins the mesh (paint: 0.35 mm, 1.2 degrees of normal).
- **Done when**: car-mirrors.ts and zeb.py from four sides: a stripe may bend but not break, not close to a ring inside a panel, not run in a zigzag. crumples.cjs: no place on bonnet, roof, doors or wings (today r34 51 and u9 56 places in all, worst 25 and 38 degrees). Then in the game beside the photograph, dawn and night in the town.
- **Seen from**: The rear wing and rear end fill the lower middle of the chase picture all the time, at 5 to 8 m; the bonnet in the driver's view and the garage.
- **Weight**: first
- **State**: Panes were smoothed on real/cars (skinkit.settled) and the windscreens are clean in the stripes. Paint surfaces: crumples and stripes above are from the newest files, not cured. car-mirrors.ts is only on real/cars; it takes any GLB path but colours only paint and glass. U9 and SU7 rest on skin.npz whose solver is lost: smooth the grid itself or draw the body anew as the Supra's.

### step-08-lines-and-panels

**method, for every model**

- **Part**: Shut lines, gaps and panel edges
- **Wrong now**: Where lines were read by eye instead of solved, gaps wander, end short or run doubled, and thin black hairlines break into dots on the move.
- **Seen in**: M/cmp-supra.jpg, middle column: door, bonnet, tailgate and lamp lines on the photograph, the state to reach. M/type10-game-photo.jpg: on the Type 10 the real skirt is cut in modules with bolts and a straight-edged rubber skirt below; ours has a scalloped edge round each wheel.
- **Target**: Every line closed and on the photograph; gap width as the real one (cars commonly 3 to 5 mm: estimated, measure it on a near photograph). Gaps as real geometry with a rolled edge and the drawn seam (panelkit Edge). Anything thinner than a pixel (about 5 mm at 5 m, 9 mm at 8 m on a 1080-line picture) takes the big neighbour's normal and no black outline of 1 to 2 mm (fitkit.shade_ring instead).
- **Files**: `tools/blender/cars/panelkit.py`, `tools/blender/cars/fitkit.py`, `tools/blender/cars/skinkit.py`, `tools/blender/cars/supra_panels.py`, `tools/blender/tanks/type10.py`, `docs/CAR_REMODEL.md`
- **Contract**: Panels do not lie over each other: points every 2 mm, count what has a second panel facing the same way within 2.2 mm; more than seam length x 1 cm is an overlap (docs/CAR_REMODEL.md). Lines are finished BEFORE the first fitting is built: correcting them later cost most.
- **Done when**: Each line against each photograph at most 3 mm on long lenses (gapall); all loops closed (linespkl, 12 s, without Blender); no red (back faces of paint) in soft.py from eight sides and from below; car-flicker without new dots.
- **Seen from**: 5 to 8 m in the chase view, 2 to 3 m in the garage and photo mode.
- **Weight**: second
- **State**: The kits are committed and good. gapall, linespkl, lineover and loops_plot are only in S/carsfork/tools. For tanks, trains and jets the lines are drawn by the scripts from hand-read places; no line check exists for them. In soft.py today's r34 shows tiny red slivers at the rear arch and at the wiper: small, but the check finds them.

### step-09-small-parts

**method, for every model; example Type 10**

- **Part**: Lamps, wheels, mirrors, bolts, hooks, grilles
- **Wrong now**: Beside a photograph the tank reads as a toy. The real Type 10 shows rows of bolts on the turret modules, hinges and clips along the skirt, perforated grilles beside the glacis, shackles, brackets with cables and thick track links with rubber pads. Ours has smooth plates, a few boxes, and road wheels in the skirt's own colour.
- **Seen in**: M/type10-game-photo.jpg (left the game on real/cars, right photograph t109): skirt, front flaps, turret side, gun shroud and muzzle, glacis.
- **Target**: Parts larger than about 15 mm as geometry, 5 to 15 mm as baked normal and shade, smaller ones only as colour. Sizes measured on a rectified crop (planar.py; two oblique photographs give the depth). Lamps with real depth behind the cover (rings at least 7 mm behind it); wheels with the rim's thickness and both sides modelled.
- **Files**: `tools/blender/cars/fitkit.py`, `tools/blender/cars/car_common.py`, `tools/blender/cars/wheelhouse.py`, `tools/blender/tanks/tank_kit.py`, `tools/blender/tanks/type10.py`, `tools/blender/train_kit.py`, `frontend/src/game/render/rearOptics.ts`, `frontend/src/game/render/tailpipes.ts`
- **Contract**: Names the game reads stay: cars body, wheel_*, spin_*, popup_l/r, materials paint, accent, glass, headlight, taillight, rim, plate, popup_lens; tanks body, turret, gun, roll_*, band_l/r; bikes also steer, head. One tyre mesh per wheel (cars). No exhaust in a bike's node names. Budgets: cars 200,000 triangles and 3,000,000 bytes; bikes 180,000 and 3,000,000; tanks 120,000 (the scripts stop there).
- **Done when**: At 960 x 540 beside the photograph, the parts one can count on the photograph can be counted on the model. The tests of step 11 stay green. No part floats or is cut by its neighbour (soft.py from eight sides).
- **Seen from**: Tanks: 8 to 12 m in the chase view (estimated from the pictures), 3 to 5 m in the garage. Car wheels and lamps: 5 to 8 m.
- **Weight**: first
- **State**: There is room: the Type 10's shape build has 48,952 triangles of 120,000 allowed. On real/cars the tanks got number pictures, dust and black rubber on the flaps and lower flanks (newest: 62150682), no new shape. Tank_kit has bolt_row, weld_seam and grille helpers.

### step-10-textures-and-bake

**method, for every model**

- **Part**: UV, baked shade and normals, lettering
- **Wrong now**: Baked detail gives itself away as flat colour or a blurred step. On tanks, jets and trains the packed normals have 8 bits, which breaks the light into facets on glossy flat panels.
- **Seen in**: M/type10-game-photo.jpg, left: the turret side's vents and bolts are faint marks, the edges between plates have no light on them.
- **Target**: At most 2048 x 2048 a picture (a train's long side may be 4096 x about 1100). Bake with room round each island; a small part stands 10 to 15 mm proud of its base, or it bakes black. The rim of an armour plate gets a real bevel or a baked one that turns the light at its edge.
- **Files**: `tools/blender/tanks/tank_atlas.py`, `tools/blender/jets/jet_atlas.py`, `tools/blender/cars/nextkit.py`, `tools/blender/cars/hayate_kit.py`, `tools/blender/cars/plate_picture.py`, `frontend/tools/blender-models.cjs`
- **Contract**: One paint mesh with the picture 'panel_seams' in both map and clearcoatMap on cars. An unused vertex colour or an extra picture changes the shader: keep each material's set of pictures as it is. Lettering: fitkit.letters makes capitals only 0.355 of the asked height, so pass height / 0.355. Invented numbers and names; real colours only.
- **Done when**: At 1:1 of a 1080-line picture no seam between islands, no black spot, no smeared letter; texture sizes checked in the packed file.
- **Seen from**: 5 to 12 m; lettering and plates from 2 m in the garage.
- **Weight**: second
- **State**: Number plates per vehicle and tank marks were made anew on real/cars (tools/blender/textures/plates and textures/tanks there; plate_japan.png is deleted there). The normal bits are set per kind in the packer: a job for Opus, for all vehicles at once.

### step-11-pack-and-test

**method, for every model**

- **Part**: The packed GLB and what hangs on it
- **Wrong now**: Nothing a player sees if done right. Done half, wheels hang beside their arches, exhaust flames start in the air and the town's copy of the car stays the old one.
- **Seen in**: M/cmp-supra.jpg, right column: the packed Supra as the game loads it, drawn from public/models/cars/supra.glb.
- **Target**: The packed file passes the tests, and every value measured on the model is measured again: exhaust outlets, arch clearance, rear lamps, thumbnails, the small traffic copies.
- **Files**: `frontend/tools/blender-models.cjs`, `frontend/src/game/render/carModels.test.ts`, `frontend/src/game/render/bikeModels.test.ts`, `frontend/src/game/render/tailpipes.test.ts`, `frontend/src/game/render/rideClearance.test.ts`, `frontend/src/game/render/rearOptics.test.ts`, `frontend/src/game/render/TankModel.test.ts`, `frontend/src/game/render/JetModel.test.ts`, `frontend/src/game/render/trafficModels.test.ts`, `frontend/tools/traffic-models.ts`, `frontend/tools/traffic-wrap.ts`, `frontend/tools/traffic-trains.ts`, `frontend/tools/parked-jets.ts`
- **Contract**: Cars: hubs within 2 mm, lamp anchors within 0.25 m, exactly one paint mesh, everything behind the lamps' rule, cabin out of the wheels' way. Bikes: hubs within 12 mm, steering axis within 0.035 rad and 30 mm, tyres' lowest point within 4 mm of the ground. Outlets: ring within 3.2 mm (cars) or 0.3 mm (bikes). After a car: traffic-models.ts <id>, then traffic-wrap.ts; after E233 or E235: traffic-trains.ts; after f15c: parked-jets.ts.
- **Done when**: The named test files green, run singly; size and triangles within budget; crumples.cjs run by the packer no worse than before; git diff shows only the intended GLB files.
- **Seen from**: Everywhere the vehicle appears.
- **Weight**: second
- **State**: The packer writes straight into frontend/public/models and has no option for another folder: work in your own worktree and copy the old file away first for the before-and-after. RAW=<raw.glb> packs a file you built yourself. Its --render stops with an error for cars and bikes. The new packer rules (glass and bonnet 0.4 degrees, driver parts) are on real/cars only.

### step-12-look-and-owner

**method, for every model**

- **Part**: The sheet beside photographs, and the owner's word
- **Wrong now**: Tools and tests pass models that a person would still call a toy. The line is the photograph, not 'better than before'.
- **Seen in**: /tmp/claude-1000/s/209548736370/scratchpad/real/out/cars/r2/evs-bikes-now.jpg and tanks-before-after.jpg: at a glance the cars hold; the tanks' smooth plates and the U9's rear give the model away. The right-hand photograph in M/type10-game-photo.jpg is the bar.
- **Target**: One picture per model: before | after | photograph, same direction and same angle of view, at 960 x 540 a cell, for front three-quarter, rear three-quarter, side, one close view of the face, one of a wheel, one by night. List what a stranger names within two seconds and cure it from the top.
- **Files**: `frontend/tools/car-sheet.cjs`, `frontend/tools/car-flicker.cjs`, `frontend/tools/thumbs.cjs`, `frontend/tools/paint-drawn.cjs`, `frontend/tools/wheel-check.cjs`, `frontend/tools/tank-check.cjs`, `docs/HANDOVER.md`, `docs/MODEL_ORDERS.md`, `docs/PROGRESS.md`
- **Contract**: A new or remodelled vehicle goes in only after the owner has seen its sheet: Astra stops at the branch. Sheets with photograph pixels are not committed; before-and-after sheets may be. After each step: commit on your branch and your own block in HANDOVER section 0.
- **Done when**: The first two things named beside the photograph are no longer about shape. The commit message says what was fitted to what, how many cm are left, and what was not checked.
- **Seen from**: As the player sees it: chase 5 to 8 m, driver's seat, garage, photo mode.
- **Weight**: first
- **State**: car-sheet.cjs and car-flicker.cjs know cars and bikes only. For tanks, jets and trains there are only the scripts' own --render or --sheet and tank-check.cjs: a sheet tool in the game's light for them is missing. A new one, car-look.cjs, is on real/cars. All of these need the graphics card (gate/run.sh gpu).

## Commands

- **Take a place for a heavy job (Blender, build, whole test run)**: /webgame-by-claude/tools/gate/run.sh cpu <command>   (gpu for Chrome; two of each at once; exit 75 = no place, ask again)
  (tools/gate/run.sh, header; committed f3d659eb. I used an earlier copy of it under /tmp for Blender, not this file itself)
- **A Python that can do the fitting (this container has none)**: uv venv --python 3.12 <dir> && uv pip install --python <dir>/bin/python numpy scipy pillow opencv-python-headless numba shapely
  (I ran it: 11 s, 560 MB, all six import; then deleted it. /usr/local/bin/python3 has no PIL, cv2 or scipy, and /usr/bin/python3 is missing in this container)
- **Fetch the reference photographs again (they are never in the repository)**: python3 -I S/carsfork/tools/fetch.py <list.json as a plain array> <out dir> 1920
  (I ran it for the Type 10: 6 photographs in under 110 s. The lists are tools/blender/**/fitdata/<id>/ref/list.json; type10's and m1a2's are {_note, photos:[…]}: take the array out first)
- **Cameras, November way (tanks)**: <py> tools/blender/tanks/fitdata/tools/ba.py <annot.json> <out.json> [--photos a,b] [--fix names] [--verbose], from the repository root
  (I ran it on type10: 55 s, the same cameras and rms as committed (2.99, 5.04, 4.97, 3.98, 5.67, 3.09 px at 1920 wide))
- **Masks from hand hints**: PHOTOS=<photo dir> <py> tools/blender/tanks/fitdata/tools/handmask.py <copy of the fit dir>
  (I ran it on a copy: 100 s for 5 photographs, masks equal to the committed ones)
- **Shape build of a tank with its triangles written out**: /opt/blender/blender -t 4 --background --factory-startup --python-exit-code 1 --python tools/blender/tanks/type10.py -- --out <tmp.glb> --stage shape --dump <tmp.npz>
  (I ran it: 8.5 s of work, 48,952 triangles, prints DIMS)
- **Gate: model against photographs**: PHOTOS=<photo dir> <py> tools/blender/tanks/fitdata/tools/gate.py <tmp.npz> tools/blender/tanks/fitdata/type10 <out dir>
  (I ran it: 2 s; mean IoU 0.864, p95 36.5 cm; overlays <photo>_ov.jpg)
- **Cameras and lines together, December way (cars, bikes)**: in the folder ba/: <py> ba.py <id>; <py> curv.py <id>; <py> joint.py <id> 6
  (I ran all three for the Supra on a copy with the paths replaced: ba.py about 5 min on a busy machine (3.5 min of work with OPENBLAS_NUM_THREADS=2; without a thread limit it had not finished after 110 s), curv.py 7 s, joint.py 10 s)
- **Look at a model without a graphics card**: node dump.cjs <file.glb> out/old/<id>; <py> soft.py <out.jpg> old:<id> <id> 3 640x480 front34 rear34 side; <py> cmp.py <out.jpg> <id> 900 over src=old:<id> n07@0,0,1,1
  (I ran them on r34, u9 and supra (S/carsfork/js/dump.cjs, S/carsfork/soft/*.py, paths replaced): 6-12 s each)
- **Reflection stripes of paint and panes**: cd /webgame-by-claude/.claude/worktrees/r-cars/frontend && npx tsx tools/car-mirrors.ts <out dir> r34 u9 su7
  (I ran it: 7.5 s for three cars. The tool exists only on branch real/cars)
- **Build and pack a model for the game**: cd frontend && BLENDER=/opt/blender/blender node tools/blender-models.cjs <trains|cars|bikes|props|roadside|jets|tanks|traffic|things|creatures|nature> [ids]
  (read in frontend/tools/blender-models.cjs and docs/wiki/blender-and-gpu.md; not run by me, because it writes straight into public/models)
- **Crumples in the paint of a packed car**: cd frontend && node tools/crumples.cjs public/models/cars/<id>.glb
  (I ran it: r34 51 places (worst 25 degrees), u9 56 places (worst 38 degrees, front edge of the door); 1.5 s)
- **Figures of a vehicle**: cd frontend && npx tsx tools/vehicle-stats.ts --check <id>
  (I ran it for r34: 4 s, up to date)
- **Tests of the finished file**: cd frontend && npx vitest run src/game/render/carModels.test.ts src/game/render/tailpipes.test.ts src/game/render/paintFinish.test.ts (bikes: bikeModels.test.ts; tanks: TankModel.test.ts; jets: JetModel, F15Model, parkedJets; trains: trainInterior, trainDelivery)
  (read the test files; not run by me (no test suites were allowed))
- **Sheet, flicker, thumbnail, paints (graphics card; run by the one who holds a gpu place)**: cd frontend && node tools/car-sheet.cjs <id> <out.jpg>; node tools/car-flicker.cjs <id> <out.jpg>; node tools/thumbs.cjs <id>; node tools/paint-drawn.cjs <id>
  (read in the files' headers and docs/CAR_REMODEL.md; not run by me)

## Traps

- A mask grown from the model's own outline agrees with the model's mistakes; a 'not judged' box over an end of the vehicle takes that end out of the fit (AGENTS.md, Own 3D models; the SU7's tail was 13-20 cm off).
- Wrong camera or wrong shape? If the outline is offset or scaled the same way all round, it is the camera. The same Supra scored 0.890 and 0.939 with two sets of cameras (measured today).
- Do not trust near photographs with free cameras; the long lenses carry the shape (S/carsfork/HOWTO.md, 'What cost most').
- The committed November cameras and masks of the cars do not fit the December cars; new ones are needed before a number means anything.
- mask.py and handmask.py write into the fit folder; <photo>_chk.jpg and _ov.jpg hold photograph pixels. Work on a copy and never commit them.
- blender-models.cjs overwrites public/models at once. docs/wiki/blender-and-gpu.md names '<kind> <id> --render' as the first step; that throws for cars and bikes.
- ba.py (December) without OPENBLAS_NUM_THREADS takes all cores and is slower for it.
- curv.py stops without a dumped earlier model in out/old/<id> (js/dump.cjs makes it).
- surfkit: a switch with np.where leaves a step in the surface, use surfkit.capped; smax and smin with radius k shift the surface by k/2 (docs/CAR_REMODEL.md; HOWTO.md).
- Faces leaning down more than 22 degrees are black at night at quality high (docs/CAR_REMODEL.md).
- fitkit.letters: capitals come out 0.355 of the asked height (docs/CAR_REMODEL.md, AGENTS.md).
- Pop-up lamps are modelled raised; what is inside must lie at least 4 mm under the skin when folded, or a black corner shows (KIT.md; docs/CAR_REMODEL.md also names 10 mm for the box corner).
- Tank atlas: a part flush with another surface bakes black; stand it 10-15 mm proud (AGENTS.md, Tanks).
- Bare metal on flat panels under roughness 0.45 blooms into a ball in low sun; a test holds it for cars (carModels.test.ts).
- The build stops when a cabin part lies where a tyre goes (tools/blender/cars/wheelhouse.py); mark wheel houses with skinkit.liner or wheelhouse.mark.
- A bone scaled unevenly turns skinned normals wrongly (cockroach's hind wings: AGENTS.md, The cockroach).
- Material and node names are read by the game by name; Blender's .001 suffix breaks them (tank_kit.py, header).
- Two heavy jobs of each kind at once is all the machine bears: go through tools/gate/run.sh.

## For Opus, not for the modeller

- Merge real/cars into real/all and main before Astra touches cars, bikes, tanks or jets: its scripts, kits, packer rules, car-mirrors.ts, car-look.cjs, driver.py and GLBs are newer than main's.
- Decide who carries the December tools from /tmp into the repository (step 01) and do it soon: a reboot loses them.
- Normals with more than 8 bits for tanks, jets, trains and props in blender-models.cjs: only for all vehicles at once, because a mix of array types is drawn wrong (AGENTS.md).
- An option in blender-models.cjs to write into another folder, so that a trial does not replace the game's file.
- A sheet tool in the game's light for tanks, jets and trains, as car-sheet.cjs is for cars and bikes.
- Paint, glass, lamp and tyre shaders, contact shade and the town's reflections in the paint: part of the restlessness in the R34 night picture is the sharp mirror of the shop fronts, not only the surface.
- Python in the running container: /usr/bin/python3 with PIL, numpy and cv2 is missing though .devcontainer/Dockerfile installs it; tools/blender/traffic/traffic_kit.py and tools/blender/city/room_kit.py look for it.
- Everything taken again after a round of models: thumbnails, course films, course art, the parked aircraft, the traffic's copies.
- Simulation numbers that a photograph contradicts (hub places, TankInfo.dims, TrainInfo.lamps, CarSpec.eye): Astra reports, Opus changes.

## Not certain

- I ran nothing on the graphics card and no tests: car-sheet, car-flicker, thumbs, paint-drawn, tank-check and the vitests are described from their files.
- I did not run a full build and pack of a car, bike, tank or train; build times are only what the documents say (a bike about 5 minutes).
- My outline numbers for the Supra (mean 0.939) use the November masks, which are faulty in places, and a quick script that also counts inner edges: a floor for comparison, not a verdict. The same script's p95 values for r34, raijin and hayate are not usable.
- I solved the Supra's cameras again from the surviving clicks; they may differ slightly from the ones the model was built on, so small offsets in M/cmp-supra.jpg (wheels, wing) can be camera or model.
- Of the December tools I ran only fetch, ba, curv, joint, dump, soft, zeb and cmp. gapall, linespkl, planar, unwrap, section, leanprof, rimfit and the bikes' cam/ scripts were read or listed, not run.
- Whether a free principal point plus better points would bring the Type 10 under 2 px is not known; alone it did not help.
- The Type 10's real skirt, bolt and grille dimensions are not known to me; they have to be measured on the photographs once the cameras are good.
- real/cars was still being worked in (uncommitted change in carSurface.ts at 23:53 on 12-26); its newest commit may have moved.
- Chase distance of the tanks (8 to 12 m) is estimated from the pictures, not read from the camera code.
- The skin solver of U9 and SU7 and the scripts build3_supra.py and gn2.py were not found in the repository or in /tmp; I cannot exclude a copy elsewhere on the owner's machine.
