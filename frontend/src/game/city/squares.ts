// What makes an open place one of a town: roofs on posts where the survey draws a "house" long and narrow and without walls
// (the islands of a bus terminal, the way from a station to the kerb, a shelter for bicycles), white steel hoardings round
// the building sites, and what stands before a station: the canopy with its name, machines that sell tickets, the rank
// of the taxis, the boards of the stops. The first two go by the survey alone, the last is set by hand (`STATIONS`),
// for the survey knows no doors. DOM-free (the city's workers).
import { KIND, TILE, type Border, type Building } from './format';
import type { HouseOut } from './houses';
import { Dice, STUFF, paint, type Paint, type Solids, type V3 } from './mesh';
import type { Box } from './roofPlan';
import { bar, pipe, rounded } from './shapes';
import { scrawl } from './scrawl';
import { CASE, MAKE, SHOP, fascia, signUv, squareUv } from './signs';
import { FRONTS, HALF_QUEUE, QUEUE, STATIONS, placeOf, postsOf, spanOf, type Station } from './stations';
import type { StreetOut } from './street';
import { PANE } from './glazing';

type Uv = readonly [number, number, number, number];
const TUBE: Paint = [1, 0.99, 0.95, STUFF.lamp], INOX = paint('#a9adae', STUFF.metal), DARK = paint('#3a3d3f', STUFF.metal), WHITE = paint('#d9dad5', STUFF.worn), SOFFIT = paint('#cfd1cc', STUFF.paint), WOOD = paint('#7c5a3c', STUFF.wood);
const SHADE = paint('#8f9490', STUFF.worn);
const STEELS = ['#c3c6c3', '#8f9698', '#a9b3ad', '#5b5550'] as const;

/** a frame on the ground: `u` m along (dx, dz), `h` up, `v` m to its right seen along it */
export interface Frame {
  at: (u: number, h: number, v: number) => V3;
  box: (to: Solids, u: number, v: number, h0: number, h1: number, w: number, d: number, c: Paint, faces?: number) => void;
}
export const frame = (x: number, y: number, z: number, dx: number, dz: number): Frame => {
  const at = (u: number, h: number, v: number): V3 => [x + dx * u - dz * v, y + h, z + dz * u + dx * v];
  return { at, box: (to, u, v, h0, h1, w, d, c, faces = 63) => to.box(x + dx * u - dz * v, z + dz * u + dx * v, y + h0, y + h1, w, d, dx, dz, c, faces) };
};
/** a picture on a flat face from `a` (bottom left as one sees it) to `b` (bottom right), `h0` … `h1` up */
type Hang = (a: V3, b: V3, h: number, uv: Uv, lit: number, seed: number, wear?: number) => void;
export const hanging = (o: { walls: StreetOut['faces'] }): Hang => (a, b, h, uv, lit, seed, wear = 0.2) =>
  o.walls.board(a, b, [b[0], b[1] + h, b[2]], [a[0], a[1] + h, a[2]], uv, lit, { make: lit > 0 ? MAKE.box : MAKE.plate, box: CASE.alu, seed, wear });

// ---- roofs on posts

/** the stops' five boards, and the posters a town rents out */
const STOPS = ['stop1', 'stop2', 'stop3', 'stop4', 'stop5'] as const, POSTERS = [16, 17, 18, 19, 21, 22];

