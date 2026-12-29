// Where people can walk: along the edge of every carriageway runs a line, block by block, a sample every metre, and for
// each sample the strip across it that is free: from the poles at the kerb to the house fronts on a pavement, a hand's
// breadth off the edge in a street without one, up to the middle of a street nobody drives through. Such a street with
// pavements has two strips on either side, the pavement and the carriageway: its line is there twice (`twin`).
// Links lead from line to line: the painted crossings with their lights, straight on over the side streets, across the
// quiet streets anywhere. DOM-free.
//
// A place on foot is a sample and how far it lies from the line (m, + = towards the houses). Only + − × ÷ and Math.sqrt
// (see `ground.ts`).
import { KIND } from '../format';
import { FRONT, KERB } from './told';
import { BUILT, CELL, SIDE, far, inClosed, type Ground, type Streets } from './ground';
import { ALL_RED, WALK_OVER, YELLOW } from '../signals';
import { sq } from '../traffic/paths';
import SHUT from './shut.json';

/** m between two samples; the outermost places looked at across the line, and the step between them */
export const STEP = 1;
const LOW = -5, HIGH = 8.5, C = 0.25, K = Math.round((HIGH - LOW) / C) + 1, N = SIDE / CELL;
/** the cells the samples are filed in (m) */
const FS = 4, FC = SIDE / FS;
/** the places across at which the carriageway's edge is looked for (up to 2 m on the road, 3 m behind the line) */
const EDGE0 = Math.round((-2 - LOW) / C), EDGE1 = Math.round((3 - LOW) / C);
/** m: nearer than the first to a thing (to a wall) nobody can be led, and what is kept from both where there is room */
const ROOM = [0.31, KERB] as const, FRONTS = [0.36, FRONT] as const;
/** a place across: somebody can be there; with room to spare; on a street in use although there is a pavement */
const FREE = 1, WIDE = 2, OFF = 4, STOP = 99;
/** which part of a strip: all of it; without the carriageway where the pavement is a strip of its own; the carriageway there */
const ALL = 0, KERBED = 1, ROADWAY = 2;
/** m: how wide a pavement and a carriageway closed to vehicles beside it must be for that; from which width on nobody leaves a pavement for the carriageway beside it, be it ever so quiet; cells a strip has at least where that much is free */
const OWN = 1.75, BROAD = 5, PAVED = 1.2, NARROW = 3;
/** m from the street to a home from which on it has a yard with a wall and a gate (`planHome` in `homes.ts`) */
export const YARD = 0.3;
/** samples: how wide a way into a yard may be that the pavement goes on over */
const DRIVE = 9;
/** samples: in a tarred yard wider than this vehicles can stand right behind its edge (`traffic/parking.ts`: a bay is 5.2 m deep) */
const BAYS = 5;
/** s the people of a phase have from the beginning of their green to the end of its blinking */
export const green = (c: { cycle: number; split: number }, phase: number) => (phase ? c.cycle - c.cycle * c.split : c.cycle * c.split) - YELLOW - ALL_RED - WALK_OVER;
/** m/s: so fast everybody goes over a long crossing who has to */
export const BRISK = 1.25;
/** m: the least radius people turn in where there is room */
const TIGHT = 0.9;
/** what runs along a line: nothing to walk on, a pavement, the edge of a street in use, a street without traffic */
export const SORT = { none: 0, pavement: 1, edge: 2, lane: 3 } as const;

/** m: how long a way over a side street in use may be, over one nobody drives through, a painted crossing without a light over either; the widest street people cross anywhere */
const PLAIN = 8.5, QUIET = 14, PAINTED = 16, OVER = 9.5;
/** m: how deep an island in the middle of a carriageway is at most, over which a crossing goes on; and at least, for people to wait on it */
export const ISLE = 9, HALT = 1.6;
/**
 * LINK.zebra: a crossing (`signal`: controller · 2 + phase of its light, −1 = none); mouth: straight on over a side street;
 * over: across a street nobody drives through; kerb: from its pavement to the carriageway beside it; end: out of the end of
 * a street onto the pavement it stops at (from `g` the way `out`)
 */
export const LINK = { zebra: 0, mouth: 1, over: 2, kerb: 3, end: 4 } as const;
/** a way from one line to another */
export interface Link {
  kind: number;
  /** the samples it joins; a mouth leaves `g` the way the line runs and `h` against it, the others either way */
  g: number;
  h: number;
  signal: number;
  out: number;
  /** a crossing's ends at the kerbs (at g, at h), how wide it is */
  ax: number;
  az: number;
  bx: number;
  bz: number;
  wide: number;
  /** from its ends back to the kerb (m), and how deep the place to wait behind it is */
  ka: number;
  kb: number;
  da: number;
  db: number;
  /** a crossing whose two halves follow lights of their own: that of the second half (from g's end), and the edges of the island between them (m from that end) */
  then?: { signal: number; from: number; to: number };
}

export class Ways {
  /** the samples of ring r: from `at[r]` to `at[r + 1]`; whether it is one */
  readonly at: Int32Array;
  readonly round: Uint8Array;
  /** how many samples there are */
  readonly n: number;
  /** a sample: its ring, the ones before and after it (−1: the line ends), the same one on the carriageway's strip or on the pavement's (−1: there is but one) */
  readonly ring: Int32Array;
  readonly prev: Int32Array;
  readonly next: Int32Array;
  readonly twin: Int32Array;
  /** its place (m from the window's corner), the way to the houses; along the ring they lie on the left */
  readonly x: Float64Array;
  readonly z: Float64Array;
  readonly nx: Float64Array;
  readonly nz: Float64Array;
  /** the free strip (a > b: there is none), and the strip people keep to (smooth along the way) */
  readonly a: Float32Array;
  readonly b: Float32Array;
  readonly lo: Float32Array;
  readonly hi: Float32Array;
  readonly sort: Uint8Array;
  /** the street beside it (−1 at a corner), how wide its carriageway is there (m) */
  readonly street: Int32Array;
  readonly wide: Float32Array;
  /** rings from here on are the carriageways' */
  readonly twins: number;
  readonly links: Link[] = [];
  /** the painted crossings nobody uses: the middle and the way over */
  private readonly unused: [number, number, number, number][] = [];
  /** by sample: the links that begin there (index · 2, + 1 from its h) */
  readonly linked = new Map<number, number[]>();
  /** by cells of 4 m: the samples in it (without the twins) */
  private readonly cellAt = new Int32Array(FC * FC + 1);
  private cells = new Int32Array(0);

