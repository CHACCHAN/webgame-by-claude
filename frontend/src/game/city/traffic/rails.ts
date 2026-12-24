// The town's trains: where they run and when. The ways are sewn together from the survey's pieces of track, one for each
// direction of a line (trains keep to the left, too); the timetable follows from the shared clock alone, so everybody
// sees the same train at the same place and nothing is sent. DOM-free, and only + − × ÷ and roots in what says where a
// train is: those are the same to the last bit in every browser.
import { RELEASED } from '../../release';
import type { Track } from '../format';
import { roll } from './timetable';

/** where a line's trains stand: a station's place in the survey, and s */
export interface Stop {
  x: number;
  z: number;
  stay: number;
}
export interface Line {
  id: 'yamanote' | 'rapid' | 'sobu' | 'saikyo' | 'local';
  /** its tracks by the survey's names */
  names: RegExp;
  /** which of the ends of its tracks the ways are sewn from: near here */
  from: [x: number, z: number];
  /** … and the buffers of a terminus are there: its trains come in at that platform, stand for so long (s) and go out again */
  rest?: number;
  /** the game's train that runs there (`public/models/trains`), and how long it is (cars of 20 m) */
  model: string;
  cars: number;
  /** km/h; s from one train to the next */
  top: number;
  every: number;
  stops: Stop[];
}

/** (`** 2` may differ in the last bit from one engine to the next) */
const sq = (x: number) => x * x;
const at = (x: number, z: number, stay = 30): Stop => ({ x, z, stay });
const TAKADANOBABA = at(-525, -1432), YOYOGI = at(-741, 1801);
/** The JR's lines through the town. (The Odakyu and Keio lines wait for a train of theirs: none is run that is not.) */
export const JR: Line[] = [
  { id: 'yamanote', names: /^山手線/, from: [7, -3127], model: 'e235', cars: 11, top: 90, every: 240, stops: [at(-317, -2351), TAKADANOBABA, at(-883, -145), at(-903, 1075, 50), YOYOGI] },
  { id: 'rapid', names: /^(中央本線|JR中央線)/, from: [-3362, -670], model: 'e233', cars: 10, top: 95, every: 250, stops: [at(-870, 1075, 50), at(1830, 1640)] },
  { id: 'sobu', names: /^(中央緩行線|中央・総武緩行線)/, from: [-3362, -661], model: 'e231-sobu', cars: 10, top: 95, every: 290, stops: [at(-2347, -758), at(-1148, -88), at(-895, 1075, 45), YOYOGI, at(121, 2078), at(947, 2217), at(1850, 1620), at(2410, 877), at(3129, -188)] },
  // (its platforms lie further south than the others')
  { id: 'saikyo', names: /^(山手貨物線|JR埼京線|JR湘南新宿ライン|湘南新宿ライン)/, from: [59, -3193], model: 'e233-saikyo', cars: 10, top: 95, every: 330, stops: [at(-785, 1300, 50)] },
];
/**
 * The private line along the ward's north (高田馬場, 下落合, 中井) and beside the JR's to its terminus: it runs on the ground,
 * over a dozen level crossings (`crossings.ts`). Its train is the town's own (tools/blender/traffic/commuter.py), so it
 * waits for the owner's word with the town's other vehicles (switch `cityfleet`).
 */
export const LOCAL: Line = {
  id: 'local', names: /^西武(鉄道)?新宿線/, from: [-899, 523], rest: 120, model: 'commuter', cars: 8, top: 85, every: 300,
  stops: [at(-3354, -1757, 25), at(-2133, -1679, 25), at(-1296, -1775, 25), at(-558, -1350, 40)],
};
export const LINES: Line[] = RELEASED.cityfleet ? [...JR, LOCAL] : JR;

/** m between two places of a way that are kept; a car's length and the distance of its bogies */
export const STEP = 4, CAR = 20, BOGIES = 13.8;
/** m: two pieces' ends this near are one place; the longest tunnel or station that is bridged */
const JOIN = 0.8, GAP = 520;
/** m/s²: 3 km/h a second, what a driver brakes with, what a curve allows sideways (with its cant) */
const START = 0.83, BRAKE = 0.9, SIDE = 1.25;
/** s a train may be off its time */
export const LATE = 20;

