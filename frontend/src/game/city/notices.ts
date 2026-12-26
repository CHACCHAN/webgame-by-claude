// What the people of a quarter have put up along their lanes: the neighbours' notice board on two posts before a garden wall or at the
// edge of a green (green felt behind panes, a small roof over it, letters pinned on it, some of them askew), and the plates
// tied to a wall: children run out here, no parking, a camera, whose dog. DOM-free (the city's workers).
import { KIND, type Border } from './format';
import type { Walls } from './houses';
import { STUFF, paint, type Dice, type Solids, type V3 } from './mesh';
import { Plane } from './shops';
import { CASE, MAKE, signUv, squareUv } from './signs';
import type { StreetOut } from './street';

interface Out {
  walls: Walls;
  low: Solids;
}
const FELT = paint('#2f6a4c', STUFF.concrete), ALU = paint('#a2a6a6', STUFF.metal), BROWN = paint('#5a4636', STUFF.worn), TIE = paint('#d8d6cc', STUFF.metal), PIN = paint('#c8202a', STUFF.paint);
/** printed sheets that hang on such a board beside the neighbours' own letters: fireworks, a concert, the hills, an exhibition */
const PRINTS = [16, 17, 18, 19];

/** a picture on a wall's face: its lower left corner at (u, y), turned by `lean` (rad) */
export function sheet(out: Pick<Out, 'walls'>, f: Plane, u: number, y: number, w: number, h: number, o: number, uv: readonly [number, number, number, number], lean: number, seed: number, make: number, wear = 0.3) {
  const c = Math.cos(lean), s = Math.sin(lean), at = (a: number, b: number): V3 => f.p(u + w / 2 + (a - w / 2) * c - (b - h / 2) * s, y + h / 2 + (a - w / 2) * s + (b - h / 2) * c, o);
  out.walls.board(at(0, 0), at(w, 0), at(w, h), at(0, h), uv, 0, { make, box: CASE.white, seed, wear });
}

/** The board: `u` its middle, `y` the ground there, `o` how far out of the wall its back is. Its posts stand in the ground. */
export function noticeBoard(out: Out, f: Plane, u: number, y: number, o: number, d: Dice) {
  const W = d.pick([1.2, 1.5, 1.75]), H = 0.92, y0 = y + 0.92, c = d.chance(0.6) ? ALU : BROWN, t = 0.085;
  for (const e of [-1, 1]) f.box(out.low, u + e * (W / 2 - 0.12) - 0.03, u + e * (W / 2 - 0.12) + 0.03, y - 0.15, y0 + H + 0.1, o, o + 0.05, c);
  // the case: its back with the felt, a rim round it, a roof that stands out over it
  f.box(out.low, u - W / 2 + 0.03, u + W / 2 - 0.03, y0 + 0.03, y0 + H - 0.03, o + 0.05, o + 0.07, FELT);
  for (const [a, b, p, q] of [[-W / 2, W / 2, 0, 0.045], [-W / 2, W / 2, H - 0.045, H], [-W / 2, -W / 2 + 0.045, 0.045, H - 0.045], [W / 2 - 0.045, W / 2, 0.045, H - 0.045]]) f.box(out.low, u + a, u + b, y0 + p, y0 + q, o + 0.05, o + 0.05 + t, c, 63);
  f.box(out.low, u - W / 2 - 0.06, u + W / 2 + 0.06, y0 + H + 0.17, y0 + H + 0.2, o - 0.02, o + 0.27, c, 63);
  // whose it is
  f.box(out.low, u - W / 2, u + W / 2, y0 + H, y0 + H + 0.17, o + 0.05, o + 0.06, c), sheet(out, f, u - 0.42, y0 + H + 0.01, 0.84, 0.15, o + 0.064, squareUv('head'), 0, 3, MAKE.plate);
  // two rows of letters, not all of them straight, none of them twice; between them felt where one was taken down
  const there: (number | 'drill' | 'feast')[] = ['drill', 'feast', ...PRINTS];
  for (const [row, h] of [[0, 0.3], [1, 0.42]] as const) for (let a = -W / 2 + 0.09 + d.range(0, 0.06); a < W / 2 - 0.36 && there.length; ) {
    const w = h * 0.707, k = there.splice(d.int(there.length), 1)[0], uv = typeof k === 'string' ? squareUv(k) : signUv('Q', k), v = y0 + (row ? 0.42 : 0.08) + d.range(-0.015, 0.02);
    if (d.chance(0.8)) {
      sheet(out, f, u + a, v, w, h, o + 0.0745, uv, d.range(-0.035, 0.035), d.int(4096), MAKE.vinyl, d.range(0.1, 0.8));
      if (d.chance(0.6)) f.box(out.low, u + a + w / 2 - 0.007, u + a + w / 2 + 0.007, v + h - 0.03, v + h - 0.016, o + 0.0745, o + 0.082, PIN, 3 | 8);
    }
    a += w + d.range(0.02, 0.12);
  }
}