  /** `shut`: the crossings nobody uses (`shut.json`: x, z of the middle, 0.1 m): the vehicles that go straight on there have green with their people */
  constructor(readonly ground: Ground, readonly streets: Streets, private readonly shut: readonly number[] = SHUT) {
    const lines: { x: Float64Array; z: Float64Array; closed: boolean }[] = [], both: number[] = [];
    for (const e of ground.edges) {
      const l = sampled(e.x, e.z, e.closed);
      if (l && this.two(l.x, l.z, l.closed)) both.push(lines.length);
      if (l) lines.push(l);
    }
    this.twins = lines.length;
    for (const r of both) lines.push(lines[r]);
    // Keep the kerb indices stable. Passages have no kerbs of their
    // own on which to put crossings, parked cars or house doors.
    const kerbs = lines.length;
    for (const p of ground.passages) {
      const l = sampled(p.x, p.z, false);
      if (l) lines.push(l);
    }
    const rings = lines.length;
    const n = (this.n = lines.reduce((s, l) => s + l.x.length, 0)), ints = () => new Int32Array(n).fill(-1);
    (this.at = new Int32Array(rings + 1)), (this.round = new Uint8Array(rings)), (this.ring = ints()), (this.prev = ints()), (this.next = ints()), (this.twin = ints()), (this.street = ints());
    (this.x = new Float64Array(n)), (this.z = new Float64Array(n)), (this.nx = new Float64Array(n)), (this.nz = new Float64Array(n));
    (this.a = new Float32Array(n).fill(1)), (this.b = new Float32Array(n)), (this.lo = new Float32Array(n)), (this.hi = new Float32Array(n)), (this.sort = new Uint8Array(n)), (this.wide = new Float32Array(n));
    const { x, z, nx, nz, prev, next } = this;
    lines.forEach((l, r) => {
      const o = this.at[r], m = l.x.length;
      (this.at[r + 1] = o + m), (this.round[r] = l.closed ? 1 : 0);
      x.set(l.x, o), z.set(l.z, o), this.ring.fill(r, o, o + m);
      for (let i = 0; i < m; i++) (prev[o + i] = i ? o + i - 1 : l.closed ? o + m - 1 : -1), (next[o + i] = i < m - 1 ? o + i + 1 : l.closed ? o : -1);
      for (let g = o; g < o + m; g++) {
        const p = prev[g] < 0 ? g : prev[g], q = next[g] < 0 ? g : next[g], dx = x[q] - x[p], dz = z[q] - z[p], d = far(dx, dz) || 1;
        (nx[g] = dz / d), (nz[g] = -dx / d);
      }
    });
    both.forEach((r, k) => {
      for (let i = 0, a = this.at[r], b = this.at[this.twins + k]; i < this.at[r + 1] - this.at[r]; i++) (this.twin[a + i] = b + i), (this.twin[b + i] = a + i);
    });
    this.beside();
    for (let r = 0; r < kerbs; r++) this.strip(r, r >= this.twins ? ROADWAY : this.twin[this.at[r]] >= 0 ? KERBED : ALL);
    this.file();
    this.ends();
    this.zebras();
    this.mouths();
    this.overs();
    this.kerbs();
    for (let r = kerbs; r < rings; r++) this.passage(r);
    this.links.forEach((l, i) => {
      for (const [g, k] of [[l.g, 2 * i], [l.h, 2 * i + 1]]) {
        const at = this.linked.get(g);
        if (at) at.push(k);
        else this.linked.set(g, [k]);
      }
    });
  }

  /** the sample `by` further along its ring (−1: the line ends before) */
  step(g: number, by: number) {
    const r = this.ring[g], a = this.at[r], n = this.at[r + 1] - a;
    let i = g - a + by;
    if (i < 0 || i >= n) {
      if (!this.round[r]) return -1;
      i = ((i % n) + n) % n;
    }
    return a + i;
  }
  /** whether nobody can walk there */
  gap(g: number) {
    return this.a[g] > this.b[g];
  }

  /** Whether a street nobody drives through has a pavement along this line for a while. */
  private two(x: Float64Array, z: Float64Array, closed: boolean) {
    const { kinds, busy } = this.ground, n = x.length, cell = (a: number, b: number) => (a < 0 || b < 0 || a >= SIDE || b >= SIDE ? -1 : Math.floor(b / CELL) * N + Math.floor(a / CELL));
    let many = 0;
    for (let i = closed ? 0 : 1; i < n - 1 && many < 5; i += 4) {
      const p = i ? i - 1 : n - 1, dx = x[i + 1] - x[p], dz = z[i + 1] - z[p], d = far(dx, dz) || 1, u = dz / d, w = -dx / d, a = cell(x[i] + 1.6 * u, z[i] + 1.6 * w), b = cell(x[i] - 1.2 * u, z[i] - 1.2 * w), c = cell(x[i] - 4.4 * u, z[i] - 4.4 * w);
      if (a >= 0 && b >= 0 && c >= 0 && kinds[a] === KIND.pavement && kinds[b] === KIND.road && kinds[c] === KIND.road && !busy[b] && !busy[c]) many++;
    }
    return many >= 5;
  }

  private file() {
    const { x, z, cellAt } = this, n = this.at[this.twins], cell = (g: number) => Math.min(FC - 1, Math.max(0, Math.floor(z[g] / FS))) * FC + Math.min(FC - 1, Math.max(0, Math.floor(x[g] / FS)));
    for (let g = 0; g < n; g++) cellAt[cell(g) + 1]++;
    for (let c = 0; c < FC * FC; c++) cellAt[c + 1] += cellAt[c];
    const at = cellAt.slice(0, FC * FC);
    this.cells = new Int32Array(n);
    for (let g = 0; g < n; g++) this.cells[at[cell(g)]++] = g;
  }
  /** The sample nearest to a place, at most `r` m away, whose houses lie the way (ux, uz) (cosine over `cos`) and that has a strip; −1: none. */
  nearest(px: number, pz: number, r: number, ux: number, uz: number, cos: number) {
    const { x, z, nx, nz, a, b, cellAt, cells } = this;
    let best = -1, least = r * r;
    for (let j = Math.max(0, Math.floor((pz - r) / FS)); j <= Math.min(FC - 1, Math.floor((pz + r) / FS)); j++) for (let i = Math.max(0, Math.floor((px - r) / FS)); i <= Math.min(FC - 1, Math.floor((px + r) / FS)); i++) for (let q = cellAt[j * FC + i]; q < cellAt[j * FC + i + 1]; q++) {
      const g = cells[q], d = (x[g] - px) * (x[g] - px) + (z[g] - pz) * (z[g] - pz);
      if (d < least && a[g] <= b[g] && nx[g] * ux + nz[g] * uz > cos) (least = d), (best = g);
    }
    return best;
  }

  /** The samples with a strip at most `r` m from a place, the nearest first (two numbers each: the sample, m² to it). */
  around(px: number, pz: number, r: number): [number, number][] {
    const { x, z, a, b, cellAt, cells } = this, out: [number, number][] = [];
    for (let j = Math.max(0, Math.floor((pz - r) / FS)); j <= Math.min(FC - 1, Math.floor((pz + r) / FS)); j++) for (let i = Math.max(0, Math.floor((px - r) / FS)); i <= Math.min(FC - 1, Math.floor((px + r) / FS)); i++) for (let q = cellAt[j * FC + i]; q < cellAt[j * FC + i + 1]; q++) {
      const g = cells[q], d = (x[g] - px) * (x[g] - px) + (z[g] - pz) * (z[g] - pz);
      if (d < r * r && a[g] <= b[g]) out.push([g, d]);
    }
    return out.sort((p, q) => p[1] - q[1] || p[0] - q[0]);
  }

