// What the avenues are lit by: boards on the roofs, on the side walls that stand over a lower neighbour, along a front over its shops and as tall as two of its
// storeys (`tools/city/signs/big.js`: one word, one picture, to be read over forty metres). Wide streets have them, and the quarters that live by
// night; a lane has none. DOM-free: placed by the city's workers.
import { TILE, type Wall } from './format';
import { FRONT, HAS } from './fronts';
import { pack565, type Look, type Walls } from './houses';
import { Dice, STUFF, paint, type Solids, type V3 } from './mesh';
import { bar } from './shapes';
import { CASES, glow, sides, type FrontOut, type Plane } from './shops';
import { CASE, MAKE, burns, signCell, signUv, type Region } from './signs';

/** how likely a house on a street of that class (`Wall.street`) has one on its roof, on the side it shows along the street, and on its front */
const ROOF = [0, 0, 0, 0.03, 0.2, 0.34, 0.46, 0.5], SIDE = [0, 0, 0, 0.1, 0.4, 0.55, 0.6, 0.6], FRONTS = [0, 0, 0.05, 0.16, 0.34, 0.42, 0.46, 0.46];
/** the boards twice as wide as high (L), and what the sides of the case show: [a square one (O), a tall one (G)], −1: any */
const PAIRS: readonly (readonly [number, number])[] = [[0, -1], [1, 3], [-1, 0], [-1, 2], [2, -1], [4, -1], [-1, -1], [-1, 7], [5, -1], [-1, 7], [3, -1], [-1, 5], [1, 3], [-1, -1], [7, -1], [-1, 5]];
const COUNT = { L: 16, G: 8, M: 2, O: 8 } as const;
const all = (r: Region, n: number) => Array.from({ length: n }, (_, i): Cell => [r, i]);
type Cell = readonly [Region, number];
/** the pictures of a shape: the square ones are the big sheet's, the panels of a storey and those of the small square signs that say one word (`side.js`) */
const POOL = {
  L: all('L', COUNT.L), G: all('G', COUNT.G), M: all('M', COUNT.M),
  O: [...all('O', COUNT.O), ...all('P', 4), ...[0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28].map((i): Cell => ['S', i])],
};
/** the boards of one firm, on whatever shape: a street shows it once, not on the roof, along a front and round the corner at the same time */
const FIRMS: readonly (readonly string[])[] = [['L0', 'M0', 'O0'], ['L1', 'G3', 'O1'], ['L2', 'G0', 'P1'], ['L3', 'G2'], ['L5', 'O4'], ['L10', 'O3'], ['L11', 'M1', 'P0'], ['G1', 'S13'], ['G4', 'S25'], ['G6', 'P3']];
const FIRM = new Map(FIRMS.flatMap((f) => f.map((k) => [k, f[0]] as const)));
const firm = (region: Region, i: number) => `big ${FIRM.get(region + i) ?? region + i}`;
/** a big board's light beside a small sign's: it is seen from afar, and is not the brightest thing in the street */
const LEVEL = 0.66;
/** `FACADE.sign` by night, as in `shops.ts` */
const SIGN = 2.2;
const STEEL = paint('#5d6264', STUFF.metal), BACK = paint('#6b6e6c', STUFF.metal), DARK = paint('#26282a', STUFF.paint), RUSTY = paint('#6e6358', STUFF.rust);

