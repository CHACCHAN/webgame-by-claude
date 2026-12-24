// What holds the town's bridges up and stands on them: columns with their beams where the ground leaves room for them,
// girders, the joints between two spans, the barrier between the expressway's two directions, its lamps, the walls that
// close a ramp where it comes down. Every column is held against the ground: none stands on a carriageway, on a track, in
// a house or in the way of a street that passes below.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { EDGE, FLOOR, KIND, PART, type Part } from '../../src/game/city/format';
import { cut as cutTiles, thin } from './arcs';
import { AREA, TILE } from './area';
import type { Files, Window } from './cover';
import { lengthTo, on, type Band } from './express';
import { signposts } from './exits';
import type { End, Group, Lattice, Run, Stock, Strip, TileFloors } from './floors';
import { SPAN, Strips, along, place } from './spans';
import { hash, turn } from './streets';

const TX = (AREA.x1 - AREA.x0) / TILE, GX = (AREA.x1 - AREA.x0) / 2 + 1;
/** the kinds a floor is made of, half a metre a cell, in a window */
export interface Cells { v: Window; kinds: Uint8Array }
export interface Express { bands: Band[]; find: Strips }

/** The ground under everything: its kinds, houses and height, read piece by piece. */
export class Under {
  private readonly parts = new Map<number, { kinds: Uint8Array; built: Uint8Array }>();
  private readonly lattice: Int16Array;
  private readonly lines = new Map<number, number[]>();
  /** … and the streets' alone: no tracks, nothing of the expressway */
  private readonly streets = new Map<number, number[]>();
  /** where streets meet */
  private readonly nodes = new Map<number, number[]>();
  constructor(private readonly files: Files, stock: Stock, private readonly decks: Strips) {
    this.lattice = new Int16Array(new Uint8Array(readFileSync(path.join(stock.work, 'height.bin'))).buffer);
    const line = (l: number[], room: number, into = this.lines) => {
      for (let i = 0; i + 3 < l.length; i += 2) {
        const n = Math.max(1, Math.ceil(Math.hypot(l[i + 2] - l[i], l[i + 3] - l[i + 1]) / 6));
        for (let k = 0; k < n; k++) {
          const ax = l[i] + ((l[i + 2] - l[i]) * k) / n, az = l[i + 1] + ((l[i + 3] - l[i + 1]) * k) / n, bx = l[i] + ((l[i + 2] - l[i]) * (k + 1)) / n, bz = l[i + 1] + ((l[i + 3] - l[i + 1]) * (k + 1)) / n, c = this.cell((ax + bx) / 2, (az + bz) / 2);
          (into.get(c) ?? into.set(c, []).get(c)!).push(ax, az, bx, bz, room);
        }
      }
    };
    // (what runs on the ground there: tracks, and the ways across yards that no kerb shows)
    for (const r of stock.rails) if (r.level <= 0) line(r.line, 1.9);
    for (const e of stock.edges) if (e.level === 0 && e.cls !== 'walk') {
      const room = Math.max(e.cls === 'lane' ? 1.7 : 2.2, (e.fwd + e.back) * 1.55 + 0.4);
      line(e.line, room);
      if (e.cls !== 'motorway') line(e.line, room, this.streets);
    }
    for (const e of stock.edges) if (e.level === 0 && e.cls !== 'walk' && e.cls !== 'lane') for (const [x, z] of [[e.line[0], e.line[1]], [e.line.at(-2)!, e.line.at(-1)!]]) (this.nodes.get(this.cell(x, z)) ?? this.nodes.set(this.cell(x, z), []).get(this.cell(x, z))!).push(x, z);
  }
  private cell(x: number, z: number) {
    return Math.floor((z - AREA.z0) / 12) * 4096 + Math.floor((x - AREA.x0) / 12);
  }
  /** how near the middle of a track or a way comes to a place, less the room that needs (m) */
  clear(x: number, z: number) {
    return this.off(this.lines, x, z);
  }
  /** the same of the streets alone: less than 0 in a street's lanes */
  lanes(x: number, z: number) {
    return this.off(this.streets, x, z);
  }
  private off(lines: ReadonlyMap<number, number[]>, x: number, z: number) {
    let best = Infinity;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const l = lines.get(this.cell(x + a * 12, z + b * 12));
      if (l) for (let i = 0; i < l.length; i += 5) {
        const dx = l[i + 2] - l[i], dz = l[i + 3] - l[i + 1], t = Math.min(1, Math.max(0, ((x - l[i]) * dx + (z - l[i + 1]) * dz) / (dx * dx + dz * dz || 1)));
        best = Math.min(best, Math.hypot(l[i] + dx * t - x, l[i + 1] + dz * t - z) - l[i + 4]);
      }
    }
    return best;
  }
  private at(x: number, z: number) {
    const i = Math.floor((x - AREA.x0) * 2), j = Math.floor((z - AREA.z0) * 2), a = i >> 9, b = j >> 9, k = b * 64 + a;
    let p = this.parts.get(k);
    if (!p) {
      const v = { i0: a * 512, j0: b * 512, w: 512, h: 512 };
      this.parts.set(k, (p = { kinds: this.files.read('surface.bin', v), built: this.files.read('built.bin', v) }));
    }
    return { p, q: (j & 511) * 512 + (i & 511) };
  }
  kind(x: number, z: number) {
    const { p, q } = this.at(x, z);
    return p.kinds[q];
  }
  built(x: number, z: number) {
    const { p, q } = this.at(x, z);
    return p.built[q] >= 100;
  }
  height(x: number, z: number) {
    const u = (x - AREA.x0) / 2, v = (z - AREA.z0) / 2, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * GX + i, y = this.lattice;
    return ((y[k] * (1 - a) + y[k + 1] * a) * (1 - b) + (y[k + GX] * (1 - a) + y[k + GX + 1] * a) * b) / 100;
  }
  /** the highest thing under a deck at `y` that something has to pass over: the ground, or a lower deck; and how much room it needs over it (m) */
  below(x: number, z: number, y: number): { y: number; room: number } {
    const k = this.kind(x, z);
    let best = { y: this.height(x, z), room: k === KIND.road || k === KIND.tarred ? 4.7 : k === KIND.ballast ? 5.5 : k === KIND.water ? 1.5 : 2.6 };
    for (const h of this.decks.at(x, z)) if (h.y < y - 2 && h.y > best.y + 1) best = { y: h.y, room: this.decks.list[h.n].t === SPAN.rail ? 5.5 : 4.7 };
    return best;
  }
  /** the free height over a place at `y` up to the next deck (m) */
  over(x: number, z: number, y: number) {
    let best = Infinity;
    for (const h of this.decks.at(x, z)) if (h.y > y + 1.5 && h.in > -2.8) best = Math.min(best, h.y - y - 1.5);
    return best;
  }
  /** is a place well away from every junction? */
  private apart(x: number, z: number) {
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const l = this.nodes.get(this.cell(x + a * 12, z + b * 12)) ?? [];
      for (let i = 0; i < l.length; i += 2) if (Math.hypot(l[i] - x, l[i + 1] - z) < 11) return false;
    }
    return true;
  }
  /**
   * room for a column: `w` across and `l` along (dx, dz), under a deck at `y`. `asphalt`: on a carriageway too, where no
   * lane of any street runs and none can turn (it gets a base there that says so)
   */
  free(x: number, z: number, dx: number, dz: number, w: number, l: number, y: number, asphalt = false) {
    if (asphalt && (this.clear(x, z) < Math.max(w, l) / 2 + 0.9 || !this.apart(x, z))) return false;
    const m = 0.35, a = w / 2 + m, b = l / 2 + m, p = Math.max(2, Math.ceil((2 * a) / 0.5)), q = Math.max(2, Math.ceil((2 * b) / 0.5));
    if (this.clear(x, z) < Math.max(w, l) / 2 + 0.1) return false;
    for (let j = 0; j <= q; j++) for (let i = 0; i <= p; i++) {
      const u = -a + (2 * a * i) / p, v = -b + (2 * b * j) / q, X = x - dz * u + dx * v, Z = z + dx * u + dz * v, k = this.kind(X, Z);
      if ((k === KIND.road && !asphalt) || k === KIND.void || this.built(X, Z)) return false;
    }
    const g = this.height(x, z);
    return !this.decks.at(x, z).some((h) => h.y > g + 0.6 && h.y < y - 1.2 && h.in > -a - 0.4);
  }
}

