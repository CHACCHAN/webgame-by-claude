// Footprints of the walls of 青梅街道ガード. Shared by the tile builder
// and the pedestrian survey. Use town metres here, tile metres in the mesh.
import { FLOOR, TILE, type Tile } from './format';

export const FOOT = 31.10, SEAT = 36.94;
export const X = -8 * TILE, Z = 5 * TILE;
export type Point = [x: number, z: number];
export type End = [x: number, z: number, radius: number];

// The lanes converge at the western crossing. The north divider starts
// further inside so the tail of a turning bus clears it.
export const DIVIDERS: [End, End][] = [
  [[-934.65, 699.45, 0.665], [-901.42, 699.56, 1.16]],
  [[-935.00, 715.89, 0.84], [-897.86, 721.61, 1.25]],
];

// Each face has its outward normal on the left. Turn back under the
// track bed at the two mouths. The southern walk crosses the tile seam.
export type Walk = { side: 'north' | 'south'; from: Point; to: Point; start?: Point; end?: Point };
const seam: Point = [X + TILE, 739.91];
const west: Walk[] = [
  { side: 'north', start: [-904.44, 675.48], from: [-903.26, 682.22], to: [-941.85, 684.96], end: [-943.07, 678.99] },
  { side: 'south', start: [-933.23, 732.68], from: [-933.55, 730.79], to: seam },
];
const east: Walk[] = [
  { side: 'south', from: seam, to: [-891.50, 741.00], end: [-890.98, 744.28] },
];

export function omeWalks(x: number, z: number, tile: Tile) {
  if (z !== Z || (x !== X && x !== X + TILE)) return null;
  if (!tile.floors.some((f) => f.t === FLOOR.rail && f.id === 149)) return null;
  return x === X ? west : east;
}

/** For the walker's survey. The tapered divider is a row of overlapping
 * capsules. Each radius covers the larger end. Like people/ground.ts,
 * this must give the same result without trigonometry in every browser. */
export function omeBodies(x: number, z: number, tile: Tile, put: (ax: number, az: number, bx: number, bz: number, r: number) => void) {
  const paths = omeWalks(x, z, tile);
  if (!paths) return;
  for (const { start, from, to, end } of paths) {
    if (start) put(...start, ...from, 0.06);
    put(...from, ...to, 0.06);
    if (end) put(...to, ...end, 0.06);
  }
  if (x === X) for (const [[ax, az, a], [bx, bz, b]] of DIVIDERS) {
    const n = 10, dx = (bx - ax) / n, dz = (bz - az) / n;
    for (let i = 0; i < n; i++)
      put(ax + i * dx, az + i * dz, ax + (i + 1) * dx, az + (i + 1) * dz, a + (b - a) * (i + 1) / n);
  }
}
