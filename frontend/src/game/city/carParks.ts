// What makes a car park of a tarred yard: by its way in a mast with whose it is, what an hour costs and whether there is room, lit from within; a
// machine one pays at under a small roof, with the lamp that lights the yard; in every bay two blocks that stop the wheels and the
// plate that comes up behind them; or, where the bays are let by the month, only a board with a telephone number. Where they are and whose is
// worked out beforehand (`findCarParks.ts` → `carParks.json`). DOM-free (the city's workers).
import list from './carParks.json';
import { Dice, STUFF, paint, type Paint, type Solids, type V3 } from './mesh';
import { bar, pipe, rounded } from './shapes';
import { frame, hanging, type Frame } from './squares';
import { signUv, squareUv } from './signs';
import type { StreetOut } from './street';

/** as `findCarParks.ts` writes them; a bay's width (m) as `traffic/parking.ts` `BAY` has it (which would bring the traffic along) */
const ROW = 5, MAST = 4, DESK = 3, COIN = 1, WIDE = 2.5;
const POST = paint('#8d9294', STUFF.metal), CASE = paint('#c9ccc8', STUFF.worn), SOOT = paint('#26282b', STUFF.paint), CREAM = paint('#d8d9d2', STUFF.worn), YELLOW = paint('#d9a800', STUFF.worn), STONE = paint('#8a8983', STUFF.concrete), RUBBER = paint('#1f2022', STUFF.paint), BAND = paint('#c98a10', STUFF.paint);
const TUBE: Paint = [1, 0.99, 0.95, STUFF.lamp], SCREEN: Paint = [0.16, 0.3, 0.42, STUFF.lamp], GO: Paint = [0.05, 0.8, 0.28, STUFF.lamp], ROOF = paint('#3f4a55', STUFF.seam), PLATE = paint('#6f7374', STUFF.metal);

/** The car parks' things in the tile at `corner` (m); `y`: the ground (m); `stops`: nothing (one pushes past a machine as past a post). */
export function addCarParks(o: StreetOut, corner: readonly [number, number], tile: number, y: (x: number, z: number) => number) {
  const { rows, masts, desks } = list as { rows: number[]; masts: number[]; desks: number[] }, mine = (x: number, z: number) => x >= 0 && z >= 0 && x < tile && z < tile;
  const facing = (x: number, z: number, a: number) => frame(x, y(x, z), z, Math.cos((a / 128) * Math.PI), -Math.sin((a / 128) * Math.PI));
  for (let i = 0; i < masts.length; i += MAST) {
    const x = masts[i] / 10 - corner[0], z = masts[i + 1] / 10 - corner[1];
    if (!mine(x, z)) continue;
    const f = facing(x, z, masts[i + 2]), d = new Dice(Math.imul(masts[i], 7919) ^ masts[i + 1]);
    if (masts[i + 3] === COIN) mast(o, f, x, z, d);
    else board(o, f, x, z, d);
  }
  for (let i = 0; i < desks.length; i += DESK) {
    const x = desks[i] / 10 - corner[0], z = desks[i + 1] / 10 - corner[1];
    if (mine(x, z)) desk(o, facing(x, z, desks[i + 2]), x, z);
  }
  for (let i = 0; i < rows.length; i += ROW) {
    const X = rows[i] / 10 - corner[0], Z = rows[i + 1] / 10 - corner[1], ux = rows[i + 2] / 1000, uz = rows[i + 3] / 1000, n = rows[i + 4] & 63, whose = (rows[i + 4] >> 6) & 3, how = rows[i + 4] >> 8;
    if (X < -160 || Z < -160 || X > tile + 160 || Z > tile + 160) continue;
    // (the bays lie to the right of the way along their back edge: v)
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) * WIDE, x = X + ux * u - uz * 2.6, z = Z + uz * u + ux * 2.6;
      if (mine(x, z)) bay(o, X + ux * u, Z + uz * u, ux, uz, y, whose === COIN, how);
    }
  }
}

