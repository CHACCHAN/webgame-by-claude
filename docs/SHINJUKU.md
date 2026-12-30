# Shinjuku: the city of the free mode

The free mode (フリーモード) is driven in the whole of Shinjuku-ku, Tokyo: every street, every building's outline and
height, the ground as it was surveyed. This file says where that comes from, how it is made into files the game
streams, how it is built and drawn on the player's machine, and what a new part of it has to keep to.

- Tools (Node, run by hand): `frontend/tools/city/`. Result: `frontend/public/city/shinjuku/` (about 14 MB, committed).
- Runtime: `frontend/src/game/city/` (no React), started by `Game.buildCity` / `Game.startRoam`.
- Free mode's server and networking: `backend/src/roam.ts`, `backend/src/street.ts`, `backend/src/street-state.ts`, `src/game/roam/`, `src/game/net/RoamNet.ts`,
  `src/store/roam.ts` (their file headers say how they work).

## 1. The sources and what their licences ask for

| What | From | Licence | What it asks for |
|---|---|---|---|
| Outlines, heights, storeys, uses, roofs, the roads' surfaces, bridges | PLATEAU 3D都市モデル 新宿区 2025年度 (CityGML), and the buildings and roads of the squares around it (渋谷区, 中野区, 豊島区, 文京区, 千代田区, 港区 …, by the public catalogue `api.plateauview.mlit.go.jp/datacatalog/citygml/m:<squares>`) | PDL 1.0 (compatible with CC BY 4.0) | name the source and that it was processed; never as if the ministry had made it |
| Streets, lanes, directions, signals, crossings, rails, parks, names | OpenStreetMap | ODbL 1.0 | "© OpenStreetMap contributors"; the data derived from it (the files under `public/city/`) stays under the ODbL |
| Heights of the ground | 国土地理院 標高タイル (DEM5A / DEM5B) | 国土地理院コンテンツ利用規約 | name the source and that it was processed |
| Measures of single buildings, bridges, kerbs, lane lines and signs (since 12-28, `docs/realism/`) | 東京都デジタルツイン実現プロジェクト 区部点群データ 2024年度 ([catalogue](https://www.geospatial.jp/ckan/dataset/tokyopc-23ku-2024)) | CC BY 4.0 | the source, the licence, and that it was processed |

The game shows this in the free mode (loading screen, map screen, every photograph) and in About:

> 出典：国土交通省 PLATEAU（https://www.mlit.go.jp/plateau/）・国土地理院 標高タイルを加工して作成 ／ © OpenStreetMap contributors
> 東京都デジタルツイン実現プロジェクト 区部点群データ（2024年度、CC BY 4.0）を加工して作成

Only numbers are taken: outlines, heights, kinds, places. **None of the survey's models or textures reach the game**;
every wall, window, shop, sign, pole and road marking is made by our own generator, every shop's name is invented.

## 2. Making the files

```
CITY_SRC=<dir, ~5 GB> npx tsx tools/city/fetch.ts                       # downloads, once
CITY_SRC=<same> CITY_WORK=<dir, ~3 GB> npx tsx tools/city/run.ts        # all steps, ~3 min
CITY_SRC=… CITY_WORK=… npx tsx tools/city/run.ts levels pack            # from one step to another
CITY_WORK=… npx tsx tools/city/check.ts                                 # nothing on the road, no paint beside it
bun --smol tools/city/ride.ts --progress [--level=1]                    # support, steps and bodies along the street and both outer lanes
npx tsx tools/city/drive.ts r34,e231 --km=2                             # drives through it without a screen
npx tsx tools/city/drive.ts r34 --structures --kmh=100                  # over every bridge and through every underpass
```

Run the long jobs through the CPU gate. `ride.ts` defaults to a single worker and retains only the wheel rasters,
floor data and collision bodies. `drive.ts --structures` defaults to eight. Set `--workers` to match available memory,
up to four at the gate (`CITY_WORKERS` for the step `tiles`). In the centre the full meshes of 60 near tiles alone
can occupy over a gigabyte per worker.

The street check uses the worker's stations, park paths and landmarks. `--raw` skips those three additions when
comparing the packed survey. `--near=-1633,1253,40` selects whole streets that pass within 40 m of the point.
Use `--out=/tmp/ride.json` to keep every hit. A body such as `-4_2_7/68` is on sheet `-4_2`, tile 7, at wall 68
(six numbers per wall) or post 68 (four numbers per post), counted from zero in the near tile.
Samples every 50 cm on the centreline and the two outer strips can include a kerb, a median or the closed end
of a street. Check an apparent obstruction against actual traffic lanes and the view from a car before altering it.

The traffic worker can put two lanes on one surveyed line and carry a car from one street to another through a short turn.
Use `bun --smol tools/city/traffic-clear.ts --streets=4950 --kind=truck --step=0.1` to see the bounds of a vehicle along all
those paths, then `bun --smol tools/city/traffic-replay.ts --streets=4950 --epoch=1498416 --hz=120` to follow the hulls
actually scheduled there, including the intervals between whole seconds. The second check compares against nearby vehicles,
walls and posts. It leaves out parked vehicles and responses to a player. A scheduled run can leave some turns unused.
For an approach that starts just beyond a sheet boundary use e.g. `--streets=17991 --outside=-4_5`.
The named sheet must be absent from the index and every tested path must reach built ground. Positions beyond
that edge use the distant terrain, as in the game. They are included in the totals and also reported as
`outsideCars` and `outsideSamples`. Obstacles there are unknown.
See [the bridge on Shin-Mejiro-dori](realism/shin-mejiro.md), [the surface roads at Hatsudai](realism/hatsudai.md),
[short joins](realism/short-joins.md), [Koshu-kaido](realism/koshu-join.md) and [Fureai-dori](realism/fureai.md).

`CITY_SRC` holds `citygml_2025.zip`, `gml/`, `codelists/` and `osm/{b_roads,b_misc,bound,sights}.json`. Steps, in order
(`run.ts` runs those of one row side by side; each writes its own messages to `CITY_WORK/log/<step>.txt`):

| Step | Does |
|---|---|
| `extract`, `dem`, `bridges` | the survey's objects as plain JSON lines in the game's metres; the elevation tiles → a 2.5 m grid; the 48 surveyed bridges' heights, thickness and piers |
| `ground` | the street network (`network.json`, from `network.ts`) and the kind of ground (`KIND`) of every 25 cm from the surveyed road surfaces, lots, parks, water; the kerbs' and pavements' edges laid as straight runs through the survey's bumps (`edges.ts` → `share.bin`, `all.bin`: how much of a cell lies on the road's side) |
| `levels` | a height for every street and track along its line, on the ground and off it, solved over the whole network (`solve.ts`): smooth along, equal where they meet, with the clearance a bridge needs → `profiles.json`; what is off the ground as strips with a height and a width (`spans.ts`) → `spans.json` |
| `surface` | what lies under bridges, what is open over an underpass; tidies the edges and gives crumbs and slivers (a yard under 1.5 m wide between a road and tracks, a dozen cells of anything) to what lies round them; cuts a pavement out of a big street's road where houses stand straight on its kerb and the lanes leave room for one (`walks.ts`); what of the station's west exit lies on the floor of its sunken plaza (`pit.ts` → `pit.json`) |
| `land` | the ground's heights on the 2 m lattice (`height.bin`), and where it steps instead of sloping: retaining walls, river walls, abutments, the tops of walls between two streets side by side (`walls.bin`); the underpasses (`under.json`); the elevation model made sharp at the tunnels' mouths (`sharp` → `model.f32`); car parks and other open yards evened (`yards.ts`), what stays steep in them as planted banks (`banks.bin`) |
| `tiles` | the borders between the kinds as polylines, per tile of 128 m; whose the ground round the buildings is and what covers it (`parcels.ts`: no open data has the parcels, so what lies straight before a front down to the street is that building's, and a gap is halved) |
| `houses` | outlines, storeys, uses, which walls look on which street, surveyed roofs, the skyline |
| `roads` | the network: lanes, edges, junctions, signals' controllers, stop lines, turn arrows; `deckways.json`. A street has no more lanes than lie side by side on its road, and one of under 4.7 m is driven one way (`narrow.ts`; no sign says so). A street beside the expressway where that lies on the ground ends at its barrier (`streets.ts`: from above the two are one road); lanes lie against the median, but by the map's line where the road opens up to 8 m and more beside them (`lay` in `strands.ts`) |
| `marks` | the paint: lines, crossings, stop lines, writing. A crossing lies where the survey drew one, else square across the street, else along the map's own way for people over a wide junction (`crossings.ts`); where two streets run into each other at a small angle only the bigger one keeps its lines (`yields`; on a deck too, where the two lie as high) |
| `floors` | the grounds that are not the ground: bridges, the expressway, railway bridges, open cuts, tunnels (below) → `floors.ndjson` |
| `props` | what stands there: signals, lamps, poles and wires, trees, signs, guide signs, stops, hedges, guard pipes; names |
| `pack` | everything → `public/city/shinjuku`: a gzipped file per sheet, `roads.bin` (a street over or under the ground gets the heights of the floor it lies on: `settle.ts`), `far.bin`, `tops.bin`, `index.json` |

`src/game/city/format.ts` is the one place where the files' content is written down; writer and reader share it.

The pictures are made by scripts of ours, run by hand (`FONTS=<dir of the OFL fonts>`: which ones, in `docs/ASSETS.md`):

| Script | Makes |
|---|---|
| `boards.cjs` | the guide signs' and junction plates' faces, from the pack's `index.json`: **run it after every new pack** (`cityStreets.test.ts` fails while the two do not match) → `public/textures/city/boards{,-1k}.webp`, `src/game/city/boards.json` |
| `signs.cjs` | the shops' signs, tenants' plates, traffic signs, the advertisements on poles and under hydrant signs, timetables (invented names only) |
| `leaves.cjs` | a tile of azalea leaves: brightness, slopes, which leaves stand outermost |
| `visions.cjs` | the great screens' films and the words on the gates of 歌舞伎町 (`NIGHT=`, `DAWN=`: two pictures of our own courses, from `tools/shots.cjs`) → `visions{,-1k}.webp` |

The traffic's cars for the distance (`npx tsx tools/traffic-wrap.ts`) and the four lines' trains
(`npx tsx tools/traffic-trains.ts`) are baked from the game's own models → `public/models/traffic/`. The private line's
train is a model of the town's own: `tools/blender/traffic/commuter.py` writes its three files itself (the call: its header).
The parks' ways, lamps and benches: `CITY_SRC=… npx tsx tools/city/parks.ts` (half a minute, **after every new pack**, which writes the index anew without them):
the map's footways over wood and lawn → `parks.bin` and its stamp in `index.json`; `src/game/city/parks.ts` lays them. 新宿御苑 and the graveyards are locked by night: no lamps.

**After every new pack** `npx tsx tools/traffic-stops.ts`: the bus stops' poles for the traffic → `src/game/city/traffic/busStops.json`,
and `npx tsx tools/city/crosswalks.ts` (a minute): the crossings with a light, for the traffic, and those nobody uses →
`src/game/city/people/crosswalks.json`, `shut.json`; the latter also after a change of how the lanes are woven
(`traffic/paths.ts`) or the crossings are found (`people/ways.ts`): `people/crosswalks.test.ts` fails while they do not match.
Also after every new pack: `bun tools/city/car-parks.ts` (rows of bays → `carParks.json`; after a change of `traffic/parking.ts` too),
`bun tools/city/plant-edges.ts --write` (walls beyond a sheet's edge that shrubs would meet → `plantEdges.json`) and `bun tools/city/shop-names.ts`
(→ `shopNames.json`; after a change of the fronts of a few tiles `--tiles=…`, then `--check`: a front that asks one name more or less moves
all names behind it in its tile). `decodeRoads` lays local corrections of the streets over the survey; what writes the pack reads
`readRoadSurvey`, or the corrections would be written into the survey.
`npx tsx tools/city-wav.ts <dir>` writes the town's sound as WAVs with their levels (nothing the game loads).

What the pack weighs, by part and by place: `CITY_WORK=… npx tsx tools/city/weigh.ts [x,z …]`.

**The frame.** Metres, +x east, +z south, y above the sea. Origin 35.7° N, 139.71° E. The city is x −4096 … 4096,
z −3584 … 3584; a *sheet* is 512 m, a *tile* 128 m (4 × 4 a sheet). In the files: whole centimetres from the tile's
north-west corner. Angles: 0 = +z (south), a quarter turn = +x (east). Japan drives on the left.

## 3. What is there while driving

`City` (made by `openCity` + `new City`) gives the game what a course gives it: `terrain` (heights), `scenery` (what
is drawn, `update` per frame), `physics` (what is driven on). Round the player (a point ahead of them) stand

- **near tiles** (128 m; 340 m round at ultra): everything. `CityStream` asks the workers (`city.worker.ts` →
  `buildNear`) and wraps what comes back in five meshes, one material each: walls, solids, street furniture, small
  furniture (`little`, only within 110 m), ground;
- **far sheets** (512 m; to 1250 m): bare bodies on a coarse ground (`buildFar`), without the tiles that stand near. The landmark
  towers keep their main relief there (the lattice of the Cocoon, the folds of the Center building): the heaviest sheet, -3_1, is about 6 MB;
- beyond them the **skyline** (`far.ts`): a box per building, a coarse ground.

A tile's meshes are made in a worker, DOM-free, from the sheet alone, the same on every machine (`hash`, `Dice`: no
`Math.random`). The main thread only wraps arrays, a few a frame. So **a new thing in the streets belongs in the
worker**, into one of those meshes, whenever it can be made of plain parts:

- `Solids` (`mesh.ts`): boxes, tubes, quads with a colour and a stuff (`STUFF`: concrete, metal, wood, tile …, and what
  shines: `lamp`, `board`, `signal`) drawn by `solidMaterial`;
- `Walls` (`houses.ts`): upright faces with windows, shop fronts, signs: `facadeMaterial` draws rooms behind glass,
  shutters, everything written, by cell. A wall without windows is made as its house would have it (`SKIN` in
  `fronts.ts`: panels, sprayed or cast concrete, mortar, ribbed sheets); what stands on a flat roof is put where the
  whole of it lies inside the outline;
- `Layer` (`paving.ts`): what lies on the ground (paint, kerb stones, tactile paving, sewer covers in their rows, and
  where the road was dug up and closed again: `digs`, which follow the kerb), draped on its triangles. A piece carries one
  number of its own (`shade`); a repair keeps its width and its tone in it, and the ground's material draws the asphalt
  and the tarred seams from that.

What is drawn from models (trees) or from pictures goes to the main thread as `NearTile.things`.

**Trees and azaleas** (`planting.ts` in the worker, `trees.ts` on the main thread). A tree of the survey is kept as the
ward keeps it: `treesOf` cuts its crown back from the nearest wall and leads it out over the road, its stem is a post,
its foot stands in a pit, under a grate or in the planting strip, where `azaleas` sets one clipped bush into the next.
They travel as numbers (`THING` each) with the near tile and with the far sheet, worked out by the same function, so a
tree is the same one on both sides of the change. `CityTrees` draws them with the forest's meshes and shaders
(`render/vegetation.ts`, `town: true`: the light between the houses, no hillside, leaves that let the light through)
from one pool per species and level, filled in marked ranges as tiles come and go: no mesh, buffer or shader is made
while driving. The car's reflections (quality ultra) show their impostors. The pools' sizes (`FAR_POOL`, `NEAR_POOL`,
`LOW_POOL`) are counted against the packed city by `cityTrees.test.ts`: a denser survey needs larger ones. The models
are `tools/blender/nature/{icho,keyaki,suzukake,sakura,kusu,shirakashi,tsutsuji}.py`, their pictures
`docs/visuals/city-trees/`. **Their release switch is `citytrees`** (`release.ts`; on since v3.8.0, 2026-12-25): with it off nothing of them is
loaded, built or drawn, the hedges are whole bodies and `things` is empty. The workers are told with their greeting
(`Hello.planted`), `buildNear` and `buildFar` take it as their last argument.

**The rooms behind the shop windows** (`city/rooms/`, `shopFront.ts`). Everywhere a room is one straight picture laid on a box (`rooms.webp`, eight kinds of
row: `ROOM_ROWS`), before it a card with what the shop has standing at its window. Near the eye (22 to 27 m; quality ultra on WebGPU with packed textures) it
stands there: `RoomsView` draws the nearest rooms in one call, from faces with their light baked into the corners (`tools/blender/city/shop_models.py`), into a
picture of its own before the scene is drawn, and the pane reads it at its own pixel. The front's number throws all dice (`rooms/fronts.ts`): how strong and how warm
its lamps are, how its walls and floor are painted, who is there, which of two sets of things stands at the window, none of them where the door is. The pane tells the
frames' gathering how far behind it lies what one sees (`paneSeen`). `npx tsx tools/city/rooms.ts` counts how often the same room comes again within 60 m.

**Landmarks** (`landmarks.ts`) include the screens at 新宿駅東口, 西武新宿駅前, 新宿通り, 大ガード西 and 高田馬場 and
the four gates of 歌舞伎町. Each tile builds the steel and light of the landmarks it holds. All moving pictures in
the city share one mesh (`Visions.ts`, one draw call). Their content follows the clock, so everyone sees the same.
The heights were read from the present pack, in metres above sea level. After a new survey, `cityLandmarks.test.ts`
checks the distance to the supporting wall, sampling around each [bend](realism/vision-screens.md). It also checks
that no other sign occupies that wall and the gate posts stay off the carriageway.

**新宿警察署裏** ([新宿サインリング](https://www.gk-design.co.jp/sekkei/Shinjuku-Sign-Ring.html)).
The four arms of 東通り and 北通り bend at the crossing. The [diameter of 54 m](https://n510.com/project/syasin_de_kataru_project/seika/2010sakuhin/2010_04.html)
and the [view looking east](https://commons.wikimedia.org/wiki/File:Kita_dori_center_231214.jpg)
give the scale and profile. The fit is an estimate. In the game the girder is 0.78 m deep, with four
posts about 13 m high. This differs from the overall height of 15 m in the written account. The camera
fit uses the visible tips in the photo. In `frontend/`, `bun tools/city/sign-ring-fit.ts` projects the
actual mesh, with the camera and pixel readings stored in the script. Use the [16 views](realism/views/sign-ring.json)
for the game. The reference photo is 4:3. A 16:9 picture with the same vertical angle shows more at the sides.

`signRingPlan.ts` checks the ten supports in the old survey before moving any. After unpacking, all
workers see the four new posts and the eight original walk lights. Remaining street furniture keeps
its original random seed. The two arcs share their boundary at x = −1408 m. In `signRing.ts` the three
heads facing each approach read the same channel as the cars on it (controller 528). This includes
the northern approach whose stop is inferred by `traffic/paths.ts`. On a survey change, check every
lane again in `citySignRing.test.ts`, including turning buses and the overhead lights.
The [comparison and camera check](realism/sign-ring.md) includes views from all four stop lines.

**新宿大ガード** (`omeGuard.ts`, `omeSteel.ts`). Below rail floor 149, between
[青梅街道](https://san-tatsu.jp/articles/386495/) and [靖国通り](https://nabephoto.jp/map/en/spot/shinjuku-o-guard/),
two bearing walls split the ten lanes into groups of three, four and three. Their centres and radii fit the gaps
between paths on streets 13256, 13250, 13272 and 13268 in the pack. Both the faces and the collision segments follow
the common tangents of two circles. The north wall starts a little further in at the west end, where the road
narrows. The foot is at 31.10 m above sea level and the cap enters the slab at 36.94 m. The [cross braces and
wall lights](https://ameblo.jp/masakon0308/entry-12657999676.html) follow the girders of the nine tracks and the
two walls respectively. These dimensions are estimates for the game. The mesh on either side of the tile joint
keeps the same flange depth (0.8 m). `cityOmeGuard.test.ts` checks the joint, the facing and material of the lamps,
vertical clearance on the lane paths and the swept outline of a bus. For a new survey check the [views from
the two ends and below](realism/views/ome-guard.json) with `tools/city-look.cjs`.

At the three exposed ends, `omeLanes.ts` carries the white lines around the bearings. The tapers and
chevrons are estimates fitted to the traffic paths. Only the paint layer sees them. Cut both arms of each
chevron 5 cm inside the edges and mitre them at the tip. The traffic solver keeps the survey lines and
the wheel surface stays put. A change to either set of endpoint ties restores both tiles to the
survey. Test both sides of the tile edge using the [marking cameras](realism/views/ome-lanes.json).
The test checks the actual triangles, including the shader's 2 cm allowance on each side, against the bearing
profiles and a bus turning into and out of the crossing.

Each incoming lane has a blue direction plate (`omePlates.ts`). The [eastern fork](https://awazo.com/ja/article/crosswalk_on_the_other_side_of.html)
and the [west approach](https://townphoto.net/tokyo/shinjuku3.html) give the layouts. The western right turns are
labelled 新宿駅 東口 in the game after their destination. The small lettering on those two plates is uncertain. The eastern plates read
"Shinjuku STN" and "Omekaido" in the photograph: keep them so, though the guide signs spell those names after `romaji.json`.
The drawing uses two adjacent cells per design, 193–202 in the bottom row of `boards`, followed by the existing
subway plate at 203. Keep these cells free when updating the crossings. The arrow and name of each plate are
checked from the road against both tiles' meshes. One bracket is longer to clear the broad foot of a catenary mast.

Between the rail bed and the pavements, `omePlan.ts` contains the two abutments. The geometry and the
pedestrian survey use the same positions. The seven columns and crossbeam previously at the north walk
were replaced in both levels of detail. The [north](https://shinjuku.mypl.net/article/scf_shinjuku/6771)
and [south](https://shinjuku.mypl.net/article/scf_shinjuku/6772) walks carry different exhibitions.
The [twenty prints](https://shinjuku.mypl.net/article/scf_shinjuku) in vertical enamel frames and the four
broad panels in this version all have original designs (`omePrints.ts`). Each is drawn into the local street
mesh with a shared edge between colours. The survey and pictures informed the setting and proportions.
Check the [additional close views](realism/views/ome-walks.json) as well as the approaches. Use heights
above sea level beneath the tracks when a relative camera would stand on the railway.

The north walk forks at the [western abutment](https://townphoto.net/tokyo/shinjuku3.html).
`omePassage.ts` opens the gallery behind the twenty prints. Its four tie points and elevations are in survey
centimetres in tile (−8, 5), sheet `-2_1`. The terrain lattice here follows the old embankment up to the tracks.
The ground, wheel support and pedestrian survey all use the new strip. Any internal lattice points in its
triangulation get the grade of the walk. Changes to the survey that break the ties leave the abutment closed.
`cityOmeGallery.test.ts` checks both ends, the old road surface and smoothing, and the sight line in both
levels of detail. Recheck the [sixteen cameras](realism/views/ome-gallery.json) after a survey change.

The [18 comparison cameras](realism/views/ome-route.json) fix the eye and target in metres above sea
level. In the old survey a ground-relative camera could land on the railway. The same coordinates inside
the new gallery were partly in the old embankment. Use the capture procedure for `entrances.json` below
with `VIEWS=@../docs/realism/views/ome-route.json` in both runs, then add
`--set=../docs/realism/views/ome-route.review.json` to the review command. See the game captures of the
[crossing](visuals/city/ome-bridge.jpg), [walks](visuals/city/ome-walks.jpg) and
[gallery](visuals/city/ome-gallery.jpg).

The [ward's facility guide, p. 50](https://www.regasu-shinjuku.or.jp/regasu/wp-content/uploads/2014/11/201710_shisetsuguide.pdf#page=50)
gives the arrangement and approximate exhibit sizes. Ten cabinets on the road side measure 120 cm high,
90 cm wide and 85 cm deep. Five frames opposite measure 120 × 85 × 8 cm. The placements within each run,
the fall of the ceiling, its splayed corners and the two rows of light fittings are estimates. `omeGallery.ts`
uses the existing street meshes and light grid. `omeCraft.ts` makes the folded birds, pots and fan prints for
the game. The paper has two sides. All 15 exhibits are checked from the walk, with depth probes through
each opening.

**Draw calls**: about five a tile, 35–40 near tiles, 30 sheets: ~200. A part that would add one per tile has to be worth
it; one that would add one per object is out. **Triangles**: 1.0–1.9 M at ultra now.

**The ground under the wheels** (`CityPhysics`): a wheel asks the survey, not a mesh (`castGround` → `surface`): the
lattice + how far the kind of ground stands above it, eased over a kerb, or the floor there (below). Where the lattice
bends to a street at another height beside it, the ground's own faces count (`standing` in `ground.ts`): a wheel stands
where the eye sees the road. The drawn ground's triangles follow the lattice to 1.2 cm on streets (`NEAR` in `ground.ts`),
and nothing laid on it may count on less. Bodies meet colliders: walls (`stops`), posts, and the ground's mesh once a vehicle lies on
its side (`PhysicsWorld.wheelsOnly`). Colliders stand within 70 m of the simulated vehicles only (`CityPhysics.round`).

**Above and below the ground.** A bridge, a viaduct, a cut and a tunnel are each a *floor* (`floors.ts`, `FLOOR`): a second
ground with borders, kinds, lines and heights of its own, cut into the tiles like the first, built by the same code and
lying in the same mesh. So there is no second kind of asphalt, kerb or paint, and no draw call more.
- What a floor's surface ends at is `KIND.air` (a deck's edge) or `KIND.void` (an opening in the ground, a cut's rim).
  `structures.ts` runs along these rims and hangs on them what closes them: a deck's side, underside and parapet, the
  walls of a cut, a tunnel's walls and roof, abutments; each with its `stop`, from its foot to its top, so a vehicle under
  a deck does not meet the parapet on it.
- Floor and ground, or two floors, meet on ONE straight line across the street (`cliffs.ts` `Joint`), with the same points
  and heights on both sides. Two carriageways side by side end on the same line, each at its own height. The two meshes
  need not have the same corners there: right under the line each hangs an upright strip (`structures.ts` `joint`), or one
  sees the sky through a hairline.
- Where the ground itself steps, its borders carry two heights (`Border.y`) and the ground's mesh makes the wall's face
  (`FACE`, `BANK`: concrete or laid stone, drawn by the ground's material); between two streets at different heights lies
  the top of a wall, a kind of its own (`KIND.wall`).
- A wheel asks for the highest surface that is not over it: `physics.surface(x, z, from)`, `from` = as high as it can be.
  `heightAt` is the ground alone. Whoever puts something on a street asks with the street's own height (`Street.y`: for
  bridges and underpasses, every ~4 m; none on the ground). In the free mode `StreetNet.lane` gives it along (`Spot.y`), to
  R as to the battles' marks (`StreetNet.height`).
- Which streets under the ground can be driven is a list by hand (`UNDERPASS` in `network.ts`: 新宿御苑トンネル, 諏訪通り,
  新目白通り, 中央通り from the station's west pit to 都庁 (`CHUO`; the pit's own roadway is painted by `PIT`), 甲州街道 under
  山手通り, 明治通り's bypass …). `STRAIGHT`: those that go on level into a hill or under a street. What is not on it stays
  closed: the mouths that lead out of the ward or into car parks, 山手トンネル's ramps, 千駄ヶ谷's two low guards. A bridge's
  end with nothing beyond it gets a parapet across.
- What stands on a floor and under it is worked out with the floors (`tools/city/bearings.ts`) and travels as numbers, a
  *part* each (`PART` in `format.ts`: what, its measures, its points); `bridges.ts` draws the parts near by, as plain bodies
  afar. A lamp or a sign on a deck is a part too, not a `Prop`: it stands on that deck's own lattice.
- A change of `tools/city/network.ts`, `curves.ts` or `medians.ts` needs the steps from `ground` on, one of `spans.ts` or
  `levels.ts` from `levels` on, one of `land.ts` or `cliffs.ts` from `land` on, one of `bearings.ts`, `express.ts`,
  `exits.ts`, `tunnels.ts`, `railway.ts` `floors`, `props` and `pack`. After it: `check.ts` (nothing, no column either, where it may not stand),
  `ride.ts` (no hole), `drive.ts --structures` (nothing under the ground).

**The expressway** is a road of its own (`tools/city/express.ts`): per way a `Band` with its lanes' middle and width on its
own half of the deck; from it come the edges, the lanes, the yellow line where a bend is too tight to change lanes, the
hatched wedge and the drums before a ramp that leaves, and the widths the traffic drives by. The map's ways are chains of
straight pieces; `curves.ts` runs them on curves through the same places, over the junctions too.
- **Columns** stand every 20–62 m where the ground has room (`Under.free`: no lane, no track, no house, 11 m off a
  junction), one under the middle, two with a beam between, or one beside; where the survey shows a street under the
  expressway as one plane of asphalt its two carriageways get a kerbed island for them (`medians.ts`, broken off before
  every street that crosses). A column that has to stand on asphalt gets a striped base. `stand.ts` keeps the street
  furniture clear of all of them. Girders and beams get thinner, then go, where a street or a track below needs the height.
- **At the edges**: a wall with a steel rail, noise panels where houses stand beside it (no survey tells where the real
  ones are: that is a rule), a bridge over tracks has a net, one over water railings. Lamps every 40 m, on ramps 34 m.
- **Signs**: white on green, the ramps' own names and the ways' own destinations (`exits.ts`: texts and places by hand),
  in the guide signs' picture (`boards.cjs`).
- **Light** (`covers.ts`): a deck hides the sky from what is under it; a lamp on a deck lights that deck (its depth map ends
  a step under it, its cells are those of its deck) and what stands higher than it beside, not the street below.

**Tunnels and underpasses** (`tools/city/tunnels.ts` works out their mouths, lights and closed ends, `src/game/city/tunnels.ts`
draws them). Two side by side are two floors with one front (`PART.portal`): a wall with their openings, pillars, the land
held above it. Walls and ceiling are `STUFF.lining`: instead of a colour a point of them says how much daylight reaches it
(`daylightOf`, half of it 6 m behind a mouth) and how high over the road it lies. The clear height is 4.9 m (`CLEAR`); where
the model has the land lower than a tunnel's roof it is raised to it (`lidded` in `land.ts`).
- **Mouths** (`under.ts`): a tunnel that goes straight into a bank (`STRAIGHT`) has its roof where the bank lies over the
  whole road, and is open in front of it until nothing of the bank lies over the road any more, however askew that stands;
  where the map ends the tunnel while it is still under the bank its mouth reaches into the street before it (`ON`). Beside
  the open ramp of an underpass the lanes of the street next to it end at the ramp's wall (`streets.ts`). The pit of the
  station's west exit has upright walls (the elevation model draws them as a slope of ten metres): `pit.ts` finds its rim
  once, and surface, land and tiles all ask the same map which side of the wall a place is on (over the tunnels that come out
  into it there is ground from two metres before their ends on, `MOUTH`, whatever the model has there: the street above
  runs right over those ends). Over each of those ends the wall runs straight across, a little before the roof's end and
  wider than the opening (`pitMouths` in `under.ts`): askew it left shards of ground over the portal. The plaza's streets
  carry heights of their own (`sunk` in `roads.ts`), since their ends lie under the street above: whoever asks the land
  there gets that street's height.
- **Light**: rows of lights along both sides under the ceiling, a lamp of the town's lamp field every 12 m for them. They
  burn by day too (`INDOOR` in `City.ts`), and light nothing over the ceiling (`hall` in `lampFieldNode.ts`: the street
  above lies two metres over them). A hall is as wide as its floor, not as its way (`rowAt`: how far the floor reaches to
  either side; where two ways run into one hall the first of them has the lights): light, fittings and the roof that keeps
  the rain off all go by that width, and `cityTunnels.test.ts` finds floor outside every hall. What has its sky from the game's environment map asks `cityOpen(P)` (0 in a tunnel).
- No rain falls in them (`City.onCovers` → `Rain.setCovers`), and by day the eye gets used to them (`CityPhysics.indoors`).
- **Closed ends** (`PART.closed`): a street that runs up to a way under the ground nobody can drive ends at a frame with its
  shutter down, one at grade at a row of barriers, both with the sign 車両通行止め.

**The railway** (`tools/city/railway.ts` → parts → `src/game/city/railway.ts`). The rails' upper edge is the track's own
height, which the trains of `traffic/rails.ts` ride at; the ballast lies 17 cm below (`RAISE`), a road that crosses is level
with the rails. Sleepers and rails are drawn by the ground's material (`MARK.track`, so a track costs two triangles a
piece), near by the rails' heads stand out as bodies.
- **The overhead line**: masts beside the tracks about every 45 m (`STEP`, `MOST`), nearer in a bend, on ground that is free,
  never within 2 m of any track's middle (`BESIDE`); a beam over tracks up to 14 m apart, a bracket over a single one. Where a deck lies
  over the tracks the wire hangs lower and goes through without a mast. Wires go into `StreetOut.wires`.
- **Platforms** come from the map's outlines, cut into rows across the track they lie along (`platform`); the edge is set
  back to 1.6 m from the track's middle. A house of the survey that is nothing but a platform's shed (`shedsOf`) is left out
  of the pack (`floors` writes `sheds.json`, `pack` reads it): the platform has a roof of its own, and light under it.
- **Fences** run along the ballast's edge (`fences`), not where a street crosses: there stand the crossing's posts with
  their crossed boards, lamps and bars (`PROP.gate`). They follow the trains (switch `cityline`, below, "What
  moves"; with it off the bars stay up for good).
- **Under the ground** a track goes on in the pack with `level` −1, for the trains only; a front with dark openings
  stands before it (`PART.burrow`).

**The rivers** (`src/game/city/banks.ts`). 神田川 and 妙正寺川 run in channels some five metres deep. Along the top of their
walls stands a kerb of concrete with railings on it that holds a vehicle, wherever the water lies more than 1.4 m under
the bank; it is open where a bridge comes in at the bank's height and goes on under one that passes high over it. The same
kerb stands where a street runs along the top of any other wall of more than 1.4 m, over yards or over tracks, unless a
house stands at its foot. In the elevation model the channel reaches metres into the bank here and there: along a river such
notches are filled from the bank round them (`banked` in `land.ts`). At 飯田橋 the bed lies up to 4.5 m under the height of the
sea: a height of 0 that says "nothing there" (`light.ts` `peak`) must never be compared with the ground's.

**Open yards.** The elevation model has heaps under parked cars and where houses have gone since. `land.ts` lays every open
yard anew (`evened`): it keeps the way the yard slopes and loses its swellings; the ground may lie up to 4 m off the model
there. Where a yard has two levels the wall between them stays as a planted bank.

**Stairs to the underground** (`PROP.subway`, `STAIRS`): their place is the middle of their mouth, and they go down 6.4 m from
there along the pavement. `props.ts` puts one only where all of that and a step before the mouth is free, turned the other
way if need be; `check.ts` counts those that go down into each other.

**Light.** 255 street lamps at a time are in the lamp field (`lamps.ts`; the nearest, each with a small depth map so that
houses throw shadows, and a list of the cells it can see). Its grid is the town's own: 256 × 256 cells of 4 m round the
player, and a cell lists the eight lamps that light it most (four on medium and low; a course's: the four nearest). With four, straight edges
crossed the junctions: the lamp a cell had no room for gave it hardly any light, but dry asphalt at a flat angle throws
some ten times as much of a lamp ahead at the eye as it scatters. The light of shop fronts and signs on the street and
what a house takes of the sky are worked out per tile in the worker (`light.ts`) and read from the light atlas
(`CityLight.ts`, `render/cityLight.ts`). No light is ever added to the scene for the city (AGENTS.md, "What makes the
picture stand still"). An upright face of the ground (a kerb, a wall) with its back to the lamps gets a share of the light
the lit street before it sends back (`userData.lampBack`, set in `groundMaterial`): without it a kerb seen against the lamps
was black.
Where the lamps stand is `tools/city/props.ts`'s: along every street by its class, and as Tokyo lights its big ones: at
every corner of a signalled junction of streets of class `tertiary` and up a tall strong lamp (`PROP.lamp`, p 4) whose arm
points to the middle, and nowhere on a street of class `secondary` and up more than 23 m to the next lamp. (With the
survey's own lamps alone the middle of 新宿五丁目 and stretches of 靖国通り were as dark as a mountain road.)

By day the houses in the sun light the shaded side of a street (`tileShade`: worked out with the sun's shade, again when
the sun moves), and the eye gets used to the shade: `City.adapt` raises the exposure by up to 1.8 where the ground ahead
gets little light, within about a second. Without it a shaded street came out four stops under a sunny one, where a
camera shows two. By night and in rain neither does anything: the night's level is the owner's.

**Signals** follow from the clock alone (`signals.ts`), the server's in the free mode (`roamServerNow()`), so everyone sees
the same light.

**What moves** (`traffic/`, owner `TownLife`): cars, parked cars, trains and what is heard of them. Where they are follows
from the clock all players share and a fixed seed; nothing is sent. A worker lays lanes and ways out of `Roads`, drives
the ward's ~3500 cars second by second (signals, stop lines, gaps, 止まれ; a fresh start every 20 min) and tells the page
those near the player; `Traffic.ts` draws between two seconds, keeps them off the players' vehicles and gives at most 24
near ones a body. Parked cars stand in bays on `tarred` yards and at wide quiet kerbs, on level ground only and never
before a front. Trains run on the survey's tracks: 山手線, 中央線快速, 中央・総武線, 埼京線, every 4–5.5 min a direction; the other
railways wait for a model of theirs.
How many vehicles a street holds goes by its class (`CROWD`), and within the third class by its width: up to 6 m between the
kerbs it is a back street, from 8 m on (driven both ways, or one way in two lanes) as full as the next class; in the
quarters that live by night (`NIGHT`) such streets are sought after four times as much.
The streets are filled with the town's own thirteen kinds: tall and older taxis, saloons, kei cars, kei vans, hatchbacks, small
SUVs, minivans, delivery vans, scooters with their riders, 2 t trucks, a refuse lorry and route buses (switch `cityfleet`, on
since v3.8.0; with it off by the game's cars). They are one file (`fleet.bin`: `tools/blender/fleet/<id>.py`, packed by
`BLENDER=<bin> npx tsx tools/traffic-fleet.ts`, then `npx tsx tools/traffic-wrap.ts town` for the distance) and are drawn by
`fleetView.ts`: one draw for all that are near, one for their panes, with a cabin and people behind them. Trucks and buses keep to streets that are wide enough. Buses call at the
survey's stops beside their lane for 16–22 s, never with the tail in a junction. Free taxis wait at the kerbs of the wide
through streets of the `NIGHT` quarters (`parking.ts` `RANK`), 空車 lit, and the lanes there lie 60 cm further out.

The private line of the ward's north (高田馬場 – 下落合 – 中井) and its level crossings (switch `cityline`, on since v3.8.0):
- The line (`rails.ts` `LOCAL`) runs every 5 min a direction with eight cars of the town's own model, calls at its four
  platforms and turns round in the terminus for two minutes.
- When a crossing is shut follows from the trains alone (`crossings.ts`): bell and lamps 30 s before the train, the arms
  one drives in under down after 3 to 8 s, those one drives out under after 5 to 10 s, up again 1.5 s after the last car;
  with less than 14 s between two trains it stays shut. **Whoever moves asks there**: `life.crossings.at(x, z)`, then
  `shut(i, life.now)`. The traffic halts at the stop line and goes over only when it has room behind it; the chauffeur of
  `?autodrive=1` halts too. A player is not held: the arm gives way and swings back, the train does not.
- Arms and lamps of all crossings are two draw calls (`CrossingGates.ts`), the bell a voice of the town's sound.
- At one-way streets the survey's posts stand on the side one drives in from only (seven crossings). Nothing announces a
  crossing yet (踏切あり, 50–120 m before it): the traffic signs' sheet has no picture left for it.

With people in the streets (switch `citypeople`) whoever turns off at a signal waits before the crosswalk he turns onto until
those who set out are over (their way at 1.3 m/s and 3 s, at most 45 % of the green). Where those crosswalks lie, and with
which vehicles their people have green, he knows from a list (`people/crosswalks.json`): the roads tell of a crosswalk only
where a stop line stands before it, and half of the side streets have none. So he waits also where the people follow the
signals of the junction next to his, which go round in a time of their own, and so does who goes straight on where his
street bends by 30° and more.

**People** (`people/`, owner `City`; release switch `citypeople`, on since v3.8.0; sheets `docs/visuals/city/people-*.jpg`): the traffic's
younger siblings, and like it a function of the clock all players share, the survey and a seed: nothing is sent. A lower
quality shows some of the same people (`SHARE` in `People.ts`: a fifth on low, then half, four fifths, all).

- **Where one can walk** (`ways.ts`, in `people.worker.ts`). Along the edge of every carriageway runs a line, a sample a
  metre, and across it the strip that is free: on a pavement from the poles at the kerb to the house fronts (0.5 m kept
  from the one, 0.9 m from the other: `KERB`, `FRONT` in `told.ts`; where a pavement is narrow people go nearer to both,
  and 1.2 m of it are enough for them to stay off the road),
  a hand's breadth off the edge in a street without one, up to the middle where nobody drives through. Links lead from
  strip to strip: painted crossings with their lights, straight on over a side street, across a quiet one. What stands in
  the way is known at its true size (`ground.ts`: walls, rails, hedges, fences, poles, stairs, parked cars, steps of the
  ground). It knows the survey only: a wall that the page adds by itself (a garden's, a parapet, where the ground steps)
  has to be told there too, or people walk through it. Over rails on which trains run people go only at the level
  crossings that `cityline` shuts (`Region.barred` in `trips.ts`): whoever would step onto one after its bell has begun waits
  outside the arms until they are up, whoever is on it by then walks on and is over long before the train.
  The tiled walk behind the north wall of 新宿大ガード has no kerb. Its survey follows the gap between the walls
  (`omePlan.ts`) and starts before the little street on the west. `Ways.passage` adds the strip after the kerbs
  and joins both ends to them, only if the width is clear throughout. The street at its west end has no through
  traffic. The regular kerb walk in front of the exhibits stays open as well.
  A wide crossing with an island has a light for each half: that of the lamp at the far end of the half. No crossing lets
  people over while vehicles that go straight on have green there (`crosswalks.test.ts`, over the whole ward): the 32 of
  1437 at which the survey's signals would do that (big junctions whose halves are not told apart, pairs of junctions with
  clocks of their own) are painted, but nobody uses them (`people/shut.json`).
- **Who walks there** (`trips.ts`). At every door dice name when a party of one to four comes out, to which door it goes,
  how fast and by which way; from that and from the lights follows where they are at any second. Nobody has to be walked
  there, so everybody works out the same, whenever he begins to listen. How they give way to each other (`ease.ts`) is a
  function of the moment too. What decides who is where is made of + − × ÷ and `Math.sqrt` only (`traffic/timetable.ts`).
- **How many** (`places.ts`): persons a square metre of the strip, by how lively the quarter is (`towns.ts`), by the
  street's class, round the stations (`SPOTS`) and along the streets that are full on a Saturday night (`FULL`, by their
  names); on the open squares before the stations people wait for each other, talk and look at their telephones
  (`SQUARES`). Half as many in the rain; at dawn hardly any but near a station. Round the thickest place (靖国通り before
  Kabukichō) 2000 are told of at a time by night, 1000 in the rain, 200 at dawn.
- **On the page** (`Walkers.ts`) somebody follows a curve through the half seconds that were told of him (`told.ts`: 5 s
  ahead, to 200 m round the player). While the clock stands (the photo mode) nobody moves.
- **What stands loosely in the streets** (§5) keeps to the walls and the kerb; who cuts a corner, comes out of a door or
  over the street would pass through it. The page bends his way to one side of it, from a step before to a step behind
  (`round.ts`): of all that is seen of people in Kabukichō by night 0.17 % was in a thing without that, 0.03 % is with it.
- **Vehicles** (`aside.ts`). Nobody can be hit. People look 1.3 to 2.4 s ahead; whom a vehicle would come too near to goes
  by himself from then on: he waits at the kerb, steps back, runs, goes round what stands there, and afterwards finds his
  way back. Who cannot get clear is out of the picture 0.3 s before anything would touch him. A horn makes those near turn
  their heads, and who stands before that vehicle clears the way. That is each machine's own; people have no collider.
- **The body** (`gait.ts`, `PeopleView.ts`). Everybody is the same tubes (head, hair, trunk, sleeves, hands, legs, skirt,
  shoes, bag …) in one list of triangles a level; which shape lies in each and in what colours is a row of a texture
  (`looks.ts`: 4096 outfits by who is about there; `lookOf` keeps two of a party from wearing the same), the bones' matrices of the gaits and poses are another. How somebody holds himself (lean, round back, the lower
  shoulder, the head) comes from his outfit's number (`carriage`). Skirts and coats hang on eight hinges round the waist: `Figure.wrap` (`people_walk.py`) turns each as far as the legs under it ask, `falls` / `loose` (`people_ink.py`) say
  how much of that the cloth follows. The record's numbers 12 and 22 carry two things each: the head's turn and the share of the second pose, and by how much they changed in this frame (× 4096), or a turning face is wiped sideways. The cycle goes
  on as fast as the ground goes by, so feet do not slide; who slows down takes shorter steps. Four levels, changed over
  pixel by pixel; the nearest throw a shadow into the maps, everybody has the dark under his feet. A person is one record
  in one to three draws: no mesh, material, texture or light of his own, nothing made while driving.
- **Hair** is a dark shell close to the head and over it four hundred strips a cut (`people_groom.py`; every cut has as many, all
  share one list of triangles), with a picture of locks that ends in tips (cut out); the scalp under it is painted in its colour. Ears are pieces of their own; under a cut that covers them goes a head without
  (`…-under`). Hair that hangs gets wider further down (`flare`) and ends in a hem: `blunt` = how much of the picture's length is on a strip. In the rain umbrellas: clear foil, dark, a few coloured.
- **Faces** (`people_head.py`: `Face`, `skull` the shape, `paint` the colours, a square of its own size, `HEAD_SQUARE`) are modelled for
  a look from 0.7 m; lips, brows and the red round the eyes are as strong as photographs have them at 4 m, or a face is a mask there. Skin painted brighter than 1.24 is the white of an eye, nearly black skin the wet of its iris
  (`PeopleView.ts`). Where a joint is bent its crook gets creases (`pressed`, `CREASE`). Masks and glasses are laid over the skull: after a change of the head build `--only head,face`. Straps
  lie on the thickest top there is, found by rays (`lie`): after a change of a top build `--only top,bag`.
- **Late files.** The loading screen waits for the people a moment only. What comes later opens the view as soon as it is
  there: its shaders are built beside the drive (`People.open`), also the one for the shadow maps, although the people move
  their corners themselves (`userData.shadowAhead`, `render/shadowCompile.ts`).
- **Making them**: from the root run `python tools/blender/people/people.py --work <work folder> --out frontend/public/models/people --jobs 2`
  with the packages in its `requirements.txt`. Then from `frontend` run `node tools/people-atlas.cjs <work folder>` using the same absolute path.
  Each picture fits in 2048 × 2048. The linear channels of each part are filtered on their own, wrapping around a tube and stopping at a sheet's edge.
  The faces keep 336 samples across. The two WebPs and the coordinates in `people.bin` go together. For a paired view of the same pose
  set `INSTANT=1798100180` with `node tools/people-sheet.cjs <out folder>` (rows, faces from 1.5 m and from
  0.7 m, a walk, the levels) and `tools/city-look.cjs`; from above, with strips, links and doors: `tools/city/people-map.ts`.
  The map shows the worker's actual 50 cm cells. At a shared vertex it reads the edges in their order immediately
  below the row (right of the column for vertical sampling). Otherwise reversing the survey order can change a whole
  strip of pavement, as it did at the southeast corner of 新宿大ガード. From `frontend`, run
  `bun tools/city/people-ground.ts -8_5 -7_5` to compare the two tiles, or omit the arguments for the whole ward.
  Reversing the borders must give identical cells. The raw triangles include both sides at exact boundaries, while
  the near mesh also straightens kerbs. The two difference counts measure these separately before buildings are added.
  For the number of people and the routes their parties planned over 20 instants, use
  `bun tools/city/people-route.ts guard,arcade,ichiban,east,ring night 1798099792 20 37`.
  `hit` counts plans crossing each section. `both` counts plans that pass through all three in one direction or the other.
  These are the worker's plans before anyone on the page steps aside for a car.
  For trips through the gallery itself, run `bun tools/city/people-gallery.ts night 1798099792 3600 --ticks`.
  Each party counts once when its leader walks through three sections and reaches the centre within this hour.
  The tool measures all party members at half-second intervals before giving way. With `--ticks` it also checks
  for each leader inside the passage in the worker's output at the time they pass the middle.

  Tests: `figures.test.ts`, `ways.test.ts`, `people.test.ts` (nobody on a carriageway but on a crossing while its people
  may go, in no wall, through no pole, the same answer from any second), `crosswalks.test.ts` (the lights, over the whole
  ward), `schedule.test.ts` (which regions the worker builds, keeps and tells when), `walkers.test.ts`, `round.test.ts` (out
  of the way of vehicles, round boards and bicycles), `page.test.ts` (late files, the first word).

### Entrances on 靖国通り and the east side of the station

The survey supplies positions and footprints. Proportions in this section are estimates
from photographs. These references were used for measurement and visual comparison only.
The game uses our meshes, type and artwork. There are no photographs of the real signs
in the build.

- [一番街, front view](https://www.moneypost.jp/641255). On a 660 px wide copy the post
  centres are about 460 px apart, the name 230 px wide, the bands about 24 px wide and
  the bend radius about 116 px. With the game's existing 10.50 m span these suggest
  5.25 m, 0.55 m and 2.65 m. The lower band crosses in front and turns up. The upper one
  comes down to the posts. Three rows of bulbs follow the bend. The side boxes give the
  district name with the existing letters.
- [さくら通り](https://commons.wikimedia.org/wiki/File:Sakura_Dori_street_Kabukicho-Sinjyuku-Tokyo.jpg).
  Of the roughly 500 px between posts in the detail, the arch rises about 145 px and the
  fan occupies about three fifths of the opening. The count and pattern of the stained
  panes are approximate. The district name curves above the street name. The letters
  are read in the same order from either side.
- [セントラルロード, the association's design](https://kabukichojimukyoku.seesaa.net/article/2014-09-05-1.html)
  and [the entrance in 2024](https://commons.wikimedia.org/wiki/File:Godzilla_Street_over_Yasukuni-dori_in_Shinjuku,_Tokyo,_Japan,_2024_May.jpg).
  Two L-shaped standards leave the centre open. The arms reach about 22% of the span
  apiece. We use the district and street names without the commercial marks.
- [東通り](https://townphoto.net/tokyo/shinjuku9.html) and
  [another view along it](https://shinjukuku2shin.com/archives/19883390.html). The lamps
  at the sides are the basis for the two standards. The exact fittings, blade signs and
  dimensions at the entrance are uncertain.

`entrances.ts` puts the metalwork in the tile's existing batch, with two posts and
two area samples at each entrance. `entranceSigns.ts` specifies the boxes and which
part of the existing atlas supplies the letters. `Visions.ts` takes their coverage
from the green channel and colours the face and ink separately. The films keep their
own UVs and colours. After redrawing `visions.webp`, check both faces of さくら通り
and the vertical word and long vowel mark on セントラルロード. An atlas layout or
typeface change can move the individual letters.

The [east entrance in 2023](https://commons.wikimedia.org/wiki/File:Shinjuku-STA_East-entrance_2023.jpg)
shows the horizontal fins, window bands and covered stair on the square. We estimated
the front plane on a 910 × 607 px copy. Clockwise from upper left its corners are
approximately (268,43), (736,125), (793,540), (220,533). The lower corners are
extrapolated. The building's representative height of 32.3 m leaves part of
the top storey exposed. Its outer roof strip is 33.6 m above the foot.
The front including the half metre parapet therefore measures 36.48 × 34.1 m.
Mapping the four corners to this plane puts the poster at 10.7–20.6 m from
the left and 11.9–22.5 m above the foot. We centre the square artwork in
that opening. The dark bands at x ≈ 328 px have a pitch of about 0.50 m
after rectification. The positions of the roof rails and three masts
are inferred from the skyline. Their depth and heights are estimates.
`eastStation.ts` builds 45 courses at 0.50 m, a frame for our square poster O7,
and the name 新宿駅 in raised green strokes. The layers of the facade share the
tile's solids. Emit the large opaque pieces near the square first, then the
backing behind the fins and window frames. This lets the depth test skip
shading parts of the wall hidden from the square. We retain the game's canopy
and gates at street level. The 5.94 × 6.46 m structure in front is interpreted as the covered
stair. A landing, two pairs of rails and sixteen steps of 30.5 × 15.8 cm show
one flight descending under the paving. These are estimates. The lower level
has no route into it. The four collision edges follow the original survey.
`eastSquare.ts` clips the paving inside those walls. Only this tile has a
second index buffer (`drawIndex`). The physical surface retains its original
indices, vertex order and elevations. `geometryOf` uses the visible surface,
as do the sight lines and triangle counts in the tools. `weigh.ts --audit`
also checks the ground data used by the wheels and the ground triangles
used by the body. The station lettering and stair lights must go in the
street batch, which draws a luminous `STUFF.board` at night.

The painted upper sign and the light behind the slats are separate. In the
daylight photo the letters span roughly 3.1 to 16.8 m from the left and
28.3 to 30.5 m in height. The game spells EAST HALL in original raised
letters held by a pair of rails. In the [night view from 2008](https://commons.wikimedia.org/wiki/File:ShinjyukuSt_EastGate_at_night_in_2008.jpg)
there is a bright room behind the fins. On a 640 px wide crop from 40%
to 97% across that frame the poster corners (198,178), (381,164),
(386,352), (200,362) give a second mapping. If the poster is the same size,
the visible light around (179,89) to (355,98) falls between heights
26.4 and 27.9 m. The six panes and their different brightnesses are
estimates for this effect, with the visible portion set by the actual
openings between the blades. The name 新宿駅 below the poster is green
in both photographs.

The 2023 photograph also shows a pink directory in four columns behind the stair.
The numbers and names on ours come from sixteen of the game's tenant cards,
sorted by the floor printed on each. In the forecourt the colour changes
across the survey's hard surfaces. Two existing paving styles run across
that boundary and the tile edge. From the relative widths of the rows in the
photograph we estimate a 30 cm pale strip about every 3.6 m. The extent across
the square, the number of bays and their depth are estimates. Each piece
follows the ground beneath, clipped to tiled or tarred ground only. The
road, planters and building site have their own surfaces.

Check the approaches as well as the sign faces. Use
`VIEWS=@../docs/realism/views/ichiban-crossing.json` for the
[view along 靖国通り](visuals/city/ichiban-crossing.jpg). Left is the first
version of the four entrances at `491a1d0e`. Right is the correction. A box
in a gate is centred in its frame. Its last argument selects the faces to
draw. Treating that bit mask as a distance put a footing 31 m out in the
road while the post's collision shape stayed on the pavement.
`cityLandmarks.test.ts` checks depth from the gate plane and a buried foot
at each collision post as well as clearance and width.

### The end of the tower on セントラルロード

The survey uses a middle height of 65 m for this 4,045 m² building. Its
37 roof polygons include the real 130 m summit. `cinema.ts` locates the
11.93 m edge shared by the summit and the 41.6 m terrace, where the street
looks directly at the narrow end of the hotel. We leave the footprint and
the heights in the pack alone. [The architect describes the floors and the facade](https://www.takenaka.co.jp/news/2015/04/02/index.html).
The hotel name, theatre bills and colours in our scene are our own.

The [lighting supplier](https://www.colorkinetics.co.jp/works/979) specifies
99 light points on each of 57 rows. In the 1,280 × 1,920 night photograph,
the mean green signal in columns 628 through 762 peaks on 56 lines at
rows 74 through 1137. For comparison with the 2,586 × 4,200 daylight
view above, let `t = (row - 74) / 1063` and use
`y = 325 + 1778 * 1.042 * t / (1 + 0.042 * t)`. The lower edges of the
visible lit courses line up to 0.81 px RMS after fitting. The remaining
course around y = 487 appears dark. We estimate the panel heights from
the span between the upper corners and the terrace, rows 291 to 2211.
The metal returns, colours and mounting depth are estimates too.

Each lit row is a tapered strip. The blue changes towards violet lower
down the tower. The 56 strips add 224 triangles at night to
the existing sign mesh. Its daytime draw range ends before them. Tests
check the backing at three points on each strip on both the tile and the
far model. The game shows one lighting state. We do not animate the show.

The strip centres follow the measured rows. Their widths describe the
light scattered over the metal near each source. We increase the half
width from 0.27 m towards 0.67 m near the base, leaving at least 3.4%
of the space between two adjacent centres clear. Each strip has a
central colour and two dimmer edges. Matching ink and paper colours
keep the light independent of the text in the shared sign atlas.

To compare the three thirds of the display in the same projection, run
the following after capturing the night view. Keep the original 1280 ×
1920 supplier photograph outside Git. The tool checks the JPEG digest,
camera, tile errors and street data. It also accepts the corresponding
trial records from `city-look.cjs` with `TRY`.

```sh
bun tools/city/tower-light.ts "$D/after/night-tower.jpg" "$D/after1.log" "$D/toho_Nacasa_7909.jpg"
```

The comparison uses the middle two thirds across the face and the
covered fraction of each photograph row at the game's pixel scale.
These are display values in the finished JPEG. Exposure, foreground
trees and the treatment of bright points differ between views.

In the WebGPU build, at medium quality and 1280 × 720, the 90th
percentiles for the upper, middle and lower sections of the tower
are 97.7, 90.9 and 90.5. At the same scale the reference gives 96.7,
88.0 and 90.8. The lower shadows remain darker in the game (10th
percentile 10.1 against 16.0). See the comparisons of
[Central Road](visuals/city/central-road.jpg),
[the four entrances](visuals/city/entrances.jpg) and
[the east station building](visuals/city/east-station.jpg).

Both additions to the station depend on the measured positions and outlines,
checked by `citySquares.test.ts`. If a new pack changes them, align them with the
survey again. `cityLandmarks.test.ts` checks the entrance steel, clearance, and
whether real geometry backs each sign on both faces. To check the sight line of
a camera before running the game, use
`bun tools/city/view-rays.ts ../docs/realism/views/entrances.json east --scan`
in `frontend`. This checks static tile meshes only. For the pictures use
`CLOCK=1798099792 VIEWS=@../docs/realism/views/entrances.json TOD=night,dawn QUALITY=medium W=1280 H=720 node tools/city-look.cjs <out>`.
`SWIFTSHADER=1` selects bundled Chromium on WebGL 2 for a visual check. Use real
hardware for timing.

With both game builds, use the same new copy of the tools, same views and same
clock. Run the previews one at a time. Point `URL` at the appropriate one and
set `D` to a local directory outside Git. Keep screenshots in `$D/before/`
and `$D/after/`, stdout in `$D/before1.log`, `$D/after1.log`, etc. Use
`ONLY=ichiban,sakura` or `TOD=night` to split the capture. Then run the
following from `frontend/` in the modelling container.

```sh
node tools/city/entrance-review.cjs "$D" --check
node tools/city/entrance-review.cjs "$D" --sheets
bun tools/city/weigh.ts -813,680 -694,715 -811,908 -811,886 -719,558 -978,715 --street --audit
```

The first command matches the JPEGs to the logs, checks for identical renderer,
projection, camera, time and detail, and tests `$D/review.html` at two widths.
Keep the line with the renderer from the start of each capture in the log.
The clock controls the display, but the street traffic can differ.
Open the file locally to compare the images. The second also writes three game-only sheets
under `docs/visuals/city/`. The last reports static mesh size and collision
data per changed tile, with an unchanged tile to the west as a control. Use the
same script on both source trees, with and without `--ultra`. Post height can
change while the footprint stays fixed. Geometry counts exclude instances and
the separate screen batch. They do not measure frame time.

## 4. Rules for anything added

1. **As it is there.** Sizes, places and colours as in Tokyo; signs and markings by 道路標識令; no real brand, shop or
   company name, no logo, no English slogan. If in doubt, leave it out.
2. The workers' code stays DOM-free and deterministic. A tile is built in under ~60 ms on the owner's machine (`CityStream.stats`).
3. Lengths in metres in the game, centimetres in the files. A change of the files' content raises `FORMAT`.
4. TSL node materials only; statements only inside a `Fn`; at most 16 textures a fragment shader (the ground is near
   that); no material per tile, no texture per tile.
5. Whatever can be hit has a collider (`stops`, `posts`), whatever cannot does not stand in the way.
6. What moves goes by the clock everybody shares, never by a message or `Math.random`.
7. Look at it: `node tools/city-look.cjs <dir>` (`VIEWS='[["name",[x,y,z],[x,y,z],{"on":"road"}]]'`, `TOD=night,dawn,rain`,
   `QUALITY=medium`, `COST=1`, `QUERY='?webgl=1'`, `PICK='x,y'` = which mesh and place is behind that pixel), from the road and from above, and drive it (`tools/city/drive.ts`).
   Views from the driver's seat in the proper lane of a street, by its name: `npx tsx tools/city/eyes.ts '<label>:靖国通り@x,z>x,z' …`
   (`--names=60` lists the names) → JSON for `VIEWS=@<file>`.

## 5. The loose things of the streets

Bicycles, boards before shops, lit stands, banners, plants, beer crates, barrels, refuse under its net, cones, rubber
poles, umbrella stands: 21 kinds that stand about and can be knocked over (`src/game/city/things/`). **Their
release switch is `citythings`** (`release.ts`, `backend/config/game.ts`; on since v3.8.0; pictures `docs/visuals/city/things-sheet.jpg`,
`things-streets.jpg`): with it off a tile holds not a byte of them and nothing is loaded, built or drawn. The workers are
told with their greeting (`Hello.strewn`), `buildNear` takes it as its last argument. At quality low there are none.

**Which** (`kinds.ts`: size and weight of each, and where the figures are from). What the ward's streets show; each is
as large and as heavy as a real one. **Where** (`strew.ts`, in the tiles' workers, from the survey and dice that belong
to the place: the same for everybody). While the houses are built they tell what is before them (`spots.ts`: doors,
panes, gates, stairs, places for cars, machines). A thing stands on private ground or reaches at most 0.9 m out from a
wall; on a pavement else only in the 1.2 m behind the kerb where the poles are, so the middle is free for those who
walk; in a lane without a pavement it stands up to 0.62 m out on the road, if a car still gets past. Never on tactile
paving, a crossing or the pavement before it, never before a door, a gate, a garage, a stair, a machine or a stop, never
on ground steeper than 13 %, never through a wall, a pole, a fence or another thing (`Room`), never where one of the
town's cars stands parked (`Things.parked`). The time of day and the weather switch groups on and off, a lower quality
leaves some out: a thing is never somewhere else. Refuse is out in the morning only (a few heaps by night where the bars
are); of the boards most are out in the evening; in the rain few are, the banners are taken in and umbrella stands put out.

What stands on a tile (128 m × 128 m), morning / night / rain (pack 51c705b5b347): 歌舞伎町 161 / 146 / 156, 神楽坂
143 / 125 / 134, 荒木町 139 / 121 / 124, 矢来町 127 / 114 / 115, 高田馬場 116 / 103 / 107, 北新宿 114 / 103 / 104, 新宿
109 / 99 / 103, 百人町 95 / 84 / 86, 大久保 83 / 78 / 79, 西早稲田 81 / 70 / 71, 四谷 72 / 61 / 64, 西新宿 71 / 63 / 66;
on the average of all 1,868 tiles with houses 84 / 75 / 77. On 100 m of a street: 神楽坂通り 49 / 44 / 46, 大久保通り
21 / 18 / 19, 中井通り 22 / 19 / 19, 早稲田通り 20 / 16 / 17, 新宿通り 15 / 13 / 14, 明治通り 11 / 9 / 10, 靖国通り 8 / 6 / 7,
議事堂通り 3 / 3 / 3 (a divided avenue counts for each of its carriageways). In the whole ward about 170,000 (quality high
shows 88 % of them, medium 62 %), a third of them bicycles, a third plants. Most stand round (−627, 627): some 2,900
within 142 m.

`npx tsx tools/city/things.ts --every=1` counts them by quarter, `… things.ts 靖国通り 大久保通り` along streets.

**How they are drawn** (`Things.ts`, `ThingsView.ts`, `shapes.ts`). All shapes lie in one table of corners, in pieces of
32 triangles; a thing is a record of 16 numbers in a texture; a frame's picture is a list of (thing, piece). So whatever
stands about is three draw calls: what is solid, what is thinner than a pixel or lets light through (spokes, wire, nets:
blended, a cut-out of them flickers) and the dark on the ground; and one in every shadow map. No mesh, material, texture or
light per thing or per tile, nothing made while driving; three levels of detail; small ones go from 45 m, tall ones at
110 m, pixel by pixel. A tile's things have records only while it is within 122 m (`ENTER`, `LEAVE`;
`cityThingsView.test.ts` holds the densest place against `MOST_THINGS`, `MOST_DRAWN`, `MOST_CAST`). They take the light
of their place as the street furniture does. A lit stand shines as the signs on the houses do (`FACADE.sign`); its light
on the pavement is worked into the tile's light map as theirs is, and stays there when the stand has fallen. The street
lamps have no shadow maps of what is loose: the ground under a thing is darkened by a soft patch, and by its shade in
the light of the one lamp that lights its place most (`ThingsView.dark`; height and density of each kind in `UNDER`,
`Things.ts`). They are not in the cars' mirror images.

**Knocked over** (`Shoves.ts`, on Rapier's bodies in the town's own world; its header says why it is made as it is). A
vehicle never meets a thing with its own body, it would ride up on it or jam: every vehicle pushes a *blade* before it,
a kinematic body round as its nose, that meets nothing but things (`GROUP_THING`), and what that costs is taken off the
player's own speed, at most 1.6 m/s at a time. A cone is not felt, a row of bicycles is. Things within reach of a
vehicle (≤ 64 at once, only near one) have a body that waits outside the physics (disabled, not asleep) and becomes part
of it in the step in which something touches it; what falls against the next one starts that too. What a vehicle pushes
along for longer goes under it. Rubber poles bend and come up again. Other players' vehicles and the town's own cars
knock things over as well, within 45 m of the player. **Nothing of it is sent:** what lies on one's own screen is one's
own, and it stands again once its place and the place where it lies have been out of sight for 14 s. In the photo mode
and in a pause everything stands still. What is heard (`knocks.ts`: short knocks by material, worked out, no recordings)
goes through the effects' bus under the vehicle's own sound.

What a vehicle loses (`cityShoves.test.ts` holds the bounds): a car of 1.5 t at 12 m/s 0.04 m/s to a cone, 0.2 to a
bicycle; to twelve bicycles abreast 0.5 m/s at 6 as at 15 m/s, a motorcycle 0.3 to 0.5, a train or a tank less than 0.1;
to a row of twelve it meets end on at 10 m/s the car 1.6, the motorcycle 3.3 in all. No vehicle tilts, jams or is
stopped, at Mach 1 neither. Loudest quarter second from the chase camera, dB(A): refuse bags −37, a cone −34, a bicycle
−34, crates −33, a lit stand −32, twelve bicycles at 50 km/h −27, under the car's own −23 to −25 under power.

What it costs (12-25, RX 5700 XT, ultra, 1920 × 1080, five dense streets, the things there and gone in turn): 0.2 to
0.5 ms of a frame's 6 to 10 ms on the graphics card. On the page, timed where it is done: 0.1 to 0.35 ms for the list of
what is in the picture, 0.3 to 0.7 ms for the four to six draw calls, on a machine with twenty other jobs, where every
draw call took 70 to 110 µs instead of 30; while twelve bicycles fall at once each step of the physics takes 0.55 ms
longer there. (A profile that finds more under their first draw call has the town's shadow maps in it: three.js draws
those inside whichever call comes first.) 1.5 MB are fetched with the town, not before; a worker's first tiles take 4 %
longer.

**After a change.** Of a shape: `BLENDER=<bin> node tools/blender-models.cjs things` (`tools/blender/things/`). Of a
picture: `FONTS=<dir> node tools/city/things-atlas.cjs`. Of a sound: `npx tsx tools/city/knocks-wav.ts [<dir>]`, against
the figures of `tools/rain-mix.ts`. Of where they stand: `cityThings.test.ts`, `things.ts`. Of what vehicles do:
`cityShoves.test.ts`. Look at it with `node tools/city/things-sheet.cjs kinds|streets <out.jpg> [<views.json>]` on a
build that has them. Live: `game.city.things.count`, `.shoves.count`, `.tune` (how dark, how bright a lit stand, the
wind).
