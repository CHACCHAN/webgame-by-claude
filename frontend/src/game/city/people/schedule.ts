// From the doors' dice to the picture: everybody near a place at a half second of the clock all players share.
// `people.worker.ts` runs this a few seconds ahead of the clock, the tests and tools run it without a worker.
//
// What it says about somebody depends neither on when one began to listen nor on where one stands: his way follows from
// the door he came out of (`trips.ts`), and how he gives way from who is within a few metres of him (`ease.ts`).
import type { Roads, Sheet } from '../format';
import { SHEET, TILE } from '../format';
import { Crowd, give, part } from './ease';
import { RIM, Streets, far } from './ground';
import type { LevelCrossings } from '../traffic/crossings';
import type { Places } from './places';
import { AHEAD, FAR, NEAR, TICKS, type Tick } from './told';
import { Region } from './trips';

/** m round a place that must be known so that all within FAR are right; what is worked out beyond it (m, and s of the player's way), so that the next place needs nothing new */
const KNOWN = FAR + 15, SPARE = 35, ONWARD = 2.2;
/** the ticks before and after over which one steps aside, and their weights; how often who is too near is pushed apart, and again when that has been made even */
const EVEN = [1, 2, 3, 2, 1], HALF = 2, ROUNDS = 8, AGAIN = 3;
/** ticks that are kept; regions that are kept (at 340 km/h eleven are wanted at once) */
const KEEP = 24, REGIONS = 12;

/** one tick as far as it has been worked out: everybody on his own line; with how far each steps aside; where they are */
interface Moment {
  t: number;
  x: number;
  z: number;
  r: number;
  crowd: Crowd;
  given: boolean;
  /** 1: `X`, `Z` are where they would be if every moment stood for itself, 2: `U`, `V` where they are */
  settled: number;
  X: Float64Array;
  Z: Float64Array;
  U: Float64Array;
  V: Float64Array;
}

/** sheets the worker keeps in any case; m from the player to the middle of a sheet (the longer of the two ways) within which it keeps all: the regions 6 s ahead of him at 340 km/h want those round their own */
const SHEETS = 24, REACH = 4 * SHEET;
/** Of the sheets that are held (names) those nobody needs any more round a place, the furthest first: a region keeps nothing of its sheets. */
export function needless(held: Iterable<string>, x: number, z: number): string[] {
  const all = Array.from(held, (name) => {
    const [i, j] = name.split('_').map(Number);
    return { name, d: Math.max(Math.abs((i + 0.5) * SHEET - x), Math.abs((j + 0.5) * SHEET - z)) };
  }).sort((a, b) => b.d - a.d);
  return all.slice(0, Math.max(0, all.length - SHEETS)).filter((s) => s.d > REACH).map((s) => s.name);
}

/** m from a place to a sheet */
const until = (i: number, j: number, x: number, z: number) => far(Math.max(0, i * SHEET - x, x - (i + 1) * SHEET), Math.max(0, j * SHEET - z, z - (j + 1) * SHEET));

export class Cast {
  readonly streets: Streets;
  readonly regions = new Map<string, Region | null>();
  /** only the regions that have been worked out already count (the worker's way: nobody waits for one) */
  patient = false;
  private moments: Moment[] = [];
  private hour = '';
  /** the player's way (m/s) */
  private vx = 0;
  private vz = 0;

  /** `sheet`: the survey's sheets (null: there is none there); `crossings`: the level crossings that shut for their trains (null: no train runs over any) */
  constructor(roads: Roads, private readonly places: Places, private readonly sheet: (i: number, j: number) => Sheet | null, private readonly crossings: LevelCrossings | null = null) {
    this.streets = new Streets(roads);
  }