/** the class of street a wall is seen from: one that looks over a square, a railway or a crossing is seen as from an avenue, whatever runs along its foot */
export const seenFrom = (w: Wall) => (w.street >= 2 && w.gap >= 6 ? Math.max(w.street, w.gap - 2) : w.street);
/** … and how much more a quarter has that lives by night */
const life1 = (l: Look) => 0.35 + 0.75 * l.life + 1.5 * Math.max(0, l.life - 0.7);
/** how far the nearest board of that firm is from a place (m; of those the tile has so far) */
function nearest(out: FrontOut, region: Region, i: number, x: number, z: number) {
  const at = out.names.get(firm(region, i));
  let near = 1e9;
  if (at) for (let j = 0; j < at.length; j += 2) near = Math.min(near, Math.hypot(at[j] - x, at[j + 1] - z));
  return near;
}
/**
 * The first of a few draws whose firm has none up yet within `r` m. A tile does not know its neighbours: each draws first from a share of the pictures that the tiles
 * beside it leave alone (half of eight, a quarter of sixteen), then from that of the tiles cater-cornered from it, whose boards hang a hundred metres off.
 */
function draw(out: FrontOut, shape: keyof typeof POOL, f: Plane, u: number, r: number, d: Dice): Cell {
  const pool = POOL[shape], n = pool.length, x = f.x(u), z = f.z(u), tx = Math.floor(x / TILE) & 1, tz = Math.floor(z / TILE) & 1, parts = n > 8 ? 4 : n > 2 ? 2 : 1, own = parts > 2 ? tx + 2 * tz : (tx + tz) % parts;
  let best = pool[0], far = -1;
  for (let k = 0; k < 10; k++) {
    const share = k < 4 ? own : k < 7 && parts > 2 ? own ^ 3 : -1, at = pool[share < 0 ? d.int(n) : parts * d.int(Math.floor(n / parts)) + share], near = nearest(out, at[0], at[1], x, z);
    if (near > far) (best = at), (far = near);
    if (far > r) break;
  }
  const key = firm(...best), at = out.names.get(key);
  at ? at.push(x, z) : out.names.set(key, [x, z]);
  return best;
}
/** a storey's square panel (P, hung by `shops.ts`) of a firm that has no big board within 70 m: `own`, or the one whose firm is furthest */
export function another(out: FrontOut, f: Plane, u: number, own: number): number {
  const x = f.x(u), z = f.z(u);
  let best = own, far = nearest(out, 'P', own, x, z);
  for (let i = 0; i < 4 && far < 70; i++) { const d = nearest(out, 'P', i, x, z); if (d > far) (best = i), (far = d); }
  const key = firm('P', best), at = out.names.get(key);
  at ? at.push(x, z) : out.names.set(key, [x, z]);
  return best;
}
/** a cell on any upright rectangle, seen from its front */
function put(w: Walls, r: Region, i: number, a: V3, b: V3, c: V3, d: V3, lit: number, seed: number, box: number, wear: number) {
  const [u0, v0, u1, v1] = signUv(r, i), e = 0.0006;
  w.board(a, b, c, d, [u0 + e, v0 + e, u1 - e, v1 - e], lit, { make: signCell(r, i).make, seed, box, wear });
}
/** how one burns tonight (one in nine is off), its own number, its case, its age */
const sort = (d: Dice) => ({ burn: burns(0.05 + 0.95 * d.next(), d.next()) * LEVEL, seed: d.int(4096), box: d.pick([CASE.alu, CASE.dark, CASE.dark, CASE.white]), wear: 0.12 + 0.5 * d.next() ** 2 });
/** the floodlights of a painted board: on arms from its foot, one every 2.6 m (`boardLook.ts` draws their light) */
function floods(s: Solids, f: Plane, u0: number, u1: number, y: number, o: number) {
  const n = Math.max(1, Math.round((u1 - u0) / 2.6));
  for (let k = 0; k < n; k++) {
    const u = u0 + ((k + 0.5) * (u1 - u0)) / n;
    bar(s, f.p(u, y + 0.05, o), f.p(u, y - 0.12, o + 1.05), 0.022, 0.022, 4, STEEL), f.box(s, u - 0.17, u + 0.17, y - 0.16, y + 0.06, o + 0.98, o + 1.16, DARK, 63);
  }
}

/**
 * A board on the roof's edge: a case on steel legs, its front to the street and, on most, a face to either side as well: from a car in the street it is those one reads.
 * `top`: the roof over the house's zero (m), `deep`: how far the roof reaches back.
 */
