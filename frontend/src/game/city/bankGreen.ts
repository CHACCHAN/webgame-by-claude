// What grows on the banks beside the houses. Where a yard rises or falls so steeply that nobody could use it, the survey's
// land has no more to say than its slope; the ground's shader lays grass and soil there (`streetFloor.ts` `BANK`), and here
// stand the shrubs that hold such a bank in Tokyo: the azaleas of the planting strips, unclipped ones, in clumps, only where
// somebody passes. From the place alone, so everybody has the same (DOM-free: the city's workers).
import { KIND, LATTICE, PROP, TILE, TREE, fill, type Building } from './format';
import { upAt, type Relief } from './ground';
import { hash } from './mesh';
import { THING } from './planting';
import type { Spots } from './things/spots';
import { entered } from './mounds';
import { clump } from './weeds';
import { westStoreDoors } from './westStoreApproach';

const cos = (deg: number) => Math.cos((deg * Math.PI) / 180);
/** the slope from which on shrubs hold a bank, on planted ground, in a yard, on a mound (`mounds.ts`) and beside a railway's tracks, and from which on it is faced with stone */
const GREEN = cos(8), FROM = cos(13.5), MOUND = cos(12), RAIL = cos(17), TO = cos(41);
/** m: a place every so often, each moved a little; free to a wall, and to where one walks or drives; how far from there at most */
const EVERY = 1, WALL = 0.42, FREE = 0.8, SEEN = 7, STEP = 1.4;
/** m free to both sides of a door's way, and how far that goes out */
const WAY = 0.55, OUT = 7;
/** of a shrub's size: how far from its middle it feels the ground, and how much deeper than the soil's skin it goes at most */
const BELOW = 0.55, DEEP = 0.36;
/** cells of the houses' raster (cm); of the land's lattice */
const CELL = 25, CELLS = (TILE * 100) / CELL, N = TILE / LATTICE;
// (not KIND.void: over a road's cut there is no land, and the shrubs of the bank that was there hung in the air)
const DEEPER = (1 << KIND.ballast) | (1 << KIND.water) | (1 << KIND.void), EDGE = 2.2;
const PLANTED = (1 << KIND.green) | (1 << KIND.wood) | (1 << KIND.earth), YARD = PLANTED | (1 << KIND.lot) | (1 << KIND.tarred) | (1 << KIND.tiled) | (1 << KIND.dirt) | (1 << KIND.site) | (1 << KIND.ballast), STREET = (1 << KIND.road) | (1 << KIND.pavement);

export interface BankPlace {
  h: Relief;
  houses: readonly Pick<Building, 'ring' | 'build'>[];
  /** the ground at a place (cm from the tile's corner), −1 beyond the tile; its height there (m, places in m) */
  kindAt: (x: number, z: number) => number;
  y: (x: number, z: number) => number;
  /** the tile's corner in the city (m) */
  corner: readonly [number, number];
  /** where the doors are; x, z, r, height each: what else stands there */
  spots?: Pick<Spots, 'kept' | 'shops'>;
  posts?: readonly number[];
  /** 0 … 1 how much of a mound it is there (`mounds.ts`) */
  mound?: (x: number, z: number) => number;
}

/**
 * How a shrub sits on its ground: the height of its foot, and how far the ground falls a metre to x and z (`plantsOf` in `trees.ts` lays it along that). What is
 * clipped or grows close on a slope is as high above it everywhere: standing straight up, a bed was a stair of flat cakes. A little into the soil, further
 * where the ground beside it is lower than its slope says
 */
export function seated(y: BankPlace['y'], x: number, z: number, size: number): [number, number, number] {
  const r = BELOW * size, h = y(x, z), a = y(x - r, z), b = y(x + r, z), c = y(x, z - r), d = y(x, z + r), dx = (a - b) / (2 * r), dz = (c - d) / (2 * r);
  return [h - 0.05 * size - Math.min(DEEP * size, Math.max(0, h - (a + b) / 2, h - (c + d) / 2)), dx, dz];
}

/** whether a house stands at a place of the tile (m), or it lies beyond the tile */
function housesIn(houses: BankPlace['houses']): (x: number, z: number) => boolean {
  let taken: Uint8Array | null = null;
  return (x, z) => {
    if (!taken) {
      taken = new Uint8Array(CELLS * CELLS);
      for (const b of houses) if (b.build !== 3) fill(b.ring, CELL, CELLS, CELLS, (i, j) => (taken![j * CELLS + i] = 1), 0.01);
    }
    const i = Math.floor((x * 100) / CELL), j = Math.floor((z * 100) / CELL);
    return i < 0 || j < 0 || i >= CELLS || j >= CELLS || taken[j * CELLS + i] === 1;
  };
}

