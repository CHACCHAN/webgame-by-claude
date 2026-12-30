// One tile, one sheet or the far view of the city as arrays for the graphics card and the physics (DOM-free: this is
// what the city's workers run, and what the tools measure).
import { RELEASED } from '../release';
import { bands, looksBy } from './bands';
import { addBanks } from './banks';
import { fitIron, stationIron, type Railing } from './eastRailings';
import { addKitaGarden, kitaGarden } from './kitaGarden';
import { addNarukoBed, narukoBed } from './narukoBed';
import { addFlowerBed, flowerBed } from './tochoBeds';
import { plazaPaving } from './tochoPaving';
import { keioStairFoot } from './keioPortico';
import { addWestRotary, westPaving, westShelter } from './westRotary';
import { FLOOR, KIND, LATTICE, LEVEL, PER, POINTS, PROP, RUN, SHEET, TILE, TREE, type Border, type Prop, type Roads, type Run, type Sheet, type Tile, type Tops } from './format';
import { addParts, addPartsFar, joints } from './bridges';
import { feetOf } from './covers';
import { eastPaving } from './eastSquare';
import { Floors, storeys, type FloorCells } from './floors';
import { addLandmarks, screened } from './landmarks';
import { shineOf } from './lampLevel';
import { lampDepths, lampSights, roofsRound, tileLight, type TileLight } from './light';
import { KERB, RAISE, groundMesh, overCells, standing, tileOf, triangulate, upAt, type GroundMesh, type GroundOptions, type Mesh2, type Relief } from './ground';
import { Walls, addBuilding, lookFor, type HouseOut } from './houses';
import { yanagiAt } from './yanagiPlan';
import { addYanagi } from './yanagi';
import { levelApron, pavedBank, paveVerge } from './tsunohazuPlan';
import { yamateGate } from './yamateGate';
import { clearYamateLip, seatYamateJoint } from './yamateRamp';
import { clearRamp, gradeTsunohazu, hasPassage, paveTsunohazu } from './tsunohazuPassage';
import { addTsunohazu } from './tsunohazuUnderpass';
import { arcadeOf } from './omoidePlan';
import { addArcade } from './omoide';
import { kerbPaint, laneColours } from './laneColours';
import { redLamps } from './redlamps';
import { Layer, covers, digs, kerbs, paintRoad, tactile } from './paving';
import { letDown } from './kerbDrops';
import { addLDeck } from './lDeck';
import { halcStands } from './halcStands';
import { addHalcWalk } from './lDeckFront';
import { byStair, hasHalcWalk } from './lDeckFrontPlan';
import { hasLDeck } from './lDeckPlan';
import { straightened } from './kerbLines';
import { bankShrubs, parkShrubs } from './bankGreen';
import { layNarukoWalk } from './doorApron';
import { doorBeds } from './doorBeds';
import { gradeNarukoVerge } from './narukoVerge';
import { plantFootprints, type PlantGround } from './plantFootprints';
import { moundsOf, tellSeams, tellYards } from './mounds';
import { nearness } from './nearness';
import { layWays, tread } from './parks';
import { Dice, Solids, Wires, hash, linear, small, type Buffers } from './mesh';
import { drops } from './relief/drops';
import { lines, tangle } from './relief/lines';
import { Relief as Parts } from './relief/parts';
import { atRoots, fringe, weeds } from './weeds';
import { layJobs } from './roadJobs';
import { azaleas, beds, treeRows, treesOf, STREET_TREES, type Tree } from './planting';
import { addRailway, addRailwayFar, beds as trackBeds } from './railway';
import type { Boards } from './signs';
import { addCarParks } from './carParks';
import { addNotices } from './notices';
import { addHoardings, addNoses, addStations, hoarded } from './squares';
import { LAMP, addRun, addThing, type StreetOut } from './street';
import { addStructures } from './structures';
import { omePavement } from './omePlan';
import { nishiRampGround } from './nishiJctPaint';
import { omePaint } from './omeLanes';
import { narukoCrossings } from './narukoCrossings';
import { gradeGallery, inEastMouth } from './omePassage';
import { addOmeGuard } from './omeGuard';
import { addSignRing } from './signRing';
import { Spots } from './things/spots';
import { strew } from './things/strew';
import { markerLevel, oiwakePosts } from './southeastLot';
import { addGyoenGate } from './gyoen';
import { gyoenRuns } from './gyoenLot';
import { splitGrade, splitRail, yotsuyaSplit } from './yotsuyaSplitLot';
import { splitStops, yotsuyaBollard } from './yotsuyaSplit';
import { yotsuyaCurb } from './yotsuyaCurbLot';
import { crown as cornerTree, yotsuyaVerge } from './yotsuyaVergeLot';
import { vergeFixture, vergeWalk } from './yotsuyaVerge';
import { civicFixtures, civicTrees, civicWalk } from './yotsuyaCurb';
import { displayLot } from './gyoenDisplayLot';
import { addGyoenDisplay } from './gyoenDisplay';
import { gyoenIsland } from './gyoenIslandLot';
import { layIsland, railIsland } from './gyoenIsland';
import { GYOEN_GRADE_POINTS, gradeGyoenMouth, gyoenApproach, gyoenLimit, joinGyoenCut } from './gyoenTunnelLot';
import { lightFacts, type LightFacts } from './transport';
import { INDOORS, addClosed, addLights, addPortals, daylightOf, frontsOf, roofUnder, roofsOf } from './tunnels';

/** cells of the ground's raster along a tile's side (50 cm each) */
export const RASTER = 256;
/** a bit in its kinds: the ground steps at this cell or near it (`standing`) */
export const STEPS = 128;
/** pieces along a tile's side that know their quarter */
export const QUARTERS = 8;

