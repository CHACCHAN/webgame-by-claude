// From the timetable to the picture: which vehicles are near a place, second by second, and the line each of them
// drives along (`tracks.ts`). `traffic.worker.ts` runs this a few seconds ahead of the clock and hands the seconds to
// `Traffic.ts`; the tests run it without a worker.
//
// What it says about a vehicle at a second does not depend on when one began to listen, nor on where one stands: two
// players see the same car at the same place.
import { HOLD, type Roads } from '../format';
import type { LevelCrossings } from './crossings';
import { KEEP, RAILS, TURN, type Spot, type Web } from './paths';
import { EPOCH, Timetable, TRAIL, roll, type Fleet } from './timetable';
import { Tracks, type Marks } from './tracks';

/** s the seconds are told ahead */
export const AHEAD = 5;
/** m: a vehicle is told from here on, and until it is so far away */
export const NEAR = 600, FAR = 660;
/** a vehicle's numbers in a second, in this order; `free` = m/s driven there when nothing is in the way, `y` = the height of the bridge or underpass it is on (NaN: on the ground), `under` = 1 where that is an underpass or the ramp into it */
export const FIELD = { id: 0, type: 1, odo: 2, v: 3, x: 4, z: 5, dx: 6, dz: 7, free: 8, y: 9, under: 10, flags: 11 } as const;
export const FIELDS = 12;
/** `left`, `right`: its indicators; `light`: a light or a stop line holds it; `gone`: the last word about it (out of reach, taken out); `out`: … because it drives out of the map */
export const FLAG = { left: 1, right: 2, light: 4, gone: 8, out: 16 } as const;
/** a vehicle comes with the last `BACK` places it was at (odo, x, z, dx, dz, free, y, under each, the oldest first), at least `APART` m from each other */
export const BACK = 24, SPOT = 8, APART = 1;
/** s an epoch's vehicles are told on after its end in any case, and at most: whoever has them in sight sees them drive off */
export const LINGER = 20, LONGEST = 420;

export interface Second {
  /** the second (of the clock everybody shares) this is the state of, and the epoch it belongs to */
  t: number;
  epoch: number;
  /** FIELDS a vehicle */
  cars: Float64Array;
  /** for those who are new: the id, then BACK places */
  born: Float64Array;
  /** stop lines passed within the second before: id, odometer there, signal · 2 + phase (−1 = a stop sign, −2 − n = before level crossing n) */
  lines: Float64Array;
}

/** The timetable as it was at one second: whoever comes to another place is told the last few of them there. */
class State {
  t = -1;
  readonly n: number;
  readonly type: Uint8Array;
  readonly el: Int32Array;
  readonly s: Float64Array;
  readonly v: Float64Array;
  readonly odo: Float64Array;
  readonly trail: Int32Array;
  readonly trailEl: Int32Array;
  readonly trailOdo: Float64Array;
  readonly trailS: Float64Array;
  readonly shiftAt: Float64Array;
  readonly shiftLen: Float64Array;
  readonly shiftBy: Float64Array;
  readonly held: Uint8Array;
  /** the move each does next (−1 = none) */
  readonly to: Int32Array;
  constructor(T: Timetable) {
    (this.n = T.n), (this.type = T.type), (this.to = new Int32Array(T.n));
    (this.el = T.el.slice()), (this.s = T.s.slice()), (this.v = T.v.slice()), (this.odo = T.odo.slice()), (this.trail = T.trail.slice()), (this.trailEl = T.trailEl.slice()), (this.trailOdo = T.trailOdo.slice()), (this.trailS = T.trailS.slice());
    (this.shiftAt = T.shiftAt.slice()), (this.shiftLen = T.shiftLen.slice()), (this.shiftBy = T.shiftBy.slice()), (this.held = T.held.slice());
  }
  take(T: Timetable) {
    this.t = T.t;
    this.el.set(T.el), this.s.set(T.s), this.v.set(T.v), this.odo.set(T.odo), this.trail.set(T.trail), this.trailEl.set(T.trailEl), this.trailOdo.set(T.trailOdo), this.trailS.set(T.trailS);
    this.shiftAt.set(T.shiftAt), this.shiftLen.set(T.shiftLen), this.shiftBy.set(T.shiftBy), this.held.set(T.held);
    for (let c = 0; c < T.n; c++) this.to[c] = T.move(c);
    return this;
  }
}
/** how many seconds are kept: those ahead of the clock, the one it is in, the one before that */
const PAST = AHEAD + 3;