/** Such a roof: a deck with its gutter board, struts and tubes under it, posts; by the kerb of a street (`stop`) also what people wait with. */
export function addRoof(o: HouseOut & { street?: StreetOut }, b: Building, { x, z, w, d, dx, dz }: Box, zero: number, near: boolean) {
  const H = Math.min(3.5, Math.max(2.45, b.height / 10)), f = frame(x, zero, z, dx, dz), k = new Dice(Math.imul(b.ring[0] + 7919 * b.ring[1], 31)), steel = paint(STEELS[k.int(STEELS.length)], STUFF.worn), lid = paint(k.pick(['#8f9492', '#a3a7a2', '#7f8a86']), STUFF.seam);
  if (!near) return f.box(o.solids, 0, 0, H - 0.2, H, w, d, steel), undefined;
  const { solids: s, low } = o, hang = hanging(o), stop = w > 24 && d > 2, one = d < 3.4, n = Math.max(1, Math.round((w - 1.6) / (stop ? 6 : 4.2))), step = (w - 1.6) / n;
  // the deck: a gutter board round it, the lid a little lower than that, the underside between struts
  f.box(s, 0, 0, H - 0.03, H - 0.02, w - 0.08, d - 0.08, lid, 16), f.box(s, 0, 0, H - 0.17, H - 0.16, w - 0.08, d - 0.08, SOFFIT, 32);
  for (const e of [1, -1]) f.box(s, 0, e * (d / 2 - 0.02), H - 0.25, H, w, 0.04, steel), f.box(s, e * (w / 2 - 0.02), 0, H - 0.25, H, 0.04, d - 0.08, steel);
  for (let i = 0, m = Math.max(1, Math.round(w / 1.45)); i < m; i++) f.box(low, ((i + 0.5) / m - 0.5) * w, 0, H - 0.22, H - 0.17, 0.05, d - 0.08, steel, 47);
  for (let i = 0; i <= n; i++) {
    const u = -w / 2 + 0.8 + i * step;
    for (const v of one ? [0] : [-(d / 2 - 0.45), d / 2 - 0.45]) {
      const p = f.at(u, 0, v);
      rounded(s, p[0], p[2], p[1] - 0.05, p[1] + H - 0.2, 0.125, 0.125, dx, dz, 0.02, steel, 0.004), f.box(low, u, v, -0.05, 0.025, 0.28, 0.28, steel);
      o.stops.push(...cross(p, dx, dz, zero + H - 0.3, zero));
      // (what carries the deck: arms to both sides)
      if (one) for (const e of [1, -1]) bar(low, f.at(u, H - 0.5, 0), f.at(u, H - 0.2, e * (d / 2 - 0.12)), 0.045, 0.028, 6, steel);
      // the gutter's pipe comes down the post
      if (i % 2) pipe(low, [f.at(u + 0.1, H - 0.2, v), f.at(u + 0.1, 0.15, v), f.at(u + 0.2, 0.06, v)], 0.03, 7, WHITE);
    }
    if (!one) f.box(low, u, 0, H - 0.3, H - 0.17, 0.09, d - 0.1, steel, 47);
  }
  // the tubes under it, one between every two posts, some of them long dead
  const old = k.next();
  for (let i = 0; i < n; i++) {
    const u = -w / 2 + 0.8 + (i + 0.5) * step, v = one ? 0.22 : 0, dead = k.next() < 0.08 + 0.1 * old;
    f.box(low, u, v, H - 0.24, H - 0.17, 1.26, 0.13, WHITE, 47), f.box(low, u, v, H - 0.252, H - 0.24, 1.2, 0.05, dead ? SOFFIT : TUBE, 47);
    if (!dead && o.street && i % 2 === (n & 1 ? 0 : 1)) { const p = f.at(u, H - 0.4, v); o.street.lamps.push(p[0], p[1], p[2], 0.95, 0.07, H - 0.4); }
  }
  if (!stop) return;
  // ---- where people wait for buses: a number at either end and over the middle, benches, a pole with the timetable, posters in lit cases
  // (one number to an island, another to the next: they lie some eleven metres apart)
  const no = Math.abs(Math.round(z / 10.7)) % 5;
  for (const [e, u] of [[1, w / 2 - 0.5], [-1, -w / 2 + 0.5], [1, 0.4], [-1, 0.2]] as const) {
    const uv = squareUv(STOPS[no]), W = Math.min(1.5, d - 0.3), h = W * 0.43, y = H - 0.36 - h, c = u + e * 0.055;
    f.box(low, u, 0, y - 0.02, y + h + 0.02, 0.1, W + 0.04, DARK);
    for (const v of [-W / 3, W / 3]) f.box(low, u, v, y + h, H - 0.17, 0.02, 0.02, DARK, 15);
    // (seen by whoever comes along the island: from outside its end)
    hang(f.at(c, y, e * W / 2), f.at(c, y, -e * W / 2), h, uv, 0.8, 17 + 5 * no + e, 0.35);
  }
  for (let i = 0; i < n; i++) {
    const u = -w / 2 + 0.8 + (i + 0.5) * step, r = k.next();
    if (r < 0.45) {
      // a bench, its back to the posts' line
      const e = k.chance(0.5) ? 1 : -1;
      for (const v of [0.1, 0.2, 0.3]) f.box(low, u, e * v, 0.42, 0.455, 1.75, 0.085, WOOD);
      for (const q of [-0.6, 0.6]) f.box(low, u + q, e * 0.2, 0, 0.42, 0.05, 0.28, DARK);
    } else if (r < 0.72) {
      // the timetable: two legs, a board behind a pane, its case lit
      const uv = signUv('T', k.int(3)), W = 0.62, h = 0.92;
      for (const q of [-0.36, 0.36]) f.box(low, u + q, 0, 0, 1.95, 0.045, 0.045, INOX);
      f.box(low, u, 0, 0.86, 1.92, 0.7, 0.07, DARK);
      for (const e of [1, -1]) hang(f.at(u + (e * W) / 2, 0.93, -e * 0.038), f.at(u - (e * W) / 2, 0.93, -e * 0.038), h, uv, 0.35, 71 + i, 0.3);
      o.street?.posts.push(f.at(u, 0, 0)[0], f.at(u, 0, 0)[2], 0.2, 1.9);
    } else if (r < 0.88 && d > 2.2) {
      f.box(s, u, 0, 0.12, 2.06, 0.15, 1.24, DARK);
      for (const e of [1, -1]) hang(f.at(u + e * 0.08, 0.24, e * 0.56), f.at(u + e * 0.08, 0.24, -e * 0.56), 1.66, signUv('Q', k.pick(POSTERS)), 0.62, 90 + i + e, 0.15);
      o.street?.posts.push(f.at(u, 0, 0)[0], f.at(u, 0, 0)[2], 0.3, 2);
    }
  }
}
/** two short walls crossed on a post: what a vehicle runs into */
const cross = ([x, , z]: V3, dx: number, dz: number, top: number, foot: number, r = 0.09) =>
  [x - dx * r, z - dz * r, x + dx * r, z + dz * r, foot - 0.3, top, x + dx * r, z + dz * r, x - dx * r, z - dz * r, foot - 0.3, top, x + dz * r, z - dx * r, x - dz * r, z + dx * r, foot - 0.3, top, x - dz * r, z + dx * r, x + dz * r, z - dx * r, foot - 0.3, top];