/** Puts the pieces where they belong: into the tile of their first point, long ones cut at the tiles' sides. */
export class Pieces {
  readonly count: Record<number, number> = {};
  constructor(private readonly zone: Uint8Array, private readonly tile: (i: number, j: number) => TileFloors) {}
  /** x, z, y (m) */
  put(t: number, p: number[], pts: number[]) {
    const i = Math.floor((pts[0] - AREA.x0) / TILE), j = Math.floor((pts[1] - AREA.z0) / TILE);
    if (i < 0 || j < 0 || i >= TX || !this.zone[j * TX + i]) return;
    const part: Part = { t, p: p.map(Math.round), pts: pts.map((v, k) => Math.round((v - (k % 3 === 0 ? AREA.x0 + i * TILE : k % 3 === 1 ? AREA.z0 + j * TILE : 0)) * 100)) };
    this.tile(i, j).parts.push(part);
    this.count[t] = (this.count[t] ?? 0) + 1;
  }
  /** … into every tile its points come near to */
  spread(t: number, p: number[], pts: number[], near = 16) {
    const done = new Set<number>();
    for (let q = 0; q < pts.length; q += 3) for (const [a, b] of [[0, 0], [near, near], [-near, near], [near, -near], [-near, -near]]) {
      const i = Math.floor((pts[q] + a - AREA.x0) / TILE), j = Math.floor((pts[q + 1] + b - AREA.z0) / TILE);
      if (i < 0 || j < 0 || i >= TX || !this.zone[j * TX + i] || done.has(j * TX + i)) continue;
      done.add(j * TX + i), this.tile(i, j).parts.push({ t, p: p.map(Math.round), pts: pts.map((v, k) => Math.round((v - (k % 3 === 0 ? AREA.x0 + i * TILE : k % 3 === 1 ? AREA.z0 + j * TILE : 0)) * 100)) });
    }
    this.count[t] = (this.count[t] ?? 0) + 1;
  }
  /** a line, thinned where it runs straight and even (`y` of a place), cut at the tiles' sides */
  line(t: number, p: number[], pts: number[], y: (x: number, z: number) => number, least = 0.3) {
    if (pts.length < 4) return;
    for (const c of cutTiles(thin({ left: 0, right: 0, closed: false, pts: Float64Array.from(pts) }, 0.03).pts, TILE, AREA.x0, AREA.z0)) {
      const q: number[] = [], long: number[] = [];
      // (a long straight piece takes the deck's rise between its ends too)
      for (let k = 0; k + 2 < c.pts.length; k += 2) {
        const ax = c.pts[k], az = c.pts[k + 1], bx = c.pts[k + 2], bz = c.pts[k + 3], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 8));
        for (let m = k ? 1 : 0; m <= n; m++) long.push(ax + ((bx - ax) * m) / n, az + ((bz - az) * m) / n);
      }
      for (let k = 0; k < long.length; k += 2) q.push(long[k], long[k + 1], y(long[k], long[k + 1]));
      let L = 0;
      for (let k = 3; k < q.length; k += 3) L += Math.hypot(q[k] - q[k - 3], q[k + 1] - q[k - 2]);
      // (its first point may lie on the side of the next tile: the piece is this one's)
      if (L < least) continue;
      const i = c.i, j = c.j;
      if (i < 0 || j < 0 || i >= TX || !this.zone[j * TX + i]) continue;
      this.tile(i, j).parts.push({ t, p: p.map(Math.round), pts: lean(q).map((v, k) => Math.round((v - (k % 3 === 0 ? AREA.x0 + i * TILE : k % 3 === 1 ? AREA.z0 + j * TILE : 0)) * 100)) });
      this.count[t] = (this.count[t] ?? 0) + 1;
    }
  }
}
/** leaves out the points of a line that lie on the way between their neighbours (3 cm) */
function lean(q: number[]): number[] {
  const n = q.length / 3, keep = new Uint8Array(n), stack: [number, number][] = [[0, n - 1]];
  keep[0] = keep[n - 1] = 1;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let worst = 0.03, m = -1;
    for (let i = a + 1; i < b; i++) {
      const dx = q[3 * b] - q[3 * a], dz = q[3 * b + 1] - q[3 * a + 1], t = ((q[3 * i] - q[3 * a]) * dx + (q[3 * i + 1] - q[3 * a + 1]) * dz) / (dx * dx + dz * dz || 1);
      const d = Math.max(Math.hypot(q[3 * a] + dx * t - q[3 * i], q[3 * a + 1] + dz * t - q[3 * i + 1]), Math.abs(q[3 * a + 2] + (q[3 * b + 2] - q[3 * a + 2]) * t - q[3 * i + 2]));
      if (d > worst) (worst = d), (m = i);
    }
    if (m >= 0) (keep[m] = 1), stack.push([a, m], [m, b]);
  }
  return Array.from({ length: n }, (_, i) => i).filter((i) => keep[i]).flatMap((i) => [q[3 * i], q[3 * i + 1], q[3 * i + 2]]);
}

