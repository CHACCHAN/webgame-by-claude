// From the doors' dice to the picture: everybody near a place at a half second of the clock all players share.
// `people.worker.ts` runs this a few seconds ahead of the clock, the tests and tools run it without a worker.
//
// What it says about somebody depends neither on when one began to listen nor on where one stands: his way follows from
// the door he came out of (`trips.ts`), and how he gives way from who is within a few metres of him (`ease.ts`).
import type { Roads, Sheet } from '../format';
import { SHEET, TILE } from '../format';
import { Crowd, give, part } from './ease';
import { RIM, Streets, far } from './ground';
import type { Places } from './places';
import { FAR, NEAR, TICKS, type Tick } from './told';
import { Region } from './trips';

/** m round a place that must be known so that all within FAR are right; what is worked out beyond it, so that the next place needs nothing new */
const KNOWN = FAR + 15, SPARE = 35;
/** the ticks before and after over which one steps aside, and their weights; how often who is too near is pushed apart, and again when that has been made even */
const EVEN = [1, 2, 3, 2, 1], HALF = 2, ROUNDS = 8, AGAIN = 3;
/** ticks that are kept; regions that are kept */
const KEEP = 24, REGIONS = 10;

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

export class Cast {
  readonly streets: Streets;
  readonly regions = new Map<string, Region | null>();
  private moments: Moment[] = [];
  private hour = '';

  /** `sheet`: the survey's sheets (null: there is none there) */
  constructor(roads: Roads, private readonly places: Places, private readonly sheet: (i: number, j: number) => Sheet | null) {
    this.streets = new Streets(roads);
  }

  /** the regions whose people can be near a place, the nearest first */
  static round(x: number, z: number, r = KNOWN + SPARE): [number, number][] {
    const out: [number, number, number][] = [], m = r + RIM * TILE;
    for (let j = Math.floor((z - m) / SHEET); j <= Math.floor((z + m) / SHEET); j++) for (let i = Math.floor((x - m) / SHEET); i <= Math.floor((x + m) / SHEET); i++) {
      const d = far(Math.max(0, i * SHEET - x, x - (i + 1) * SHEET), Math.max(0, j * SHEET - z, z - (j + 1) * SHEET));
      if (d < m) out.push([i, j, d]);
    }
    return out.sort((a, b) => a[2] - b[2]).map(([i, j]) => [i, j]);
  }
  /** Works a region out (its own sheet and those round it must be there). */
  region(i: number, j: number) {
    const k = `${i}_${j}`;
    let r = this.regions.get(k);
    if (r === undefined) {
      r = this.sheet(i, j) ? new Region(i, j, this.sheet, this.streets, this.places) : null;
      this.regions.set(k, r);
      this.moments = [];
      if (this.regions.size > REGIONS) this.regions.delete(this.regions.keys().next().value!);
    } else this.regions.delete(k), this.regions.set(k, r);
    return r;
  }

  /** Everybody within NEAR m of a place at tick `t`, and who was told before (`also`) within FAR. */
  at(t: number, x: number, z: number, hour: string, also?: ReadonlySet<number>): Tick {
    if (hour !== this.hour) (this.hour = hour), (this.moments = []);
    const now = this.even(t, x, z), before = this.even(t - 1, x, z), after = this.even(t + 1, x, z), c = now.crowd, ids: number[] = [], data: number[] = [];
    for (let i = 0; i < c.n; i++) {
      const X = now.U[i], Z = now.V[i], d = far(X - x, Z - z), id = c.id[i];
      if (d > FAR || (d > NEAR && !also?.has(id)) || !c.there[i]) continue;
      const p = before.crowd.row.get(id), q = after.crowd.row.get(id), s = ((p === undefined ? 0 : 1) + (q === undefined ? 0 : 1)) / TICKS;
      const vx = s ? ((q === undefined ? X : after.U[q]) - (p === undefined ? X : before.U[p])) / s : 0, vz = s ? ((q === undefined ? Z : after.V[q]) - (p === undefined ? Z : before.V[p])) / s : 0, v = Math.sqrt(vx * vx + vz * vz);
      // (the way he goes; the less he walks the more the way he looks)
      const f = Math.min(1, v / 0.6) * Math.max(0, 1 - 2 * c.still[i]), w = f * f * (3 - 2 * f), a = Math.atan2(c.fx[i], c.fz[i]);
      let h = a;
      if (w > 0 && v > 0) {
        const e = Math.atan2(vx, vz) - a;
        h = a + (e - 2 * Math.PI * Math.round(e / (2 * Math.PI))) * w;
        h -= 2 * Math.PI * Math.round(h / (2 * Math.PI));
      }
      ids.push(id), data.push(X, Z, h, v, c.mode[i], c.kind[i], c.there[i], c.head[i]);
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
    const r = KNOWN + SPARE, crowd = new Crowd(), s = t / TICKS;
    for (const [i, j] of Cast.round(x, z, r)) {
      const g = this.region(i, j);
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
