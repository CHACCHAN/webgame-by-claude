/**
 * How somebody gets out of a vehicle's way. Where everybody is the worker tells (`told.ts`), the same on every machine;
 * what a vehicle does to that is this machine's own. People look a moment ahead, at the traffic as at the players: whom a
 * vehicle would come too near to goes by himself from then on (`Own`). Of the velocities he could have he takes the one
 * that costs least: how far it is from where he wants to be, how near it brings him to a vehicle and how soon, to who is
 * round him, onto the road or into a wall. So he waits at the kerb until a car has turned, steps back, runs, or goes round
 * what stands there. With nothing in his way any more he goes back to his place among the others, no faster than one makes
 * up for a moment lost. Who cannot get clear in time is gone before anything touches him (`Walkers.ts`).
 *
 * No renderer in here, and nothing is made per frame.
 */
import { KIND as GROUND } from '../format';

/** the ground the people stand on */
export interface Footing {
  /** the highest surface at a place that is not over `from` */
  surface(x: number, z: number, from: number): number;
  /** the height of the land at a place, whatever lies over it (null: not known, or an open cut) */
  land?(x: number, z: number): number | null;
  /** `KIND` of the ground at a place, −1 = not known */
  kindAt?(x: number, z: number): number;
  /** a wall, a pole, a rail is there, or closer than a shoulder is wide */
  closed?(x: number, z: number): boolean;
}
/** who may stand in somebody's way: anybody of the people */
export interface Body {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  there: number;
  own: Own | null;
}

/** m a cell of the grid the vehicles are entered in, cells a side round the eye, entries there is room for */
const CELL = 4, CELLS = 112, ROOM = 12000;
/** s people look ahead: before the traffic (it keeps to its lights and its lanes); before a player on a carriageway: the faster, the longer; before who drives where no vehicle belongs: longer, the broader it is (s a metre) */
const TIMED = 1.3, LOOK = 1.45, LOOKS = 0.025, FARTHEST = 1.9, WILD = 2.1, BROAD = 0.6;
/** m kept free beside the traffic, beside a player's vehicle, more of it with every m/s, at most; m nobody is nearer than while he is there */
const BESIDE = 0.34, KEEP = 0.42, MORE = 0.025, WIDEST = 0.95;
export const SKIN = 0.27;
/** m/s²: how somebody gets going in no hurry, and when he has to */
const EASY = 3.2, HARD = 9.5;
/** m/s over the pace of his way at which somebody makes up for what he has lost, and on a carriageway */
const CATCH = 0.6, OVER = 1.5;
/** s: a horn is minded so long; then a vehicle counts as one that comes at this speed (m/s); m from its outline within which a horn is its own */
const HORN = 2.6, COMES = 4, ITS = 1;
/** rad/s: a vehicle that stands and turns faster than this sweeps its corners round */
const SWEEPS = 0.15;
/** m of height between somebody and a vehicle's middle over which they have nothing to do with each other (a bridge) */
const STOREY = 2.6;

/** m a side of the cells the people are sorted into */
const HALL = 8;

/** eight ways to go, from straight ahead to the left (sine, cosine) */
const C = Math.SQRT1_2, WAYS = [[0, 1], [1, 0], [-1, 0], [C, C], [-C, C], [C, -C], [-C, -C], [0, -1]] as const;
/** ways past something, from where he wants to go */
const PAST = [0.42, 0.85, 1.4].flatMap((a) => [[Math.sin(a), Math.cos(a)], [-Math.sin(a), Math.cos(a)]] as const);
const SPEEDS = [0.8, 1.5], RUNS = [1.6, 2.8, 4.3];