export function roofBoard(out: FrontOut, f: Plane, l: Look, w: Wall, top: number, deep: number) {
  const d = new Dice(l.seed * 257 + Math.round(f.L * 10) + 3), L = f.L;
  if (w.set > 2 || top < 9.5 || top > 46 || L < 6.5 || deep < 5 || l.storeys < 3 || l.front === FRONT.school || !d.chance(ROOF[seenFrom(w)] * life1(l) * (l.balcony ? 0.35 : 1))) return;
  // (one to a roof, or two back to back: at a corner they would stand in each other)
  const roof = `roof ${l.seed} ${Math.round(top * 10)}`, others = out.names.get(roof) ?? [];
  for (let k = 0; k < others.length; k += 2) if (deep < 16 || others[k] * f.nx + others[k + 1] * f.nz > -0.9) return;
  out.names.set(roof, [...others, f.nx, f.nz]);
  const [, i] = draw(out, 'L', f, L / 2, 260, d), W = Math.min(L - 0.9, d.range(7, 13), top * 0.62), h = W / 2, o1 = -0.45, y0 = top + d.range(1.1, 2.2), y1 = y0 + h, off = (L - W) / 2, mid = off + W / 2 + (d.chance(0.5) ? 0 : d.range(-0.8, 0.8) * (off - 0.4)), u0 = mid - W / 2, u1 = mid + W / 2;
  const [square, tall] = PAIRS[i], T = deep > h + 2.5 && d.chance(0.55) ? h : h / 2, o0 = o1 - T, cell = signCell('L', i), of = sort(d), lit = cell.lit * of.burn, painted = cell.make === MAKE.panel, s = out.solids;
  f.box(s, u0 - 0.06, u1 + 0.06, y0 - 0.1, y1 + 0.1, o0, o1, BACK, 63);
  put(out.walls, 'L', i, f.p(u0, y0, o1 + 0.012), f.p(u1, y0, o1 + 0.012), f.p(u1, y1, o1 + 0.012), f.p(u0, y1, o1 + 0.012), lit, of.seed, of.box, of.wear);
  if (painted) floods(s, f, u0, u1, y0, o1);
  if (d.chance(0.86)) {
    const r: Region = T === h ? 'O' : 'G', own = T === h ? square : tall, j = own >= 0 ? own : d.int(COUNT[r as 'O' | 'G']), side = signCell(r, j), shines = side.lit * of.burn, q = u0 - 0.075, p = u1 + 0.075;
    put(out.walls, r, j, f.p(q, y0, o0), f.p(q, y0, o1), f.p(q, y1, o1), f.p(q, y1, o0), shines, of.seed + 1, of.box, of.wear);
    put(out.walls, r, j, f.p(p, y0, o1), f.p(p, y0, o0), f.p(p, y1, o0), f.p(p, y1, o1), shines, of.seed + 2, of.box, of.wear);
    if (shines > 0.05) sides(out.glows, f, mid, W / 2 + 0.1, (y0 + y1) / 2, o0, o1, h / 2, side.mean, shines * SIGN);
  }
  // its legs, tied to each other and back to the roof
  const n = Math.max(2, Math.round(W / 3)), leg = d.chance(0.3) ? RUSTY : STEEL;
  for (let k = 0; k <= n; k++) {
    const u = u0 + 0.15 + (k / n) * (W - 0.3);
    f.box(s, u - 0.07, u + 0.07, top - 0.1, y0, o1 - 0.22, o1 - 0.08, leg, 15), f.box(s, u - 0.07, u + 0.07, top - 0.1, y0, o0 + 0.05, o0 + 0.19, leg, 15);
    if (k < n) bar(s, f.p(u, top + 0.05, o1 - 0.15), f.p(u + (W - 0.3) / n, y0, o1 - 0.15), 0.03, 0.03, 4, leg);
  }
  if (lit > 0.05) glow(out.glows, f, mid, W / 2, 9, 0, cell.mean, W * h * lit * 0.7, 0), glow(out.glows, f, mid, W / 2, (y0 + y1) / 2, o1, cell.mean, 0, h / 2, lit * SIGN);
}

