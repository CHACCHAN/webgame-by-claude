// The weeds of a town: tufts of grass, dandelions and fleabane in the joint at the foot of a wall, round a pole, in a tree's pit.
// No photograph of a lane in Tokyo is without them, and none of a shopping street has many: the livelier a house's quarter, the
// fewer. Leaves of a few triangles in the mesh of what matters only close by, so they cost no draw call and no texture. From the
// place alone, so everybody has the same (DOM-free: the city's workers).
import { KIND, TILE, fill, type Building } from './format';
import { STUFF, hash, paint, type Paint, type Solids } from './mesh';
import type { Spots } from './things/spots';

/** m along a wall from one place for a tuft to the next; how far off it one stands */
const EVERY = 0.28, OFF = 0.06, SPREAD = 0.06;
/** m: how far before a wall there must be a street or a pavement, or nobody sees what grows there */
const SEEN = [0.7, 1.6, 2.6, 3.8];
/** m free beside a door's way and before it */
const WAY = 0.35, OUT = 1.6;
/** cells of the houses' raster (cm) */
const CELL = 25, CELLS = (TILE * 100) / CELL;
const STREET = (1 << KIND.road) | (1 << KIND.pavement), HARD = STREET | (1 << KIND.lot) | (1 << KIND.tarred) | (1 << KIND.tiled) | (1 << KIND.earth) | (1 << KIND.dirt) | (1 << KIND.gravel) | (1 << KIND.site) | (1 << KIND.island) | (1 << KIND.green);
/** most of it dark green, some fresh, some dry */
const GREEN = ['#3f5424', '#4c6229', '#34481f', '#5d6d31', '#6e7335'].map((c) => paint(c, STUFF.leaf)), DRY = ['#8d7f4d', '#a08f60'].map((c) => paint(c, STUFF.leaf));

/** a smooth number 0 … 1 by the place, in clumps some `size` m wide */
export const clump = (x: number, z: number, size: number, salt: number) => {
  const u = x / size, v = z / size, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b);
  const h = (p: number, q: number) => hash(i + p, j + q, salt);
  return (h(0, 0) * (1 - s) + h(1, 0) * s) * (1 - t) + (h(0, 1) * (1 - s) + h(1, 1) * s) * t;
};

/** a leaf that bends over: `a` = where to, `up` = how far from upright it starts and ends (radians); lit like the ground it grows from */
function leaf(t: Solids, x: number, y: number, z: number, a: number, long: number, wide: number, up: readonly [number, number], c: Paint) {
  const dx = Math.sin(a), dz = Math.cos(a), sx = (dz * wide) / 2, sz = (-dx * wide) / 2, o = t.count, nx = dx * 0.4, nz = dz * 0.4, ny = 0.9;
  const mr = Math.sin(up[0]) * long * 0.55, my = Math.cos(up[0]) * long * 0.55, tr = mr + Math.sin(up[1]) * long * 0.45, ty = my + Math.cos(up[1]) * long * 0.45;
  const put = (r: number, h: number, s: number, shade: number) => t.vertex(x + dx * r + sx * s, y + h, z + dz * r + sz * s, nx, ny, nz, [c[0] * shade, c[1] * shade, c[2] * shade, c[3]]);
  put(0, 0, -0.45, 0.5), put(0, 0, 0.45, 0.5), put(mr, my, -1, 0.9), put(mr, my, 1, 0.9), put(tr, ty, 0, 1.15);
  // (seen from both sides)
  for (const [p, q, r] of [[0, 1, 2], [1, 3, 2], [2, 3, 4]]) t.index.push3(o + p, o + q, o + r), t.index.push3(o + p, o + r, o + q);
}

/** one plant; `free` = the way it leans, away from what it grows at */
function tuft(t: Solids, x: number, y: number, z: number, free: number, r: (n: number) => number) {
  const kind = r(0), size = 0.6 + 0.75 * r(1) ** 1.6, dry = r(2) < 0.13, own = GREEN[Math.floor(r(3) * GREEN.length)], hue = 0.8 + 0.45 * r(4);
  const c = (k: number): Paint => {
    const p = dry || r(40 + k) < 0.09 ? DRY[k & 1] : own;
    return [p[0] * hue, p[1] * hue, p[2] * hue, p[3]];
  };
  // (between the two sides of the wall: nothing grows into it)
  const way = (k: number, n: number) => free + ((k + 0.5) / n - 0.5) * 2.7 + (r(10 + k) - 0.5) * 0.5;
  if (kind < 0.62) {
    // grass
    const n = 7 + Math.floor(r(5) * 5);
    for (let k = 0; k < n; k++) leaf(t, x + (r(20 + k) - 0.5) * 0.05, y, z + (r(30 + k) - 0.5) * 0.05, way(k, n), (0.09 + 0.12 * r(50 + k)) * size, 0.009 + 0.004 * size, [0.15 + 0.4 * r(60 + k), 0.7 + 0.8 * r(70 + k)], c(k));
  } else if (kind < 0.88) {
    // a rosette: dandelion, plantain
    const n = 6 + Math.floor(r(5) * 3);
    for (let k = 0; k < n; k++) leaf(t, x, y, z, way(k, n) + (k & 1 ? 0.2 : -0.2), (0.07 + 0.06 * r(50 + k)) * size, 0.024 * size, [0.75 + 0.4 * r(60 + k), 1.25 + 0.35 * r(70 + k)], c(k));
  } else {
    // fleabane: a stalk with its leaves
    const high = (0.18 + 0.22 * r(6)) * size, tilt = 0.1 + 0.15 * r(7), n = 7;
    leaf(t, x, y, z, free, high * 1.08, 0.008, [tilt, tilt + 0.1], c(0));
    for (let k = 1; k < n; k++) {
      const q = 0.2 + (0.75 * k) / n;
      leaf(t, x + Math.sin(free) * Math.sin(tilt) * high * q, y + high * q, z + Math.cos(free) * Math.sin(tilt) * high * q, free + (((k * 2.4) % 3.6) - 1.8), (0.09 - 0.05 * q) * (0.7 + 0.5 * size), 0.016, [0.8, 1.3], c(k));
    }
  }
}