  /** The street each sample lies at: the nearest that runs along it on its other side. */
  private beside() {
    const { ground: { x0, z0 }, streets, x, z, nx, nz, street } = this, { roads } = streets, every = 3;
    let best = -1, least = 1e9, X = 0, Z = 0, u = 0, w = 0;
    const look = (k: number, ax: number, az: number, bx: number, bz: number) => {
      const s = roads.streets[k], dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
      if (s.level !== 0 || !L) return;
      const f = Math.min(1, Math.max(0, ((X - ax) * dx + (Z - az) * dz) / L)), ex = ax + dx * f - X, ez = az + dz * f - Z, d = far(ex, ez);
      if (d >= least || d > Math.max(s.l, s.r) / 10 + 2.5 || ex * u + ez * w > -0.6 * d) return;
      // (it runs along: its own way is across the way to the houses)
      const across = dx * u + dz * w;
      if (across * across < 0.35 * L) (least = d), (best = k);
    };
    for (let r = 0; r < this.twins; r++) for (let g = this.at[r]; g < this.at[r + 1]; g += every) {
      (best = -1), (least = 1e9), (X = x[g] + x0), (Z = z[g] + z0), (u = nx[g]), (w = nz[g]);
      streets.near(X, Z, look);
      for (let q = g; q < Math.min(g + every, this.at[r + 1]); q++) {
        street[q] = best;
        if (this.twin[q] >= 0) street[this.twin[q]] = best;
      }
    }
  }