/** a board flat on a wall: its case, its light */
function flat(out: FrontOut, f: Plane, [r, i]: Cell, u0: number, u1: number, y0: number, y1: number, d: Dice, deep = 0.24): void {
  const c = signCell(r, i), of = sort(d), lit = c.lit * of.burn, painted = c.make === MAKE.panel, o = painted ? 0.12 : deep;
  f.box(out.solids, u0 - 0.03, u1 + 0.03, y0 - 0.03, y1 + 0.03, 0, o, CASES[of.box], 51);
  put(out.walls, r, i, f.p(u0, y0, o + 0.006), f.p(u1, y0, o + 0.006), f.p(u1, y1, o + 0.006), f.p(u0, y1, o + 0.006), lit, of.seed, of.box, of.wear);
  if (painted) floods(out.solids, f, u0, u1, y0, o);
  if (lit > 0.05) glow(out.glows, f, (u0 + u1) / 2, (u1 - u0) / 2, (y0 + y1) / 2, 0.16, c.mean, lit * (u1 - u0) * (y1 - y0) * 0.6, (y1 - y0) / 2, lit * SIGN);
}

/** one twice as high as wide, or, more often than not (there are eight pictures of that shape), two square ones over each other */
function tall(out: FrontOut, f: Plane, u0: number, u1: number, y0: number, y1: number, r: number, d: Dice, deep?: number) {
  const u = (u0 + u1) / 2;
  if (d.chance(0.4)) return flat(out, f, draw(out, 'G', f, u, r, d), u0, u1, y0, y1, d, deep);
  const h = Math.min((y1 - y0 - 0.12) / 2, u1 - u0), w = h / 2;
  for (const y of [y0, y1 - h]) flat(out, f, draw(out, 'O', f, u, r, d), u - w, u + w, y, y + h, d, deep);
}

/**
 * On a side wall that shows over the neighbour's roof, at its end towards the avenue. `start`: that end is where the wall's `u` begins; `over`: how high the
 * neighbour stands there (m over the house's zero).
 */
export function sideBoard(out: FrontOut, f: Plane, l: Look, street: number, top: number, start: boolean, over: (u: number) => number) {
  const d = new Dice(l.seed * 263 + Math.round(f.L * 10) + 5);
  if (top > 50 || l.storeys < 3 || f.L < 3.4 || !d.chance(SIDE[street] * life1(l) * (l.balcony ? 0.4 : 1))) return;
  const W = Math.min(f.L - 0.9, 11), at = (a: number) => (start ? a : f.L - a);
  let foot = Math.max(5, l.ground + 0.8);
  for (const a of [0.7, W * 0.35, W * 0.7, W + 0.2]) foot = Math.max(foot, over(at(a)) + 0.9);
  const room = top - 0.55 - foot;
  if (room < 2.7) return;
  const k = room / W, r = k > 1.45 ? 'G' : k > 0.72 ? 'O' : 'L', w = r === 'G' ? Math.min(W, room / 2, 4.2) : r === 'O' ? Math.min(W, room, 6.6) : Math.min(W, room * 2), h = r === 'G' ? 2 * w : r === 'O' ? w : w / 2;
  if (w < 2.4) return;
  const a = at(0.45), b = at(0.45 + w), y1 = top - 0.55 - (room - h) * d.range(0, 0.35);
  if (r === 'G') return tall(out, f, Math.min(a, b), Math.max(a, b), y1 - h, y1, 200, d);
  flat(out, f, draw(out, r, f, (a + b) / 2, 200, d), Math.min(a, b), Math.max(a, b), y1 - h, y1, d);
}

