// The level crossings: where streets lie across rails that trains run on, and when each of them is shut. That follows from
// the trains' timetable (`rails.ts`) and so from the shared clock alone: the arms, the lamps and the bell, the traffic
// (`timetable.ts`), whoever walks, all ask here and are told the same, and nothing is sent. DOM-free; only + − × ÷ and
// roots, as whatever the traffic goes by.
//
// For people on foot: `LevelCrossings.at(x, z)` is the crossing a place lies on (or −1), `shut(i, t)` whether nobody may
// step onto it at `t`; `Crossing.dx, dz, deep, wide` say how it lies.
import { HOLD, ROAD, type Roads, type Street } from '../format';
import { RAILS, along, courseOf } from './paths';
import { CAR, LATE, STEP, leaves, type Way } from './rails';

/**
 * s, as the rules for railways have it (鉄道に関する技術上の基準, 踏切警報機と遮断機): the bell and the lamps begin so long
 * before the train is there; the arms on the side one drives in on begin to come down after `ENTRY`, those one drives out
 * under after `EXIT`, and take `FALL`; so all is shut 20 s before the train. Once the last one is clear they go up.
 */
export const WARN = 30, ENTRY = 3, EXIT = 5, FALL = 5, CLEAR = 1.5, RISE = 4;
/** s: it is not opened for less than this between two trains */
const SPARE = 14;
/** m from the last rail within which one is on the crossing: the gates stand there (`tools/city/crossings.ts`) */
export const SIDE = 3.4;
/** m: crossings of one railway this near each other are one, with the same bell */
const ONE = 14;

/** the trains of a way as they pass a crossing: each `from` … `to` s after it has set out it is shut for it */
export interface Pass {
  /** the way's number, and what `leaves` asks for besides (`rails.ts`) */
  no: number;
  every: number;
  offset: number;
  from: number;
  to: number;
}
/** a street that leads over it: its number, and from where to where one is on the rails (m along its line) */
export interface Over {
  street: number;
  from: number;
  to: number;
}
export interface Crossing {
  /** its middle, the way its street leads there, half of what it takes up along the street and across it (m) */
  x: number;
  z: number;
  dx: number;
  dz: number;
  deep: number;
  wide: number;
  passes: Pass[];
  over: Over[];
  /** only service lanes lead over it: it has neither gates nor a bell */
  still?: boolean;
}

/** s after a train has set out until its middle is at a place of its way (it has stood wherever it stands before that) */
export function reaches(w: Way, s: number) {
  const n = w.t.length, i = Math.max(0, Math.min(n - 2, Math.floor(s / STEP))), d = Math.max(0, Math.min(STEP, s - i * STEP)), v0 = w.v[i], v1 = w.v[i + 1], span = (2 * STEP) / (v0 + v1), a = (v1 - v0) / span;
  // (`t` says when it comes to a place; it leaves it `span` before it comes to the next)
  if (d === 0) return w.t[i];
  return w.t[i + 1] - span + (2 * d) / (v0 + Math.sqrt(Math.max(0, v0 * v0 + 2 * a * d)));
}