  /** The free strip along a ring. */
  private strip(r: number, part: number) {
    const { ground, streets, at, x, z, nx, nz } = this, { kinds, busy } = ground, from = at[r], n = at[r + 1] - from, wrap = this.round[r] === 1, rim = 2;
    // by sample and place across: what a step there costs (0: nobody can be there), and FREE | WIDE | OFF
    const cost = new Float32Array(n * K), sort = new Uint8Array(n * K), first = new Int16Array(n).fill(K), last = new Int16Array(n).fill(-1), cells = new Int32Array(K), run = new Uint8Array(K), out: number[] = [];
    // the edge itself (the line is a smooth one, up to a metre beside it at a corner), and where the pavement behind it ends
    const edges = new Int8Array(n).fill(-1), paves = new Int8Array(n);
    let px = 0, pz = 0, ux = 0, uz = 0;
    const kind = (c: number) => {
      const a = px + ux * (LOW + c * C), b = pz + uz * (LOW + c * C);
      return a < 0 || b < 0 || a >= SIDE || b >= SIDE ? KIND.void : kinds[Math.floor(b / CELL) * N + Math.floor(a / CELL)];
    }, stand = (i: number) => ((px = x[from + i]), (pz = z[from + i]), (ux = nx[from + i]), (uz = nz[from + i]));
    for (let i = 0; i < n; i++) {
      stand(i);
      if (px < rim || pz < rim || px > SIDE - rim || pz > SIDE - rim) continue;
      // (the raster under the ray, as far as it is looked at)
      // (place by place as `kind` works it out, not step by step: on a cell's border the two would not agree)
      let e = EDGE0;
      for (let c = EDGE0; c <= EDGE1; c++) {
        const X = px + ux * (LOW + c * C), Z = pz + uz * (LOW + c * C);
        cells[c] = X < 0 || Z < 0 || X >= SIDE || Z >= SIDE ? -1 : Math.floor(Z / CELL) * N + Math.floor(X / CELL);
      }
      const road = (c: number) => cells[c] < 0 || kinds[cells[c]] === KIND.road;
      while (e < EDGE1 && (road(e) || road(e + 1))) e++;
      if (e === EDGE1) continue;
      // (a kerb that runs slantwise over the carriageway is not its edge, when there is ground behind it)
      if (road(e + 2)) for (let c = e + 3; c < EDGE1 - 2; c++) if (!road(c) && !road(c + 1) && !road(c + 2) && !road(c + 3)) {
        e = c;
        break;
      }
      let p = e;
      for (let k = kind(e); p < K && (k === KIND.pavement || k === KIND.tiled); ) k = kind(++p);
      (edges[i] = e), (paves[i] = p);
    }
    // (over the way into a yard the pavement goes on, although it is tarred there; but where there is room for a bay a vehicle may stand half a metre behind the edge)
    if (part !== ROADWAY) {
      const known = paves.map((p, q) => (edges[q] < 0 ? 0 : p - edges[q])), yard = new Uint8Array(n), next = (i: number, k: number) => (wrap ? (((i + k) % n) + n) % n : i + k);
      for (let i = 0; i < n; i++) if (edges[i] >= 0) stand(i), (yard[i] = kind(edges[i]) === KIND.tarred ? 1 : 0);
      const deep = (i: number, d: number) => {
        for (let k = 1; k <= DRIVE; k++) if (known[next(i, d * k)] >= 4) return known[next(i, d * k)];
        return 0;
      }, broad = (i: number) => {
        let m = 1;
        for (const d of [1, -1]) for (let k = 1; k <= DRIVE && yard[next(i, d * k)]; k++) m++;
        return m;
      };
      for (let i = 0; i < n; i++) {
        const e = edges[i], most = e < 0 || known[i] >= 4 ? 0 : Math.min(deep(i, 1), deep(i, -1));
        if (!most) continue;
        let p = e;
        stand(i);
        if (yard[i] && broad(i) > BAYS) p++;
        else for (let k = kind(e); p - e < most && (walked(k) || k === KIND.tarred); ) k = kind(++p);
        paves[i] = Math.max(paves[i], p);
      }
    }
    for (let i = 0; i < n; i++) {
      const g = from + i, row = i * K, e = edges[i];
      if (e < 0) continue;
      stand(i);
      // the pavement, and a little of the forecourt behind it (never of a tarred yard: vehicles stand and turn there)
      let p = paves[i], k = kind(p);
      const paved = (p - e) * C >= 1;
      let f = p;
      // (never of a home's front yard: the page puts a wall before it)
      const yard = (k === KIND.lot || k === KIND.gravel) && ground.yard(px, pz, ux, uz, LOW + p * C, LOW + p * C + 6) > YARD;
      while (f < K && f - p < 6 && !yard && (k === KIND.lot || k === KIND.gravel)) k = kind(++f);
      if (f > K) f = K;
      // (not with one foot in a garden)
      const garden = yard || (f < K && k !== BUILT && k !== KIND.lot && k !== KIND.gravel), off = f === e && garden ? 0.4 : 0;
      if (garden) f = Math.max(e, f - 2);
      // the carriageway: up to its middle where nobody drives; beside a car that passes there is room for this much
      let w = 0;
      for (let X = px + ux * (LOW + e * C - CELL / 2), Z = pz + uz * (LOW + e * C - CELL / 2); w < 24 && X >= 0 && Z >= 0 && X < SIDE && Z < SIDE && kinds[Math.floor(Z / CELL) * N + Math.floor(X / CELL)] === KIND.road; w++) (X -= ux * CELL), (Z -= uz * CELL);
      const wide = (this.wide[g] = w * CELL), s = this.street[g] < 0 ? null : streets.roads.streets[this.street[g]], mid = Math.min(4.5, wide / 2);
      const edge = Math.min(1.1, Math.max(0.35, (s?.oneway || (s && !s.fwd && !s.back) ? wide / 2 : wide / 4) - 1.15));
      // (a strip of its own for the pavement and for the carriageway)
      const next = e > 4 ? Math.floor((pz + uz * (LOW + (e - 4) * C)) / CELL) * N + Math.floor((px + ux * (LOW + (e - 4) * C)) / CELL) : -1, shut = inClosed(px + ground.x0, pz + ground.z0), two = part !== ALL && shut && (p - e) * C >= OWN && wide >= BROAD && next >= 0 && !busy[next];
      if (part === ROADWAY && !two) continue;
      let c0 = e, c1 = e;
      if (part !== ROADWAY) for (; c1 < f; c1++) sort[row + c1] = FREE | WIDE;
      // (what stands there; whether somebody can be anywhere yet)
      const close = () => {
        let some = false;
        out.length = 0;
        ground.closed(px, pz, ux, uz, LOW + c0 * C, LOW + c1 * C, ROOM, FRONTS, out);
        for (let q = 0; q < out.length; q += 3) {
          const keep = out[q] ? ~WIDE : ~(FREE | WIDE);
          for (let c = Math.max(c0, Math.ceil((out[q + 1] - LOW) / C)); c < c1 && LOW + c * C < out[q + 2]; c++) sort[row + c] &= keep;
        }
        for (let c = c0; c < c1; c++) if (sort[row + c] & FREE) some = true;
        return some;
      };
      // (from a pavement onto a quiet carriageway only where something closes it)
      const stay = !shut && (p - e) * C >= PAVED;
      if (!(stay && c1 > c0 && close())) {
        if (part !== KERBED || !two) for (let c = e - 1; c >= 0; c--) {
          const o = (e - c - 0.5) * C, a = px + ux * (LOW + c * C), b = pz + uz * (LOW + c * C), q = a < 0 || b < 0 || a >= SIDE || b >= SIDE ? -1 : Math.floor(b / CELL) * N + Math.floor(a / CELL);
          if (o >= mid || q < 0 || kinds[q] !== KIND.road) break;
          if (busy[q] ? paved || o < Math.max(0.2, off) || o > edge : o < off) continue;
          (sort[row + c] = FREE | WIDE | ((busy[q] && p > e) || stay ? OFF : 0)), (c0 = c);
        }
        if (c0 === c1) continue;
        close();
      }
      // (dear near the strip's edges, cheap in its middle; where all is narrow the middle of what there is)
      for (let want = FREE; want <= WIDE; want++) {
        for (let c = c0, d = 0; c < c1; c++) run[c] = d = sort[row + c] & want ? d + 1 : 0;
        for (let c = c1 - 1, d = 0; c >= c0; c--) {
          if (!run[c]) {
            d = 0;
            continue;
          }
          const m = C * Math.min(++d, run[c]);
          cost[row + c] = (want === FREE ? 9 - 3 * Math.min(1, m) : 0) + 1 / (0.25 + Math.min(1.5, m)) + (sort[row + c] & OFF ? 4 : 0);
          if (c < first[i]) first[i] = c;
          if (c > last[i]) last[i] = c;
        }
      }
    }
    const line = cheapest(cost, first, last, n, wrap);
    for (let i = 0; i < n; i++) {
      const row = i * K, g = from + i, m = line[i];
      if (m < 0) continue;
      let p = m, q = m;
      const own = sort[row + m], most = own & WIDE ? K : 2, off = own & OFF, want = own & WIDE ? WIDE : FREE;
      while (p > first[i] && m - p < most && (sort[row + p - 1] & OFF) === off && sort[row + p - 1] & want) p--;
      while (q < last[i] && q - m < most && (sort[row + q + 1] & OFF) === off && sort[row + q + 1] & want) q++;
      // (where the wide berth to both leaves hardly anything: nearer to the front, then nearer to the kerb)
      if (kinds[Math.floor((z[g] + nz[g] * (LOW + m * C)) / CELL) * N + Math.floor((x[g] + nx[g] * (LOW + m * C)) / CELL)] !== KIND.road) {
        while (q - p < NARROW && q < last[i] && (sort[row + q + 1] & (OFF | FREE)) === (off | FREE)) q++;
        while (q - p < NARROW && p > first[i] && (sort[row + p - 1] & (OFF | FREE)) === (off | FREE)) p--;
      }
      (this.a[g] = LOW + p * C), (this.b[g] = LOW + q * C);
      const o = LOW + m * C, c = Math.floor((z[g] + nz[g] * o) / CELL) * N + Math.floor((x[g] + nx[g] * o) / CELL);
      this.sort[g] = kinds[c] !== KIND.road ? SORT.pavement : busy[c] ? SORT.edge : SORT.lane;
    }
    this.even(from, n, wrap);
  }