/**
 * A department store and other houses with little window and much wall, where one sees them over a square, a railway or a wide crossing: a row of boards under the coping
 * from end to end, or two rows, and under it a few as tall as three storeys. `foot`: where on the wall there is room for them from (m).
 */
export function crown(out: FrontOut, f: Plane, l: Look, w: Wall, top: number, take?: Take, foot = l.ground + 1.2) {
  const d = new Dice(l.seed * 271 + Math.round(f.L * 10) + 11), L = f.L, store = l.front === FRONT.store;
  if (L < 14 || top < 15 || top > 60 || w.gap < 5 || l.balcony || l.life < 0.45 || !d.chance(store ? 0.95 : 0.45 * life1(l))) return;
  if (top - foot < 5) return;
  const h = Math.min(9, top - foot - 0.6, Math.max(3.8, Math.min(top, 1.6 * (top - foot)) * d.range(0.13, 0.19))), gap = d.pick([0.12, 0.3, 0.6]), n = Math.min(6, Math.floor((L - 1 + gap) / (2 * h + gap))), rows = top > 30 && store && top - foot > 2.4 * h && d.chance(0.5) ? 2 : 1;
  if (n < 1) return;
  const used = n * (2 * h + gap) - gap, rest = L - 1 - used, square = rest > h + 0.4, wide = used + (square ? h + gap : 0), from = d.chance(0.6) ? (L - wide) / 2 : d.pick([0.5, L - 0.5 - wide]);
  let y1 = top - 0.5;
  for (let r = 0; r < rows; r++, y1 -= h + gap + 0.1) {
    for (let k = 0; k < n; k++) if (d.chance(r ? 0.55 : 0.93)) { const u = from + k * (2 * h + gap); flat(out, f, draw(out, 'L', f, u + h, 140, d), u, u + 2 * h, y1 - h, y1, d, 0.45), take?.(u, u + 2 * h, y1 - h, y1); }
    if (square && d.chance(0.8)) { const u = from + used + gap; flat(out, f, draw(out, 'O', f, u, 140, d), u, u + h, y1 - h, y1, d, 0.45), take?.(u, u + h, y1 - h, y1); }
  }
  // (what is left between them and the first storey)
  const room = y1 - foot, high = Math.min(room, d.range(6.5, 11)), W = high / 2, many = Math.min(3, Math.floor(L / 13));
  if (high > 5) for (let k = 0; k < many; k++) {
    if (!d.chance(0.6)) continue;
    const u = ((k + d.range(0.15, 0.6)) * (L - W)) / many + 0.3, y = foot + (room - high) * d.range(0.2, 0.9);
    tall(out, f, u, u + W, y, y + high, 120, d, 0.35), take?.(u, u + W, y, y + high);
  }
}

/**
 * The stairs and lifts of a department store behind a strip of glass as tall as the house, which stands out of its closed front: at one end of it or between, two on a
 * long one. By day the sky is in it, by night one sees the lit floors.
 */