/** a vehicle as the people see it */
export class Vehicle {
  x = 0;
  y = NaN;
  z = 0;
  heading = 0;
  sin = 0;
  cos = 1;
  halfLength = 0;
  halfWidth = 0;
  // ---- worked out from where it was: m/s over the ground (it may slide), rad/s to the left, m/s² along its way
  vx = 0;
  vz = 0;
  speed = 0;
  turn = 0;
  gain = 0;
  /** it keeps to the timetable */
  timed = false;
  /** s it has sounded its horn ago */
  quiet = 99;
  frame = -1;
  // ---- how one reckons with it: s ahead, m kept from it, its speed on the average until then (it may be braking)
  ahead = 0;
  keep = 0;
  ux = 0;
  uz = 0;
  uv = 0;
}

/** somebody who goes by himself for a while */
export class Own {
  x = 0;
  z = 0;
  y = 0;
  vx = 0;
  vz = 0;
  heading = 0;
  // ---- what he has made up his mind to: a velocity, how hard he goes about it (m/s²); s until he thinks again
  ux = 0;
  uz = 0;
  push = EASY;
  due = 0;
  /** s since he left his way, and since a vehicle was last too near to it */
  age = 0;
  calm = 0;
  /** what he minds, and whether he cannot get out of its way */
  from: Vehicle | null = null;
  lost = false;
  /** on a carriageway */
  road = false;
  /** who is round him; s until he looks again */
  readonly near: (Body | null)[] = new Array(NEAR).fill(null);
  n = 0;
  look = 0;
}
const NEAR = 6;

const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

export class Aside {
  /** the vehicles of this frame */
  readonly vehicles: Vehicle[] = [];
  private readonly known = new Map<object, Vehicle>();
  private readonly head = new Int16Array(CELLS * CELLS).fill(-1);
  /** the same for those alone that keep to no timetable */
  private readonly wild = new Int16Array(CELLS * CELLS).fill(-1);
  private readonly next = new Int16Array(ROOM);
  private readonly who = new Int16Array(ROOM);
  private entries = 0;
  private x0 = 0;
  private z0 = 0;
  private frame = 0;
  // what `pass` found: m to the vehicle where it is worst (< 0 inside), s until then
  private gap = 0;
  private when = 0;
  /** the velocities somebody thinks about, and what each costs */
  private readonly tx = new Float64Array(48);
  private readonly tz = new Float64Array(48);
  private readonly cost = new Float64Array(48);
  private readonly asked = new Uint8Array(48);
  /** the vehicles he thinks about */
  private readonly mind: Vehicle[] = [];

  constructor(private readonly ground: Footing) {}