/** a way of one direction: places every `STEP` m, and when a train that has set out passes them */
export interface Way {
  line: Line;
  /** 0: as sewn, 1: the other direction */
  dir: number;
  /** its number: its trains' dice go by it */
  no: number;
  /** places, x z y */
  p: Float64Array;
  /** 1 on a bridge, 2 where the survey has no track (a tunnel, under a station) */
  on: Uint8Array;
  /** m/s at each place, s on its way */
  v: Float64Array;
  t: Float64Array;
  /** m: where it stands, in the order of its way, and how long (s) */
  stops: { s: number; stay: number }[];
  /** s it stands at its way's end until it goes out again as the other way's next train (0: it leaves the map there) */
  rest: number;
  /** s from one train to the next; s its first one of each round sets out after the full `every` */
  every: number;
  offset: number;
}

interface Piece {
  pts: number[];
  level: number;
  used: boolean;
}
/** the way so far, its end last */
interface Walk {
  pts: number[];
  on: number[];
  end: [x: number, z: number, y: number];
  dx: number;
  dz: number;
}

/** the direction a piece's points leave its end `last` in (over some metres: the survey's first step can be tiny) */
function outward(p: number[], last: boolean): [number, number] {
  const n = p.length, a = last ? n - 3 : 0, d = last ? -3 : 3;
  let b = a + d;
  while (b + d >= 0 && b + d < n && sq(p[b] - p[a]) + sq(p[b + 1] - p[a + 1]) < 100) b += d;
  const x = p[a] - p[b], z = p[a + 1] - p[b + 1], l = Math.sqrt(x * x + z * z) || 1;
  return [x / l, z / l];
}

/** a piece joined to a way, from its end `last` on */
function join(w: Walk, q: Piece, last: boolean) {
  const n = q.pts.length / 3;
  q.used = true;
  for (let i = 0; i < n; i++) {
    const k = 3 * (last ? n - 1 - i : i);
    if (i === 0 && w.pts.length) continue;
    w.pts.push(q.pts[k], q.pts[k + 1], q.pts[k + 2]);
    w.on.push(q.level > 0 ? 1 : q.level < 0 ? 2 : 0);
  }
  const e = 3 * (last ? 0 : n - 1);
  w.end = [q.pts[e], q.pts[e + 1], q.pts[e + 2]];
  [w.dx, w.dz] = outward(q.pts, !last);
}

/** the next piece that lies against the way's end and leads on, the straightest */
function onward(w: Walk, pieces: Piece[]): boolean {
  let best: Piece | null = null, turned = false, most = 0.93;
  for (const q of pieces) for (const last of [false, true]) {
    if (q.used) continue;
    const k = last ? q.pts.length - 3 : 0;
    if (sq(q.pts[k] - w.end[0]) + sq(q.pts[k + 1] - w.end[1]) > JOIN * JOIN) continue;
    const [ox, oz] = outward(q.pts, last), d = -(ox * w.dx + oz * w.dz);
    if (d > most) (most = d), (best = q), (turned = last);
  }
  if (best) join(w, best, turned);
  return best !== null;
}

/** what a way's end and a piece's beginning beyond a gap have to do with each other: the square of how far they miss, or −1 */
function miss(w: Walk, q: Piece, last: boolean) {
  const k = last ? q.pts.length - 3 : 0, x = q.pts[k] - w.end[0], z = q.pts[k + 1] - w.end[1], d = Math.sqrt(x * x + z * z);
  if (d > GAP || d < 1e-6 || x * w.dx + z * w.dz < 0.72 * d) return -1;
  const [ox, oz] = outward(q.pts, last);
  if (-(ox * w.dx + oz * w.dz) < 0.3 || -(x * ox + z * oz) < 0.72 * d) return -1;
  const a = x * w.dz - z * w.dx, b = x * oz - z * ox;
  return a * a + b * b + 0.5 * d * d;
}