// ---- hoardings

/** m: how high a site's hoarding is, how far from the edge it stands, how wide a sheet of it is */
const HOARD = { high: 3, in: 0.12, sheet: 0.5, least: 7, house: 4 } as const;
/** the bands and notices on it */
const CREAM = paint('#d7d6cc', STUFF.worn), SAFE = paint('#1f7a4b', STUFF.paint), JOINT = paint('#8d8f8a', STUFF.worn), GREY = paint('#b9bcb8', STUFF.worn);

/** is (x, z) in this outline? */
const within = (r: readonly number[], x: number, z: number) => {
  let odd = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) odd = !odd;
  return odd;
};
/** whether an edge of a site has a hoarding: a street, a pavement or an open yard on its other side, and some length */
export function hoarded(b: Border): boolean {
  const left = b.left === KIND.site, other = left ? b.right : b.left, n = b.pts.length / 2;
  if (left === (b.right === KIND.site) || (other !== KIND.road && other !== KIND.pavement && other !== KIND.tarred && other !== KIND.tiled)) return false;
  let total = 0;
  for (let i = 1; i < n + (b.closed ? 1 : 0); i++) total += Math.hypot(b.pts[2 * (i % n)] - b.pts[2 * i - 2], b.pts[2 * (i % n) + 1] - b.pts[2 * i - 1]) / 100;
  return total >= HOARD.least;
}

/**
 * White steel sheets round a building site, wherever a street or a pavement runs along it: folded at every half metre, on a
 * foot of planks, a pipe behind their top, a stripe, notices; and in a long side the gate the lorries use, folded steel from
 * post to post. `y`: the ground (m); `stops`: what one runs into. None before a house (`houses`: outlines, cm) that stands within four metres
 * of the edge: the survey calls the whole lot a site, and the shops in it are open.
 */