/** two blocks 0.92 m from the back edge, and where one pays the plate in the middle that comes up under the car */
function bay(o: StreetOut, x: number, z: number, ux: number, uz: number, y: (x: number, z: number) => number, coin: boolean, how: number) {
  const at = (u: number, v: number): [number, number] => [x + ux * u - uz * v, z + uz * u + ux * v];
  for (const e of [-0.56, 0.56]) {
    const [X, Z] = at(e, 0.92), g = y(X, Z);
    if (how === 1) {
      o.low.box(X, Z, g - 0.03, g + 0.095, 0.56, 0.15, ux, uz, RUBBER);
      if (o.fine !== false) for (const s of [-0.18, 0.18]) { const [a, b] = at(e + s, 0.92); o.low.box(a, b, g, g + 0.0985, 0.07, 0.156, ux, uz, YELLOW); }
    } else {
      o.low.box(X, Z, g - 0.03, g + 0.12, 0.6, 0.13, ux, uz, STONE);
      if (how === 2 && o.fine !== false) { const [a, b] = at(e, 0.987); o.low.box(a, b, g + 0.045, g + 0.085, 0.4, 0.006, ux, uz, BAND, 8 | 4); }
    }
  }
  if (!coin) return;
  const [X, Z] = at(0, 2.45), g = y(X, Z);
  o.low.box(X, Z, g - 0.02, g + 0.03, 1, 0.62, ux, uz, PLATE), o.low.box(X, Z, g + 0.03, g + 0.05, 0.86, 0.4, ux, uz, YELLOW);
  if (o.fine !== false) for (const s of [-0.3, -0.1, 0.1, 0.3]) { const [a, b] = at(s, 2.45); o.low.box(a, b, g + 0.05, g + 0.0505, 0.09, 0.4, ux, uz, SOOT, 16); }
}

/** The mast: its board (one firm's, or the plain tall one), the price, 空 or 満 in lights; a yellow hoop before its foot. */
function mast(o: StreetOut, f: Frame, x: number, z: number, d: Dice) {
  const hang = hanging({ walls: o.faces }), tall = d.chance(0.35), foot = f.at(0, 0, 0)[1], [w, h, uv] = tall ? ([0.78, 2.34, signUv('V', 15)] as const) : ([1.06, 1.51, squareUv('mast')] as const), top = d.range(4.2, 4.7), y0 = top - h, lit = d.range(0.55, 1.15), seed = d.int(4000), wear = d.range(0.15, 0.8);
  o.tall.tube(x, z, foot - 0.1, foot + top, 0.075, 0.075, o.fine === false ? 8 : 12, POST), rounded(o.low, x, z, foot - 0.1, foot + 0.12, 0.42, 0.42, 1, 0, 0.03, STONE, 0.02);
  // (the case stands before the post as seen from either side: the post runs up through it)
  f.box(o.tall, 0, 0, y0 - 0.05, top + 0.05, w + 0.1, 0.24, CASE);
  for (const e of [-1, 1]) hang(f.at((-e * w) / 2, y0, e * 0.124), f.at((e * w) / 2, y0, e * 0.124), h, uv, lit, seed + e, wear);
  let under = y0 - 0.14;
  if (!tall) {
    const p = 0.57;
    f.box(o.tall, 0, 0, under - p - 0.04, under + 0.03, 1.08, 0.14, CASE);
    for (const e of [-1, 1]) hang(f.at(-e * 0.5, under - p, e * 0.074), f.at(e * 0.5, under - p, e * 0.074), p, squareUv('price'), lit * 0.8, seed + 7 + e, wear);
    under -= p + 0.13;
  }
  const full = d.chance(0.16);
  f.box(o.low, 0, 0, under - 0.35, under, 0.94, 0.16, SOOT);
  for (const e of [-1, 1]) hang(f.at(-e * 0.43, under - 0.33, e * 0.0835), f.at(e * 0.43, under - 0.33, e * 0.0835), 0.307, squareUv(full ? 'full' : 'room'), 1.6, seed + 19 + e, 0.05);
  // what it throws on the ground by night: a third of a street lamp's light, white-blue
  o.lamps.push(...f.at(0, y0, 0), 0.75, 0.06 + 0.04 * lit, y0);
  hoop(o.low, f, 0.42), o.posts.push(x, z, 0.14, 4);
}
/** a bent pipe that keeps bumpers off */
const hoop = (out: Solids, f: Frame, w: number) => {
  for (const e of [-1, 1]) pipe(out, [f.at(-w, -0.05, e * 0.34), f.at(-w, 0.58, e * 0.34), f.at(w, 0.58, e * 0.34), f.at(w, -0.05, e * 0.34)], 0.03, 7, YELLOW);
};