/** a line across a deck: how far that reaches to its left (< 0) and right (m) */
interface Across { a: number; b: number }
interface Bent extends Across { x: number; z: number; dx: number; dz: number }
/** the slab over the girders (m); how deep the expressway's girders and beams are, thinner ones where the way below asks for the room */
const SLAB = 0.35, BOX = [1.8, 1.3, 0.9], TEE = { end: 1.3, middle: 2.2, wide: 2 };
/** the spans of the expressway between two columns (m): sought, at least, at most where nothing is free */
const SPANS = { best: 32, least: 20, most: 62 };
/** a ramp is closed with walls where it lies lower over the ground than this (m) */
export const LOW = 3.2;

export interface Nose { x: number; z: number; dx: number; dz: number; floor: number }
export function bearings(stock: Stock, groups: Group[], laid: Map<number, Lattice>, cells: Map<number, Cells[]>, files: Files, { bands, find }: Express, noses: readonly Nose[], tiles: Map<number, TileFloors>, tile: (i: number, j: number) => TileFloors, log: (s: string) => void) {
  const { strips, edges } = stock, decks = new Strips(strips.filter((s) => s.t <= FLOOR.rail).map((s) => s.s), 3), ground = new Under(files, stock, decks), out = new Pieces(stock.zone, tile);
  const kindOn = (g: Group, x: number, z: number) => {
    const i = Math.floor((x - AREA.x0) * 2), j = Math.floor((z - AREA.z0) * 2);
    for (const { v, kinds } of cells.get(g.id) ?? []) if (i >= v.i0 && j >= v.j0 && i < v.i0 + v.w && j < v.j0 + v.h) {
      const k = kinds[(j - v.j0) * v.w + i - v.i0];
      if (k !== KIND.air) return k;
    }
    return KIND.air as number;
  };
  const isOn = (g: Group, x: number, z: number) => kindOn(g, x, z) !== KIND.air && kindOn(g, x, z) !== KIND.void;
  /** how far a floor reaches to both sides of a place on it, across the way (dx, dz) */
  const across = (g: Group, x: number, z: number, dx: number, dz: number, most = 30): Across => {
    const l = laid.get(g.id)!, y0 = l.at(x, z), reach = (s: 1 | -1) => {
      let o = 0;
      while (o < most) {
        const q = o + 0.25, X = x - dz * q * s, Z = z + dx * q * s;
        if (!isOn(g, X, Z) || Math.abs(l.at(X, Z) - y0) > 0.3 + 0.06 * q) break;
        o = q;
      }
      return o;
    };
    return { a: -reach(-1), b: reach(1) };
  };
  const bents = { one: 0, two: 0, none: 0 }, stats: number[] = [], bare: string[] = [];

  // ---- the expressway: columns with their beams, box girders
  for (const g of groups) {
    if (g.t !== FLOOR.viaduct) continue;
    const l = laid.get(g.id)!, at: Bent[] = [], line = edges[strips[g.runs[0].strip].s.edge].name || String(g.id), paint = hash('girder', line) < 0.5 ? 0 : 1, look = hash('jacket', line) < 0.5 ? 0 : 1;
    const long = (r: Run) => (r.to - r.from) * strips[r.strip].s.at[1].s, list = [...g.runs].sort((p, q) => +edges[strips[p.strip].s.edge].link - +edges[strips[q.strip].s.edge].link || long(q) - long(p) || p.strip - q.strip);
    for (const r of list) {
      const { s } = strips[r.strip], step = s.at[1].s, len = (r.to - r.from) * step, where = (S: number) => place(s, r.from + S / step);
      const marks = [0, len], joints = [r.ends[0], r.ends[1]];
      // (where another strip's beam already holds this one)
      for (const b of at) for (let k = r.from; k < r.to; k++) {
        const p = s.at[k], q = s.at[k + 1], u = (p.x - b.x) * b.dx + (p.z - b.z) * b.dz, v = (q.x - b.x) * b.dx + (q.z - b.z) * b.dz;
        if (u > 0 === v > 0) continue;
        const t = u / (u - v), o = (p.x + (q.x - p.x) * t - b.x) * -b.dz + (p.z + (q.z - p.z) * t - b.z) * b.dx;
        if (o > b.a - 0.6 && o < b.b + 0.6) marks.push((k - r.from + t) * step);
      }
      /** a bent `S` metres along, or null: over a way, on nothing free */
      const bent = (S: number): { cost: number; put: () => void } | null => {
        const p = where(S), { a, b } = across(g, p.x, p.z, p.dx, p.dz), y = l.at(p.x, p.z), wide = b - a, mid = (a + b) / 2, size = wide > 11 ? TEE.wide + 0.4 : wide > 7.5 ? TEE.wide : 1.6;
        if (wide < 4 || Number.isNaN(y) || y - ground.height(p.x, p.z) < 4.2) return null;
        const X = (o: number) => p.x - p.dz * o, Z = (o: number) => p.z + p.dx * o;
        // the girders lie on the beam where there is the height for both, else it carries the slab between them
        const fits = (from: number, to: number, high: number) => {
          for (let o = from; o <= to; o += 0.5) {
            const w = ground.below(X(o), Z(o), y), deep = TEE.end + (TEE.middle - TEE.end) * (from === to ? 1 : 1 - Math.min(1, Math.abs(o - (from + to) / 2) / ((to - from) / 2)));
            if (y - SLAB - high - deep < w.y + w.room) return false;
          }
          return true;
        };
        type Best = { cost: number; from: number; to: number; feet: number[]; high: number; w: number; l: number };
        let best: Best | null = null;
        // a square column, or a slim one, as they stand on narrow medians
        for (const [w, long, more] of [[size, size, 0], [1.2, 2.6, 2], [size, size, 9]]) {
        if (more > 8 && best) break;
        const open: number[] = [];
        for (let o = a - 13; o <= b + 13; o += 0.5) if (ground.free(X(o), Z(o), p.dx, p.dz, w, long, y, more > 8)) open.push(o);
        const offer = (price: number, from: number, to: number, feet: number[]) => {
          const cost = price + more;
          if (best && best.cost <= cost) return;
          const high = fits(from, to, BOX[0]) ? BOX[0] : fits(from, to, 0) ? 0 : -1;
          if (high >= 0) best = { cost: cost + (high ? 0 : 3), from, to, feet, high, w, l: long };
        };
        // one column: under the middle, or a little aside of it
        for (const o of open) if (Math.abs(o - mid) < 0.24 * wide + 0.6) offer(Math.abs(o - mid) * 1.2, a + 0.8, b - 0.8, [o]);
        // two: one on either side, the beam between them
        const left = open.filter((o) => o < mid - 1.5), right = open.filter((o) => o > mid + 1.5);
        for (const p1 of left) for (const p2 of right) {
          const from = Math.min(a + 0.8, p1 - size / 2 - 0.2), to = Math.max(b - 0.8, p2 + size / 2 + 0.2), hang = Math.max(p1 - from, to - p2);
          if (to - from > 36 || hang > 6.5 || p2 - p1 < 4) continue;
          offer(7 + 0.35 * Math.max(0, to - from - wide) + 0.5 * Math.max(0, hang - 3), from, to, [p1, p2]);
        }
        // one that stands beside it and holds it by its arm
        if (wide < 12) for (const o of open) if (o > a - 2.5 && o < b + 2.5) offer(9 + Math.abs(o - mid), Math.min(a + 0.8, o - size / 2 - 0.2), Math.max(b - 0.8, o + size / 2 + 0.2), [o]);
        }
        if (!best) return null;
        const { cost, from, to, feet, high, w, l: long } = best as Best, top = (o: number) => l.at(X(Math.min(b - 0.5, Math.max(a + 0.5, o))), Z(Math.min(b - 0.5, Math.max(a + 0.5, o)))) - SLAB - high - 0.02;
        return {
          cost,
          put: () => {
            const h = turn(p.dx, p.dz);
            for (const o of feet) out.put(PART.pier, [h, 1, w * 10, long * 10, look, ground.kind(X(o), Z(o)) === KIND.road ? 1 : 0], [X(o), Z(o), ground.height(X(o), Z(o)) - 0.3, X(o), Z(o), top(o) - TEE.end + 0.1]);
            out.put(PART.beam, [TEE.wide * 10, TEE.end * 10, (feet.length > 1 ? 1.8 : TEE.middle) * 10, feet.length > 1 ? 128 : Math.max(0, Math.min(255, ((feet[0] - from) / (to - from)) * 255)), look], [X(from), Z(from), top(from), X(to), Z(to), top(to)]);
            at.push({ x: p.x, z: p.z, dx: p.dx, dz: p.dz, a, b });
            bents[feet.length > 1 ? 'two' : 'one']++;
          },
        };
      };
      // at a joint both floors end on one column
      joints.forEach((e, end) => {
        if (!e || e.ground || at.some((b) => Math.hypot(b.x - e.x, b.z - e.z) < 14)) return;
        for (const o of [1, 3, 5, 8, 12]) {
          const b = bent(end ? len - o : o);
          if (b) return b.put();
        }
      });
      marks.sort((p, q) => p - q);
      for (let m = 0; m + 1 < marks.length; m++) {
        const A = marks[m], B = marks[m + 1], gap = B - A;
        if (gap < 1.45 * SPANS.best) continue;
        // (spans as even as the ground allows, one after the other)
        let from = A;
        while (B - from > 1.45 * SPANS.best) {
          const n = Math.max(2, Math.round((B - from) / SPANS.best)), want = (B - from) / n;
          let best: { b: NonNullable<ReturnType<typeof bent>>; S: number } | null = null, least = Infinity;
          for (let d = 0; d <= SPANS.most - want; d += 2) {
            for (const S of d ? [from + want + d, from + want - d] : [from + want]) {
              if (S - from < SPANS.least || B - S < SPANS.least * 0.6) continue;
              const b = bent(S), c = b ? b.cost + 0.35 * d : Infinity;
              if (c < least) (best = { b: b!, S }), (least = c);
            }
            if (best && least < 0.35 * d) break;
          }
          if (!best) {
            // (a deck that low has walls to the ground, or lies on it)
            const q = where(from + want);
            if (q.y - ground.height(q.x, q.z) > 4.2) bents.none++, bare.push(`(${where(from + want).x.toFixed(0)}, ${where(from + want).z.toFixed(0)})`);
            from += SPANS.most;
            continue;
          }
          const S: number = best.S;
          best.b.put(), stats.push(S - from), (from = S);
        }
      }
    }
    // ---- box girders under each way, two of them where it is a whole carriageway
    for (const r of list) {
      const { s } = strips[r.strip], band = bands.find((b) => b.strip === r.strip);
      if (!band) continue;
      const wide = (k: number) => band.l[k] + band.r[k], sum = (() => {
        let v = 0;
        for (let k = r.from; k <= r.to; k++) v += wide(k);
        return v / (r.to - r.from + 1);
      })(), two = sum > 7;
      for (const side of two ? [-1, 1] : [0]) {
        let run: number[] = [], deep = -1;
        const flush = () => {
          if (run.length >= 4 && deep >= 0) out.line(PART.girder, [0, (two ? 1.9 : 2.4) * 10, BOX[deep] * 10, paint], run, (x, z) => l.at(x, z) - SLAB, 2);
          run = run.slice(-2);
        };
        for (let k = r.from; k <= r.to; k++) {
          const p = s.at[k], [dx, dz] = along(s.at, k), c = band.c[k], o = side ? c + side * Math.min(2.4, wide(k) * 0.27) : c, x = p.x - dz * o, z = p.z + dx * o, y = l.at(x, z);
          // (not where another way's lie already: its own half of the deck)
          const taken = find.at(x, z).some((h) => {
            const b = bands[h.n];
            return b !== band && b.strip >= 0 && Math.abs(h.y - band.y[k]) < 0.9 && (!b.e.link && band.e.link ? h.off > -band.l[0] - 4 && Math.abs(h.off - b.c[Math.round(h.k)]) < 4.6 : false);
          });
          let d = -1;
          if (!taken && isOn(g, x - dz * 1.1, z + dx * 1.1) && isOn(g, x + dz * 1.1, z - dx * 1.1)) {
            const w = ground.below(x, z, y);
            d = BOX.findIndex((v) => y - SLAB - v > w.y + w.room);
          }
          if (d !== deep) {
            if (d >= 0 && deep >= 0) run.push(x, z);
            flush();
            if (d < 0 || deep < 0) run = [];
            deep = d;
          }
          if (d >= 0) run.push(x, z);
        }
        flush();
      }
    }
    // ---- where a ramp comes down: walls from the ground up, closed towards the open side
    for (const r of g.runs) for (const end of [0, 1] as const) {
      const e = r.ends[end], { s } = strips[r.strip], n = r.to - r.from;
      if (!e?.ground) continue;
      let k = 0;
      for (; k <= n; k++) {
        const p = place(s, end ? r.to - k : r.from + k);
        if (p.y - ground.height(p.x, p.z) > LOW) break;
      }
      if (k < 2) continue;
      const pts: number[] = [];
      for (let m = 0; m <= Math.min(k, n); m++) {
        const p = place(s, end ? r.to - Math.min(k, n) + m : r.from + Math.min(k, n) - m);
        pts.push(p.x, p.z, p.y);
      }
      const p = place(s, end ? r.to - Math.min(k, n) : r.from + Math.min(k, n)), w = across(g, p.x, p.z, p.dx, p.dz, 14);
      out.spread(PART.bank, [g.id, (end ? -w.a : w.b) * 10, (end ? w.b : -w.a) * 10, k <= n ? 1 : 0], lean(pts));
    }
    // ---- joints over every second bent
    at.forEach((b, i) => {
      if (i % 2 || g.runs.some((r) => r.ends.some((e) => e && Math.hypot(e.x - b.x, e.z - b.z) < 20))) return;
      const p = (o: number) => [b.x - b.dz * o, b.z + b.dx * o];
      out.line(PART.joint, [g.id], [...p(b.a - 0.3), ...p(b.b + 0.3)], (x, z) => l.at(x, z), 0.1);
    });
  }

  // ---- bridges of streets and railways: plates under the slab, rows of columns where they are long
  for (const g of groups) {
    if (g.t !== FLOOR.street && g.t !== FLOOR.rail) continue;
    const l = laid.get(g.id)!, rail = g.t === FLOOR.rail, rows: Bent[] = [];
    for (const r of g.runs) {
      const { s } = strips[r.strip], step = s.at[1].s, len = (r.to - r.from) * step, where = (S: number) => place(s, r.from + S / step);
      const over = (S: number) => {
        const p = where(S), y = l.at(p.x, p.z), w = ground.below(p.x, p.z, y);
        return { high: y - w.y, room: w.room };
      };
      if (len < (rail ? 8 : 12)) continue;
      // ---- rows of columns, a street's every 18 to 26 m, a railway's every 10 to 14
      const best = rail ? 12 : 21, least = rail ? 9 : 14, own: number[] = [];
      if (len > 1.35 * best) for (let from = 0; len - from > 1.35 * best; ) {
        const n = Math.max(2, Math.round((len - from) / best)), want = (len - from) / n;
        let row: { S: number; feet: [number, number][]; a: number; b: number; cost: number } | null = null;
        for (let d = 0; d <= best * 0.9; d += 1.5) for (const S of d ? [from + want + d, from + want - d] : [from + want]) {
          if (S - from < least || len - S < least * 0.6) continue;
          const p = where(S), { a, b } = across(g, p.x, p.z, p.dx, p.dz, 40), y = l.at(p.x, p.z), o = over(S);
          if (o.high < 3.4 || rows.some((q) => Math.abs((p.x - q.x) * q.dx + (p.z - q.z) * q.dz) < least * 0.8 && Math.abs((p.x - q.x) * -q.dz + (p.z - q.z) * q.dx) < Math.max(q.b, -q.a))) continue;
          const size = rail ? 0.8 : 0.9, m = Math.max(2, Math.round((b - a) / (rail ? 4.4 : 6))), feet: [number, number][] = [];
          for (let i = 0; i < m; i++) {
            const at = a + 0.9 + ((b - a - 1.8) * i) / (m - 1);
            for (const e of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) {
              const X = p.x - p.dz * (at + e), Z = p.z + p.dx * (at + e);
              if (at + e < a + 0.5 || at + e > b - 0.5 || !(l.at(X, Z) - ground.height(X, Z) > 3.2) || !ground.free(X, Z, p.dx, p.dz, size, size, y)) continue;
              feet.push([X, Z]);
              break;
            }
          }
          const c = m - feet.length + d * 0.12;
          if (feet.length >= Math.max(2, 0.6 * m) && (!row || c < row.cost)) row = { S, feet, a, b, cost: c };
        }
        if (!row) {
          from += best * 1.6;
          continue;
        }
        const { S, feet, a, b } = row as { S: number; feet: [number, number][]; a: number; b: number }, p = where(S), deep = 0.9, y = (x: number, z: number) => l.at(x, z) - SLAB, X = (o: number) => p.x - p.dz * o, Z = (o: number) => p.z + p.dx * o;
        const integral = over(S).high - SLAB - deep < over(S).room;
        for (const [x, z] of feet) out.put(PART.pier, [turn(p.dx, p.dz), rail ? 1 : 0, rail ? 8 : 9, rail ? 8 : 9], [x, z, ground.height(x, z) - 0.3, x, z, y(x, z) - (integral ? 0.1 : deep - 0.1)]);
        if (!integral) out.put(PART.beam, [10, deep * 10, deep * 10, 128], [X(a + 0.4), Z(a + 0.4), y(X(a + 0.6), Z(a + 0.6)) - 0.02, X(b - 0.4), Z(b - 0.4), y(X(b - 0.6), Z(b - 0.6)) - 0.02]);
        rows.push({ x: p.x, z: p.z, dx: p.dx, dz: p.dz, a, b }), own.push(S), (from = S);
      }
      // ---- the girders: from support to support, as deep as the longest span asks and the way below allows
      let longest = 0;
      [...own, len].reduce((p, q) => ((longest = Math.max(longest, q - p)), q), 0);
      let deep = rail ? Math.min(1.4, Math.max(0.55, longest / 13)) : Math.min(1.6, Math.max(0.5, longest / 18 + 0.2));
      for (let S = 1.5; S < len - 1; S += 2) {
        const o = over(S);
        if (o.high > 2.5) deep = Math.min(deep, Math.max(0.3, o.high - SLAB - o.room));
      }
      if (deep < 0.62 && !rail) continue;
      const p = where(len / 2), w = rail ? { a: -0.75, b: 0.75 } : across(g, p.x, p.z, p.dx, p.dz, 40), n = rail ? 2 : Math.max(2, Math.round((w.b - w.a) / 2.6)), kind = rail || longest > 16 ? 1 : 2, paint = rail ? 2 + Math.floor(hash('rail', g.id) * 3) : 5 + Math.floor(hash('street', g.id) * 6);
      for (let i = 0; i < n; i++) {
        const o = rail ? (i ? 0.75 : -0.75) : w.a + 0.8 + ((w.b - w.a - 1.6) * i) / (n - 1), pts: number[] = [];
        let run = 0;
        const flush = () => {
          if (pts.length >= 4) out.line(PART.girder, [kind, kind === 1 ? 4 : 5, deep * 10, paint], pts, (x, z) => l.at(x, z) - SLAB + 0.02, 2);
          pts.length = 0;
        };
        for (let k = r.from; k <= r.to; k++, run += step) {
          const q = s.at[k], [dx, dz] = along(s.at, k), x = q.x - dz * o, z = q.z + dx * o, y = l.at(x, z);
          // (each belongs to the way that is nearest to it)
          const mine = rail || !g.runs.some((e) => e !== r && strips[e.strip].s !== s && nearer(strips[e.strip], x, z, Math.abs(o)));
          if (isOn(g, x, z) && mine && y - ground.below(x, z, y).y > 1.6) pts.push(x, z);
          else flush();
        }
        flush();
      }
    }
  }

  // ---- the joints where a deck ends
  for (const g of groups) if (g.t === FLOOR.viaduct || g.t === FLOOR.street) {
    const l = laid.get(g.id)!, done: End[] = [];
    for (const r of g.runs) for (const e of r.ends) {
      if (!e || done.some((o) => Math.hypot(o.x - e.x, o.z - e.z) < 1 && Math.abs(o.dx * e.dx + o.dz * e.dz) > 0.99)) continue;
      done.push(e);
      const o = e.end ? 1 : -1, p = (u: number) => [e.x - e.dz * u * o, e.z + e.dx * u * o];
      for (const id of e.ground ? [g.id, 0] : [g.id]) out.line(PART.joint, [id], [...p(-e.l - 0.2), ...p(e.r + 0.2)], (x, z) => (id ? l.at(x, z) || e.y : ground.height(x, z)), 0.1);
    }
  }

  furnish(groups, laid, { bands, find }, ground, decks, out, isOn, log);
  const panels = closed(stock, groups, laid, { bands, find }, ground, decks, tiles);
  for (const q of noses) {
    const l = laid.get(q.floor), y = l ? l.at(q.x, q.z) : ground.height(q.x, q.z);
    if (!Number.isNaN(y)) out.put(PART.nose, [turn(q.dx, q.dz)], [q.x, q.z, y]);
  }
  const n = (t: number) => out.count[t] ?? 0;
  stats.sort((a, b) => a - b);
  log(`the expressway stands on ${bents.one} single columns and ${bents.two} pairs, spans ${stats[0]?.toFixed(0)} … ${stats[stats.length >> 1]?.toFixed(0)} … ${stats.at(-1)?.toFixed(0)} m, ${bents.none} places with nothing free (${bare.filter((_, i) => i % Math.ceil(bare.length / 24) === 0).join(' ')}); in all ${n(PART.pier)} columns, ${n(PART.beam)} beams, ${n(PART.girder)} pieces of girders, ${n(PART.joint)} of joints, ${n(PART.barrier)} of barriers, ${n(PART.lamp)} lamps, ${n(PART.bank)} ramps closed with walls, noise panels along ${(panels / 1000).toFixed(1)} km, ${n(PART.nose)} noses`);
}
/** is a place nearer to a strip's line than `d`? */
function nearer({ s }: Strip, x: number, z: number, d: number) {
  let best = Infinity;
  for (let k = 0; k + 1 < s.at.length; k++) {
    const p = s.at[k], q = s.at[k + 1], dx = q.x - p.x, dz = q.z - p.z, t = Math.min(1, Math.max(0, ((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(p.x + dx * t - x, p.z + dz * t - z));
  }
  return best < d - 0.05;
}

/** What stands on the expressway: the barrier between its two directions, the lamps and the signs along its edges. */
function furnish(groups: Group[], laid: Map<number, Lattice>, { bands, find }: Express, ground: Under, decks: Strips, out: Pieces, isOn: (g: Group, x: number, z: number) => boolean, log: (s: string) => void) {
  const floorOf = (b: Band, S: number) => (b.strip < 0 ? null : groups.find((g) => g.runs.some((r) => r.strip === b.strip && S >= r.from * b.step - 0.1 && S <= r.to * b.step + 0.1)) ?? null);
  const lamps: [number, number][] = [];
  /** the foot of a post at the edge of a way, `at` m along it, `inside` m from the end of its deck; null where none can stand or something hangs lower than `clear` m over it */
  const edge = (b: Band, at: number, side: 1 | -1, clear: number, inside: number) => {
    const q = on(b, at), g = floorOf(b, at), lane = q.c + (side * b.lanes * q.w) / 2;
    if (b.strip >= 0 && !g) return null;
    let o = lane;
    if (g) {
      while (Math.abs(o - lane) < 3 && isOn(g, q.x - q.dz * (o + side * 0.25), q.z + q.dx * (o + side * 0.25))) o += side * 0.25;
      if (Math.abs(o - lane) >= 3) return null;
      // (where the deck goes on as another floor this is no edge)
      if (decks.at(q.x - q.dz * (o + side * 1.2), q.z + q.dx * (o + side * 1.2)).some((h) => Math.abs(h.y - q.y) < 1.2 && h.in > 0)) return null;
      o -= side * inside;
    } else {
      o += side * 1;
      if (ground.kind(q.x - q.dz * o, q.z + q.dx * o) === KIND.road) o += side * 0.8;
    }
    const x = q.x - q.dz * o, z = q.z + q.dx * o, y = g ? laid.get(g.id)!.at(q.x - q.dz * (o - side * 0.6), q.z + q.dx * (o - side * 0.6)) : ground.height(x, z);
    // (not in another way's lanes, nor under a deck that its head would touch)
    if (Number.isNaN(y) || find.at(x, z).some((h) => bands[h.n] !== b && Math.abs(h.y - y) < 1.2 && Math.abs(h.off - bands[h.n].c[Math.round(h.k)]) < (bands[h.n].lanes * bands[h.n].w[Math.round(h.k)]) / 2 + 0.4)) return null;
    if (ground.over(x, z, y) < clear || (!g && (ground.kind(x, z) === KIND.road || ground.built(x, z)))) return null;
    return { x, z, y };
  };
  for (const b of bands) {
    const len = lengthTo(b);
    // ---- the barrier on the line in the middle between two that run opposite ways
    let run: number[] = [], who: Group | null = null;
    const high = (g: Group | null) => (x: number, z: number) => (g ? laid.get(g.id)!.at(x, z) : ground.height(x, z));
    const flush = () => {
      if (run.length >= 4) out.line(PART.barrier, [b.e.level < 0 || !who ? 0 : 1, 9], run, high(who), 1);
      run = [];
    };
    const middle = (S: number): { g: Group | null; x: number; z: number } | null => {
      const g = floorOf(b, S), p = on(b, S), { dx, dz } = p;
      // (only between two that lie side by side: beyond a ramp's lane the main line's own is the barrier)
      let o = 0;
      const beside = find.at(p.x, p.z).filter((h) => bands[h.n] !== b && Math.abs(h.y - p.y) < 0.6).map((h) => {
        const q = bands[h.n], [ex, ez] = along(q.at, Math.min(q.at.length - 1, Math.round(h.k))), t = on(q, h.k * q.step);
        return { q, side: (t.x - p.x) * -dz + (t.z - p.z) * dx, way: dx * ex + dz * ez, t };
      }).filter((h) => Math.abs(h.side) > 1.5);
      for (const { q, side, way, t } of beside) {
        // (two tunnels have their walls between them)
        if (g?.t === FLOOR.tunnel && !isOn(g, t.x, t.z)) continue;
        if (way > -0.5 || b.n > q.n || Math.abs(side) > 13 || Math.abs(side) < 5 || beside.some((h) => h.side * side > 0 && Math.abs(h.side) < Math.abs(side) - 0.5)) continue;
        if (!o || Math.abs(side / 2) < Math.abs(o)) o = side / 2;
      }
      const x = p.x - dz * o, z = p.z + dx * o;
      return o && (!g || isOn(g, x, z)) ? { g, x, z } : null;
    };
    const step = (m: ReturnType<typeof middle>) => {
      if (!m || m.g !== who) flush(), (who = m?.g ?? null);
      if (m) run.push(m.x, m.z);
    };
    let last = middle(0);
    step(last);
    for (let S = 0; S < len; S += b.step) {
      const to = Math.min(len, S + b.step), m = middle(to);
      // (half metre by half metre up to the line where it begins, ends or changes the floor)
      if (!m !== !last || m?.g !== last?.g) for (let q = S + 0.5; q < to - 0.1; q += 0.5) step(middle(q));
      step((last = m));
    }
    flush();
    // ---- on the ground a wall along its outer edges: before the foot of a bank, never on top of it
    if (b.strip < 0) for (const side of [-1, 1]) {
      let feet: { x: number; z: number; y: number }[] = [];
      const done = () => {
        const at = feet;
        feet = [];
        if (at.length > 1) out.line(PART.barrier, [0, 9], at.flatMap((q) => [q.x, q.z]), (x, z) => {
          let best = Infinity, y = 0;
          for (let i = 0; i + 1 < at.length; i++) {
            const p = at[i], q = at[i + 1], dx = q.x - p.x, dz = q.z - p.z, t = Math.min(1, Math.max(0, ((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(p.x + dx * t - x, p.z + dz * t - z);
            if (d < best) (best = d), (y = p.y + (q.y - p.y) * t);
          }
          return y;
        }, 1);
      };
      for (let k = 0; k < b.at.length; k++) {
        const q = on(b, k * b.step), lane = (b.lanes * q.w) / 2, spot = (d: number) => [q.x - q.dz * (q.c + side * (lane + d)), q.z + q.dx * (q.c + side * (lane + d))] as const, road = ground.height(...spot(-0.6));
        let d = 0.3;
        while (d < 1.1 && Math.abs(ground.height(...spot(d + 0.1)) - road) < 0.25) d += 0.1;
        const [x, z] = spot(d), h = ground.height(x, z);
        const taken = find.at(x, z).some((h) => bands[h.n] !== b && bands[h.n].row !== b.row && Math.abs(h.y - q.y) < 1.5 && Math.abs(h.off - bands[h.n].c[Math.round(h.k)]) < (bands[h.n].lanes * bands[h.n].w[Math.round(h.k)]) / 2 + 2.4);
        // (nor in the lanes of the street it runs into: it ends before their junction)
        if (taken || ground.built(x, z) || ground.over(x, z, q.y) < 1.5 || ground.lanes(x, z) < -0.2) done();
        else feet.push({ x, z, y: Math.abs(h - road) < 0.25 ? h : road });
      }
      done();
    }
    // ---- lamps along the outer edge
    if (b.e.level < 0) continue;
    const outer = (k: number): number => {
      const p = b.at[k], [dx, dz] = along(b.at, k), left = find.at(p.x, p.z).some((h) => {
        const q = bands[h.n], [ex, ez] = along(q.at, Math.min(q.at.length - 1, Math.round(h.k))), t = on(q, h.k * q.step);
        return q !== b && dx * ex + dz * ez < -0.5 && Math.abs(h.y - b.y[k]) < 3 && (t.x - p.x) * -dz + (t.z - p.z) * dx < 0;
      });
      return left ? 1 : -1;
    };
    const every = b.e.link ? 34 : 40, first = every * (0.5 + Math.floor(b.s0 / every)) - b.s0, spots: number[] = [];
    for (let S = first < 2 ? first + every : first; S < len - 2; S += every) spots.push(S);
    // (a short piece in the open between two tunnels has one)
    if (!spots.length && b.strip < 0 && len > 24) spots.push(len / 2);
    for (const S of spots) for (const [d, turned] of [[0, 1], [5, 1], [-5, 1], [9, 1], [-9, 1], [0, -1], [7, -1], [-7, -1], [13, 1], [-13, 1]]) {
      const at = S + d, side = (outer(Math.min(b.at.length - 1, Math.max(0, Math.round(at / b.step)))) * turned) as 1 | -1, p = at < 2 || at > len - 2 ? null : edge(b, at, side, 11, 0.12);
      if (!p) continue;
      const q = on(b, at);
      out.put(PART.lamp, [turn(q.dz * side, -q.dx * side), 0], [p.x, p.z, p.y]), lamps.push([p.x, p.z]);
      break;
    }
  }
  const missing = signposts(bands, (b, S, side) => {
    const p = edge(b, S, side, 8.5, 0.4);
    return p && lamps.every(([x, z]) => Math.hypot(x - p.x, z - p.z) > 6) ? p : null;
  }, (sign, half, p, dx, dz) => out.put(PART.guide, [turn(-dx, -dz), sign, half], [p.x, p.z, p.y]));
  if (missing.length) log(`no place for the signs ${missing.join(', ')}`);
}

/** m between two places where it is asked whether houses stand beside the expressway; panels stand at least so far on, and no gap is shorter (places) */
const EVERY = 8, LEAST = 9, GAP = 7;
/** How the bridges' edges are closed: per street's bridge by what lies below it, along the expressway noise panels where houses stand beside it. */
function closed({ strips, edges }: Stock, groups: Group[], laid: Map<number, Lattice>, { bands, find }: Express, ground: Under, decks: Strips, tiles: Map<number, TileFloors>): number {
  const style = new Map<number, number>(), byId = new Map(groups.map((g) => [g.id, g]));
  for (const g of groups) if (g.t === FLOOR.street) {
    let water = 0, rail = 0, all = 0;
    for (const r of g.runs) for (let k = r.from; k <= r.to; k++) {
      const p = strips[r.strip].s.at[k], q = ground.kind(p.x, p.z);
      all++, (water += +(q === KIND.water)), (rail += +(q === KIND.ballast));
    }
    style.set(g.id, rail > 0.12 * all ? EDGE.net : water > 0.2 * all || hash('edge', g.id) < 0.35 ? EDGE.railings : EDGE.wall);
  }
  // ---- along each way of the expressway: are there houses beside it, on which side
  const homes = new Map<Band, [Uint8Array, Uint8Array]>(), row = new Map<number, Band[]>();
  for (const b of bands) if (b.strip >= 0 && b.e.level > 0) (row.get(b.row) ?? row.set(b.row, []).get(b.row)!).push(b);
  for (const list of row.values()) {
    list.sort((a, b) => a.s0 - b.s0);
    const at = list.flatMap((b) => Array.from({ length: Math.floor(lengthTo(b) / EVERY) + 1 }, (_, i) => ({ b, S: i * EVERY })));
    for (const side of [0, 1] as const) {
      const o = side ? 1 : -1, on0 = at.map(({ b, S }) => {
        const k = Math.min(b.at.length - 1, Math.round(S / b.step)), reach = side ? b.R[k] : b.L[k];
        let n = 0;
        for (const d of [-3, 0, 3]) for (const u of [4, 7, 10, 13]) {
          const p = on(b, S + d, o * (reach + u));
          n += ground.built(p.x, p.z) ? 1 : 0;
        }
        return n >= 3 && on(b, S).y - ground.height(on(b, S).x, on(b, S).z) > 4;
      });
      // (gaps closed first, then what is left of short pieces taken away)
      for (const [what, least] of [[false, GAP], [true, LEAST]] as const) for (let i = 0; i < on0.length; ) {
        let e = i;
        while (e < on0.length && on0[e] === on0[i]) e++;
        if (on0[i] === what && e - i < least && (what || (i && e < on0.length))) on0.fill(!what, i, e);
        i = e;
      }
      at.forEach(({ b, S }, i) => ((homes.get(b) ?? homes.set(b, [new Uint8Array(Math.floor(lengthTo(b) / EVERY) + 1), new Uint8Array(Math.floor(lengthTo(b) / EVERY) + 1)]).get(b)!)[side][S / EVERY] = +on0[i]));
    }
  }
  const stands = (x: number, z: number, y: number) => {
    const h = find.at(x, z).filter((q) => homes.has(bands[q.n]) && Math.abs(q.y - y) < 1.2).sort((p, q) => Math.abs(p.off) - Math.abs(q.off))[0];
    if (!h) return false;
    const b = bands[h.n], l = homes.get(b)![h.off > 0 ? 1 : 0];
    return l[Math.min(l.length - 1, Math.round((h.k * b.step) / EVERY))] === 1;
  };
  let panels = 0;
  for (const t of tiles.values()) for (const f of t.floors) {
    const g = byId.get(f.id)!, X = AREA.x0 + t.i * TILE, Z = AREA.z0 + t.j * TILE;
    if (style.get(f.id)) t.parts.push({ t: PART.edge, p: [f.id, style.get(f.id)!], pts: [0, 0, 0] });
    if (f.t !== FLOOR.viaduct) continue;
    const l = laid.get(f.id)!, light = hash('lid', edges[strips[g.runs[0].strip].s.edge].name || g.id) < 0.5 ? 1 : 0;
    for (const b of f.borders) {
      if ((b.left === KIND.air) === (b.right === KIND.air) || b.left === KIND.void || b.right === KIND.void) continue;
      // (the deck on its left)
      const n = b.pts.length / 2, order = Array.from({ length: n + (b.closed ? 1 : 0) }, (_, i) => (b.right === KIND.air ? i % n : (2 * n - 1 - i) % n));
      let run: number[] = [], long = 0;
      const flush = () => {
        if (run.length >= 6 && long > 6) t.parts.push({ t: PART.screen, p: [30, light], pts: lean(run).map((v) => Math.round(v * 100)) }), (panels += long);
        (run = []), (long = 0);
      };
      for (let i = 0; i + 1 < order.length; i++) {
        const ax = b.pts[2 * order[i]] / 100, az = b.pts[2 * order[i] + 1] / 100, ex = b.pts[2 * order[i + 1]] / 100 - ax, ez = b.pts[2 * order[i + 1] + 1] / 100 - az, L = Math.hypot(ex, ez), m = Math.max(1, Math.ceil(L / 4));
        for (let k = 0; k < m; k++) {
          const x0 = ax + (ex * k) / m, z0 = az + (ez * k) / m, x1 = ax + (ex * (k + 1)) / m, z1 = az + (ez * (k + 1)) / m, x = X + (x0 + x1) / 2, z = Z + (z0 + z1) / 2, nx = -ez / (L || 1), nz = ex / (L || 1), y0 = l.at(X + x0, Z + z0), y1 = l.at(X + x1, Z + z1), y = (y0 + y1) / 2;
          if (Number.isNaN(y) || !stands(x, z, y) || decks.at(x + nx * 0.6, z + nz * 0.6).some((h) => Math.abs(h.y - y) < 0.6 && h.in > 0)) {
            flush();
            continue;
          }
          if (!run.length) run.push(x0, z0, y0);
          run.push(x1, z1, y1), (long += L / m);
        }
      }
      flush();
    }
  }
  return panels;
}
