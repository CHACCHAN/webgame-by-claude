// Shinjuku Nomura Building. The two office wings, the service cores
// and the taller plant room have five different roof boundaries.
// See docs/realism/nomura.md for the window grid and the reference views.
import { USE, type Building } from './format';
import { hash } from './mesh';

const RING = [7777, 3568, 6794, 3219, 6881, 2977, 5786, 2589, 5734, 2481, 7459, -2388, 7600, -2420, 8721, -2023,
              8819, -2301, 9750, -1972, 9658, -1713, 10675, -1353, 10770, -1133, 9064, 3682, 8986, 3719, 7865, 3321];

// West, east, south, north, centre. Floor of each roof behind the parapet.
const ROOFS: [number, number, number[]][] = [
  [27, 2114, [8523, -1987, 8398, -1634, 8177, -1712, 6706, 2445, 6937, 2526, 6820, 2850, 5858, 2509, 5842, 2475, 7535, -2303, 7594, -2316]],
  [18, 2114, [8469, 3069, 9941, -1088, 9690, -1176, 9822, -1549, 10600, -1273, 10663, -1129, 8984, 3610, 8118, 3305, 8233, 2985]],
  [2, 1887, [7994, 3261, 7804, 3193, 7716, 3440, 6922, 3159, 6975, 3011, 6909, 2987, 7081, 2508, 8131, 2880]],
  [14, 1887, [8637, -1947, 8782, -1895, 8880, -2173, 9622, -1911, 9530, -1652, 9706, -1590, 9548, -1143, 8486, -1519]],
  [25, 2181, [8299, -1457, 9686, -966, 8348, 2814, 6961, 2323]],
];

export type Joint = [number, number]; // cm in tile -11, 6
const NW: Joint = [8238, -1585], SW: Joint = [6833, 2384], SE: Joint = [8409, 2941], NE: Joint = [9813, -1027];
const NL: Joint = [8459, -1506], NR: Joint = [9563, -1116], SL: Joint = [7065, 2466], SR: Joint = [8172, 2858];
const END: Joint[] = [[8650, -2048], [9761, -1676], [7990, 3365]];
// A new survey that moves a junction needs its plate outlines checked.
const TIES: [number, number, number, Joint][] = [
  [19, 3, 2186, NW], [3, 3, 2186, SW], [3, 2, 2186, SE], [24, 2, 2186, NE],
  [20, 3, 2119, NL], [8, 2, 2119, NR], [15, 2, 1890, SL], [15, 3, 1890, SR],
  [20, 2, 2119, END[0]], [8, 3, 2119, END[1]], [0, 2, 2119, END[2]],
];

export function isNomura(b: Building) {
  if (b.height !== 1428 || b.base !== 301 || b.storeys !== 50 || b.use !== USE.office || b.build !== 2 ||
      b.town !== 47 || b.walls.length !== 16 || b.roofs.length !== 30 || b.ring.length !== RING.length ||
      b.roofs[4].y[0] !== 2119 || b.roofs[12].y[0] !== 1890 ||
      !RING.every((v, i) => b.ring[i] === v)) return false;
  return ROOFS.every(([i, h, p]) => {
    const { y, ring } = b.roofs[i];
    return y.length === 1 && y[0] === h && ring.length === p.length && p.every((v, k) => ring[k] === v);
  }) && TIES.every(([i, k, h, [x, z]]) => {
    const { y, ring } = b.roofs[i];
    return y.length === 1 && y[0] === h && ring[k * 2] === x && ring[k * 2 + 1] === z;
  });
}

export const NOMURA = {
  base: 30.1, sill: 45.125, pitch: 3.69, regular: 48, long: 34, end: 6,
  core: 219.1, eaves: 242, plant: 248.7,
};

const corner = (p: number[], i: number): Joint => [p[2 * i], p[2 * i + 1]];

function foot(a: Joint, b: Joint, x: number, z: number): Joint {
  const u = b[0] - a[0], v = b[1] - a[1], t = ((x - a[0]) * u + (z - a[1]) * v) / (u * u + v * v);
  return [a[0] + u * t, a[1] + v * t];
}

