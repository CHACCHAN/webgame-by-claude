// Where people can walk: along the edge of every carriageway runs a line, block by block, a sample every metre, and for
// each sample the strip across it that is free: from the poles at the kerb to the house fronts on a pavement, a hand's
// breadth off the edge in a street without one, up to the middle of a street nobody drives through. DOM-free.
//
// A place on foot is a sample and how far it lies from the line (m, + = towards the houses). Only + − × ÷ and Math.sqrt
// (see `ground.ts`).
import { KIND } from '../format';
import { FRONT, KERB } from './told';
import { CELL, SIDE, far, type Ground, type Streets } from './ground';

/** m between two samples; the outermost places looked at across the line, and the step between them */
export const STEP = 1;
/** the cells the samples are filed in (m) */
const FS = 4, FC = SIDE / FS;
const LOW = -5, HIGH = 8.5, C = 0.25, K = Math.round((HIGH - LOW) / C) + 1;
/** the places across at which the carriageway's edge is looked for (up to 2 m on the road, 3 m behind the line) */
const EDGE0 = Math.round((-2 - LOW) / C), EDGE1 = Math.round((3 - LOW) / C);
/** m: nearer than the first to a thing (to a wall) nobody can be led, and what is kept from both where there is room */
const ROOM = [0.31, KERB] as const, FRONTS = [0.36, FRONT] as const;
/** a place across: somebody can be there; with room to spare; on a street in use although there is a pavement */
const FREE = 1, WIDE = 2, OFF = 4, STOP = 99;
/** what runs along a line: nothing to walk on, a pavement, the edge of a street in use, a street without traffic */
export const SORT = { none: 0, pavement: 1, edge: 2, lane: 3 } as const;

/** m: how long a crossing without a light may be over a street in use, and over one nobody drives through; the widest street people cross anywhere */
const PLAIN = 8.5, QUIET = 14, OVER = 9.5;
/** LINK.zebra: a crossing (`signal`: controller · 2 + phase of its light, −1 = none); mouth: straight on over a side street; over: across a street nobody drives through */
export const LINK = { zebra: 0, mouth: 1, over: 2 } as const;
/** a way from one line to another */
export interface Link {
  kind: number;
  /** the samples it joins; a mouth leaves `g` the way the line runs and `h` against it, the others either way */
  g: number;
  h: number;
  signal: number;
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
}

export class Ways {
  /** the samples of ring r: from `at[r]` to `at[r + 1]`; whether it is one */
  readonly at: Int32Array;
  readonly round: Uint8Array;
  readonly ring: Int32Array;
  /** how many samples there are */
  readonly n: number;
  /** a sample: its place (m from the window's corner), the way to the houses; along the ring they lie on the left */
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
  readonly links: Link[] = [];
  /** by sample: the links that begin there (index · 2, + 1 from its h) */
  readonly linked = new Map<number, number[]>();
  /** by cells of 4 m: the samples in it */
  private readonly cellAt = new Int32Array(FC * FC + 1);
  private cells = new Int32Array(0);

  constructor(readonly ground: Ground, readonly streets: Streets) {
    const lines = ground.edges.map((e) => sampled(e.x, e.z, e.closed)).filter((l) => l !== null), n = lines.reduce((s, l) => s + l.x.length, 0);
    (this.n = n), (this.at = new Int32Array(lines.length + 1)), (this.round = new Uint8Array(lines.length)), (this.ring = new Int32Array(n));
    (this.x = new Float64Array(n)), (this.z = new Float64Array(n)), (this.nx = new Float64Array(n)), (this.nz = new Float64Array(n));
    (this.a = new Float32Array(n).fill(1)), (this.b = new Float32Array(n)), (this.lo = new Float32Array(n)), (this.hi = new Float32Array(n)), (this.sort = new Uint8Array(n)), (this.street = new Int32Array(n).fill(-1)), (this.wide = new Float32Array(n));
    lines.forEach((l, r) => {
      const o = this.at[r];
      (this.at[r + 1] = o + l.x.length), (this.round[r] = l.closed ? 1 : 0);
      this.x.set(l.x, o), this.z.set(l.z, o), this.ring.fill(r, o, o + l.x.length);
    });
    for (let g = 0; g < n; g++) {
      const p = this.step(g, -1), q = this.step(g, 1), dx = this.x[q < 0 ? g : q] - this.x[p < 0 ? g : p], dz = this.z[q < 0 ? g : q] - this.z[p < 0 ? g : p], m = far(dx, dz) || 1;
      (this.nx[g] = dz / m), (this.nz[g] = -dx / m);
    }
    this.beside();
    for (let r = 0; r < lines.length; r++) this.strip(r);
    this.file();
    this.zebras();
    this.mouths();
    this.overs();
    this.links.forEach((l, i) => {
      for (const [g, k] of [[l.g, 2 * i], [l.h, 2 * i + 1]]) {
        const at = this.linked.get(g);
        if (at) at.push(k);
        else this.linked.set(g, [k]);
      }
    });
  }