/** a board on two legs, for whoever wants a bay for the month */
function board(o: StreetOut, f: Frame, x: number, z: number, d: Dice) {
  const w = d.pick([1.1, 1.3, 1.6]), h = w * 0.4286, y0 = d.range(0.85, 1.25), hang = hanging({ walls: o.faces }), lean = d.range(-0.02, 0.02);
  for (const e of [-1, 1]) f.box(o.low, e * (w / 2 - 0.12), -0.03, -0.1, y0 + h + 0.03, 0.045, 0.045, POST);
  f.box(o.low, 0, 0.004, y0 - 0.02, y0 + h + 0.02, w + 0.04, 0.02, CREAM), hang(f.at(-w / 2, y0 + lean, 0.017), f.at(w / 2, y0 - lean, 0.017), h, squareUv('let'), 0, d.int(4000), d.range(0.4, 1)), o.posts.push(x, z, 0.14, 1.6);
}

/** the machine one pays at, a small roof over it, a list of prices beside it, and the mast of the yard's lamp */
function desk(o: StreetOut, f: Frame, x: number, z: number) {
  const s = o.low, p = (u: number, h: number, v: number): V3 => f.at(u, h, v), hang = hanging({ walls: o.faces });
  f.box(s, 0, 0, -0.1, 0.1, 1.3, 0.8, STONE);
  // ---- the machine: its head yellow, a screen, keys, the slots, the tray
  f.box(s, 0, -0.05, 0.1, 1.62, 0.56, 0.42, CREAM), f.box(s, 0, 0.17, 1.4, 1.58, 0.5, 0.02, YELLOW), f.box(s, -0.08, 0.166, 1.06, 1.34, 0.32, 0.012, SOOT), f.box(s, -0.08, 0.174, 1.09, 1.31, 0.27, 0.006, SCREEN, 8), f.box(s, 0.18, 0.166, 1.1, 1.32, 0.1, 0.012, SOOT);
  f.box(s, 0.18, 0.174, 1.27, 1.3, 0.07, 0.006, GO, 8), f.box(s, 0, 0.166, 0.84, 0.98, 0.44, 0.012, PLATE), f.box(s, -0.1, 0.174, 0.9, 0.915, 0.16, 0.006, SOOT, 8), f.box(s, 0.12, 0.174, 0.88, 0.94, 0.03, 0.006, SOOT, 8), f.box(s, 0, 0.17, 0.5, 0.64, 0.24, 0.03, SOOT);
  // ---- its roof on two posts, a tube under it, the prices
  for (const e of [-1, 1]) f.box(s, e * 0.56, -0.24, 0.1, 2.2, 0.05, 0.05, POST);
  f.box(o.tall, 0, 0.06, 2.2, 2.27, 1.34, 0.98, ROOF), f.box(s, 0, 0.06, 2.165, 2.2, 0.62, 0.1, TUBE, 47);
  f.box(s, 0.56, -0.2, 1.15, 1.5, 0.05, 0.03, POST), hang(p(0.32, 1.66, 0.165), p(0.84, 1.66, 0.165), 0.3, squareUv('price'), 0, 11, 0.4), f.box(s, 0.58, 0.15, 1.64, 1.98, 0.56, 0.02, CREAM), bar(s, p(0.56, 1.8, -0.22), p(0.56, 1.8, 0.14), 0.012, 0.012, 5, POST);
  o.lamps.push(...p(0, 2.1, 0.06), 0.95, 0.06, 2.1), o.posts.push(x, z, 0.42, 1.7);
  // ---- the yard's lamp: a pole behind it, a flat head that looks out over the bays
  const [X, Y, Z] = p(-0.86, 0, -0.18);
  o.tall.tube(X, Z, Y - 0.1, Y + 4.3, 0.05, 0.045, 8, POST), f.box(o.tall, -0.86, 0.06, 4.24, 4.32, 0.3, 0.5, POST), f.box(s, -0.86, 0.12, 4.232, 4.24, 0.22, 0.32, TUBE, 47);
  o.lamps.push(...p(-0.86, 4.15, 0.12), 0.9, 0.2, 4.15), o.posts.push(X, Z, 0.08, 4);
}