/** across a gap: a curve that leaves and arrives as the tracks do */
function over(w: Walk, q: Piece, last: boolean) {
  const k = last ? q.pts.length - 3 : 0, [x0, z0, y0] = w.end, x1 = q.pts[k], z1 = q.pts[k + 1], y1 = q.pts[k + 2], [ox, oz] = outward(q.pts, last);
  const d = Math.sqrt(sq(x1 - x0) + sq(z1 - z0)), n = Math.ceil(d / STEP);
  for (let i = 1; i <= n; i++) {
    const t = i / n, a = t * t * (3 - 2 * t), b = t * (1 - t) * (1 - t) * d, c = t * t * (t - 1) * d;
    w.pts.push(x0 + (x1 - x0) * a + w.dx * b - ox * c, z0 + (z1 - z0) * a + w.dz * b - oz * c, y0 + (y1 - y0) * t);
    w.on.push(2);
  }
  join(w, q, last);
}

/**
 * The tracks of a terminus, where all trains come in at one platform and go out again: from its buffers near `from` over
 * the points to where each of the two main tracks is met. One list for each: a piece, and whether from its last point on.
 */
function throat(all: readonly Piece[], main: readonly Piece[], [x, z]: Line['from']): [Piece, boolean][][] {
  const out: [Piece, boolean][][] = [];
  let first: Piece | null = null, end = false, near = 60 * 60;
  for (const q of all) for (const last of [false, true]) {
    const k = last ? q.pts.length - 3 : 0, d = sq(q.pts[k] - x) + sq(q.pts[k + 1] - z);
    if (d < near) (near = d), (first = q), (end = last);
  }
  const on = (list: [Piece, boolean][]) => {
    const [q, last] = list[list.length - 1], k = last ? 0 : q.pts.length - 3, [dx, dz] = outward(q.pts, !last);
    for (const o of all) for (const e of [false, true]) {
      const i = e ? o.pts.length - 3 : 0, [ox, oz] = outward(o.pts, e);
      if (list.some((l) => l[0] === o) || sq(o.pts[i] - q.pts[k]) + sq(o.pts[i + 1] - q.pts[k + 1]) > JOIN * JOIN || -(ox * dx + oz * dz) < 0.93) continue;
      if (main.includes(o)) return void out.push(list);
      if (list.length < 6) on([...list, [o, e]]);
    }
  };
  if (first) on([[first, end]]);
  return out;
}

/** Both tracks of a line, sewn together from the end near `from` on (none when the survey has too little of it). */
export function sew(tracks: readonly Track[], names: readonly string[], line: Pick<Line, 'names' | 'from' | 'rest'>): { p: number[]; on: number[] }[] {
  const mine = tracks.filter((t) => t.pts.length >= 6 && line.names.test(names[t.name] ?? '')), all: Piece[] = mine.map((t) => ({ pts: t.pts, level: t.level, used: false }));
  const pieces = all.filter((_, i) => mine[i].main), walks: Walk[] = [];
  if (line.rest) for (const list of throat(all, pieces, line.from).slice(0, 2)) {
    const w: Walk = { pts: [], on: [], end: [0, 0, 0], dx: 0, dz: 0 };
    for (const [q, last] of list) join(w, q, last);
    walks.push(w);
  }
  if (line.rest && walks.length < 2) return [];
  while (walks.length < 2) {
    let best: Piece | null = null, turned = false, near = 200 * 200;
    for (const q of pieces) for (const last of [false, true]) {
      const k = last ? q.pts.length - 3 : 0, d = sq(q.pts[k] - line.from[0]) + sq(q.pts[k + 1] - line.from[1]);
      if (!q.used && d < near) (near = d), (best = q), (turned = last);
    }
    if (!best) return [];
    const w: Walk = { pts: [], on: [], end: [0, 0, 0], dx: 0, dz: 0 };
    join(w, best, turned);
    walks.push(w);
  }
  for (;;) {
    for (const w of walks) while (onward(w, pieces));
    // both stand before a gap: the pair of tracks beyond it that they miss least (squared: tracks side by side do not cross)
    const [a, b] = walks, ends: [Piece, boolean][] = [];
    for (const q of pieces) if (!q.used) ends.push([q, false], [q, true]);
    let least = Infinity, to: [Piece, boolean][] = [];
    for (const i of ends) {
      const m = miss(a, ...i);
      if (m < 0) continue;
      for (const j of ends) {
        if (j[0] === i[0]) continue;
        const o = miss(b, ...j);
        if (o >= 0 && m + o < least) (least = m + o), (to = [i, j]);
      }
    }
    if (!to.length) break;
    over(a, ...to[0]), over(b, ...to[1]);
  }
  return walks.map((w) => ({ p: w.pts, on: w.on }));
}