export function glassStrip(out: FrontOut, f: Plane, l: Look, w: Wall, top: number, free: Free, take: Take) {
  const d = new Dice(l.seed * 277 + Math.round(f.L * 10) + 13), L = f.L;
  if (l.front !== FRONT.store || L < 15 || top < 13 || w.gap < 4 || !d.chance(0.8)) return;
  const n = L > 46 ? 2 : 1, frame = paint(d.pick(['#2f3234', '#6d7172', '#8b8f90', '#3b3630']), STUFF.metal), end = d.chance(0.45);
  for (let k = 0; k < n; k++) {
    const W = Math.min(L * 0.36, d.range(4.6, 8.4)), u = end ? (k ? L - W - 0.5 : 0.5) : ((k + d.range(0.2, 0.8)) * L) / n - W / 2, u0 = Math.max(0.5, Math.min(L - W - 0.5, u)), y0 = l.ground + 0.35, o = 0.42;
    let y1 = top - d.range(0.7, 1.4);
    while (y1 - y0 > 7 && !free(u0, u0 + W, y0, y1)) y1 -= 0.7;
    if (y1 - y0 <= 7) continue;
    f.box(out.solids, u0 - 0.12, u0 + W + 0.12, y0 - 0.18, y1 + 0.18, 0, o, frame, 63);
    out.walls.add(f.x(u0 + W, o + 0.006), f.z(u0 + W, o + 0.006), f.x(u0, o + 0.006), f.z(u0, o + 0.006), f.zero + y0, f.zero + y1, f.zero + y1, f.zero, 0, W,
      { front: FRONT.curtain, seed: (l.seed + 31 * k + 7) % 4096, bays: Math.max(3, Math.round(W / 1.45)), storeys: l.storeys, ground: l.ground, storey: l.storey, has: HAS.lively, colour: pack565(d.pick(['#7b7f80', '#4a4d4f'])), age: Math.min(3, l.age) });
    take(u0 - 0.2, u0 + W + 0.2, y0 - 0.3, y1 + 0.3);
  }
}

/** a place on a wall: u, u, y, y (m) */
type Free = (a: number, b: number, y: number, z: number) => boolean;
type Take = (a: number, b: number, y: number, z: number) => void;
/** Along a front over its shops, or as tall as two storeys at one end of it: what is taken there is told by `free` and `take` */
export function frontBoards(out: FrontOut, f: Plane, l: Look, w: Wall, top: number, free: Free, take: Take) {
  if (l.balcony || l.storeys < 3 || l.life < 0.4) return;
  const d = new Dice(l.seed * 269 + Math.round(f.L * 10) + 9), L = f.L, H = l.storey, p = FRONTS[seenFrom(w)] * life1(l);
  // ---- a band over the shops, before the windows of the first storey
  if (L > 8.6 && d.chance(p)) {
    const h = Math.min(H * 0.98, (L - 1) / 4, 3.6), W = 4 * h, y = l.ground + 0.42, u = d.pick([0.5, (L - W) / 2, L - 0.5 - W]);
    if (y + h < top - 0.4 && free(u, u + W, y, y + h)) {
      // (there are two pictures of that shape: most have two boards of two firms beside each other instead, as one sees them)
      if (d.chance(0.25) && [0, 1].some((i) => nearest(out, 'M', i, f.x(L / 2), f.z(L / 2)) > 300)) flat(out, f, draw(out, 'M', f, L / 2, 300, d), u, u + W, y, y + h, d);
      else {
        const w = W / 2 - 0.12, one = d.chance(0.3) ? d.int(2) : -1;
        for (const k of [0, 1]) if (k !== one) { const a = u + k * (W / 2 + 0.12); flat(out, f, draw(out, 'L', f, a + w / 2, 200, d), a, a + w, y + 0.06, y + 0.06 + w / 2, d); }
      }
      take(u, u + W, y, y + h);
    }
  }
  // ---- one as tall as two storeys, before a row of windows
  // (a long one in such a quarter has two)
  for (let r = L > 17 && l.life > 0.7 ? 2 : 1; r > 0; r--) if (l.storeys >= 4 && L > 5 && d.chance(p * 1.15)) {
    const h = Math.min(2 * H - 0.3, 7.4, (L - 1) * 1.1), W = h / 2, k = 1 + d.int(Math.max(1, Math.min(3, l.storeys - 3))), y = l.ground + (k - 1) * H + 0.45, left = d.chance(0.5);
    for (const u of left ? [0.6, L - 0.6 - W] : [L - 0.6 - W, 0.6]) {
      if (y + h > top - 0.3 || !free(u, u + W, y, y + h)) continue;
      tall(out, f, u, u + W, y, y + h, 180, d), take(u, u + W, y, y + h);
      break;
    }
  }
}