/** a park's shrubs: a place every so often (m); free to where one walks or drives; how deep the belt along its rim is, how far off a carriageway makes it a street's */
const PARK = { every: 1.32, free: 0.8, belt: 3.3, street: 8.5 };
const ROUND = Array.from({ length: 8 }, (_, q) => [Math.cos((q * Math.PI) / 4), Math.sin((q * Math.PI) / 4)] as const);
/**
 * What grows under the trees of parks and planted yards (`parkGreen.ts`): along the rim a belt of shrubs, thick and thin, open here and there, for that is what
 * one sees of a park from the street; in the wood clumps of them. Where it is steep the bank's own stand (`bankShrubs`). THING numbers each into `out`.
 */
export function parkShrubs(o: BankPlace, out: number[]): number {
  const [x0, z0] = o.corner, { h, kindAt } = o, E = PARK.every, was = out.length, GREENS = (1 << KIND.green) | (1 << KIND.wood);
  // (beyond the tile it goes on: a seam is no rim)
  const green = (x: number, z: number) => { const k = kindAt(x * 100, z * 100); return k < 0 || ((GREENS >> k) & 1) === 1; };
  // (a look at every fourth metre says whether there is a park at all)
  let any = false;
  for (let z = 1; z < TILE && !any; z += 4) for (let x = 1; x < TILE && !any; x += 4) any = green(x, z);
  if (!any) return 0;
  const built = housesIn(o.houses), way = entered(o.spots, false, OUT, WAY);
  for (let j = Math.floor(z0 / E); j * E < z0 + TILE; j++) for (let i = Math.floor(x0 / E); i * E < x0 + TILE; i++) {
    const X = (i + 0.5 * (j & 1)) * E + (hash(i, j, 81) - 0.5) * 0.6, Z = j * E + (hash(i, j, 82) - 0.5) * 0.6, x = X - x0, z = Z - z0;
    if (x < 0.9 || z < 0.9 || x > TILE - 0.9 || z > TILE - 0.9 || !green(x, z)) continue;
    const belt = clump(X, Z, 9, 83) * 0.62 + clump(X, Z, 31, 84) * 0.38, inner = clump(X, Z, 6.5, 85);
    // (most places have none: that is soon said)
    if (belt < 0.36 && inner < 0.74) continue;
    if (ROUND.some(([a, b]) => !green(x + a * PARK.free, z + b * PARK.free))) continue;
    const rim = ROUND.some(([a, b]) => !green(x + a * PARK.belt, z + b * PARK.belt));
    // (it closes the park towards the street; along its own ways it is a bed here and there)
    if (rim ? belt < 0.36 || (belt < 0.62 && !ROUND.some(([a, b]) => kindAt((x + a * PARK.street) * 100, (z + b * PARK.street) * 100) === KIND.road)) : inner < 0.74 || kindAt(x * 100, z * 100) !== KIND.wood) continue;
    if (upAt(h, x * 100, z * 100)[1] < GREEN || built(x, z) || ROUND.some(([a, b]) => built(x + a * WALL * 1.6, z + b * WALL * 1.6)) || way(x, z)) continue;
    let free = true;
    for (let p = 0; free && o.posts && p < o.posts.length; p += 4) free = Math.hypot(o.posts[p] - x, o.posts[p + 1] - z) > o.posts[p + 2] + 0.3;
    if (!free) continue;
    // (shrubs planted together are of one height, and wider than high where nobody clips them)
    const size = 1.05 + 0.85 * clump(X, Z, 14, 86) + 0.35 * (hash(i, j, 87) - 0.5), [y, dx, dz] = seated(o.y, x, z, size);
    out.push(PROP.tree, x, y, z, hash(i, j, 88) * 2 * Math.PI, TREE.shrub * 8 + 3, size, 0.95 + 0.3 * hash(i, j, 89), dx + (hash(i, j, 90) - 0.5) * 0.2, dz + (hash(i, j, 91) - 0.5) * 0.2);
  }
  return (out.length - was) / THING;
}