/** places every `STEP` m along a line of points, its corners rounded a little */
function even(p: number[], on: number[]): Pick<Way, 'p' | 'on'> {
  const out: number[] = [p[0], p[1], p[2]], kind: number[] = [on[0]];
  let left = STEP;
  for (let i = 3; i < p.length; i += 3) {
    let x = p[i - 3], z = p[i - 2], y = p[i - 1], d = Math.sqrt(sq(p[i] - x) + sq(p[i + 1] - z));
    while (d >= left) {
      const f = left / d;
      (x += (p[i] - x) * f), (z += (p[i + 1] - z) * f), (y += (p[i + 2] - y) * f), (d -= left), (left = STEP);
      out.push(x, z, y), kind.push(on[i / 3]);
    }
    left -= d;
  }
  let a = Float64Array.from(out), b = a.slice();
  for (let k = 0; k < 4; k++) {
    for (let i = 3; i < a.length - 3; i++) b[i] = (a[i - 3] + 2 * a[i] + a[i + 3]) / 4;
    [a, b] = [b, a];
    for (let i = 0; i < 3; i++) (b[i] = a[i]), (b[a.length - 1 - i] = a[a.length - 1 - i]);
  }
  return { p: a, on: Uint8Array.from(kind) };
}

/** a way run the other way round */
function round(w: Pick<Way, 'p' | 'on'>): Pick<Way, 'p' | 'on'> {
  const n = w.on.length, p = new Float64Array(3 * n), on = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) p[3 * i + k] = w.p[3 * (n - 1 - i) + k];
    on[i] = w.on[n - 1 - i];
  }
  return { p, on };
}

/** how fast a train goes where, and when it is there: curves, stops, and what it can pull and brake */
function time(line: Line, dir: number, w: Pick<Way, 'p' | 'on'>): Way {
  // (at a terminus it stands with its end some metres before the buffers: its middle sets out from there, and comes no further)
  const { p, on } = w, half = Math.ceil((line.cars * CAR) / 2 / STEP), home = line.rest ? half + 2 : 0, n = on.length - (dir ? home : 0), first = dir ? 0 : home, v = new Float64Array(n), t = new Float64Array(n), top = line.top / 3.6;
  // (a chord of 2 × 24 m: the survey's own corners are no curves)
  const R = 6, tight = new Float64Array(n).fill(top);
  for (let i = R; i < Math.min(n, on.length - R); i++) {
    const ax = p[3 * i] - p[3 * (i - R)], az = p[3 * i + 1] - p[3 * (i - R) + 1], bx = p[3 * (i + R)] - p[3 * i], bz = p[3 * (i + R) + 1] - p[3 * i + 1];
    const l = Math.sqrt((ax * ax + az * az) * (bx * bx + bz * bz)) || 1, turn = Math.abs(ax * bz - az * bx) / l / (R * STEP);
    if (turn > 1e-5) tight[i] = Math.min(top, Math.sqrt(SIDE / turn));
  }
  // (the whole train keeps to the curve's speed: its middle stands for it)
  for (let i = 0; i < n; i++) {
    let m = top;
    for (let k = Math.max(0, i - half); k <= Math.min(n - 1, i + half); k++) m = Math.min(m, tight[k]);
    v[i] = m;
  }
  const stops = line.stops.map((q) => {
    let best = 0, d = Infinity;
    for (let i = 0; i < n; i++) {
      const e = sq(p[3 * i] - q.x) + sq(p[3 * i + 1] - q.z);
      if (e < d) (d = e), (best = i);
    }
    return { s: best * STEP, stay: q.stay, d };
  }).filter((q) => q.d < 80 * 80 && q.s > half * STEP && q.s < (n - 1 - half) * STEP).sort((a, b) => a.s - b.s).map(({ s, stay }) => ({ s, stay }));
  for (const q of stops) v[q.s / STEP] = 0;
  if (home) v[dir ? n - 1 : first] = 0;
  for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(sq(v[i - 1]) + 2 * START * STEP));
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(sq(v[i + 1]) + 2 * BRAKE * STEP));
  // (`t`: when it comes to a place; where it stands it leaves `stay` later)
  for (let i = first + 1; i < n; i++) t[i] = t[i - 1] + (stops.find((q) => q.s === (i - 1) * STEP)?.stay ?? 0) + (2 * STEP) / (v[i - 1] + v[i]);
  return { line, dir, no: 0, p, on, v, t, stops, rest: dir && line.rest ? line.rest : 0, every: line.every, offset: 0 };
}

