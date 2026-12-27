# From photographs to a finished model

The way every hero of this game is measured: a vehicle, an aircraft, a figure. Its lines are read off photographs, the cameras that took them and
the lines in space are solved together, the surface is made to carry the lines, the parts are cut and built, and the result is laid over the
photographs again. Nothing here knows a particular vehicle: a new subject needs a folder of its own, no change of a tool.
The worked example is the Supra: `../cars/fitdata/supra/` (`clicks.py`, `trace.py`, `ref/list.json`, `solved/`). (The other files in that folder are November's, of an
earlier method; `gate.py` still takes its `masks/`.)

| | | | |
| --- | --- | --- | --- |
| [1 A subject](#1-a-subject-and-the-python-that-runs-the-tools) | [2 Photographs](#2-photographs) | [3 Dimensions](#3-dimensions) | [4 Cameras and lines](#4-cameras-and-lines) |
| [5 Masks](#5-masks) | [6 Surface](#6-the-surface) | [7 Lines and panels](#7-lines-and-panels) | [8 Small parts](#8-small-parts) |
| [9 Build and look](#9-build-single-parts-and-look) | [10 The gate](#10-the-gate) | [11 Packing](#11-pack-and-test) | [12 Older tools, left out, lost](#12-the-older-tools-what-was-left-out-what-is-lost) |

Every tool says at the head of its file what it does and what its numbers mean (`$PY $F/<tool>.py --help`). The calls of the modelling kits: `KIT.md`.
The orders, with the number each step must reach: `docs/orders/method.md`. How the cars were made and what went wrong: `docs/CAR_REMODEL.md` (Japanese).

**Four rules.** 1. No photograph and nothing that holds a photograph's pixels goes into git, only scripts, texts, point lists, numbers, masks (black, white,
grey). The tools write pictures into the working folder and refuse a place inside the repository. 2. Photographs are for measuring: no pixel of one goes into a texture. 3. A number without
a source is written "estimated". 4. Heavy jobs (Blender, `ba.py`, `icp.py`, a build) take a place first: `tools/gate/run.sh cpu <command>`.

## 1. A subject, and the Python that runs the tools

Start the normal [development stack](../../../docs/wiki/devcontainer.md) to install the frontend packages.
Run the optional fitting environment from the root of this checkout. The first command builds the image and tests
the solver with synthetic data. The last line of the test should read “all right”.

```bash
tools/gate/run.sh cpu docker compose run --rm --build fit
tools/gate/run.sh cpu docker compose run --rm fit node --test tools/blender/fit/glb.test.cjs
tools/gate/run.sh cpu docker compose run --rm fit bash
```

In that shell `$PY` points to the Python 3.12 environment built from `requirements.txt` and `$F` is `tools/blender/fit`.
Run the following examples there. The GLB test above checks a sloping face under a scaled or mirrored parent.
The photo folder `/fit` maps to `.devcontainer/data/fit/` in this checkout. It survives `docker compose down`.
Keep photographs and reports out of the source tree.

- **The working folder** is `$FIT_HOME/<id>/`, `FIT_HOME` being `/fit` inside this service: photographs in `ref/`, the solution being worked on in `solved/`,
  pictures in `looks/` and `gate/`, single parts in `parts/`. It may be deleted at any time: everything that counts is in git.
- **The subject's folder in git** is `tools/blender/<family>/fitdata/<id>/`; begin with `mkdir -p …/<id>/ref`, then `clicks.py` (§4). A trial outside the
  repository: `FITDATA=<folder of subject folders>`. Two families with one name: `cars/supra`.
- `$PY $F/subject.py <id>` lists what there is. `$PY $F/subject.py <id> keep` writes the solution into git (`solved/`, rounded). **Do that after every
  solution worth having.** The cameras of eight cars were never kept, and with them went every number one could have checked those cars by.

Units and frame everywhere: metres; +x the subject's left, +y up, +z ahead; the origin on the ground, midway between the axles (a tank: the middle of the
track's contact; an aircraft or a figure: any point you name). In Blender the same point is (x, −z, y).

## 2. Photographs

About eight of ONE version: same generation, same trim, stock parts.

- **Two three-quarter views with a long lens, front and rear, from more than 12 m. They carry the shape.** Then a long side view; straight front and rear;
  two near three-quarter views from standing eye height (the lean of the flanks, the bonnet); one near front corner. A figure: front, side, back and the two three-quarter views.
- Uncropped with camera data where there is a choice: a crop moves the lens' axis and hides the focal length.
- Free licences only; title, author and licence stay in `ref/list.json`, credits go into `docs/ASSETS.md`.

```
$PY $F/photos.py find "Category:Toyota Supra (A80)"          # on Wikimedia Commons: title, size, licence. Also plain words (that search is often busy)
$PY $F/photos.py supra add n "File:… .jpg" "File:… .jpg"      # into ref/list.json as n01, n02 …
$PY $F/photos.py supra fetch                                  # 3840 wide, or the width SIZE names; one every few seconds
$PY $F/photos.py supra exif                                   # focal length → f in pixels: the start for F0
$PY $F/photos.py supra sheet all.jpg --cols 4                 # do they show the same version? look before the first click
```

Good: a sheet on which every photograph is the version meant, two of them from over 12 m. **What cost most:** a car fitted to five near photographs with free
cameras. The error of such photographs becomes the model's error, and no later step finds it, because all the numbers agree.

## 3. Dimensions

Before the first point is read, a short table with sources: length, width, height, wheelbase (or first to last road wheel), track, tyre and rim diameter, plate
(330 × 165 mm in Japan, 520 × 110 mm in Europe), clearance. `docs/TANK_FIGURES.md` is the pattern. The game's own figures rule where the simulation uses a place (hubs within 2 mm for a car, 12 mm
for a motorcycle; a tank's gun from `TankInfo.dims`): where a photograph contradicts them, report it, do not move them.

**Something must hold the scale, and it must weigh.** Photographs alone know shape, not size: size, distance and focal length trade against each other. Lines without a heavy length gave cars
that fitted every photograph and were 1–3 % too large. What serves, by kind:

| Subject | what holds scale and place |
| --- | --- |
| car, motorcycle, wheeled vehicle | the hubs: points `HF`, `HR` at z = ± half the wheelbase with a sigma of 0.5 mm; the number plate's four corners |
| tank | first and last road wheel, as `HF`, `HR`; the published width over the tracks as `FIX` |
| train | the car's width, the pitch of the doors, the bogies' axle distance: two points of a known distance with a tight sigma |
| aircraft | nose tip and tail, wing tips; the wheel base of the undercarriage |
| figure | body height by two points (crown, sole), if it is known; otherwise the distance of the eyes' pupils (63 mm on average, estimated) |

(Tried: the Supra, and the self-test's made-up body, also without hubs or plate and held by two points 3.6 m apart: within 3 mm. The other rows are how the tools are meant, not a thing done.)

After the solution compare length, width and height with the published ones: within 0.5 %.

## 4. Cameras and lines

Two files are written by hand, both in the pixels of `SIZE`; everything else is worked out.

**Read pixels** off tiles with a grid, in native pixels, a few times enlarged (`--gamma 1.6` for dark corners); a round thing's middle is measured, not guessed:

```
$PY $F/photos.py supra tile a.jpg n07 1300,800,900,700 2          # then look at $FIT_HOME/supra/looks/a.jpg
$PY $F/circle.py supra n07 1697,1495,122,230                      # a rim: roughly its middle and half widths across and up
```

**`clicks.py`: named points** (corners where two shut lines meet, lamp corners, hubs, plate corners). Needed:

| name | what |
| --- | --- |
| `P` | `{name: ((x, y, z) guessed, (sigma x, y, z))}`: one point for left and right, given on the left. On the middle line x = 0 with sigma 0.0001. A known length: a tight sigma |
| `OBS` | `{photo: {'HL1_L': (u, v, factor)}}`: `_L` / `_R` = the subject's side it lies on; a factor over 1 = read less surely |
| `SIZE` | `{photo: [width, height]}` of the picture the pixels belong to |
| `F0` | `{photo: (focal length in pixels, sigma)}`: what `exif` says; for a crop times frame / crop; a wide sigma where nothing is known |

Worth giving: `CAR` (which individual a photograph shows; each hangs on its springs in its own way) and `REF` (whose stance is the model's), `K1` / `K1SD` (photographs whose lens distortion is solved too),
`PLATE` / `PLATEAT` / `PLATESIZE` / `PLATESIZES`, `WX` / `HUBX` (the hubs' distance from the middle), `WHEEL` (points that do not ride on the springs), `SIG` (how many mm a photograph is trusted to: **2–2.5 for long lenses, 5–8 for near views, up to 18 for the rest**),
`FIX` (a published width or height on a line), `CENTRE` (the roof's outline over the middle line), `CAMY` (a known eye height), `ROLL`, `SKIP` / `DROP`; for something that is not about 4.5 × 1.8 m: `BOX`, `MIDDLE`, `RIDE_Y`, `DISTANCES`. The Supra's file shows each of them; the headers of `ba.py` and `joint.py` say what they mean.

A thing that is not the same left and right: write everything as side `L`, with negative x where it lies on the other side. A figure must hold one pose in all photographs.

**`trace.py`: lines.** Every shut line, window, lamp edge and arch, as pixels every 20–80 px, roughly right: `curv.py` moves them onto the line in the picture. The header of `curv.py` says the form. A photograph's other side counts as a photograph of its own (`'n07/2'`).

**Solve:**

```
tools/gate/run.sh cpu $PY $F/ba.py supra        # cameras + points: 3-4 min from a guess, half a minute after a changed click
$PY $F/curv.py supra                            # lines in space: 15 s
$PY $F/joint.py supra                           # cameras, points, lines at once, 6 rounds: 10 s
$PY $F/subject.py supra keep                    # into git
$PY $F/cmp.py supra lines.jpg n07 n06 --alone --lines wires:all        # and look
```

A new subject has no earlier model: `curv.py <id> --model none`; or give a rough one (`--model npz:<file>`, `--model glb:<file>`) for lines seen in a single photograph.

**Good numbers.** `ba.py`: 1.5 px rms of 1280 or less on the long lenses, no point worse than three times its photograph's rms. `joint.py`: every line that matters ≤ 3 mm rms on the long lenses, ≤ 8 mm
on near ones. The Supra from an empty folder: `ba.py` 1.29 px (n07) and 0.91 px (n06); the DOOR line 1.3 mm rms, 5 mm at worst (n07) and 1.4 / 6 mm (n06), but 6.6 / 28 mm in r12, which is trusted to 18 mm.
Then lay over the photographs a line that was not used: within 1 px at 1280 wide.

**When it does not come together**
- A point or a line off in ONE photograph: read it again there, or drop it (`DROP`). Do not give the camera more freedom to hide it.
- A photograph off as a whole: another version, another ride height (`CAR`), a crop with a wrong `F0`, or left and right confused.
- `ba.py` lands in a wrong place: more hubs and corners on opposite sides, a closer guess for `P`, `DISTANCES`. Eight points a photograph are the least, fifteen are good.
- `joint.py` stays high although the lines are read well: `icp.py <id>` (1–2 min), then `joint.py` again.

**What a photograph cannot tell**
- A line running along the vehicle has no depth in a low side view; a level line across it (bonnet's front edge, tail band, foot of a window) has none in photographs taken from equal heights, however many there are. It
  bulges 5–20 cm and no residual shows it. Give the outline from the side and the plan from above, or one photograph from a height.
- A line seen only from straight behind has no depth. Two views from almost the same height gave depth 10 cm wrong. One photograph that shows the same corner left and right gives it within 2–5 mm: `'photo/2'`.
- Of a trace that starts too far off, the robust fit makes an outlier and says nothing: read every line's own numbers, not the sum.
- What looks like a line may be a reflection: laid on the surface from two photographs (`lay.py`, §8) it must come to the same place.
- Folded or turned parts (door mirrors at shows, front wheels) differ between photographs: solve them apart.

## 5. Masks

The gate (§10) judges the outline against a mask drawn by hand. Draw the outlines now, before there is a model to agree with.

`outlines.json` in the subject's folder: per photograph `shape`, `holes` and `unjudged` as polygons (the header of `mask.py` shows it). Points off the tiles, every 10–30 px and on every corner, on the middle of the edge's blur, 30–80 round a vehicle, at 3840 px.

```
$PY $F/mask.py <id>                                  # → masks/<photo>.png and FIT_HOME/<id>/gate/<photo>_mask.jpg: look at each at full size
$PY $F/mask.py <id> n07 --against second.json        # the same photograph drawn twice: the difference is how sure the hand is
```

Good: two drawings differ by at most 2 px at 1920 wide (p95).

- **Never a mask grown from the model's own outline**, by GrabCut or otherwise: it agrees with the model's mistakes.
- **The ends of the vehicle first.** "Unjudged" over an end takes that end out of the fit: a tail stood 13–20 cm wrong behind such a box.
- Unjudged is only what stands before the subject, and the line where dark tyres meet their shadow.
- Masks that cut hulls, took in a bush, a driver or a lamp post passed for months because nobody laid them over the photographs. The November masks of the cars and of the Type 10 are partly of that kind.

Where a full polygon is too much, `../tanks/fitdata/tools/handmask.py` makes masks by GrabCut from hints drawn by hand: `PHOTOS=$FIT_HOME/<id>/ref $PY tools/blender/tanks/fitdata/tools/handmask.py <copy of the fit folder>`. Work on a copy: its `*_chk.jpg` hold the photograph's pixels. Look at each result.

## 6. The surface

One surface that carries all lines, made from numbers, before any panel, lamp or handle. For the cars: `<id>_surface.py` on `surfkit.py`, one signed-distance body per region, a section told as offsets
from the outline in plan; first by hand from the solved lines (`solved/wires.json`), then corrected against lines and outlines. Template: `../cars/supra_surface.py`, the newest and cleanest.
For something else, whatever makes a smooth surface from sections or lines will do: the tools below only want triangles.

```
$PY $F/soft.py supra skin.jpg front34 rear34 side high --src surf                # the bare surface, first time ~1 min, then seconds
$PY $F/soft.py supra stripes.jpg front34 rear34 high --src surf --mode bands     # soft waves of light; --mode zebra: hard stripes
$PY $F/cmp.py supra over.jpg n07 n06 --src surf --over --lines wires:all         # over the photographs
$PY $F/section.py supra -1.6 0 0.9 --src surf --src glb                          # cuts as figures: half width and lean, new against old
```

A subject that is no car: write the triangles with `np.savez(file, P=array(n, 3, 3))` in the game's frame and use `--src npz:<file>`, or a GLB with `--src glb:<file>`.

Good: a stripe may bend; it may not break, close into a ring inside a panel or run in a zigzag. No flank or sill leans down by more than 20° (from 22° on it is black at night, lit by the street lamps only, at quality high).

- **Where no line and no outline runs, the fitted tables run away or wave** (a 35 mm hump at a hatch's rear corner). Print the lean every 2 cm (`section.py`) and smooth where its change goes to and fro; lay sections over three or four photographs. A picture of the model alone shows such a hump as "the shape".
- Three places decide a car: the belt line drawn in plan, the windscreen's foot against the bonnet's rear edge, the pillar that flares outwards below the belt.
- Cut one face by another with `surfkit.capped`, never with `np.where` (it leaves a step that breaks the reflection). `smax` / `smin` of radius k move the surface by k/2.
- Folds have a radius of at least 10 mm and rows of points along them, or the light on them breaks into dots.
- A duct with one crisp and one soft side is a patch of rings with given normals (`skinkit.wound`), not a panel.
- Bend no surface to a feature seen in one photograph; check it in a second one first.

## 7. Lines and panels

**Shut lines are right, within about 3 mm, and all loops closed BEFORE the first fitting is built.** Correcting them afterwards cost more than anything else in the whole work.

For a car, `<id>_panels.py`: `lines()` puts the solved lines onto the surface, one function per panel cuts it along them (`panelkit.panel`). Template: `../cars/supra_panels.py`.

```
$PY $F/lines.py supra closed                        # 20 s, without Blender: do all loops close, does a line leave the surface; draws looks/loops.jpg
$PY $F/lines.py supra gaps                          # every shut line against every photograph that sees it, in mm
$PY $F/lines.py supra gaps door bonnet_side --from panels      # as the car's own lines() has them (after "closed")
$PY $F/cmp.py supra door.jpg 'n07#0.7,1,0.2,1,-0.8,0.8:R' --alone --lines panels:door
```

(`closed` and `parts.py` read the cars' own modules. For other families `gaps`, `cmp.py` and `section.py` work with any lines in `solved/wires.json` and any model.)

Good: `gaps` |mean| ≤ 1.5 mm on the long lenses, no loop open. A line that is off by the same amount in all photographs is wrong; one that is off in one has met a reflection or that camera's error. (The solved DOOR line today: 1.2 mm; the finished Supra's own lines, built on an earlier solution: door 2.9 mm, bonnet side 5.2 mm.)

- Both panels use the same line and end at the same point of the line they meet, or they close on chords of their own and lie over each other for centimetres (seen in the game as a fine broken line). `soft.py <id> --check` counts, pair by pair, skin that lies on other skin: over the joint's length × 1 cm it is an overlap. (The strips behind the joints, `gaps`, lie there on purpose.)
- A line drawn from the side and dropped onto the surface runs far inwards where it passes the shoulder's ridge (5 cm at a window's corner): keep it on the flank where the normal's sideways part falls under 0.5.
- **Nothing narrower than a pixel gets a normal or a colour of its own** (a pixel is 5 mm at 5 m, 9 mm at 8 m): walls of gaps, beads and small rolls take the big neighbour's normal (`Edge`, `flat`, `like`); the dark round a handle is a shade on the paint (`fitkit.shade_ring`), no black hairline; lettering with strokes under 4 mm is drawn in the paint.
- Two rolls on one narrow band need twice their radius to be less than its width.

## 8. Small parts

Measure them on the photograph laid flat, or on the model's own surface, in metres; two oblique photographs beside each other give the depth:

```
$PY $F/lay.py supra lamp.jpg n07:z=2.0:0.3,0.5,0.8,0.75 n14:z=2.0:0.3,0.5,0.8,0.75 --ppm 1000        # on a plane
$PY $F/lay.py supra flank.jpg n07:x:-0.8,0.2,0.8,1.0 r12:x:-0.8,0.2,0.8,1.0 --src surf              # on the surface
```

Over about 15 mm a part is geometry, 5–15 mm a baked normal and shade, below that colour.

- A wheel seen at an angle, laid flat, shows the depth of its windows as thickness of its spokes: they come out two or three times too thick. Fit the opening in front AND the hole behind it to all dark holes in two photographs at once.
- Lamps have depth: rings at least 7 mm behind the cover. A lamp or garnish may stand further out than the panel above it (16 mm on one car); the sign is that only its far corner misses the photograph.
- A hole in the skin under a proud plate is only about 2 mm wider than the plate's opening.
- Tanks, jets, trains bake into an atlas: a part flush with another surface bakes black, let it stand 10–15 mm proud.
- Pop-up lamps are modelled raised (nodes `popup_l`, `popup_r`, material `popup_lens`). Turn the box into its closed place and measure: every point 4 mm or more under the skin, the box's corners 10 mm.
- Bare metal on flat panels has a roughness of 0.45 or more, or the low sun makes a white ball of it.
- `fitkit.letters` draws capitals 0.355 of the height asked for. Lettering, plates and firms are invented; paint colours are only the maker's own.
- A cabin that shows through the glass must be presentable, and must keep out of the wheel houses (`wheelhouse.py` stops the build otherwise).
- The triangles go where the eye is: about 80,000 of a car's before the reducer are wheels.

## 9. Build single parts and look

A whole car takes Blender minutes, a part takes seconds:

```
tools/gate/run.sh cpu /opt/blender/blender -b -t 4 --factory-startup --python-exit-code 1 -P $F/parts.py -- supra                 # the list of its parts
tools/gate/run.sh cpu /opt/blender/blender -b -t 4 --factory-startup --python-exit-code 1 -P $F/parts.py -- supra door headlamp wheels
$PY $F/soft.py supra parts.jpg front34 rear34 side high low34 under --src parts --cols 3
$PY $F/soft.py supra lamp.jpg 1.2,0.8,3.2,0.6,0.6,2.0,22 --src parts                       # an eye, a target, an angle
$PY $F/cmp.py supra n07.jpg n07 'n07#0.3,1,0.5,0.8,1.6,2.2:R' --src parts                   # beside the photograph, then a close view
$PY $F/soft.py supra --hit front34 512,300 --src parts                                     # what is that dark spot?
$PY $F/soft.py supra --check --src glb                                                     # faces against their normals, doubled skin: compare with the file before
```

- **Red** is paint or glass seen from behind: a hole, or a face turned inside out. None from eight sides and from below. (`--check` is never zero on a finished car: rolled edges carry the
  neighbour's normal on purpose. A part with a new, large figure is the one to look at.)
- **Several pictures on one sheet, always.** Six to nine views a turn; write down all faults; mend them in one edit; rebuild only the parts touched. Looking at single pictures one after another cost more turns than any mistake.
- A picture beside the photograph shows faults no residual shows (the parts that were not in the fit). `cmp.py` first, numbers second.
- A quick look at a figure: `--mode clay`. Colour, gloss and light can only be judged in the game.
- An acceptable first build: outline within a line's width on the two long-lens photographs; shut lines dark and unbroken at 5–8 m; no red; lamps with depth; glass with a dark edge and a cabin behind it; wheels that fill the arches; nothing black at night.

The town's vehicles (`tools/blender/fleet`, branch `real/traffic` until it is merged; `FLEET=<folder>` names the kit elsewhere) build into plain arrays, `<folder>/<id>.npz` with `looks.json` beside it, and are looked at in the same way:

```
$PY $F/soft.py - bus.jpg front34 rear34 --src fleet:<folder>/bus.npz:f --mode bands        # stripes on the paint, no Blender (f fine, r rough)
$PY $F/fleet/poke.py <folder> bus taxi                                                    # lamp parts that stand out of the skin, in mm
/opt/blender/blender -b -t 4 --factory-startup --python-exit-code 1 -P $F/fleet/wrongway.py -- <folder> bus       # triangles against their normals
```

## 10. The gate

```
$PY $F/gate.py supra                                   # the game's model; --src parts, --src glb:<file>, --src npz:<file> for one in the making
$PY $F/gate.py type10 --masks … --cams …               # another set of masks or cameras; --lift -0.02: 2 cm lower on its springs
```

Per photograph: IoU, p95 of the distance between the outlines (the worse of both directions) in px, cm and % of the width, and the stretches where the model is too large (+) or too small (−). Pictures in `FIT_HOME/<id>/gate/`: mask green, model red. **Look at them.**

Good: IoU ≥ 0.95 and p95 ≤ 1.5 % of the width in every photograph, under 1 % on the long lenses; trains 2 cm. Under 0.5 % the hand that drew the mask is no better.

- **Camera or shape?** Off all round by the same shift or scale: the camera; solve it again (§4). The same Supra with the same masks scored 0.890 with old cameras and 0.939 with new ones. The whole upper outline off by the same few centimetres: the ride height (`--lift`).
- The gate never changes anything and never makes a mask. Run it before and after, and put both tables into the commit message.

Where things stand (12-27, from the files in git): Supra mean IoU 0.939, p95 0.94 % (n07) and 0.89 % (n06), its November masks being wrong in places; Type 10 0.864, Type 16 0.875, Leopard 2A5 0.920, M1A2 0.911, T-14 0.898 (p95 of the Type 10: 40 cm).
The F-15C has no masks in git, the other cars, motorcycles and trains have no cameras this gate could use.

## 11. Pack and test

```
cp frontend/public/models/cars/<id>.glb $FIT_HOME/<id>/before.glb          # the packer writes over the game's file
cd frontend && BLENDER=/opt/blender/blender ../tools/gate/run.sh cpu node tools/blender-models.cjs <trains|cars|bikes|tanks|jets|traffic|props|creatures|nature> <id>
```

`RAW=<raw.glb>` packs a file you built yourself (`<id>.py -- --out x.glb --parts <folder>` builds a car out of finished parts). `--render` does not work for cars and motorcycles. The packer thins the mesh (paint: 0.35 mm, 1.2° of normal): **judge the packed file**, not the built one.

```
$PY $F/gate.py <id>;  $PY $F/soft.py <id> packed.jpg front34 rear34 side high --mode zebra      # once more, on the packed file
$PY $F/arch.py <id>                                                    # room over the wheels → ARCH in render/rideClearance.ts
cd frontend
node tools/crumples.cjs public/models/cars/<id>.glb                    # creases in the paint, with their places
bun tools/car-mirrors.ts <out folder> <id>                         # the world as stripes in paint and glass
bun run test --maxWorkers=4 src/game/render/{carModels,tailpipes,paintFinish,rideClearance,rearOptics}.test.ts
```

(motorcycles `bikeModels`; tanks `TankModel`; jets `JetModel`, `F15Model`, `parkedJets`; trains `trainInterior`, `trainDelivery`; the town's traffic `trafficModels`)

- Budgets: a car 200,000 triangles and 3 MB, a motorcycle 180,000 and 3 MB, a tank 120,000, textures 2048 px.
- What the game reads by name stays (`docs/ASSETS.md`; `KIT.md` for the cars). Blender's `.001` breaks a name.
- Measured again after every change of a shell: exhaust outlets (`render/tailpipes.ts`, `mouths`), `ARCH`, rear lamps (`render/rearOptics.ts`), the town's copy of the vehicle (`npx tsx tools/traffic-models.ts <id>`, then `tools/traffic-wrap.ts`; E233 / E235: `tools/traffic-trains.ts`; F-15C: `tools/parked-jets.ts`), `npx tsx tools/vehicle-stats.ts <id>`.
- On the graphics card, in the game (`tools/gate/run.sh gpu …`, a preview build of your own on a port of your own): `tools/car-sheet.cjs <id> <out.jpg>` (`MODELS=before@<file.glb>,now`), `car-flicker.cjs` (dots and broken lines on the move, also with the upscaler), `paint-drawn.cjs`, `thumbs.cjs`, `car-look.cjs` (branch real/all). Without `URL=` they take port 4173, which may be another agent's build.
- Night at quality high and ultra, and rain, early: what leans down is black there.
- Then the sheet: before | after | photograph, same direction, same angle of view. What a stranger names first within two seconds is the next thing to mend. **A new or changed hero goes into the game only after the owner has seen its sheet.** Sheets with a photograph on them stay out of git.

## 12. The older tools, what was left out, what is lost

| Older tool | now |
| --- | --- |
| `tanks/fitdata/tools/gate.py` | replaced by `gate.py`: the same IoU, from the packed file, both directions, no `--dump` needed |
| `tanks/fitdata/tools/gv.py` | replaced by `photos.py tile` |
| `tanks/fitdata/tools/mask.py` | do not use: its masks are seeded by the model |
| `tanks/fitdata/tools/handmask.py` | **still the one** for a mask from hints instead of a whole polygon |
| `tanks/fitdata/tools/ba.py` | **still the one for a tank whose turret or gun is turned**: it solves both angles per photograph, `ba.py` here does not. `gate.py` and `cmp.py` read its result (`fit/ba.json`). A tank's hull lines can be solved here |
| `jets/fitdata/tools/*` | the F-15's own planform, cameras and gate, kept for it. A new aircraft starts here |
| `fitdata/l0/tools/*` | `fit.py`, `lampscore.py`, `measure.py`, `sheet.py`: the L0's own shape table; `mkmask.py`, `sil.py` replaced by `mask.py`, `gate.py` for anything new |

**Carried from the working folders of December** (then under other names): `ba curv joint icp`; `fetch exif contact tile` → `photos.py`; `soft zeb hitsoft`, the town's `raw ras` → `soft.py`; `cmp lineover crop3d` → `cmp.py`; `planar unwrap` → `lay.py`; `section leanprof` → `section.py`;
`linespkl loops_plot gapall` → `lines.py`; `circle rimfit` → `circle.py`; `mkc` → `parts.py`; `dump.cjs` → `glb.cjs`; `insp` → `soft.py --hit`, `--check`; `arch.mts` → `arch.py`; `cargate2` → `gate.py`; `poke wrongway`.

**Left out:** scripts that edited one car once; one-car probes of a single feature; the motorcycles' own camera solver (it knew one bike's points; its one general idea, a free steering angle, is not here: solve the steered fork as its own subject or drop its points);
`night.py`, `nightprobe`, `glbsheet.sh` and `gamelook` (the game's own tools do it: `car-look.cjs`, `car-sheet.cjs`); `wheelcmp.py`, `bodymesh.py` (needed a file that is gone); `ras.py`'s turned front wheels.

**Lost:** `build3_supra.py` with `gn2.py`, which fitted all of a surface's tables to lines and outlines at once (today: by hand, §6); the solver that spanned the U9's and the SU7's skins between their lines (`skin.npz`): smooth the grid itself or draw the body anew the Supra's way;
the solved cameras of the other cars and of the motorcycles: their photographs are listed in `ref/list.json`, their clicks are gone.

**Not here:** a turret's or a fork's angle in `ba.py` / `joint.py`; a free principal point (a cropped photograph: its middle is taken for the lens' axis; `K1` and a wide `F0` take up part of it; for the Cybertruck it had to be solved); fitting a surface by itself; figures in changing poses.
