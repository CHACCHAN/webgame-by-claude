// What carries a road or a track off the ground (bridges, the expressway's viaducts, railway bridges) or under it (tubes
// and underpasses), each as a strip along its line: how high its top lies and how far it reaches to either side, every
// 4 m. `levels.ts` writes them, everything that has to know what is over or under the ground reads them.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { STRAIGHT, samples, type Edge, type Rail } from './network';

export const SPAN = { deck: 0, viaduct: 1, rail: 2, tube: 3 } as const;
export type Place = { x: number; z: number; dx: number; dz: number; s: number };

export interface Span {
  t: number;
  /** the street's edge, or the track's number (`rail`) */
  edge: number;
  level: number;
  /** its nodes; a track's are of their own kind */
  a: number;
  b: number;
  /** per sample: the top (cm), left and right of the line (dm) */
  y: number[];
  l: number[];
  r: number[];
  /** stretches (samples) where no survey outlines it: there it is the strip itself */
  free?: [number, number][];
  /** the lines its two ends are cut along */
  cut?: [Cut | null, Cut | null];
}
/** a line across the end of a span: a place on it (m), a unit step off the span; `on`: 1 where another goes on from there */
export interface Cut {
  x: number;
  z: number;
  dx: number;
  dz: number;
  on: 0 | 1;
}

/** a span with its places */
export interface Laid extends Span {
  at: Place[];
  /** m */
  Y: number[];
  L: number[];
  R: number[];
}
export const lay = (s: Span, line: number[]): Laid => ({ ...s, at: samples(line, 4), Y: s.y.map((v) => v / 100), L: s.l.map((v) => v / 10), R: s.r.map((v) => v / 10) });

export function readSpans(work: string, edges: Edge[], rails: Pick<Rail, 'line'>[]): Laid[] {
  const f = path.join(work, 'spans.json');
  return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as Span[]).map((s) => lay(s, (s.t === SPAN.rail ? rails[s.edge] : edges[s.edge]).line)) : [];
}

/** the nodes of what lies on the ground (and of the tubes: where one ends begins another ground); a track's with an `r` before it */
export function groundNodes(edges: Edge[], rails: Pick<Rail, 'level' | 'a' | 'b'>[], spans: Span[]): Set<string> {
  const out = new Set<string>();
  for (const e of edges) if (e.level === 0 && e.cls !== 'walk') out.add(`${e.a}`).add(`${e.b}`);
  for (const s of spans) if (s.t === SPAN.tube) out.add(`${s.a}`).add(`${s.b}`);
  for (const r of rails) if (r.level === 0) out.add(`r${r.a}`).add(`r${r.b}`);
  return out;
}

/** the direction of the line at a sample, taken over its neighbours: strips of bends without overlaps at the samples */
export function along(at: Place[], k: number): [number, number] {
  const p = at[Math.max(0, k - 1)], q = at[Math.min(at.length - 1, k + 1)], dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz);
  return l > 0.01 ? [dx / l, dz / l] : [at[k].dx, at[k].dz];
}

/** how far a skewed end can reach along its strip (samples) */
const SKEW = 4;
/** the outline of a strip between two places (samples, may be fractions), `more` metres wider, `past` metres beyond its ends */
export function outline(s: Laid, from = 0, to = s.at.length - 1, more = 0, past = [0, 0]): number[] {
  const n = s.at.length - 1, l: number[] = [], r: number[] = [], put = (k: number, o: number) => {
    const p = place(s, k), at = (w: number) => {
      let x = p.x + p.dz * w, z = p.z - p.dx * w;
      s.cut?.forEach((c, end) => {
        if (!c) return;
        // (the end itself on its line, what lies near it not beyond)
        const own = k === (end ? n : 0), off = (x - c.x) * c.dx + (z - c.z) * c.dz, way = p.dx * c.dx + p.dz * c.dz;
        if (Math.abs(way) < 0.4 || Math.abs(k - (end ? n : 0)) > SKEW || (!own && off <= 0)) return;
        (x -= (p.dx * off) / way), (z -= (p.dz * off) / way);
      });
      return [x + p.dx * o, z + p.dz * o];
    };
    l.push(...at(p.l + more)), r.unshift(...at(-p.r - more));
  };
  put(from, -past[0]);
  if (past[0]) put(from, 0);
  for (let k = Math.floor(from) + 1; k < to; k++) put(k, 0);
  put(to, 0);
  if (past[1]) put(to, past[1]);
  return [...l, ...r];
}