/** Every line's two ways with their timetable. */
export function railways(tracks: readonly Track[], names: readonly string[], lines: readonly Line[] = LINES): Way[] {
  const out: Way[] = [];
  lines.forEach((line, i) => {
    const both = sew(tracks, names, line).map((w) => even(w.p, w.on));
    if (both.length < 2) return;
    // which of the two has the other on its right, half way along: that one is run as it was sewn
    const [a, b] = both, k = 3 * (a.on.length >> 1), x = a.p[k], z = a.p[k + 1], dx = a.p[k + 3] - x, dz = a.p[k + 4] - z;
    let d = Infinity, side = 0;
    for (let q = 0; q < b.p.length; q += 3) {
      const e = sq(b.p[q] - x) + sq(b.p[q + 1] - z);
      if (e < d) (d = e), (side = (b.p[q] - x) * -dz + (b.p[q + 1] - z) * dx);
    }
    const ways = side > 0 ? [time(line, 0, a), time(line, 1, round(b))] : [time(line, 0, b), time(line, 1, round(a))];
    for (const w of ways) {
      (w.no = out.length), (w.offset = Math.floor(roll(i, w.dir, 0x7e41) * line.every));
      out.push(w);
    }
    // (out of a terminus goes the train that has come in there)
    if (line.rest) (ways[0].no = ways[1].no), (ways[0].offset = ways[1].offset + whole(ways[1]));
  });
  return out;
}

/** m along the way at `t` s after setting out (−1: not on it), and how fast (m/s) */
export interface Run {
  s: number;
  v: number;
}
/** s from setting out until it is gone from its way */
const whole = (w: Way) => w.t[w.t.length - 1] + w.rest;
export function run(w: Way, t: number, out: Run): Run {
  const n = w.t.length;
  out.s = -1;
  out.v = 0;
  if (!(t >= 0) || t > whole(w)) return out;
  if (t >= w.t[n - 1] && w.rest) return (out.s = (n - 1) * STEP), out;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (w.t[m] <= t) lo = m;
    else hi = m;
  }
  const v0 = w.v[lo], v1 = w.v[hi], span = (2 * STEP) / (v0 + v1), left = t - (w.t[hi] - span);
  // (it still stands)
  if (left < 0) return (out.s = lo * STEP), out;
  const a = (v1 - v0) / span;
  out.s = lo * STEP + left * (v0 + 0.5 * a * left);
  out.v = v0 + a * left;
  return out;
}

/** a train on its way: which one it is, and where its middle is */
export interface Train {
  way: number;
  /** counts the trains of its way since the clock's beginning */
  k: number;
  s: number;
  v: number;
}
const _run: Run = { s: 0, v: 0 };
/** s the train `k` of a way sets out at (the shared clock) */
export const leaves = (way: Pick<Way, 'no' | 'every' | 'offset'>, k: number) => k * way.every + way.offset + Math.floor(roll(k % 1048576, way.no, 0x51d) * (2 * LATE + 1)) - LATE;
/** Every train on its way at a second of the shared clock. */
export function trains(ways: readonly Way[], now: number, out: Train[] = []): Train[] {
  let n = 0;
  ways.forEach((way, w) => {
    const { every } = way, from = Math.floor((now - whole(way) - way.offset - LATE) / every), to = Math.ceil((now - way.offset + LATE) / every);
    for (let k = from; k <= to; k++) {
      run(way, now - leaves(way, k), _run);
      if (_run.s < 0) continue;
      const t = (out[n++] ??= { way: 0, k: 0, s: 0, v: 0 });
      (t.way = w), (t.k = k), (t.s = _run.s), (t.v = _run.v);
    }
  });
  out.length = n;
  return out;
}

