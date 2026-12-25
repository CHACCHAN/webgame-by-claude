// What grows on the banks beside the houses. Where a yard rises or falls so steeply that nobody could use it, the survey's
// land has no more to say than its slope; the ground's shader lays grass and soil there (`streetFloor.ts` `BANK`), and here
// stand the shrubs that hold such a bank in Tokyo: the azaleas of the planting strips, unclipped ones, in clumps, only where
// somebody passes. From the place alone, so everybody has the same (DOM-free: the city's workers).
import { KIND, LATTICE, PROP, TILE, TREE, fill, type Building } from './format';
import { upAt, type Relief } from './ground';
import { hash } from './mesh';
import { THING } from './planting';
import type { Spots } from './things/spots';

const cos = (deg: number) => Math.cos((deg * Math.PI) / 180);
/** the slope from which on shrubs hold a bank, on planted ground and in a yard, and from which on it is faced with stone */
const GREEN = cos(8), FROM = cos(10.5), TO = cos(41);
/** m: a place every so often, each moved a little; free to a wall, and to where one walks or drives; how far from there at most */
const EVERY = 1, WALL = 0.42, FREE = 0.8, SEEN = 7, STEP = 1.4;
/** m free to both sides of a door's way, and how far that goes out */
const WAY = 0.55, OUT = 7;
/** cells of the houses' raster (cm); of the land's lattice */
const CELL = 25, CELLS = (TILE * 100) / CELL, N = TILE / LATTICE;
const PLANTED = (1 << KIND.green) | (1 << KIND.wood) | (1 << KIND.earth), YARD = PLANTED | (1 << KIND.lot) | (1 << KIND.tarred) | (1 << KIND.tiled) | (1 << KIND.dirt) | (1 << KIND.site), STREET = (1 << KIND.road) | (1 << KIND.pavement);

/** a smooth number 0 … 1 by the place, in clumps some `size` m wide */
const clump = (x: number, z: number, size: number, salt: number) => {
  const u = x / size, v = z / size, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b);
  const h = (p: number, q: number) => hash(i + p, j + q, salt);
  return (h(0, 0) * (1 - s) + h(1, 0) * s) * (1 - t) + (h(0, 1) * (1 - s) + h(1, 1) * s) * t;
};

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
}

/** puts the shrubs of a tile's banks into `out`, THING numbers each (`planting.ts`), and says how many they are */
export function bankShrubs(o: BankPlace, out: number[]): number {
  const [x0, z0] = o.corner, n = Math.floor(TILE / EVERY), was = out.length, { h, kindAt } = o;
  // (which cells of the lattice slope at all: that is soon seen, and most of a town does not)
  const steep = new Uint8Array(N * N), rise = LATTICE * 100 * Math.tan((6 * Math.PI) / 180);
  let any = false;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = h.p(i, j), b = h.p(i + 1, j), c = h.p(i, j + 1), d = h.p(i + 1, j + 1);
    if (Math.max(a, b, c, d) - Math.min(a, b, c, d) > rise) (steep[j * N + i] = 1), (any = true);
  }
  if (!any) return 0;
  let taken: Uint8Array | null = null;
  const built = (x: number, z: number) => {
    if (!taken) {
      taken = new Uint8Array(CELLS * CELLS);
      for (const b of o.houses) if (b.build !== 3) fill(b.ring, CELL, CELLS, CELLS, (i, j) => (taken![j * CELLS + i] = 1), 0.01);
    }
    const i = Math.floor((x * 100) / CELL), j = Math.floor((z * 100) / CELL);
    return i < 0 || j < 0 || i >= CELLS || j >= CELLS || taken[j * CELLS + i] === 1;
  };
  /** whether one goes in and out there */
  const way = (x: number, z: number) => {
    const at = (f: Spots['kept'][number]['f'], u0: number, u1: number) => {
      const dx = x - f.bx, dz = z - f.bz, u = dx * f.rx + dz * f.rz, d = dx * f.nx + dz * f.nz;
      return d > -0.5 && d < OUT && u > u0 - WAY && u < u1 + WAY;
    };
    return !!o.spots && (o.spots.kept.some((k) => at(k.f, k.u0, k.u1)) || o.spots.shops.some((s) => at(s.f, s.door - 0.6, s.door + 0.6)));
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (!steep[Math.min(N - 1, Math.floor(((j + 0.5) * EVERY) / LATTICE)) * N + Math.min(N - 1, Math.floor(((i + 0.5) * EVERY) / LATTICE))]) continue;
    const X = x0 + i * EVERY, Z = z0 + j * EVERY, x = (i + 0.5) * EVERY + (hash(X, Z, 61) - 0.5) * 0.6, z = (j + 0.5) * EVERY + (hash(X, Z, 62) - 0.5) * 0.6;
    if (x < 0.9 || z < 0.9 || x > TILE - 0.9 || z > TILE - 0.9) continue;
    const k = kindAt(x * 100, z * 100);
    if (k < 0 || !((YARD >> k) & 1)) continue;
    const up = upAt(h, x * 100, z * 100);
    const from = (PLANTED >> k) & 1 ? GREEN : FROM;
    if (up[1] > from || up[1] < TO) continue;
    // (more of them the steeper it is; in clumps, with grass between)
    if (clump(x0 + x, z0 + z, 3.1, 63) * 0.75 + hash(X, Z, 64) * 0.25 > 0.45 + Math.min(0.35, (from - up[1]) * 6)) continue;
    let free = !built(x, z);
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!free) break;
      const q = kindAt((x + a * FREE) * 100, (z + b * FREE) * 100);
      free = (q < 0 || ((YARD >> q) & 1) === 1) && !built(x + a * WALL, z + b * WALL);
    }
    if (!free) continue;
    let seen = false;
    for (let r = STEP; r <= SEEN && !seen; r += STEP) for (let q = 0; q < 8 && !seen; q++) {
      const g = kindAt((x + r * Math.cos((q * Math.PI) / 4)) * 100, (z + r * Math.sin((q * Math.PI) / 4)) * 100);
      seen = g >= 0 && ((STREET >> g) & 1) === 1;
    }
    if (!seen || way(x, z)) continue;
    for (let p = 0; free && o.posts && p < o.posts.length; p += 4) free = Math.hypot(o.posts[p] - x, o.posts[p + 1] - z) > o.posts[p + 2] + 0.45;
    if (!free) continue;
    // (it grows straight up; its foot goes into the slope)
    const size = 0.95 + 0.7 * hash(X, Z, 65) ** 1.5;
    out.push(PROP.tree, x, o.y(x, z) - 0.09 * size, z, hash(X, Z, 66) * 2 * Math.PI, TREE.shrub * 8 + 3, size, 0.95 + 0.2 * hash(X, Z, 67), up[0] * 0.25, up[2] * 0.25);
  }
  return (out.length - was) / THING;
}