/** puts the shrubs of a tile's banks into `out`, THING numbers each (`planting.ts`), and says how many they are */
export function bankShrubs(o: BankPlace, out: number[]): number {
  const [x0, z0] = o.corner, n = Math.floor(TILE / EVERY), was = out.length, { h, kindAt } = o;
  // (which cells of the lattice slope at all: that is soon seen, and most of a town does not)
  const steep = new Uint8Array(N * N), rise = LATTICE * 100 * Math.tan((4 * Math.PI) / 180);
  let any = false;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = h.p(i, j), b = h.p(i + 1, j), c = h.p(i, j + 1), d = h.p(i + 1, j + 1);
    if (Math.max(a, b, c, d) - Math.min(a, b, c, d) > rise) (steep[j * N + i] = 1), (any = true);
  }
  if (!any) return 0;
  const built = housesIn(o.houses);
  /** whether one goes in and out there */
  const way = entered(o.spots, false, OUT, WAY), store = westStoreDoors(o.corner);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (!steep[Math.min(N - 1, Math.floor(((j + 0.5) * EVERY) / LATTICE)) * N + Math.min(N - 1, Math.floor(((i + 0.5) * EVERY) / LATTICE))]) continue;
    const X = x0 + i * EVERY, Z = z0 + j * EVERY, x = (i + 0.5) * EVERY + (hash(X, Z, 61) - 0.5) * 0.6, z = (j + 0.5) * EVERY + (hash(X, Z, 62) - 0.5) * 0.6;
    if (x < 0.9 || z < 0.9 || x > TILE - 0.9 || z > TILE - 0.9) continue;
    const k = kindAt(x * 100, z * 100);
    if (k < 0 || !((YARD >> k) & 1)) continue;
    const up = upAt(h, x * 100, z * 100);
    const mound = o.mound && !((PLANTED >> k) & 1) && k !== KIND.ballast ? o.mound(x, z) : 0, from = (PLANTED >> k) & 1 ? GREEN : k === KIND.ballast ? RAIL : FROM + mound * (MOUND - FROM);
    if (up[1] > from || up[1] < TO) continue;
    // (more of them the steeper it is; in beds, with grass between; a mound in a yard, up against a house, is one bed of them: grass alone looked like
    // a heap somebody had left there)
    if (clump(x0 + x, z0 + z, 4.3, 63) * 0.9 + hash(X, Z, 64) * 0.1 > ((PLANTED >> k) & 1 ? 0.45 : 0.62) + 0.25 * mound + Math.min(0.35, (from - up[1]) * 6)) continue;
    let free = !built(x, z);
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!free) break;
      const q = kindAt((x + a * FREE) * 100, (z + b * FREE) * 100);
      free = (q < 0 || ((YARD >> q) & 1) === 1) && !built(x + a * WALL, z + b * WALL);
    }
    // (at the edge of a railway's cut or of a moat the survey's lattice slopes and the ground does not: there it ends at a wall, and shrubs stood on bare asphalt)
    if (!free || ROUND.some(([a, b]) => { const q = kindAt((x + a * EDGE) * 100, (z + b * EDGE) * 100); return q >= 0 && ((DEEPER >> q) & 1) !== ((DEEPER >> k) & 1); })) continue;
    let seen = false, street = false;
    for (let r = STEP; r <= SEEN && !seen; r += STEP) for (let q = 0; q < 8 && !seen; q++) {
      const g = kindAt((x + r * ROUND[q][0]) * 100, (z + r * ROUND[q][1]) * 100);
      // (along a park's own way, told as an island, a bed or two: held to the brim every slope of a park was a field of round bushes)
      street = g >= 0 && ((STREET >> g) & 1) === 1;
      seen = street || (g === KIND.island && r < 2);
    }
    // (… and that a long one: a bush every other metre beside a stepped way was a row of loaves)
    if (!seen || way(x, z) || store?.(x,z) || (!street && clump(x0 + x, z0 + z, 17, 69) < 0.62)) continue;
    // (… and further from such an edge than that: whether the ground itself slopes says its height a step to each side)
    if (((o.y(x + 0.8, z) - o.y(x - 0.8, z)) ** 2 + (o.y(x, z + 0.8) - o.y(x, z - 0.8)) ** 2) / 2.56 < 0.36 * (1 / (up[1] * up[1]) - 1)) continue;
    for (let p = 0; free && o.posts && p < o.posts.length; p += 4) free = (o.posts[p] - x) ** 2 + (o.posts[p + 1] - z) ** 2 > (o.posts[p + 2] + 0.45) ** 2;
    if (!free) continue;
    // (those of a bed are of one height: it closes to one skin along the bank)
    const size = 0.95 + 0.45 * clump(x0 + x, z0 + z, 8, 68) + 0.3 * hash(X, Z, 65) ** 1.5, [y, dx, dz] = seated(o.y, x, z, size);
    out.push(PROP.tree, x, y, z, hash(X, Z, 66) * 2 * Math.PI, TREE.shrub * 8 + 3, size, 0.98 + 0.2 * hash(X, Z, 67), dx, dz);
  }
  return (out.length - was) / THING;
}
