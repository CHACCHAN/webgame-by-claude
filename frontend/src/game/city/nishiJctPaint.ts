// Replace only the obsolete paint on the slip roads and their merge. Marks (the
// traffic worker) must still see the original ground survey as a guide.
import { FLOOR, KIND, LEVEL, type Floor, type Line, type Tile } from './format';
import { inboundCuts, inboundPaint } from './nishiJctInbound';
import { atNose, rampHatches, westbound } from './nishiJctMerge';
import { north, onRamp, south, type Ramp } from './nishiJctPlan';
import { LANE_RED, MARK, type Layer } from './paving';

type Span = [number, number];
type Cut = { x: number; z: number; id: number; north?: Span; south?: Span; main?: boolean; lines: number[][] };

// Town corner, deck (0 for the ground), stations. Where the viaducts
// split, the opposing lanes stay on #8 and these change to #7. Restrict
// the longitudinal reach on each deck even inside one tile.
// For each original line: width (negative for yellow), on, phase,
// number of knots, first and last point. Keep the first dash on #16914.
const cuts: Cut[] = [
  { x: -2304, z: 1408, id: 8, north: [-13, 25], lines: [
    [20,0,0,2,4360,12286,4694,12800], [20,0,0,2,3899,12586,4038,12800], [15,60,0,2,4129,12436,4366,12800],
  ] },
  { x: -2304, z: 1536, id: 8, north: [-13, 80], lines: [
    [20,0,0,4,4694,0,9172,7105], [20,0,0,5,4038,0,8650,7305], [15,60,43,4,4366,0,8937,7248],
  ] },
  { x: -2304, z: 1536, id: 7, north: [66, 185], lines: [
    [20,0,0,4,8965,6763,12601,12800], [20,0,0,2,8494,7048,8650,7305], [20,0,0,3,8909,7732,11954,12800],
    [15,60,110,4,8729,6906,12278,12800],
  ] },
  { x: -2304, z: 1664, id: 7, north: [110, 185], lines: [
    [20,0,0,2,12601,0,12800,321], [20,0,0,2,11954,0,12800,1366], [15,60,48,2,12278,0,12800,844],
  ] },
  { x: -2176, z: 1664, id: 7, north: [110, 325], lines: [
    [20,0,0,9,0,321,8768,12800], [20,0,0,10,0,1366,8066,12800], [15,60,147,11,0,844,8417,12800],
  ] },
  { x: -2176, z: 1792, id: 7, north: [265, 413], lines: [
    [20,0,0,5,8768,0,12800,5127], [20,0,0,4,8066,0,12800,6054], [15,60,111,4,8417,0,12800,5590],
  ] },
  { x: -2048, z: 1792, id: 7, north: [325, 499], lines: [
    [20,0,0,12,0,5127,6073,12800], [20,0,0,10,0,6054,5381,12800], [15,60,71,5,0,5590,3727,10145],
    [-15,0,0,9,3792,10222,5731,12800],
  ] },
  { x: -2048, z: 2432, id: 0, south: [-7, 92], lines: [
    [20,0,0,14,7074,0,4953,7334], [20,0,0,14,4437,7242,6528,0], [15,60,0,14,4693,7288,6816,0],
  ] },
  { x: -2048, z: 2304, id: 0, south: [40, 103], lines: [
    [20,0,0,5,6528,12800,7413,9821], [45,30,45,4,7105,12800,7863,10270], [20,0,0,3,7892,10174,7942,9974],
    [15,60,67,5,6816,12800,7678,9898],
  ] },
  { x: -2048, z: 2304, id: 8, south: [92, 144], lines: [
    [20,0,0,6,7310,10199,8515,5878], [45,30,0,2,7835,10365,7863,10270], [20,0,0,5,7892,10174,9052,6021],
    [15,60,30,6,7572,10282,8784,5949],
  ] },
  { x: -2048, z: 2304, id: 7, south: [132, 230], lines: [
    [20,0,0,9,8410,6264,9821,0], [20,0,0,10,8945,6406,10420,0], [15,60,140,10,8677,6335,10121,0],
  ] },
  { x: -2048, z: 2176, id: 7, south: [173, 365], lines: [
    [20,0,0,11,9821,12800,11319,0], [20,0,0,9,10420,12800,11972,0], [15,60,41,10,10121,12800,11645,0],
  ] },
  { x: -2048, z: 2048, id: 7, south: [304, 506], lines: [
    [20,0,0,19,11319,12800,11789,0], [20,0,0,19,11972,12800,12446,0], [15,60,130,17,11645,12800,12194,646],
    [-15,0,0,3,12183,547,12118,0],
  ] },
  { x: -2048, z: 1920, id: 7, north: [430, 552], south: [418, 601.1], lines: [
    [20,0,0,27,6073,0,5773,5655], [45,30,51,10,5713,5745,3293,7963], [20,0,0,4,3216,8024,0,10494],
    [20,0,0,38,5381,0,0,9674], [-15,0,0,37,5731,0,2703,8008], [20,0,0,35,11789,12800,3346,8048],
    [20,0,0,36,12446,12800,5749,5682], [-15,0,0,40,12118,12800,5035,6469],
  ] },
  { x: -2304, z: 2048, id: 7, main: true, lines: [
    [45,30,10,6,12800,6723,7400,10897], [20,0,0,6,7319,10956,4774,12800], [20,0,0,11,12800,5898,3671,12800],
    [15,60,45,11,12800,6311,4223,12800], [20,0,0,15,12800,7330,7271,11001], [15,60,145,7,12800,6933,9015,9678],
  ] },
  { x: -2176, z: 2048, id: 7, main: true, lines: [
    [20,0,0,4,7849,561,2736,4580], [45,30,32,2,2657,4642,0,6723], [20,0,0,4,7447,50,0,5898],
    [15,60,122,4,7648,305,0,6311], [20,0,0,6,9863,0,0,7330], [20,0,0,4,8804,0,2684,4607],
    [15,60,32,5,9336,0,0,6933],
  ] },
];