interface Told {
  epoch: number;
  T: Timetable;
  /** odometer readings of the last places: BACK a vehicle, the newest at `at[c] % BACK` */
  back: Float64Array;
  at: Int32Array;
  /** told about */
  on: Uint8Array;
  /** the last seconds: that of the second t at `t % PAST` */
  past: State[];
  /** the last second that was told */
  said: number;
}

export class Schedule {
  private readonly tracks: Tracks;
  private readonly told: Told[] = [];
  /** the middle and the reach of each lane and way */
  private readonly mid: Float32Array;

  /** `sheet`: asks for a sheet's marks and says whether there is nothing to wait for (it does not exist) */
  constructor(private readonly web: Web, private readonly roads: Roads, private readonly fleet: Fleet, private readonly seed: number, private readonly marks: Marks, private readonly sheet: (name: string) => boolean = () => true, private readonly crossings: LevelCrossings | null = null) {
    this.tracks = new Tracks(web, roads, marks);
    this.mid = new Float32Array(3 * web.n);
    const box = [0, 0, 0, 0], open = () => ((box[0] = box[1] = 1e9), (box[2] = box[3] = -1e9)), add = (x: number, z: number) => {
      (box[0] = Math.min(box[0], x)), (box[1] = Math.min(box[1], z)), (box[2] = Math.max(box[2], x)), (box[3] = Math.max(box[3], z));
    }, put = (e: number) => {
      (this.mid[3 * e] = (box[0] + box[2]) / 2), (this.mid[3 * e + 1] = (box[1] + box[3]) / 2), (this.mid[3 * e + 2] = Math.hypot(box[2] - box[0], box[3] - box[1]) / 2 + 12);
    };
    for (const r of web.runs) {
      open();
      for (const p of r.pieces) {
        const l = roads.streets[p.street].line;
        for (let i = 0; i < l.length; i += 2) add(l[i] / 10, l[i + 1] / 10);
      }
      for (let k = 0; k < r.lanes; k++) put(r.first + k);
    }
    for (let e = web.lanes; e < web.n; e++) {
      open();
      for (let i = web.way.at[e]; i < web.way.at[e + 1]; i++) add(web.way.x[i], web.way.z[i]);
      put(e);
    }
  }

  private begin(epoch: number): Told {
    const T = new Timetable(this.web, this.roads.controllers, this.fleet, this.seed, epoch, 1, this.crossings), n = T.n;
    const told: Told = { epoch, T, back: new Float64Array(n * BACK).fill(NaN), at: new Int32Array(n).fill(-1), on: new Uint8Array(n), past: [], said: -1 };
    this.note(told);
    return told;
  }
  /** a second further; `from`: seconds before this one nobody will ask for */
  private step(k: Told, from: number) {
    k.T.step();
    this.note(k);
    const { t } = k.T;
    if (t >= from - 1) (k.past[t % PAST] ??= new State(k.T)).take(k.T);
  }
  /** Remembers where each has been, by its odometer. */
  private note(k: Told) {
    const { T, back, at } = k, { n, odo, el } = T;
    for (let c = 0; c < n; c++) {
      if (el[c] < 0) at[c] = -1;
      else if (at[c] < 0 || odo[c] - back[c * BACK + (at[c] % BACK)] >= APART) {
        // (it has just come onto the map: nothing is behind it)
        if (at[c] < 0) for (let i = 0; i < BACK; i++) back[c * BACK + i] = NaN;
        at[c]++;
        back[c * BACK + (at[c] % BACK)] = odo[c];
      }
    }
  }