/** a plate on a wall, screwed or tied to it; its middle at `u`, at the height of one's chest */
export function wallPlate(out: Out, f: Plane, u: number, y: number, o: number, d: Dice, low = 0.9) {
  const k = d.pick(['own', 'own', 'camera', 'camera', 'dog', 'child', 'nopark'] as const), tall = k === 'child' || k === 'nopark', w = tall ? d.pick([0.2, 0.26]) : d.pick([0.3, 0.38, 0.45]), h = tall ? w * 3 : w / 1.4, v = y + Math.max(0.3, low - h / 2) + d.range(-0.06, 0.12), lean = d.chance(0.35) ? d.range(-0.05, 0.05) : 0;
  sheet(out, f, u - w / 2, v, w, h, o + 0.006, squareUv(k), lean, d.int(4096), MAKE.plate, d.range(0.3, 1));
  for (const e of [-1, 1]) for (const q of [0.06, 0.94]) f.box(out.low, u + e * (w / 2 - 0.02) - 0.006, u + e * (w / 2 - 0.02) + 0.006, v + h * q - 0.006, v + h * q + 0.006, o + 0.005, o + 0.011, TIE, 11);
}

/** Along a green's edge a board looks at the street, one to a green at most; never where something stands already (`o.posts`). `y`: the ground (m). */
export function addNotices(o: StreetOut, borders: readonly Border[], y: (x: number, z: number) => number, dice: (x: number, z: number) => Dice) {
  for (const b of borders) {
    const green = (k: number) => k === KIND.green || k === KIND.wood, street = (k: number) => k === KIND.road || k === KIND.pavement, left = green(b.left);
    if (left === green(b.right) || !street(left ? b.right : b.left)) continue;
    let best = 5, at = -1;
    const n = b.pts.length / 2;
    for (let i = 0; i + 1 < n; i++) { const L = Math.hypot(b.pts[2 * i + 2] - b.pts[2 * i], b.pts[2 * i + 3] - b.pts[2 * i + 1]) / 100; if (L > best) (best = L), (at = i); }
    if (at < 0) continue;
    const d = dice(b.pts[2 * at], b.pts[2 * at + 1]);
    if (!d.chance(0.45)) continue;
    const ax = b.pts[2 * at] / 100, az = b.pts[2 * at + 1] / 100, bx = b.pts[2 * at + 2] / 100, bz = b.pts[2 * at + 3] / 100, u = best * d.range(0.3, 0.7);
    // (a plane's front lies on the left of a → b as a wall's does: the street's side)
    const f = left ? new Plane(bx, bz, ax, az, 0, best) : new Plane(ax, az, bx, bz, 0, best), x = f.x(u, -0.42), z = f.z(u, -0.42), g = [-0.8, 0.8].map((a) => y(f.x(u + a, -0.42), f.z(u + a, -0.42)));
    if (Math.abs(g[0] - g[1]) > 0.25) continue;
    // (whoever reads it stands before it: not on top of a retaining wall, nor at the foot of a bank)
    if ([0.5, 1.6].some((v) => Math.abs(y(f.x(u, v), f.z(u, v)) - (g[0] + g[1]) / 2) > 0.3)) continue;
    let free = true;
    for (let k = 0; k < o.posts.length; k += 4) if (Math.abs((o.posts[k] - x) * f.rx + (o.posts[k + 1] - z) * f.rz) < 1.2 + o.posts[k + 2] && Math.abs((o.posts[k] - x) * f.nx + (o.posts[k + 1] - z) * f.nz) < 0.9 + o.posts[k + 2]) free = false;
    if (!free) continue;
    noticeBoard({ walls: o.faces, low: o.low }, f, u, Math.min(g[0], g[1]), -0.5, d);
    for (const e of [-0.6, 0.6]) o.posts.push(f.x(u + e, -0.42), f.z(u + e, -0.42), 0.12, 1.9);
  }
}