/** The original pieces leave gaps near both cores. Use a common
 * boundary for both sides of every step. Project the three ends that
 * miss the footprint by a few mm onto its actual edge.
 */
export function nomuraRoofs(b: Building) {
  const v = Array.from({ length: 16 }, (_, i) => corner(b.ring, i));
  const a = foot(v[6], v[7], ...END[0]), c = foot(v[10], v[11], ...END[1]), d = foot(v[14], v[15], ...END[2]);
  const half: Joint = [(v[1][0] + v[2][0]) / 2, (v[1][1] + v[2][1]) / 2];
  // A repeated inner index closes a triangular piece at a chamfer.
  function roof(j: number, top: number, outline: Joint[], inside: number[]) {
    const { ring, y } = b.roofs[ROOFS[j][0]];
    return { outline, top, floor: (b.base + y[0]) / 10, inner: inside.map(i => corner(ring, i)) };
  }
  const { eaves, core, plant } = NOMURA;
  return [
    roof(0, eaves, [v[2], v[3], v[4], v[5], v[6], a, NL, NW, SW, SL], [5, 6, 7, 8, 9, 0, 1, 2, 3, 4]),
    roof(1, eaves, [c, v[11], v[12], v[13], v[14], d, SR, SE, NE, NR], [3, 4, 5, 6, 6, 7, 8, 0, 1, 2]),
    roof(2, core, [v[2], SL, SR, d, v[15], v[0], v[1], half], [5, 6, 7, 0, 1, 2, 3, 4]),
    roof(3, core, [a, v[7], v[8], v[9], v[10], c, NR, NL], [0, 1, 2, 3, 4, 5, 6, 7]),
    roof(4, plant, [NW, NL, NR, NE, SE, SR, SL, SW], [0, 0, 1, 1, 2, 2, 3, 3]),
  ];
}

export type NomuraRoof = ReturnType<typeof nomuraRoofs>[number];

/** One strip per outer edge. Keep the same outlines for the mesh
 * and for the light grid. Fill the well separately so a low roof
 * cannot overwrite a taller neighbouring building.
 */
export function nomuraCoping({ outline: rim, inner }: NomuraRoof, put: (face: Joint[]) => void) {
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length;
    const face = [rim[i], rim[j], inner[j]];
    if (inner[i][0] !== inner[j][0] || inner[i][1] !== inner[j][1]) face.push(inner[i]);
    put(face);
  }
}

export function nomuraTops(b: Building, draw: (ring: number[], height: number) => void) {
  for (const roof of nomuraRoofs(b)) {
    draw(roof.inner.flat(), Math.round(roof.floor * 10) - b.base);
    nomuraCoping(roof, face => draw(face.flat(), Math.round(roof.top * 10) - b.base));
  }
}

// Four intermediate levels, one fifth of the wing height apart.
export const nomuraLightHeight = (k: number) => 38.8 + (NOMURA.eaves - 38.8) * k / 5;

/** The beacons by the wings are on the chamfers, not 7.9 m in the
 * air at the height of the plant room. Both sides of NM04 show them.
 */
export function nomuraLamps(b: Building, out: number[], dx: number, dz: number) {
  const { eaves, plant } = NOMURA, when = hash(b.ring[0], b.ring[1]) * .999;
  for (const i of [3, 5, 11, 13]) {
    const a = corner(b.ring, i), c = corner(b.ring, i + 1);
    const x = dx + (a[0] + c[0]) / 200, z = dz + (a[1] + c[1]) / 200;
    const s = Math.hypot(c[0] - a[0], c[1] - a[1]);
    for (let k = 1; k <= 4; k++) {
      out.push(x + .13 * (c[1] - a[1]) / s, nomuraLightHeight(k), z - .13 * (c[0] - a[0]) / s, -1);
    }
    out.push(x, eaves + .24, z, when);
  }
  for (const [x, z] of [NW, NE, SE, SW]) out.push(dx + x * .01, plant + .24, dz + z * .01, when);
}