  /** the seconds up to `AHEAD` before the clock are not all there yet: call `advance` again */
  behind = false;

  /**
   * The seconds that are due at `now` (told `AHEAD` s before they come) and were not told yet, for whoever is at x, z.
   * Stops after about `ms` milliseconds (`behind`); what is left comes with the next call. `keep`: vehicles of the last
   * epoch are still in sight there. `again`: whoever asks is somewhere else now, or was not told anything yet: he hears
   * of the second that is and of all that follow. `mute`: drive only, tell later.
   */
  advance(now: number, x: number, z: number, ms = 1e9, { keep = false, again = false, mute = false } = {}): Second[] {
    const until = Math.floor(now) + AHEAD, epoch = Math.floor(until / EPOCH), t0 = performance.now(), out: Second[] = [], late = () => performance.now() - t0 > ms, { told } = this;
    // (a clock that was set anew, or a machine that slept)
    if (told.some((q) => q.T.t > until + 30 || q.epoch > epoch)) told.length = 0;
    while (told.length && told[0].epoch < epoch - 1) told.shift();
    // an epoch is begun when its first second is due
    if (!told.length || told[told.length - 1].epoch < epoch) told.push(this.begin(epoch));
    if (again) for (const q of told) q.on.fill(0), (q.said = -1);
    const here = Math.floor(now) - 1;
    // (the last epoch's vehicles first: they are being looked at)
    for (const q of [...told]) {
      const old = q.epoch < epoch, first = Math.max(q.epoch * EPOCH, here);
      while (q.T.t < until && !late()) this.step(q, first);
      if (!mute) for (let t = Math.max(first, q.said + 1); t <= q.T.t; t++) {
        const s = q.past[t % PAST];
        if (s?.t === t) out.push(this.tell(q, s, x, z, old)), (q.said = t);
      }
      if (old && q.T.t > (q.epoch + 1) * EPOCH + (keep ? LONGEST : LINGER)) told.splice(told.indexOf(q), 1);
    }
    this.behind = told[told.length - 1].T.t < until;
    return out;
  }

  /** What is to be seen near a place at a second. */
  private tell(k: Told, T: State, x: number, z: number, old: boolean): Second {
    const { on } = k, before = k.past[(T.t - 1) % PAST], { web, mid } = this, cars: number[] = [], born: number[] = [], lines: number[] = [], at: Spot = [0, 0, 0, 1], q: Spot = [0, 0, 0, 1];
    for (let c = 0; c < T.n; c++) {
      const e = T.el[c], far = on[c] ? FAR : NEAR;
      let there = e >= 0 && (on[c] === 1 || !old) && Math.hypot(mid[3 * e] - x, mid[3 * e + 1] - z) - mid[3 * e + 2] < far && this.sure(T, c, on[c] ? 0 : 40);
      if (there) {
        this.pose(T, c, T.odo[c], at);
        there = Math.hypot(at[0] - x, at[1] - z) < far;
      }
      if (!there) {
        const last = T.trailEl[c * TRAIL + (T.trail[c] % TRAIL)];
        if (on[c]) (on[c] = 0), cars.push(c, T.type[c], T.odo[c], 0, 0, 0, 0, 1, 0, NaN, 0, FLAG.gone | (e < 0 && last >= 0 && last < web.lanes && web.outlet[web.runOf[last]] ? FLAG.out : 0));
        continue;
      }
      if (!on[c]) {
        on[c] = 1;
        born.push(c);
        for (let i = BACK - 1; i >= 0; i--) {
          const o = k.at[c] - i < 0 ? NaN : k.back[c * BACK + ((k.at[c] - i) % BACK)], y = this.pose(T, c, o, q);
          // (`back` goes on to the newest second)
          if (Number.isNaN(o) || o > T.odo[c] || Number.isNaN(q[0])) born.push(NaN, 0, 0, 0, 1, 0, NaN, 0);
          else born.push(o, q[0], q[1], q[2], q[3], this.free, y, this.under);
        }
      }
      const y = this.pose(T, c, T.odo[c], at);
      cars.push(c, T.type[c], T.odo[c], T.v[c], at[0], at[1], at[2], at[3], this.free, y, this.under, this.flags(T, c));
      // the stop lines it has just passed: one that has fallen behind its time has them before it still
      const was = before?.t === T.t - 1 ? before.el[c] : -1;
      if (was >= 0 && was < web.lanes) {
        const s0 = before.s[c], s1 = was === e ? T.s[c] : web.length[was] + 1;
        for (let i = web.holdAt[was]; i < web.holdAt[was + 1]; i++) {
          const h = web.holds.at[i], kind = web.holds.kind[i];
          if (kind === HOLD.yield || kind === KEEP || h <= s0 || h > s1) continue;
          const i0 = this.when(T, c, was);
          if (i0 >= 0) lines.push(c, T.trailOdo[i0] + h - T.trailS[i0], kind === HOLD.signal ? web.holds.light[i] : kind === RAILS ? -2 - web.holds.light[i] : -1);
        }
      }
    }
    return { t: T.t, epoch: k.epoch, cars: Float64Array.from(cars), born: Float64Array.from(born), lines: Float64Array.from(lines) };
  }
  /** where in its trail a lane or way stands (−1 = not any more) */
  private when(T: State, c: number, e: number) {
    for (let k = T.trail[c]; k > T.trail[c] - TRAIL && k > 0; k--) if (T.trailEl[c * TRAIL + (k % TRAIL)] === e) return c * TRAIL + (k % TRAIL);
    return -1;
  }