  // ---- the vehicles
  /** a new frame begins: the grid lies round the eye */
  begin(x: number, z: number) {
    this.frame++;
    this.vehicles.length = this.entries = 0;
    this.head.fill(-1), this.wild.fill(-1);
    (this.x0 = (Math.floor(x / CELL) - CELLS / 2) * CELL), (this.z0 = (Math.floor(z / CELL) - CELLS / 2) * CELL);
  }
  /**
   * A vehicle that is there: `key` = the same object from frame to frame; the middle of its box (`y`: at any height of the
   * vehicle, NaN = on the ground there), its heading (0 = +z), its speed along that (for its first frame).
   */
  add(key: object, x: number, y: number, z: number, heading: number, speed: number, halfLength: number, halfWidth: number, timed: boolean, dt: number) {
    let v = this.known.get(key);
    const first = !v || v.frame !== this.frame - 1;
    if (!v) this.known.set(key, (v = new Vehicle()));
    if (v.frame === this.frame) return;
    if (v.sin === 0 || heading !== v.heading || first) (v.sin = Math.sin(heading)), (v.cos = Math.cos(heading));
    const dx = x - v.x, dz = z - v.z;
    if (first || dx * dx + dz * dz > 36) (v.vx = v.sin * speed), (v.vz = v.cos * speed), (v.speed = Math.abs(speed)), (v.turn = v.gain = 0), (v.quiet = first ? 99 : v.quiet);
    else if (dt > 1e-4) {
      const f = Math.min(1, dt / 0.05), was = v.speed;
      (v.vx += (dx / dt - v.vx) * f), (v.vz += (dz / dt - v.vz) * f), (v.speed = Math.sqrt(v.vx * v.vx + v.vz * v.vz));
      (v.gain += ((v.speed - was) / dt - v.gain) * Math.min(1, dt / 0.2)), (v.turn += (wrap(heading - v.heading) / dt - v.turn) * Math.min(1, dt / 0.1));
      v.quiet += dt;
    }
    (v.x = x), (v.y = y), (v.z = z), (v.heading = heading), (v.halfLength = halfLength), (v.halfWidth = halfWidth), (v.timed = timed), (v.frame = this.frame);
    // ---- how one reckons with it
    const kind = timed || !this.ground.kindAt ? GROUND.road : this.ground.kindAt(x, z);
    v.ahead = timed ? TIMED : kind !== GROUND.road && kind >= 0 ? WILD + BROAD * halfWidth : Math.min(FARTHEST, LOOK + LOOKS * v.speed);
    v.keep = timed ? BESIDE : Math.min(WIDEST, KEEP + MORE * v.speed);
    // (it slows down, or it gathers speed: how far it comes in that time)
    const T = v.ahead, far = v.gain < -0.4 && v.speed < -v.gain * T ? (v.speed * v.speed) / (-2 * v.gain) : v.speed * T + (Math.max(-9, Math.min(4, v.gain)) * T * T) / 2, f = v.speed > 0.05 ? Math.max(0, far) / (v.speed * T) : 1;
    (v.ux = v.vx * f), (v.uz = v.vz * f);
    if (v.quiet < HORN) {
      // (it wants to come through)
      const s = Math.max(COMES, v.speed * f);
      (v.ux = v.sin * s), (v.uz = v.cos * s), (v.ahead = Math.max(v.ahead, 2)), (v.keep += 0.4);
    }
    v.uv = Math.sqrt(v.ux * v.ux + v.uz * v.uz);
    const n = this.vehicles.push(v) - 1;
    // ---- the cells from which somebody could come into its way
    const m = Math.sqrt(halfLength * halfLength + halfWidth * halfWidth) + v.keep + 2.5, ex = x + v.ux * v.ahead, ez = z + v.uz * v.ahead;
    const i0 = Math.max(0, Math.floor((Math.min(x, ex) - m - this.x0) / CELL)), i1 = Math.min(CELLS - 1, Math.floor((Math.max(x, ex) + m - this.x0) / CELL)), j0 = Math.max(0, Math.floor((Math.min(z, ez) - m - this.z0) / CELL)), j1 = Math.min(CELLS - 1, Math.floor((Math.max(z, ez) + m - this.z0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (this.entries > ROOM - 2) return;
      (this.who[this.entries] = n), (this.next[this.entries] = this.head[j * CELLS + i]), (this.head[j * CELLS + i] = this.entries++);
      if (!timed) (this.who[this.entries] = n), (this.next[this.entries] = this.wild[j * CELLS + i]), (this.wild[j * CELLS + i] = this.entries++);
    }
  }
  /** all of them have been said */
  end() {
    if (this.known.size > this.vehicles.length) for (const [k, v] of this.known) if (v.frame !== this.frame) this.known.delete(k);
  }
  /** a horn is sounded at a place: the vehicle there is the one that is meant (of a train the place is its leading bogie, 7 m before that car's middle) */
  horn(x: number, z: number) {
    for (const v of this.known.values()) {
      const rx = x - v.x, rz = z - v.z;
      if (Math.abs(rx * v.sin + rz * v.cos) < v.halfLength + ITS && Math.abs(rx * v.cos - rz * v.sin) < v.halfWidth + ITS) v.quiet = 0;
    }
  }
  clear() {
    this.known.clear();
    this.vehicles.length = 0;
  }

  /** the first entry of a place's cell in the grid: −1 = no vehicle has anything to do with it */
  at(x: number, z: number, of = this.head) {
    const i = (x - this.x0) * (1 / CELL), j = (z - this.z0) * (1 / CELL);
    return i >= 0 && j >= 0 && i < CELLS && j < CELLS ? of[(j | 0) * CELLS + (i | 0)] : -1;
  }

  /**
   * How near somebody who goes on from (x, z) at (ux, uz) comes to a vehicle within `ahead` s, if it goes on as it does:
   * `gap` (m, < 0 inside it) and `when` (s) of the worst moment: the nearest one, of those under `keep` the soonest counts
   * most.
   */
  private pass(v: Vehicle, x: number, z: number, ux: number, uz: number, ahead: number, vx: number, vz: number, speed: number, keep = v.keep) {
    const rx = x - v.x, rz = z - v.z, along = rx * v.sin + rz * v.cos, across = rx * v.cos - rz * v.sin, gx = ux - vx, gz = uz - vz, da = gx * v.sin + gz * v.cos, dc = gx * v.cos - gz * v.sin, L = v.halfLength, W = v.halfWidth;
    let t = 0, step = ahead / 3.5, n = 4;
    this.gap = 1e9;
    // (it goes by on that side: most of who is near a road)
    if (v.turn < 0.04 && v.turn > -0.04 && (across > 0 ? across + (dc < 0 ? dc * ahead : 0) : (dc > 0 ? -dc * ahead : 0) - across) > W + keep) return;
    if (da > 0.7 || da < -0.7) {
      const s = da < 0 ? L : -L, enter = (s - along) / da, leave = (-s - along) / da;
      if (leave < 0 || enter > ahead) return;
      (t = enter > 0 ? enter : 0), (step = ((leave < ahead ? leave : ahead) - t) / 3);
    }
    let worst = -1e9;
    // (one that stands turns too: a tank, on the spot)
    const turns = (speed > 0.5 && (v.turn > 0.04 || v.turn < -0.04)) || v.turn > SWEEPS || v.turn < -SWEEPS ? v.turn : 0;
    for (; n > 0; n--, t += step) {
      let a = along + da * t, c = across + dc * t;
      if (turns) {
        // its frame turns with it, and its way bends to that side
        const h = Math.max(-1.2, Math.min(1.2, turns * t)), s = h * (1 - (h * h) / 6), k = 1 - (h * h) / 2;
        c -= 0.5 * speed * h * t;
        const b = a * k + c * s;
        (c = c * k - a * s), (a = b);
      }
      const p = (c < 0 ? -c : c) - W, q = (a < 0 ? -a : a) - L, d = p > 0 ? (q > 0 ? Math.sqrt(p * p + q * q) : p) : p > q ? p : q, bad = d < keep ? (keep - d + 0.15) / (t + 0.3) : -d;
      if (bad > worst) (worst = bad), (this.gap = d), (this.when = t);
    }
  }
  private static apart(v: Vehicle, y: number) {
    const d = v.y - y;
    return d > STOREY || d < -STOREY;
  }

  /** whether somebody on his way at (x, z), at that velocity, will have to mind a vehicle; `every`: also the traffic on time */
  threatened(x: number, y: number, z: number, vx: number, vz: number, every: boolean) {
    for (let e = this.at(x, z, every ? this.head : this.wild); e >= 0; e = this.next[e]) {
      const v = this.vehicles[this.who[e]];
      if (Aside.apart(v, y)) continue;
      this.pass(v, x, z, vx, vz, v.ahead, v.ux, v.uz, v.uv);
      if (this.gap < v.keep * 0.8) return true;
    }
    return false;
  }

  /** m from a place to the nearest vehicle (< 0 inside); which: `nearest` */
  distance(entry: number, x: number, y: number, z: number) {
    let best = 1e9;
    for (let e = entry; e >= 0; e = this.next[e]) {
      const v = this.vehicles[this.who[e]];
      if (Aside.apart(v, y)) continue;
      const rx = x - v.x, rz = z - v.z, p = Math.abs(rx * v.cos - rz * v.sin) - v.halfWidth, q = Math.abs(rx * v.sin + rz * v.cos) - v.halfLength, d = p > 0 ? (q > 0 ? Math.sqrt(p * p + q * q) : p) : p > q ? p : q;
      if (d < best) (best = d), (this.nearest = v);
    }
    return best;
  }
  nearest: Vehicle | null = null;
  /** s until what `threatened` found */
  get soon() {
    return this.when;
  }

  /**
   * Whether a vehicle reaches somebody within the next `soon` s whatever he does now: he has the velocity he has, and what
   * he can change of it until then.
   */
  caught(o: Own, soon: number, y: number) {
    const dx = o.ux - o.vx, dz = o.uz - o.vz, l = Math.sqrt(dx * dx + dz * dz), f = l > 0 ? Math.min(l, o.push * soon * 0.5) / l : 0, ux = o.vx + dx * f, uz = o.vz + dz * f;
    for (let e = this.at(o.x, o.z); e >= 0; e = this.next[e]) {
      const v = this.vehicles[this.who[e]];
      if (Aside.apart(v, y)) continue;
      this.pass(v, o.x, o.z, ux, uz, soon, v.vx, v.vz, v.speed, SKIN + 0.13);
      // (a wheel may be turned a little more in that time)
      if (this.gap < SKIN + (v.timed ? 0.03 : 0.06 + 0.25 * this.when) && (v.speed > 1 || this.gap < SKIN)) return true;
    }
    return false;
  }

  // ---- somebody who has to
  /** Everybody by where he is, now and then: for `lookRound` (the cells repeat every 512 m). */
  sort(all: readonly Body[]) {
    const { folk, after } = this, n = Math.min(all.length, after.length);
    folk.fill(-1);
    for (let i = 0; i < n; i++) {
      const c = ((Math.floor(all[i].z / HALL) & 63) << 6) | (Math.floor(all[i].x / HALL) & 63);
      (after[i] = folk[c]), (folk[c] = i);
    }
  }
  private readonly folk = new Int16Array(4096).fill(-1);
  private readonly after = new Int16Array(4096);

  /** Who is near him (`all`: everybody, as they were sorted), so that he does not walk into anybody. */
  lookRound(o: Own, self: Body, all: readonly Body[]) {
    let n = 0, worst = 0, at = 0;
    const { near } = o, d2 = this.d2, i0 = Math.floor((o.x - 3) / HALL), i1 = Math.floor((o.x + 3) / HALL), j0 = Math.floor((o.z - 3) / HALL), j1 = Math.floor((o.z + 3) / HALL);
    for (let j = j0; j <= j1; j++) for (let h = i0; h <= i1; h++) for (let i = this.folk[((j & 63) << 6) | (h & 63)]; i >= 0; i = this.after[i]) {
      if (i >= all.length) continue;
      const b = all[i], dx = b.x - o.x, dz = b.z - o.z;
      if (dx > 2.6 || dx < -2.6 || dz > 2.6 || dz < -2.6 || b === self || b.there < 0.1) continue;
      const d = dx * dx + dz * dz;
      if (n < NEAR) {
        if (d > worst || !n) (worst = d), (at = n);
        (d2[n] = d), (near[n++] = b);
      } else if (d < worst) {
        (d2[at] = d), (near[at] = b), (worst = 0);
        for (let k = 0; k < NEAR; k++) if (d2[k] > worst) (worst = d2[k]), (at = k);
      }
    }
    o.n = n;
  }
  private readonly d2 = new Float64Array(NEAR);

  /** what going at (ux, uz) costs him, without the ground: how far it is from (dx, dz), what he would run into and how soon */
  private price(o: Own, ux: number, uz: number, dx: number, dz: number) {
    const cx = ux - o.vx, cz = uz - o.vz, change = Math.sqrt(cx * cx + cz * cz), fast = Math.sqrt(ux * ux + uz * uz);
    let cost = Math.sqrt((ux - dx) * (ux - dx) + (uz - dz) * (uz - dz)) + 0.35 * change + (fast > 2.2 ? 0.25 * (fast - 2.2) : 0);
    // (it takes him a moment to get there)
    const lag = change / (2 * HARD), x = o.x - cx * lag, z = o.z - cz * lag;
    for (const v of this.mind) {
      this.pass(v, x, z, ux, uz, v.ahead, v.ux, v.uz, v.uv);
      if (this.gap < v.keep) cost += (5 * (v.keep - this.gap + 0.15) + (this.gap < SKIN + 0.08 ? 9 : 0)) / (this.when + 0.3);
    }
    for (let k = 0; k < o.n; k++) {
      const b = o.near[k]!, rx = b.x - o.x, rz = b.z - o.z, qx = b.vx - ux, qz = b.vz - uz, q = qx * qx + qz * qz, t = q > 1e-4 ? Math.max(0, Math.min(1, -(rx * qx + rz * qz) / q)) : 0, ax = rx + qx * t, az = rz + qz * t, d = ax * ax + az * az;
      if (d < 0.27) cost += (4 * (0.52 - Math.sqrt(d))) / (t + 0.35);
    }
    return cost;
  }
  /** what the ground says to that (1e3: he cannot go there) */
  private footing(o: Own, ux: number, uz: number, home: boolean, danger: boolean, y: number) {
    const g = this.ground, l = Math.sqrt(ux * ux + uz * uz);
    if (l < 0.05) return 0;
    const far = Math.min(2.2, l * 0.7) + 0.25, n = Math.ceil(far / 0.4);
    let shut = g.closed ? g.closed(o.x, o.z) : false, cost = 0;
    for (let k = 1; k <= n; k++) {
      const s = ((far * k) / n) / l, x = o.x + ux * s, z = o.z + uz * s, here = g.closed ? g.closed(x, z) : false;
      // (who stands close to a wall may go away from it)
      if (here && !shut) return 1e3;
      if (!here) shut = false;
      const kind = g.kindAt ? g.kindAt(x, z) : GROUND.pavement;
      if (kind === GROUND.water || kind === GROUND.void || kind === GROUND.ballast || kind === GROUND.air) return 1e3;
      // (onto a carriageway only who has to)
      if (kind === GROUND.road && !o.road && !home) cost = Math.max(cost, danger ? 0.7 : 2.6);
      else if (kind === GROUND.green || kind === GROUND.wood) cost = Math.max(cost, 1.2);
    }
    // (a wall's edge, a flight of steps)
    const up = g.surface(o.x + (ux / l) * far, o.z + (uz / l) * far, y + 0.9) - y;
    return shut || up > 0.75 || up < -0.75 ? 1e3 : cost;
  }

  /**
   * He makes up his mind. (sx, sz): where he ought to be by now, (wx, wz): how fast that place goes on; `y`: his height.
   */
  think(o: Own, sx: number, sz: number, wx: number, wz: number, y: number) {
    const g = this.ground, { mind, tx, tz, cost } = this;
    o.road = g.kindAt ? g.kindAt(o.x, o.z) === GROUND.road : false;
    let home = g.kindAt ? g.kindAt(sx, sz) === GROUND.road : false;
    // ---- what is there to mind: from where he is, and from where he ought to be
    mind.length = 0;
    for (let e = this.at(o.x, o.z); e >= 0 && mind.length < 6; e = this.next[e]) {
      const v = this.vehicles[this.who[e]];
      if (!Aside.apart(v, y)) mind.push(v);
    }
    // ---- where he wants to go: after his place, a moment on; if something stands there, to the side of it
    let gx = sx + wx * 0.9, gz = sz + wz * 0.9, blocked: Vehicle | null = null;
    for (const v of mind) if (v.uv < 1.2) {
      const m = v.keep + 0.12, rx = gx - v.x, rz = gz - v.z, a = rx * v.sin + rz * v.cos, c = rx * v.cos - rz * v.sin, p = v.halfWidth + m - Math.abs(c), q = v.halfLength + m - Math.abs(a);
      if (p > 0 && q > 0) {
        const out = p < q ? p * Math.sign(c || 1) : 0, on = p < q ? 0 : q * Math.sign(a || 1);
        (gx += v.cos * out + v.sin * on), (gz += -v.sin * out + v.cos * on), (blocked = v);
      }
    }
    const ex = gx - o.x, ez = gz - o.z;
    let dx: number, dz: number;
    const fx = sx - o.x, fz = sz - o.z, f = Math.sqrt(fx * fx + fz * fz), W = Math.sqrt(wx * wx + wz * wz);
    if (blocked) {
      const l = Math.sqrt(ex * ex + ez * ez), s = Math.min(Math.max(1.3, W), l / 0.6) / (l || 1);
      (dx = ex * s), (dz = ez * s);
    } else {
      const s = Math.min(1 / 0.9, (o.road ? OVER : CATCH) / (f || 1));
      (dx = wx + fx * s), (dz = wz + fz * s);
    }
    // ---- something stands between him and there: round the corner of it that is the shorter way
    for (const v of mind) if (v.uv < 1.2 && this.between(v, o.x, o.z, gx, gz)) {
      const m = v.keep + 0.16, l = Math.sqrt(ex * ex + ez * ez) || 1;
      let left = -1e9, right = 1e9, lx = 0, lz = 0, qx = 0, qz = 0;
      for (let k = 0; k < 4; k++) {
        const a = (k & 1 ? 1 : -1) * (v.halfLength + m), c = (k & 2 ? 1 : -1) * (v.halfWidth + m), x = v.x + v.sin * a + v.cos * c - o.x, z = v.z + v.cos * a - v.sin * c - o.z, d = Math.sqrt(x * x + z * z) || 1, side = (x * ez - z * ex) / (d * l), way = side >= 0 ? 1 - (x * ex + z * ez) / (d * l) : (x * ex + z * ez) / (d * l) - 1;
        if (way > left) (left = way), (lx = x), (lz = z);
        if (way < right) (right = way), (qx = x), (qz = z);
      }
      const far = (x: number, z: number) => Math.sqrt(x * x + z * z) + Math.sqrt((ex - x) * (ex - x) + (ez - z) * (ez - z)), shut = (x: number, z: number) => (g.closed?.(o.x + x, o.z + z) ? 40 : 0) + (g.kindAt && !o.road && g.kindAt(o.x + x, o.z + z) === GROUND.road ? 3 : 0);
      const isLeft = far(lx, lz) + shut(lx, lz) < far(qx, qz) + shut(qx, qz), x = isLeft ? lx : qx, z = isLeft ? lz : qz, d = Math.sqrt(x * x + z * z) || 1, s = Math.max(1.3, W + 0.2) / d;
      (dx = x * s), (dz = z * s);
      // (there is no other way: over the road, if nothing comes)
      home ||= g.kindAt !== undefined && g.kindAt(o.x + x, o.z + z) === GROUND.road;
      break;
    }
    // ---- his wish, if there is nothing against it
    let n = 0;
    const put = (x: number, z: number) => ((tx[n] = x), (tz[n] = z), (cost[n++] = this.price(o, x, z, dx, dz)));
    put(dx, dz);
    const free = Math.sqrt((dx - o.vx) * (dx - o.vx) + (dz - o.vz) * (dz - o.vz)) * 0.35 + 0.02;
    let danger = false;
    if (cost[0] > free || this.footing(o, dx, dz, home, false, y) > 0) {
      put(0, 0), put(o.ux, o.uz);
      (cost[2] -= 0.25);
      // (whether it is urgent: as he goes now he would be too near before long)
      let worst: Vehicle | null = null, soon = 9;
      for (const v of mind) {
        this.pass(v, o.x, o.z, o.vx, o.vz, v.ahead, v.ux, v.uz, v.uv);
        if (this.gap < v.keep && this.when < soon) (soon = this.when), (worst = v);
      }
      danger = worst !== null && worst.uv > 0.5;
      const D = Math.sqrt(dx * dx + dz * dz);
      if (D > 0.3) for (const [s, c] of PAST) put(dx * c + dz * s, dz * c - dx * s);
      const v = worst ?? mind[0], sin = v ? v.sin : D > 0.3 ? dx / D : 0, cos = v ? v.cos : D > 0.3 ? dz / D : 1;
      for (const speed of danger ? RUNS : SPEEDS) for (const [s, c] of WAYS) put((sin * c + cos * s) * speed, (cos * c - sin * s) * speed);
    }
    // ---- the cheapest the ground allows
    let best = 0;
    const { asked } = this;
    asked.fill(0);
    for (;;) {
      best = 0;
      for (let i = 1; i < n; i++) if (cost[i] < cost[best]) best = i;
      // (what has been asked for already, or needs no ground)
      if (asked[best] || cost[best] > 900) break;
      (asked[best] = 1), (cost[best] += this.footing(o, tx[best], tz[best], home, danger, y));
    }
    if (cost[best] > 900) (o.ux = 0), (o.uz = 0);
    else (o.ux = tx[best]), (o.uz = tz[best]);
    o.push = danger ? HARD : EASY;
    o.due = danger ? 0.1 : mind.length ? 0.16 : 0.24;
    o.from = null;
    for (const v of mind) if (!o.from || Aside.off(v, o) < Aside.off(o.from, o)) o.from = v;
    if (danger) o.calm = 0;
  }
  private static off(v: Vehicle, o: Own) {
    return (v.x - o.x) * (v.x - o.x) + (v.z - o.z) * (v.z - o.z);
  }
  /** whether the way from one place to another goes through a vehicle, or closer by than one keeps from it */
  private between(v: Vehicle, ax: number, az: number, bx: number, bz: number) {
    const m = v.keep * 0.9, px = ax - v.x, pz = az - v.z, a = px * v.sin + pz * v.cos, c = px * v.cos - pz * v.sin, qx = bx - ax, qz = bz - az, da = qx * v.sin + qz * v.cos, dc = qx * v.cos - qz * v.sin, L = v.halfLength + m, W = v.halfWidth + m;
    let t0 = 0, t1 = 1;
    if (Math.abs(da) < 1e-6) {
      if (Math.abs(a) >= L) return false;
    } else {
      const s = (-L - a) / da, e = (L - a) / da;
      (t0 = Math.max(t0, Math.min(s, e))), (t1 = Math.min(t1, Math.max(s, e)));
    }
    if (Math.abs(dc) < 1e-6) {
      if (Math.abs(c) >= W) return false;
    } else {
      const s = (-W - c) / dc, e = (W - c) / dc;
      (t0 = Math.max(t0, Math.min(s, e))), (t1 = Math.min(t1, Math.max(s, e)));
    }
    return t1 - t0 > 1e-3;
  }

  /** On by `dt` s: towards what he has made up his mind to, and never into what stands or creeps there. */
  go(o: Own, dt: number, y: number) {
    const cx = o.ux - o.vx, cz = o.uz - o.vz, l = Math.sqrt(cx * cx + cz * cz), f = l > o.push * dt ? (o.push * dt) / l : 1;
    (o.vx += cx * f), (o.vz += cz * f), (o.x += o.vx * dt), (o.z += o.vz * dt);
    const entry = this.at(o.x, o.z);
    if (entry < 0) return;
    const d = this.distance(entry, o.x, y, o.z);
    if (d < SKIN && this.nearest && this.nearest.speed < 2.5) {
      // (pushed out of a side, as far as one steps back in that time)
      const v = this.nearest, rx = o.x - v.x, rz = o.z - v.z, a = rx * v.sin + rz * v.cos, c = rx * v.cos - rz * v.sin, p = Math.abs(c) - v.halfWidth, q = Math.abs(a) - v.halfLength, s = Math.min(SKIN + 0.01 - d, 3.5 * dt);
      if (p > q) (o.x += v.cos * Math.sign(c || 1) * s), (o.z -= v.sin * Math.sign(c || 1) * s);
      else (o.x += v.sin * Math.sign(a || 1) * s), (o.z += v.cos * Math.sign(a || 1) * s);
    }
  }
}