  /** The strip people keep to: as wide as it is for a while before and behind, so that nobody weaves between the trees. */
  private even(from: number, n: number, wrap: boolean) {
    const { a, b, lo, hi, nx, nz } = this, M = 9;
    // (the ring's strip with a bit of itself at either end; NONE: a gap)
    const A = new Float32Array(n + 4 * M), B = new Float32Array(n + 4 * M), P = new Float32Array(n + 4 * M), Q = new Float32Array(n + 4 * M);
    for (let i = 0; i < n + 4 * M; i++) {
      const k = i - 2 * M, g = from + (wrap ? ((k % n) + n) % n : k), none = (!wrap && (k < 0 || k >= n)) || a[g] > b[g];
      if (none) {
        A[i] = B[i] = NONE;
        continue;
      }
      // (inside a turn the lines draw together: nobody walks where he would have to turn in less than a metre)
      const p = this.step(g, -2), q = this.step(g, 2), bend = p < 0 || q < 0 ? 0 : ((nz[p] - nz[q]) * nx[g] + (nx[q] - nx[p]) * nz[g]) / (4 * STEP), most = bend > 0.08 ? 1 / bend - TIGHT : 99, least = bend < -0.08 ? 1 / bend + TIGHT : -99;
      (A[i] = least > a[g] && least < b[g] - 0.5 ? least : a[g]), (B[i] = most < b[g] && most > a[g] + 0.5 ? most : b[g]);
    }
    for (const R of [2, 4, 9]) {
      for (let i = M; i < n + 3 * M; i++) {
        let p = A[i], q = B[i];
        if (p === NONE) continue;
        for (let k = 1; k <= R && A[i + k] !== NONE; k++) (p = p > A[i + k] ? p : A[i + k]), (q = q < B[i + k] ? q : B[i + k]);
        for (let k = 1; k <= R && A[i - k] !== NONE; k++) (p = p > A[i - k] ? p : A[i - k]), (q = q < B[i - k] ? q : B[i - k]);
        (P[i] = p), (Q[i] = q);
      }
      for (let i = 2 * M; i < n + 2 * M; i++) {
        if (A[i] === NONE) continue;
        let p = P[i], q = Q[i], m = 1;
        for (let k = 1; k <= R && A[i + k] !== NONE; k++) (p += P[i + k]), (q += Q[i + k]), m++;
        for (let k = 1; k <= R && A[i - k] !== NONE; k++) (p += P[i - k]), (q += Q[i - k]), m++;
        (p /= m), (q /= m);
        const g = from + i - 2 * M;
        if (R === 2 && p > q) p = q = Math.max(a[g], Math.min(b[g], (p + q) / 2));
        if (R === 2 || q - p >= Math.min(1.4, 0.8 * (hi[g] - lo[g]))) (lo[g] = p), (hi[g] = q);
      }
    }
    // (and no step where the one of these ends and the next begins)
    for (let i = 0; i < n; i++) (P[i] = lo[from + i]), (Q[i] = hi[from + i]);
    for (let i = 0; i < n; i++) {
      const g = from + i;
      if (a[g] > b[g]) continue;
      let p = 0, q = 0, m = 0;
      for (let k = -2; k <= 2; k++) {
        const e = wrap ? (((i + k) % n) + n) % n : i + k;
        if (e >= 0 && e < n && a[from + e] <= b[from + e]) (p += P[e]), (q += Q[e]), m++;
      }
      (lo[g] = Math.min(b[g], Math.max(a[g], p / m))), (hi[g] = Math.max(lo[g], Math.min(b[g], q / m)));
    }
  }

  /** The painted crossings, those with an island in the middle as one, each with the light it follows. */
  private zebras() {
    const { ground, streets } = this, { zebras, lights } = ground, done = new Uint8Array(zebras.length);
    // (an end: the kerb there, −1 = open)
    const end = (k: number, d: number) => {
      const q = zebras[k];
      return this.nearest(q.x + d * q.ux * q.half, q.z + d * q.uz * q.half, 3.2, d * q.ux, d * q.uz, 0.5);
    };
    for (let k = 0; k < zebras.length; k++) {
      if (done[k]) continue;
      const q = zebras[k], parts = [k], reach: number[] = [], ends: number[] = [], on = (o: (typeof zebras)[0]) => (o.x - q.x) * q.ux + (o.z - q.z) * q.uz;
      done[k] = 1;
      for (const d of [-1, 1]) {
        let out = q.half, g = end(k, d);
        for (let hops = 0; hops < 3; hops++) {
          // on over the island (which may have an edge of its own to walk along)
          let next = -1, least = 12;
          const px = q.x + d * q.ux * out, pz = q.z + d * q.uz * out;
          if (g >= 0 && !this.isle(px, pz, d * q.ux, d * q.uz)) break;
          zebras.forEach((o, i) => {
            if (done[i] || sq(o.ux * q.ux + o.uz * q.uz) < 0.9) return;
            const m = ((o.x - px) * q.ux + (o.z - pz) * q.uz) * d - o.half, off = (o.x - px) * q.uz - (o.z - pz) * q.ux;
            if (m > -1 && m < least && off * off < 6.25) (least = m), (next = i);
          });
          if (next < 0) break;
          const o = zebras[next];
          (done[next] = 1), parts.push(next);
          out = on(o) * d + o.half;
          g = end(next, (o.ux * q.ux + o.uz * q.uz) * d > 0 ? 1 : -1);
        }
        ends.push(g), reach.push(out);
      }
      if (ends[0] < 0 || ends[1] < 0 || ends[0] === ends[1]) continue;
      const ax = q.x - q.ux * reach[0], az = q.z - q.uz * reach[0], bx = q.x + q.ux * reach[1], bz = q.z + q.uz * reach[1], len = reach[0] + reach[1], wide = Math.min(...parts.map((p) => zebras[p].wide));
      if (this.isShut((ax + bx) / 2, (az + bz) / 2)) {
        this.unused.push([(ax + bx) / 2, (az + bz) / 2, q.ux, q.uz]);
        continue;
      }
      // (each part follows the light at one of its ends: that stands beyond it and looks at who comes over. One that looks the other way at that end, on an island, is the other part's)
      const lit = (o: (typeof zebras)[0]) => {
        let signal = -1, least = 7 * 7;
        for (const l of lights) {
          if (sq(l.fx * q.ux + l.fz * q.uz) < 0.75) continue;
          const end = l.fx * o.ux + l.fz * o.uz > 0 ? -1 : 1, d = sq(l.x - o.x - end * o.ux * o.half) + sq(l.z - o.z - end * o.uz * o.half);
          if (d < least) (least = d), (signal = l.controller * 2 + l.phase);
        }
        return signal >= 0 && streets.roads.controllers[signal >> 1]?.cycle ? signal : -1;
      };
      let signal = -1, then: Link['then'], edge = 0, many = 0;
      for (const o of parts.map((p) => zebras[p]).sort((a, b) => on(a) - on(b))) {
        const s = lit(o), m = on(o) + reach[0];
        if (s >= 0 && signal >= 0 && s !== (then?.signal ?? signal)) (then = { signal: s, from: edge, to: m - o.half }), many++;
        if (signal < 0) signal = s;
        edge = m + o.half;
      }
      if (many > 1 || (signal < 0 && (len > PAINTED || this.used(ax, az, bx, bz) > 1))) continue;
      // (two lights, and nowhere to wait between: a way over only where they agree)
      if (then && then.to - then.from < HALT && !together(streets.roads.controllers, signal, then.signal, then.from, len)) continue;
      // (a post in the middle says nothing about the room beside it)
      const behind = (x: number, z: number, ux: number, uz: number) => {
        const [k, d] = this.kerb(x, z, ux, uz), o = 0.3 * wide;
        return [k, Math.max(d, this.kerb(x + uz * o, z - ux * o, ux, uz)[1], this.kerb(x - uz * o, z + ux * o, ux, uz)[1])];
      };
      const [ka, da] = behind(ax, az, -q.ux, -q.uz), [kb, db] = behind(bx, bz, q.ux, q.uz);
      this.links.push({ kind: LINK.zebra, g: ends[0], h: ends[1], signal, out: 0, ax, az, bx, bz, wide, ka, kb, da, db, then });
    }
  }

