// Footprints of the walls of 青梅街道ガード. Shared by the tile builder
// and the pedestrian survey. Use town metres here, tile metres in the mesh.
import { FLOOR, PROP, SIGN, TILE, TREE, type Tile } from './format';
import { galleryBorders, inEastMouth, openGallery } from './omePassage';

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
// Kerb rails. South: continue the existing short rail at the western
// mouth, then leave a gap for the control cabinet. At a joint carry
// the grade and the column through once.
export type Foot = [x: number, z: number, y: number];
export type Fence = Foot[];
export type Gallery = [[Point, Point], [Point, Point, Point, Point]];
export type Walk = { gallery?: Gallery; rails: Fence[]; side: 'north' | 'south'; from: Point; to: Point; start?: Point; end?: Point };
const seam: Point = [X + TILE, 739.91];
const joint: Foot = [X + TILE, 737.22, 31.81];
const west: Walk[] = [
  { side: 'north', start: [-904.44, 675.48], from: [-903.26, 682.22], to: [-941.85, 684.96], end: [-943.07, 678.99],
    rails: [[[-941.63, 686.2, 32.23], [-931.18, 685.49, 31.86], [-917, 684.52, 31.59], [-903.51, 683.57, 31.54]]] },
  { side: 'south', start: [-933.23, 732.68], from: [-933.55, 730.79], to: seam,
    rails: [[[-926.65, 730.25, 31.79], [-909.12, 734.64, 31.67], [-900.29, 736.37, 31.74]], [[-897.77, 736.88, 31.78], joint]] },
];
const east: Walk[] = [
  { side: 'south', from: seam, to: [-891.50, 741.00], end: [-890.98, 744.28],
    rails: [[joint, [-891.65, 738.08, 31.92]]] },
];

// At the new passage, stop each corner of the abutment half a metre
// behind the posted face. The next return rises from the other jamb.
const innerWest: Point = [-941.96, 684.44], innerEast: Point = [-903.35, 681.70];
const outerWest: Point = [-942.61, 681.24], outerEast: Point = [-903.91, 678.50];
const gallery: Gallery = [[innerWest, innerEast], [west[0].start!, outerEast, outerWest, west[0].end!]];
const opened: Walk[] = [{ ...west[0], start: innerEast, end: innerWest, gallery }, west[1]];

export function omeWalks(x: number, z: number, tile: Tile) {
  if (z !== Z || (x !== X && x !== X + TILE)) return null;
  if (!tile.floors.some((f) => f.t === FLOOR.rail && f.id === 149)) return null;
  if (x !== X) return east;
  return openGallery(tile.borders) ? opened : west;
}

/** The 60 post moves beside a fence bay (39 cm west, 32 cm towards the kerb) to leave the walk open.
 * Keep the unadjusted survey intact, including each prop's seed. */
export function omePavement(tile: Tile, x: number, z: number, forPeople = false): Tile {
  if (x !== X || !omeWalks(x, z, tile)) return tile;
  const props = tile.props.map((p) =>
    p.t === PROP.sign && p.p === SIGN.limit60 && p.x === 9559 && p.z === 4487 ? { ...p, x: 9520, z: 4519 } : p);
  const borders = galleryBorders(tile.borders);
  // The artist's seed of a street prop is its ordinal. Leave the
  // builder's array intact and prune the shrubs at planting time.
  if (forPeople && borders !== tile.borders) {
    const kept = props.filter((p) => !(p.t === PROP.tree && (p.p >> 3) === TREE.shrub && inEastMouth(p.x / 100, p.z / 100)));
    return { ...tile, props: kept, borders };
  }
  return { ...tile, props, borders };
}

/** For the walker's survey. The tapered divider is a row of overlapping
 * capsules. Each radius covers the larger end. Like people/ground.ts,
 * this must give the same result without trigonometry in every browser. */
export function omeBodies(x: number, z: number, tile: Tile, put: (ax: number, az: number, bx: number, bz: number, r: number, rail?: boolean) => void) {
  const paths = omeWalks(x, z, tile);
  if (!paths) return;
  for (const { start, from, to, end, rails, gallery: sides } of paths) {
    for (const wall of sides ?? []) for (let k = 1; k < wall.length; k++)
      put(...wall[k - 1], ...wall[k], 0.06);
    if (start) put(...start, ...from, 0.06);
    put(...from, ...to, 0.06);
    if (end) put(...to, ...end, 0.06);
    for (const row of rails) for (let k = 1; k < row.length; k++)
      put(row[k - 1][0], row[k - 1][1], row[k][0], row[k][1], 0.085, true);
  }
  if (x === X) for (const [[ax, az, a], [bx, bz, b]] of DIVIDERS) {
    const n = 10, dx = (bx - ax) / n, dz = (bz - az) / n;
    for (let i = 0; i < n; i++)
      put(ax + i * dx, az + i * dz, ax + (i + 1) * dx, az + (i + 1) * dz, a + (b - a) * (i + 1) / n);
  }
}