  /** the regions whose people can be near a place, the nearest first */
  static round(x: number, z: number, r = KNOWN + SPARE): [number, number][] {
    const out: [number, number, number][] = [], m = r + RIM * TILE;
    for (let j = Math.floor((z - m) / SHEET); j <= Math.floor((z + m) / SHEET); j++) for (let i = Math.floor((x - m) / SHEET); i <= Math.floor((x + m) / SHEET); i++) {
      const d = until(i, j, x, z);
      if (d < m) out.push([i, j, d]);
    }
    return out.sort((a, b) => a[2] - b[2]).map(([i, j]) => [i, j]);
  }
  /** Works a region out (its own sheet and those round it must be there). */
  region(i: number, j: number) {
    const k = `${i}_${j}`;
    let r = this.regions.get(k);
    if (r === undefined) {
      r = this.sheet(i, j) ? new Region(i, j, this.sheet, this.streets, this.places, this.crossings) : null;
      this.regions.set(k, r);
      if (r) this.moments = this.moments.filter((m) => until(i, j, m.x, m.z) >= m.r + RIM * TILE);
      if (this.regions.size > REGIONS) this.regions.delete(this.regions.keys().next().value!);
    } else this.regions.delete(k), this.regions.set(k, r);
    return r;
  }

  /** Everybody within NEAR m of a place at tick `t`, and who was told before (`also`) within FAR. (vx, vz): how the place moves (m/s), so that what is worked out is of use for the next one too; it does not change the answer. */
  at(t: number, x: number, z: number, hour: string, also?: ReadonlySet<number>, vx = 0, vz = 0): Tick {
    if (hour !== this.hour) (this.hour = hour), (this.moments = []);
    (this.vx = vx), (this.vz = vz);
    const now = this.even(t, x, z), before = this.even(t - 1, x, z), after = this.even(t + 1, x, z), c = now.crowd, ids: number[] = [], data: number[] = [];
    for (let i = 0; i < c.n; i++) {
      const X = now.U[i], Z = now.V[i], d = far(X - x, Z - z), id = c.id[i];
      if (d > FAR || (d > NEAR && !also?.has(id))) continue;
      const p = before.crowd.row.get(id), q = after.crowd.row.get(id), s = ((p === undefined ? 0 : 1) + (q === undefined ? 0 : 1)) / TICKS;
      const vx = s ? ((q === undefined ? X : after.U[q]) - (p === undefined ? X : before.U[p])) / s : 0, vz = s ? ((q === undefined ? Z : after.V[q]) - (p === undefined ? Z : before.V[p])) / s : 0, v = Math.sqrt(vx * vx + vz * vz);
      // (the way he goes; the less he walks the more the way he looks. Who sets off within the next half second turns that way first, who has
      // just come turns only then: nobody goes sideways while he turns)
      const rest = Math.min(c.still[i], p === undefined ? 1 : before.crowd.still[p], q === undefined ? 1 : after.crowd.still[q]), f = Math.min(1, Math.max(0, v - 0.1) / 0.25) * Math.min(1, 4 * Math.max(0, 0.95 - rest)), w = f * f * (3 - 2 * f), a = Math.atan2(c.fx[i], c.fz[i]);
      let h = a;
      if (w > 0 && v > 0) {
        const e = Math.atan2(vx, vz) - a;
        h = a + (e - 2 * Math.PI * Math.round(e / (2 * Math.PI))) * w;
        h -= 2 * Math.PI * Math.round(h / (2 * Math.PI));
      }
      ids.push(id), data.push(X, Z, h, v, c.mode[i], c.kind[i], c.there[i], c.head[i], c.sunk[i]);
    }
    return { t, ids: Uint32Array.from(ids), data: Float32Array.from(data) };
  }