  /** Whether a painted crossing (its middle) is one of those nobody uses. */
  private isShut(mx: number, mz: number) {
    const { ground: { x0, z0 }, shut } = this, x = 10 * (mx + x0), z = 10 * (mz + z0);
    for (let i = 0; i < shut.length; i += 2) if (sq(shut[i] - x) + sq(shut[i + 1] - z) < 20 * 20) return true;
    return false;
  }

  /** Whether behind a crossing's end, the way (ux, uz), a carriageway begins again before long. */
  private isle(x: number, z: number, ux: number, uz: number) {
    const { ground } = this;
    let k = 0;
    while (k < 2 && ground.kindAt(x + ux * k, z + uz * k) === KIND.road) k += 0.25;
    for (const end = k + ISLE; k < end; k += 0.25) if (ground.kindAt(x + ux * k, z + uz * k) === KIND.road) return true;
    return false;
  }
  /** From a crossing's end the way (ux, uz) to the houses: how far to the kerb, and how much room there is behind it. */
  private kerb(x: number, z: number, ux: number, uz: number): [number, number] {
    const { ground } = this;
    let k = -0.5;
    while (k < 3 && ground.kindAt(x + ux * k, z + uz * k) === KIND.road) k += 0.1;
    let d = 0.3;
    while (d < 5 && ground.clear(x + ux * (k + d), z + uz * (k + d)) > 0.35 && ground.kindAt(x + ux * (k + d), z + uz * (k + d)) !== KIND.road) d += 0.2;
    return [k, d];
  }

  /** What drives between two places: 0 nothing, 1 the few cars of a small street, 2 more than those. */
  private used(ax: number, az: number, bx: number, bz: number) {
    const { ground, streets } = this, L = far(bx - ax, bz - az), n = Math.ceil(L), mx = (ax + bx) / 2 + ground.x0, mz = (az + bz) / 2 + ground.z0;
    let busy = 0, cls = 0;
    for (let i = 0; i <= n; i++) {
      const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n;
      if (x > 0 && z > 0 && x < SIDE && z < SIDE) busy += ground.busy[Math.floor(z / CELL) * N + Math.floor(x / CELL)];
    }
    if (busy < 2) return 0;
    streets.near(mx, mz, (k, px, pz, qx, qz) => {
      const s = streets.roads.streets[k], dx = qx - px, dz = qz - pz, l = dx * dx + dz * dz;
      if (s.level !== 0 || !streets.driven[k] || !l) return;
      const f = Math.min(1, Math.max(0, ((mx - px) * dx + (mz - pz) * dz) / l));
      if (far(px + dx * f - mx, pz + dz * f - mz) < L / 2 + 1) cls = Math.max(cls, s.cls);
    });
    return cls <= 2 ? 1 : 2;
  }

  /** Straight on over the side streets: from where the line turns off to where the next block's comes back to the way. */
  private mouths() {
    const { ground, x, z, nx, nz, lo, hi, a, b, n } = this, from: number[] = [], into: number[] = [];
    // the last sample before a corner towards the houses, the way the line runs (`from`) and against it (`into`)
    for (const [d, list] of [[1, from], [-1, into]] as const) for (let g = 0; g < n; g++) {
      if (a[g] > b[g]) continue;
      const q = this.step(g, 3 * d);
      if (q < 0 || nx[g] * nx[q] + nz[g] * nz[q] > 0.985) continue;
      const o = this.step(g, 2 * d), p = this.step(g, 10 * d);
      if (p < 0) continue;
      const turn = nx[g] * nx[p] + nz[g] * nz[p], left = (nz[p] * nx[g] - nx[p] * nz[g]) * d;
      // (cos 40°; the turn has just begun)
      if (turn > 0.766 || left > 0 || nx[g] * nx[o] + nz[g] * nz[o] < 0.985) continue;
      if (!list.length || far(x[list[list.length - 1]] - x[g], z[list[list.length - 1]] - z[g]) > 3) list.push(g);
    }
    const first = this.at[this.twins], crossings = this.links.length;
    for (const g of from) {
      const tx = -nz[g], tz = nx[g], o = (lo[g] + hi[g]) / 2, px = x[g] + nx[g] * o, pz = z[g] + nz[g] * o;
      let best = -1, least = 1e9;
      for (const h of into) {
        const w = (lo[h] + hi[h]) / 2, dx = x[h] + nx[h] * w - px, dz = z[h] + nz[h] * w - pz, on = dx * tx + dz * tz, off = Math.abs(dx * nx[g] + dz * nz[g]);
        if (on < 3 || on > 19 || off > 3 || off > 0.45 * on || on + 2 * off > least || nx[g] * nx[h] + nz[g] * nz[h] < 0.8 || g >= first !== h >= first) continue;
        (least = on + 2 * off), (best = h);
      }
      if (best < 0) continue;
      const w = (lo[best] + hi[best]) / 2, qx = x[best] + nx[best] * w, qz = z[best] + nz[best] * w, L = far(qx - px, qz - pz);
      // (how far to either side of the straight line the way is free as well)
      let road = 0, free = true, wide = 0;
      for (let d = 0; d <= 2 && free; d += 0.5) for (let side = d ? -1 : 1; side <= 1 && free; side += 2) {
        for (let k = 0; k <= 2 * L && free; k++) {
          const X = px + ((qx - px) * k) / (2 * L) + nx[g] * d * side, Z = pz + ((qz - pz) * k) / (2 * L) + nz[g] * d * side, kind = ground.kindAt(X, Z);
          if (kind === KIND.road && !d) road += 0.5;
          free = ground.clear(X, Z) > 0.3 && (kind === KIND.road || walked(kind));
        }
        if (free && side > 0) wide = 2 * d;
      }
      free = wide > 0;
      const use = this.used(px, pz, qx, qz);
      if (!free || use > 1 || road > (use ? PLAIN + 1 : QUIET)) continue;
      // (a painted crossing beside it is the way to take)
      const mx = (px + qx) / 2, mz = (pz + qz) / 2;
      let painted = this.unused.some(([X, Z, ux, uz]) => far(X - mx, Z - mz) < 8 && sq(ux * tx + uz * tz) > 0.6);
      for (let i = 0; i < crossings && !painted && g < first; i++) {
        const l = this.links[i], ux = l.bx - l.ax, uz = l.bz - l.az;
        painted = far((l.ax + l.bx) / 2 - mx, (l.az + l.bz) / 2 - mz) < 8 && sq(ux * tx + uz * tz) > 0.6 * (ux * ux + uz * uz);
      }
      if (!painted) this.links.push({ kind: LINK.mouth, g, h: best, signal: -1, out: 0, ax: px, az: pz, bx: qx, bz: qz, wide, ka: 0, kb: 0, da: 0, db: 0 });
    }
  }

