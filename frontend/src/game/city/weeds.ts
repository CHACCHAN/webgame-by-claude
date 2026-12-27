// The weeds of a town: tufts of grass, dandelions and fleabane in the joint at the foot of a wall, round a pole, in a tree's pit.
// No photograph of a lane in Tokyo is without them, and none of a shopping street has many: the livelier a house's quarter, the
// fewer. Leaves of a few triangles in the mesh of what matters only close by, so they cost no draw call and no texture. From the
// place alone, so everybody has the same (DOM-free: the city's workers).
import { KIND, TILE, fill, type Building, type Tile } from './format';
import { STUFF, hash, paint, type Paint, type Solids } from './mesh';
import { GREENS, offWays } from './parks';
import type { Spots } from './things/spots';

/** m along a wall from one place for a tuft to the next; how far off it one stands */
const EVERY = 0.22, OFF = 0.045, SPREAD = 0.05;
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

/** a small broad leaf, flat, its tip hanging: two triangles */
function disc(t: Solids, x: number, y: number, z: number, a: number, long: number, wide: number, c: Paint) {
  const dx = Math.sin(a), dz = Math.cos(a), sx = (dz * wide) / 2, sz = (-dx * wide) / 2, o = t.count;
  const put = (r: number, h: number, s: number, shade: number) => t.vertex(x + dx * r + sx * s, y + h, z + dz * r + sz * s, dx * 0.45, 0.89, dz * 0.45, [c[0] * shade, c[1] * shade, c[2] * shade, c[3]]);
  put(-long * 0.45, -long * 0.1, 0, 0.7), put(0, 0, -1, 0.95), put(0, 0, 1, 0.95), put(long * 0.55, -long * 0.3, 0, 1.1);
  for (const [p, q, r] of [[0, 1, 2], [1, 3, 2]]) t.index.push3(o + p, o + q, o + r), t.index.push3(o + p, o + r, o + q);
}

/** one plant; `free` = the way it leans, away from what it grows at */
function tuft(t: Solids, x: number, y: number, z: number, free: number, r: (n: number) => number) {
  const kind = r(0), size = 0.55 + 0.8 * r(1) ** 1.7, dry = r(2) < 0.1, own = GREEN[Math.floor(r(3) * GREEN.length)], hue = 0.8 + 0.45 * r(4), fx = Math.sin(free), fz = Math.cos(free);
  const c = (k: number, wilted = 0.06): Paint => {
    const p = dry || r(40 + k) < wilted ? DRY[k & 1] : own, q = hue * (0.8 + 0.4 * r(90 + k));
    return [p[0] * q, p[1] * q, p[2] * q, p[3]];
  };
  // (between the two sides of the wall: nothing grows into it)
  const way = (k: number, n: number) => free + ((k + 0.5) / n - 0.5) * 2.7 + (r(10 + k) - 0.5) * 0.7;
  if (kind < 0.42) {
    // grass: its blades stand along the joint
    const n = 10 + Math.floor(r(5) * 7);
    for (let k = 0; k < n; k++) {
      const u = (r(130 + k) - 0.5) * 0.09 * size, o = r(160 + k) * 0.02;
      leaf(t, x + fz * u + fx * o, y, z - fx * u + fz * o, way((k * 7) % n, n), (0.07 + 0.15 * r(50 + k) ** 1.4) * size, 0.004 + 0.004 * size, [0.12 + 0.45 * r(60 + k), 0.6 + 1.1 * r(70 + k)], c(k));
    }
  } else if (kind < 0.6) {
    // a rosette: dandelion, plantain
    const n = 7 + Math.floor(r(5) * 4);
    for (let k = 0; k < n; k++) leaf(t, x, y, z, way((k * 4) % n, n), (0.06 + 0.07 * r(50 + k)) * size, 0.02 * size, [0.65 + 0.5 * r(60 + k), 1.2 + 0.4 * r(70 + k)], c(k));
  } else if (kind < 0.92) {
    // a cushion of small leaves: fish mint, wood sorrel, pellitory
    const n = 18 + Math.floor(r(5) * 10), wide = (0.05 + 0.075 * r(6)) * size, high = (0.04 + 0.08 * r(7)) * size;
    for (let k = 0; k < n; k++) {
      const a = r(50 + k) * 2 * Math.PI, q = Math.sqrt((k + 0.5) / n), u = Math.cos(a) * q * wide, o = Math.abs(Math.sin(a)) * q * wide * 0.6;
      disc(t, x + fz * u + fx * o, y + 0.012 + high * (1 - q * q * 0.85) * (0.7 + 0.5 * r(60 + k)), z - fx * u + fz * o, Math.atan2(fz * u + fx * (o + 0.02), fz * (o + 0.02) - fx * u) + (r(70 + k) - 0.5) * 1.4, 0.032 + 0.014 * r(110 + k), 0.026 + 0.012 * r(130 + k), c(k, 0.01));
    }
  } else {
    // fleabane: a stalk with its leaves
    const high = (0.16 + 0.2 * r(6)) * size, tilt = 0.08 + 0.2 * r(7), n = 10;
    leaf(t, x, y, z, free, high * 1.06, 0.007, [tilt, tilt + 0.1], c(0));
    for (let k = 1; k < n; k++) {
      const q = 0.12 + (0.85 * k) / n, o = Math.sin(tilt + 0.03) * high * q;
      leaf(t, x + fx * o, y + Math.cos(tilt) * high * q, z + fz * o, free + (((k * 2.4) % 6.28) - 3.14) * 0.62, (0.09 - 0.055 * q) * (0.7 + 0.5 * size), 0.014, [0.7, 1.35], c(k));
    }
  }
}