/** a place on a way: x, z, y (straight on beyond its ends) */
export function spot(w: Way, s: number, out: Float64Array, o = 0) {
  const n = w.on.length, i = Math.max(0, Math.min(n - 2, Math.floor(s / STEP))), f = s / STEP - i, q = 3 * i, { p } = w;
  for (let k = 0; k < 3; k++) out[o + k] = p[q + k] + (p[q + 3 + k] - p[q + k]) * f;
}
/** what is under it: 0 ballast, 1 a bridge, 2 a tunnel or a station */
export const under = (w: Way, s: number) => w.on[Math.max(0, Math.min(w.on.length - 1, Math.round(s / STEP)))];

/** a train as it is heard: the part of it that is nearest */
export interface Heard {
  /** the same for as long as it runs */
  id: number;
  x: number;
  z: number;
  /** m from the listener to that part, m/s */
  d: number;
  v: number;
  /** 1: that part is on a bridge */
  bridge: number;
  /** m its front is past the joint of the rails that is nearest to that part */
  past: number;
  cars: number;
}
/** m from one joint of the rails to the next */
const RAIL = 25;
const _e = new Float64Array(6);
/** The trains within `reach` m of somebody that are not under the ground (`deep`: by way and place), the nearest first; how many. */
export function heard(ways: readonly Way[], list: readonly Train[], deep: readonly Uint8Array[], eye: { x: number; y: number; z: number }, reach: number, out: Heard[]): number {
  let n = 0;
  for (const t of list) {
    const w = ways[t.way], half = (w.line.cars * CAR) / 2, long = (w.on.length - 1) * STEP;
    spot(w, t.s, _e);
    if (Math.hypot(_e[0] - eye.x, _e[1] - eye.z) > reach + half) continue;
    let d = reach, s = -1;
    for (let a = Math.max(0, t.s - half), end = Math.min(long, t.s + half); a < end; a += CAR / 2) {
      if (deep[t.way][Math.round(a / STEP)]) continue;
      const b = Math.min(end, a + CAR / 2);
      spot(w, a, _e), spot(w, b, _e, 3);
      const dx = _e[3] - _e[0], dz = _e[4] - _e[1], f = Math.max(0, Math.min(1, ((eye.x - _e[0]) * dx + (eye.z - _e[1]) * dz) / (dx * dx + dz * dz || 1)));
      const e = Math.hypot(_e[0] + dx * f - eye.x, _e[1] + dz * f - eye.z, _e[2] + (_e[5] - _e[2]) * f - eye.y);
      if (e < d) (d = e), (s = a + (b - a) * f);
    }
    if (s < 0) continue;
    const h = (out[n] ??= { id: 0, x: 0, z: 0, d: 0, v: 0, bridge: 0, past: 0, cars: 0 });
    spot(w, s, _e);
    (h.id = 1 + t.way + ways.length * (t.k % 65536)), (h.x = _e[0]), (h.z = _e[1]), (h.d = d), (h.v = t.v), (h.bridge = under(w, s) === 1 ? 1 : 0), (h.past = t.s + half - RAIL * Math.round(s / RAIL)), (h.cars = w.line.cars);
    // (they are few: each is put into its place among them)
    for (let k = n++; k > 0 && out[k - 1].d > h.d; k--) (out[k] = out[k - 1]), (out[k - 1] = h);
  }
  return n;
}

/** the bodies' clock is so much faster or slower than the real one while it is off; further off than this (s) it jumps */
const EASE = 0.15, LOST = 0.4;
/**
 * The moment the trains' bodies stand at: it runs with the physics' steps and only eases after the frames' clock. A frame
 * is now one step and now eight; bodies that followed the frames went at several times the train's speed in some steps,
 * and whoever they met flew off at that (a tank at 280 km/h, 15 m high).
 */
export class Steady {
  time = NaN;
  private due = NaN;
  /** A frame at `now` (s of the shared clock). True: the bodies are put where the trains are now, at once (`free`: there are none yet). */
  frame(now: number, free: boolean): boolean {
    this.due = now;
    if (!free && Math.abs(now - this.time) < LOST) return false;
    this.time = now;
    return true;
  }
  /** a step of the physics */
  step(dt: number): number {
    this.due += dt;
    return (this.time += dt + Math.min(EASE * dt, Math.max(-EASE * dt, this.due - this.time - dt)));
  }
}
