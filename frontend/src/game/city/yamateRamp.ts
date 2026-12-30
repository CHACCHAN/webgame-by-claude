// The two ramps rise side by side out of the Yamate tunnel. The
// survey has two banks on deck 8, leaving deck 7 hollow.
// Use its own edges on both tiles, just as bearings.ts does for 8.
import type { Storey } from './floors';
import type { Relief } from './ground';
import { FLOOR, KIND, PART, TILE, type Border, type Floor, type Sheet } from './format';

const deck = 7;
const WEST = '9776,0,9541,1315,9194,3017,8887,4310,8417,6107';
// From the first section with the road surface more than 3.2 m
// above ground to the joint at the low end. Tile 4, x,z,y in cm.
const axis = [
  10161, 12511, 4149, 10032, 13301, 4099, 9752, 14775, 4004,
  9456, 16143, 3915, 9051, 17796, 3806, 8741, 18959, 3729,
];

export function closeYamateRamp(s: Sheet) {
  if (s.i !== -4 || s.j !== 4) return;
  const a = s.tiles[4], b = s.tiles[8];
  if (!a || !b) return;
  const north = a.floors.find(f => f.id === deck && f.t === FLOOR.viaduct);
  const foot = b.floors.find(f => f.id === deck && f.t === FLOOR.viaduct);
  if (north?.borders[0]?.pts.join() !== '11251,0,11110,1085,10910,3035,10689,5765,10394,8819,9776,12800' ||
      north.borders[1]?.pts.join() !== '12048,0,11491,5570,11141,8465,10892,10165,10454,12800' ||
      foot?.borders[0]?.pts.join() !== WEST ||
      foot.borders[1]?.pts.join() !== '10454,0,10242,1265,9944,2767,9289,5411,9039,6273' ||
      foot.borders[2]?.y?.join() !== '3727,3727,3727,3727') return;
  if ([a, b].some(t => t.parts.some(p => p.t === PART.bank && p.p[0] === deck))) return;

  // structures.ts closes the transverse wall only in the tile
  // containing its first point. The two sides follow the parapets.
  a.parts.push({ t: PART.bank, p: [deck, 34, 34, 1], pts: axis.slice() });
  b.parts.push({ t: PART.bank, p: [deck, 34, 34, 1], pts: axis.map((v, i) => i % 3 === 1 ? v - TILE * 100 : v) });

  // The white edge line was halfway across the single ground lane.
  // Carry it 28 cm out from the pavement, including at the tile cut.
  const upper = a.lines[11], lower = b.lines[2];
  if (upper?.pts.join() === '9609,12800,9617,12743,9653,12447,9817,10963' &&
      lower?.pts.join() === '9075,2772,9233,2095,9471,825,9574,238,9609,0' &&
      [upper, lower].every(l => l.level === 0 && !l.colour && l.width === 15 && !l.on) &&
      a.borders[156]?.pts.slice(-6).join() === '9590,11040,9593,11416,9366,12800' &&
      b.borders[2]?.pts.slice(0, 4).join() === '9366,0,8947,2613') {
    upper.pts = [9394, 12800, 9621, 11421, 9617, 11045];
    lower.pts = [8974, 2618, 9394, 0];
  }
}

// A bus on the side road runs up the ramp if an extra floor cell
// crosses this retaining wall. Keep the joint at the foot and all
// cells under the deck. Returns the west limit in cm for each row.
export function yamateWall(corner: [number, number], f: Floor) {
  if (f.id !== deck || f.t !== FLOOR.viaduct || corner[0] !== -2048 || corner[1] !== 2304) return;
  const line = f.borders[0]?.pts;
  if (line?.join() !== WEST) return;
  return (z: number) => {
    // At 52 m south of the tile cut the west edge is already
    // below the street. Keep the overlap at the ramp joint.
    if (z > 5200) return -Infinity;
    for (let i = 2; i < line.length; i += 2) {
      if (z > line[i + 1]) continue;
      const q = (z - line[i - 1]) / (line[i + 1] - line[i - 1]);
      return line[i - 2] + q * (line[i] - line[i - 2]);
    }
    return -Infinity;
  };
}

