/**
 * The people near the player from one frame to the next: between two of the half seconds the worker tells of
 * (`told.ts`), on the ground that is drawn, out of the way of vehicles. Whom the worker tells of and where is the same on
 * every machine; how somebody gives way to a vehicle is this machine's own, and he comes back to his way afterwards. No
 * renderer in here.
 */
import { roll } from '../traffic/timetable';
import type { Person } from './gait';
import { lookOf } from './looks';
import { DECK, FIELD, FIELDS, TICKS, type Tick } from './told';

/** the ground the figures stand on: the highest surface at a place that is not over `from` */
export interface Footing {
  surface(x: number, z: number, from: number): number;
}
/** a vehicle they give way to: a box on the ground (heading 0 = +z), and how fast it goes along that */
export interface Mover {
  x: number;
  z: number;
  heading: number;
  speed: number;
  halfLength: number;
  halfWidth: number;
}

/** half seconds that are kept of somebody: what is told ahead, and a little of what was; numbers each has */
const RING = 16, STEP = FIELDS + 1, HEIGHT = FIELDS;
/** m over the last height of somebody that his next one can lie; a bridge is looked for from far above */
const CLIMB = 1.2, OVER = 60;

const turned = (a: number, b: number, f: number) => {
  const d = b - a;
  return a + (d - 2 * Math.PI * Math.round(d / (2 * Math.PI))) * f;
};

class Walker implements Person {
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
  readonly look: number;
  readonly told = new Float32Array(RING * STEP);
  /** the half second each is of (more than 32 bits hold) */
  readonly when = new Float64Array(RING).fill(-1);
  last = -1;
  constructor(readonly id: number, readonly kind: number) {
    this.look = lookOf(id, kind);
  }
}

export class Walkers {
  /** everybody who is there, near and far */
  readonly shown: Walker[] = [];
  /** the share of the people a machine shows (some of the same ones) */
  share = 1;
  /** the last half second that was told */
  told = -1;
  private readonly all = new Map<number, Walker>();

  constructor(private readonly ground: Footing) {}

  /** what the worker says of a half second (they come in order) */
  feed({ t, ids, data }: Tick) {
    this.told = Math.max(this.told, t);
    const k = t % RING;
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      let w = this.all.get(id);
      if (!w) {
        if (this.share < 1 && roll(id, 0x5a, 0x71) >= this.share) continue;
        this.all.set(id, (w = new Walker(id, data[i * FIELDS + FIELD.kind])));
      }
      w.told.set(data.subarray(i * FIELDS, (i + 1) * FIELDS), k * STEP);
      (w.told[k * STEP + HEIGHT] = NaN), (w.when[k] = t), (w.last = t);
    }
  }
  /** the player is somewhere else at once */
  clear() {
    this.all.clear();
    this.shown.length = 0;
    this.told = -1;
  }

  /** `now`: s of the clock everybody shares */
  update(now: number, dt: number, eye: { x: number; y: number; z: number }) {
    const { shown } = this, u = now * TICKS, k = Math.floor(u), f = u - k, i = (k % RING) * STEP, j = ((k + 1) % RING) * STEP;
    shown.length = 0;
    for (const w of this.all.values()) {
      const a = w.when[k % RING] === k, b = w.when[(k + 1) % RING] === k + 1, d = w.told;
      if (!a && !b) {
        if (w.last < k - 2) this.all.delete(w.id);
        continue;
      }
      // (somebody of whom only one of the two is told comes or goes where nobody sees him)
      const p = a ? i : j, q = b ? j : i, x0 = d[p + FIELD.x], z0 = d[p + FIELD.z], x1 = d[q + FIELD.x], z1 = d[q + FIELD.z], h0 = d[p + FIELD.heading], h1 = d[q + FIELD.heading], v0 = d[p + FIELD.speed], v1 = d[q + FIELD.speed];
      if (Number.isNaN(d[p + HEIGHT])) d[p + HEIGHT] = this.height(w, x0, z0, d[p + FIELD.mode]);
      if (Number.isNaN(d[q + HEIGHT])) d[q + HEIGHT] = this.height(w, x1, z1, d[q + FIELD.mode]);
      // ---- a smooth way through both places, at the speeds told
      const f2 = f * f, f3 = f2 * f, a0 = 2 * f3 - 3 * f2 + 1, a1 = f3 - 2 * f2 + f, b0 = 3 * f2 - 2 * f3, b1 = f3 - f2, m0 = v0 / TICKS, m1 = v1 / TICKS;
      const s0 = Math.sin(h0) * m0, c0 = Math.cos(h0) * m0, s1 = Math.sin(h1) * m1, c1 = Math.cos(h1) * m1;
      const x = x0 * a0 + s0 * a1 + x1 * b0 + s1 * b1, z = z0 * a0 + c0 * a1 + z1 * b0 + c1 * b1;
      const e0 = 6 * f2 - 6 * f, e1 = 3 * f2 - 4 * f + 1, g1 = 3 * f2 - 2 * f, vx = (e0 * (x0 - x1) + s0 * e1 + s1 * g1) * TICKS, vz = (e0 * (z0 - z1) + c0 * e1 + c1 * g1) * TICKS;
      w.heading = turned(h0, h1, f);
      (w.x = x), (w.z = z), (w.y = d[p + HEIGHT] + (d[q + HEIGHT] - d[p + HEIGHT]) * f);
      const along = vx * Math.sin(w.heading) + vz * Math.cos(w.heading);
      w.speed = Math.sign(along || 1) * Math.hypot(vx, vz);
      (w.mode = (f < 0.5 ? d[p + FIELD.mode] : d[q + FIELD.mode]) % DECK), (w.head = d[p + FIELD.head] + (d[q + FIELD.head] - d[p + FIELD.head]) * f), (w.there = a && b ? Math.min(1, Math.max(0, d[p + FIELD.there] + (d[q + FIELD.there] - d[p + FIELD.there]) * f)) : 0);
      w.far = Math.hypot(w.x - eye.x, (w.y - eye.y) * 0.8, w.z - eye.z);
      shown.push(w);
    }
    void dt;
  }

  private height(w: Walker, x: number, z: number, mode: number) {
    const y = this.ground.surface(x, z, mode >= DECK ? OVER : Number.isNaN(w.y) ? 1e4 : w.y + CLIMB);
    return y;
  }
}