const ROAD = 1 << KIND.road;
type Point = { x: number; z: number };

function selected(lines: Line[], cut: Cut) {
  const omit = new Set<Line>(), level = cut.id ? LEVEL.deck : LEVEL.ground;
  for (const [w, on, phase, n, ax, az, bx, bz] of cut.lines) {
    const found = lines.filter(({ level: l, colour, width, on: a, off, phase: p, pts }) =>
      l === level && colour === Number(w < 0) && width === Math.abs(w) && a === on && p === phase &&
      off === (on === 60 ? 90 : on) && pts.length === 2 * n &&
      pts[0] === ax && pts[1] === az && pts.at(-2) === bx && pts.at(-1) === bz);
    if (found.length !== 1 || omit.has(found[0])) return null;
    omit.add(found[0]);
  }
  return lines.filter((q) => !omit.has(q));
}

// Widths to the inside (other ramp) and the outside, metres. Keep the
// lines inside the concrete walls on the climbs. The high returns from
// the two edges on the bends are about 4.8 m apart in the Tokyo survey.
const fromNorth = [
  [-13, 2.12, 1.72], [110, 2.12, 1.67], [185, 2.12, 1.75], [245, 2.12, 1.94],
  [325, 2.12, 2.05], [430, 2.15, 2.1], [462, 2.37, 2.36], [508, 2.4, 2.4],
  [515, 2.34, 2.38], [521, 2.0, 2.26], [526, 1.67, 2.04], [540, 0, 1.89], [552, 0, 1.74],
];
const fromSouth = [
  [-7, 1.93, 1.93], [144, 1.93, 1.93], [173, 2.06, 2.06], [418, 2.06, 2.06],
  [484, 2.4, 2.4], [554, 2.4, 2.4], [564.1, 2.34, 2.38], [570.1, 2, 2.26],
  [575.1, 1.67, 2.04], [592, 0, 1.9], [601.1, 0, 1.8],
];

function widths(ramp: Ramp, s: number) {
  const table = ramp === north ? fromNorth : fromSouth;
  let i = 1;
  while (i < table.length - 1 && table[i][0] < s) i++;
  const [a, u, v] = table[i - 1], [b, w, q] = table[i], t = (s - a) / (b - a);
  return [u + (w - u) * t, v + (q - v) * t];
}

const [east, down] = atNose(0);
const tip = { x: -2048 + east, z: 1920 + down };