/** Every place where a street on the ground lies across the ways' rails on the ground. */
export function levelCrossings(roads: Roads, ways: readonly Way[]): Crossing[] {
  const CELL = 64, at = new Map<number, number[]>(), key = (x: number, z: number) => (Math.floor(x / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;
  // (the ways' steps are 4 m long: a cell each, and its neighbours are asked)
  ways.forEach((w, k) => {
    for (let i = 1; i < w.on.length; i++) if (w.on[i] === 0 && w.on[i - 1] === 0) {
      const c = key(w.p[3 * i], w.p[3 * i + 1]), l = at.get(c);
      if (l) l.push(k, i);
      else at.set(c, [k, i]);
    }
  });
  interface Hit {
    street: number;
    way: number;
    /** m along the street and along the way; the place, the street's direction, half its width */
    s: number;
    u: number;
    x: number;
    z: number;
    dx: number;
    dz: number;
    wide: number;
  }
  const hits: Hit[] = [];
  roads.streets.forEach((q, street) => {
    if (q.level !== 0) return;
    let run = 0;
    for (let c = 2; c < q.line.length; c += 2) {
      const ax = q.line[c - 2] / 10, az = q.line[c - 1] / 10, bx = q.line[c] / 10, bz = q.line[c + 1] / 10, m = Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az));
      const i0 = Math.floor((Math.min(ax, bx) - STEP) / CELL), i1 = Math.floor((Math.max(ax, bx) + STEP) / CELL), j0 = Math.floor((Math.min(az, bz) - STEP) / CELL), j1 = Math.floor((Math.max(az, bz) + STEP) / CELL);
      if (m > 0) for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const l = at.get((i + 512) * 1024 + j + 512);
        if (l) for (let e = 0; e < l.length; e += 2) {
          const { p } = ways[l[e]], k = 3 * l[e + 1], cx = p[k - 3], cz = p[k - 2], ex = p[k] - cx, ez = p[k + 1] - cz, den = (bx - ax) * ez - (bz - az) * ex;
          if (den * den < 1e-6) continue;
          const f = ((cx - ax) * ez - (cz - az) * ex) / den, g = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / den;
          if (f >= 0 && f < 1 && g >= 0 && g < 1) hits.push({ street, way: l[e], s: run + f * m, u: (l[e + 1] - 1 + g) * STEP, x: ax + (bx - ax) * f, z: az + (bz - az) * f, dx: (bx - ax) / m, dz: (bz - az) / m, wide: (q.l + q.r) / 20 });
        }
      }
      run += m;
    }
  });
  // what lies next to each other is one crossing
  const groups: Hit[][] = [], near = (a: Hit, b: Hit) => (a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z) < ONE * ONE;
  for (const h of hits) {
    const mine = groups.filter((g) => g.some((o) => near(o, h)));
    if (!mine.length) groups.push([h]);
    else {
      mine[0].push(h);
      for (const g of mine.slice(1)) mine[0].push(...g), groups.splice(groups.indexOf(g), 1);
    }
  }
  return groups.map((g) => {
    // (one entry for each way over it: the two of a line with a terminus have the same number)
    const by = new Map<number, Pass>(), over: Over[] = [], n = g.length;
    for (const h of g) {
      const o = over.find((e) => e.street === h.street), half = (ways[h.way].line.cars * CAR) / 2, w = ways[h.way], from = reaches(w, Math.max(0, h.u - h.wide - half)) - WARN, to = reaches(w, Math.min((w.t.length - 1) * STEP, h.u + h.wide + half)) + CLEAR, p = by.get(h.way);
      if (o) (o.from = Math.min(o.from, h.s - SIDE)), (o.to = Math.max(o.to, h.s + SIDE));
      else over.push({ street: h.street, from: h.s - SIDE, to: h.s + SIDE });
      if (p) (p.from = Math.min(p.from, from)), (p.to = Math.max(p.to, to));
      else by.set(h.way, { no: w.no, every: w.every, offset: w.offset, from, to });
    }
    const passes = [...by.values()];
    const x = g.reduce((a, h) => a + h.x, 0) / n, z = g.reduce((a, h) => a + h.z, 0) / n, { dx, dz } = g[0];
    let deep = 0, wide = 0;
    for (const h of g) {
      const a = (h.x - x) * dx + (h.z - z) * dz, b = (h.z - z) * dx - (h.x - x) * dz;
      (deep = Math.max(deep, a < 0 ? -a : a)), (wide = Math.max(wide, (b < 0 ? -b : b) + h.wide));
    }
    return { x, z, dx, dz, deep: deep + SIDE, wide, passes, over, still: over.every((o) => roads.streets[o.street].cls === ROAD.lane) };
  });
}

/** m: no piece of a street shorter than this is left over beside a crossing; the stop line stands so far before the gate where the survey has none; within this of the gate its own is the crossing's */
const REST = 1.2, LINE = 2, OWN = 6;

/**
 * The streets as the lanes' module wants them (`weave`): cut where they lead over rails, so that what lies between the two
 * gates is a junction's middle, in which nobody stands, with a stop line on either side (`RAILS`). A street's first piece
 * keeps its number, the others come behind all streets.
 */
