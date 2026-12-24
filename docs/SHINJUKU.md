# Shinjuku: the city of the free mode

The free mode (フリーモード) is driven in the whole of Shinjuku-ku, Tokyo: every street, every building's outline and
height, the ground as it was surveyed. This file says where that comes from, how it is made into files the game
streams, how it is built and drawn on the player's machine, and what a new part of it has to keep to.

- Tools (Node, run by hand): `frontend/tools/city/`. Result: `frontend/public/city/shinjuku/` (about 10 MB, committed).
- Runtime: `frontend/src/game/city/` (no React), started by `Game.buildCity` / `Game.startRoam`.
- Free mode's server and networking: `backend/app/Services/RoamStreet.php`, `src/game/roam/`, `src/game/net/RoamNet.ts`,
  `src/store/roam.ts` (their file headers say how they work).

## 1. The sources and what their licences ask for

| What | From | Licence | What it asks for |
|---|---|---|---|
| Outlines, heights, storeys, uses, roofs, the roads' surfaces, bridges | PLATEAU 3D都市モデル 新宿区 2025年度 (CityGML), and the buildings and roads of the squares around it (渋谷区, 中野区, 豊島区, 文京区, 千代田区, 港区 …, by the public catalogue `api.plateauview.mlit.go.jp/datacatalog/citygml/m:<squares>`) | PDL 1.0 (compatible with CC BY 4.0) | name the source and that it was processed; never as if the ministry had made it |
| Streets, lanes, directions, signals, crossings, rails, parks, names | OpenStreetMap | ODbL 1.0 | "© OpenStreetMap contributors"; the data derived from it (the files under `public/city/`) stays under the ODbL |
| Heights of the ground | 国土地理院 標高タイル (DEM5A / DEM5B) | 国土地理院コンテンツ利用規約 | name the source and that it was processed |

The game shows this in the free mode (map screen) and in About:

> 出典：国土交通省 PLATEAU（https://www.mlit.go.jp/plateau/）・国土地理院 標高タイルを加工して作成 ／ © OpenStreetMap contributors

Only numbers are taken: outlines, heights, kinds, places. **None of the survey's models or textures reach the game**;
every wall, window, shop, sign, pole and road marking is made by our own generator, every shop's name is invented.

## 2. Making the files

```
CITY_SRC=<dir, ~5 GB> npx tsx tools/city/fetch.ts                       # downloads, once
CITY_SRC=<same> CITY_WORK=<dir, ~3 GB> npx tsx tools/city/run.ts        # all steps, ~3 min
CITY_SRC=… CITY_WORK=… npx tsx tools/city/run.ts levels pack            # from one step to another
CITY_WORK=… npx tsx tools/city/check.ts                                 # nothing on the road, no paint beside it
CITY_SRC=… CITY_WORK=… npx tsx tools/city/drive.ts r34,e231 --km=2      # drives through it without a screen
```

`CITY_SRC` holds `citygml_2025.zip`, `gml/`, `codelists/` and `osm/{b_roads,b_misc,bound,sights}.json`. Steps, in order
(`run.ts` runs those of one row side by side; each writes its own messages to `CITY_WORK/log/<step>.txt`):

