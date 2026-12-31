# Asset ledger

Every asset in the game is listed here with its source, licence and modifications.

## Environment constraint
At the start the cloud network policy blocked the free asset hosts, so the first assets were generated
procedurally in code (original work of this project, same licence as the code). The owner later allowed some
domains: `ambientcg.com` downloads work, and since 12-25 Poly Haven's too (`api.polyhaven.com`, files from
`dl.polyhaven.org`; before that the file host was blocked). Both are CC0. Photo textures have a procedural fallback.

| Asset | Where | Source / method | Licence | Notes |
|---|---|---|---|---|
| Car bodies, procedural fallback | `src/game/render/CarModel.ts` | Procedural lofted cross-sections | Project | Used only when a model file below is missing |
| Wheels, tyres, brakes | `CarModel.ts` | Lathe/extrude geometry | Project | |
| Number plates | `CarModel.ts` | Canvas-drawn, fictional "朧" region | Project | |
| Number plates of the cars and motorcycles, one each | `tools/blender/textures/plates/<id>.png`, drawn by `tools/blender/cars/plate_picture.py` | Own drawings: the figures as strokes, place, class number and kana in Noto Sans CJK (OFL), fictional "朧" region, invented numbers; a car's figures 80 × 40 mm on 330 × 165 mm, as published (<https://kuruma-news.jp/post/524317>), a motorcycle's 60 × 30 mm on 230 × 125 mm with a green line round it over 250 cm³ | Project | |
| Light inside the tail lenses (`textures/lamps/<id>.webp`: ten cars and bikes, 129 KB) | `tools/blender/cars/lens_glow.py` | Own drawing: what shines through each part of a lens (the bulb's image in every rib, diodes, reflector cups), painted on the lenses' own texture places | Project | |
| Terrain heightfields | `src/game/track/terrain.ts` | Noise + road-driven interpolation | Project | |
| Road, guardrails, walls, rock shed, bridge | `TrackScenery.ts`, `roadGeometry.ts` | Swept profiles along the centerline | Project | |
| Asphalt, concrete, lattice, ground textures (fallback) | `src/game/render/textures.ts` | Canvas noise generators | Project | Used when a photo texture below is missing |
| Road signs (chevrons, hairpin, speed, pass board) | `textures.ts` | Canvas-drawn, generic Japanese road-sign style | Project | Generic symbols only |
| Trees, bushes, rocks | `TrackScenery.ts` | Instanced procedural meshes | Project | |
| Sky, moon, stars, clouds, sea of clouds | `Environment.ts` | TSL node materials | Project | |
| City lights, traffic, ferris wheel | `Environment.ts` | Instanced sprites (`fx/SpritePool.ts`) | Project | |
| Engine / tyre / wind / UI sounds, menu pad | `src/game/audio/AudioEngine.ts` | WebAudio synthesis | Project | No samples |
| Fonts: Saira (variable), Zen Kaku Gothic New, Shippori Mincho | npm `@fontsource/*` | Google Fonts via Fontsource | SIL OFL 1.1 | Bundled, unmodified |
| Libraries | `frontend/package.json`, `backend/package.json` | three.js (MIT), React (MIT), Rapier (Apache-2.0), zustand (MIT), pusher-js (MIT), Hono (MIT), Prisma (Apache-2.0) | See packages | The texts of everything a browser gets go with the build as `/licenses.txt` (`frontend/build/licenses.ts` takes them from the packages; linked from the About screen) |
| Upscaler (WebGPU): FSR 3's upscaling | npm `@pmndrs/upscaler` 0.5.0 (exact version in `frontend/package.json`), used by `frontend/src/game/render/sceneUpscale.ts` | https://github.com/pmndrs/upscaler, by Dennis Smolek (Poimandres): the FSR 2 / 3 temporal upscaling pass graph and FSR 1's EASU / RCAS as raw WGSL compute passes for three.js' `WebGPURenderer`. No frame generation (the package leaves it out: browsers give no frame pacing). An independent implementation, not AMD's SDK: its EASU / RCAS shaders are ports of AMD's `ffx_fsr1.h`, the temporal path follows FidelityFX Super Resolution 2 / 3's architecture | MIT: © 2026 Dennis Smolek; the shaders derived from FidelityFX Super Resolution © 2021-2023 Advanced Micro Devices, Inc., MIT (both notices in `frontend/node_modules/@pmndrs/upscaler/LICENSE`) | Code dependency, unmodified; added 2026-11-12 at the owner's request. "FSR" and "FidelityFX" are AMD's names |
| Upscaler (WebGL 2 backend): FSR 1 | three.js `examples/jsm/tsl/display/FSR1Node.js` (`fsr1()`), unmodified | Part of three.js (EASU + RCAS after AMD's FidelityFX FSR 1) | MIT (three.js authors; AMD's FSR 1 is MIT) | |

## 3D model pipeline (glTF / GLB)
1. Every car is our own Blender model: a Python script per car (`tools/blender/cars/<id>.py`, headless
   Blender 5.2), fitted to photos (measuring only) with the data in `fitdata/<id>/`.
2. `node tools/blender-models.cjs cars [ids]` builds and optimises them with glTF-Transform (meshopt, WebP).
3. At runtime `loadCarTemplates()` loads `public/models/cars/<id>.glb`; if a file is missing or broken the
   procedural builder (`buildProceduralCar`) is used instead.

**Replacing a car with an artist-made model** — export a GLB that follows this contract:
- metres, +Z = forward, +Y = up, ground at y = 0, origin between the axles;
- a node `body` (pitch/roll is applied to it) and wheel pivots `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`
  placed at the wheel centres, each with a child `spin_*` holding the rotating parts;
- optional empties `anchor_headlight_0..n`, `anchor_taillight_0..n`, `headlight_target`;
- for each exhaust outlet, record bore centre, radius and axis in `render/tailpipes.ts` in the final shell's metres.
  The optimiser can remove anchor empties. Check the rims with `tailpipes.test.ts` and the flame with `REAR=1 node tools/optics.cjs`.
- material names `paint`, `accent`, `glass`, `trim`, `chrome`, `headlight`, `taillight`, `tire`, `rim`, `brake`
  (these are swapped for tweakable runtime materials: paint colour, light emission).

## Photo textures (CC0)
Downloaded from ambientCG (https://ambientcg.com, CC0 1.0 — no attribution required, credited here anyway) on
2026-10-30, 1K-JPG packages. Converted to WebP with ImageMagick; loaded by `render/surfaceTextures.ts`.

| File (`frontend/public/textures/`) | ambientCG asset | Map | Processing |
|---|---|---|---|
| `asphalt_albedo.webp` | Asphalt025C | Color | ×1.7 brightness (matches the lamp lightmap balance); tiled 2.7 m into the road canvas under the markings |
| `asphalt_normal.webp` | Asphalt025C | NormalGL | quality 90 |
| `asphalt_rough.webp` | Asphalt025C | Roughness | grey, remapped `0.8 + (v − 0.44) × 3`, 512 px |
| `ground_detail.webp` | Ground037 | Color | greyscale, remapped `0.78 + (v − 0.56) × 1.3` (multiplied with the terrain vertex colours) |
| `ground_normal.webp` | Ground037 | NormalGL | quality 90 |
| `rock_albedo.webp` / `rock_normal.webp` | Rock030 | Color / NormalGL | 512 px, colour ×1.35 |
| `concrete_albedo.webp` / `concrete_normal.webp` | Concrete034 | Color / NormalGL | 512 px, colour ×0.82; lattice frames and weathering are drawn on top |

### Layers of the ground and the roadside (2026-11-11)
For the layered materials of quality medium and up (`render/terrainMaterial.ts`, `render/roadMaterial.ts`,
`render/structureMaterials.ts`). ambientCG 1K-JPG packages (CC0 1.0), downloaded 2026-11-11 and built by
`node tools/surface-textures.cjs` (sharp) into `frontend/public/textures/terrain/{1024,512}/`: `<layer>_c.webp` =
Color with the Displacement map in alpha (from 96 to 255), `<layer>_n.webp` = NormalGL.

| Layer | ambientCG asset | Used for |
|---|---|---|
| `rock` | Rock030 | steep faces and cuttings (textured from the sides) |
| `floor` | Ground023 | the forest's floor |
| `moss` | Ground037 | gentle open ground of the mountain courses |
| `grass` | Grass004 | meadows, the land above the tree line, the autobahn's verges |
| `gravel` | Gravel040 | the verge along the road, towns |
| `shotcrete` | Concrete035 (Color and Displacement only) | sprayed slopes |
| `concrete` | Concrete034 | kerbs, gutters, copings, slope frames, rock shed, bridge, the autobahn's structures |

### The town's ground (2026-12-25)
For `city/streetFloor.ts` (Shinjuku at quality high and up, 512 px at high, 1024 px at ultra): one array of fifteen layers
in `frontend/public/textures/floors/{1024,512}/`, `<layer>_c.webp` = colour with the height in alpha, `<layer>_s.avif` = normal x and y,
roughness, occlusion; packed by `node tools/surface-arrays.cjs floors` from `tools/surfaces/floors.json` (which source, how
wide, brought to which mean colour). All sources CC0 1.0.

| Layer | Source | Used for |
|---|---|---|
| `worn`, `closed`, `fresh`, `tired` | ambientCG Asphalt031, Asphalt023L, Asphalt015, Asphalt022 | carriageways and car parks of four ages, closed cuts, rings round covers |
| `granite` | ambientCG Granite002A | kerb stones, slabs, forecourts |
| `cast`, `floated` | ambientCG Concrete047A, Concrete034 | gutters, kerbs, walls; yards round the houses |
| `paver` | Poly Haven [Granular Concrete](https://polyhaven.com/a/granular_concrete), Dario Barresi, Michael Jenkins | concrete paving blocks, tactile paving |
| `pebble` | Poly Haven [Gravel Concrete](https://polyhaven.com/a/gravel_concrete), Charlotte Baglioni, Dario Barresi | slabs with washed pebbles |
| `soil` | Poly Haven [Park Dirt](https://polyhaven.com/a/park_dirt), Christopher Melani | bare soil, trees' pits |
| `gravel` | Poly Haven [Gravel Ground 01](https://polyhaven.com/a/gravel_ground_01), Rob Tuytel | gravel, ballast |
| `lawn` | Poly Haven [Grass Ground](https://polyhaven.com/a/grass_ground), Charlotte Baglioni | grass |
| `creeper` | Poly Haven [Brown Mud Leaves 01](https://polyhaven.com/a/brown_mud_leaves_01), Rob Tuytel | planted ground, banks |
| `covers`, `masks` | own, drawn by `node tools/surfaces/floors-own.cjs` (no source images) | iron covers with invented patterns, gutter grates; cracks, chewing gum, stains, wear, fallen leaves |

Our own, drawn in code (no source images): `blockwall_c/n` (`tools/textures/block_wall.py`: 48 concrete blocks with a rough
face of 400 × 250 mm, laid as a herring-bone after a makers' drawing; how they lie: `render/blockWall.ts`; the weather on the walls, their weep holes and joints are drawn by `render/weatheredConcrete.ts`, before and
after in [the courses' sheet](visuals/courses/look-1.jpg)); by the same tool as the photo sets `shotcrete_n` (the sprayed concrete's lumps), `cracks` (fatigue cracks, their pieces, grit for the road's wear),
`roadmarks` (the same in wider cells: quality low's roads, the town's streets),
`terrain/macro.webp` (slow noises). `terrain/wiremesh.webp` (the rockfall net's cut-out up to v3.9.0)
is asked for by no code of v3.10.0; it stays for one version, for pages of v3.9.0 left open over the update (without it they draw the passes plain). Delete it with the next.
Edwards at quality ultra has two of its own, worked out from numbers alone (no source images; fetched for that course
only): `terrain/desert_ground.webp` (1024 px, 168 kB: cracked clay, desert pavement, blown sand; `frontend/tools/desert-ground.ts`)
and `terrain/desert_ranges.webp` (2048 px, 329 kB: the far ranges' normals and washes after running water has worn the
course's own land down; `frontend/tools/edwards-ranges.ts`, three to four minutes, to be run again after a change of that
land: a vitest compares the stamp); before and after in [the courses' sheet](visuals/courses/look-5.jpg).

### Photographed skies of the dawn and the night (2026-12-25)
Quality high and ultra lay a photograph of a sky over the courses and the town at dawn and by night (`render/skyPhoto.ts`; the rain's
is drawn). From Poly Haven (https://polyhaven.com, CC0 1.0, no attribution required), the "pure sky" 8k `.hdr` files, brought into
`frontend/public/textures/sky/` by `python3 frontend/tools/sky-photo.py` (upper half, 4096 x 1024, the sun in the middle column).

| File | Poly Haven asset | Author | Where |
|---|---|---|---|
| `cumulus.webp` (275 kB) | Kloppenheim 06 (Pure Sky) | Greg Zaal | Oboro, Tenrou, the autobahn, Shinjuku |
| `fleece.webp` (337 kB) | Evening Road 01 (Pure Sky) | Sergej Majboroda | Kirifuri |
| `cirrus.webp` (175 kB) | Rocky Ridge (Pure Sky) | Greg Zaal | Edwards |
| `moonlit-cumulus.webp` (365 kB) | Sunflowers (Pure Sky) | Sergej Majboroda, sky edits Jarod Guest | by night (a day's sky, darkened and tinted by the game): Oboro, Tenrou, the autobahn, Shinjuku |
| `moonlit-fleece.webp` (316 kB) | Kloofendal 38d Partly Cloudy (Pure Sky) | Greg Zaal, sky edits Jarod Guest | by night: Kirifuri, Edwards |
### Photographed grounds, bark and concrete of the courses (quality ultra, 2026-12-25)

One array of 26 pictures, `frontend/public/textures/nature/1024/<layer>_c.webp` (colour, height in alpha) and `_s.avif` (normal,
roughness, occlusion), built by `SIZES=1024 node tools/surface-arrays.cjs nature` from `tools/surfaces/nature.json`: scaled to
1,024 px, the slow stains divided out, some brought to a measured mean colour. 18 MB, fetched at quality ultra only
(`render/naturePhotos.ts`; an airfield fetches three of them). All sources are CC0 1.0; credited here all the same.

| Layer | Source | Wide | Used for |
|---|---|---|---|
| `asphalt` | ambientCG [Asphalt031](https://ambientcg.com/view?id=Asphalt031) | 1.7 m | the passes', the motorway's and the towns' common asphalt |
| `asphaltNew` | Poly Haven [asphalt_pit_lane](https://polyhaven.com/a/asphalt_pit_lane) (Dimitrios Savva) | 2 m | newer sections and repair patches |
| `asphaltOld` | Poly Haven [asphalt_02](https://polyhaven.com/a/asphalt_02) (Rob Tuytel) | 3 m | old sections with long cracks; Edwards' taxiways |
| `needles` | Poly Haven [forest_leaves_04](https://polyhaven.com/a/forest_leaves_04) (Rob Tuytel) | 1.5 m | woods' floors, the heap along the road's edge |
| `leaves` | Poly Haven [forest_leaves_03](https://polyhaven.com/a/forest_leaves_03) (Rob Tuytel, Dimitrios Savva) | 2.3 m | woods' floors, the heap along the road's edge |
| `mossFloor` | Poly Haven [forest_leaves_02](https://polyhaven.com/a/forest_leaves_02) (Rob Tuytel) | 3.001 m | damp woods |
| `twigs` | Poly Haven [forrest_ground_01](https://polyhaven.com/a/forrest_ground_01) (Rob Tuytel) | 2 m | open ground between shrubs |
| `bank` | Poly Haven [brown_mud_leaves_01](https://polyhaven.com/a/brown_mud_leaves_01) (Rob Tuytel) | 1.3 m | bare banks and cuts |
| `stony` | Poly Haven [rocks_ground_02](https://polyhaven.com/a/rocks_ground_02) (Rob Tuytel) | 2 m | the foot of slopes |
| `gravel` | Poly Haven [rocky_trail](https://polyhaven.com/a/rocky_trail) (Amal Kumar) | 2 m | shoulders, grit in the gutter |
| `grass` | ambientCG [Grass004](https://ambientcg.com/view?id=Grass004) | 2 m | turf |
| `rockMossy` | Poly Haven [mossy_rock](https://polyhaven.com/a/mossy_rock) (Rob Tuytel) | 3 m | mossy boulders and faces |
| `rock` | Poly Haven [rock_wall_02](https://polyhaven.com/a/rock_wall_02) (Rob Tuytel) | 2 m | boulders and faces |
| `strata` | Poly Haven [lichen_rock](https://polyhaven.com/a/lichen_rock) (Rico Cilliers) | 2 m | the caldera's beds |
| `crag` | Poly Haven [rock_face_03](https://polyhaven.com/a/rock_face_03) (Dario Barresi, Rico Cilliers) | 2.7 m | the caldera's crags |
| `farTurf` | Poly Haven [aerial_grass_rock](https://polyhaven.com/a/aerial_grass_rock) (Rob Tuytel) | 15 m | hillsides from 16–62 m on (light and dark only) |
| `farRocks` | Poly Haven [aerial_rocks_02](https://polyhaven.com/a/aerial_rocks_02) (Rob Tuytel) | 50 m | rock faces from there on (light and dark only) |
| `farCrags` | Poly Haven [aerial_rocks_04](https://polyhaven.com/a/aerial_rocks_04) (Rob Tuytel) | 80 m | the caldera's faces from there on (light and dark only) |
| `farCanopy`, `farCedar` | own: our own broadleaves and cedars seen from above (`tools/blender/nature/canopy.py`, Cycles; 2026-12-26) | see `tools/surfaces/nature.json` | wooded mountains where no single tree is drawn any more |
| `barkPine` | Poly Haven [pine_bark](https://polyhaven.com/a/pine_bark) (Dimitrios Savva) | 2 m | akamatsu, Fichte |
| `barkCedar` | Poly Haven [japanese_cedar_bark](https://polyhaven.com/a/japanese_cedar_bark) (Charlotte Baglioni) | 1 m | sugi, hinoki |
| `barkBeech` | Poly Haven [chinese_hackberry_bark](https://polyhaven.com/a/chinese_hackberry_bark) (Charlotte Baglioni) | 1.8 m | buna |
| `cast` | Poly Haven [concrete_wall_006](https://polyhaven.com/a/concrete_wall_006) (Dario Barresi, Charlotte Baglioni) | 2 m | beams, copings, kerbs, channels, structures |
| `sprayed` | Poly Haven [rough_concrete](https://polyhaven.com/a/rough_concrete) (Dimitrios Savva) | 1.23 m | sprayed walls (吹付) |
| `slab` | Poly Haven [granular_concrete](https://polyhaven.com/a/granular_concrete) (Michael Jenkins, Dario Barresi) | 2.4 m | Edwards' runway and apron |

## Car models (all our own since 2026-11-10; Sketchfab models before)
Since 2026-11-10 every car is our own Blender model (table below); no third-party car model is left in the game.
History: the owner first asked to replace the cars with Sketchfab models for a private game played by friends and family. The car
names and designs are trademarks / designs of their manufacturers (private, non-commercial use decided by the
owner). Attribution below is required by the licences and is also shown in the garage under each car.
In cloud sessions the Sketchfab search API answers but downloads and images (`media.sketchfab.com`) are blocked, so
the owner downloads the glTF zips and attaches them (attachments up to ~20 MB have worked). On the owner's PC the
owner puts the zips into `~/Downloads` (2026-11-02).

| Game id | Model | Author | Source | Licence | Status |
|---|---|---|---|---|---|
| `shiden` | Mazda RX-7 (GF-FD3S, series 8 of 1998-12 to 2002, Type RS) | **own** (Blender, `tools/blender/cars/shiden.py` and its parts, `docs/CAR_REMODEL.md`) | — | own | **in game** since 2026-12-25 (v3.8.0; made 2026-12-25; 173 k triangles, 2.5 MB). Dimensions: the maker's figures (4,285 × 1,760 × 1,230 mm, wheelbase 2,425, tracks 1,460 / 1,460). Shape measured on eleven photos (`r01`, `r03`, `r15`, `r18`, `r19`, `r20`, `s08`, `s11`–`s14` from Commons, CC0, CC BY 2.0, CC BY-SA 4.0; the s-photos show a Spirit R Type A: the same body, front bumper and rear wing), the cabin after `i01` (CC0); all in `fitdata/shiden/ref/list.json`) through cameras solved for them; no photo is in the repository, emblem, tyre and caliper lettering are invented |
| `s15` | Nissan Silvia spec-R (S15, standard bumpers, no rear wing) | **own** (Blender, `tools/blender/cars/s15.py` and its parts, `docs/CAR_REMODEL.md`) | — | own | **in game** since 2026-12-25 (v3.8.0; made 2026-12-24; 165 k triangles, 2.4 MB; the flanks, the arches' feet and the bumpers' corners set again the same day after the photos from above: `docs/visuals/cars/night-s15.jpg`). Dimensions: the maker's figures (4,445 × 1,695 × 1,285 mm, wheelbase 2,525, tracks 1,480 / 1,470). Shape measured on eleven Commons photos (`r09`, `r10`, `r14`, `r15`, `r22`, `r23`, `r30`, `r33`, `r41`, `r43`, `r48` of `fitdata/s15/ref/list.json`) through cameras solved for them; no photo is in the repository, tyre lettering is invented, the scripts on the lid and the flank are our own strokes |
| `raijin` | Subaru Impreza WRX STI (GDB-C, model year 2003, high rear wing) | **own** (Blender, `tools/blender/cars/raijin.py` and its parts, `docs/CAR_REMODEL.md`) | — | own | **in game** since 2026-12-25 (v3.8.0; made 2026-12-25; 191 k triangles, 2.7 MB). Dimensions: the maker's figures (4,415 × 1,740 × 1,425 mm, wheelbase 2,525, tracks 1,485 / 1,480). Shape measured on ten photos (`r03`, `r09`, `r10`, `n043`, `n163`, `n305`, `n350`, `n355` from Commons, public domain, CC BY 2.0, CC BY-SA 2.0 / 4.0; `o130`, `o131` from Flickr, CC BY-ND 2.0; all in `fitdata/raijin/ref/list.json`) through cameras solved for them; no photo is in the repository, tyre and caliper lettering is invented |
| `r34` | Nissan Skyline GT-R (BNR34, V-Spec II look) | **own** (Blender, `tools/blender/cars/r34.py` and its parts, `docs/CAR_REMODEL.md`) | — | own | **in game** since 2026-12-25 (v3.8.0; made 2026-12-24; 182 k triangles, 2.6 MB). Dimensions: Nissan Heritage Collection (4,600 × 1,785 × 1,360 mm, wheelbase 2,665, tracks 1,480 / 1,490). Shape measured on the Commons photos of `fitdata/r34/ref/list.json` through cameras solved for them; no photo is in the repository, tyre and caliper lettering is invented |
| `cybertruck` | Tesla Cybertruck (Foundation Series, 2024) | **own** (Blender, `tools/blender/cars/cybertruck.py` and its parts `cybertruck_surface.py`, `cybertruck_panels.py`, `cybertruck_fittings.py`, `cybertruck_running.py`, `cybertruck_cabin.py`; `docs/CAR_REMODEL.md`) | — | own | **in game** since 2026-12-25 (v3.8.0; made 2026-12-25; 80 k triangles, 1.4 MB; sheet `docs/visuals/cars/remodel-cybertruck.jpg`). Dimensions: the maker's figures (5,683 × 2,027 × 1,791 mm, the width over the black flares; wheelbase 3,635). Shape: planes, their corners solved from eight photographs at once, each with its own lens, crop and ride height: 2024 Tesla Cybertruck Foundation Series IMG 0629 (Alexander-93, CC BY-SA 4.0), Tesla Cybertruck 005 (Kidfly182, CC BY 4.0), front left and rear left at Greenwich (Mr.choppers, CC BY-SA 3.0), Tesla Cybertruck - 03 (Oleg Yunakov, CC BY-SA 4.0), No gassy - November 2024 (Missvain, CC0), Tesla Cybertruck (53639053419) (rulenumberone2, CC BY 2.0), a side view at AUTO ATHINA 2024 (Mpelas199, CC0); joints, lamps, wheels and tail measured on these and on IMG 0576, 0620, 0622, 0634–0642 (Alexander-93, CC BY-SA 4.0), 2024 Tesla Cybertruck (21314) (Calreyn88, CC BY-SA 4.0); details looked at on Tesla Store Athens and AUTO ATHINA 2024, front, tyre and interior views (Mpelas199, CC0), StockholmCyber… (Ulkl, public domain), Tesla Cybertruck Wheel With Goodyear Tire (TaurusEmerald, CC BY-SA 4.0), Cyberbeast Satin Stealth Black front and rear (Ethan Llamas, CC BY-SA 4.0). No photo is in the repository; the number plate is invented, no maker's words are on the car or its tyres |
| `u9` | Yangwang U9 (carbon rear wing) | **own** (Blender, `tools/blender/cars/u9.py` and its parts `u9_surface.py`, `u9_panels.py`, `u9_fittings.py`, `u9_tail.py`, `u9_running.py`, `u9_cabin.py`, `meshkit.py`; `docs/CAR_REMODEL.md`) | — | own | **in game** since 2026-12-25 (v3.8.0; made 2026-12-25; 173 k triangles, 2.5 MB; sheet `docs/visuals/cars/remodel-u9.jpg`). Dimensions: the maker's figures (4,966 × 2,029 × 1,295 mm, wheelbase 2,900). Shape: the lines of eleven Commons photographs solved at once with their cameras into `fitdata/u9/skin.npz` and `lines.json`: Yangwang U9 003 and 004 (JustAnotherCarDesigner, CC0), 007 (Zoerides, CC0), JMS 2025 front and rear (TTTNIS, CC0), 2024 Yangwang U9 (30643), (94012), (36660) (Calreyn88, CC BY-SA 4.0), front view 02 and side view (Andra Febrian, CC BY 3.0), EMS 2024 P1032027 (MB-one, CC BY-SA 4.0); details looked at in twelve more of the same Commons category. No photo is in the repository; the number plate is invented |
| `su7` | Xiaomi SU7 Max (2024) | **own** (Blender, `tools/blender/cars/su7.py` and its parts `su7_surface.py`, `su7_panels.py`, `su7_fittings.py`, `su7_tail.py`, `su7_running.py`, `su7_cabin.py`, `meshkit.py`; `docs/CAR_REMODEL.md`) | — | own | **in game** since 2026-12-25 (v3.8.0; made 2026-12-25; 128 k triangles, 2.0 MB; sheet `docs/visuals/cars/remodel-su7.jpg`). Dimensions: the maker's figures (4,997 × 1,963 × 1,440 mm, wheelbase 3,000). Shape: the lines of the Commons photographs Moscow, Xiaomi SU7 max, Aug 2025 01, 05, 06, 08 and 15 (Retired electrician, CC0) solved at once with their cameras into `fitdata/su7/skin.npz` and `lines.json`; details looked at on Xiaomi SU7 Max 001–006 (JustAnotherCarDesigner, CC0), 007 (Wikisympathisant, CC0), Xiaomi Su7 in three colours (Liuxingy, CC BY-SA 4.0), Interior of Xiaomi SU7 Max and rear (Shwangtianyuan, CC BY-SA 4.0). No photo is in the repository; the number plate is invented |
| `supra` | Toyota Supra RZ (JZA80, late, factory wing) | **own** (Blender, `tools/blender/cars/supra.py` and its parts, `docs/CAR_REMODEL.md`) | — | own | **in game** since 2026-12-25 (v3.8.0; made 2026-12-25; 185 k triangles, 2.5 MB). Dimensions: the maker's figures (4,520 × 1,810 × 1,275 mm, wheelbase 2,550, rear track 1,525, tyres 235/45 R 17 in front). Shape measured on eight Commons photos (`n01`, `n05`, `n06`, `n07`, `n14`, `n15` of `fitdata/supra/photos.json`, `r11`, `r12` of `fitdata/supra/ref/list.json`) through cameras solved for them; no photo is in the repository, tyre lettering is invented |
| `hayate` | Toyota Sprinter Trueno 3-door GT-APEX (AE86, the late version of 1985–87) | **own** (Blender, `tools/blender/cars/hayate.py` and its parts, `docs/CAR_REMODEL.md`) | — | own | **in game** since 2026-12-25 (v3.8.0; made 2026-12-25; 142 k triangles, 2.1 MB). Dimensions: the maker's figures (4,205 × 1,625 × 1,335 mm, wheelbase 2,400: https://www.toyota-global.com/company/history_of_toyota/75years/vehicle_lineage/car/id60009032/). Shape measured on twelve Commons photos (`03`, `04`, `09`, `10` of `fitdata/hayate/ref/list.json`, `05`–`08`, `10`, `11`, `13`, `18` of `fitdata/hayate/cand/list.json`: CC0, CC BY 4.0, CC BY-SA 4.0) through cameras solved for them; no photo is in the repository, tyre lettering is invented |

### 2026-12-21　既存の自作車9台の改修と交通車

v3.6.0 の9台（2026年11月のモデルの改修版）は、v3.8.0（2026-12-25）で上表の作り直したモデルに置き換えた。前のモデルとスクリプトは git の履歴にある。
`public/models/traffic/*.glb` はこれらの走行モデルの軽量版。塗り分け、灯具、滑らかな法線と輪郭を残し、車体内部などを整理した。
元の GLB を更新したら `cd frontend && npx tsx tools/traffic-models.ts <id>` でその車の交通用モデルも更新し、`npx tsx tools/traffic-models.ts --check` で照合する。

灯火の分け方を確認した資料は以下。掲載写真は観察と寸法の見当を付けるためだけに使った。これらのサイトの画像は配布物に含めない。

- SU7 の弧の位置灯と制動灯は [車灯研究院によるレンズの分解](https://www.eefocus.com/article/1751989.html)、U9 の中央の制動灯は [後面の紹介](https://auto.ifeng.com/c/8XMrq4d1tIV) を参照。
- SU7 の後退灯は [新出行の駐車映像](https://m.xchuxing.com/video/8344) の1分25秒〜1分38秒でギアと白い点灯の同期を確認。[快科技のMax創始版](https://news.mydrivers.com/1/975/975295.htm) と [易車のMaxの灯具](https://photo.yiche.com/photo/show_10628_11635685/) から左右の内側の窓を割り出した。寸法と内部の断面は推定。Blenderで自作した形状のみ使用。
- Cybertruck の点灯区間は [量産車の試乗記](https://www.evshift.com/273698/2024-tesla-cybertruck-review-this-is-just-plain-cool/) を参照。[発表前の試験車](https://www.thedrive.com/news/even-the-tesla-cybertrucks-brake-lights-dont-make-sense) には点灯パターンの違いがある。
- 同車の後退灯は [メーカーの整備資料](https://service.tesla.com/docs/Cybertruck/ServiceManual/en-us/GUID-4D8BC614-1684-4E8E-9F0D-D6842026AA22.html) のレンズ形状と [採寸用の後面写真 p120](https://commons.wikimedia.org/wiki/File:No_gassy_-_November_2024_-_Sarah_Stierch.jpg) による。左右の透明部分をプレートとの比で推定した。仕切りの細部と発光量は描画上の近似。

Notes on the replaced Sketchfab models (none is in the game any more):

AE86 notes: chosen over the other delivered candidate, "Toyota Trueno AE86 (Initial D)" by Flamestroke
(https://sketchfab.com/3d-models/40c0a445f8fa42568c7ecf208b6d97bd, 157 k tris at 1/10 scale; delivered, not used),
and the first link (Martin Trafas, 71.7 MB, never delivered). Changes for the game: the anime tie-ins are taken
out — the tofu-shop door decal is dropped and the number plates (the film car's registration) are blank white —,
the yellow rear lens no longer glows, and the pop-up headlamps, modelled raised, are cut out at import into hinged
pods (`CarImportConfig.popUps`) that fold flush into the bonnet by day and rise and light up at night. The model's
bonnet is the black carbon look of the original upload.

Replaced and not used: the first R34 (@tangwang920) and Supra ("Versus 2F2F", Ddiaz Design, CC BY-NC-SA) files used
a commercial racing game's internal naming for meshes, materials and textures (`…SkylineGTRR34F2_1999…`,
`FnF_SupraMKIVF2_1994…`, "3DWheel Front L"), which suggests they were extracted from that game. The owner then
supplied the two models above instead.

Supra notes: a modified show car (Varis body kit, Chargespeed wheels, wing); its part and material names
(`esta80_*`, `sdd_*`) look like a car-mod author's naming, not a commercial game's, and the uploader licenses it
CC BY 4.0. Changes made for the game (the licence allows adaptation): the purple self-lit rims and exhaust tips
turned dark gunmetal, the red self-lit strips in the front bumper/headlamps turned off or made part of the white
headlamps, front indicators amber, tyre tread decimated (25 k → ~6 k triangles per axle), hidden duplicate interior
parts and invisible helper meshes dropped.

Processing (the import tools `import-cars.cjs`, `car-import.json` and `render/carImport.ts` were removed on 2026-11-10 once every car was our own): the glTF was
loaded with three.js in a headless browser, oriented to +Z forward (front detected from the headlamp parts), scaled
so the wheelbase matches the physics spec, ground at y = 0; wheel parts (merged meshes split by corner) become
`wheel_*`/`spin_*` pivots (calipers steer but do not spin) and are fitted to the physics wheel radius; paint /
glass / headlamp / taillamp materials are renamed to the game's swap names (paint colour selectable in the
garage, brake lights, headlights); hidden engine-bay parts of the S15 are dropped; optional per-part `restyle`
(colour / emissive / metalness / roughness) and error-bounded `reduce` (decimation of dense untextured parts such
as tyre tread). Then glTF-Transform `optimize`
(simplify where needed, WebP textures ≤ 1024 px — 512 px for the S15 —, meshopt; palette merge off so the
material names survive). The resulting GLBs are adaptations under the same licences.

## Scenery models (own, Blender)
Since 2026-11-03 every scenery model is our own: built from numbers by Python scripts in Blender 5.2 LTS
(`tools/blender/props/<id>.py`, headless) and optimised by `node tools/blender-models.cjs props`
(meshopt, WebP) into `frontend/public/models/props/*.glb`; size, facing and origin are set in `PROPS`
(`src/game/render/props.ts`), placement in `TrackScenery.ts`. The original props fall back to procedural shapes when
they fail to load. No third-party geometry or textures. Dimensions from public figures and photos (used for measuring
only). Street light, wind turbine (rotor turns), curve mirror, vending machines (below), torii, stone lantern, bus stop,
traffic cone.
The drinks machines of the passes (2026-12-30; `vending_plan.py` = the measures and their sources, `paint_vending.py` = the
pictures, `vending_machine.py` = the build; set into the game by `render/vendingMachines.ts`): three machines of invented makers
(夜霧珈琲, 山彦茶, 朧サイダー) with invented drinks, one model of 27,450 triangles, two atlases (`vending_body`; `vending_lit`: what the
case's light strips light, worked out with Cycles) and the pane. Outer size from a maker's published sheet, the places of the parts
measured on photographs from Wikimedia Commons; no photograph and nothing drawn after a real label is in them.
Quality low loads `vending_machine.lite.glb` instead: the same shape, its pictures at half the side, 914 kB for 2,094 kB
(`tools/lite-props.cjs` writes it, `blender-models.cjs props vending_machine` calls that by itself, `--check` compares the two).
Re-modelled 2026-11-12 (all thirteen, the AUTOBAHN's five included): real construction (footings, base plates and
anchor bolts, brackets, hinges, gutters, wedges, window reveals) and used surfaces. The surfaces are made in the
scripts too: `prop_bake.py` describes each material as a procedural node graph (paint, galvanised steel, concrete,
timber, granite, clay tiles… with dirt, rain runs, rust, moss, worn edges driven by baked occlusion and edge masks)
and bakes them with Cycles into one atlas per model (base colour, occlusion / roughness / metalness, normal, glow),
so every prop is one material = one draw call. What is written on them (price tags, timetable, the shrine's name
board, number plates, warning signs) is painted by `paint.py` / `paint_autobahn.py` with PIL and the system's Noto
Sans / Serif CJK fonts (invented names and numbers, no brands). No third-party geometry, textures or photos.

Kirifuri Lakeside, 2026-12-20, v3.6.0. The owner reviewed and approved the [house and village](visuals/kirifuri/01-town.jpg),
[two hotel signs and entrances](visuals/kirifuri/02-hotels.jpg) and [both utility poles and cables](visuals/kirifuri/03-poles.jpg)
before placement. The names and dimensions are fictional. The four models and their textures were built locally,
with our scripts in `tools/blender/props` and Blender 5.2.3. The pictures linked here are model sheets.
The running game draws the scene in 3D. No generated backgrounds or third-party models are involved.

| GLB stem | Bytes | Triangles per placement | Use |
|---|---:|---:|---|
| `town_house_a` | 225,664 | 2,638 | Six houses, individually tinted walls and lit rooms |
| `town_hotel` | 407,280 | 13,896 or 14,010 | Shared shell with one sign and entrance per hotel |
| `utility_pole` | 318,256 | 4,968 | Three standard concrete poles |
| `utility_pole_transformer` | 449,360 | 9,800 | Three fitted poles including the local connections |

The plain pole also carries the power line along Oboro's and Kirifuri's roads at quality ultra (`render/passPower.ts`): the
model for the ten nearest poles, a plain shape of 92 triangles for all of them.

Rebuild in `frontend` with `node tools/blender-models.cjs props town_house_a,town_hotel,utility_pole,utility_pole_transformer`.
`town_kit.py`, `paint_town.py` and `town_strip.py` provide shared details and lettering. The glow texture's alpha
channel encodes room IDs. The hotel reflection texture is projected from the geometry in memory. All the suspended
spans and house connections are generated in `townWires.ts`. Both pole types use the same attachment points. If
both files fail, their wires are left out too. The four files are requested only for Kirifuri (the plain pole for Oboro too, at quality ultra).

What stands in the village's yards and beside its hotel (2026-12-26: sheds, oil tanks, fences, washing poles, roofs for cars, kitchen gardens, the hotel's
water and gas tanks, duct and outdoor units) is generated in `render/villageYards.ts`, without a texture.

The roadside's modules (2026-11-11; `tools/blender/roadside/<id>.py` → `node tools/blender-models.cjs roadside`
→ `frontend/public/models/roadside/*.glb`, laid along the road by `render/roadside.ts`): guardrail span (W-beam, splice,
post), the same span run into by a car (`guardrail_dent`), its end terminal, delineator, gutter grating, rockfall fence bay and its end post (`rockfall_fence_end`). Own geometry,
no textures; dimensions from the published standard sections (used for measuring only; the guardrail, 2026-12-30: Gr-C-4E after Aomori
prefecture's standard drawing VIII-0101, its joints on the posts, laid with small differences from post to post; the rockfall fence, 2026-12-30: type RF-7 after Tokyo Rope's catalogue
https://www.tokyorope.co.jp/product/catalog/pdf/rakuseki_s.pdf, its ropes drawn by the game as lit ribbons, `render/wireMaterial.ts`). `render/tougeStructures.ts` (v3.4.0, cut down to what such a road
really has in v3.4.1, 2026-12-03) adds, procedurally with a 1024×1024 canvas sign atlas: the start/finish gates, the
summit's vending shelter, one LED road information board, the rock sheds' name plates (扁額) and pier boards, the
bridges' posts (親柱) with name plates in kanji and kana, Tenrou's crosswind sock; zero external fetches. Oboro's
roadside shrine has a small procedural hokora behind its torii (`TrackScenery.ts`).
The AUTOBAHN course (2026-11-06) adds a sign gantry, an emergency phone, a village house, a farmhouse and a church;
`render/autobahnStructures.ts` (v3.4.0, cut down in v3.4.1) adds the start/finish gantries' floodlights and the exit's
countdown posts (StVO Zeichen 450, canvas-drawn). Its sign atlas `textures/autobahn_signs.webp` is painted procedurally by `tools/blender/props/paint_autobahn.py` (invented
place names, no real road signs copied). Its noise-wall, anti-glare and fence textures are generated in code
(`render/autobahnTextures.ts`). Course art `img/courses/autobahn.webp`: generated (see "Generated by Claude" below; an in-game screenshot until 2026-11-11).
エドワーズの砂漠、滑走路と誘導路、標示、格納庫、管制塔、駐機場、消防署、給油所、監視所、滑走路灯、低木は自作の生成コード
（`render/airbaseGround.ts`、`airbasePavement.ts`、`airbaseScenery.ts`、`airbaseStructures.ts` ほか）で作る。
v3.6.0 の消防車3台、給油車2台、先導車1台、牽引車4台、移動電源車9台は、[確認済みの5車種](visuals/edwards/01-service.jpg)を使う。
`tools/blender/props/airfield_service.py` と `service_{rescue,tanker,escort,ground}.py` で造形と遮蔽の計算を行う。
`cd frontend && node tools/blender-models.cjs props airfield_service` で5種を `models/props/airfield_service.glb` にまとめる。
58,536三角形、535,804バイト。色、遮蔽、粗さ、金属度を頂点に持たせ、画像の配信はない。
`airfieldService.ts` が車種別に組み、`airfieldParking.ts` の配置と車軸位置を舗装の接地影と共用する。
低画質、ファイル取得失敗、待ち時間の上限で未取得の車種には生成コードの簡略形状を使う。

Course art `img/courses/edwards.webp`: an in-game
picture of our own build (the F-15J lifting off the lakebed at dawn, WebGPU, 1600×900 WebP q86; taken again with the
real model on 2026-11-19: the take-off stepped by hand, frame 18 of `CAR=f15j SPEED=75 EVERY=20 RAISE=0.25`). Thumbnails `img/vehicles/{f15j,f15c,su47}.webp`: `COURSE=edwards node tools/thumbs.cjs`.
The fighters' sound is synthesised (`audio/jet.ts`), no recordings.
The F-15 (2026-11-18, rebuilt 2026-11-26 for PC ultra-detail: `models/jets/f15j.glb` 47 k tris, `f15j-dj.glb` 51 k, `f15c.glb` 46 k, `f15c-d.glb` 51 k; 1.2 MB each since their pictures are 2048 px, 2026-12-03) is our own Blender model, one airframe for the four: `tools/blender/jets/f15.py` (assembly,
`--id`, `--variant`), `f15_shape.py` (the geometry: stations in metres aft of the nose), `f15_paint.py` +
`jet_atlas.py` (everything on its surface, painted by the script into one 2048 px atlas: camouflage, panel lines,
Camloc/Dzus rivets, intake bleed holes, radome lightning diverters, stressed-skin oil-canning normals, M61A1 gun soot,
titanium heat-bluing, stencils, markings, steady lamps as an emissive map, 32-ray AO, 60-seg scalloped nozzles, HUD & ACES II details), `f15_scene.py` (check renders). Built with
`BLENDER=<bin> node tools/blender-models.cjs jets`. The shape follows the published dimensions (19.43 m long, 13.05 m
span, 5.63 m high, tailplane span 8.61 m, wheel track 2.75 m, wheelbase 5.42 m) and three photographs from Wikimedia
Commons that were measured only and are not in the repository (side, head-on, planform from below; their authors and
licences in `tools/blender/jets/fitdata/f15c/ref/list.json`, the solved cameras in `fitdata/f15c/cams.json`). The
markings are drawn by the script in its own stroke letters: national insignia (hinomaru; star and bar), invented
numbers (62-8999 / 999 and 62-8100 / 100; TG 96-500 and 96-510), an invented fin band "NOCTURNE" and the game's own
fin badge (a moon over a pass); no unit's emblem is copied. The pilot, the seats and the cockpit are part of the
model. The nine parked aircraft use the same F-15C on the same grade as the apron.
`npx tsx tools/parked-jets.ts` bakes the F-15C model into `models/jets/parked.glb` (0.57 MB) with a 2 cm tolerance.
Rebuild it after changing that fighter. A test checks the source stamp. Low quality uses procedural stand-ins.

The **Su-47** (`models/jets/su47.glb`, 2026-11-18, rebuilt 2026-11-26 for PC ultra-detail) is our own model: `tools/blender/jets/su47.py` + `su47_shape.py`
(the airframe in numbers), `su47_skin.py` (skins, the atlas), `su47_paint.py` (the textures), `su47_parts.py` (gear,
cockpit, pilot, fittings), `su47_scene.py` (check renders); built by `BLENDER=<bin> node tools/blender-models.cjs jets su47`.
No outside model, no traced drawing and no photo fit: there were no reference pictures in the repository, so it is
built from the published dimensions (22.6 m long, 16.7 m span, 6.4 m high, 56 m² of wing) and the layout as it is
known; sweeps, sections and the tail's proportions are our own estimates. Its three textures (base colour, occlusion /
roughness / metalness, normal: one 2048 px atlas for the whole aircraft, panel lines, hatches, rivets, oil-canning,
titanium heat-bluing and numerals painted with numpy) are generated by the script, with 32-ray AO and 80-seg scalloped
nozzles. The markings are invented (a white chevron and "01"; no national insignia). 53,108 triangles, 15 draw calls, 0.7 MB.

### Tank models (own, Blender; open since 2026-11-20 v2.8.0, rebuilt 2026-11-26 v3.0.0 for PC ultra-detail)

Rebuilt 2026-11-26 across all 5 vehicles with 2048×2048 armor atlases (4096 px until 2026-12-03), 1024 px track PBR (chamfered pads, sipes, grousers, hex bolts, mud/dust), TIG/MIG rippled weld beads, 6-sided hex bolts, RHA micro-grain + anti-slip CARC deck grit, convex edge-wear chipping, exhaust/muzzle soot, 28-ray sky AO, and higher-segment wheels/sprockets/barrels (`type10.glb` 49 k tris / 2.4 MB, `type16.glb` 59 k / 1.3 MB, `leopard2a5.glb` 63 k / 2.4 MB, `m1a2.glb` 65 k / 2.7 MB, `t14.glb` 54 k / 2.4 MB).

The tanks' numbers and unit marks are pictures of our own (`tools/blender/textures/tanks/*.png`, drawn by `tools/blender/tanks/mark_pictures.py`:
invented numbers, no real unit's badge); faded paint, rain runs, dust and mud are painted into the atlas by `tank_atlas.py` (`weather`).

The **10式戦車** (`models/tanks/type10.glb`, 2026-11-19) is our own model on the shared tank kit: `tools/blender/tanks/tank_kit.py`
(running gear: road wheels, sprocket, idler, return rollers, the track as one band along its path with UV V = distance;
skirts, hull / turret / gun helpers, roof fittings, export to the `TankModel.ts` contract), `tank_atlas.py` (one atlas
painted by the script: our own two-tone band pattern in the JGSDF manner (one warped band field over hull, skirts,
turret and gun, traced from no vehicle), panel lines, weathering; the tracks' own small texture),
`tank_scene.py` (check renders, `--sheet`), and `type10.py` (every station in one dict `T`). Built with
`BLENDER=<bin> node tools/blender-models.cjs tanks type10`. Written by the modeller gpt-6.2-astra (via Mistral Vibe),
driven and checked by Claude. Shape from the published figures (9.42 m over the gun, 3.24 m wide, 2.30 m high, five
road wheels a side) and six photographs from Wikimedia Commons (CC0, Los688), measured only and not in the repository
(`tools/blender/tanks/fitdata/type10/ref/list.json`; cameras solved from points read off them, `fitdata/type10/fit/ba.json`;
masks drawn by hand hints, `handmask.json`; the gate `fitdata/tools/gate.py`). No markings but the camouflage: no
registration number, no unit emblem. 40,296 triangles, 10 draw calls in the game (the wheels of both sides are one skinned mesh), 1.27 MB.

The **16式機動戦闘車** (`models/tanks/type16.glb`, 2026-11-19) is our own model: `tools/blender/tanks/type16.py`
(assembly, rig checks) + `type16_shape.py` (hull, turret, gun, fittings in numbers), `type16_wheels.py` (one tyre / rim
mesh for the eight stations), `type16_paint.py` (the atlas on the shared `tank_atlas.py` scheme with the JGSDF pair of the 10式, green #435349 / brown #645A48: two-tone
camouflage laid out as photographed, seams, bolts, dust), `type16_scene.py` (check renders); built by
`BLENDER=<bin> node tools/blender-models.cjs tanks type16`. Written by GPT-6.2 (astra, through Mistral Vibe) on our
measurements; fitted to six Wikimedia Commons photos through solved cameras (measuring only, never committed; the fit
in `tools/blender/tanks/fitdata/type16/`: annotations, cameras, masks; mean IoU 0.877, outline p95 19.6 cm).
Markings invented (00-0000 numbers, no unit marks, no tyre brand). 54,100 triangles, 8 draw calls in the game (the eight
wheels one skinned mesh: `mergeSpins` in `TankModel.ts`), 0.93 MB.

The **Leopard 2A5** (`models/tanks/leopard2a5.glb`, 2026-11-20) is our own model of the Bundeswehr build on the shared tank kit (`tank_kit.py`,
`tank_atlas.py`, `tank_scene.py`, as for the 10式) with its own scripts: `leopard2a5.py` (assembly, pose check, contract),
`leopard2a5_shape.py` (every station in one dict), `leopard2a5_parts.py` (hull, the arrowhead add-on armour, turret,
bustle basket, sight heads, dischargers, lamps, track guides) and `leopard2a5_paint.py` (one 2048 px atlas painted by
the script: our own three-tone NATO pattern (bronze green, leather brown, tar black) as one warped field, traced from no
vehicle; panel lines, light weathering; the national cross and an invented turret number, 241; no unit marks). Built with
`BLENDER=<bin> node tools/blender-models.cjs tanks leopard2a5`. Written by the modeller gpt-6.2-astra (via Mistral
Vibe), driven and checked by Claude. Shape from the published figures (3.76 m wide, 3.03 m to the PERI top, seven road
wheels a side, 120 mm L/44) and nineteen photographs from Wikimedia Commons (CC BY, CC BY-SA, CC0, public domain;
authors in `tools/blender/tanks/fitdata/leopard2a5/ref/list.json`), measured only and not in the repository; four of
them carry the fit (cameras solved from points read off them, `fitdata/leopard2a5/fit/ba.json`; masks from hand hints
only, `handmask.json`; the gate `fitdata/tools/gate.py`: mean IoU 0.920). 52,282 triangles, 10 draw calls in the
game, 1.45 MB.

The **M1A2 SEPv3** (`models/tanks/m1a2.glb`, 2026-11-20) is our own model on the shared tank kit (`tools/blender/tanks/tank_kit.py`,
`tank_atlas.py`, `tank_scene.py`) with `m1a2.py`, `m1a2_shape.py` (every station in one dict `ST`) and `m1a2_parts.py`
(the Abrams' own parts: wheel discs, skirts with heavier front sections and hangers, guarded lamps, louvred deck doors,
the turbine's exhaust, the bustle rack, the loader's gun shield, roof fittings). Built with
`BLENDER=<bin> node tools/blender-models.cjs tanks m1a2`. Written by the modeller gpt-6.2-astra (via Mistral Vibe),
driven and checked by Claude. Shape from the published figures (9.77 m over the gun, 7.93 m hull, 3.66 m wide, seven
road wheels a side) and five public-domain U.S. Army photographs of SEPv3s from Wikimedia Commons, measured only and
not in the repository (`tools/blender/tanks/fitdata/m1a2/ref/list.json`; cameras solved from points read off them,
`fitdata/m1a2/fit/ba.json`; masks drawn by hand hints, `handmask.json`). The SEPv3's under-armour auxiliary power unit
grille (left rear deck) and thicker cheek armour are on it; no Trophy (none of the photos shows it). One CARC tan painted
by the script, light dust; no unit markings, bumper numbers or registration numbers. 54,322 triangles, 10 draw calls in
the game, 1.48 MB.

The **T-14 Armata** (`models/tanks/t14.glb`, 2026-11-19) is our own model: `tools/blender/tanks/t14.py` (assembly, the gun's places, the budget and
clearance checks), `t14_shape.py` (the stations in metres, game frame), `t14_parts.py` (the faceted turret shroud, the
gun's own barrel profile, slat cage, framed inserts, road arms), on the shared tank kit (`tank_kit.py`: running gear,
tracks, hatches, periscopes; `tank_atlas.py`: one 2048 px painted atlas). Built by `BLENDER=<bin> node
tools/blender-models.cjs tanks t14`. The configuration is the Victory Day parade vehicles of 2015–2019 (and their
Alabino rehearsals, Army-2018), one olive green, no unit markings or parade numbers. The shape is measured on
photographs from Wikimedia Commons that are not in the repository (29 looked at; their authors and licences in
`tools/blender/tanks/fitdata/t14/ref/list.json`): a bundle adjustment solves the cameras of seven of them from points
read off the photos (`fitdata/t14/annot.json` → `fit/ba.json`, scale from the published 8,732 mm hull and 10.8 m over
the gun), and the model's outline is compared with hand-drawn outlines of six (`fitdata/t14/maskcfg.json`,
`masks/*.png`; IoU / p95 per photo by `fitdata/tools/gate.py`: mean IoU 0.898). The gun's places measured there
changed the tank's `dims` (`docs/TANK_FIGURES.md`). The modeller was gpt-6.2-astra (via Mistral Vibe) on a Claude
driver's measurements; the paint was set against the photos with the model rendered through their solved cameras.
39,714 triangles, 10 draw calls, 1.2 MB. Thumbnail `img/vehicles/t14.webp` (`node
tools/thumbs.cjs t14` on a `VITE_TANKS=1` build).

### Vegetation and rocks (own, Blender; 2026-11-11)
Trees, bushes, undergrowth and rocks are our own too: Python scripts in `tools/blender/nature/` grow each
plant from a recipe (`nature_kit.py`), model its twigs needle by needle and leaf by leaf (`twigs.py`), make its bark
from noise (`barks.py`) and bake everything with Cycles: the twigs into sprites (colour, normal, a thickness mask in
the normal map's alpha), a whole bough wearing those sprites into bough sprites, and the finished tree from eight
sides into an impostor atlas (colour + normal). `node tools/blender-models.cjs nature [ids]` builds
`frontend/public/models/nature/<id>.glb` (every level of detail a node, the textures as WebP, meshopt) and
`<id>.lite.glb` for the medium quality (no lod0, textures at half size). No third-party geometry, textures or scans;
the species' proportions are from botanical descriptions and photographs used for looking only.

| id | what | on |
|---|---|---|
| `sugi` | Japanese cedar (杉) | the three passes |
| `hinoki` | hinoki cypress (檜) | the three passes |
| `buna` | beech (ブナ; stands for the European beech on the autobahn); near stem with roots, eyes and dead stubs by `timber.py` since 2026-12-30 | all courses |
| `akamatsu` | Japanese red pine (赤松) | the three passes |
| `fichte` | Norway spruce | autobahn |
| `birke` | silver birch | autobahn |
| `yabu` | an evergreen thicket shrub | all courses |
| `sasa` | bamboo grass (笹) | the three passes (thickets and undergrowth) |
| `kuzu` | creepers: kudzu (葛) over the passes' cuttings, as bramble under the motorway's trees (quality ultra) | all but Edwards |
| `zoki` | a coppice of hornbeam, oak and maple (雑木) that leans out of the bank over the road (quality high and ultra; 2026-12-26; 3–6 stems from one old stool by `timber.py` since 2026-12-30) | the three passes |
| `shida` | fern | the three passes |
| `kusa` | grass tufts | all courses |
| `susuki` | pampas grass / tall weeds | all courses |
| `iwa` | four boulders (`iwa.py`: the shape, its three levels and its octahedral colour / normal map all come from one function; no bake) | the three passes |
| `icho`, `keyaki`, `suzukake`, `sakura`, `kusu`, `shirakashi` | the street trees of Tokyo in summer leaf, pruned as beside a road: ginkgo (イチョウ), zelkova (ケヤキ), plane (プラタナス), cherry (ソメイヨシノ), camphor (クスノキ), evergreen oak (シラカシ); sheets: `docs/visuals/city-trees/` | Shinjuku: its streets, and since 2026-12-26 its parks, groves and yards (`city/parkGreen.ts`) |
| `tsutsuji` | clipped azalea (ツツジ) of the planting strips: tufts laid in the shears' cut, level top, upright sides (12-30) | Shinjuku |

The old procedural cedar (`treeGeometry`, `makeFoliageTexture`) and the bush / rock lumps (with the ambientCG
`rock_albedo` / `rock_normal` above) remain for the low quality only.

The Sketchfab models used before (KloWorks, Glowbox 3D, guru2fifa, ditovirnantio, Sahir Virmani, Jamie McFarlane,
Mikail Karaca; CC BY 4.0) and their import tool were removed.

## Shinjuku, the town of the free mode (2026-12-24)

**Data** (`frontend/public/city/shinjuku/`, made by `frontend/tools/city/`; what is taken from which source and how it
is worked: `docs/SHINJUKU.md` §1 and §2). Numbers only: outlines, heights, kinds, places, names of streets, stations
and junctions. No model, texture or photograph of any survey is in the game.

| What | Source | Licence | What it asks for, and where the game does it |
|---|---|---|---|
| Buildings, road surfaces, bridges | 国土交通省 PLATEAU 3D都市モデル 新宿区 (2025年度), and 33 squares of the wards around it by the public catalogue (`api.plateauview.mlit.go.jp`) | PDL 1.0 (公共データ利用規約) | source and "加工して作成": the free mode's map, the About screen |
| Streets, lanes, signals, crossings, rails, names | OpenStreetMap contributors | ODbL 1.0 | "© OpenStreetMap contributors" in the same places; **the files under `public/city/` are a database derived from it and stay under the ODbL** |
| Heights of the ground | 国土地理院 標高タイル (DEM5A, DEM5B) | 国土地理院コンテンツ利用規約 | source and "加工して作成", same places |
| Measures of single buildings, bridges, kerbs, lines and signs (in the code, not in the files here; each place's record: `docs/realism/`) | 東京都デジタルツイン実現プロジェクト 区部点群データ (2024年度) | CC BY 4.0 | source, licence and "加工して作成": the same places and every photograph of the town (`CLOUD_CREDIT`) |

The [planting boundaries](../frontend/src/game/city/plantEdges.json) are a small extract of this same city
database under ODbL 1.0. [plant-edges.ts](../frontend/tools/city/plant-edges.ts) selects PLATEAU building
outlines crossing a 512 m sheet boundary where shrubs or grass would meet a wall. It converts their coordinates
to centimetres from the receiving tile. The selection also reflects the street, park and height data
above. The file carries the same source credit as the map and About screen. [Rebuild and checks](realism/plant-footprints.md).

**Pictures** (`frontend/public/textures/city/`, each also at half its size, `-1k`; all own work, invented names, no brands)

| File | Shows | Made by |
|---|---|---|
| `signs.webp` | shop fronts', projecting and roof signs; the traffic signs after 道路標識令 | `tools/city/signs.cjs` (drawn in a browser's canvas) |
| `names.webp` | 128 tenants' plates; 49 more fascias (`tools/city/signs/again.js`); what the three station squares have to read: names, exits, bus and taxi boards, a map without any map's data (`station.js`) | same |
| `more.webp` | 40 more fascias (letting agents, clinics, blank ones among them), 32 more projecting signs | same |
| `print.webp` | what is stuck and hung on a front: posters, menus and wax dishes in their cases, a door's cloths, stickers, notices, film; the plates on poles; the faces of the drink machines | same, with 12 dishes of our own (Blender, Cycles: `tools/blender/city/dishes.py`) and the shelves of bottles and cans behind a machine's window (`tools/blender/city/drinks.py`) |
| `side.webp` | small square signs, panels that cover a storey, paper lanterns, the cloths on lamp posts | same, same dishes |
| `glass.webp` | what the businesses upstairs have on their windows: printed film, cut letters, frosted bands, sheets of flats to let; the alpha says how much of the pane is covered | same (`tools/city/signs/glass.js`), same dishes |
| `public/city/shops/*` | 16 shops and 8 halls with baked lighting, customers, staff and two window displays per shop, on WebGPU ultra. `rooms.bin.gz` describes the faces. `goods.webp` and `prints.webp` are 2048². The surface layers are in `surfaces.webp`, `surfaces-2.webp` and `people.webp` in that order (16 + 5 + 12 layers of 512²). | Own Blender models lit in Cycles by `tools/blender/city/shop_models.py` and packed by `shop_pack.py`. The people come from the town. `tools/city/room-people.ts` poses them and `room_people.py` paints them. |
| `big.webp` | the avenues' big boards: 16 for roofs, 8 as tall as two storeys, 2 bands along a front, 8 square ones; every firm and drink invented | same (`tools/city/signs/big.js`), same dishes, two with the game's own course pictures (`public/img/courses`) |
| `boards.webp` | the guide signs and junction plates from the city's index, and the ten lane arrows at 青梅街道ガード drawn by hand | `tools/city/boards.cjs` |
| `rooms.webp`, `rooms-1k.webp` | 16 shops, 8 offices, 16 homes, 8 halls and 32 window displays with alpha. Rows of 208 or 128 pixels, respectively. | Own Blender models rendered in Cycles by `tools/blender/city/interiors.py`, with the people above. [Contact sheet](visuals/city/rooms.jpg) and [views through windows](visuals/city/rooms-oblique.jpg). |
| `rooms-upper.webp` | 8 offices and 16 homes for ultra, in four rows of 352 pixels. | The same interiors at 28 samples. `rooms_pack.py` uses the full renders and skips this sheet if any source is too small. |
| `leaves.webp` | the hedges' leaves | `tools/city/leaves.cjs` |
| `visions.webp` | the great screens' six films (two with a picture of our own courses, one of our own town, one with a dish of `dishes.py`) and the words on 歌舞伎町's gates | `tools/city/visions.cjs` |
| `../terrain/{512,1024}/street_c.webp` | the town's asphalt | `tools/city/street-texture.cjs` from `asphalt_albedo.webp` (ambientCG Asphalt025C, CC0) with its slow stains divided out |

**What its houses are clad with** (`frontend/public/textures/walls/{1024,512,256}/<name>_c.webp`, `_s.avif` and `walls.json`; ultra /
high / medium and low; packed by `frontend/tools/surface-arrays.cjs walls` from the list `frontend/tools/surfaces/walls.json`; slow
stains taken out, colours laid over by the game). Photographs from Poly Haven (https://polyhaven.com, CC0 1.0), fetched 2026-12-25:

| Layer | Poly Haven asset | Used for |
|---|---|---|
| `brick` | `exterior_wall_cladding_02` | brick siding |
| `border` | `rectangular_facade_tiles` | slim tiles on end |
| `lap` | `exterior_wall_cladding_03` | lap siding |
| `wave` | `corrugated_iron_03` | corrugated iron |
| `cast` | `concrete_wall_008` | fair-faced concrete |
| `plain` | `concrete_wall_009` | painted concrete, a house's footing |
| `wood` | `japanese_wooden_wall` | dark boards |
| `granite` | `granite_tile_03` | stone on ground floors |
| `slab` | `concrete_tile_facade` | combed slabs |

Own work, drawn by `frontend/tools/surfaces/walls.py` (numpy; the pictures it writes are not in the repository): `mosaic` (glazed
tiles 45 × 95 mm), `longs` (60 × 227 mm), `spray` and `stucco` (sprayed mortar), `rib` (folded steel sheet), `grime` (not a picture
but numbers: where rain has run, cracks, clouds, spots).

**Its picture** `frontend/public/img/courses/shinjuku.webp` (About, the list of courses): an in-game picture of our own
build of 2026-12-31 (v3.10.0), the R34 on 靖国通り before セントラルロード's two posts in the rain (quality ultra, WebGPU, 1920×1080 →
1600×900 WebP q84). To take it again: `game.spy` from (−766.6, 713.6), 0.55 m above the ground, to (−763.9, 690), 4.3 m;
the car at (−763.7, 706.8), heading 3.42; the shared clock held at 1798100180 for the traffic.

**What sticks out of the town's houses** (`frontend/public/models/city/`, quality ultra on WebGPU only)

| File | What | Made by |
|---|---|---|
| `relief.bin` | 80 parts in two or three levels, 4 to 900 triangles each: air conditioners' units and their pipes, balconies' rails and boards, downpipes, gutters, hoods, meters, stairs, tanks, tiles, laundry, kitchens' ducts, gas bottles, hoses, cable bundles and their coils and sleeves ... No maker's name on anything | own shapes by script: `tools/blender/city/relief.py` (kit `relief_kit.py`) |
| `relief.webp`, `relief-n.webp` | their colour, and their normals / roughness / metal / openness to the sky: baked from the same scripts' fine models and own procedural materials | same, then `tools/city/relief-pictures.cjs` |
| `stains.webp` | what rain, rust and soot leave on the walls, and what years do to them (cracks, mended places, algae, the glue of bills): 4 x 3 cells | `tools/city/relief-pictures.cjs`: the runs of water and rust from ambientCG `Leaking001`, `Leaking003`, `Leaking005` (opacity masks of the 1K-PNG sets, https://ambientcg.com, CC0 1.0, downloaded 2026-12-25), tinted and faded by own numbers; the other cells own noise |

**The town's traffic and trains** (`frontend/public/models/traffic/`; baked from the game's own models, nothing from
outside)

| File | What | Made by |
|---|---|---|
| `<id>.glb` | the nine road cars, thinned out (the cars parked at 霧降, and the town's traffic when its switch `cityfleet` is off) | `tools/traffic-models.ts` |
| `wrap.bin`, `wrap.webp` | the same cars for the distance: one box of squares for all, a picture each | `tools/traffic-wrap.ts` |
| `trains.bin`, `trains.webp`, `trains-skin.webp` | the trains of 山手線, 埼京線, 中央線快速 and 総武線各駅停車, a few thousand triangles a car, one picture for all | `tools/traffic-trains.ts` |
| `fleet.bin`, `fleet.webp` | the town's own vehicles and the motorway's: a tall taxi, an older one, saloon, kei car, kei van, hatchback, small SUV, people carrier, delivery van, scooter with its rider, 2 t truck, refuse lorry, route bus, and an articulated lorry; two levels each, with a cabin, seats and people behind real panes; own designs, no maker's badge; firms, routes and plates invented. One picture for all: letters, displays, plates, the lamps' insides, drawn by script | `tools/blender/fleet/<id>.py` (kit `fleet_kit.py`, `fleet_parts.py`, `fleet_people.py`, `fleet_atlas.py`), packed by `tools/traffic-fleet.ts` |
| `town.bin`, `town.webp` | the same fourteen for the distance | `tools/traffic-wrap.ts town` |
| `commuter.bin`, `commuter.webp`, `commuter-skin.webp` | the private line's train: a leading car of 4,661 triangles and a middle car of 4,448, one texture; a plain steel body with one band after no maker's, 各停 on its displays | `tools/blender/traffic/commuter.py` |

Each file knows the stamp of the models it was made from; a vitest fails when a model changed without it.

**The town's people** (`frontend/public/models/people/`; own work: no scan, no recorded movement, no body or face of
anybody else's, no brand and nothing written on their clothes; made in Python without Blender:
`tools/blender/people/requirements.txt`; the threads of the cloth are the one thing from photographs)

| File | What | Built by |
| --- | --- | --- |
| `people.bin` | the shapes (eighteen heads, hair, clothes, shoes, bags, glasses, masks, telephones) at four levels, the bones' matrices of the gaits and poses, where each shape's square lies in the pictures | `tools/blender/people/people.py`: bodies and heads built after the published means of Japanese adults (AIST body dimensions 1991-92, head dimensions 2001, size survey 2004-06), clothes cut from flat patterns, sewn and settled on them by a cloth solver of our own (`people_cut.py`, `people_solve.py`), heads modelled as soft solids from proportions (`people_head.py`; nobody's face), hair laid as four hundred strips a cut (`people_groom.py`, `people_hair.py`), a gait worked out from the textbooks' joint angles of normal walking (Winter; Perry) with the standing foot held to the ground |
| `cloth.webp`, `dye.webp` (2048 × 2032 each) | folds, seams and hollows; where the second and third colour go, light and dark of the cloth and the skin, where hair ends | same, then `tools/people-atlas.cjs` |
| `weave.avif` | threads of cotton, knitwear, denim, wool, the grain of leather (slopes and light and dark), pores | `tools/people-weave.cjs` from ambientCG (CC0 1.0, https://ambientcg.com) Fabric036, Fabric018, Fabric069, Fabric030, Leather037 (1K-JPG, downloaded 2026-12-26); the pores are worked out in the script |

Umbrellas are drawn in code (`src/game/city/people/PeopleView.ts`). Sheets: `docs/visuals/city/people-*.jpg`.

The town's sound is synthesised while it plays (`src/game/audio/city.ts`): no recording, no file.

**The loose things of the streets** (`frontend/public/models/things/`; pictures `docs/visuals/city/things-sheet.jpg`,
`things-streets.jpg`; all own work, invented names, no brands)

| File | What | Made by |
|---|---|---|
| `things.glb` | 39 kinds (bicycles, scooters, boards, banners, plants, crates, goods before the shops, roll cages, stools and tables, refuse, cones, poles, umbrella stands …), three levels of detail each, 1.18 MB | own Blender models: `tools/blender/things/`, built by `tools/blender-models.cjs things` |
| `things.webp`, `things-n.webp` | the one picture all of them share: colour (2048²); slopes, roughness and metal (1024²) | `tools/city/things-atlas.cjs` (drawn in a browser's canvas; the lit stands show the signs of `signs.webp`) |

Their knocks are worked out by the game (`src/game/city/things/knocks.ts`): no recording, no file. How such streets look
was seen on Wikimedia Commons (186 photographs, looked at only; nothing of them is in the repository or in a picture):

| Category there | Looked at | Licences of those |
|---|---|---|
| Shinjuku Golden Gai | 26 | CC BY 2.0 |
| Bicycles in Tokyo | 26 | CC BY 2.0 / 3.0 / 4.0, CC BY-SA 3.0 |
| Alleys in Tokyo | 26 | CC BY 2.0 / 3.0, CC BY-SA 2.0 / 3.0 / 4.0, CC0 |
| Beer crates in Japan | 12 | CC BY 2.0, CC BY-SA 2.0 / 3.0 / 4.0, public domain |
| Potted plants in Japan | 12 | CC BY 3.0, CC BY-SA 2.0 / 3.0 / 4.0, CC0 |
| Traffic cones in Japan | 12 | CC BY 2.0 / 4.0, CC BY-SA 2.0 / 4.0, CC0 |
| Umbrella stands in Japan | 12 | CC BY 2.0 / 3.0 / 4.0, CC BY-SA 2.0 / 4.0, CC0 |
| Delineators in Japan | 12 | CC BY-SA 3.0 / 4.0 |
| Kagurazaka | 12 | CC BY 2.0 / 4.0, CC BY-SA 2.0 / 4.0, CC0, public domain |
| Ōkubo, Tokyo | 12 | CC BY 2.0, CC BY-SA 3.0 / 4.0, public domain |
| Night in Shinjuku | 12 | CC BY 2.0 / 4.0, CC BY-SA 2.0 / 4.0, public domain |
| Signs in Shinjuku | 12 | CC BY-SA 2.0 / 4.0, CC0, public domain |

Sizes and weights come from standards and dealers' tables, named kind by kind in the header of `things/kinds.ts`.

The fonts these pictures were drawn with, all SIL OFL 1.1, from npm `@fontsource/*`, used for drawing only (no font
file of these is shipped beyond the two the interface has anyway): Zen Kaku Gothic New, Shippori Mincho, Dela Gothic
One, Reggae One, Potta One, Yusei Magic, Kaisei Decol, Yuji Syuku, Mochiy Pop One, Zen Antique, M PLUS Rounded 1c,
RocknRoll One; for the signs, the plates and the print since 12-26 also BIZ UDPGothic, Noto Sans JP, Noto Serif JP, Yuji Boku,
Zen Maru Gothic, Kaisei Tokumin, DotGothic16, Oswald, Barlow Condensed.

## Instruments and touch controls (own drawings, 2026-12-24)

Every vehicle's cluster and its touch controls are drawn in code (`frontend/src/ui/hud/meters/`: SVG, a few canvases):
no photograph, no picture file, no maker's mark or typeface. Photographs and handbooks were only looked at to place the
figures and the needles' angles; which source each one follows, and what is estimated or invented, is in
`docs/METERS.md`. Sheets: `docs/visuals/meters-*.jpg`.

## Owner-supplied generated assets
Generated by the owner with ChatGPT (images), Gemini (video) and Suno (music, see below) from the prompts in
`docs/ASSET_REQUESTS.md`, and delivered through the chat on 2026-10-30. The owner checks those services' terms
for commercial use.

| File (`frontend/public/`) | Source | Processing | Used in |
|---|---|---|---|
| `video/loading_loop.mp4`, `video/loading_poster.webp` | Gemini | ping-pong loop to 20 s, audio removed, H.264 CRF 30; poster frame | boot / loading screen, dimmed |
| `img/rivals/oboro-{rookie,ace,legend}.webp` | ChatGPT | 768×1152 WebP with alpha | rival cards, battle HUD |
| `img/keyart.webp`, `img/og.jpg` | ChatGPT | 1600 px WebP; 1200×630 crop for social cards | course card / loading art, `og:image` |
| `img/rivals/tenrou-{rookie,ace,legend}.webp` | ChatGPT (batch 2) | 1024×1536 PNG with alpha → 768×1152 WebP (q85, alpha q90) | 天狼スカイライン rival cards, battle HUD |
| `img/rivals/kirifuri-rookie.webp` | ChatGPT (batch 2, re-sent) | 1024×1536 PNG with alpha → 768×1152 WebP (q85, alpha q90) | 霧降湖 rival card (椎名 ほのか), battle HUD |
| `img/rivals/kirifuri-ace.webp` | ChatGPT (batch 2, re-sent) | same processing | 霧降湖 rival card (九条 迅), battle HUD |
| `img/rivals/kirifuri-legend.webp` | ChatGPT (batch 2, re-sent) | same processing | 霧降湖 rival card (霧姫), battle HUD |
| `img/courses/kirifuri.webp` | ChatGPT (batch 2, re-sent) | 1672×941 PNG → 1600×900 WebP q84 | 霧降湖 course card, loading screen |
| `img/courses/tenrou.webp` | ChatGPT (batch 2) | 1536×1024 WebP q84 | 天狼 course card, loading screen |
| `img/rivals/edwards-{rookie,ace,legend}.webp` | the owner's image generator (batch 4, 2026-12-03; prompts in `ASSET_REQUESTS.md` 第 4 弾) | 1024×1536 WebP with alpha → 768×1152 WebP (q85, alpha q90, alpha stretched 254 → 255) | エドワーズ rival cards (ノーラ・ヘイズ, デイル・マッケンジー, ベールクト), battle HUD |
| `audio/bgm_race_edwards.mp3` | the owner (batch 4, 2026-12-03; prompt in `ASSET_REQUESTS.md` 第 4 弾) | MP3 192 kbps 44.1 kHz → gain −2.2 dB to −15.4 LUFS (true peak −2.4 dBFS), MP3 160 kbps CBR 48 kHz; 174 s, measured 150 bpm; loop 39.45–141.99 s (64 bars, likeness 0.64, crossfade 2 s, `tools/music-loop.cjs`) | エドワーズ time attack / online, night (the autobahn's track until then) |
| `audio/bgm_race_autobahn.mp3` | the owner (batch 4, 2026-12-03, a remake of the Gemini track of 11-11; prompt in `ASSET_REQUESTS.md` 第 4 弾) | MP3 192 kbps 44.1 kHz → gain −2.1 dB to −15.4 LUFS (true peak −2.3 dBFS), MP3 160 kbps CBR 48 kHz; 172 s, measured 150 bpm; loop 63.9–140.8 s (48 bars, likeness 0.79) | アウトバーン time attack / online, night |

### Films of a run for the course select (own footage, 2026-11-12)
`frontend/public/video/courses/<course id>.mp4` (+ `.jpg` still, `.json` track of the car's progress): the game
itself, recorded frame by frame on the GPU with `tools/course-clip.cjs` (the AI driver in the hayate, chase view,
no HUD; 30 pictures a second of game time) and encoded with `tools/course-clip-encode.sh` (1280×720, H.264 CRF 34,
no sound, 6–19 MB each). Nothing third-party in them. oboro-downhill night, kirifuri-lakeside dawn, tenrou-skyline
night, autobahn dawn, edwards dawn; all five recorded again on 2026-12-31 (v3.10.0). To be made again after a change of a course's design or of the look.

### Generated by Claude through the owner's browser (ChatGPT for images, Gemini for music / video)
The owner's instruction of 2026-11-11: generate assets freely, images with ChatGPT, both services opened in the
browser. Prompts follow `docs/ASSET_REQUESTS.md`'s common style; an existing portrait is attached as the style reference.

| File (`frontend/public/`) | Source | Processing | Used in |
|---|---|---|---|
| ~~`audio/bgm_race_autobahn.mp3`~~ | Gemini (3.8 Flash, 2026-11-11) | replaced on 2026-12-03 by the owner's remake (above, batch 4) | – |
| `img/courses/autobahn.webp` | ChatGPT, 2026-11-11 (style reference: `courses/tenrou`) | 1536×1024 PNG → WebP q84 | アウトバーン course card, loading screen |
| `img/rivals/autobahn-{rookie,ace,legend}.webp` | ChatGPT, 2026-11-11 (style reference: `kirifuri-ace`) | 1024×1536 PNG with alpha → 768×1152 WebP (q85, alpha q90, alpha stretched 254 → 255) | アウトバーン rival cards (早瀬 ユリア, 神崎 ルカ, ファルケ), battle HUD |

### Train models (joke entries; own, Blender; rebuilt 2026-11-26 v3.0.0)
Rebuilt 2026-11-26 across all 14 GLBs with 4096 px WebP textures (`palette: false`), auto-synthesized tangent-space normal maps & urethane clearcoat on body panels (`body_n1000.py`), shared industrial PBR normals + combined 3-car & rail-plane ray-traced sky-occlusion vertex AO (`train_kit.py` `finalize_train()`, 0.60 floor preserving night saloon window glow), and doubled L0 maglev nose/body loft smoothness (`l0_body.py`: 91 k tris). Every train is our own model since 2026-11-04 (the Sketchfab trains — E231 by own.guest, 銀座線1000 by
ditovirnantio, N700 by Layo, 117 and 京成3300 — and their import tool were removed). Built from numbers by Python
scripts in Blender 5.2 LTS (headless): one assembly script per train (`tools/blender/<id>.py`) with its part
modules (`tools/blender/parts/<id>_*.py`: body, bogies, roof gear, underfloor, couplers), shared helpers
(`train_kit.py`, the Keikyu's part modules) and a texture painter (`<id>_textures.py` → `tools/blender/textures/<id>/`:
numpy / PIL, Noto Sans CJK for the LED displays and car numbers, no photo pixels). `node tools/blender-models.cjs
trains [ids]` builds and optimises `frontend/public/models/trains/<id>.glb` and each line variant
(`--variant <name>` → `<id>-<name>.glb`: the same train painted and signed for another line). Dimensions and layout
from public figures (Japanese Wikipedia) and photos, used for measuring only; no drawings. Company marks and service
logos (JR mark, KEIKYU logotype, TOBU mark, the TOBU URBAN PARK LINE wordmark, the Hayabusa and H5 logos) are drawn by our scripts as shapes, never cut from photos
(owner's choice, 2026-11-04; to be removed if a rights holder objects). The displays show the line's name, not a station.

In v3.6.0 the production build splits each family with repeated geometry into one shared file and its line
variants (`frontend/build/train-files.ts`). The 25 source GLBs are still the inputs. A line gets all its original
binary data back before glTF decoding. The build writes the common files alongside the lines in `models/trains/`.

Remodelled 2026-12-28…30 from solved photographs (the photographs are only measured and looked at, never stored; what was measured, the errors
left and how to check again: `tools/blender/fitdata/{e233,e235,keikyu,jr-face,tobu-early-face,tobu-face,l0,roofs}/README.md`): the cabs of all
commuter trains have real panes with a desk, bulkhead and door behind them, coolers with pierced sheets, gangways and jumper cables, the 80000's and
90000's faces of 20.47 m cars, the L0's nose and front bogie. 157,000–216,000 triangles and 3.2–4.0 MB a train (the E5 / H5 unchanged). After a
change of a cab: `TrainInfo.lamps` in `vehicle/trains.ts` follows the model (`trainLamps.test.ts` measures it), and the lines that run in Shinjuku
are baked again (`bun tools/traffic-trains.ts`, 90 s).

Night windows share `textures/train-interior.webp` (512 × 1024, 37,446 bytes). Run
`python3 tools/blender/train_interior.py` at the root with Pillow and NumPy. The script draws original commuter and
high-speed wall panels, seats, handrails and straps, with no photo input. The two seating plans are representative.
The doors and rows follow measurements from the Blender scripts for each car. The shader in `trainInterior.ts`
projects the panels in each car's own frame and supplies the ceiling, floor, strip lights and partitions.

| Train | Lines (model files) |
|---|---|
| JR東日本 209系 (`jr209`) | 房総色 2100番台 (`jr209.glb`), 南武線 2200番台 (`jr209-nambu.glb`) |
| E231系 (`e231`) | 武蔵野線 (`e231.glb`), 中央・総武緩行線 (`e231-sobu.glb`), 常磐線快速 (`e231-joban.glb`), 地下鉄東西線直通 800番台 (`e231-tozai.glb`), 上野東京ライン 近郊型1000番台 (`e231-kinkou.glb`) |
| E233系 (`e233`) | 中央線快速 0番台 (`e233.glb`), 京浜東北線 1000番台 (`e233-keihin.glb`), 京葉線 5000番台 (`e233-keiyo.glb`), 埼京線 7000番台 (`e233-saikyo.glb`) |
| E235系 (`e235`) | 山手線 (`e235.glb`), 横須賀・総武快速線 E235系1000番台 (`e235-sobu.glb`), 総武線各駅停車 (`e235-chuosobu.glb`) |
| 京急新1000形 (`keikyu1000`) | 京急本線 (`keikyu1000.glb`) |
| 東武30000系 (`tobu30000`) | 東上線 (`tobu30000.glb`), 伊勢崎線 1996–2011 (`tobu30000-isesaki.glb`: 3-colour LED of that era) |
| 東武50000系 (`tobu50000`) | 50000型 東上線 (`tobu50000.glb`), 50050型 伊勢崎線 (`tobu50000-isesaki.glb`), 50090型 TJライナー (`tobu50000-tj.glb`) |
| 東武80000系 (`tobu80000`) | 東武アーバンパークライン (`tobu80000.glb`: 2025年新型) |
| 東武90000系 (`tobu90000`) | 東上線「わたし舟」 (`tobu90000.glb`: 2026年新型・逆スラント前面) |
| E5系 はやぶさ (`e5`) | 東北新幹線 (`e5.glb`: 26.5 m end cars, `TrainInfo.consist`), 北海道新幹線 H5系 (`e5-h5.glb`) |
| L0系 超電導リニア (`l0`) | JR東海 (`l0.glb`: 28 m end cars and a 24.3 m middle car on shared bogies, `TrainInfo.consist`; fitted to Commons photos listed in `tools/blender/fitdata/l0/ref/list.json`; 2026-11-26 recessed flush underbody bogies) |

Train performance figures (vehicle/trains.ts) are from Japanese Wikipedia; masses marked as estimates in the game
where no per-car figure is published.

### Train sounds (VVVF patterns; the running noise is ours)
No recorded audio is shipped for the trains. The running noise (wheels, rail joints, wind, the motors' hum, flange
squeal, brakes; `frontend/src/game/audio/running.ts`) is synthesised from noise and filters, its levels fitted to
measurements of two Wikimedia Commons recordings the game used to loop (223-2000 coasting by 321keiHIKARI, CC BY-SA
3.0; 700 series on board by spaceaero2, CC BY 3.0). Those files and the earlier motor recordings (117, 京成3300) were
deleted; only band levels measured from them are kept (`RECORDED` in `frontend/tools/train-run-wav.ts`).

Motor, VVVF trains (all of them): the in-train sound calculated by a port of **VVVF Simulator**
(VvvfGeeks, https://github.com/VvvfGeeks/VVVF-Simulator; terms: free for non-commercial use only, link to the
project; the owner approved the port on 2026-11-03): the inverter's PWM, the induction motor's torque ripple and the
simulator's in-train impulse response (`Generation/Audio/TrainSound/Filter.wav` → `frontend/public/audio/vvvf-filter.wav`,
unchanged). Code: `frontend/src/game/audio/vvvf/` (sim.ts, data.ts, math.ts are the port; checked sample by sample
against the simulator's own C# files, `tools/vvvf-ref/`). Control patterns in the simulator's YAML format,
`tools/vvvf/` → JSON in `audio/vvvf/patterns/`. CHM patterns also need the simulator's switching-angle
tables (`Vvvf/SwitchAngle/*.bin`, solved by the simulator's authors; copied unchanged to
`frontend/public/audio/vvvf-tables/`, the ones the patterns list: L2Chm3Alt1 … L2Chm15Default, 365 KB):

| Train | Pattern | Source |
|---|---|---|
| JR東日本 209系 (0/500番台: Mitsubishi 3-level GTO; 2100番台房総色: renewed Mitsubishi 2-level IGBT) | `JRE_209_MITSUBISHI_GTO` (ours) / `JRE_E233_1000_MITSUBISHI` | estimate from public facts (3-level GTO ~360→440 Hz async → 15→9→5→3→1P); 2100番台 stands in with `JRE_E233_1000_MITSUBISHI` |
| E231 武蔵野線 (renewed Mitsubishi 2-level IGBT) | `JRE_E233_1000_MITSUBISHI` | VvvfGeeks / YAML-Files (https://github.com/VvvfGeeks/YAML-Files, fans' recreations, "not exactly the same as the original"; no licence file, used with credit and link, non-commercial) |
| E231 総武線各駅停車, 常磐線, 東西線直通 (3-level IGBT) | `JRE_E231_MITSUBISHI` | VvvfGeeks / YAML-Files |
| E231 上野東京ライン (近郊型, Hitachi 2-level IGBT) | `JRE_E231_HITACHI` | VvvfGeeks / YAML-Files |
| 京急新1000 | `N1000_SIEMENS_GTO` (the "ドレミファインバータ": asynchronous carrier in steps 175…400 Hz, then CHM 15 … 3, sync) | VvvfGeeks / YAML-Files |
| E235 | `E235_ESTIMATE` (ours) | an estimate in the simulator's format from public facts (full-SiC 2-level, asynchronous ~1200 Hz then 27 pulses; ja.wikipedia, VVVF名鑑) |
| 東武30000 | `TOBU30000_ESTIMATE` (ours) | an estimate from public facts (Hitachi 3-level IGBT) |
| 東武50000 | `TOBU50000_HITACHI_IGBT` (ours) | an estimate from public facts (Hitachi 2-level IGBT VFI-HR1420F) |
| 東武80000 | `TOBU80000_MITSUBISHI_SIC` (ours) | an estimate from public facts (Mitsubishi full-SiC MAP-204-15V369 + SynTRACS synchronous motor, `slip: 0`) |
| 東武90000 | `TOBU90000_HITACHI_SIC` (ours) | an estimate from public facts (Hitachi full-SiC VFI-HR4420G) |
| E5 | `N700_ESTIMATE` (ours) | an estimate from public facts (3-level IGBT, ~1.5 kHz switching, ~25 s asynchronous after a start: Nagoya Univ. OCW lecture, Wikipedia) |

The other YAML files in `tools/vvvf/` (JRE_E231 kept as a port test reference, JRW_207, JRW_223, Meitetsu
100) are VvvfGeeks / YAML-Files recreations used only by the tests.

Credits also in the settings screen.

### The rivals' voice: a speech model (2026-11-11, owner's request)
Not in the repository and not in the build: fetched once per server into the `tts` volume
(the chart's initContainer `tts-fetch`, `docker/rootfs/usr/local/bin/tts-fetch.sh`) and served at `/tts/supertonic-3/`; a
player's browser downloads it only after they said yes.

| What | Source | Licence | Notes |
|---|---|---|---|
| **Supertonic 3** text-to-speech model: `onnx/{duration_predictor,text_encoder,vector_estimator,vocoder}.onnx` (398 MB), `onnx/tts.json`, `onnx/unicode_indexer.json`, `voice_styles/{F1…F5,M1…M5}.json` | Supertone Inc., https://huggingface.co/Supertone/supertonic-3 at revision `3cadd1ee6394adea1bd021217a0e650ede09a323` (SHA-256 of every file in `docker/rootfs/usr/local/bin/tts-fetch.sh`) | **OpenRAIL-M** (the model; its `LICENSE` is served next to it and linked from the game: the use restrictions go to whoever receives the model) | Files unchanged. Ten preset voices; which rival speaks with which: `RivalInfo.voice` in `track/courses.ts` |
| The steps that run it (`game/audio/speech/speech.worker.ts`, `text.ts`) | written after the publisher's browser example (`web/helper.js`, repository `supertone-oss-archive/supertonic`) | MIT (the sample code) | not a copy: the same normalisation, tags and order of the four graphs |
| `onnxruntime-web` 1.31.1 (the runtime, with its WebAssembly part in the build) | Microsoft, npm | MIT | |

### Cockroach model (joke entry; own, Blender; rebuilt 2026-11-26 v3.0.0)
Our own model since 2026-11-04 (`tools/blender/creatures/roach.py`: body, legs and antennae from numbers,
skinned, with a scuttle cycle; the texture painted by the script) built by `node tools/blender-models.cjs creatures`
into `frontend/public/models/roach/roach.glb` (69 k tris, 3.2 MB; measured on photographs of specimens on 12-28, `tools/blender/creatures/fitdata/roach/README.md`); scaled and tinted at runtime (`render/RoachModel.ts`). The Sketchfab
model used before (CK / xcellf, CC BY 4.0) was removed. 2026-11-18: the back under the wings (`roach_dorsum.py`:
nota, tergites, wing roots), the hind wings' venation, bristles on cerci, tarsi and the supra-anal plate; all from
numbers and painted by the script, no outside mesh, texture or image. 2026-11-26: upgraded to 2048 px PBR maps with
waxy-chitin clearcoat (`Coat Weight 0.55–0.95`), sharper wing venation & micro-punctation, and Voronoi hexagonal
ommatidia eye normal relief.

### Motorcycle models (own, Blender; 2026-12-25, in the game since v3.8.0)
Honda NSR250R (MC21), Kawasaki Ninja H2 and Suzuki GSX1300R 隼 (first generation), each with its rider: method `docs/CAR_REMODEL.md`,
the section on motorcycles; sheets `docs/visuals/bikes/remodel-<id>.jpg`; contract in `render/BikeModel.ts`. All own: bodywork, frame, running gear
and the rider are Blender scripts (`tools/blender/bikes/<id>.py` on `bikenext.py`, and their parts); lamp, instrument, disc and tyre pictures are
drawn by them, the number plates by `cars/plate_picture.py`. Built by `node tools/blender-models.cjs bikes` → `frontend/public/models/bikes/<id>.glb`. The
photographs (Wikimedia Commons, credits with licences and pages in `tools/blender/bikes/fitdata/<id>/ref/list.json`) were only looked at and
measured; neither they nor anything that holds their pixels is in the repository. Tyre lettering is invented; the makers' marks and the Hayabusa kanji
are our own strokes (owner's choice on logos). The models of November are in git's history.

| Model | Subject | Size | Published dimensions (length × width × height, wheelbase, seat) | Photographs' licences |
|---|---|---|---|---|
| `hayabusa.glb` | Suzuki GSX1300R Hayabusa (1999) with its rider | 175 k tris, 2.8 MB | 2,140 × 740 × 1,155 mm, 1,485, 805; rake 24.2°, trail 97–98; 120/70ZR17, 190/50ZR17 ([1](https://www.motorcyclespecs.co.za/model/suzu/suzuki_gsxr1300.htm), [2](https://wikiwand.com/en/Suzuki_GSX-1300R)) | nine: public domain, CC0, CC BY 2.5, CC BY-SA 2.0 / 3.0 / 4.0 |
| `ninjah2.glb` | Kawasaki Ninja H2 (2015) with its rider | 180 k tris, 2.8 MB | 2,085 × 770 × 1,125 mm, 1,455, 825; rake 24.5°, trail 103–104; 120/70ZR17, 200/55ZR17 ([1](https://bikez.com/motorcycles/kawasaki_ninja_h2_2015.php), [2](https://www.motorcycle.com/specs/kawasaki/sport/2015/ninja/h2/detail.html)) | seven: CC BY 2.0 / 4.0, CC BY-SA 4.0 |
| `nsr250r.glb` | Honda NSR250R (MC21, 1990) with its rider | 172 k tris, 2.5 MB | 1,975 × 655 × 1,060 mm, 1,340 (some sources 1,345: the simulation's figure and the model's), 770; 110/70R17, 150/60R17 ([1](https://motorcyclespecs.co.za/model/Honda/honda_nsr250r_90.html), [2](https://nsr-world.com/nsr250r-history-mc21/)) | four: CC BY-SA 2.0 / 3.0 / 4.0 |

### Music: Suno Pro (batch 3)
All music was remade by the owner with Suno (Pro plan, which grants commercial use of songs made while subscribed)
from the prompts in `docs/ASSET_REQUESTS.md` (batch 3: frenchcore / uptempo hardcore / speedcore), generated and
delivered on 2026-11-02 as 48 kHz AAC (`.m4a`), replacing the Gemini tracks. Every file: gain-only loudness match
(BGM −15.4 LUFS, jingles −16.4 LUFS, no limiter), MP3 160 kbps CBR 48 kHz. Loop points (`MUSIC` in
`AudioEngine.ts`): the pair of moments whose next 8 s sound most alike (mel-spectrum self-similarity), moved onto the
same beat phase; a seam preview was sent to the owner.

| File (`frontend/public/audio/`) | Length | Loop (crossfade) | Used in |
|---|---|---|---|
| `bgm_menu.mp3` | 204 s | 55.77–184.62 s (4 s) | title, menus, course select |
| `bgm_garage.mp3` | 167 s | 9.57–141.8 s (2 s) | car select |
| `bgm_race.mp3` | 199 s | 59.49–176.79 s (1.5 s) | 朧峠 time attack / online, night |
| `bgm_race_kirifuri.mp3` | 202 s | 4.5–184.83 s (2 s) | 霧降湖 time attack / online, night |
| `bgm_race_tenrou.mp3` | 200 s | 50.43–185.33 s (1.5 s) | 天狼 time attack / online, night |
| `bgm_race_rain.mp3` | 176 s | 49.69–145.98 s (1.5 s) | time attack / online in the rain |
| `bgm_race_dawn.mp3` | 188 s | 59.26–159.83 s (2 s) | time attack / online at dawn |
| `bgm_rival.mp3` | 182 s | 71.14–163.75 s (2 s) | rival battles |
| `bgm_ghost.mp3` | 198 s | 73.84–184.94 s (1.5 s) | ghost battles |
| `bgm_results.mp3` | 167 s | 18.76–136.51 s (3 s) | results, replay, online results (after the jingles) |
| `bgm_online.mp3` | 120 s | 23.59–99.38 s (2 s) | online lobby and room |
| `jingle_finish.mp3` | 4.8 s | – | finish line |
| `jingle_lose.mp3` | 4.4 s | – | losing to the rival or an online opponent |
| `jingle_rival_win.mp3` | 6.4 s | – | beating the rival |
| `jingle_medal.mp3` | 4.4 s | – | results: a new medal |
| `jingle_record.mp3` | 4.8 s | – | results: a new local record (not the first run) |

Caution noted to the owner: the coupe in the delivered key art looks close to a real 1980s production car.
It is used only as a background illustration; replacing it with a more clearly fictional car is recommended
before any public release.

## Still requested
Four tracks for the free mode (`docs/ASSET_REQUESTS.md` 第 5 弾, with their prompts; until they come the town has its
own sound and the car's radio, a battle there `bgm_rival`).