export function addHoardings(o: StreetOut, borders: readonly Border[], y: (x: number, z: number) => number, stops: number[], houses: readonly (readonly number[])[] = []) {
  const hang = hanging({ walls: o.faces });
  for (const b of borders) {
    if (!hoarded(b)) continue;
    const left = b.left === KIND.site, n = b.pts.length / 2;
    // (the outline without its small steps: a sheet spans them)
    const p: number[] = [];
    for (let i = 0; i < n; i++) if (!i || i === n - 1 || Math.hypot(b.pts[2 * i] - p[p.length - 2], b.pts[2 * i + 1] - p[p.length - 1]) > 140) p.push(b.pts[2 * i], b.pts[2 * i + 1]);
    if (b.closed) p.push(b.pts[0], b.pts[1]);
    const s = left ? 1 : -1, seed = new Dice(Math.imul(b.pts[0] + 31 * b.pts[1], 7919)), stripe = seed.chance(0.6), white = seed.chance(0.7) ? CREAM : GREY;
    let gate = 0;
    for (let i = 2; i < p.length; i += 2) {
      const ax = p[i - 2] / 100, az = p[i - 1] / 100, ex = p[i] / 100 - ax, ez = p[i + 1] / 100 - az, L = Math.hypot(ex, ez);
      if (L < 0.6) continue;
      // u along the edge, v out of the site; the site lies to the left of a → b (ez, −ex) or to its right
      const tx = ex / L, tz = ez / L, side = s, X = ax + tz * s * HOARD.in, Z = az - tx * s * HOARD.in, g0 = y(X + tx * 0.05, Z + tz * 0.05), g1 = y(X + tx * (L - 0.05), Z + tz * (L - 0.05));
      const m = Math.max(1, Math.round(L / HOARD.sheet)), w = L / m, bare = Array.from({ length: m }, (_, k) => { const u = (k + 0.5) * w, q = (v: number) => houses.some((r) => within(r, 100 * (X + tx * u + tz * side * v), 100 * (Z + tz * u - tx * side * v))); return !q(0.4) && !q(1.2) && !q(2.5) && !q(HOARD.house); });
      const wide = !gate && L > 14 && bare.every(Boolean) ? 6 : 0, gu = wide ? seed.range(2, L - wide - 2) : 0, from = Math.round(gu / w), to = wide ? from + Math.round(wide / w) : -1;
      /** a place on it: v m out towards the street */
      const at = (u: number, h: number, v: number): V3 => [X + tx * u - tz * side * v, g0 + ((g1 - g0) * u) / L + h, Z + tz * u + tx * side * v];
      const face = (u0: number, u1: number, h0: number, h1: number, v: number, c: Paint, out: Solids = o.tall) => (side > 0 ? out.quad(at(u0, h0, v), at(u1, h0, v), at(u1, h1, v), at(u0, h1, v), c) : out.quad(at(u1, h0, v), at(u0, h0, v), at(u0, h1, v), at(u1, h1, v), c));
      const both = (u0: number, u1: number, h0: number, h1: number, v: number, c: Paint) => (face(u0, u1, h0, h1, v, c), side > 0 ? o.tall.quad(at(u1, h0, v - 0.03), at(u0, h0, v - 0.03), at(u0, h1, v - 0.03), at(u1, h1, v - 0.03), c) : o.tall.quad(at(u0, h0, v - 0.03), at(u1, h0, v - 0.03), at(u1, h1, v - 0.03), at(u0, h1, v - 0.03), c));
      const hi = HOARD.high, runs: [number, number][] = wide ? [[0, from], [to, m]] : [];
      if (!wide) for (let k = 0, k0 = 0; k <= m; k++) if (k === m || !bare[k]) k - k0 > 2 || k - k0 === m ? runs.push([k0, k]) : 0, (k0 = k + 1);
      for (const [k0, k1] of runs) {
        if (k1 <= k0) continue;
        both(k0 * w, k1 * w, 0.12, hi, 0, white), face(k0 * w, k1 * w, -0.1, 0.14, 0.012, WOOD, o.low);
        // the fold between two sheets: a rib that stands out, its two flanks
        for (let j = k0; j <= k1; j++) {
          const u = j * w, r = 0.022, e = 0.026;
          face(u - r, u + r, 0.14, hi, e, white, o.low);
          if (o.fine !== false) for (const q of [-1, 1]) (q > 0) === side > 0 ? o.low.quad(at(u + q * r, 0.14, e), at(u + q * r, 0.14, 0), at(u + q * r, hi, 0), at(u + q * r, hi, e), JOINT) : o.low.quad(at(u + q * r, 0.14, 0), at(u + q * r, 0.14, e), at(u + q * r, hi, e), at(u + q * r, hi, 0), JOINT);
        }
        if (stripe) face(k0 * w, k1 * w, hi - 0.42, hi - 0.27, 0.029, SAFE, o.low);
        bar(o.low, at(k0 * w, hi + 0.012, -0.015), at(k1 * w, hi + 0.012, -0.015), 0.024, 0.024, 6, INOX);
        // notices: what is built and by whom, seen from the pavement
        for (let u = k0 * w + 1.4; u < k1 * w - 1; u += seed.range(9, 17)) {
          const W = 0.92, h = W / 0.7;
          face(u - 0.03 - W / 2, u + W / 2 + 0.03, 1.07, 1.13 + h, 0.03, INOX, o.low);
          const [l, r] = side > 0 ? [u - W / 2, u + W / 2] : [u + W / 2, u - W / 2];
          hang(at(l, 1.1, 0.034), at(r, 1.1, 0.034), h, squareUv('works'), 0, Math.round(u * 7) & 1023, 0.35);
        }
        // (and what somebody wrote on it by night, before the ribs were there)
        if (o.fine !== false) for (let u = k0 * w + 3; u < k1 * w - 3; u += seed.range(8, 22)) if (seed.chance(0.3)) { const q = u; scrawl(o.low, (r, h, v) => at(q + side * r, 0.9 + h, 0.0275 + v), seed.range(0.6, 1.4), 0.026, seed); }
        stops.push(...(side < 0 ? [...at(k0 * w, 0, 0), ...at(k1 * w, 0, 0)] : [...at(k1 * w, 0, 0), ...at(k0 * w, 0, 0)]).filter((_, q) => q !== 1 && q !== 4), Math.min(g0, g1) - 0.4, Math.max(g0, g1) + hi);
      }
      if (wide) {
        // the gate: two posts, a curtain of folded steel between them, a band of yellow and black at its foot
        gate = 1;
        const u0 = from * w, u1 = to * w, f = Math.max(8, Math.round((u1 - u0) / 0.32));
        for (const u of [u0, u1]) { const q = at(u, 0, 0.02); rounded(o.tall, q[0], q[2], q[1] - 0.1, q[1] + hi + 0.35, 0.16, 0.16, tx, tz, 0.012, GREY, 0.01); }
        for (let j = 0; j < f; j++) {
          const a = u0 + ((u1 - u0) * j) / f, c = u0 + ((u1 - u0) * (j + 1)) / f, va = j & 1 ? 0.07 : -0.05, vc = j & 1 ? -0.05 : 0.07, h1 = hi - 0.1;
          for (const [h0, h2, col] of [[0.1, 0.42, j & 2 ? paint('#1d1e1f', STUFF.worn) : paint('#d8a514', STUFF.worn)], [0.42, h1, white]] as const) side > 0 ? o.tall.quad(at(a, h0, va), at(c, h0, vc), at(c, h2, vc), at(a, h2, va), col) : o.tall.quad(at(c, h0, vc), at(a, h0, va), at(a, h2, va), at(c, h2, vc), col);
        }
        stops.push(...(side < 0 ? [...at(u0, 0, 0), ...at(u1, 0, 0)] : [...at(u1, 0, 0), ...at(u0, 0, 0)]).filter((_, q) => q !== 1 && q !== 4), Math.min(g0, g1) - 0.4, Math.max(g0, g1) + hi);
      }
      for (const [, k1] of runs) { const q = at(k1 * w, 0, -0.02); rounded(o.tall, q[0], q[2], q[1] - 0.05, q[1] + hi + 0.02, 0.09, 0.09, tx, tz, 0.01, GREY, 0.01); }
    }
  }
}