export interface NearTile {
  ground: Buffers;
  walls: Buffers;
  solids: Buffers;
  /** x0, z0, x1, z1, y0, y1 per wall one can run into (m from the tile's corner) */
  stops: Float32Array;
  /** KIND (and STEPS) and how far the ground stands above the lattice (cm), every 50 cm */
  kinds: Uint8Array;
  raise: Int16Array;
  /** the floors over and under the ground, as the wheels find them (`floors.ts`) */
  floors: FloorCells[];
  /** the ceilings of tunnels, passageways and the station square, which keep the rain off (`tunnels.ts` `roofsOf`) */
  roofs: number[];
  /** which quarter each piece of `QUARTERS` × `QUARTERS` belongs to: that of the house nearest to it (index into the city's names, 0: no house) */
  towns: Uint16Array;
  /** lamps, poles, signals …; what only matters close by: guard pipes, hedges; the lines from pole to pole */
  tall: Buffers;
  little: Buffers;
  wires: Buffers;
  /** lamps, LAMP numbers each (`street.ts`); x, z, radius, height of what stops a vehicle, and how high its foot is (m) */
  lamps: Float32Array;
  posts: Float32Array;
  feet: Float32Array;
  /** the posts of the level crossings whose arms move: x, y, z, `a`, `p` (`street.ts`) */
  gates: Float32Array;
  /** what is drawn from models (trees, the azaleas of the planting strips): THING numbers each (`planting.ts`) */
  things: Float32Array;
  /** what stands loosely in its streets and can be knocked over: PUT numbers each (`things/`); not there while that is not open */
  loose?: Float32Array;
  /** the light and the shade in its streets; per lamp the cells it sees and what stands in its light (`light.ts`) */
  light: TileLight;
  /** what the finer light of quality ultra is worked out from (`transport.ts`), or null */
  facts: LightFacts | null;
  /** what each place of its ground is near to (`nearness.ts`); not there where the ground is laid plainly */
  nearness?: Uint8Array;
  /** what its shops and signs shine, for how bright the lamps burn beside them (`lampLevel.ts`); null without the finer light */
  shine: Float32Array | null;
  /** the rooms behind its fronts of glass (`rooms/fronts.ts` `FRONT_NUMBERS`) */
  fronts?: Float32Array;
  sights: Uint8Array;
  depths: Uint8Array | null;
  /** the ground and the floors alone, without what is laid on them: so many of the last indices, and of the first points, of `ground` */
  solid: number;
  points: number;
  /** what sticks out of the houses, PUT numbers each (`relief/parts.ts`), where it was asked for */
  relief?: Uint32Array;
  /** how many of them, the first ones, are seen from far off */
  afar?: number;
  /** the lowest and highest point (m) */
  low: number;
  high: number;
}

/** 0 … 1 how lively the quarter of a building is by night, by its town's index */
export type Life = (town: number) => number;

/** what the light needs: the roofs of the whole city, the way to the sun or the moon, whether the lamps throw shadows */
export interface Lighting {
  tops: Tops | null;
  key: readonly number[];
  depths: boolean;
  /** the finer light is wanted (`transport.ts`) */
  finer?: boolean;
}