  /** Whether the lines of the streets it is on, and was on for the last `back` m, are known; those it comes to next are asked for. */
  private sure(T: State, c: number, back: number) {
    const { web } = this, move = T.to[c];
    if (move >= 0) this.known(web.moves.to[move]);
    for (let k = T.trail[c]; k > T.trail[c] - TRAIL && k > 0; k--) {
      const i = c * TRAIL + (k % TRAIL), e = T.trailEl[i];
      if (e < 0) break;
      if (e < web.lanes ? !this.known(web.runOf[e]) : !this.known(web.runOf[web.from[e]]) || !this.known(web.runOf[web.to[e]])) return false;
      if (T.trailOdo[i] < T.odo[c] - back) break;
    }
    return true;
  }
  /** the sheets a run lies on are there (asked for if not) */
  private known(run: number) {
    let all = true;
    for (const n of this.sheets(run)) if (!this.marks.has(n) && !this.sheet(n)) all = false;
    return all;
  }
  private readonly lies = new Map<number, string[]>();
  private sheets(run: number) {
    let s = this.lies.get(run);
    if (!s) this.lies.set(run, (s = this.tracks.sheetsOf(run)));
    return s;
  }
  /** A sheet has gone: the lanes on it are laid anew when they are needed again. */
  forget(name: string) {
    for (const run of [...this.tracks.known]) if (this.sheets(run).includes(name)) this.tracks.forget(run);
  }

  /** m/s driven where `pose` was asked for last, and whether its height there is that of an underpass (1) */
  private free = 0;
  private under = 0;
  /** Where a vehicle's front is (or was) at an odometer reading (NaN if that is longer ago than its trail); returns the height of the bridge or underpass there. */
  private pose(T: State, c: number, o: number, out: Spot) {
    let k = T.trail[c];
    const oldest = Math.max(1, k - TRAIL + 1);
    while (k > oldest && T.trailOdo[c * TRAIL + (k % TRAIL)] > o + 1e-9) k--;
    const i = c * TRAIL + (k % TRAIL), e = T.trailEl[i];
    if (Number.isNaN(o) || e < 0 || T.trailOdo[i] > o + 1e-9) {
      out[0] = NaN;
      return NaN;
    }
    const s = T.trailS[i] + o - T.trailOdo[i], L = T.shiftLen[c], q = (o - T.shiftAt[c]) / L;
    // (moving over into its lane; before it began to it was in the middle of the other)
    const over = q >= 0 && q < 1, by = over ? this.offset(T, c) : 0;
    const shift = over ? by * (1 - q * q * (3 - 2 * q)) : 0, slope = over ? (-by * 6 * q * (1 - q)) / L : 0;
    this.tracks.pose(e, s, shift, out);
    if (slope) {
      const dx = out[2] - out[3] * slope, dz = out[3] + out[2] * slope, m = Math.hypot(dx, dz);
      (out[2] = dx / m), (out[3] = dz / m);
    }
    this.free = this.web.speed[e];
    return this.height(e, s);
  }

