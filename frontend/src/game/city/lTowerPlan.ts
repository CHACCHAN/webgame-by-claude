// Shinjuku L Tower, -3_1 tile 11. All points in cm from its NW corner.
// The stepped return is hidden from Kita-dori, visible from the station.
// See docs/realism/l-tower.md for the measurements.
import { USE, type Building } from './format';

const RING = [-2414, 9794, -2111, 9426, -1892, 9391, -2093, 6398, -1160, 6335, -1196, 5791, -648, 5754,
  -633, 5982, 2786, 5690, 5720, 8758, 5889, 11579, -2640, 12209, -2654, 11941, -3797, 11975, -3799, 11934,
  -3756, 11930, -3765, 11745, -3798, 11745, -3801, 11703, -2668, 11673, -2257, 11645, -1772, 11169,
  -1842, 10121, -1998, 10140];
const LEVELS = [88, 88, 1243, 1243, 157, 581, 1243, 83, 581, 83, 1239, 88, 907, 83, 88, 171, 88, 1243, 88,
  171, 911, 911, 171, 1243, 88, 171, 577, 1243, 166, 157, 1243, 83, 88, 171, 1243, 1178, 1243, 1243];

// Roof and corner numbers from the survey. A new perimeter or step
// needs measuring before the large spans of glass can go back on it.
const ENDS = [
  [6, 3, -2093, 6398], [6, 0, -611, 6298], [27, 7, -571, 6900], [2, 2, 199, 6848],
  [2, 3, 267, 7868], [30, 2, 831, 7830], [30, 3, 924, 9214], [34, 6, 2740, 9092],
  [34, 7, 2789, 9825], [3, 2, 3384, 9785], [3, 3, 3484, 11265], [17, 3, -1742, 11617],
  [21, 0, 1422, 7790], [21, 1, 1515, 9174], [5, 0, 2013, 7750], [5, 1, 2106, 9134],
  [22, 1, 164, 6327], [22, 2, 1948, 6207], [25, 13, 1984, 6743], [25, 22, 5098, 8929],
  [25, 23, 5269, 11473], [25, 25, 4555, 10897], [25, 26, 3464, 10970],
  [28, 3, 217, 6373], [28, 15, 5215, 11426], [4, 1, -1842, 10121], [4, 3, -2111, 9426],
  [29, 0, -1998, 10140], [29, 1, -2414, 9794], [29, 2, -2111, 9426],
];

export function isLTower(b: Building) {
  return b.height === 570 && b.base === 360 && b.storeys === 31 && b.use === USE.office &&
    b.build === 2 && b.town === 47 && b.walls.length === 24 && b.ring.length === RING.length &&
    b.roofs.length === LEVELS.length && RING.every((v, i) => b.ring[i] === v) &&
    LEVELS.every((v, i) => b.roofs[i].y.length === (i === 29 ? 3 : 1) && b.roofs[i].y[0] === v) &&
    b.roofs[4].ring.length === 8 && b.roofs[25].ring.length === 60 &&
    b.roofs[28].ring.length === 44 && b.roofs[29].ring.length === 6 &&
    b.roofs[29].y[1] === 124 && b.roofs[29].y[2] === 157 &&
    ENDS.every(([i, j, x, z]) => b.roofs[i].ring[j * 2] === x && b.roofs[i].ring[j * 2 + 1] === z);
}

export const CANOPY = { centre: .504, half: 5.42, reach: 1.14, top: 48.83 };

/** In centimetres for the same 2 m raster as the roof. The short
 * glass porch above the terrace belongs to the near mesh only. */
export function lTowerCanopy(b: Building) {
  const [x, z] = joint(b, 25, 23), [u, v] = joint(b, 25, 22);
  const L = Math.hypot(u - x, v - z), dx = (u - x) / L, dz = (v - z) / L;
  const { centre, half, reach } = CANOPY;
  const p = (s: number, t: number) => [(x + dx * s - dz * t) * 100, (z + dz * s + dx * t) * 100];
  const left = L * centre - half, right = L * centre + half;
  return [...p(right, 0), ...p(right, reach), ...p(left, reach), ...p(left, 0)];
}

export const L_TOWER = { terrace: 44.3, step: 94.1, shoulder: 127.1, roof: 160.3,
  first: 52.79, pitch: 3.735, count: 27, window: 1.28 };

export type Joint = [number, number];

export function joint(b: Building, i: number, j: number): Joint {
  const r = b.roofs[i].ring;
  return [r[j * 2] / 100, r[j * 2 + 1] / 100];
}

/** The two lower projecting wings meet the same long face. Split
 * that face at the two junctions instead of taking three coincident
 * walls to the ground, as the unpaired roof edges would do.
 */
export function lTowerSides(b: Building) {
  const { terrace, step, shoulder, roof } = L_TOWER;
  const [nw, ne, b1, b2, c1, c2, d1, d2, e1, e2, se, sw, s1, s2, t1, t2] = ENDS.slice(0, 16).map(([i, j]) => joint(b, i, j));
  const face = (from: Joint, to: Joint, low = terrace, top = roof) => ({ from, to, low, top });
  return [
    face(nw, ne), face(ne, b1), face(b1, b2), face(b2, c1), face(c1, c2),
    face(c2, d1, shoulder), face(d1, s2, shoulder), face(s2, t2, step), face(t2, d2),
    face(d2, e1), face(e1, e2), face(e2, se), face(se, sw), face(sw, nw),
    face(c2, s1, terrace, shoulder), face(s1, s2, step, shoulder),
    face(s1, t1, terrace, step), face(t1, t2, terrace, step),
  ];
}