// ---- the ends of the islands

/** a rubber post that springs back when it is run over: its orange, its two bands that shine in headlights, its foot of black rubber */
const RUBBER = paint('#d9481c', STUFF.paint), BAND = paint('#e9ebe8', STUFF.paint), SOLE = paint('#26272a', STUFF.metal);
/**
 * Orange posts at the ends of the islands in the carriageway, one behind the other, that nobody drives onto them. They bend: no vehicle
 * is stopped by one. An end is where an island's edge turns back within six metres.
 */
export function addNoses(o: StreetOut, borders: readonly Border[], y: (x: number, z: number) => number) {
  for (const b of borders) {
    const left = b.left === KIND.island, m = b.pts.length / 2;
    if (left === (b.right === KIND.island) || (left ? b.right : b.left) !== KIND.road || m < 3) continue;
    const L = [0], X = (i: number) => b.pts[2 * (i % m)] / 100, Z = (i: number) => b.pts[2 * (i % m) + 1] / 100, n = b.closed ? m + 1 : m;
    for (let i = 1; i < n; i++) L.push(L[i - 1] + Math.hypot(X(i) - X(i - 1), Z(i) - Z(i - 1)));
    const T = L[n - 1];
    if (T < 6) continue;
    const ends: [number, number][] = [];
    let k = 0;
    const at = (s: number): [number, number] | null => {
      if (b.closed) s = ((s % T) + T) % T;
      if (s < 0 || s > T) return null;
      if (L[k] > s) k = 0;
      while (k < n - 2 && L[k + 1] < s) k++;
      const f = (s - L[k]) / (L[k + 1] - L[k] || 1);
      return [X(k) + (X(k + 1) - X(k)) * f, Z(k) + (Z(k + 1) - Z(k)) * f];
    };
    /** how near two places three metres before and behind this one are: 6 on a straight edge, 4.2 at a square corner */
    const turn = (s: number) => {
      const p = at(s - 3), q = at(s + 3);
      return p && q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : 9;
    };
    for (let s = 0; s < T; s += 0.3) {
      let c = turn(s);
      if (c > 3.7) continue;
      for (let next = turn(s + 0.2); next < c; next = turn(s + 0.2)) (c = next), (s += 0.2);
      const p = at(s - 3)!, q = at(s + 3)!, e = at(s)!, dx = (p[0] + q[0]) / 2 - e[0], dz = (p[1] + q[1]) / 2 - e[1], l = Math.hypot(dx, dz);
      s += 4;
      // (a closed edge comes back to where it began)
      if (l < 0.8 || ends.some(([x, z]) => Math.hypot(x - e[0], z - e[1]) < 2)) continue;
      ends.push(e);
      const d = new Dice(Math.imul(Math.round(e[0] * 10) + 911 * Math.round(e[1] * 10), 69621)), many = 1 + d.int(3);
      for (let i = 0; i < many; i++) {
        const u = 0.42 + i * 0.95, x = e[0] + (dx / l) * u, z = e[1] + (dz / l) * u, y0 = y(x, z), h = 0.65, N = o.fine === false ? 7 : 12;
        if (Math.min(x, z) < 0.2 || Math.max(x, z) > TILE - 0.2) continue;
        o.low.tube(x, z, y0, y0 + 0.035, 0.1, 0.085, N, SOLE), o.low.tube(x, z, y0 + 0.03, y0 + 0.09, 0.052, 0.04, N, RUBBER, false), o.low.tube(x, z, y0 + 0.09, y0 + h, 0.04, 0.036, N, RUBBER);
        for (const v of [0.36, 0.52]) o.low.tube(x, z, y0 + v, y0 + v + 0.075, 0.0412, 0.0408, N, BAND, false);
      }
    }
  }
}

// ---- before the stations

/** Canopy, machines, gates, boards and stall of every station in this tile; `y`: the ground (m), `corner`: the tile's. */
export function addStations(o: StreetOut, corner: readonly [number, number], tile: number, y: (x: number, z: number) => number, stops: number[]) {
  for (const s of STATIONS) {
    const x = s.x - corner[0], z = s.z - corner[1];
    if (x < 0 || z < 0 || x >= tile || z >= tile) continue;
    const front = placeOf(s, 0, 1.5), f = frame(x, y(front[0] - corner[0], front[1] - corner[1]), z, s.dx, s.dz);
    canopy(o, s, f), tickets(o, s, f, stops), gates(o, s, f, stops);
  }
  // (these may stand in the next tile)
  for (const s of STATIONS) for (const [k, place] of [['taxi', s.taxi], ['map', s.map], ['stall', s.stall]] as const) {
    if (!place) continue;
    const x = place[0] - corner[0], z = place[1] - corner[1], a = (place[2] / 128) * Math.PI;
    if (x < 0 || z < 0 || x >= tile || z >= tile) continue;
    // (v towards whoever reads it, u to his right)
    const f = frame(x, y(x, z), z, Math.cos(a), -Math.sin(a));
    if (k === 'taxi') rank(o, f, x, z, s.taxi[3]);
    else if (k === 'map') quarter(o, f, x, z);
    else stall(o, f, stops);
  }
}
const PANEL = paint('#e4e5e0', STUFF.paint), LINE = paint('#1b7f4c', STUFF.paint), SOOT = paint('#2a2c2e', STUFF.paint), GO: Paint = [0.05, 0.8, 0.28, STUFF.lamp], STOP: Paint = [0.9, 0.05, 0.03, STUFF.lamp];

