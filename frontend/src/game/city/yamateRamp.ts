// The two ramps rise side by side out of the Yamate tunnel. The
// survey has two banks on deck 8, leaving deck 7 hollow.
// Use its own edges on both tiles, just as bearings.ts does for 8.
import { FLOOR, PART, TILE, type Floor, type Sheet } from './format';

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