  private file() {
    const { n, x, z, cellAt } = this, cell = (g: number) => Math.min(FC - 1, Math.max(0, Math.floor(z[g] / FS))) * FC + Math.min(FC - 1, Math.max(0, Math.floor(x[g] / FS)));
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
      const q = zebras[k], parts = [k], reach: number[] = [], ends: number[] = [];
      done[k] = 1;
      for (const d of [-1, 1]) {
        let u = k, far1 = q.half, g = end(k, d);
        for (let hops = 0; g < 0 && hops < 3; hops++) {
          // on over the island
          let next = -1, least = 12;
          const [px, pz] = [q.x + d * q.ux * far1, q.z + d * q.uz * far1];
          zebras.forEach((o, i) => {
            if (done[i] || (o.ux * q.ux + o.uz * q.uz) ** 2 < 0.9) return;
            const on = ((o.x - px) * q.ux + (o.z - pz) * q.uz) * d, off = (o.x - px) * q.uz - (o.z - pz) * q.ux;
            if (on - o.half > -1 && on - o.half < least && off * off < 6.25) (least = on - o.half), (next = i);
          });
          if (next < 0) break;
          const o = zebras[next];
          done[next] = 1, parts.push(next), (u = next);
          far1 = ((o.x - q.x) * q.ux + (o.z - q.z) * q.uz) * d + o.half;
          g = end(u, (o.ux * q.ux + o.uz * q.uz) * d > 0 ? 1 : -1);
        }
        ends.push(g), reach.push(far1);
      }
      if (ends[0] < 0 || ends[1] < 0 || ends[0] === ends[1]) continue;
      const ax = q.x - q.ux * reach[0], az = q.z - q.uz * reach[0], bx = q.x + q.ux * reach[1], bz = q.z + q.uz * reach[1], len = reach[0] + reach[1], wide = Math.min(...parts.map((p) => zebras[p].wide));
      let signal = -1, least = 7 * 7;
      for (const l of lights) {
        if ((l.fx * q.ux + l.fz * q.uz) ** 2 < 0.75) continue;
        const d = Math.min((l.x - ax) ** 2 + (l.z - az) ** 2, (l.x - bx) ** 2 + (l.z - bz) ** 2);
        if (d < least) (least = d), (signal = l.controller * 2 + l.phase);
      }
      if (signal < 0 || !streets.roads.controllers[signal >> 1]?.cycle) {
        signal = -1;
        if (len > (this.used(ax, az, bx, bz) ? PLAIN : QUIET) || this.used(ax, az, bx, bz) > 1) continue;
      }
      const [ka, da] = this.kerb(ax, az, -q.ux, -q.uz), [kb, db] = this.kerb(bx, bz, q.ux, q.uz);
      this.links.push({ kind: LINK.zebra, g: ends[0], h: ends[1], signal, ax, az, bx, bz, wide, ka, kb, da, db });
    }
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
      if (x > 0 && z > 0 && x < SIDE && z < SIDE) busy += ground.busy[Math.floor(z / CELL) * (SIDE / CELL) + Math.floor(x / CELL)];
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
      const p = this.step(g, 10 * d), q = this.step(g, 3 * d), o = this.step(g, 2 * d);
      if (p < 0 || q < 0 || o < 0) continue;
      const turn = nx[g] * nx[p] + nz[g] * nz[p], left = (nz[p] * nx[g] - nx[p] * nz[g]) * d;
      // (cos 40°; the turn has just begun)
      if (turn > 0.766 || left > 0 || nx[g] * nx[q] + nz[g] * nz[q] > 0.985 || nx[g] * nx[o] + nz[g] * nz[o] < 0.985) continue;
      if (!list.length || far(x[list[list.length - 1]] - x[g], z[list[list.length - 1]] - z[g]) > 3) list.push(g);
    }
    for (const g of from) {
      const tx = -nz[g], tz = nx[g], o = (lo[g] + hi[g]) / 2, px = x[g] + nx[g] * o, pz = z[g] + nz[g] * o;
      let best = -1, least = 1e9;
      for (const h of into) {
        const w = (lo[h] + hi[h]) / 2, dx = x[h] + nx[h] * w - px, dz = z[h] + nz[h] * w - pz, on = dx * tx + dz * tz, off = Math.abs(dx * nx[g] + dz * nz[g]);
        if (on < 3 || on > 19 || off > 3 || off > 0.45 * on || nx[g] * nx[h] + nz[g] * nz[h] < 0.8 || on + 2 * off > least) continue;
        (least = on + 2 * off), (best = h);
      }
      if (best < 0) continue;
      const w = (lo[best] + hi[best]) / 2, qx = x[best] + nx[best] * w, qz = z[best] + nz[best] * w, L = far(qx - px, qz - pz);
      let road = 0, free = true;
      for (let k = 0; k <= 2 * L && free; k++) {
        const X = px + ((qx - px) * k) / (2 * L), Z = pz + ((qz - pz) * k) / (2 * L), kind = ground.kindAt(X, Z);
        if (kind === KIND.road) road += 0.5;
        free = ground.clear(X, Z) > 0.2 && (kind === KIND.road || kind === KIND.pavement || kind === KIND.tiled || kind === KIND.lot || kind === KIND.tarred);
      }
      const use = this.used(px, pz, qx, qz);
      if (!free || use > 1 || road > (use ? PLAIN + 1 : QUIET)) continue;
      // (a painted crossing beside it is the way to take)
      const mx = (px + qx) / 2, mz = (pz + qz) / 2;
      if (this.links.some((l) => l.kind === LINK.zebra && far((l.ax + l.bx) / 2 - mx, (l.az + l.bz) / 2 - mz) < 8 && ((l.bx - l.ax) * tx + (l.bz - l.az) * tz) ** 2 > 0.6 * ((l.bx - l.ax) ** 2 + (l.bz - l.az) ** 2))) continue;
      this.links.push({ kind: LINK.mouth, g, h: best, signal: -1, ax: px, az: pz, bx: qx, bz: qz, wide: 1.5, ka: 0, kb: 0, da: 0, db: 0 });
    }
  }

  /** From one side to the other in the streets nobody drives through. */
  private overs() {
    const { ground, x, z, nx, nz, sort, wide, a, b, lo, hi, n } = this;
    for (let g = 3; g < n; g += 7) {
      if (sort[g] !== SORT.lane || a[g] > b[g] || wide[g] > OVER || wide[g] < 2.5) continue;
      const px = x[g] - nx[g] * (wide[g] + 0.5), pz = z[g] - nz[g] * (wide[g] + 0.5), h = this.nearest(px, pz, 2, -nx[g], -nz[g], 0.8);
      if (h < 0 || sort[h] !== SORT.lane) continue;
      const o = (lo[g] + hi[g]) / 2, w = (lo[h] + hi[h]) / 2, ax = x[g] + nx[g] * o, az = z[g] + nz[g] * o, bx = x[h] + nx[h] * w, bz = z[h] + nz[h] * w;
      if (ground.clear((ax + bx) / 2, (az + bz) / 2) < 0.4 || this.used(ax, az, bx, bz)) continue;
      this.links.push({ kind: LINK.over, g, h, signal: -1, ax, az, bx, bz, wide: 1, ka: 0, kb: 0, da: 0, db: 0 });
    }
  }

  /** the sample `by` further along its ring (−1: the line ends before) */
  step(g: number, by: number) {
    const r = this.ring[g], a = this.at[r], n = this.at[r + 1] - a;
    let i = g - a + by;
    if (this.round[r]) i = ((i % n) + n) % n;
    else if (i < 0 || i >= n) return -1;
    return a + i;
  }

  /** The street each sample lies at: the nearest that runs along it on its other side. */
  private beside() {
    const { ground: { x0, z0 }, streets, x, z, nx, nz, street } = this, { roads } = streets, every = 3;
    for (let r = 0; r + 1 < this.at.length; r++) for (let g = this.at[r]; g < this.at[r + 1]; g += every) {
      let best = -1, least = 1e9;
      const X = x[g] + x0, Z = z[g] + z0;
      streets.near(X, Z, (k, ax, az, bx, bz) => {
        const s = roads.streets[k], dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
        if (s.level !== 0 || !L) return;
        const f = Math.min(1, Math.max(0, ((X - ax) * dx + (Z - az) * dz) / L)), ex = ax + dx * f - X, ez = az + dz * f - Z, d = far(ex, ez);
        if (d >= least || d > Math.max(s.l, s.r) / 10 + 2.5 || ex * nx[g] + ez * nz[g] > -0.6 * d) return;
        // (it runs along: its own way is across the way to the houses)
        const across = (dx * nx[g] + dz * nz[g]) / Math.sqrt(L);
        if (across * across < 0.35) (least = d), (best = k);
      });
      for (let q = g; q < Math.min(g + every, this.at[r + 1]); q++) street[q] = best;
    }
  }

  /** The free strip along a ring. */
  private strip(r: number) {
    const { ground, streets, at, x, z, nx, nz } = this, { kinds, busy } = ground, N = SIDE / CELL, from = at[r], n = at[r + 1] - from, wrap = this.round[r] === 1, rim = 2;
    // by sample and place across: what a step there costs (0: nobody can be there), and FREE | WIDE | OFF
    const cost = new Float32Array(n * K), sort = new Uint8Array(n * K), first = new Int16Array(n).fill(K), last = new Int16Array(n).fill(-1), run = new Uint8Array(K), out: number[] = [];
    for (let i = 0; i < n; i++) {
      const g = from + i, px = x[g], pz = z[g], ux = nx[g], uz = nz[g], row = i * K;
      if (px < rim || pz < rim || px > SIDE - rim || pz > SIDE - rim) continue;
      const cell = (o: number) => {
        const X = px + ux * o, Z = pz + uz * o;
        return X < 0 || Z < 0 || X >= SIDE || Z >= SIDE ? -1 : Math.floor(Z / CELL) * N + Math.floor(X / CELL);
      }, kind = (q: number) => (q < 0 ? KIND.void : kinds[q]);
      // the edge itself (the line is a smooth one, up to a metre beside it at a corner)
      let e = EDGE0;
      while (e < EDGE1 && (kind(cell(LOW + e * C)) === KIND.road || kind(cell(LOW + (e + 1) * C)) === KIND.road)) e++;
      if (e === EDGE1) continue;
      // the pavement, and a little of the forecourt behind it
      let p = e, k = kind(cell(LOW + e * C));
      while (p < K && (k === KIND.pavement || k === KIND.tiled)) k = kind(cell(LOW + ++p * C));
      const paved = (p - e) * C >= 1;
      let f = p;
      while (f < K && f - p < 6 && (k === KIND.lot || k === KIND.tarred || k === KIND.gravel)) k = kind(cell(LOW + ++f * C));
      for (let c = e; c < Math.min(f, K); c++) sort[row + c] = FREE | WIDE;
      // the carriageway: up to its middle where nobody drives; beside a car that passes there is room for this much
      let w = 0;
      while (w < 24 && kind(cell(LOW + e * C - (w + 0.5) * CELL)) === KIND.road) w++;
      const wide = (this.wide[g] = w * CELL), s = this.street[g] < 0 ? null : streets.roads.streets[this.street[g]], mid = Math.min(4.5, wide / 2);
      const edge = Math.min(1.1, Math.max(0.35, (s?.oneway || (s && !s.fwd && !s.back) ? wide / 2 : wide / 4) - 1.15));
      let c0 = e;
      for (let c = e - 1; c >= 0; c--) {
        const o = (e - c - 0.5) * C, q = cell(LOW + c * C);
        if (o >= mid || kind(q) !== KIND.road) break;
        if (busy[q] ? paved || o < 0.2 || o > edge : false) continue;
        (sort[row + c] = FREE | WIDE | (busy[q] && p > e ? OFF : 0)), (c0 = c);
      }
      out.length = 0;
      ground.closed(px, pz, ux, uz, LOW + c0 * C, LOW + f * C, ROOM, FRONTS, out);
      for (let q = 0; q < out.length; q += 3) for (let c = Math.max(c0, Math.ceil((out[q + 1] - LOW) / C)); c < f && LOW + c * C < out[q + 2]; c++) sort[row + c] &= out[q] ? ~WIDE : ~(FREE | WIDE);
      // (dear near the strip's edges, cheap in its middle; where all is narrow the middle of what there is)
      for (const want of [FREE, WIDE]) {
        for (let c = c0, d = 0; c < f; c++) run[c] = d = sort[row + c] & want ? d + 1 : 0;
        for (let c = f - 1, d = 0; c >= c0; c--) {
          d = sort[row + c] & want ? d + 1 : 0;
          if (!d) continue;
          const m = C * Math.min(d, run[c]);
          cost[row + c] = (want === FREE ? 9 - 3 * Math.min(1, m) : 0) + 1 / (0.25 + Math.min(1.5, m)) + (sort[row + c] & OFF ? 4 : 0);
          (first[i] = Math.min(first[i], c)), (last[i] = Math.max(last[i], c));
        }
      }
    }
    // the cheapest line along it, stretch by stretch; round a ring without a gap from its widest place back to it
    let start = 0, pin = -1;
    if (wrap) {
      while (start < n && last[start] >= 0) start++;
      if (start === n) {
        start = 0;
        let least = 1e9;
        for (let i = 0; i < n; i++) for (let c = first[i]; c <= last[i]; c++) if (cost[i * K + c] && cost[i * K + c] < least - 1e-6) (least = cost[i * K + c]), (start = i), (pin = c);
      }
    }
    const sum = new Float64Array(K), next = new Float64Array(K), way = new Int8Array(n * K), line = new Int8Array(n).fill(-1), turns = pin < 0 ? n - 1 : n;
    // (from sample `q` back as far as the line goes: `least`'s own way)
    const back = (q: number, c: number) => {
      for (; q >= 0; q--) {
        const i = (start + q) % n;
        line[i] = c;
        const d = way[i * K + c];
        if (d === STOP) break;
        c += d;
      }
    };
    let open = false, p0 = 0, p1 = -1;
    for (let q = 0; q <= turns; q++) {
      const i = (start + q) % n, row = i * K, a = first[i], b = last[i], lap = q === n;
      let any = false;
      for (let c = a; c <= b; c++) {
        next[c] = 1e9;
        if (!cost[row + c] || (lap && c !== pin)) continue;
        let least = 1e9, to = STOP;
        if (open) for (let d = -2; d <= 2; d++) if (c + d >= p0 && c + d <= p1 && sum[c + d] + 0.12 * d * d < least) (least = sum[c + d] + 0.12 * d * d), (to = d);
        if (least < 1e9) any = true;
        next[c] = least + cost[row + c];
        if (!lap) way[row + c] = to;
        else if (least < 1e9) back(q - 1, c + to);
      }
      if (lap) {
        // (it does not come back to where it began: a gap there)
        if (!any) open = true;
        else open = false;
        break;
      }
      if (open && !any) {
        // the line ends: what there was up to here, and a gap
        let c = -1;
        for (let k = p0; k <= p1; k++) if (sum[k] < 1e9 && (c < 0 || sum[k] < sum[c])) c = k;
        if (c >= 0) back(q - 1, c);
        line[(start + q - 1) % n] = -1;
      }
      if (!any) for (let c = a; c <= b; c++) next[c] = cost[row + c] && (pin < 0 || q > 0 || c === pin) ? cost[row + c] : 1e9;
      open = b >= 0;
      (p0 = a), (p1 = b);
      for (let c = a; c <= b; c++) sum[c] = next[c];
    }
    if (open) {
      let c = -1;
      for (let k = p0; k <= p1; k++) if (sum[k] < 1e9 && (c < 0 || sum[k] < sum[c])) c = k;
      if (c >= 0) back(pin < 0 ? turns : turns - 1, c);
      if (pin >= 0) line[start] = -1;
    }
    for (let i = 0; i < n; i++) {
      const row = i * K, g = from + i, m = line[i];
      if (m < 0) continue;
      let p = m, q = m;
      const own = sort[row + m], most = own & WIDE ? K : 2, like = (c: number) => (sort[row + c] & OFF) === (own & OFF) && (sort[row + c] & own & (WIDE | FREE)) >= (own & WIDE ? WIDE : FREE);
      while (p > first[i] && m - p < most && like(p - 1)) p--;
      while (q < last[i] && q - m < most && like(q + 1)) q++;
      (this.a[g] = LOW + p * C), (this.b[g] = LOW + q * C);
      const o = LOW + m * C, at = Math.floor((z[g] + nz[g] * o) / CELL) * N + Math.floor((x[g] + nx[g] * o) / CELL);
      this.sort[g] = kinds[at] !== KIND.road ? SORT.pavement : busy[at] ? SORT.edge : SORT.lane;
    }
    this.ease(r);
  }

  /** The strip people keep to: as wide as it is for a while before and behind, so that nobody weaves between the trees. */
  private ease(r: number) {
    const { at, a, b, lo, hi } = this, from = at[r], n = at[r + 1] - from, wrap = this.round[r] === 1, none = (g: number) => a[g] > b[g];
    const get = (i: number) => (wrap ? from + (((i % n) + n) % n) : i < 0 || i >= n ? -1 : from + i);
    for (const R of [2, 4, 9]) {
      const A = new Float32Array(n), B = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        if (none(from + i)) continue;
        let p = -1e9, q = 1e9;
        for (const d of [-1, 1]) for (let k = 0; k <= R; k++) {
          const g = get(i + d * k);
          if (g < 0 || none(g)) break;
          (p = Math.max(p, a[g])), (q = Math.min(q, b[g]));
        }
        (A[i] = p), (B[i] = q);
      }
      for (let i = 0; i < n; i++) {
        const g = from + i;
        if (none(g)) continue;
        let p = 0, q = 0, m = 0;
        for (const d of [-1, 1]) for (let k = d > 0 ? 0 : 1; k <= R; k++) {
          const h = get(i + d * k);
          if (h < 0 || none(h)) break;
          (p += A[h - from]), (q += B[h - from]), m++;
        }
        (p /= m), (q /= m);
        if (R === 2 && p > q) p = q = (Math.max(a[g], Math.min(b[g], (p + q) / 2)));
        if (R === 2 || q - p >= Math.min(1.4, 0.8 * (hi[g] - lo[g]))) (lo[g] = p), (hi[g] = q);
      }
    }
  }
}

