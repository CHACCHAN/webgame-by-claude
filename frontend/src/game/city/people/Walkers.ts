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
import { DECK, FIELD, FIELDS, MODE, TICKS, type Tick } from './told';

export type { Footing } from './aside';

/** half seconds that are kept of somebody: what is told ahead, and a little of what was; numbers each has */
const RING = 16, STEP = FIELDS + 1, HEIGHT = FIELDS;
/** m over the last height of somebody that his next one can lie; a bridge is looked for from far above */
const CLIMB = 1.2, OVER = 60;
/** m from the eye beyond which who is not in the picture is moved in every fourth frame only; frames over which the next half second is prepared */
const APART = 25, TURNS = 24;
/** who can go by himself at a time */
const POOL = 200;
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
  // ---- what is told of him, and the half second each is of (more than 32 bits hold)
  readonly told = new Float32Array(RING * STEP);
  readonly when = new Float64Array(RING).fill(-1);
  last = -1;
  /** this half second and which it is; the next one, if it is worked out already */
  now = new Float64Array(PIECE);
  k = -1;
  next = new Float64Array(PIECE);
  l = -1;
  /** the frame he was drawn in when he was looked at last */
  mark: number | undefined = undefined;
  constructor(readonly id: number, readonly kind: number) {
    this.look = lookOf(id, kind);
  }
}

export class Walkers {
  /** everybody the worker tells of, near and far (`there` 0: he is not to be seen now) */
  readonly shown: Walker[] = [];
  /** the share of the people a machine shows (some of the same ones) */
  share = 1;
  /** the last half second that was told */
  told = -1;
  /** the vehicles they mind: say all of them in every frame before `update` (`begin`, `add`, `end`) */
  readonly aside: Aside;
  /** live numbers for a probe: who goes by himself now, who is out of the picture */
  readonly count = { aside: 0, gone: 0 };
  private readonly all = new Map<number, Walker>();
  private readonly free: Own[] = Array.from({ length: POOL }, () => new Own());
  /** s this has gone on for (it stands while the shared clock stands) */
  private time = 0;
  private turn = 0;
  private ready = 0;

  constructor(private readonly ground: Footing) {
    this.aside = new Aside(ground);
  }