  /** Distance still to move over at the beginning of this transition.
   * The move can outlast a short run. Look up the join where it began
   * so a subsequent lane change on the same street keeps its own width. */
  private offset(T: State, c: number) {
    const by = T.shiftBy[c], oldest = Math.max(1, T.trail[c] - TRAIL + 1);
    for (let j = T.trail[c]; j > oldest; j--) {
      const n = c * TRAIL + j % TRAIL, start = T.trailOdo[n] - T.trailS[n] - T.shiftAt[c];
      if (start > 1e-5) continue;
      const from = T.trailEl[c * TRAIL + (j - 1) % TRAIL];
      if (start > -1e-5 && from >= this.web.lanes) return this.tracks.entry(from, by);
      break;
    }
    return by;
  }

  /** the street's own height where it does not lie on the ground */
  private height(e: number, s: number) {
    const { web, roads } = this, lane = e < web.lanes, r = web.runs[web.runOf[lane ? e : web.to[e]]], at = lane ? Math.min(r.length, Math.max(0, s)) : 0;
    let p = r.pieces[0];
    for (const q of r.pieces) if (q.at <= at) p = q;
    const { y, level } = roads.streets[p.street];
    this.under = y.length > 1 && level < 1 ? 1 : 0;
    if (y.length < 2) return NaN;
    const L = this.long(p.street), d = p.skip + at - p.at, q = (Math.min(1, Math.max(0, (p.back ? L - d : d) / L)) * (y.length - 1)), i = Math.min(y.length - 2, Math.floor(q));
    return (y[i] + (y[i + 1] - y[i]) * (q - i)) / 100;
  }
  private readonly longs = new Map<number, number>();
  /** m of a street's line */
  private long(street: number) {
    let l = this.longs.get(street);
    if (l === undefined) {
      const { line } = this.roads.streets[street];
      l = 0;
      for (let i = 2; i < line.length; i += 2) l += Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]) / 10;
      this.longs.set(street, (l = Math.max(1, l)));
    }
    return l;
  }

  private flags(T: State, c: number) {
    const { web } = this, e = T.el[c];
    let f: number = T.held[c] === 1 ? FLAG.light : 0;
    // indicators: from 30 m before the junction (道路交通法施行令 21 条) until it is round the corner, and while it moves over
    if (e >= web.lanes) {
      const t = web.moves.turn[web.moveOf[e]];
      if (t !== TURN.ahead) f |= t === TURN.left ? FLAG.left : FLAG.right;
    } else {
      const m = T.to[c], t = m < 0 ? TURN.ahead : web.moves.turn[m], q = (T.odo[c] - T.shiftAt[c]) / T.shiftLen[c];
      let line = web.length[e];
      for (let i = web.holdAt[e]; i < web.holdAt[e + 1]; i++) if (web.holds.kind[i] !== HOLD.yield && web.holds.at[i] > T.s[c]) {
        line = web.holds.at[i];
        break;
      }
      if (t !== TURN.ahead && line - T.s[c] < 34) f |= t === TURN.left ? FLAG.left : FLAG.right;
      else if (q >= 0 && q < 0.7) {
        const by = this.offset(T, c);
        if (Math.abs(by) > 1.8) f |= by > 0 ? FLAG.left : FLAG.right;
      }
    }
    return f;
  }
}

/** whether a vehicle is there when fewer are wanted (share 0 … 1): always the same ones, for everybody */
export const wanted = (id: number, share: number) => share >= 1 || roll(id, 7, 0x51ed) < share;
