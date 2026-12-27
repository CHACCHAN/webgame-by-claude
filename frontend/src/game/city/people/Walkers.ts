/**
 * The people near the player from one frame to the next: between two of the half seconds the worker tells of
 * (`told.ts`), on the ground that is drawn, out of the way of vehicles (`aside.ts`). Whom the worker tells of and where is
 * the same on every machine; how somebody gives way to a vehicle is this machine's own, and he comes back to his way
 * afterwards. Who cannot get clear is taken out of the picture before anything touches him, and is on his way again later,
 * where nobody sees him come. No renderer in here.
 *
 * There may be sixteen hundred of them: what a half second needs of sines and heights is worked out once, for some in every
 * frame ahead of time; a frame only follows a curve. Time is the shared clock's: while that stands (the photo mode)
 * nobody moves.
 */
import { roll } from '../traffic/timetable';
import { Aside, Own, SKIN, type Body, type Footing } from './aside';
import type { Person } from './gait';
import { lookOf } from './looks';
import { Round, type Way } from './round';
import { DECK, FIELD, FIELDS, MODE, TICKS, type Tick } from './told';

export type { Footing } from './aside';

/** half seconds that are kept of somebody: what is told ahead, and a little of what was; numbers each has: what is told, his height there, how far he goes round something (x, z) */
const RING = 16, STEP = FIELDS + 3, HEIGHT = FIELDS, ROUND = FIELDS + 1;
/** m from the eye up to which people go round what stands loosely about */
const ROUNDS = 90;
/** m over the last height of somebody that his next one can lie; a bridge is looked for from far above */
const CLIMB = 1.2, OVER = 60;
/** m over the land up to which the ground of somebody lies who does not walk on a bridge (kerbs, steps: less than any bridge's height) */
const LAND = 0.5;
/** m from the eye beyond which who is not in the picture is moved in every fourth frame only; frames over which the next half second is prepared */
const APART = 25, TURNS = 24;
/** a second: how fast somebody comes into the picture who is there from one moment to the next (told of late, a jump, another hour), or is back in it */
const COMES = 1.6;
/** who can go by himself at a time */
const POOL = 320;
/** s before a vehicle would touch somebody that he begins to go out of the picture; s that takes; s until he may be back, m from the eye where he then may be seen to come */
const SOON = 0.3, VANISH = 0.2, LATER = 4, UNSEEN = 48;
/** m from his place, s by himself after which somebody does not find his way back any more */
const ASTRAY = 15, LONG = 50;
/** m: who hears a horn */
const HEARD = 27;

// a half second of somebody: the curves of x and z (4 numbers each, from the constant on), then two numbers each (at its beginning, how much is added by its end), what he does in its halves, 1 or −1: along his heading or backwards
const X = 0, Z = 4, Y = 8, HEAD = 10, FACE = 12, THERE = 14, DOES = 16, SIGN = 18, PIECE = 19;

const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

class Walker implements Person, Body {
  x = 0;
  y = NaN;
  z = 0;
  heading = 0;
  speed = 0;
  mode = 0;
  head = 0;
  there = 0;
  /** m he is under the ground at most in this half second */
  sunk = 0;
  far = 1e9;
  drawn: object | null = null;
  drawnAt: number | undefined = undefined;
  readonly look: number;
  /** m/s over the ground */
  vx = 0;
  vz = 0;
  /** while he goes by himself */
  own: Own | null = null;
  /** he has to leave the picture, or has left it; how much of him that leaves (0 … 1), and since when */
  gone = false;
  out = 1;
  since = 0;
  /** what he turns his head to (x, z), from when until when, and how far he does (rad) */
  hx = 0;
  hz = 0;
  from = 0;
  until = -1;
  glance = 0;
  /** the last half second that was told of him */
  last = -1;
  /** the half second he is in, and the next one if that is worked out already (−1 = not); which of his two pieces is the first of these (0, 1) */
  k = -1;
  l = -1;
  side = 0;
  /** the frame he was drawn in when he was looked at last */
  mark: number | undefined = undefined;
  /** `slot`: his place in the tables below */
  constructor(readonly id: number, readonly kind: number, readonly slot: number) {
    this.look = lookOf(id, kind);
  }
}