export function cut(roads: Roads, list: readonly Pick<Crossing, 'over'>[]): Roads {
  const streets = roads.streets.slice(), nodes = roads.nodes.slice(), on = new Map<number, (Over & { no: number })[]>();
  list.forEach((c, no) => {
    for (const o of c.over) (on.get(o.street) ?? on.set(o.street, []).get(o.street)!).push({ ...o, no });
  });
  for (const [i, zones] of on) {
    const s = roads.streets[i], c = courseOf(s), L = c.length;
    if (s.cls < ROAD.street || s.level !== 0) continue;
    zones.sort((p, q) => p.from - q.from);
    // the pieces: from where to where, between which nodes, over which crossing (−1 = none)
    const parts: { a: number; b: number; m: number; n: number; no: number }[] = [], node = (at: number) => {
      const [x, z] = along(c, at);
      return nodes.push({ x: 10 * x, z: 10 * z, signal: 0 }) - 1;
    };
    let at = 0, last = s.a;
    for (const { from, to, no } of zones) {
      const a = from < at + REST ? at : from, b = to > L - REST ? L : Math.max(to, a + REST);
      if (b <= a) continue;
      const m = a > at ? node(a) : last, n = b < L ? node(b) : s.b;
      if (a > at) parts.push({ a: at, b: a, m: last, n: m, no: -1 });
      parts.push({ a, b, m, n, no }), (at = b), (last = n);
    }
    if (at < L) parts.push({ a: at, b: L, m: last, n: s.b, no: -1 });
    parts.forEach((p, k) => {
      const long = p.b - p.a, line = [...along(c, p.a).slice(0, 2).map((v) => 10 * v)], first = k === 0, end = k === parts.length - 1, half = 5 * long;
      for (let u = 1; u < c.s.length - 1; u++) if (c.s[u] > p.a + 0.05 && c.s[u] < p.b - 0.05) line.push(s.line[2 * u], s.line[2 * u + 1]);
      line.push(...along(c, p.b).slice(0, 2).map((v) => 10 * v));
      const q: Street = { ...s, a: p.m, b: p.n, line, ma: p.no >= 0 ? half : first ? s.ma : 0, mb: p.no >= 0 ? half : end ? s.mb : 0, holds: [] };
      // (the arrows lie before the street's own ends)
      if (s.turn.length) q.turn = p.no >= 0 ? [] : s.turn.map((g, u) => ((u < s.fwd ? end : first) ? g : 255));
      if (s.y.length > 1) q.y = Array.from({ length: Math.max(2, Math.ceil(long / 4) + 1) }, (_, u, n = Math.max(2, Math.ceil(long / 4) + 1)) => {
        const f = ((p.a + (long * u) / (n - 1)) / L) * (s.y.length - 1), j = Math.min(s.y.length - 2, Math.floor(f));
        return s.y[j] + (s.y[j + 1] - s.y[j]) * (f - j);
      });
      if (p.no < 0) {
        // its stop lines, but for those of the crossings beside it, which are of another kind
        const before = parts[k - 1]?.no ?? -1, after = parts[k + 1]?.no ?? -1;
        for (const h of s.holds) {
          const d = h.at / 10;
          if (d < p.a - (first ? 1e9 : 0) || d > p.b + (end ? 1e9 : 0) || (h.kind === HOLD.stop && ((after >= 0 && !h.back && d > p.b - OWN) || (before >= 0 && h.back && d < p.a + OWN)))) continue;
          q.holds.push({ ...h, at: h.at - 10 * p.a });
        }
        const halt = (back: boolean, no: number, gate: number) => {
          const own = s.holds.find((h) => h.kind === HOLD.stop && h.back === back && Math.abs(h.at / 10 - gate) < OWN), d = own ? own.at / 10 : back ? gate + LINE : gate - LINE;
          q.holds.push({ at: 10 * (Math.min(p.b - 0.3, Math.max(p.a + 0.3, d)) - p.a), back, kind: RAILS, signal: no, phase: 0 });
        };
        if (after >= 0) halt(false, after, p.b);
        if (before >= 0 && !s.oneway) halt(true, before, p.a);
        q.holds.sort((g, h) => g.at - h.at);
      }
      if (first) streets[i] = q;
      else streets.push(q);
    });
  }
  return { ...roads, streets, nodes };
}