export interface WeedPlace {
  houses: readonly Pick<Building, 'ring' | 'build'>[];
  /** the walls of houses and yards: from x, z to x, z, from y to y (m), six numbers each */
  stops: readonly number[];
  /** poles, trees …: x, z, radius, how high; and how high their feet are (m) */
  posts: readonly number[];
  feet?: readonly number[];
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
  const least = 0.61 + 0.27 * Math.min(1, Math.max(0, o.alive));
  let n = 0;
  const grow = (x: number, z: number, free: number, more: number) => {
    if (x < 0.4 || z < 0.4 || x > TILE - 0.4 || z > TILE - 0.4) return;
    const X = Math.round((x0 + x) * 20), Z = Math.round((z0 + z) * 20);
    if (hash(X, Z, 83) > 0.7) return;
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
        // (the parapet of a bridge over it is no wall that stands there, nor one of a passage under it)
        const off = OFF + SPREAD * hash(k, q, 85), y = o.y(ax + ux * u + nx * off, az + uz * u + nz * off);
        if (y < stops[q + 4] - 0.4 || y > stops[q + 5]) continue;
        grow(ax + ux * u + nx * off, az + uz * u + nz * off, free, 0);
      }
    }
  }
  for (let p = 0; p < posts.length; p += 4) {
    const x = posts[p], z = posts[p + 1], r = posts[p + 2];
    if (r > 0.45 || posts[p + 3] < 1 || (o.feet && Math.abs(o.feet[p / 4] - o.y(x, z)) > 0.4)) continue;
    for (let k = 0; k < 4; k++) {
      const a = (k + hash(p, k, 86)) * (Math.PI / 2);
      grow(x + Math.sin(a) * (r + 0.03), z + Math.cos(a) * (r + 0.03), a, 0.04);
    }
  }
  return n;
}

/** six blades of one triangle, some fresh, some dry (as light as the mown lawn beside them: darker, they were specks on it), hanging mostly to where `a` looks; `high` (m), `h` = the place's own dice */
function sprig(out: Solids, x: number, y: number, z: number, a: number, high: number, h: (k: number) => number) {
  const own = GREEN[Math.floor(h(1) * 3)], ux = Math.cos(a), uz = -Math.sin(a);
  for (let b = 0; b < 6; b++) {
    const to = a + (h(10 + b) - 0.5) * 5, sx = Math.sin(to), cz = Math.cos(to), at = (h(20 + b) - 0.5) * 0.11, bx = x + ux * at, bz = z + uz * at;
    const length = high * (0.6 + 0.8 * h(30 + b)), tilt = 0.15 + 0.8 * h(40 + b), w = 0.0045 + 0.03 * length, c = h(50 + b) < 0.12 ? DRY[b & 1] : own, q = 1.4 + 0.8 * h(60 + b), at0 = out.count;
    const put = (px: number, py: number, pz: number, g: number) => out.vertex(px, py, pz, sx * 0.35, 0.92, cz * 0.35, [c[0] * q * g, c[1] * q * g, c[2] * q * g, c[3]]);
    put(bx - cz * w, y, bz + sx * w, 0.55), put(bx + cz * w, y, bz - sx * w, 0.55), put(bx + sx * Math.sin(tilt) * length, y + Math.cos(tilt) * length, bz + cz * Math.sin(tilt) * length, 1.2);
    out.index.push3(at0, at0 + 1, at0 + 2), out.index.push3(at0, at0 + 2, at0 + 1);
  }
}

/** m along a park's way from one tuft of its fringe to the next, how far it hangs over the way and how far it reaches into the lawn */
const FRINGE = 0.09, OVER = 0.05, INTO = 0.3;
/** places for a tuft in a tile: where its ways are longer they stand further apart (Gyoen has 600 m in one) */
const PLACES = 7000;
/**
 * The grass along the ways of a park. Nobody trims it: it leans over the edge in some places and has given way in others, and without
 * it a way was a strip cut out with a razor. Blades of one triangle, in clumps, thinner towards the lawn. Says how many tufts there are.
 */