/** The numbers of all of them side by side: what is told (by half seconds, and which each is of: more than 32 bits hold), and two pieces each. */
class Tables {
  told = new Float32Array(0);
  when = new Float64Array(0);
  pieces = new Float64Array(0);
  private readonly empty: number[] = [];
  private size = 0;
  take(): number {
    if (!this.empty.length) {
      const n = Math.max(1024, Math.ceil(this.size * 1.5)), { told, when, pieces } = this;
      (this.told = new Float32Array(n * RING * STEP)).set(told), (this.when = new Float64Array(n * RING)).set(when), (this.pieces = new Float64Array(n * 2 * PIECE)).set(pieces);
      for (let s = n - 1; s >= this.size; s--) this.empty.push(s);
      this.size = n;
    }
    const s = this.empty.pop()!;
    this.when.fill(-1, s * RING, (s + 1) * RING);
    return s;
  }
  give(slot: number) {
    this.empty.push(slot);
  }
}

export class Walkers {
  /** everybody the worker tells of, near and far (`there` 0: he is not to be seen now) */
  readonly shown: Walker[] = [];
  /** the share of the people a machine shows (some of the same ones) */
  share = 1;
  /** the last half second that was told */
  told = -1;
  /** nobody looks yet (a loading screen is up): who is told of is there at once, else he comes in gently */
  unseen = false;
  /** the vehicles they mind: say all of them in every frame before `update` (`begin`, `add`, `end`) */
  readonly aside: Aside;
  /** live numbers for a probe: who goes by himself now, who is out of the picture */
  readonly count = { aside: 0, gone: 0 };
  private readonly all = new Map<number, Walker>();
  private readonly tables = new Tables();
  private readonly free: Own[] = Array.from({ length: POOL }, () => new Own());
  /** s this has gone on for (it stands while the shared clock stands) */
  private time = 0;
  private turn = 0;
  private ready = 0;
  /** what stands loosely in the streets, for whom his way leads through it */
  readonly round: Round;
  /** whose half second `way` tells of */
  private whose = 0;
  private at = 0;

  constructor(private readonly ground: Footing) {
    this.aside = new Aside(ground);
    this.round = new Round(ground);
  }