function approach(layer: Layer, cut: Cut, ramp: Ramp, [lo, hi]: Span) {
  const upper = ramp === north, side = upper ? 1 : -1, nose = upper ? 526 : 575.1;
  const inner: Point[] = [], outer: Point[] = [];
  const start = upper ? 438 : 472, end = upper ? 519 : 568.1;
  const local = ({ x, z }: Point) => [(x - cut.x) * 100, (z - cut.z) * 100];
  let prev: number[] | undefined;
  for (const { s, x, z, dx, dz } of ramp) {
    if (s < lo || s > hi) continue;
    const [a, b] = widths(ramp, s);
    const at = (d: number) => ({ x: x - dz * d * side, z: z + dx * d * side });
    if (s <= nose) inner.push(s === nose ? tip : at(-a));
    outer.push(at(b));
    if (s < start || s > end) continue;
    // Share the cross-section of the two edge lines. Keep red up to
    // their inner edge, never under the white bead outside the bend.
    const next = [...local(at(-a + .09)), ...local(at(b - .09))];
    if (prev) layer.lay([...prev, next[2], next[3], next[0], next[1]], [0, .01, 0, 0, 0, .01], ROAD, MARK.colour, LANE_RED, .295);
    prev = next;
  }
  const stripe = (points: Point[], width = 20) => {
    const w = width / 2 + 2;
    layer.strip(points.flatMap(local), false, -w, w, ROAD, MARK.white, width / 100, .4, 0, false);
  };
  if (cut.north && cut.south) {
    // Join the existing edges of the double track. Carry both over
    // x=-2048 to let the tile edge trim the two mitres.
    if (upper) {
      outer.push({ x: -2041.15, z: 2011.51 }, { x: -2048, z: 2016.74 }, { x: -2050.71, z: 2018.81 });
      stripe([tip, { x: -2004.3, z: 1987.31 }, { x: -2017.03, z: 1996.99 }, { x: -2020.97, z: 2000.08 }], 15);
    } else outer.push({ x: -2037.24, z: 2016.71 }, { x: -2046.76, z: 2023.97 }, { x: -2048, z: 2024.94 }, { x: -2050, z: 2026.51 });
  }
  stripe(outer);
  stripe(inner);

  // Pairs of narrowing blocks on the approach to the red pavement.
  // Place both from the same chainage on either side of a tile seam.
  for (let s = start - 39; s <= end - 3; s += s < start ? 6 : 4) {
    if (s < lo || s > hi) continue;
    const [a, b] = widths(ramp, s);
    for (const d of [-a + .38, b - .38]) {
      const p = onRamp(ramp, s, d * side), [x, z] = local(p);
      layer.rect(x, z, Math.atan2(p.dx, p.dz), 30, 114, ROAD, MARK.white, .26);
    }
  }
}

function replace(layer: Layer, lines: Line[], [x, z]: [number, number], id: number) {
  if (x < -2304 || x > -1920 || z < 1408 || z > 2432) return lines;
  const cut = cuts.find((c) => c.id === id && c.x === x && c.z === z);
  const up = inboundCuts.find(c => c.id === id && c.x === x && c.z === z);
  const west = cut ? selected(lines,cut) : lines;
  if (!west) return lines;
  const keep = up ? selected(west,up) : west;
  if (!keep) return lines;
  if (up) inboundPaint(layer,up);
  if (!cut) return keep;
  if (cut.north && cut.south) rampHatches(layer);
  if (cut.main) westbound(layer, x);
  if (cut.north) approach(layer, cut, north, cut.north);
  if (cut.south) approach(layer, cut, south, cut.south);
  return keep;
}

export function nishiRampDeck(layer: Layer, floor: Floor, corner: [number, number]) {
  return floor.t === FLOOR.viaduct && (floor.id === 7 || floor.id === 8 || floor.id === 10) ? replace(layer, floor.lines, corner, floor.id) : floor.lines;
}

export function nishiRampGround(layer: Layer, tile: Tile, corner: [number, number]): Tile {
  if (corner[0] !== -2048 || corner[1] < 2304) return tile;
  const lines = replace(layer, tile.lines, corner, 0);
  return lines === tile.lines ? tile : { ...tile, lines };
}