export function fringe(o: Pick<WeedPlace, 'kindAt' | 'y' | 'corner'> & { tile: Pick<Tile, 'ways'> }, out: Solids): number {
  const [x0, z0] = o.corner;
  let n = 0, long = 0;
  for (const { pts } of o.tile.ways ?? []) for (let i = 2; i < pts.length; i += 2) long += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]) / 100;
  const every = Math.max(FRINGE, (2 * long) / PLACES);
  for (const { wide, pts } of o.tile.ways ?? []) for (let i = 2; i < pts.length; i += 2) {
    const ax = pts[i - 2] / 100, az = pts[i - 1] / 100, dx = pts[i] / 100 - ax, dz = pts[i + 1] / 100 - az, L = Math.hypot(dx, dz);
    if (L < 0.2) continue;
    const ux = dx / L, uz = dz / L, r = wide / 200;
    for (const s of [1, -1]) for (let u = every / 2; u < L; u += every) {
      const ex = ax + ux * u - uz * s * r, ez = az + uz * u + ux * s * r, X = Math.round((x0 + ex) * 50), Z = Math.round((z0 + ez) * 50), h = (k: number) => hash(X + 7 * k, Z - 13 * k, 91);
      const thick = clump(x0 + ex, z0 + ez, 2.7, 92) * 0.6 + clump(x0 + ex, z0 + ez, 0.6, 93) * 0.4, into = INTO * h(0) ** 1.6 - OVER;
      if (thick - into * 0.4 < 0.34) continue;
      const x = ex - uz * s * into, z = ez + ux * s * into, k = o.kindAt((ex - uz * s * 0.5) * 100, (ez + ux * s * 0.5) * 100);
      if (x < 0.1 || z < 0.1 || x > TILE - 0.1 || z > TILE - 0.1 || k < 0 || !((GREENS >> k) & 1) || offWays(o.tile, x, z, 1) < -OVER - 0.01) continue;
      sprig(out, x, o.y(x, z) - 0.004, z, Math.atan2(uz * s, -ux * s), 0.045 + 0.1 * thick * h(2), h);
      n++;
    }
  }
  return n;
}

/** m from a tree's middle to its roots' outer edge by its model (TREE's order), and how many tufts there are at most round a tile's trees */
const ROOTS = [0.25, 0.41, 0.38, 0.37, 0.47, 0.17], ROUND = 4200;
/**
 * The long grass at the foot of a park's trees, where no mower comes: a trunk stood on the lawn like a chessman, its outline drawn with a pen.
 * Thick against the roots (`ROOTS`, measured on the models), gone a hand's breadth further out, more on one side than on the other. Says how many tufts there are.
 */
export function atRoots(o: Pick<WeedPlace, 'kindAt' | 'y' | 'corner'>, trees: readonly { species: number; x: number; z: number; scale: number; girth: number }[], out: Solids): number {
  const [x0, z0] = o.corner, there = trees.filter((t) => ROOTS[t.species] && ((k) => k >= 0 && ((GREENS >> k) & 1) === 1)(o.kindAt(t.x * 100, t.z * 100)));
  const each = Math.min(1, ROUND / Math.max(1, there.reduce((m, t) => m + tufts(t), 0)));
  let n = 0;
  for (const t of there) {
    const r = ROOTS[t.species] * t.scale * t.girth, X = Math.round((x0 + t.x) * 50), Z = Math.round((z0 + t.z) * 50), many = tufts(t) * each;
    for (let q = 0; q < many; q++) {
      const h = (k: number) => hash(X + 7 * k + 131 * q, Z - 13 * k, 94), a = h(3) * 6.2832, out_ = (0.78 + 0.3 * h(4)) * r + 0.03 + 0.24 * h(5) ** 4, x = t.x + Math.sin(a) * out_, z = t.z + Math.cos(a) * out_;
      const thick = clump(x0 + x, z0 + z, 0.7, 95);
      if (thick < 0.22 || x < 0.1 || z < 0.1 || x > TILE - 0.1 || z > TILE - 0.1) continue;
      const k = o.kindAt(x * 100, z * 100);
      if (k < 0 || !((GREENS >> k) & 1)) continue;
      sprig(out, x, o.y(x, z) - 0.004, z, a, 0.07 + 0.13 * thick * h(2), h), n++;
    }
  }
  return n;
}
const tufts = (t: { species: number; scale: number; girth: number }) => 14 + 110 * ROOTS[t.species] * t.scale * t.girth;