  /** what the worker says of a half second (they come in order; one that is told again counts) */
  feed({ t, ids, data }: Tick) {
    this.told = Math.max(this.told, t);
    const k = t % RING;
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      let w = this.all.get(id);
      if (!w) {
        // (who goes together stays together: the four numbers of a party are one draw)
        if (this.share < 1 && roll(id - (id % 4), 0x5a, 0x71) >= this.share) continue;
        this.all.set(id, (w = new Walker(id, data[i * FIELDS + FIELD.kind], this.tables.take())));
        if (!this.unseen) w.out = 0;
        this.shown.push(w);
      }
      const { told, when } = this.tables, r = w.slot * RING + k, o = r * STEP;
      for (let j = 0, q = i * FIELDS; j < FIELDS; j++) told[o + j] = data[q + j];
      (told[o + HEIGHT] = NaN), (when[r] = t), (w.last = Math.max(w.last, t));
      if (w.k === t || w.k === t - 1) w.k = -1;
      if (w.l === t || w.l === t - 1) w.l = -1;
    }
  }
  /** the player is somewhere else at once */
  clear() {
    for (const w of this.shown) {
      if (w.own) this.release(w);
      this.tables.give(w.slot);
    }
    this.all.clear();
    this.shown.length = 0;
    this.told = -1;
    this.aside.clear();
  }

  /** a horn is sounded at a place: who is near turns his head to it, who stands before that vehicle clears the way */
  horn(x: number, z: number) {
    this.aside.horn(x, z);
    for (const w of this.shown) {
      const dx = w.x - x, dz = w.z - z, d = dx * dx + dz * dz;
      if (d > HEARD * HEARD || roll(w.id, 0x4e, 0x71) > (w.mode === MODE.phone || w.mode === MODE.talk ? 0.6 : 0.85)) continue;
      const late = 0.08 + 0.35 * roll(w.id, 0x4f, 0x71);
      (w.hx = x), (w.hz = z), (w.from = this.time + late), (w.until = this.time + late + 0.8 + 1.4 * roll(w.id, 0x50, 0x71));
    }
  }

  /** `now`: s of the clock everybody shares; `to`: the way the eye looks (who comes back does so behind it) */
  update(now: number, dt: number, eye: { x: number; y: number; z: number }, to?: { x: number; z: number }) {
    const { shown, aside, count } = this, u = now * TICKS, k = Math.floor(u), f = u - k, turn = this.turn++;
    this.time += dt;
    count.aside = count.gone = 0;
    if ((turn & 7) === 0) aside.sort(shown);
    for (let n = Math.ceil(shown.length / TURNS); n > 0; n--) {
      const w = shown[this.ready++ % shown.length], { when } = this.tables, s = w.slot * RING;
      if (w.l !== k + 1 && when[s + ((k + 1) % RING)] === k + 1 && when[s + ((k + 2) % RING)] === k + 2) this.piece(w, k + 1, 1 - w.side), (w.l = k + 1);
    }
    for (let i = shown.length - 1; i >= 0; i--) {
      const w = shown[i], seldom = w.drawnAt === w.mark && w.own === null && w.far > APART;
      w.mark = w.drawnAt;
      if (w.k === k && seldom && ((i + turn) & 3) !== 0) continue;
      // ---- his half second
      let known = true;
      if (w.k !== k) {
        if (w.l === k) (w.side = 1 - w.side), (w.k = k), (w.l = -1);
        else if (this.piece(w, k, w.side)) w.k = k;
        else known = false;
      }
      if (!known) {
        // nothing is told of him: he has gone in somewhere, or he comes later
        if (w.own) this.vanish(w);
        else {
          w.there = 0;
          if (w.last < k - 2) this.drop(i);
          continue;
        }
      }
      const c = this.tables.pieces, p = (w.slot * 2 + w.side) * PIECE;
      let x = w.x, z = w.z, vx = 0, vz = 0, there = 0, faces = w.heading;
      if (known) {
        const x1 = c[p + X + 1], x2 = c[p + X + 2], x3 = c[p + X + 3], z1 = c[p + Z + 1], z2 = c[p + Z + 2], z3 = c[p + Z + 3];
        (x = ((x3 * f + x2) * f + x1) * f + c[p + X]), (z = ((z3 * f + z2) * f + z1) * f + c[p + Z]);
        (vx = ((3 * x3 * f + 2 * x2) * f + x1) * TICKS), (vz = ((3 * z3 * f + 2 * z2) * f + z1) * TICKS);
        (there = c[p + THERE] + c[p + THERE + 1] * f), (there = there < 0 ? 0 : there > 1 ? 1 : there), (faces = c[p + HEAD] + c[p + HEAD + 1] * f);
      } else there = 1;
      // (the traffic is minded in every fourth frame, a player in all of them)
      if (w.own === null && !w.gone && there > 0.02 && aside.threatened(x, w.y, z, vx, vz, ((i + turn) & 3) === 0)) this.take(w, x, z, vx, vz, faces);
      const o = w.own, does = known ? c[p + (f < 0.5 ? DOES : DOES + 1)] : MODE.wait;
      if (o === null) {
        (w.x = x), (w.z = z), (w.y = c[p + Y] + c[p + Y + 1] * f), (w.vx = vx), (w.vz = vz), (w.heading = faces), (w.mode = does), (w.speed = Math.sqrt(vx * vx + vz * vz) * c[p + SIGN]);
      } else {
        count.aside++;
        this.lead(w, o, x, z, vx, vz, faces, does, dt);
      }
      const ex = w.x - eye.x, ey = (w.y - eye.y) * 0.8, ez = w.z - eye.z;
      w.far = Math.sqrt(ex * ex + ey * ey + ez * ez);
      // ---- how much of him is there
      if (w.gone) {
        count.gone++;
        if (w.out > 0 || w.own) {
          if ((w.out = Math.max(0, w.out - dt / VANISH)) === 0) {
            if (w.own) this.release(w);
            w.since = this.time;
          }
        } else if (((i + turn) & 15) < 4 && this.time - w.since > LATER && aside.at(x, z) < 0 && (w.far > UNSEEN || (to !== undefined && ex * to.x + ez * to.z < -2))) w.gone = false;
      } else if (w.out < 1) w.out = Math.min(1, w.out + dt * (seldom && w.out > 0 ? 4 * COMES : COMES));
      w.there = there * w.out;
      // ---- what he looks at
      w.head = known ? c[p + FACE] + c[p + FACE + 1] * f : 0;
      if (w.until > this.time || w.glance !== 0 || w.own !== null) this.looks(w, dt);
    }
  }

  /** a half second of somebody from the two ticks round it, into one of his pieces; false when neither is told */
  private piece(w: Walker, k: number, side: number): boolean {
    const { told: d, when, pieces: c } = this.tables, s = w.slot * RING, m = s + (k % RING), n = s + ((k + 1) % RING), a = when[m] === k, b = when[n] === k + 1, o = (w.slot * 2 + side) * PIECE;
    if (!a && !b) return false;
    // (somebody of whom only one of the two is told comes or goes where nobody sees him)
    const p = (a ? m : n) * STEP, q = (b ? n : m) * STEP, h0 = d[p + FIELD.heading], turn = wrap(d[q + FIELD.heading] - h0), v0 = d[p + FIELD.speed] / TICKS, v1 = d[q + FIELD.speed] / TICKS;
    let x0 = d[p + FIELD.x], z0 = d[p + FIELD.z], x1 = d[q + FIELD.x], z1 = d[q + FIELD.z];
    if (Number.isNaN(d[p + HEIGHT])) this.settle(w, p, a ? k : k + 1);
    if (Number.isNaN(d[q + HEIGHT])) this.settle(w, q, b ? k + 1 : k);
    (x0 += d[p + ROUND]), (z0 += d[p + ROUND + 1]), (x1 += d[q + ROUND]), (z1 += d[q + ROUND + 1]);
    // ---- a smooth way through both places, at the speeds told
    const s0 = Math.sin(h0) * v0, c0 = Math.cos(h0) * v0, s1 = Math.sin(h0 + turn) * v1, c1 = Math.cos(h0 + turn) * v1;
    (c[o + X] = x0), (c[o + X + 1] = s0), (c[o + X + 2] = 3 * (x1 - x0) - 2 * s0 - s1), (c[o + X + 3] = 2 * (x0 - x1) + s0 + s1);
    (c[o + Z] = z0), (c[o + Z + 1] = c0), (c[o + Z + 2] = 3 * (z1 - z0) - 2 * c0 - c1), (c[o + Z + 3] = 2 * (z0 - z1) + c0 + c1);
    (c[o + Y] = d[p + HEIGHT] - d[p + FIELD.sunk]), (c[o + Y + 1] = d[q + HEIGHT] - d[q + FIELD.sunk] - c[o + Y]), (w.sunk = Math.max(d[p + FIELD.sunk], d[q + FIELD.sunk])), (c[o + HEAD] = h0), (c[o + HEAD + 1] = turn);
    (c[o + FACE] = d[p + FIELD.head]), (c[o + FACE + 1] = d[q + FIELD.head] - d[p + FIELD.head]);
    (c[o + THERE] = a && b ? d[p + FIELD.there] : 0), (c[o + THERE + 1] = a && b ? d[q + FIELD.there] - d[p + FIELD.there] : 0);
    (c[o + DOES] = d[p + FIELD.mode] % DECK), (c[o + DOES + 1] = d[q + FIELD.mode] % DECK);
    c[o + SIGN] = (x1 - x0) * Math.sin(h0 + turn / 2) + (z1 - z0) * Math.cos(h0 + turn / 2) < 0 ? -1 : 1;
    return true;
  }
  /** what a half second of somebody has besides what is told: his height there, and how far he goes round what stands in his way */
  private settle(w: Walker, o: number, t: number) {
    const { told: d } = this.tables, mode = d[o + FIELD.mode];
    let dx = 0, dz = 0;
    // (who has just been told of is everywhere yet)
    if (this.round.standing && mode < DECK && (w.far < ROUNDS || w.far > 1e8)) {
      (this.whose = w.slot * RING), (this.at = t);
      const by = this.round.aside(this.way);
      if (by !== 0) (dx = Math.cos(d[o + FIELD.heading]) * by), (dz = -Math.sin(d[o + FIELD.heading]) * by);
    }
    (d[o + ROUND] = dx), (d[o + ROUND + 1] = dz), (d[o + HEIGHT] = this.height(w, d[o + FIELD.x] + dx, d[o + FIELD.z] + dz, mode));
  }
  private readonly way: Way = (step, to) => {
    const { told: d, when } = this.tables, t = this.at + step, r = this.whose + (((t % RING) + RING) % RING), o = r * STEP;
    if (when[r] !== t) return false;
    (to.x = d[o + FIELD.x]), (to.z = d[o + FIELD.z]), (to.heading = d[o + FIELD.heading]);
    return true;
  };
  private height(w: Walker, x: number, z: number, mode: number) {
    const { ground } = this;
    if (mode >= DECK) return ground.surface(x, z, OVER);
    // (where nothing is known of him yet: under a bridge he walks on the land, not on the bridge)
    return ground.surface(x, z, Number.isNaN(w.y) ? (ground.land?.(x, z) ?? 1e4) + LAND : w.y + w.sunk + CLIMB);
  }
  private drop(i: number) {
    const { shown } = this, w = shown[i], end = shown.pop()!;
    if (end !== w) shown[i] = end;
    this.all.delete(w.id);
    this.tables.give(w.slot);
  }

  // ---- by himself
  private take(w: Walker, x: number, z: number, vx: number, vz: number, heading: number) {
    const o = this.free.pop();
    // (more of them than there is room for: he is gone when it comes to that)
    if (!o) return this.aside.soon < 0.5 ? this.vanish(w) : undefined;
    (o.x = x), (o.z = z), (o.vx = o.ux = vx), (o.vz = o.uz = vz), (o.heading = heading), (o.y = w.y), (o.due = o.look = o.age = o.calm = 0), (o.n = 0), (o.from = null);
    w.own = o;
  }
  private release(w: Walker) {
    const o = w.own!;
    (o.from = null), o.near.fill(null);
    this.free.push(o);
    w.own = null;
  }
  private vanish(w: Walker) {
    if (!w.gone) (w.gone = true), (w.since = this.time);
  }

  /** A frame of somebody who goes by himself; (x, z), (vx, vz), `faces`, `does`: what he would be doing. */
  private lead(w: Walker, o: Own, x: number, z: number, vx: number, vz: number, faces: number, does: number, dt: number) {
    const { aside } = this;
    (o.age += dt), (o.calm += dt);
    if ((o.look -= dt) <= 0) (o.look = 0.2), this.lookRound(w, o, x, z);
    if ((o.due -= dt) <= 0) {
      aside.think(o, x, z, vx, vz, w.y);
      const y = this.ground.surface(o.x, o.z, w.y + CLIMB);
      o.y = Math.abs(y - w.y) < 2 ? y : w.y;
    }
    if (dt > 0) aside.go(o, dt, w.y);
    // ---- he does not get clear
    if (!w.gone && aside.caught(o, SOON + dt, w.y)) this.vanish(w);
    const near = aside.at(o.x, o.z);
    if (near >= 0 && w.out > 0.14 && aside.distance(near, o.x, w.y, o.z) < SKIN - 0.012) this.vanish(w), (w.out = 0.14);
    // ---- how he goes: forwards, a step or two backwards when that is all he needs
    const v = Math.sqrt(o.vx * o.vx + o.vz * o.vz), ex = x - o.x, ez = z - o.z, e = Math.sqrt(ex * ex + ez * ez);
    let want = o.heading;
    if (v > 0.25) {
      const way = Math.atan2(o.vx, o.vz), off = Math.abs(wrap(way - o.heading));
      if (v > 1.3 || off < 1.9 || o.calm > 1) want = way;
    } else if (o.calm > 0.8) want = e < 0.6 || o.calm > 2.5 ? faces : want;
    const most = (v > 2 ? 10 : 4.5) * dt, d = wrap(want - o.heading);
    o.heading += d > most ? most : d < -most ? -most : d;
    const s = Math.sin(o.heading), c = Math.cos(o.heading), along = o.vx * s + o.vz * c;
    (w.x = o.x), (w.z = o.z), (w.y += (o.y - w.y) * Math.min(1, dt * 9)), (w.vx = o.vx), (w.vz = o.vz), (w.heading = o.heading);
    w.speed = Math.abs(along) > 0.6 * v ? along : (along < 0 ? -0.6 : 0.6) * v;
    w.mode = v > 0.15 ? MODE.walk : o.calm < 1.5 && does !== MODE.talk ? MODE.wait : does;
    // ---- he is back, or he will not be
    if (w.gone) return;
    const rx = o.vx - vx, rz = o.vz - vz;
    if (e < 0.04 && o.calm > 0.3 && rx * rx + rz * rz < 0.06 && Math.abs(wrap(o.heading - faces)) < 0.2 && !aside.threatened(x, w.y, z, vx, vz, true)) this.release(w);
    else if ((e > ASTRAY || o.age > LONG) && (w.drawnAt === w.mark || e > 2 * ASTRAY)) this.vanish(w);
  }
  /** who is round him; and who comes towards somebody who has to stand where nobody expects him minds him too */
  private lookRound(w: Walker, o: Own, x: number, z: number) {
    this.aside.lookRound(o, w, this.shown);
    if ((x - o.x) * (x - o.x) + (z - o.z) * (z - o.z) < 0.12) return;
    for (let k = 0; k < o.n; k++) {
      const b = o.near[k] as Walker;
      if (b.own || b.gone || b.k < 0 || b.vx * b.vx + b.vz * b.vz < 0.16) continue;
      const px = b.x - o.x, pz = b.z - o.z, qx = b.vx - o.vx, qz = b.vz - o.vz, q = qx * qx + qz * qz, t = q > 1e-4 ? -(px * qx + pz * qz) / q : 0;
      if (t <= 0 || t > 1.1) continue;
      const dx = px + qx * t, dz = pz + qz * t;
      if (dx * dx + dz * dz < 0.15) this.take(b, b.x, b.z, b.vx, b.vz, b.heading);
    }
  }
  /** his head follows what he minds: a horn, the vehicle he makes way for */
  private looks(w: Walker, dt: number) {
    const o = w.own;
    let aim = 0;
    const heard = w.until > this.time && w.from <= this.time, from = o && o.calm < 1.4 ? o.from : null;
    if (heard || from) {
      const a = wrap(Math.atan2((heard ? w.hx : from!.x) - w.x, (heard ? w.hz : from!.z) - w.z) - w.heading);
      // (to what is right behind him over the shoulder he looks over already)
      aim = (Math.abs(a) > 2.6 && w.glance !== 0 ? 1.2 * Math.sign(w.glance) : Math.max(-1.2, Math.min(1.2, a))) - w.head;
    }
    w.glance += (aim - w.glance) * Math.min(1, dt * 7);
    if (aim === 0 && Math.abs(w.glance) < 0.01) w.glance = 0;
    w.head += w.glance;
  }
}
