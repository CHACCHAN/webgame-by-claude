// Footprints of the walls of 青梅街道ガード. Shared by the tile builder
// and the pedestrian survey. Use town metres here, tile metres in the mesh.
import { FLOOR, LEVEL, PART, PER, PROP, SIGN, TILE, type Part, type Sheet, type Tile } from './format';
import { galleryBorders, openGallery } from './omePassage';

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
// On the west forecourt the outside walk flares by 70 cm. Leave the
// first 2.6 m clear of railing where the side street meets the kerb.
// Continuing the fence right to the jamb cuts off the west crossing.
const west: Walk[] = [
  { side: 'north', start: [-904.44, 675.48], from: [-903.26, 682.22], to: [-941.99, 684.26], end: [-943.07, 678.99],
    rails: [[[-939.03, 686.02, 32.14], [-931.18, 685.49, 31.86], [-917, 684.52, 31.59], [-903.51, 683.57, 31.54]]] },
  { side: 'south', start: [-933.23, 732.68], from: [-933.55, 730.79], to: seam,
    rails: [[[-926.65, 730.25, 31.79], [-909.12, 734.64, 31.67], [-900.29, 736.37, 31.74]], [[-897.77, 736.88, 31.78], joint]] },
];
const east: Walk[] = [
  { side: 'south', from: seam, to: [-891.50, 741.00], end: [-890.98, 744.28],
    rails: [[joint, [-891.65, 738.08, 31.92]]] },
];

// The road-side jamb has to take the 85 cm deep exhibits behind
// the enamel prints. Carry the two nearly parallel faces between
// the skewed ends of the railway, leaving about 3 m clear.
const innerWest: Point = [-942.19, 683.27], innerEast: Point = [-903.43, 681.23];
const outerWest: Point = [-942.82, 680.16], outerEast: Point = [-903.95, 678.26];
const gallery: Gallery = [[innerWest, innerEast], [west[0].start!, outerEast, outerWest, west[0].end!]];
const opened: Walk[] = [{ ...west[0], start: innerEast, end: innerWest, gallery }, west[1]];

export function omeWalks(x: number, z: number, tile: Tile) {
  if (z !== Z || (x !== X && x !== X + TILE)) return null;
  if (!tile.floors.some((f) => f.t === FLOOR.rail && f.id === 149)) return null;
  if (x !== X) return east;
  return openGallery(tile.borders) ? opened : west;
}

/** The survey's seven square props under the northern walk and their crossbeam:
 * the bearing walls stand in their place, for the page and for whoever walks. */
export const omeProp = (x: number, { t, p, pts }: Part) =>
  x === X && pts[1] >= 3900 && pts[1] <= 4700 && pts[0] >= 8200 && pts[0] <= 11600 &&
  ((t === PART.pier && p[0] === 135 && p[1] === 1 && p[2] === 8 && p[3] === 8) || (t === PART.beam && p[0] === 10 && p[1] === 9));

/** The lamp on the east pavement stood in the walking line on
 * the narrow return. Set its foot 35 cm behind the low wall, high
 * on the bank. Only move this lamp if the new passage will be built.
 * Keep the prop slot and give the same position to all three workers. */
export function fitOmeLamp(s: Sheet) {
  if (s.i !== -2 || s.j !== 1) return;
  const tile = s.tiles[PER];
  if (!tile || !omeWalks(X, Z, tile)) return;
  const p = tile.props.find(p => p.t === PROP.lamp && p.p === 1 && p.level === LEVEL.ground &&
    p.x === 12474 && p.z === 4285 && p.a === 3);
  if (!p || !openGallery(galleryBorders(tile.borders))) return;
  p.x = 12535;
  p.z = 4148;
}

/** The 60 post moves beside a fence bay (39 cm west, 32 cm towards the kerb) to leave the walk open.
 * Keep the unadjusted survey intact, including each prop's seed. */
export function omePavement(tile: Tile, x: number, z: number): Tile {
  if (x !== X || !omeWalks(x, z, tile)) return tile;
  const props = tile.props.map((p) =>
    p.t === PROP.sign && p.p === SIGN.limit60 && p.x === 9559 && p.z === 4487 ? { ...p, x: 9520, z: 4519 } : p);
  return { ...tile, props, borders: galleryBorders(tile.borders) };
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
  // There is no kerb to follow between the walls. Lead through their
  // midpoints, turning out round the east jamb onto the outside walk.
  // Start on the west pavement before the undriven lane, where those
  // headed east can choose either walk. Pass north of the pole at
  // (−952.07, 684.34), leaving the trafficked corner well clear.
  if (paths[0].gallery) {
    const middle = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    return [
      [-960.60, 685.10], [-951.60, 682.10], [-950.10, 683.40],
      [-946.55, 682.15], middle(innerWest, outerWest), middle(innerEast, outerEast),
      // The strips are resampled and rounded. Lead the last sample
      // to the middle of the outer walk, so the inside member of a
      // pair has cleared the return *before* the group turns east.
      [-901.48, 679.92], [-901.22, 682.69], [-900.62, 683.48],
    ] satisfies Point[];
  }
}