/** a time a crossing is shut, by the shared clock (s): the bell begins, the last train is clear */
export interface Shut {
  from: number;
  to: number;
}

/**
 * When the crossings are shut. The same for everybody at any moment, whenever and in whatever order it is asked (what is
 * kept here only saves work).
 */
export class LevelCrossings {
  /** of each crossing: the last time it was shut that began before `next`, which is when the one after it begins */
  private readonly last: (Shut & { next: number })[];
  private readonly spans: Shut[] = [];

  constructor(readonly list: readonly Crossing[]) {
    this.last = list.map(() => ({ from: NaN, to: NaN, next: NaN }));
  }

  /** The last time crossing `i` was shut that has begun by `t`; it is over when `to` <= t. */
  when(i: number, t: number): Readonly<Shut> {
    const l = this.last[i];
    if (t >= l.from && t < l.next) return l;
    // every train that shuts it from a while ago to a while ahead, the times that lie next to each other made one. So long
    // a while that the gaps before and after what is asked for are seen in it: many trains may follow each other closely.
    for (let back = 2.5, ahead = 1.5, tries = 0; tries < 8; tries++) {
      const n = this.trains(this.list[i].passes, t, back, ahead), { spans } = this;
      let first = true;
      (l.from = -Infinity), (l.to = -Infinity), (l.next = Infinity);
      for (let k = 0; k < n; k++) {
        const { from, to } = spans[k];
        if (k > 0 && from <= l.to + SPARE) l.to = Math.max(l.to, to);
        else if (from <= t) (first = k === 0), (l.from = from), (l.to = to);
        else {
          l.next = from;
          break;
        }
      }
      if (!first && l.next < Infinity) break;
      if (first) back += 2;
      if (l.next === Infinity) ahead += 2;
    }
    return l;
  }
  /** Fills `spans` with the times trains shut a crossing, from `back` of their intervals ago to `ahead` of them on, in order; how many. */
  private trains(passes: readonly Pass[], t: number, back: number, ahead: number) {
    const { spans } = this;
    let n = 0;
    for (const p of passes) {
      const a = t - back * p.every - p.to, b = t + ahead * p.every - p.from;
      for (let k = Math.floor((a - p.offset - LATE) / p.every); k * p.every + p.offset - LATE <= b; k++) {
        const s = leaves(p, k), q = (spans[n++] ??= { from: 0, to: 0 });
        (q.from = s + p.from), (q.to = s + p.to);
      }
    }
    // (they are few: put in order as they come)
    for (let a = 1; a < n; a++) for (let b = a; b > 0 && spans[b].from < spans[b - 1].from; b--) [spans[b - 1], spans[b]] = [spans[b], spans[b - 1]];
    return n;
  }

  /** whether nobody may go onto it: from the bell's first stroke until the last train is clear (−1, what `at` says where there is none: never shut) */
  shut(i: number, t: number) {
    return i >= 0 && t < this.when(i, t).to;
  }
  /** whether its bell begins within `s` s: who is on the way over it then is caught by the arms */
  soon(i: number, t: number, s: number) {
    return t + s >= (this.when(i, t) as Shut & { next: number }).next;
  }

  /** How far down its arms are, 0 … 1: those one drives in under, or the ones one drives out under (`exit`). */
  arm(i: number, t: number, exit: boolean) {
    const { from, to } = this.when(i, t), down = Math.min(1, Math.max(0, (Math.min(t, to) - from - (exit ? EXIT : ENTRY)) / FALL));
    return t < to ? down : Math.max(0, down - (t - to) / RISE);
  }

  /** The crossing a place lies on (`margin` m more on every side), −1 = none. */
  at(x: number, z: number, margin = 0) {
    return this.list.findIndex((c) => {
      const px = x - c.x, pz = z - c.z, a = px * c.dx + pz * c.dz, b = pz * c.dx - px * c.dz;
      return a * a < (c.deep + margin) * (c.deep + margin) && b * b < (c.wide + margin) * (c.wide + margin);
    });
  }
}
