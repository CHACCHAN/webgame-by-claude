// TP05. This corner opens on two streets, with a square post near its
// lip, and a separate windowless screen beside the subway entrance.
import { LEVEL, PROP, STAIRS, type Building, type Prop, type Tile } from './format';
import type { HouseOut, pack565 } from './houses';
import { KEIO_POST, keioScreen } from './keioPlan';
import { K } from './keioRooms';
import { door, hall, hotelPlane } from './keioHall';
import { panel } from './keioEnds';
import { paint, STUFF } from './mesh';
import { Plane } from './shops';
import { Assembly, slab } from './tochoStone';

const CEILING = 44.76;
const LED = paint('#f0debb', STUFF.tube);

export function southCorner(a: Assembly, f: Plane, east: boolean, h: number) {
  const s = a.out.solids;
  const end = east ? 7.05 : f.L;
  if (east) hall(a, new Plane(f.ax, f.az, f.x(end), f.z(end), 0, f.L - end), h, 2029);
  panel(a, f, 0, end, CEILING, h, 1.55, 6.4);
  f.box(s, 0, end, CEILING - .11, CEILING + .16, 0, .14, K.cast);
  f.box(s, 0, end, h - .31, h, 0, .14, K.cast);
  // Slit in each cheek of the corner.
  const u = east ? .36 : end - .36;
  slab(a.out, f, u - .31, u + .31, CEILING + .63, h - .72, K.glass, .056);
  if (a.near) {
    for (const x of [u - .32, u + .32]) f.box(s, x - .031, x + .031, CEILING + .62, h - .69, 0, .12, K.cast);
    f.box(s, u - .34, u + .34, CEILING + .56, CEILING + .65, 0, .2, K.sill);
    slab(a.out, f, 0, end, CEILING + .16, CEILING + .21, K.frame, .031);
  }
}

/** The plan at street level is shared with the walkers. Leave the
 * sloping pavement below the column alone so tyres and feet meet it. */
export function portico(a: Assembly, P: number[]) {
  const o = a.out, s = o.solids;
  const end = hotelPlane(P, 32), f = new Plane(end.ax, end.az, 42.99, 144.02, 0, Math.hypot(end.ax - 42.99, end.az - 144.02));
  // Cover the exact outline, including the few mm by which the walls
  // differ from a square on the tower axis. Face downwards.
  s.quad(f.p(0, CEILING, 0), [P[38], CEILING, P[39]], [P[36], CEILING, P[37]], [P[34], CEILING, P[35]], K.cast);
  for (const i of [34, 36]) {
    const rear = hotelPlane(P, i);
    panel(a, rear, 0, rear.L, 35.2, CEILING, 1.65, 4.7);
    if (i === 34) door(a, rear, .73, rear.L - 1.46, 39.23, 43.51, 3588);
    else {
      rear.box(s, .61, rear.L - .61, 38.94, 39.64, 0, .096, K.sill, 27);
      a.pane(rear, .61, rear.L - .61, 39.64, 43.51, 5, 3629, .085, '#354546');
    }
    rear.box(s, 0, rear.L, CEILING - .42, CEILING - .1, 0, .72, K.flank);
  }
  const post = KEIO_POST.map(t => t / 100);
  for (let i = 0; i < post.length; i += 2) {
    const g = hotelPlane(post, i);
    slab(o, g, 0, g.L, 35.2, 39.72, K.sill);
    slab(o, g, 0, g.L, 39.72, CEILING, K.china);
    if (a.near) {
      g.box(s, -.025, g.L + .025, 39.72, 39.81, 0, .057, K.frame);
      g.box(s, -.044, g.L + .044, CEILING - .26, CEILING, 0, .058, K.cast);
      o.stops.push(g.ax, g.az, g.bx, g.bz, 35.2, CEILING);
    }
  }
  if (!a.near) return;
  for (let j = 0; j < 8; j++) {
    const d = -.64 - j * .9;
    f.box(s, .07, 7.04, CEILING - .05, CEILING, d - .022, d + .022, K.sill, 44);
  }
  for (const u of [2.29, 5.43]) for (const d of [-2.01, -5.29]) {
    f.box(s, u - .34, u + .34, CEILING - .094, CEILING, d - .23, d + .23, K.frame, 47);
    f.box(o.low, u - .29, u + .29, CEILING - .11, CEILING - .09, d - .19, d + .19, LED, 32);
  }
}

export function addKeioScreen(o: HouseOut, b: Building, P: number[], near: boolean, code: typeof pack565) {
  const a = new Assembly(o, near, code, -1408, 1152);
  const lo = b.base / 10 - 1.2, h = (b.base + b.height) / 10;
  a.roof([0, 2, 4, 6].map(i => [P[i], h, P[i + 1]]), K.top);
  for (let i = 0; i < P.length; i += 2) {
    const f = hotelPlane(P, i);
    panel(a, f, 0, f.L, lo, h, 1.37, 1.76);
    f.box(o.solids, 0, f.L, h - .22, h + .055, -.094, .072, K.lip);
    if (near) o.stops.push(f.ax, f.az, f.bx, f.bz, lo, h);
  }
}

// The stair on the south pavement starts at 39.33 m. Behind it the
// pavement falls to 38.27 m. Carry only the two sides and the back
// down to the slope. This keeps the mouth open where people enter.
export function keioStairFoot(o: HouseOut, tile: Tile, p: Prop, y: number, over: (x: number, z: number) => number) {
  if (o.corner?.[0] !== -1408 || o.corner[1] !== 1152 || !o.street ||
      p.level !== LEVEL.ground || p.t !== PROP.subway || p.p !== 0 || p.x !== 3917 || p.z !== 1934 ||
      p.a !== 8 || !tile.buildings.some(keioScreen)) return;
  const a = p.a * Math.PI / 128, s = Math.sin(a), c = Math.cos(a), L = STAIRS.long, half = STAIRS.wide / 2;
  const x = (r: number, f: number) => p.x / 100 + c * r + s * f;
  const z = (r: number, f: number) => p.z / 100 - s * r + c * f;
  const finish = paint('#a8a294', STUFF.tile), tall = o.street.tall;
  const wall = (u: number, v: number, w: number, t: number) => {
    const r = (u + w) / 2, f = (v + t) / 2;
    const width = Math.abs(u - w) || .18, depth = Math.abs(v - t) || .18;
    let low = y;
    const steps = Math.ceil(Math.max(width, depth) / .4);
    for (let i = 0; i <= steps; i++) {
      const right = u + (w - u) * i / steps, along = v + (t - v) * i / steps;
      low = Math.min(low, over(x(right, along), z(right, along)));
    }
    // A small overlap beneath the pavement accommodates its crossfall
    // and the triangles of the ground between the measured samples.
    const base = low - .22;
    tall.box(x(r, f), z(r, f), base, y, width, depth, c, -s, finish, 15);
    if (u === w) tall.box(x(r, f), z(r, f), y, y + .98, width, depth, c, -s, finish, 4);
    o.stops.push(x(u, v), z(u, v), x(w, t), z(w, t), base, y + .98);
  };
  wall(half, 0, half, L);
  wall(half, L, -half, L);
  wall(-half, L, -half, 0);
}