/** a place between two samples */
export function place(s: Laid, k: number): { x: number; z: number; dx: number; dz: number; y: number; l: number; r: number } {
  const i = Math.min(s.at.length - 1, Math.max(0, Math.floor(k))), j = Math.min(s.at.length - 1, i + 1), t = Math.min(1, Math.max(0, k - i)), p = s.at[i], q = s.at[j], [ax, az] = along(s.at, i), [bx, bz] = along(s.at, j);
  const mix = (a: number, b: number) => a + (b - a) * t, dx = mix(ax, bx), dz = mix(az, bz), n = Math.hypot(dx, dz) || 1;
  return { x: mix(p.x, q.x), z: mix(p.z, q.z), dx: dx / n, dz: dz / n, y: mix(s.Y[i], s.Y[j]), l: mix(s.L[i], s.L[j]), r: mix(s.R[i], s.R[j]) };
}

/** an end of a span for `cuts`: its place, the unit step off it, how far it reaches to the left and right of that step */
interface Tip { n: number; end: 0 | 1; x: number; z: number; dx: number; dz: number; l: number; r: number; y: number; rail: boolean }
/**
 * The lines the spans' ends are cut along. Where one goes on into another both end on the mean of their ways. What ends
 * at the ground side by side (the halves of a street's bridge, the tracks of a railway) ends along one straight line
 * through all their ends, however skewed, as long as those lie near enough to one: the abutment they share.
 */
export function cuts(spans: Laid[]): [Cut, Cut][] {
  const tips: Tip[] = spans.flatMap((s, n) => ([0, 1] as const).map((end) => {
    const p = place(s, end ? s.at.length - 1 : 0), o = end ? 1 : -1;
    return { n, end, x: p.x, z: p.z, dx: p.dx * o, dz: p.dz * o, l: end ? p.l : p.r, r: end ? p.r : p.l, y: p.y, rail: s.t === SPAN.rail };
  }));
  const out = spans.map(() => [] as unknown as [Cut, Cut]), nodes = new Map<string, Tip[]>(), key = (t: Tip) => `${t.rail ? 'r' : ''}${t.end ? spans[t.n].b : spans[t.n].a}`;
  for (const t of tips) (nodes.get(key(t)) ?? nodes.set(key(t), []).get(key(t))!).push(t);
  const loose: Tip[] = [];
  for (const t of tips) {
    const all = nodes.get(key(t))!;
    if (!all.some((o) => o.dx * t.dx + o.dz * t.dz < -0.3)) {
      loose.push(t);
      continue;
    }
    let x = 0, z = 0;
    for (const o of all) {
      const d = o.dx * t.dx + o.dz * t.dz;
      if (Math.abs(d) > 0.5) (x += Math.sign(d) * o.dx), (z += Math.sign(d) * o.dz);
    }
    const h = Math.hypot(x, z) || 1;
    out[t.n][t.end] = { x: t.x, z: t.z, dx: x / h, dz: z / h, on: 1 };
  }
  /** one line through the ends of several, null where they do not lie on one */
  const line = (c: Tip[]): { x: number; z: number; dx: number; dz: number } | null => {
    let x = 0, z = 0, dx = 0, dz = 0;
    for (const t of c) (x += t.x / c.length), (z += t.z / c.length), (dx += t.dx), (dz += t.dz);
    const h = Math.hypot(dx, dz) || 1, u = c.map((t) => ((t.x - x) * -dz + (t.z - z) * dx) / h);
    (dx /= h), (dz /= h);
    if (Math.max(...u) - Math.min(...u) > 3.4) {
      let xx = 0, zz = 0, xz = 0;
      for (const t of c) (xx += (t.x - x) ** 2), (zz += (t.z - z) ** 2), (xz += (t.x - x) * (t.z - z));
      const a = 0.5 * Math.atan2(2 * xz, xx - zz), tx = Math.cos(a), tz = Math.sin(a), o = tz * dx - tx * dz < 0 ? -1 : 1;
      (dx = tz * o), (dz = -tx * o);
    }
    for (const t of c) {
      const cos = t.dx * dx + t.dz * dz;
      if (Math.abs((t.x - x) * dx + (t.z - z) * dz) > 1 || cos < 0.72 || Math.min(20, Math.max(t.l, t.r)) * Math.sqrt(1 / (cos * cos) - 1) > 14) return null;
    }
    return { x, z, dx, dz };
  };
  const links: [number, number, number][] = [];
  loose.forEach((a, i) => loose.forEach((b, j) => {
    if (j <= i || a.rail !== b.rail || Math.abs(a.x - b.x) > 60 || Math.abs(a.z - b.z) > 60 || Math.abs(a.y - b.y) > 1.2 || a.dx * b.dx + a.dz * b.dz < 0.85) return;
    let dx = a.dx + b.dx, dz = a.dz + b.dz;
    const h = Math.hypot(dx, dz), rx = b.x - a.x, rz = b.z - a.z;
    (dx /= h), (dz /= h);
    const off = Math.abs(rx * dx + rz * dz), u = rx * -dz + rz * dx, room = u > 0 ? a.r + b.l : a.l + b.r;
    if (Math.abs(u) < room + 1.5 && off < Math.max(1.5, Math.min(11, 0.9 * Math.abs(u)))) links.push([off / Math.max(3, Math.abs(u)), i, j]);
  }));
  const group = loose.map((t) => [t]);
  for (const [, i, j] of links.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])) {
    if (group[i] === group[j]) continue;
    const both = [...group[i], ...group[j]];
    if (line(both)) for (const t of both) group[loose.indexOf(t)] = both;
  }
  loose.forEach((t, i) => {
    const l = group[i].length > 1 ? line(group[i])! : t, d = ((l.x - t.x) * l.dx + (l.z - t.z) * l.dz) / (t.dx * l.dx + t.dz * l.dz);
    out[t.n][t.end] = { x: t.x + t.dx * d, z: t.z + t.dz * d, dx: l.dx, dz: l.dz, on: 0 };
  });
  return out;
}