/** a flat roof before the wall, its board with the station's name, tubes under it, posts at the kerb's side */
function canopy(o: StreetOut, s: Station, f: Frame) {
  const L = s.long, D = s.deep, back = 0.35, H = 3.35, up = 1.02, out = o.tall, low = o.low, hang = hanging({ walls: o.faces }), mid = (back + D) / 2, W = D - back;
  f.box(out, 0, mid, H, H + 0.02, L, W, SOFFIT, 32), f.box(out, 0, mid, H + 0.62, H + 0.64, L, W, paint('#8d918e', STUFF.membrane), 16);
  f.box(out, 0, D - 0.06, H - 0.03, H + up, L, 0.12, WHITE), f.box(out, 0, D + 0.006, H + 0.02, H + 0.12, L, 0.012, LINE);
  for (const e of [-1, 1]) f.box(out, e * (L / 2 - 0.06), mid - 0.06, H - 0.03, H + up, 0.12, W - 0.12, WHITE), f.box(out, e * (L / 2 + 0.006), mid, H + 0.02, H + 0.12, 0.012, W, LINE);
  // the name, lit, in the middle; at the ends once more for whoever comes along the wall
  const w = (up - 0.22) * 4, n: Uv = squareUv(s.name);
  hang(f.at(-w / 2, H + 0.16, D + 0.05), f.at(w / 2, H + 0.16, D + 0.05), w / 4, n, 0.95, 41, 0.25), f.box(low, 0, D + 0.02, H + 0.13, H + 0.19 + w / 4, w + 0.06, 0.05, SOOT, 59);
  for (const e of [-1, 1]) { const v = Math.min(W - 0.3, 3), u = e * (L / 2 + 0.03); f.box(low, e * (L / 2 + 0.01), mid, H + 0.14, H + 0.2 + v / 4, 0.03, v + 0.06, SOOT, 59), hang(f.at(u, H + 0.17, mid + (e * v) / 2), f.at(u, H + 0.17, mid - (e * v) / 2), v / 4, n, 0.9, 43 + e, 0.3); }
  for (const u of postsOf(s)) {
    const p = f.at(u, 0, D - 0.4);
    rounded(out, p[0], p[2], p[1] - 0.1, p[1] + H, 0.3, 0.3, s.dx, s.dz, 0.05, PANEL, 0.004), rounded(low, p[0], p[2], p[1] - 0.05, p[1] + 0.32, 0.325, 0.325, s.dx, s.dz, 0.055, INOX, 0.01);
    o.posts.push(p[0], p[2], 0.2, H);
  }
  // panels of the ceiling, their joints; two rows of tubes
  for (let i = 1, m = Math.round(L / 1.2); i < m; i++) f.box(low, (i / m - 0.5) * L, mid, H - 0.006, H, 0.02, W - 0.2, DARK, 47);
  for (let i = 0, m = Math.round(L / 2.4); i < m; i++) for (const v of [mid - W * 0.22, mid + W * 0.22]) f.box(low, ((i + 0.5) / m - 0.5) * L, v, H - 0.018, H, 1.22, 0.16, TUBE, 47);
  for (const u of [-L / 3, 0, L / 3]) { const p = f.at(u, H - 0.2, mid); o.lamps.push(p[0], p[1], p[2], 0.95, 0.12, H - 0.2); }
}

/** the machines that sell tickets, let into a white wall, the fares over them */
function tickets(o: StreetOut, s: Station, f: Frame, stops: number[]) {
  const [u0, u1] = spanOf(s, FRONTS.wall), mid = (u0 + u1) / 2, W = u1 - u0, v = 0.95, low = o.low, hang = hanging({ walls: o.faces }), H = 3.34;
  f.box(o.tall, mid, v / 2, -0.1, H, W, v - 0.2, PANEL, 47), f.box(low, mid, v - 0.09, 0, 0.12, W + 0.02, 0.05, DARK);
  const n = FRONTS.machines, step = (W - 0.5) / n;
  f.box(low, mid, v - 0.02, 0.66, 0.7, W - 0.4, 0.3, INOX), f.box(low, mid, v - 0.085, 2.02, 2.06, W - 0.3, 0.06, SOOT);
  for (let i = 0; i < n; i++) {
    const u = u0 + 0.25 + (i + 0.5) * step, w = 0.76;
    f.box(low, u, v - 0.09, 0.72, 1.98, w + 0.06, 0.07, INOX), hang(f.at(u - w / 2, 0.76, v - 0.052), f.at(u + w / 2, 0.76, v - 0.052), w * 1.5, squareUv('tickets'), i === n - 2 ? 0.12 : 0.62, 300 + i, 0.3);
  }
  for (const e of [-1, 0, 1]) { const u = mid + e * (W / 3 - 0.05), w = 1.34, h = w * 0.86; f.box(low, u, v - 0.09, 2.1, 2.16 + h, w + 0.08, 0.05, SOOT), hang(f.at(u - w / 2, 2.13, v - 0.06), f.at(u + w / 2, 2.13, v - 0.06), h, squareUv(e ? 'fares' : 'map'), 0.7, 310 + e, 0.2); }
  const a = f.at(u0, 0, v - 0.1), b = f.at(u1, 0, v - 0.1);
  stops.push(b[0], b[2], a[0], a[2], a[1] - 0.4, a[1] + H);
}