  /** Everybody on his own line at a tick. */
  private moment(t: number, x: number, z: number): Moment {
    let m = this.moments.find((q) => q.t === t);
    if (m && far(m.x - x, m.z - z) + KNOWN <= m.r) return m;
    if (m) this.moments.splice(this.moments.indexOf(m), 1);
    else if (this.moments.length >= KEEP) {
      // (the furthest in time goes)
      let k = 0;
      this.moments.forEach((q, i) => Math.abs(q.t - t) > Math.abs(this.moments[k].t - t) && (k = i));
      this.moments.splice(k, 1);
    }
    const r = KNOWN + SPARE + ONWARD * far(this.vx, this.vz), crowd = new Crowd(), s = t / TICKS;
    for (const [i, j] of Cast.round(x, z, r)) {
      const g = this.patient ? this.regions.get(`${i}_${j}`) : this.region(i, j);
      if (!g) continue;
      g.think(s, 4, this.hour, x, z, r);
      for (const p of g.parties) p.at(s, crowd, x, z, r);
    }
    m = { t, x, z, r, crowd, given: false, settled: 0, X: EMPTY, Z: EMPTY, U: EMPTY, V: EMPTY };
    this.moments.push(m);
    return m;
  }
  private given(t: number, x: number, z: number) {
    const m = this.moment(t, x, z);
    if (!m.given) give(m.crowd), (m.given = true);
    return m;
  }
  /** Where they would be after all have given way, each moment for itself. */
  private settle(t: number, x: number, z: number): Moment {
    const m = this.moment(t, x, z), c = m.crowd;
    if (m.settled) return m;
    const X = c.x.slice(0, c.n), Z = c.z.slice(0, c.n), sum = new Float32Array(c.n);
    let all = 0;
    for (let k = -HALF; k <= HALF; k++) {
      const o = this.given(t + k, x, z).crowd, w = EVEN[k + HALF];
      all += w;
      for (let i = 0; i < c.n; i++) {
        const q = k ? o.row.get(c.id[i]) : i;
        if (q !== undefined) sum[i] += w * o.aside[q];
      }
    }
    for (let i = 0; i < c.n; i++) {
      const a = Math.min(c.left[i], Math.max(-c.right[i], sum[i] / all)) * (1 - 0.8 * c.still[i]);
      (X[i] += c.tz[i] * a), (Z[i] -= c.tx[i] * a);
    }
    part(c, X, Z, ROUNDS, this.leave(c));
    (m.X = X), (m.Z = Z), (m.settled = 1);
    return m;
  }
  /** Where they are: how far each is off his line is evened out from tick to tick. */
  private even(t: number, x: number, z: number): Moment {
    const m = this.settle(t, x, z), c = m.crowd;
    if (m.settled > 1) return m;
    const U = new Float64Array(c.n), V = new Float64Array(c.n), p = this.settle(t - 1, x, z), q = this.settle(t + 1, x, z);
    for (let i = 0; i < c.n; i++) {
      let u = 2 * (m.X[i] - c.x[i]), v = 2 * (m.Z[i] - c.z[i]), all = 2;
      for (const o of [p, q]) {
        const k = o.crowd.row.get(c.id[i]);
        if (k !== undefined) (u += o.X[k] - o.crowd.x[k]), (v += o.Z[k] - o.crowd.z[k]), all++;
      }
      (U[i] = c.x[i] + u / all), (V[i] = c.z[i] + v / all);
    }
    part(c, U, V, AGAIN, this.leave(c));
    (m.U = U), (m.V = V), (m.settled = 2);
    return m;
  }
  /** the way out of what stands near somebody */
  private leave(c: Crowd) {
    return (i: number, x: number, z: number, r: number, out: number[]) => {
      const p = c.party[i];
      for (const g of this.regions.values()) if (g && g.ground.x0 === p.x0 && g.ground.z0 === p.z0) {
        g.ground.leave(x - p.x0, z - p.z0, r, out);
        break;
      }
    };
  }
}
const EMPTY = new Float64Array(0);

/** how far ahead the player's way is followed (s), at which times on it regions are looked for */
const AHEADS = [1.5, 3, 4.5, 6];
/** m the place a tick was told for may lie off the player's at that time: at once, and more for every second it is ahead */
const OFF = 20, OFF_A_SECOND = 20;
/** m/s: faster nobody drives */
const FASTEST = 95;

/**
 * What is worked out and told next: `step` does one piece of work after the other, the nearest and soonest first, until
 * everything is told up to AHEAD seconds from now. After a jump the people of the player's own region come first; the
 * others follow, and the same ticks are told once more with everybody in them. A region may take a second and more, and
 * who is not told of is not to be seen: so before each of them all the seconds are told with those there are.
 */