/** Values along a line without their holes (NaN: taken from both sides, or the nearest) and jumps: the middle one of five, then the mean of five. */
export function smoothed(v: number[], rounds = 1): number[] | null {
  const n = v.length, known = v.map((q, i) => (Number.isNaN(q) ? -1 : i)).filter((i) => i >= 0);
  if (!known.length) return null;
  let o = v.map((q, i) => {
    if (!Number.isNaN(q)) return q;
    let a = -1, b = -1;
    for (const k of known) {
      if (k < i) a = k;
      else {
        b = k;
        break;
      }
    }
    return a < 0 ? v[b] : b < 0 ? v[a] : v[a] + ((v[b] - v[a]) * (i - a)) / (b - a);
  });
  const near = (i: number, f: (q: number[]) => number) => {
    const r = Math.min(2, i, n - 1 - i), q: number[] = [];
    for (let k = -r; k <= r; k++) q.push(o[i + k]);
    return f(q);
  };
  for (let round = 0; round < rounds; round++) {
    o = o.map((_, i) => near(i, (q) => q.sort((a, b) => a - b)[q.length >> 1]));
    o = o.map((_, i) => near(i, (q) => q.reduce((a, b) => a + b, 0) / q.length));
  }
  return o;
}

type Ending = Pick<Span, 'a' | 'b' | 'cut'> & { t: number };
/** the lines where a street that goes straight on under a bridge (`STRAIGHT`) is covered: over it the ground is another street's */
export const mouths = (edges: Edge[]): (Ending & { edge: Edge })[] => edges.filter((e) => e.level < 0 && STRAIGHT.has(e.way)).map((e) => {
  const at = samples(e.line, 4), n = at.length - 1, [ax, az] = along(at, 0), [bx, bz] = along(at, n);
  return { t: SPAN.tube, edge: e, a: e.a, b: e.b, cut: [{ x: at[0].x, z: at[0].z, dx: -ax, dz: -az, on: 0 }, { x: at[n].x, z: at[n].z, dx: bx, dz: bz, on: 0 }] };
});

