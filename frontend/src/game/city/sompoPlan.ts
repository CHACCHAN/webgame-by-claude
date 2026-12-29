// SOMPO, Shinjuku. Metres above sea level, in tile -10,6. Keeping the
// photographed flared cut separate from the two straight service cores
// matters here: the old triangulated skirt split the western elevation.
import { USE, type Building } from './format';
import { hash, type V3 } from './mesh';
import { Plane } from './shops';

const RING = [2189, 7004, 1901, 7763, 79, 7134, 361, 6337, -1289, 5735, 604, 551,
              2244, 1150, 2439, 614, 4321, 1300, 4163, 1734, 5800, 2332, 3870, 7618];

export function isSompo(b: Building) {
  if (b.height !== 1868 || b.base !== 348 || b.storeys !== 43 || b.use !== USE.office || b.build !== 2 ||
      b.town !== 47 || b.walls.length !== 12 || b.ring.length !== RING.length ||
      b.roofs.length !== 35 || !RING.every((v, i) => b.ring[i] === v)) return false;
  // These vertices define both upper faces and the two feet. On a new
  // survey use ordinary walls until the silhouette has been rechecked.
  const match = (i: number, y: number, p: number[]) => {
    const r = b.roofs[i];
    return r.y[0] === y && r.ring.length === p.length && p.every((v, k) => r.ring[k] === v);
  };
  return match(11, 1949, [1793, 1039, -7, 6150, -71, 6180, 1763, 974]) &&
    match(13, 1949, [2807, 7176, 4661, 1969, 4730, 1941, 2832, 7239]) &&
    match(24, 777, [1763, 974, -71, 6180, -1225, 5705]) &&
    match(20, 210, [5726, 2358, 3850, 7558, 2832, 7239]) &&
    match(3, 2021, [290, 6837, 1911, 7455, 1969, 7584, 163, 6896]) &&
    match(5, 2021, [3549, 2592, 2314, 2141, 2371, 1987, 3605, 2438]) &&
    match(16, 2021, [3871, 2535, 2014, 1857, 2158, 1803, 3812, 2407]) &&
    match(29, 2021, [4193, 1360, 2537, 759, 2463, 622, 4321, 1300]);
}

export const SOMPO = { sill: 55.8, bend: 124, eaves: 229.7, core: 236.9, pitch: 4.15, step: 3, bays: 18 };

export function sompoGrid() {
  const grid = [SOMPO.sill];
  // The taller mechanical band over the first six levels and the
  // uppermost hall have their own heights in C05 and SP03.
  for (let i = 1; i <= 40; i++) grid.push(SOMPO.sill + i * SOMPO.pitch + (i >= 7 ? 1.5 : 0));
  grid.push(SOMPO.eaves);
  return grid;
}

export function side(x: number, z: number, u: number, v: number) {
  return new Plane(u, v, x, z, 0, Math.hypot(u - x, v - z));
}

/** SP03: a parabolic start from vertical and then its tangent.
 * The lower and upper edges in the survey do not run quite parallel. */
export function widening(y: number) {
  const t = Math.max(0, Math.min(1, (SOMPO.bend - y) / (SOMPO.bend - SOMPO.sill)));
  const join = .64;
  return (t < join ? t * t / join : 2 * t - join) / (2 - join);
}

export function outside(east: boolean) {
  // From left to right as seen from outside.
  const crown = east ? side(28.32, 72.39, 47.3, 19.41) : side(17.63, 9.74, -.71, 61.8);
  const foot = east ? side(38.5, 75.58, 57.26, 23.58) : side(6.34, 6.15, -12.25, 57.05);
  const point = (x: number, y: number, depth = 0): V3 => {
    const t = widening(y), u = x * foot.L / crown.L;
    return [(1 - t) * crown.x(x, depth) + t * foot.x(u, depth), y,
            (1 - t) * crown.z(x, depth) + t * foot.z(u, depth)];
  };
  return { point, width: crown.L };
}

// The two equipment houses are 7.9 m above the central roof. The old
// equipment-house elevation put both generic masts in mid-air.
export function sompoLamps(b: Building, out: number[], dx: number, dz: number) {
  const phase = hash(b.ring[0], b.ring[1]) * .999;
  for (const i of [3, 29]) {
    const p = b.roofs[i].ring;
    for (const j of [4, 6]) out.push(dx + p[j] / 100, SOMPO.core + .31, dz + p[j + 1] / 100, phase);
  }
  for (const east of [false, true]) {
    const { point, width } = outside(east);
    for (let k = 1; k <= 5; k++) {
      const top = k === 5, y = 34.8 + (SOMPO.eaves - 34.8) * k / 5;
      const [x, , z] = point(width - .31, y, top ? -.16 : .067);
      out.push(dx + x, y + (top ? .31 : 0), dz + z, top ? phase : -1);
      if (top) {
        const [u, , v] = point(.31, y, -.16);
        out.push(dx + u, y + .31, dz + v, phase);
      }
    }
  }
}