  /** Where a street ends its line turns back along its other side. People do not: they go on to the pavement it stops at, if there is one. */
  private ends() {
    const { ground, x, z, nx, nz, a, b, lo, hi } = this;
    for (let r = 0; r < this.twins; r++) for (let g = this.at[r]; g < this.at[r + 1]; g++) {
      let k = 4, h = -1;
      for (; k <= 16; k++) {
        h = this.step(g, k);
        if (h < 0) break;
        const dx = x[h] - x[g], dz = z[h] - z[g];
        // (the other side lies across the street, not across the block)
        if (nx[g] * nx[h] + nz[g] * nz[h] < -0.8 && dx * nx[g] + dz * nz[g] < 0 && dx * dx + dz * dz < 110) break;
      }
      if (h < 0 || k > 16) continue;
      const m = this.step(g, k >> 1), ux = nx[m], uz = nz[m], A = this.step(g, -1), B = this.step(h, 1);
      for (let q = -1; q <= 1; q++) {
        const e = this.step(m, q);
        (a[e] = 1), (b[e] = 0);
      }
      const to = this.nearest(x[m] + 2.5 * ux, z[m] + 2.5 * uz, 9, -ux, -uz, 0.6);
      g += k + 3;
      if (to < 0 || (this.ring[to] === r && Math.abs(to - m) < 40)) continue;
      const o = (lo[to] + hi[to]) / 2, bx = x[to] + nx[to] * o, bz = z[to] + nz[to] * o;
      for (const [q, out] of [[A, 1], [B, -1]]) {
        if (q < 0 || a[q] > b[q]) continue;
        const w = (lo[q] + hi[q]) / 2, ax = x[q] + nx[q] * w, az = z[q] + nz[q] * w, L = far(bx - ax, bz - az);
        let free = L < 16;
        for (let d = 0; d <= L && free; d += 0.4) {
          const X = ax + ((bx - ax) * d) / L, Z = az + ((bz - az) * d) / L, kind = ground.kindAt(X, Z);
          // (at first it may be the street that ends)
          free = ground.clear(X, Z) > 0.33 && (walked(kind) || (kind === KIND.road && (d < 1.5 || !ground.inUse(X, Z))));
        }
        if (free) this.links.push({ kind: LINK.end, g: q, h: to, signal: -1, out, ax, az, bx, bz, wide: 1, ka: 0, kb: 0, da: 0, db: 0 });
      }
    }
  }

  /** From one side to the other in the streets nobody drives through. */
  private overs() {
    const { ground, x, z, nx, nz, sort, wide, a, b, lo, hi, n } = this;
    for (let g = 3; g < n; g += 7) {
      const p = this.step(g, -4), q = this.step(g, 4);
      if (sort[g] !== SORT.lane || a[g] > b[g] || wide[g] > OVER || wide[g] < 2.5 || p < 0 || q < 0 || nx[p] * nx[q] + nz[p] * nz[q] < 0.95) continue;
      let h = this.nearest(x[g] - nx[g] * (wide[g] + 0.5), z[g] - nz[g] * (wide[g] + 0.5), 2, -nx[g], -nz[g], 0.8);
      if (h >= 0 && sort[h] !== SORT.lane) h = this.twin[h];
      if (h < 0 || sort[h] !== SORT.lane || a[h] > b[h]) continue;
      const o = (lo[g] + hi[g]) / 2, w = (lo[h] + hi[h]) / 2, ax = x[g] + nx[g] * o, az = z[g] + nz[g] * o, bx = x[h] + nx[h] * w, bz = z[h] + nz[h] * w;
      // (they cross it slantwise: nothing may stand there for some metres either way)
      let free = !this.used(ax, az, bx, bz);
      for (let e = -3; e <= 3 && free; e++) for (let k = 0; k <= 4 && free; k++) free = ground.clear(ax + ((bx - ax) * k) / 4 - nz[g] * e, az + ((bz - az) * k) / 4 + nx[g] * e) > 0.32;
      if (!free) continue;
      this.links.push({ kind: LINK.over, g, h, signal: -1, out: 0, ax, az, bx, bz, wide: 1, ka: 0, kb: 0, da: 0, db: 0 });
    }
  }

  /** A surveyed passage through the block, with no carriageway.
   * Use the same ends as at a blind side street. Both must lead out.
   * Leave the whole line shut when a sheet or the paving is missing. */
  private passage(r: number) {
    const { ground, x, z, nx, nz, a, b, lo, hi } = this;
    const start = this.at[r], end = this.at[r + 1] - 1;
    const open = (u: number, v: number) => {
      const k = ground.kindAt(u, v);
      return (walked(k) || k === KIND.tarred || (k === KIND.road && !ground.inUse(u, v))) && ground.clear(u, v) > FRONTS[0];
    };
    const leads: Link[] = [];
    for (const [g, out] of [[start, -1], [end, 1]]) {
      const ax = x[g], az = z[g];
      let lead: Link | null = null, best = 3;
      for (const [h] of this.around(ax, az, 5)) {
        const o = (lo[h] + hi[h]) / 2, bx = x[h] + nx[h] * o, bz = z[h] + nz[h] * o;
        const d = far(bx - ax, bz - az);
        if (d >= best) continue;
        let free = true;
        for (let j = 0; j <= 12 && free; j++) free = open(ax + (bx - ax) * j / 12, az + (bz - az) * j / 12);
        if (!free) continue;
        best = d;
        lead = { kind: LINK.end, g, h, signal: -1, out, ax, az, bx, bz, wide: 1, ka: 0, kb: 0, da: 0, db: 0 };
      }
      if (!lead) return;
      leads.push(lead);
    }
    const half = (g: number) => ground.clear(x[g], z[g]) - (FRONTS[0] + 0.04);
    // Check between samples as well. The edges of a strip can clip a
    // pole on a turn even when the two sample cross-sections are free.
    for (let g = start; g < end; g++) {
      const h = g + 1, u = half(g), v = half(h);
      if (u <= 0 || v <= 0) return;
      for (const d of [-1, -0.5, 0, 0.5, 1]) {
        const ax = x[g] + nx[g] * u * d, az = z[g] + nz[g] * u * d;
        const bx = x[h] + nx[h] * v * d, bz = z[h] + nz[h] * v * d;
        for (let k = 0; k <= 5; k++) if (!open(ax + (bx - ax) * k / 5, az + (bz - az) * k / 5)) return;
      }
    }
    for (let g = start; g <= end; g++) {
      const room = ground.clear(x[g], z[g]);
      b[g] = half(g);
      a[g] = -b[g];
      hi[g] = Math.max(0, room - KERB);
      lo[g] = -hi[g];
      this.sort[g] = SORT.pavement;
    }
    this.links.push(...leads);
  }