export class Teller {
  private x = 0;
  private z = 0;
  private now = -1e18;
  private vx = 0;
  private vz = 0;
  private serial = -1;
  private hour = 'night';
  /** by tick: for which place it was told, how many regions were known there, and who */
  private readonly told = new Map<number, { x: number; z: number; known: number; ids: Set<number> }>();

  /** `ready(i, j)`: whether a region's sheets are here (if not it asks for them) */
  constructor(private readonly cast: Cast, private readonly ready: (i: number, j: number) => boolean) {
    cast.patient = true;
  }

  /** Where the player is at a second of the clock; another `serial` or hour: all is told anew. */
  at(x: number, z: number, now: number, serial: number, hour: string) {
    const dt = now - this.now;
    if (serial !== this.serial || hour !== this.hour || dt > 5 || dt < -1) this.told.clear(), (this.vx = 0), (this.vz = 0);
    else if (dt > 0.02) {
      // (his way: evened out over half a second)
      const f = Math.min(1, dt / 0.5), vx = this.vx + ((x - this.x) / dt - this.vx) * f, vz = this.vz + ((z - this.z) / dt - this.vz) * f, v = far(vx, vz), most = v > FASTEST ? FASTEST / v : 1;
      (this.vx = vx * most), (this.vz = vz * most);
    } else return;
    (this.x = x), (this.z = z), (this.now = now), (this.serial = serial), (this.hour = hour);
  }

  /** One piece of work at a second of the clock: what there is to tell now, `null` when nothing is left to do. */
  step(now: number): Tick | true | null {
    if (this.now < -1e17) return null;
    const { told } = this, first = Math.floor(now * TICKS), here = this.place(now), round = Cast.round(here[0], here[1], KNOWN);
    for (const t of told.keys()) if (t < first - 1) told.delete(t);
    // the region the player is in (as long as its sheets are on their way there is nothing to tell: no word is not "nobody")
    if (round.length && this.build(round[0])) return true;
    if (round.length && !this.known(here[0], here[1])) return null;
    // the seconds to come
    for (let t = first; t <= first + AHEAD * TICKS; t++) if (!this.right(t, now, false)) return this.tell(t);
    // the regions round him, and the same seconds with everybody
    for (const q of round) if (this.build(q)) return true;
    for (let t = first; t <= first + AHEAD * TICKS; t++) if (!this.right(t, now, true)) return this.tell(t);
    for (const s of AHEADS) for (const q of Cast.round(...this.place(now + s), KNOWN)) if (this.build(q)) return true;
    return null;
  }

  /** where the player will be */
  private place(at: number): [number, number] {
    const dt = Math.max(0, at - this.now);
    return [this.x + this.vx * dt, this.z + this.vz * dt];
  }
  /** Works a region out if it is not there yet and can be. (One that is there has been wanted again: the one that has not been for longest goes first.) */
  private build([i, j]: [number, number]) {
    const there = this.cast.regions.has(`${i}_${j}`);
    if (!there && !this.ready(i, j)) return false;
    this.cast.region(i, j);
    return !there;
  }
  /** how many regions are known of those whose people can be near a place */
  private known(x: number, z: number) {
    let n = 0;
    for (const [i, j] of Cast.round(x, z, KNOWN)) if (this.cast.regions.has(`${i}_${j}`)) n++;
    return n;
  }
  /** Whether a tick has been told for about the right place (and with everybody who is known now). */
  private right(t: number, now: number, whole: boolean) {
    const e = this.told.get(t), at = t / TICKS;
    if (!e) return false;
    const [x, z] = this.place(at);
    return far(e.x - x, e.z - z) < OFF + OFF_A_SECOND * Math.max(0, at - now) && (!whole || e.known >= this.known(e.x, e.z));
  }
  private tell(t: number): Tick {
    const [x, z] = this.place(t / TICKS), tick = this.cast.at(t, x, z, this.hour, this.told.get(t - 1)?.ids, this.vx, this.vz);
    this.told.set(t, { x, z, known: this.known(x, z), ids: new Set(tick.ids) });
    return tick;
  }
}