  /** what the worker says of a half second (they come in order; one that is told again counts) */
  feed({ t, ids, data }: Tick) {
    this.told = Math.max(this.told, t);
    const k = t % RING;
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      let w = this.all.get(id);
      if (!w) {
        if (this.share < 1 && roll(id, 0x5a, 0x71) >= this.share) continue;
        this.all.set(id, (w = new Walker(id, data[i * FIELDS + FIELD.kind])));
        this.shown.push(w);
      }
      const o = k * STEP, { told } = w;
      for (let j = 0, q = i * FIELDS; j < FIELDS; j++) told[o + j] = data[q + j];
      (told[o + HEIGHT] = NaN), (w.when[k] = t), (w.last = Math.max(w.last, t));
      if (w.k === t || w.k === t - 1) w.k = -1;
      if (w.l === t || w.l === t - 1) w.l = -1;
    }
  }
  /** the player is somewhere else at once */
  clear() {
    for (const w of this.shown) if (w.own) this.release(w);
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
    for (let n = Math.ceil(shown.length / TURNS); n > 0; n--) {
      const w = shown[this.ready++ % shown.length], i = (k + 1) % RING, j = (k + 2) % RING;
      if (w.l !== k + 1 && w.when[i] === k + 1 && w.when[j] === k + 2) this.piece(w, k + 1, w.next), (w.l = k + 1);
    }
    for (let i = shown.length - 1; i >= 0; i--) {
      const w = shown[i], unseen = w.drawnAt === w.mark;
      w.mark = w.drawnAt;
      if (w.k === k && unseen && w.own === null && ((i + turn) & 3) !== 0 && w.far > APART) continue;
      // ---- his half second
      let known = true;
      if (w.k !== k) {
        if (w.l === k) {
          const c = w.now;
          (w.now = w.next), (w.next = c), (w.k = k), (w.l = -1);
        } else if (this.piece(w, k, w.now)) w.k = k;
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
      const c = w.now;
      let x = w.x, z = w.z, vx = 0, vz = 0, there = 0, faces = w.heading;
      if (known) {
        (x = ((c[X + 3] * f + c[X + 2]) * f + c[X + 1]) * f + c[X]), (z = ((c[Z + 3] * f + c[Z + 2]) * f + c[Z + 1]) * f + c[Z]);
        (vx = ((3 * c[X + 3] * f + 2 * c[X + 2]) * f + c[X + 1]) * TICKS), (vz = ((3 * c[Z + 3] * f + 2 * c[Z + 2]) * f + c[Z + 1]) * TICKS);
        (there = c[THERE] + c[THERE + 1] * f), (there = there < 0 ? 0 : there > 1 ? 1 : there), (faces = c[HEAD] + c[HEAD + 1] * f);
      } else there = 1;
      const entry = aside.at(x, z);
      if (w.own === null && !w.gone && there > 0.02 && entry >= 0 && aside.threatened(entry, x, w.y, z, vx, vz, ((i + turn) & 1) === 0)) this.take(w, x, z, vx, vz, faces);
      const o = w.own, does = known ? c[f < 0.5 ? DOES : DOES + 1] : MODE.wait;
      if (o === null) {
        (w.x = x), (w.z = z), (w.y = c[Y] + c[Y + 1] * f), (w.vx = vx), (w.vz = vz), (w.heading = faces), (w.mode = does), (w.speed = Math.sqrt(vx * vx + vz * vz) * c[SIGN]);
      } else {
        count.aside++;
        this.lead(w, o, x, z, vx, vz, faces, does, dt, entry);
      }
      const ex = w.x - eye.x, ey = (w.y - eye.y) * 0.8, ez = w.z - eye.z;
      w.far = Math.sqrt(ex * ex + ey * ey + ez * ez);
      // ---- how much of him is there
      if (w.gone) {
        count.gone++;
        if (w.out > 0) {
          if ((w.out = Math.max(0, w.out - dt / VANISH)) === 0) {
            if (w.own) this.release(w);
            w.since = this.time;
          }
        } else if (((i + turn) & 15) < 4 && this.time - w.since > LATER && entry < 0 && (w.far > UNSEEN || (to !== undefined && ex * to.x + ez * to.z < -2))) w.gone = false;
      } else if (w.out < 1) w.out = Math.min(1, w.out + dt * 1.6);
      w.there = there * w.out;
      // ---- what he looks at
      w.head = known ? c[FACE] + c[FACE + 1] * f : 0;
      if (w.until > this.time || w.glance !== 0 || w.own !== null) this.looks(w, dt);
    }
  }

  /** a half second of somebody from the two ticks round it; false when neither is told */
  private piece(w: Walker, k: number, c: Float64Array): boolean {
    const m = k % RING, n = (k + 1) % RING, a = w.when[m] === k, b = w.when[n] === k + 1, d = w.told;
    if (!a && !b) return false;
    // (somebody of whom only one of the two is told comes or goes where nobody sees him)
    const p = (a ? m : n) * STEP, q = (b ? n : m) * STEP, x0 = d[p + FIELD.x], z0 = d[p + FIELD.z], x1 = d[q + FIELD.x], z1 = d[q + FIELD.z], h0 = d[p + FIELD.heading], turn = wrap(d[q + FIELD.heading] - h0), v0 = d[p + FIELD.speed] / TICKS, v1 = d[q + FIELD.speed] / TICKS;
    if (Number.isNaN(d[p + HEIGHT])) d[p + HEIGHT] = this.height(w, x0, z0, d[p + FIELD.mode]);
    if (Number.isNaN(d[q + HEIGHT])) d[q + HEIGHT] = this.height(w, x1, z1, d[q + FIELD.mode]);
    // ---- a smooth way through both places, at the speeds told
    const s0 = Math.sin(h0) * v0, c0 = Math.cos(h0) * v0, s1 = Math.sin(h0 + turn) * v1, c1 = Math.cos(h0 + turn) * v1;
    (c[X] = x0), (c[X + 1] = s0), (c[X + 2] = 3 * (x1 - x0) - 2 * s0 - s1), (c[X + 3] = 2 * (x0 - x1) + s0 + s1);
    (c[Z] = z0), (c[Z + 1] = c0), (c[Z + 2] = 3 * (z1 - z0) - 2 * c0 - c1), (c[Z + 3] = 2 * (z0 - z1) + c0 + c1);
    (c[Y] = d[p + HEIGHT]), (c[Y + 1] = d[q + HEIGHT] - c[Y]), (c[HEAD] = h0), (c[HEAD + 1] = turn);
    (c[FACE] = d[p + FIELD.head]), (c[FACE + 1] = d[q + FIELD.head] - c[FACE]);
    (c[THERE] = a && b ? d[p + FIELD.there] : 0), (c[THERE + 1] = a && b ? d[q + FIELD.there] - c[THERE] : 0);
    (c[DOES] = d[p + FIELD.mode] % DECK), (c[DOES + 1] = d[q + FIELD.mode] % DECK);
    c[SIGN] = (x1 - x0) * Math.sin(h0 + turn / 2) + (z1 - z0) * Math.cos(h0 + turn / 2) < 0 ? -1 : 1;
    return true;
  }
  private height(w: Walker, x: number, z: number, mode: number) {
    return this.ground.surface(x, z, mode >= DECK ? OVER : Number.isNaN(w.y) ? 1e4 : w.y + CLIMB);
  }
  private drop(i: number) {
    const { shown } = this, w = shown[i], end = shown.pop()!;
    if (end !== w) shown[i] = end;
    this.all.delete(w.id);
  }

  // ---- by himself
  private take(w: Walker, x: number, z: number, vx: number, vz: number, heading: number) {
    const o = this.free.pop();
    // (more than there is room for: he goes out of the picture at once)
    if (!o) return this.vanish(w);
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
  private lead(w: Walker, o: Own, x: number, z: number, vx: number, vz: number, faces: number, does: number, dt: number, entry: number) {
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
    if (e < 0.04 && o.calm > 0.3 && rx * rx + rz * rz < 0.06 && Math.abs(wrap(o.heading - faces)) < 0.2 && !(entry >= 0 && aside.threatened(entry, x, w.y, z, vx, vz, true))) this.release(w);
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
      // (what is right behind him he does not see)
      if (Math.abs(a) < 2.7) aim = Math.max(-1.2, Math.min(1.2, a)) - w.head;
    }
    w.glance += (aim - w.glance) * Math.min(1, dt * 7);
    if (aim === 0 && Math.abs(w.glance) < 0.01) w.glance = 0;
    w.head += w.glance;
  }
}
