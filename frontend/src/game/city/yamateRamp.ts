// The two ramps rise side by side out of the Yamate tunnel. The
// survey closed the foot of deck 8 twice, leaving deck 7 hollow.
// Use its own edges on both tiles, just as bearings.ts does for 8.
import { FLOOR, PART, TILE, type Sheet } from './format';

const deck = 7;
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
      foot?.borders[0]?.pts.join() !== '9776,0,9541,1315,9194,3017,8887,4310,8417,6107' ||
      foot.borders[1]?.pts.join() !== '10454,0,10242,1265,9944,2767,9289,5411,9039,6273' ||
      foot.borders[2]?.y?.join() !== '3727,3727,3727,3727') return;
  if ([a, b].some(t => t.parts.some(p => p.t === PART.bank && p.p[0] === deck))) return;

  // structures.ts closes the transverse wall only in the tile
  // containing its first point. The two sides follow the parapets.
  a.parts.push({ t: PART.bank, p: [deck, 34, 34, 1], pts: axis.slice() });
  b.parts.push({ t: PART.bank, p: [deck, 34, 34, 1], pts: axis.map((v, i) => i % 3 === 1 ? v - TILE * 100 : v) });
}