/** the way in: a row of gates before the lit hall */
function gates(o: StreetOut, s: Station, f: Frame, stops: number[]) {
  const [u0, u1] = spanOf(s, FRONTS.gates), W = u1 - u0, n = Math.round((W - 0.24) / 0.88), step = (W - 0.24) / n, low = o.low, H = 3.34, hang = hanging({ walls: o.faces });
  // the hall behind them, one looks into it through a wide opening
  f.box(o.tall, u0 - 0.17, 0.5, -0.1, H, 0.34, 0.8, PANEL, 47), f.box(o.tall, u1 + 0.17, 0.5, -0.1, H, 0.34, 0.8, PANEL, 47), f.box(o.tall, (u0 + u1) / 2, 0.5, 2.7, H, W, 0.8, PANEL, 47);
  o.faces.pane(f.at(u0, 0.03, 0.4), f.at(u1, 0.03, 0.4), f.at(u1, 2.7, 0.4), f.at(u0, 2.7, 0.4), [0, 0, W, 2.67], W, 2.67, 1207, SHOP.lobby, PANE.open, 1);
  // over them the board with the name of the way out
  f.box(low, (u0 + u1) / 2, 0.93, 2.74, 3.3, W - 0.1, 0.06, SOOT), hang(f.at((u0 + u1) / 2 - 1, 2.77, 0.97), f.at((u0 + u1) / 2 + 1, 2.77, 0.97), 0.5, squareUv(s.name), 0.85, 77, 0.15);
  for (let i = 0; i <= n; i++) {
    const u = u0 + 0.12 + i * step, p = f.at(u, 0, 1.75), t = squareUv('gate'), wide = 0.2;
    rounded(low, p[0], p[2], p[1], p[1] + 0.96, 1.55, wide, -s.dz, s.dx, 0.05, INOX, 0.03), f.box(low, u, 1.75, 0.1, 0.8, wide + 0.012, 1.2, SOOT, 3);
    // the reader on its top, a lit arrow or a red bar at its end, the flaps
    o.faces.board(f.at(u - wide * 0.42, 0.972, 2.4), f.at(u + wide * 0.42, 0.972, 2.4), f.at(u + wide * 0.42, 0.972, 2.1), f.at(u - wide * 0.42, 0.972, 2.1), t, 0.5, { make: MAKE.box, box: CASE.dark, seed: i, wear: 0.1 });
    f.box(low, u, 2.53, 0.62, 0.7, 0.12, 0.01, i % 3 === 1 ? STOP : GO, 63);
    if (i < n) for (const e of [0, 1]) f.box(low, u + 0.1 + e * (step - 0.2) + (e ? -0.11 : 0.11), 1.7, 0.42, 0.86, 0.2, 0.03, paint('#c9583a', STUFF.paint), 63);
  }
  const a = f.at(u0, 0, 2.5), b = f.at(u1, 0, 2.5);
  stops.push(b[0], b[2], a[0], a[2], a[1] - 0.4, a[1] + 1);
}