export interface WeedPlace {
  houses: readonly Pick<Building, 'ring' | 'build'>[];
  /** the walls of houses and yards: from x, z to x, z, from y to y (m), six numbers each */
  stops: readonly number[];
  /** poles, trees …: x, z, radius, how high */
  posts: readonly number[];
  /** the ground at a place (cm from the tile's corner), −1 beyond the tile; its height there (m, places in m) */
  kindAt: (x: number, z: number) => number;
  y: (x: number, z: number) => number;
  /** the tile's corner in the city (m) */
  corner: readonly [number, number];
  /** 0 … 1: how lively the quarter is */
  alive: number;
  spots?: Pick<Spots, 'kept' | 'shops'>;
}

/** lets the weeds of a tile grow into `out` and says how many they are */
export function weeds(o: WeedPlace, out: Solids): number {
  const [x0, z0] = o.corner, { kindAt } = o, built = new Uint8Array(CELLS * CELLS);
  for (const b of o.houses) if (b.build !== 3) fill(b.ring, CELL, CELLS, CELLS, (i, j) => (built[j * CELLS + i] = 1), 0.01);
  const is = (set: number, x: number, z: number) => {
    const k = kindAt(x * 100, z * 100);
    return k >= 0 && ((set >> k) & 1) === 1;
  };
  const walked = (x: number, z: number) => {
    if (!o.spots) return false;
    const at = (f: Spots['kept'][number]['f'], u0: number, u1: number) => {
      const dx = x - f.bx, dz = z - f.bz, u = dx * f.rx + dz * f.rz, d = dx * f.nx + dz * f.nz;
      return d > -0.3 && d < OUT && u > u0 - WAY && u < u1 + WAY;
    };
    return o.spots.kept.some((k) => at(k.f, k.u0, k.u1)) || o.spots.shops.some((s) => at(s.f, s.u0, s.u1));
  };
  // (what is swept every day has few)
  const least = 0.56 + 0.3 * Math.min(1, Math.max(0, o.alive));
  let n = 0;
  const grow = (x: number, z: number, free: number, more: number) => {
    if (x < 0.4 || z < 0.4 || x > TILE - 0.4 || z > TILE - 0.4) return;
    const X = Math.round((x0 + x) * 20), Z = Math.round((z0 + z) * 20);
    if (hash(X, Z, 83) > 0.6) return;
    const wide = clump(x0 + x, z0 + z, 6.5, 81) * 0.6 + more;
    if (wide + 0.4 < least || wide + clump(x0 + x, z0 + z, 1.7, 82) * 0.4 < least) return;
    if (!is(HARD, x, z) || built[Math.floor((z * 100) / CELL) * CELLS + Math.floor((x * 100) / CELL)] || walked(x, z)) return;
    tuft(out, x, o.y(x, z) - 0.008, z, free, (k) => hash(X + 7 * k, Z - 13 * k, 84)), n++;
  };
  const { stops, posts } = o;
  for (let q = 0; q < stops.length; q += 6) {
    const ax = stops[q], az = stops[q + 1], dx = stops[q + 2] - ax, dz = stops[q + 3] - az, L = Math.hypot(dx, dz);
    if (L < 1.4) continue;
    const ux = dx / L, uz = dz / L, steps = Math.floor((L - 0.3) / EVERY);
    for (const s of [1, -1]) {
      const nx = -uz * s, nz = ux * s, mx = ax + dx / 2, mz = az + dz / 2, free = Math.atan2(nx, nz);
      // (a long wall is asked in pieces whether a street passes it)
      let seen = false;
      for (let k = 0; k < steps; k++) {
        const u = 0.15 + (k + 0.5) * EVERY;
        if (k % 8 === 0) {
          const v = Math.min(L, u + 4 * EVERY), px = L < 4 ? mx : ax + ux * v, pz = L < 4 ? mz : az + uz * v;
          seen = SEEN.some((r) => is(STREET, px + nx * r, pz + nz * r));
        }
        if (!seen) continue;
        const off = OFF + SPREAD * hash(k, q, 85);
        grow(ax + ux * u + nx * off, az + uz * u + nz * off, free, 0);
      }
    }
  }
  for (let p = 0; p < posts.length; p += 4) {
    const x = posts[p], z = posts[p + 1], r = posts[p + 2];
    if (r > 0.45 || posts[p + 3] < 1) continue;
    for (let k = 0; k < 4; k++) {
      const a = (k + hash(p, k, 86)) * (Math.PI / 2);
      grow(x + Math.sin(a) * (r + 0.03), z + Math.cos(a) * (r + 0.03), a, 0.04);
    }
  }
  return n;
}