/** a line every metre, its corners rounded */
function sampled(x: Float64Array, z: Float64Array, closed: boolean) {
  let L = 0;
  const n = x.length, s = new Float64Array(n);
  for (let i = 1; i < n; i++) s[i] = L += far(x[i] - x[i - 1], z[i] - z[i - 1]);
  if (L < 8) return null;
  const m = Math.max(8, Math.round(L / STEP)), h = L / (closed ? m : m - 1);
  let X = new Float64Array(m), Z = new Float64Array(m);
  for (let i = 0, k = 1; i < m; i++) {
    const d = Math.min(L, i * h);
    while (k < n - 1 && s[k] < d) k++;
    const f = (d - s[k - 1]) / (s[k] - s[k - 1] || 1);
    (X[i] = x[k - 1] + (x[k] - x[k - 1]) * f), (Z[i] = z[k - 1] + (z[k] - z[k - 1]) * f);
  }
  let U = new Float64Array(m), V = new Float64Array(m);
  for (let q = Math.min(10, Math.floor(L / 10)); q > 0; q--) {
    for (let i = 0; i < m; i++) {
      const p = i ? i - 1 : closed ? m - 1 : 0, o = i < m - 1 ? i + 1 : closed ? 0 : m - 1;
      (U[i] = (X[p] + 2 * X[i] + X[o]) / 4), (V[i] = (Z[p] + 2 * Z[i] + Z[o]) / 4);
    }
    [X, U] = [U, X], [Z, V] = [V, Z];
  }
  return { x: X, z: Z, closed };
}