/** where the taxis wait: a lit board on a post, a rail for the queue */
function rank(o: StreetOut, f: Frame, x: number, z: number, mid: number) {
  const hang = hanging({ walls: o.faces }), uv = squareUv('taxi'), w = 0.72, h = w * 1.5;
  o.tall.tube(x, z, f.at(0, 0, 0)[1], f.at(0, 1.72, 0)[1], 0.045, 0.045, 10, INOX), f.box(o.tall, 0, 0, 1.62, 1.72 + h, w + 0.08, 0.16, WHITE);
  for (const e of [-1, 1]) hang(f.at((-e * w) / 2, 1.67, e * 0.084), f.at((e * w) / 2, 1.67, e * 0.084), h, uv, 0.85, 500 + e, 0.35);
  const [a, b, c] = QUEUE;
  for (const v of [mid - HALF_QUEUE, mid + HALF_QUEUE]) pipe(o.low, [f.at(a, 0, v), f.at(a, 0.78, v), f.at(c, 0.78, v), f.at(c, 0, v)], 0.022, 7, INOX), pipe(o.low, [f.at(b, 0, v), f.at(b, 0.78, v)], 0.022, 7, INOX);
  o.posts.push(x, z, 0.12, 2.6);
}
/** the map of the quarter on two legs */
function quarter(o: StreetOut, f: Frame, x: number, z: number) {
  const hang = hanging({ walls: o.faces }), w = 1.12;
  for (const u of [-0.6, 0.6]) f.box(o.tall, u, 0, -0.05, 2.12, 0.07, 0.09, SOOT);
  f.box(o.tall, 0, 0, 0.78, 2.1, 1.2, 0.1, SOOT);
  for (const e of [-1, 1]) hang(f.at((-e * w) / 2, 0.88, e * 0.054), f.at((e * w) / 2, 0.88, e * 0.054), w, squareUv('map'), 0.5, 520 + e, 0.3);
  for (const u of [-0.5, 0.5]) { const p = f.at(u, 0, 0); o.posts.push(p[0], p[2], 0.12, 2); }
  void x, void z;
}
/** a stall of steel with its shutter up, papers and drinks behind the counter, an awning */
function stall(o: StreetOut, f: Frame, stops: number[]) {
  const W = 3.2, D = 1.7, H = 2.5, out = o.tall, body = paint('#c9ccc6', STUFF.worn), hang = hanging({ walls: o.faces });
  f.box(out, 0, -0.1, -0.05, 0.86, W, D - 0.2, body, 47), f.box(out, 0, 0, 2.05, H, W, D, body), f.box(out, -W / 2 + 0.05, 0, 0.86, 2.05, 0.1, D, body, 15), f.box(out, W / 2 - 0.05, 0, 0.86, 2.05, 0.1, D, body, 15), f.box(out, 0, -D / 2 + 0.03, 0.86, 2.05, W - 0.2, 0.06, body, 15);
  f.box(o.low, 0, D / 2 - 0.12, 0.86, 0.9, W, 0.36, INOX);
  o.faces.pane(f.at(-W / 2 + 0.1, 0.9, D / 2 - 0.25), f.at(W / 2 - 0.1, 0.9, D / 2 - 0.25), f.at(W / 2 - 0.1, 2.05, D / 2 - 0.25), f.at(-W / 2 + 0.1, 2.05, D / 2 - 0.25), [0.1, 0.9, W - 0.1, 2.05], W, 2.05, 911, SHOP.books, PANE.open, 1);
  // the awning, striped, and the case over it
  for (let i = 0; i < 12; i++) { const a = (i / 12 - 0.5) * W, b = ((i + 1) / 12 - 0.5) * W; o.low.quad(f.at(a, 2.02, D / 2 + 0.75), f.at(b, 2.02, D / 2 + 0.75), f.at(b, 2.32, D / 2), f.at(a, 2.32, D / 2), i & 1 ? PANEL : LINE), o.low.quad(f.at(b, 2.015, D / 2 + 0.75), f.at(a, 2.015, D / 2 + 0.75), f.at(a, 2.315, D / 2), f.at(b, 2.315, D / 2), SOFFIT), o.low.quad(f.at(a, 1.88, D / 2 + 0.755), f.at(b, 1.88, D / 2 + 0.755), f.at(b, 2.02, D / 2 + 0.75), f.at(a, 2.02, D / 2 + 0.75), i & 1 ? PANEL : LINE); }
  for (const u of [-W / 2 + 0.1, W / 2 - 0.1]) bar(o.low, f.at(u, 2.0, D / 2 + 0.72), f.at(u, 1.7, D / 2), 0.014, 0.014, 6, INOX);
  // its roof stands out all round; the sides are folded sheets on a foot, with bills on them; the box with the papers' names over the counter
  f.box(o.low, 0, 0.02, H, H + 0.07, W + 0.24, D + 0.26, INOX), f.box(o.low, 0, D / 2 + 0.03, 2.1, H - 0.03, W - 0.3, 0.05, SOOT);
  for (const e of [-1, 1]) {
    const u = e * W / 2, on = u + e * 0.012, m = 9, p = (D - 0.06) / m;
    // (seen from its side `e`: v runs from right to left on the one, from left to right on the other)
    const side = (v0: number, v1: number, h0: number, h1: number, x: number): [V3, V3, V3, V3] => (e > 0 ? [f.at(x, h0, v1), f.at(x, h0, v0), f.at(x, h1, v0), f.at(x, h1, v1)] : [f.at(x, h0, v0), f.at(x, h0, v1), f.at(x, h1, v1), f.at(x, h1, v0)]);
    for (let i = 0; i < m; i++) { const v = -D / 2 + 0.03 + i * p; o.low.quad(...side(v + p * 0.82, v + p, 0.12, 2.42, u + e * 0.004), SHADE); }
    for (const [k, v] of [-0.42, 0.34].entries()) { const w = 0.6, h = 0.85, [a, b] = e > 0 ? [v + w / 2, v - w / 2] : [v - w / 2, v + w / 2]; hang(f.at(on, 0.98, a), f.at(on, 0.98, b), h, signUv('Q', POSTERS[(k * 3 + (e > 0 ? 1 : 0)) % POSTERS.length]), 0, 700 + k + e, 0.7); }
  }
  { const [r, i] = fascia(SHOP.books, 1), w = W - 0.36; hang(f.at(-w / 2, 2.13, D / 2 + 0.058), f.at(w / 2, 2.13, D / 2 + 0.058), 0.32, signUv(r, i), 0.4, 707, 0.5); }
  const P = [f.at(-W / 2, 0, D / 2), f.at(W / 2, 0, D / 2), f.at(W / 2, 0, -D / 2), f.at(-W / 2, 0, -D / 2)];
  for (let k = 0; k < 4; k++) { const a = P[(k + 1) % 4], b = P[k]; stops.push(a[0], a[2], b[0], b[2], a[1] - 0.4, a[1] + H); }
}