/** the outlines of the houses in tile `k` of a sheet and in those round it (cm, from the tile's corner) */
function outlines(sheet: Sheet, k: number): number[][] {
  const list: number[][] = [], i = k % PER, j = Math.floor(k / PER);
  for (let b = Math.max(0, j - 1); b <= Math.min(PER - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(PER - 1, i + 1); a++) {
    const X = (a - i) * TILE * 100, Z = (b - j) * TILE * 100;
    for (const h of sheet.tiles[b * PER + a]?.buildings ?? []) if (h.build !== 3) list.push(a === i && b === j ? h.ring : h.ring.map((v, q) => v + (q & 1 ? Z : X)));
  }
  return list;
}

/**
 * `planted`: with its trees and azaleas and what they stand in; without them its hedges are plain bodies and `things` is empty.
 * `strewn`: with what stands loosely before its houses; without it the lit stands and the pots there are part of the walls.
 * `relieved`: what sticks out of its houses comes as parts (`relief/`), not as plain boxes in the walls' own meshes.
 * `near`: with what each place of its ground is near to, by the town's streets.
 * `survey`: collect roots before checking the neighbouring sheets for the offline index (tools/city/plant-edges.ts).
 */
export function buildNear(sheet: Sheet, k: number, life: Life, lit: Lighting = { tops: null, key: [0, 1, 0], depths: false }, boards: Boards = { guides: [], plates: [] }, planted = RELEASED.citytrees, strewn = RELEASED.citythings, relieved = false, near?: { roads: Roads | null }, survey?: PlantGround['survey']): NearTile | null {
  const { tile: original, h } = tileOf(sheet, k);
  if (!original) return null;
  const corner: [number, number] = [sheet.i * SHEET + (k % PER) * TILE, sheet.j * SHEET + Math.floor(k / PER) * TILE];
  const split = yotsuyaSplit(original, corner[0], corner[1]), civic = yotsuyaCurb(split, corner[0], corner[1]);
  const told = yotsuyaVerge(sheet, k, civic, true);
  const lanes = yanagiAt(told);
  const seed = Math.imul(sheet.i * 4096 + sheet.j * 64 + k, 0x9e3779b1);
  const surveyed = omePavement(told, corner[0], corner[1]);
  const portal = joinGyoenCut(sheet, k, surveyed);
  const tile: Tile = { ...portal, borders: straightened(portal.borders) };
  const laid = letDown(tile), m = triangulate(tile, h, laid), yellow = near?.roads ? kerbPaint(near.roads, corner[0], corner[1]) : undefined;
  if (surveyed.borders !== told.borders) gradeGallery(m);
  gradeNarukoVerge(m, corner[0], corner[1]);
  if (portal !== surveyed) gradeGyoenMouth(m);
  // (where the kerb is let down for those who cross it bears no paint)
  const paint = yellow && ((x: number, z: number) => (laid.drops && laid.drops.at(x, z) > 0.15 ? 0 : yellow(x, z)));
  if (lanes?.railSide && !lanes.above) levelApron(m);
  const passage = hasPassage(tile);
  if (passage) gradeTsunohazu(m, k === 8);
  const g = groundMesh(m, h, false, corner, paint, near?.roads ? looksBy(near.roads, corner[0], corner[1]) : undefined), { kinds, raise } = rasterOf(m, h), trodden = tread(kinds, RASTER, STEPS, tile);
  if (lanes?.railSide) paveVerge(g,!!lanes.above);
  if (passage) paveTsunohazu(g, k === 8);
  const layer = new Layer(m, (x, z) => upAt(h, x, z)), cell = (TILE * 100) / RASTER;
  digs(layer, tile.borders, seed, tile.glyphs);
  covers(layer, tile, seed), layWays(layer, tile, !!near);
  kerbs(layer, laid.drops?.borders ?? tile.borders, seed, paint);
  if (passage && k === 8) clearRamp(layer);
  const kindAt = (x: number, z: number) => (x < 0 || z < 0 || x >= TILE * 100 || z >= TILE * 100 ? -1 : kinds[Math.floor(z / cell) * RASTER + Math.floor(x / cell)] & 127);
  if (near) bands(layer, tile.borders, g.seams);
  const crossing = narukoCrossings(layer, tile, corner);
  const walk = split === civic ? crossing?.walk ?? tile : civicWalk(tile, layer);
  tactile(layer, told === civic ? walk : vergeWalk(walk, layer, k === 11), kindAt);
  const markings = portal === surveyed ? omePaint(sheet, k, crossing?.road ?? tile, layer) : gyoenApproach(tile);
  paintRoad(layer, nishiRampGround(layer, markings, corner));
  const limit = gyoenLimit(sheet, k, tile);
  if (limit) paintRoad(layer, { lines: [], bars: [], glyphs: [limit] });
  if (near?.roads) laneColours(layer, near.roads, corner[0], corner[1], crossing?.arrow), layJobs(layer, near.roads, corner[0], corner[1]);
  const island = gyoenIsland(corner[0], corner[1], told);
  if (island) layIsland(layer, !!near);
  const floors = storeys(tile, corner, seed), lies = new Floors(floors), fronts = frontsOf(tile.parts), daylight = daylightOf(fronts);

  clearYamateLip(corner, told.borders, floors, kinds, RASTER, STEPS);
  seatYamateJoint(corner, told.borders, floors, h, kinds, raise, RASTER);
  const over = (x: number, z: number) => {
    const X = x * 100, Z = z * 100;
    if (kindAt(X, Z) < 0) return h.at(X, Z) / 100;
    const i = Math.floor(X / cell), j = Math.floor(Z / cell), q = j * RASTER + i;
    // (beside a step the lattice is a slope: there the cell's middle says how high it is)
    return ((kinds[q] & STEPS ? h.at((i + 0.5) * cell, (j + 0.5) * cell) : h.at(X, Z)) + raise[q]) / 100;
  };
  const things: number[] = [], walls = new Walls(), plain = lit.finer === false, street: StreetOut = { tall: new Solids(plain), low: new Solids(plain), wires: new Wires(), faces: walls, boards, lamps: [], posts: [], planted, fine: lit.finer ?? true, gates: RELEASED.cityline ? [] : undefined };
  const feet: number[] = [], put = (y: (x: number, z: number) => number) => {
    for (let i = feet.length; i < street.posts.length / 4; i++) feet.push(y(street.posts[4 * i], street.posts[4 * i + 1]));
  };
  const trees = planted ? rooted(treesOf(sheet, k), lies, over, (x, z) => kindAt(x * 100, z * 100)) : [];
  if (planted && split !== civic) trees.push(...civicTrees());
  if (planted && told !== civic && k === 15) trees.push(cornerTree);
  // (two tiles by two: a quarter has its pits alike)
  if (planted) beds(layer, tile, trees, hash(Math.floor(corner[0] / (2 * TILE)), Math.floor(corner[1] / (2 * TILE)), 77) < 0.5, kindAt, over, street.low);
  const halc = hasHalcWalk(corner[0], corner[1], tile);
  treeRows(halc ? byStair(trees) : trees, over, things);
  for (const t of trees) street.posts.push(t.x, t.z, STREET_TREES[t.species].stem * t.scale * t.girth, t.species === TREE.shrub ? 0.5 : 2.5);
  put(over);
  joints(tile.parts, layer, floors), trackBeds(tile.parts, layer, floors);
  eastPaving(layer, corner);
  westPaving(layer, corner);
  layNarukoWalk(layer, g, corner);
  // (all that is laid on the ground lies on it now)
  const ground = joined([{ g, layer }, ...floors.map(({ g: own, layer: laid, floor }) => ({ g: own, layer: laid, aloft: true, dark: floor.t === FLOOR.tunnel ? (x: number, z: number) => 1 - daylight(x, z) : undefined }))]);
  westShelter(ground.buffers, corner);

  const spots = strewn ? new Spots() : undefined, relief = relieved ? new Parts(corner[0], corner[1]) : undefined, hooks: number[] = [], ties: number[] = [];
  const out: HouseOut = { relief, hooks, ties, roof: roofsRound(sheet, k, lit.tops), walls, solids: new Solids(plain), low: street.low, stops: [], glows: [], names: new Map(), corner: [corner[0], corner[1]], street, spots, drape: (P, lift) => layer.drape(P, lift), taken: boards.marks && ((f) => screened(boards.marks!, corner[0], corner[1], f)) }, land = { kind: (x: number, z: number) => kindAt(x * 100, z * 100), y: over };
  const arcade = arcadeOf(told);
  if (hasLDeck(corner[0], corner[1], tile)) out.lDeck = true;
  for (const b of tile.buildings) if (b !== arcade?.house && !lanes?.above?.includes(b)) addBuilding(out, b, h, life(b.town), land);
  if (out.lDeck) addLDeck(out, true);
  if (out.lDeck || halc) addHalcWalk(out, true, halc);
  if (arcade) addArcade(out, arcade, over);
  if (lanes) addYanagi(out,lanes,over,passage);
  addGyoenGate(out, tile, over, true);
  // (the lamps that hang over a bridge or in a tunnel)
  const aloft: number[] = [], hung = (from: number) => {
    for (let l = from / LAMP; l < street.lamps.length / LAMP; l++) aloft.push(l);
  };
  const alive = tile.buildings.length ? tile.buildings.reduce((n, b) => n + life(b.town), 0) / tile.buildings.length : 0.2;
  for (const [i, p] of (tile.props.length ? tile.props : standIns(tile, kindAt)).entries()) {
    if (p.t === PROP.tree || p.ring) continue;
    const x = p.x / 100, z = p.z / 100, y = p.level === LEVEL.ground ? over(x, z) : lies.standing(p.level, x, z), a = (p.a / 128) * Math.PI;
    if (y === null || (p.level === LEVEL.ground && land.kind(x, z) === KIND.void) || (lies.above(x, z, y + 1.5) ?? Infinity) < y + 1.2 + tall(p)) continue;
    const lamps = street.lamps.length;
    addThing(street, { t: p.t, x, y, z, a, p: p.p }, seed ^ ((p.slot ?? i) * 7919), alive), put(() => y);
    if (p.t === PROP.subway) keioStairFoot(out, tile, p, y, over);
    if (p.level !== LEVEL.ground) hung(lamps);
  }
  addSignRing(street.tall, tile, corner[0], corner[1], over, street);
  put(over);
  const iron: Railing[] = [];
  for (const [i, r] of gyoenRuns(corner[0], corner[1], tile).entries()) {
    const on = r === splitRail ? splitGrade(over) : r.level === LEVEL.ground ? over : (x: number, z: number) => lies.standing(r.level, x, z) ?? over(x, z);
    const runSeed = seed ^ (i * 104729);
    if (flowerBed(r, corner)) addFlowerBed(street, r, on, runSeed);
    else if (kitaGarden(r, corner)) addKitaGarden(street, r, on, runSeed, things);
    else if (narukoBed(r, corner)) addNarukoBed(street, on, runSeed, things);
    else {
      for (const q of r.t === RUN.wires ? clear(r, lies, over) : [r]) addRun(street, { ...q, level: LEVEL.ground }, on, runSeed, stationIron(q, corner) ? iron : undefined);
      if (planted && (r.t === RUN.hedge || (r.t === RUN.fence && r.p === 2))) azaleas(r, on, runSeed, things);
    }
    put(on);
  }
  // The Yotsuya ends have a post and a hedge in place of flexible bollards.
  const noses = original === told ? tile.borders : tile.borders.slice(0, original.borders.length);
  addHoardings(street, tile.borders, over, out.stops, tile.borders.some(hoarded) ? outlines(sheet, k) : []), addNoses(street, noses, over), addStations(street, corner, TILE, over, out.stops), addCarParks(street, corner, TILE, over), addNotices(street, tile.borders, over, (x, z) => new Dice(seed ^ (Math.round(x) * 7919 + Math.round(z) * 104729))), put(over);
  if (relief) {
    const strung = tile.runs.flatMap((r) => (r.t === RUN.wires && r.level === LEVEL.ground ? clear(r, lies, over) : [])), poles = tile.props.filter((p) => p.t === PROP.pole && p.level === LEVEL.ground).map((p) => [p.x / 100, over(p.x / 100, p.z / 100), p.z / 100]);
    drops(relief, street.wires, hooks, poles, tile.buildings), lines(relief, street.wires, strung, poles, trees, tile.buildings, over), tangle(relief, street.wires, ties, tile.buildings);
  }
  const above = (x: number, z: number) => (land.kind(x, z) === KIND.void ? null : over(x, z)), roof = roofUnder(above), at = (y: number) => put(() => y);
  addStructures(out, { m, at: above }, floors, tile.parts, daylight), addPortals(out, fronts, roof);
  if (!yamateGate(out, sheet, k)) addClosed(out, street, tile.parts, at);
  const bridgeParts = addOmeGuard(out, corner[0], corner[1], tile, floors);
  const lamps = street.lamps.length;
  addParts(out, street, bridgeParts, land.kind, seed, at), addRailway(out, street, tile.parts, m, at, floors), addBanks(out, m, lies, tile.buildings);
  const halls = addLights(street, tile.parts, roof, (x, z, y) => {
    for (const v of lies.at(x, z, (t) => t === FLOOR.tunnel)) if (Math.abs(v - y) < 1) return v;
    return y;
  });
  const roofs = roofsOf(tile.parts, roof);
  if (passage) addTsunohazu(out, k === 8, halls, roofs);
  hung(lamps);
  const under = feetOf(street.lamps, LAMP, aloft, lies);
  for (const [l, hall] of halls) under.get(l)!.hall = hall;
  walled(tile.borders, out.stops, lies);
  if (out.covers) roofs.push(...out.covers);
  addWestRotary(out, corner, tile.borders, fronts, tile.props, roofs);
  if (boards.marks) addLandmarks(street, out.glows, boards.marks, corner[0], corner[1], TILE, over), put(over);
  const occupied = planted || near ? plantFootprints(tile.buildings, sheet, k, survey && []) : undefined;
  const mound = near && moundsOf(sheet, k);
  const frontsOfBeds = doorBeds(corner, spots, tile.buildings);
  if (mound) tellYards(ground.buffers.attributes.area.array, ground.buffers.attributes.position.array, ground.buffers.index, g.kind.length, mound, frontsOfBeds);
  tellSeams(ground.buffers.attributes.area.array, ground.buffers.attributes.position.array, g.kind.length);
  if (planted) {
    // (a park's way is no yard: beside it stand shrubs, on it none)
    const walked = !trodden ? kindAt : (x: number, z: number) => { const k = kindAt(x, z); return k >= 0 && trodden[Math.floor(z / cell) * RASTER + Math.floor(x / cell)] ? KIND.island : k; };
    // The bank's lattice still runs over the passage. Its old slope
    // must not sprout shrubs down on the new paving.
    const plantedKind = surveyed.borders === told.borders ? walked :
      (x: number, z: number) => inEastMouth(x / 100, z / 100) ? KIND.island : walked(x, z);
    const kind = lanes?.railSide ? pavedBank(!!lanes.above, plantedKind) : plantedKind;
    const place = { h, houses: tile.buildings, occupied, survey, kindAt: kind, y: over, corner, spots: frontsOfBeds, posts: street.posts, mound };
    bankShrubs(place, things), parkShrubs(place, things);
  }
  if (near) weeds({ houses: tile.buildings, occupied, survey, stops: out.stops, posts: street.posts, feet, kindAt, y: over, corner, alive, spots: frontsOfBeds }, street.low), fringe({ tile, kindAt, y: over, corner }, street.low), atRoots({ kindAt, y: over, corner }, trees, street.low);
  // The marker belongs to the paving. Keep the numbering of posts
  // used for vegetation, then reserve both footprints for loose props.
  const markers = oiwakePosts(corner[0], corner[1], tile);
  if (markers) for (const p of markers) {
    street.posts.push(p.x, p.z, p.r, p.h);
    feet.push(markerLevel(p.x, p.z));
  }
  if (original !== split) yotsuyaBollard(street, over, out.stops), put(over);
  if (split !== civic) civicFixtures(street, over, out.stops, things), put(over);
  if (portal !== surveyed && k === 15) {
    const other = tileOf(sheet, 11);
    if (other.tile && yotsuyaSplit(other.tile, corner[0], corner[1] - TILE) !== other.tile)
      splitStops(out.stops, (x, z) => other.h.at(x * 100, z * 100) / 100 + RAISE[KIND.island], true);
  }
  if (island) railIsland(street, over), put(over);
  // Preserve the order of the tunnel rail stops on the neighbouring tile.
  if (told !== civic) vergeFixture(street, over, k === 11, out.stops), put(over);
  const display = displayLot(corner[0], corner[1], told);
  if (display) addGyoenDisplay(street, display, over, out.stops, things), put(over);
  const looseTile = noses === tile.borders ? tile : { ...tile, borders: noses };
  const loose = spots && strew(spots, { tile: looseTile, seed, m, layer, stops: out.stops, posts: street.posts, alive,
    rearrange: halcStands(corner, tile), open: (x, z, y) => (lies.above(x, z, y + 1.5) ?? Infinity) > y + 3.5 });
  fitIron(iron, street.posts, feet, out.stops);
  let low = Infinity, high = -Infinity;
  out.well?.(ground.buffers);
  plazaPaving(ground.buffers, corner, g.kind.length);
  const position = ground.buffers.attributes.position.array;
  for (let i = 1; i < position.length; i += 3) (low = Math.min(low, position[i])), (high = Math.max(high, position[i]));
  for (const p of [out.walls.pos, out.solids.pos, street.tall.pos]) for (let i = 1; i < p.n; i += 3) (low = Math.min(low, p.a[i])), (high = Math.max(high, p.a[i]));
  const houses = !lit.finer ? [] : tile.buildings.filter((b) => b.build !== 3).map((b) => {
    const lively = life(b.town);
    return { ring: b.ring, colour: linear(lookFor(b, lively).colour), lit: 0.25 + 0.45 * lively };
  });
  return {
    facts: lit.finer ? lightFacts(sheet, k, h, kinds, RASTER, out.glows, street.lamps.filter((_, i) => street.lamps[i - (i % LAMP) + 3] !== INDOORS), houses) : null, shine: lit.finer ? shineOf(out.glows) : null,
    light: tileLight(sheet, k, h, out.glows, lit.tops, lit.key), sights: lampSights(sheet, k, h, lit.tops, street.lamps, under), depths: lit.depths ? lampDepths(sheet, k, h, street.lamps, under) : null,
    ground: ground.buffers, floors: floors.map((f) => f.cells), ...(near && { nearness: nearness(sheet, k, kinds, near.roads) }), roofs,
    walls: out.walls.buffers(), solids: out.solids.buffers(), stops: Float32Array.from(out.stops), kinds, raise, towns: quartersOf(tile), tall: street.tall.buffers(), little: street.low.buffers(), wires: street.wires.buffers(), lamps: Float32Array.from(street.lamps), posts: Float32Array.from(street.posts), feet: Float32Array.from(feet), gates: Float32Array.from(street.gates ?? []), things: Float32Array.from(things), fronts: Float32Array.from(out.walls.fronts), solid: ground.solid, points: ground.points, low, high,
    ...(loose && { loose }), ...relief?.finish(),
  };
}

/**
 * The ground and the floors as one mesh: first the points of all of them, then those of what is laid on them; of the
 * triangles first what is laid, then the walls' faces, last those that lie (what a body can touch): in this order the
 * card finds what is covered before it has worked it out. `dark`: how little of
 * the daylight gets to a place of a tunnel (0 … 1). `aloft`: a bridge or a tunnel, not the ground (its `shade` says so: 1).
 */
function joined(list: readonly { g: GroundMesh; layer: Layer | null; dark?: (x: number, z: number) => number; aloft?: boolean }[]): { buffers: Buffers; solid: number; points: number } {
  const points = list.reduce((s, { g }) => s + g.kind.length, 0), total = list.reduce((s, { layer }) => s + (layer ? layer.pos.length / 3 : 0), points);
  const position = new Float32Array(total * 3), normal = new Float32Array(total * 3), area = new Uint8Array(total * 4), at = new Float32Array(total * 2);
  const index = new Uint32Array(list.reduce((s, { g, layer }) => s + g.index.length + (layer?.index.length ?? 0), 0)), solid = list.reduce((s, { g }) => s + g.lying, 0);
  let n = 0, e = points, lying = index.length - solid, rest = 0;
  const laid = list.reduce((s, { layer }) => s + (layer?.index.length ?? 0), 0);
  let faces = laid;
  const inside = (from: number, m: number, dark?: (x: number, z: number) => number) => {
    // (at least 1: the ground's material tells a tunnel's road from any other by it)
    if (dark) for (let i = from; i < from + m; i++) area[4 * i + 3] = Math.max(1, Math.round(255 * dark(position[3 * i], position[3 * i + 2])));
  };
  for (const { g, dark, aloft } of list) {
    position.set(g.position, n * 3), normal.set(g.normal, n * 3), at.set(g.way, n * 2);
    for (let i = 0; i < g.kind.length; i++) (area[4 * (n + i)] = g.kind[i]), (area[4 * (n + i) + 2] = aloft ? 255 : g.shade ? g.shade[i] : 0);
    inside(n, g.kind.length, dark);
    for (let i = 0; i < g.index.length; i++) index[i < g.lying ? lying++ : faces++] = g.index[i] + n;
    n += g.kind.length;
  }
  for (const { layer, dark } of list) {
    if (!layer) continue;
    position.set(layer.pos, e * 3), normal.set(layer.nor, e * 3), at.set(layer.at, e * 2);
    const m = layer.pos.length / 3;
    for (let i = 0; i < m; i++) (area[4 * (e + i)] = layer.area[4 * i]), (area[4 * (e + i) + 1] = layer.area[4 * i + 1]), (area[4 * (e + i) + 2] = Math.round(layer.area[4 * i + 2] * 255));
    inside(e, m, dark);
    for (let i = 0; i < layer.index.length; i++) index[rest++] = layer.index[i] + e;
    e += m;
  }
  return { buffers: { attributes: { position: { array: position, size: 3 }, normal: { array: normal, size: 3 }, area: { array: area, size: 4, normalized: true }, at: { array: at, size: 2 } }, index: small(index, total) }, solid, points };
}

/** the trees that have the room to stand: none over a cut in the ground, none whose crown would come through a deck */
const rooted = (trees: Tree[], lies: Floors, y: (x: number, z: number) => number, kind: (x: number, z: number) => number) =>
  !lies.list.length ? trees : trees.filter((t) => kind(t.x, t.z) !== KIND.void && (lies.above(t.x, t.z, y(t.x, t.z) + 1.5) ?? Infinity) > y(t.x, t.z) + 0.5 + STREET_TREES[t.species].tall * t.scale);
/** how high a thing is that could come through a deck over it (m) */
const tall = (p: Prop) => (p.t === PROP.pole ? 13 : p.t === PROP.lamp ? [8, 10, 10, 4, 11][p.p] ?? 8 : p.t === PROP.guide ? 7 : p.t === PROP.signal ? 6 : 3);
/** a row of wires without the stretches that would pass through a deck */
function clear(r: Run, lies: Floors, y: (x: number, z: number) => number): Run[] {
  if (!lies.list.length) return [r];
  const out: Run[] = [];
  let pts: number[] = [r.pts[0], r.pts[1]];
  for (let i = 2; i < r.pts.length; i += 2) {
    const ax = r.pts[i - 2] / 100, az = r.pts[i - 1] / 100, bx = r.pts[i] / 100, bz = r.pts[i + 1] / 100, n = Math.ceil(Math.hypot(bx - ax, bz - az) / 2) || 1;
    let free = true;
    for (let k = 0; k <= n && free; k++) {
      const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
      free = (lies.above(x, z, y(x, z) + 1.5) ?? Infinity) > y(x, z) + 14;
    }
    if (free) pts.push(r.pts[i], r.pts[i + 1]);
    else {
      if (pts.length > 2) out.push({ ...r, pts });
      pts = [r.pts[i], r.pts[i + 1]];
    }
  }
  if (pts.length > 2) out.push({ ...r, pts });
  return out;
}

/** An address goes by the block, and the names' own middles say little about where a quarter ends: the houses do. */
function quartersOf(tile: Tile): Uint16Array {
  const out = new Uint16Array(QUARTERS * QUARTERS), step = (TILE * 100) / QUARTERS;
  for (let j = 0; j < QUARTERS; j++) for (let i = 0; i < QUARTERS; i++) {
    const x = (i + 0.5) * step, z = (j + 0.5) * step;
    let best = Infinity;
    for (const b of tile.buildings) for (let k = 0; k < b.ring.length; k += 2) {
      const d = (b.ring[k] - x) ** 2 + (b.ring[k + 1] - z) ** 2;
      if (d < best) (best = d), (out[j * QUARTERS + i] = b.town);
    }
  }
  return out;
}

/** street lamps along the kerbs, for a pack made without the furniture's step */
function standIns(tile: Tile, kindAt: (x: number, z: number) => number): Prop[] {
  const out: Prop[] = [];
  for (const b of tile.borders) {
    if ((b.left === KIND.road) === (b.right === KIND.road) || (b.left !== KIND.pavement && b.right !== KIND.pavement)) continue;
    const s = b.left === KIND.pavement ? 1 : -1, n = b.pts.length / 2;
    let run = 1200;
    for (let i = 0; i + 1 < n; i++) {
      const ax = b.pts[2 * i], az = b.pts[2 * i + 1], ex = b.pts[2 * i + 2] - ax, ez = b.pts[2 * i + 3] - az, L = Math.hypot(ex, ez);
      if (L < 1) continue;
      for (let u = 2800 - run; u < L; u += 2800) {
        const nx = (ez / L) * s, nz = (-ex / L) * s, x = Math.round(ax + (ex / L) * u + nx * 55), z = Math.round(az + (ez / L) * u + nz * 55);
        if (kindAt(x, z) === KIND.pavement) out.push({ t: PROP.lamp, x, z, a: Math.round((Math.atan2(-nx, -nz) / Math.PI) * 128 + 256) & 255, p: 0, level: 0 });
      }
      run = (run + L) % 2800;
    }
  }
  return out;
}

/** the walls where the ground steps, as what a body runs into: a hand over the upper side, but under the road where a bridge begins there */
function walled(borders: readonly Border[], stops: number[], lies: Floors) {
  for (const { pts, y, closed } of borders) {
    const n = pts.length / 2;
    if (y) for (let i = 0; i + 1 < n + (closed ? 1 : 0); i++) {
      const j = (i + 1) % n, low = Math.min(y[2 * i], y[2 * i + 1], y[2 * j], y[2 * j + 1]) / 100, high = Math.max(Math.min(y[2 * i], y[2 * j]), Math.min(y[2 * i + 1], y[2 * j + 1])) / 100;
      if (Math.max(Math.abs(y[2 * i] - y[2 * i + 1]), Math.abs(y[2 * j] - y[2 * j + 1])) < 35) continue;
      const ax = pts[2 * i] / 100, az = pts[2 * i + 1] / 100, bx = pts[2 * j] / 100, bz = pts[2 * j + 1] / 100, l = Math.hypot(bx - ax, bz - az) || 1, side = y[2 * i] + y[2 * j] < y[2 * i + 1] + y[2 * j + 1] ? 0.4 : -0.4;
      // (the lower side: left of the way (dz, −dx) or right of it)
      const x = (ax + bx) / 2 + ((bz - az) / l) * side, z = (az + bz) / 2 - ((bx - ax) / l) * side, on = lies.below(x, z, high + 0.4);
      stops.push(ax, az, bx, bz, low - 0.3, on !== null && on > high - 0.4 ? high - 0.5 : high + 0.1);
    }
  }
}

/** the kinds of ground on a raster of 50 cm, and how far each stands above the land's lattice */
export function rasterOf(m: Mesh2, h: Relief): { kinds: Uint8Array; raise: Int16Array } {
  const kinds = new Uint8Array(RASTER * RASTER).fill(KIND.lot), raise = new Int16Array(RASTER * RASTER), near: number[] = [];
  for (let t = 0; t < m.kind.length; t++) {
    const stands = standing(m, h, t);
    overCells(m, t, RASTER, (q, x, z, u, v) => {
      const off = stands.off(x, z, u, v);
      kinds[q] = m.kind[t];
      raise[q] = Math.round(stands.up(u, v) + off);
      if (stands.own || off) near.push(q);
    });
  }
  for (const q of near) for (const o of [0, 1, -1, RASTER, -RASTER, RASTER + 1, RASTER - 1, 1 - RASTER, -1 - RASTER]) if (q + o >= 0 && q + o < kinds.length) kinds[q + o] |= STEPS;
  return { kinds, raise };
}

export interface FarSheet {
  ground: Buffers;
  walls: Buffers;
  solids: Buffers;
  /** its trees (no shrubs), as `NearTile.things`: the same trees with the same numbers, m from the sheet's corner */
  things: Float32Array;
  /** the red lamps on its high houses (`redlamps.ts`, RED numbers each), m from the sheet's corner */
  reds: Float32Array;
  /** a bit for each of the PER × PER tiles that is there: where one is not the town is not built */
  tiles: number;
  low: number;
  high: number;
}

const AFAR: GroundOptions = { fine: 14, coarse: 30, flat: true };
/** a whole sheet, plain: bare bodies on a coarse ground; every vertex says which of the 16 tiles it belongs to (`planted`: as `buildNear`'s) */
export function buildFar(sheet: Sheet, life: Life, planted = RELEASED.citytrees): FarSheet {
  const parts: { ground: ReturnType<typeof groundMesh>; out: HouseOut; k: number; dark?: boolean }[] = [], things: number[] = [], reds: number[] = [];
  let low = Infinity, high = -Infinity;
  for (let k = 0; k < PER * PER; k++) {
    const { tile: original, h } = tileOf(sheet, k);
    if (!original) continue;
    const x = sheet.i * SHEET + (k % PER) * TILE, z = sheet.j * SHEET + Math.floor(k / PER) * TILE;
    const split = yotsuyaSplit(original, x, z), civic = yotsuyaCurb(split, x, z);
    const told = yotsuyaVerge(sheet, k, civic);
    const surveyed = omePavement(told, x, z);
    const tile = joinGyoenCut(sheet, k, surveyed);
    const options = tile === surveyed ? AFAR : { ...AFAR, points: GYOEN_GRADE_POINTS };
    const m = triangulate(tile, h, options), out: HouseOut = { corner: [x, z], walls: new Walls(), solids: new Solids(), low: new Solids(), stops: [], glows: [], names: new Map() };
    if (surveyed.borders !== told.borders) gradeGallery(m, true);
    if (tile !== surveyed) gradeGyoenMouth(m);
    const arcade = arcadeOf(tile), lanes = yanagiAt(tile);
    if (hasLDeck(x, z, tile)) out.lDeck = true;
    const halc = hasHalcWalk(x, z, tile);
    if (lanes?.railSide && !lanes.above) levelApron(m);
    if (hasPassage(tile)) gradeTsunohazu(m, k === 8);
    for (const b of tile.buildings) if (b !== arcade?.house && !lanes?.above?.includes(b)) addBuilding(out, b, h, life(b.town), null), redLamps(b, reds, (k % PER) * TILE, Math.floor(k / PER) * TILE);
    if (out.lDeck) addLDeck(out, false);
    if (out.lDeck || halc) addHalcWalk(out, false, halc);
    if (arcade) addArcade(out, arcade, null);
    if (lanes) addYanagi(out,lanes,null);
    const floors = storeys(tile, [0, 0], 0, AFAR);
    const kinds = floors.length ? rasterOf(m, h).kinds : null, cell = (v: number) => Math.min(RASTER - 1, Math.max(0, Math.floor((v * RASTER) / TILE)));
    const kind = (x: number, z: number) => (kinds ? kinds[cell(z) * RASTER + cell(x)] & 127 : -1);
    if (floors.length) {
      const above = (x: number, z: number) => (kind(x, z) === KIND.void ? null : h.at(x * 100, z * 100) / 100);
      addStructures(out, { m, at: above }, floors, tile.parts, undefined, true);
      const parts = addOmeGuard(out, x, z, tile, floors, true);
      if (hasPassage(tile)) addTsunohazu(out, k === 8);
      addPartsFar(out.solids, parts), addPortals(out, frontsOf(tile.parts), roofUnder(above), true);
    }
    yamateGate(out, sheet, k, true);
    addRailwayFar(out.solids, tile.parts);
    const g = groundMesh(m, h, true);
    if (lanes?.railSide) paveVerge(g,!!lanes.above);
    parts.push({ ground: g, out, k });
    for (const f of floors) parts.push({ ground: f.g, out: { ...out, walls: new Walls(), solids: new Solids() }, k, dark: f.floor.t === FLOOR.tunnel });
    // (as high as a pavement stands: from afar nobody sees which ground it is)
    const over = (x: number, z: number) => h.at(x * 100, z * 100) / 100 + 0.12;
    addSignRing(out.solids, tile, x, z, over);
    addGyoenGate(out, tile, over, false);
    if (planted && split !== civic) treeRows(civicTrees(), over, things, (k % PER) * TILE, Math.floor(k / PER) * TILE);
    if (planted && told !== civic && k === 15) treeRows([cornerTree], over, things, (k % PER) * TILE, Math.floor(k / PER) * TILE);
    if (planted) {
      const trees = rooted(treesOf(sheet, k), new Floors(floors), over, kind).filter((t) => t.species !== TREE.shrub);
      treeRows(halc ? byStair(trees) : trees, over, things, (k % PER) * TILE, Math.floor(k / PER) * TILE);
    }
  }
  const shift = (k: number) => [(k % PER) * TILE, Math.floor(k / PER) * TILE];
  const merge = (of: (p: (typeof parts)[0]) => Buffers): Buffers => {
    const list = parts.map((p) => ({ b: of(p), k: p.k })), n = list.reduce((s, l) => s + l.b.attributes.position.array.length / 3, 0), attributes: Buffers['attributes'] = {};
    if (!list.length) return { attributes: { position: { array: new Float32Array(0), size: 3 } }, index: new Uint16Array(0) };
    for (const [name, a] of Object.entries(list[0].b.attributes)) attributes[name] = { array: new (a.array.constructor as new (n: number) => Float32Array)(n * a.size), size: a.size, normalized: a.normalized };
    const tile = new Uint8Array(n * 4), index = new Uint32Array(list.reduce((s, l) => s + l.b.index.length, 0));
    let o = 0, q = 0;
    for (const { b, k } of list) {
      const m = b.attributes.position.array.length / 3, [dx, dz] = shift(k);
      for (const [name, a] of Object.entries(b.attributes)) (attributes[name].array as Float32Array).set(a.array as Float32Array, o * a.size);
      const p = attributes.position.array;
      for (let i = o; i < o + m; i++) (p[3 * i] += dx), (p[3 * i + 2] += dz), (tile[4 * i] = k), (low = Math.min(low, p[3 * i + 1])), (high = Math.max(high, p[3 * i + 1]));
      for (let i = 0; i < b.index.length; i++) index[q++] = b.index[i] + o;
      o += m;
    }
    attributes.tile = { array: tile, size: 4, normalized: true };
    return { attributes, index: small(index, n) };
  };
  const ground = merge(({ ground: g, dark, k }) => {
    const n = g.kind.length, area = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) (area[4 * i] = g.kind[i]), (area[4 * i + 3] = dark ? 255 : 0);
    const b: Buffers = { attributes: { position: { array: g.position, size: 3 }, normal: { array: g.normal, size: 3 }, area: { array: area, size: 4, normalized: true } }, index: g.index };
    if (dark === undefined) {
      const [x, z] = shift(k);
      plazaPaving(b, [sheet.i * SHEET + x, sheet.j * SHEET + z], n);
      if (b.drawIndex) b.index = b.drawIndex;
    }
    return b;
  });
  return { ground, walls: merge((p) => p.out.walls.buffers()), solids: merge((p) => p.out.solids.buffers()), things: Float32Array.from(things), reds: Float32Array.from(reds), tiles: sheet.tiles.reduce((m, t, k) => (t ? m | (1 << k) : m), 0), low, high };
}

/** the height of the ground's lattice at a place of a sheet (m from the sheet's corner → m) */
export function latticeAt(y: Int16Array, x: number, z: number) {
  const n = POINTS - 1, u = Math.min(n, Math.max(0, x / LATTICE)), v = Math.min(n, Math.max(0, z / LATTICE)), i = Math.min(n - 1, Math.floor(u)), j = Math.min(n - 1, Math.floor(v)), a = u - i, b = v - j, k = j * POINTS + i;
  return ((y[k] * (1 - a) + y[k + 1] * a) * (1 - b) + (y[k + POINTS] * (1 - a) + y[k + POINTS + 1] * a) * b) / 100;
}
export { KERB, RAISE };