  /** Between a quiet street's pavement and its carriageway, where nothing stands at the kerb. */
  private kerbs() {
    const { ground, x, z, nx, nz, twin, lo, hi } = this;
    for (let r = 0; r < this.twins; r++) for (let g = this.at[r] + 2, due = 0; g < this.at[r + 1] - 2; g++) {
      const h = twin[g];
      if (h < 0) break;
      if (g < due || this.gap(g) || this.gap(h)) continue;
      let free = true;
      for (let k = -2; k <= 2 && free; k++) for (let o = hi[h]; o <= lo[g] && free; o += 0.3) free = !this.gap(g + k) && !this.gap(h + k) && ground.clear(x[g + k] + nx[g + k] * o, z[g + k] + nz[g + k] * o) > 0.35;
      if (!free) continue;
      const at = (o: number): [number, number] => [x[g] + nx[g] * o, z[g] + nz[g] * o], [ax, az] = at(lo[g]), [bx, bz] = at(hi[h]);
      this.links.push({ kind: LINK.kerb, g, h, signal: -1, out: 0, ax, az, bx, bz, wide: 1, ka: 0, kb: 0, da: 0, db: 0 }), (due = g + 6);
    }
  }
}
const NONE = 1e6;
/** Whether one gets over both halves of a crossing (`m` of its `len` m belong to the first) without a stop, either way and in every round of the lights. */
function together(all: Streets['roads']['controllers'], a: number, b: number, m: number, len: number) {
  const A = all[a >> 1], B = all[b >> 1], C = A.cycle;
  if (B.cycle !== C) return false;
  // (when the second half's people may go, seen from when the first's may)
  const from = (c: typeof A, s: number) => (s & 1 ? C * c.split : 0) - c.offset, late = from(B, b) - from(A, a), d = late - C * Math.round(late / C), ea = green(A, a & 1), eb = d + green(B, b & 1), p = m / BRISK, q = (len - m) / BRISK;
  return Math.min(ea - p, eb - p - q) - Math.max(0, d - p) > 4 && Math.min(eb - q, ea - p - q) - Math.max(d, -q) > 4;
}
/** the kinds of ground beside the carriageways people walk on */
export const walked = (kind: number) => kind === KIND.pavement || kind === KIND.tiled || kind === KIND.lot || kind === KIND.gravel;

/** The cheapest line along a ring through what is free across it, stretch by stretch (`first`, `last`: the places looked at in each row): the place in each row, −1 = a gap. */
function cheapest(cost: Float32Array, first: Int16Array, last: Int16Array, n: number, wrap: boolean): Int8Array {
  // round a ring without a gap from its widest place back to it
  let start = 0, pin = -1;
  if (wrap) {
    while (start < n && last[start] >= 0) start++;
    if (start === n) {
      start = 0;
      let least = 1e9;
      for (let i = 0; i < n; i++) for (let c = first[i]; c <= last[i]; c++) if (cost[i * K + c] && cost[i * K + c] < least - 1e-6) (least = cost[i * K + c]), (start = i), (pin = c);
    }
  }
  const way = new Int8Array(n * K), line = new Int8Array(n).fill(-1), turns = pin < 0 ? n - 1 : n;
  let sum = new Float64Array(K), next = new Float64Array(K), open = false, p0 = 0, p1 = -1;
  // (from row `q` back as far as the line goes)
  const back = (q: number, c: number) => {
    for (; q >= 0; q--) {
      const i = (start + q) % n, d = way[i * K + c];
      line[i] = c;
      if (d === STOP) break;
      c += d;
    }
  }, best = () => {
    let c = -1;
    for (let k = p0; k <= p1; k++) if (sum[k] < 1e9 && (c < 0 || sum[k] < sum[c])) c = k;
    return c;
  };
  for (let q = 0; q <= turns; q++) {
    const i = (start + q) % n, row = i * K, a = first[i], b = last[i], lap = q === n;
    let any = false;
    for (let c = a; c <= b; c++) {
      next[c] = 1e9;
      if (!cost[row + c] || (lap && c !== pin)) continue;
      let least = 1e9, to = STOP;
      if (open) {
        const d1 = Math.min(2, p1 - c);
        for (let d = Math.max(-2, p0 - c); d <= d1; d++) {
          const v = sum[c + d] + 0.12 * d * d;
          if (v < least) (least = v), (to = d);
        }
      }
      if (least < 1e9) any = true;
      if (lap) {
        if (any) back(q - 1, c + to);
      } else (next[c] = least + cost[row + c]), (way[row + c] = to);
    }
    if (lap) {
      // (it does not come back to where it began: a gap there)
      if (any) open = false;
      break;
    }
    if (open && !any) {
      // the line ends: what there was up to here, and a gap
      const c = best();
      if (c >= 0) back(q - 1, c);
      line[(start + q - 1) % n] = -1;
    }
    if (!any) for (let c = a; c <= b; c++) next[c] = cost[row + c] && (pin < 0 || q > 0 || c === pin) ? cost[row + c] : 1e9;
    (open = b >= 0), (p0 = a), (p1 = b);
    [sum, next] = [next, sum];
  }
  if (open) {
    const c = best();
    if (c >= 0) back(pin < 0 ? turns : turns - 1, c);
    if (pin >= 0) line[start] = -1;
  }
  return line;
}

/** a line every metre, its corners rounded */
function sampled(x: Float64Array, z: Float64Array, closed: boolean) {
  let L = 0;
  const n = x.length, s = new Float64Array(n);
  for (let i = 1; i < n; i++) s[i] = L += far(x[i] - x[i - 1], z[i] - z[i - 1]);
  if (L < 8) return null;
  const m = Math.max(8, Math.round(L / STEP)), h = L / (closed ? m : m - 1);
  let X = new Float64Array(m), Z = new Float64Array(m), U = new Float64Array(m), V = new Float64Array(m);
  for (let i = 0, k = 1; i < m; i++) {
    const d = Math.min(L, i * h);
    while (k < n - 1 && s[k] < d) k++;
    const f = (d - s[k - 1]) / (s[k] - s[k - 1] || 1);
    (X[i] = x[k - 1] + (x[k] - x[k - 1]) * f), (Z[i] = z[k - 1] + (z[k] - z[k - 1]) * f);
  }
  for (let q = Math.min(10, Math.floor(L / 10)); q > 0; q--) {
    for (let i = 1; i < m - 1; i++) (U[i] = (X[i - 1] + 2 * X[i] + X[i + 1]) / 4), (V[i] = (Z[i - 1] + 2 * Z[i] + Z[i + 1]) / 4);
    const e = m - 1, p = closed ? e : 0, o = closed ? 0 : e;
    (U[0] = (X[p] + 2 * X[0] + X[1]) / 4), (V[0] = (Z[p] + 2 * Z[0] + Z[1]) / 4), (U[e] = (X[e - 1] + 2 * X[e] + X[o]) / 4), (V[e] = (Z[e - 1] + 2 * Z[e] + Z[o]) / 4);
    [X, U] = [U, X], [Z, V] = [V, Z];
  }
  return { x: X, z: Z, closed };
}