// The upper street reaches the west side of deck 8. Its last
// ground cells are 65 cm above the decking. A void with the step
// flag searches neighbouring cells for a foothold. Inside this
// opening the wheels already have one on the deck itself.
export function clearYamateLip(corner: [number, number], borders: readonly Border[], floors: readonly Storey[], kinds: Uint8Array, stride: number, steps: number) {
  if (corner[0] !== -2048 || corner[1] !== 2304 ||
      borders[31]?.pts.slice(-4).join() !== '7992,7714,7389,9811' ||
      borders[32]?.pts.join() !== '7389,9811,7359,9886,7348,9964,7392,10000') return;
  const ramp = floors.find(f => f.floor.id === 8 && f.floor.t === FLOOR.viaduct);
  // At the far end fitNishiEnds joins the two decks at x=8417
  // instead of 8418. The last 23 m above this void are unchanged.
  if (!ramp) return;
  const edge = ramp.floor.borders[4]?.pts.join();
  if (edge !== '8417,6107,7992,7714,7338,9988' && edge !== '8418,6107,7992,7714,7338,9988') return;
  const cell = TILE * 100 / stride;
  for (let j = Math.floor(7714 / cell); j < 9988 / cell; j++) {
    const z = (j + .5) * cell, west = 7338 + (9988 - z) * (7992 - 7338) / (9988 - 7714);
    for (let i = Math.floor(west / cell); i < (west + 150) / cell; i++) {
      const c = ramp.cells, k = j * stride + i;
      if (kinds[k] !== (KIND.void | steps) || i < c.i0 || i >= c.i0 + c.w || j < c.j0 || j >= c.j0 + c.h) continue;
      if (Number.isFinite(c.y[(j - c.j0) * c.w + i - c.i0])) kinds[k] = KIND.void;
    }
  }
}

// A 2.5 m scrap of a raised paved lot cuts into the left shoulder at
// the joint with deck 8. Retain its break lines and the measured levels,
// all the way to the deck's cross-section. Flatten only the 4 cm lip.
export function fitYamateApron(s: Sheet) {
  if (s.i !== -4 || s.j !== 4) return;
  const tile = s.tiles[8], b = tile?.borders;
  const join = tile?.floors.find(f => f.id === 8 && f.t === FLOOR.viaduct)?.borders[6];
  if (!b || join?.pts.slice(0, 6).join() !== '7338,9988,7601,10044,7823,10091' ||
      join.y?.slice(0, 6).join() !== '3473,3473,3473,3473,3476,3476' ||
      b[183]?.pts.join() !== '7392,10000,7601,10044' || b[183].y?.join() !== '3473,3473,3473,3473' ||
      b[184]?.pts.join() !== '7392,10000,7351,10034,7304,10182' || b[184].y?.join() !== '3473,3473,3469,3469,3465,3465' ||
      b[185]?.pts.join() !== '7304,10182,7296,10223,7414,10259,7447,10180' || b[185].y ||
      b[186]?.pts.join() !== '7447,10180,7474,10151,7518,10150,7601,10044' ||
      b[186].y?.join() !== '3462,3462,3465,3465,3466,3466,3473,3473' ||
      b[183].closed || b[183].left !== KIND.void || b[183].right !== KIND.tarred ||
      b.slice(184,187).some(q => q.closed || q.left !== KIND.tarred || q.right !== KIND.road)) return;
  b[183].right = KIND.road;
  for (let i = 184; i <= 186; i++) b[i].left = KIND.road;
}

// Where the ramp climbs from the ground onto deck 8, cellsOf extends
// the last deck sample one cell over the approach. A wheel gets the
// deck there even though it is still as much as 6 cm below it. Seat
// only those extra cells on the approach. floorAt holds the last
// value for half a cell, so meet the road at that outer boundary.
export function seatYamateJoint(corner: [number, number], borders: readonly Border[], floors: readonly Storey[],
                               h: Relief, kinds: Uint8Array, raise: Int16Array, stride: number) {
  if (corner[0] !== -2048 || corner[1] !== 2304 || borders[183]?.right !== KIND.road ||
      borders[183].pts.join() !== '7392,10000,7601,10044' ||
      borders[187]?.pts.join() !== '7601,10044,7822,10091,7904,10109,7986,10126,8418,10218,8453,10225,8486,10177,8501,10111') return;
  const f = floors.find(f => f.floor.t === FLOOR.viaduct && f.floor.id === 8);
  const end = f?.floor.borders[6];
  if (!f || end?.pts.join() !== '7338,9988,7601,10044,7823,10091,7904,10109,7986,10126,8418,10218,8464,10228' ||
      end.y?.join() !== '3473,3473,3473,3473,3476,3476,3493,3493,3507,3507,3511,3511,3513,3513') return;
  const c = f.cells, step = TILE * 100 / stride;
  for (let j = Math.floor(9988 / step); j <= Math.floor(10328 / step); j++) {
    for (let i = Math.floor(7338 / step); i <= Math.floor(8464 / step); i++) {
      const q = j * stride + i, x = (i + .5) * step, z = (j + .5) * step;
      if (x < 7338 || x > 8464 || (kinds[q] & 127) !== KIND.road || (kinds[q + stride] & 127) !== KIND.road ||
          i < c.i0 || i >= c.i0 + c.w || j < c.j0 || j >= c.j0 + c.h) continue;
      const k = (j - c.j0) * c.w + i - c.i0;
      if (!Number.isFinite(c.y[k])) continue;
      const here = (h.at(x, z) + raise[q]) / 100, next = (h.at(x, z + step) + raise[q + stride]) / 100;
      if (Math.abs(c.y[k] - here) > .25 || Math.abs(here - next) > .14) continue;
      c.y[k] = Number.isFinite(c.y[k + c.w]) ? here : (here + next) / 2;
    }
  }
}