/** The lines at the nodes where bridges end, for what goes on there on the ground. */
export class Lines {
  private readonly at = new Map<string, Cut[]>();
  constructor(spans: Ending[]) {
    for (const s of spans) s.cut?.forEach((c, end) => {
      if (!c || c.on) return;
      const k = `${s.t === SPAN.rail ? 'r' : ''}${end ? s.b : s.a}`;
      (this.at.get(k) ?? this.at.set(k, []).get(k)!).push(c);
    });
  }
  /** by the node and the way what lies on the ground goes off from it: the line it begins at */
  of(node: string, dx: number, dz: number): Cut | null {
    let best = 0.5, line: Cut | null = null;
    for (const c of this.at.get(node) ?? []) if (c.dx * dx + c.dz * dz > best) (best = c.dx * dx + c.dz * dz), (line = c);
    return line;
  }
  /** for both ends of a line of samples between two nodes */
  ends(a: string, b: string, at: Place[]): [Cut | null, Cut | null] {
    const n = at.length - 1, [ax, az] = along(at, 0), [bx, bz] = along(at, n);
    return [this.of(a, ax, az), this.of(b, -bx, -bz)];
  }
}

/** Finds the strips near a place. */
export class Strips {
  private readonly cells = new Map<number, number[]>();
  constructor(readonly list: Laid[], private readonly more = 1) {
    list.forEach((s, n) => {
      for (let k = 0; k + 1 < s.at.length; k++) {
        const p = s.at[k], q = s.at[k + 1], m = Math.max(s.L[k], s.R[k], s.L[k + 1], s.R[k + 1]) + more;
        for (let j = Math.floor((Math.min(p.z, q.z) - m) / 16); j <= Math.floor((Math.max(p.z, q.z) + m) / 16); j++) for (let i = Math.floor((Math.min(p.x, q.x) - m) / 16); i <= Math.floor((Math.max(p.x, q.x) + m) / 16); i++) {
          const c = (j + 512) * 1024 + i + 512;
          (this.cells.get(c) ?? this.cells.set(c, []).get(c)!).push(n, k);
        }
      }
    });
  }
  /**
   * Every strip over (or under) a place: its number, where along it (in samples), the top's height there and how far
   * inside its edge the place is (m; as far as `more` outside it: negative)
   */
  at(x: number, z: number, of: (s: Laid) => boolean = () => true): { n: number; k: number; y: number; in: number; off: number }[] {
    const out: { n: number; k: number; y: number; in: number; off: number }[] = [], c = this.cells.get((Math.floor(z / 16) + 512) * 1024 + Math.floor(x / 16) + 512);
    if (c) for (let q = 0; q < c.length; q += 2) {
      const s = this.list[c[q]], k = c[q + 1], n = s.at.length - 1;
      if (!of(s)) continue;
      const a = s.at[k], b = s.at[k + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1, t = ((x - a.x) * dx + (z - a.z) * dz) / l2;
      const c0 = k < SKEW ? s.cut?.[0] : undefined, c1 = k >= n - SKEW ? s.cut?.[1] : undefined;
      if ([c0, c1].some((e) => e && (x - e.x) * e.dx + (z - e.z) * e.dz > 0.01)) continue;
      // (in a bend's wedge the nearer of the two pieces)
      if (t < (k ? -0.6 : c0 ? -SKEW : 0) || t > (k + 1 < n ? 1.6 : c1 ? 1 + SKEW : 1)) continue;
      const u = Math.min(1, Math.max(0, t)), off = ((x - a.x) * -dz + (z - a.z) * dx) / Math.sqrt(l2), side = off > 0 ? s.R[k] + (s.R[k + 1] - s.R[k]) * u : s.L[k] + (s.L[k + 1] - s.L[k]) * u;
      const inside = side - Math.abs(off) - (t < 0 || t > 1 ? 0.01 + ((!k && c0) || (k + 1 === n && c1) ? 0 : Math.abs(t - u)) : 0);
      if (inside < -this.more) continue;
      const was = out.find((o) => o.n === c[q]), e = { n: c[q], k: k + u, y: s.Y[k] + (s.Y[k + 1] - s.Y[k]) * u, in: inside, off };
      if (!was) out.push(e);
      else if (inside > was.in) Object.assign(was, e);
    }
    return out;
  }
}
