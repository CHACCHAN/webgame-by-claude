// The survey of the Assembly Hall traces the upper drum, which
// projects over an entrance on the lower plaza (TP02). A person's
// outline, a car's walls and the visible piers meet on one lower ring.
import { keepTreeClearance } from './treeCanopy';
import { USE, type Building, type Sheet } from './format';

const DRUM = [948, 13359, 842, 13270, 636, 13071, 409, 12798, 227, 12499, 149, 12344, -1, 12003, -65, 11804, -120, 11589, -161, 11375, -209, 10953, -200, 10413, -164, 10182, -109, 9945];
// The stepped ends of the east wall determine the continuous roof.
const EAST = [-54, 9758, 12, 9598, 95, 9443, 271, 9193, 195, 8763, 2844, 8229, 3038, 9194, 3417, 9115, 4051, 12309, 3677, 12409, 3868, 13311, 1197, 13804, 1110, 13468];
const ENTRY = [
  // South jamb, stair foot and sides of the south pier
  468, 12872, 926, 12782, 833, 12307, 446, 12383, 414, 12220,
  // Doors at east 65.9 m. The columns stand at east 56.65 m.
  1321, 12043, 999, 10396,
  // North pier, stair foot, return to the original jamb
  91, 10574, 59, 10411, 447, 10335, 353, 9855,
];

function onSheet(b: Building) {
  return b.use === USE.public && b.build === 2 && b.base === 352 && b.height === 348 &&
    b.storeys === 7 && b.roofs.length === 8 &&
    b.ring.length >= EAST.length && EAST.every((v, i) => b.ring[b.ring.length - EAST.length + i] === v);
}

/** The 2 m light grid treats the entire column under a roof as solid.
 * Follow the doors and stair bases there: the drum projects six metres
 * over the windows and otherwise the gallery samples an indoor cell.
 * Only the west edge of the main roof changes, on a private copy. */
export function assemblyLightRoofs(b: Building) {
  if (!assemblyHall(b)) return b.roofs;
  const roof = b.roofs[5], r = roof.ring;
  const west = [446, 12772, 354, 12622, 190, 12325, 42, 11987, -76, 11579,
    -116, 11368, -163, 10951, -155, 10418, -119, 10191];
  if (r.length !== 70 || roof.y.length !== 1 || roof.y[0] !== 337 ||
    !west.every((v, i) => v === r[i]) || r[18] !== -11 || r[19] !== 9774 ||
    r[68] !== 669 || r[69] !== 13040) return b.roofs;
  const copy = b.roofs.slice();
  copy[5] = { ...roof, ring: [...ENTRY, ...r.slice(west.length)] };
  return copy;
}

export function assemblyHall(b: Building) {
  return onSheet(b) && b.ring.length === 56 &&
    DRUM.slice(0, 6).every((v, i) => v === b.ring[i]) && ENTRY.every((v, i) => v === b.ring[i + 6]) &&
    DRUM[26] === b.ring[28] && DRUM[27] === b.ring[29];
}

/** The first two corners, the seeds of the building, also locate
 * its beacons. Keep them, its neighbours and its surveyed roofs. */
export function enterAssembly(s: Sheet) {
  if (s.i !== -3 || s.j !== 2) return;
  const b = s.tiles[0]?.buildings[1];
  if (!b || !onSheet(b) || b.ring.length !== 54 || !DRUM.every((v, i) => b.ring[i] === v)) return;
  keepTreeClearance(b);
  b.ring.splice(6, 20, ...ENTRY);
  b.walls.splice(3, 10, ...ENTRY.filter((_, i) => i % 2 === 0).map(() => ({ street: 0, gap: 7, set: 0 })));
}