| Step | Does |
|---|---|
| `extract`, `dem` | the survey's objects as plain JSON lines in the game's metres; the elevation tiles → a 2.5 m grid |
| `ground` | the kind of ground (`KIND`) of every 25 cm from the surveyed road surfaces, lots, parks, water; the kerbs' and pavements' edges laid as straight runs through the survey's bumps (`edges.ts` → `share.bin`, `all.bin`: how much of a cell lies on the road's side) |
| `levels` | the ground's heights on a 2 m lattice: streets level across and smooth along, kerbs, bridges and underpasses kept apart |
| `surface` | what lies under bridges, what is open over an underpass; tidies the edges |
| `tiles` | the borders between the kinds as polylines, per tile of 128 m; whose the ground round the buildings is and what covers it (`parcels.ts`: no open data has the parcels, so what lies straight before a front down to the street is that building's, and a gap is halved) |
| `houses` | outlines, storeys, uses, which walls look on which street, surveyed roofs, the skyline |
| `roads` | the network: lanes, edges, junctions, signals' controllers, stop lines, turn arrows; `deckways.json` |
| `marks` | the paint: lines, crossings, stop lines, writing |
| `props` | what stands there: signals, lamps, poles and wires, trees, signs, guide signs, stops, hedges, guard pipes; names |
| `decks` | the decks of the bridges as polygons with the streets they carry |
| `pack` | everything → `public/city/shinjuku`: a gzipped file per sheet, `roads.bin`, `far.bin`, `tops.bin`, `index.json` |

`src/game/city/format.ts` is the one place where the files' content is written down; writer and reader share it.

The pictures are made by scripts of ours, run by hand (`FONTS=<dir of the OFL fonts>`: which ones, in `docs/ASSETS.md`):

| Script | Makes |
|---|---|
| `boards.cjs` | the guide signs' and junction plates' faces, from the pack's `index.json`: **run it after every new pack** (`cityStreets.test.ts` fails while the two do not match) → `public/textures/city/boards{,-1k}.webp`, `src/game/city/boards.json` |
| `signs.cjs` | the shops' signs, tenants' plates, traffic signs, the advertisements on poles and under hydrant signs, timetables (invented names only) |
| `leaves.cjs` | a tile of azalea leaves: brightness, slopes, which leaves stand outermost |
| `visions.cjs` | the great screens' films and the words on the gates of 歌舞伎町 (`NIGHT=`, `DAWN=`: two pictures of our own courses, from `tools/shots.cjs`) → `visions{,-1k}.webp` |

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
- **far sheets** (512 m; to 1250 m): bare bodies on a coarse ground (`buildFar`), without the tiles that stand near;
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
`docs/visuals/city-trees/`. **They are behind the release switch `citytrees`** (`release.ts`; off until the owner has
seen the pictures): without it nothing of them is loaded, built or drawn, the hedges are whole bodies and `things` is
empty. A check build has them with `VITE_CITYTREES=1 npm run build`, a tool with `CITYTREES=1 npx tsx tools/city/…`; the
workers are told with their greeting (`Hello.planted`), `buildNear` and `buildFar` take it as their last argument.

**What is only once in the city** (`landmarks.ts`): the great screens at 新宿駅東口, 大ガード西, 高田馬場 and the four gates
of 歌舞伎町, a list of places by hand. Their steel and the light they throw on the street are made in the tile they stand
in; their moving pictures are one mesh for the whole city (`Visions.ts`, one draw call). What a screen shows follows from
the clock, so everyone sees the same. The heights in the list are above the sea and were read off the present pack:
`cityLandmarks.test.ts` fails when a screen is no longer flat on its wall, or a gate's posts stand on the carriageway,
after the ground or the houses have changed. No other sign hangs where a screen does.

**Draw calls**: about five a tile, 35–40 near tiles, 30 sheets: ~200. A part that would add one per tile has to be worth
it; one that would add one per object is out. **Triangles**: 1.0–1.9 M at ultra now.

**The ground under the wheels** (`CityPhysics`): a wheel asks the survey, not a mesh (`castGround` → `surface`): the
lattice + how far the kind of ground stands above it, eased over a kerb, and the decks and underpasses there. Bodies
meet colliders: walls (`stops`), posts, and the ground's mesh once a vehicle lies on its side
(`PhysicsWorld.wheelsOnly`). Colliders stand within 70 m of the simulated vehicles only (`CityPhysics.round`).

**Light.** 255 street lamps at a time are in the lamp field (`lamps.ts`; the nearest, each with a small depth map so that
houses throw shadows, and a list of the cells it can see). Its grid is the town's own: 256 × 256 cells of 4 m round the
player, and a cell lists the eight lamps that light it most (four on medium and low; a course's: the four nearest). With four, straight edges
crossed the junctions: the lamp a cell had no room for gave it hardly any light, but dry asphalt at a flat angle throws
some ten times as much of a lamp ahead at the eye as it scatters. The light of shop fronts and signs on the street and
what a house takes of the sky are worked out per tile in the worker (`light.ts`) and read from the light atlas
(`CityLight.ts`, `render/cityLight.ts`). No light is ever added to the scene for the city (AGENTS.md, "What makes the
picture stand still").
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

**No pedestrians**, on purpose: people race through these streets.

## 4. Rules for anything added

1. **As it is there.** Sizes, places and colours as in Tokyo; signs and markings by 道路標識令; no real brand, shop or
   company name, no logo, no English slogan. If in doubt, leave it out.
2. The workers' code stays DOM-free and deterministic. A tile is built in under ~60 ms on the owner's machine (`CityStream.stats`).
3. Lengths in metres in the game, centimetres in the files. A change of the files' content raises `FORMAT`.
4. TSL node materials only; statements only inside a `Fn`; at most 16 textures a fragment shader (the ground is near
   that); no material per tile, no texture per tile.
5. Whatever can be hit has a collider (`stops`, `posts`), whatever cannot does not stand in the way.
6. Look at it: `node tools/city-look.cjs <dir>` (`VIEWS='[["name",[x,y,z],[x,y,z],{"on":"road"}]]'`, `TOD=night,dawn,rain`,
   `QUALITY=medium`, `COST=1`, `QUERY='?webgl=1'`, `PICK='x,y'` = which mesh and place is behind that pixel), from the road and from above, and drive it (`tools/city/drive.ts`).
   Views from the driver's seat in the proper lane of a street, by its name: `npx tsx tools/city/eyes.ts '<label>:靖国通り@x,z>x,z' …`
   (`--names=60` lists the names) → JSON for `VIEWS=@<file>`.
