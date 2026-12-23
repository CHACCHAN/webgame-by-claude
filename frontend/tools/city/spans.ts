// What carries a road or a track off the ground (bridges, the expressway's viaducts, railway bridges) or under it (tubes
// and underpasses), each as a strip along its line: how high its top lies and how far it reaches to either side, every
// 4 m. `levels.ts` writes them, everything that has to know what is over or under the ground reads them.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { samples, type Edge, type Rail } from './network';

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

/** the outline of a strip between two places (samples, may be fractions), `more` metres wider, `past` metres beyond its ends */
export function outline(s: Laid, from = 0, to = s.at.length - 1, more = 0, past = [0, 0]): number[] {
  const l: number[] = [], r: number[] = [], put = (k: number, o: number) => {
    const p = place(s, k);
    l.push(p.x + p.dz * (p.l + more) + p.dx * o, p.z - p.dx * (p.l + more) + p.dz * o);
    r.unshift(p.x - p.dz * (p.r + more) + p.dx * o, p.z + p.dx * (p.r + more) + p.dz * o);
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
      const s = this.list[c[q]], k = c[q + 1];
      if (!of(s)) continue;
      const a = s.at[k], b = s.at[k + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1, t = ((x - a.x) * dx + (z - a.z) * dz) / l2;
      // (in a bend's wedge the nearer of the two pieces)
      if (t < (k ? -0.6 : 0) || t > (k + 2 < s.at.length ? 1.6 : 1)) continue;
      const u = Math.min(1, Math.max(0, t)), off = ((x - a.x) * -dz + (z - a.z) * dx) / Math.sqrt(l2), side = off > 0 ? s.R[k] + (s.R[k + 1] - s.R[k]) * u : s.L[k] + (s.L[k + 1] - s.L[k]) * u;
      const inside = side - Math.abs(off) - (t < 0 || t > 1 ? 0.01 + Math.abs(t - u) : 0);
      if (inside < -this.more) continue;
      const was = out.find((o) => o.n === c[q]), e = { n: c[q], k: k + u, y: s.Y[k] + (s.Y[k + 1] - s.Y[k]) * u, in: inside, off };
      if (!was) out.push(e);
      else if (inside > was.in) Object.assign(was, e);
    }
    return out;
  }
}
