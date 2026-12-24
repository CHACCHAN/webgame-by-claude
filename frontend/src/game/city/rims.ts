// The edges where a floor, or the ground, ends, as lines to hang something on: a cross-section is drawn along them
// (`structures.ts`: sides, parapets, walls; `bridges.ts`: girders, barriers). DOM-free: the city's workers.
import { KIND, TILE } from './format';
import { RAISE, beside, type Mesh2 } from './ground';
import type { Paint, Solids } from './mesh';

/** a rim ends where the height of its next edge is so much another (m) */
const JUMP = 0.25;

/** an edge of a surface: a line of points with the surface on its left, what lies beyond on its right */
export interface Rim {
  closed: boolean;
  x: number[];
  z: number[];
  /** the carriageway's height there (m): without what a pavement or the ballast stands above it */
  y: number[];
  /** the way outwards at each point, as long as the mitre asks */
  nx: number[];
  nz: number[];
  /** … and what lies beyond the edge there: how high (m; `rims` only) */
  low?: number[];
}

/** the lines along which `from` ends at `to` (kinds of ground) */
export function rims(m: Mesh2, from: (k: number) => boolean, to: (k: number) => boolean): Rim[] {
  type Edge = { p: number; q: number; k: number; o: number; done: boolean };
  const at = new Map<number, Edge[]>(), all: Edge[] = [];
  let turn = 0;
  for (let t = 0; t < m.kind.length; t++) {
    const k = m.kind[t];
    if (!from(k)) continue;
    for (let e = 0; e < 3; e++) {
      const o = beside(m, t, e);
      if (o < 0 || !to(m.kind[o])) continue;
      let p = m.tri[3 * t + e], q = m.tri[3 * t + ((e + 1) % 3)];
      const c = m.tri[3 * t + ((e + 2) % 3)];
      // (all triangles run the same way round; the surface's side is the left: (dz, −dx))
      if (!turn) turn = Math.sign((m.x[c] - m.x[p]) * (m.z[q] - m.z[p]) - (m.z[c] - m.z[p]) * (m.x[q] - m.x[p]));
      if (turn < 0) [p, q] = [q, p];
      const edge = { p, q, k, o: m.kind[o], done: false };
      all.push(edge);
      (at.get(p) ?? at.set(p, []).get(p)!).push(edge);
    }
  }
  const ends = new Set(all.map((e) => e.q)), out: Rim[] = [], base = (p: number, k: number) => (m.y[p] + m.raise(p, k)) / 100 - (k === KIND.ballast || k === KIND.pavement || k === KIND.island ? RAISE[k] : 0);
  // (those that begin somewhere first, then the rings)
  for (const first of [...all.filter((e) => !ends.has(e.p)), ...all]) {
    if (first.done) continue;
    const x: number[] = [], z: number[] = [], y: number[] = [], low: number[] = [], beyond = (p: number, o: number) => (m.y[p] + m.raise(p, o)) / 100;
    let e = first, last = first;
    for (;;) {
      e.done = true;
      x.push(m.x[e.p] / 100), z.push(m.z[e.p] / 100), y.push(base(e.p, e.k)), low.push(beyond(e.p, e.o));
      last = e;
      // (at a tunnel's mouth the road's edge ends at the foot of what the bank's edge is the top of: two rims)
      const here = base(e.q, e.k), next = at.get(e.q)?.find((n) => !n.done && Math.abs(base(n.p, n.k) - here) < JUMP);
      if (!next) break;
      e = next;
    }
    const closed = last.q === first.p && Math.abs(y[0] - base(last.q, last.k)) < JUMP;
    if (!closed) x.push(m.x[last.q] / 100), z.push(m.z[last.q] / 100), y.push(base(last.q, last.k)), low.push(beyond(last.q, last.o));
    out.push(mitred({ closed, x, z, y, nx: [], nz: [], low }));
  }
  return out;
}

/** sets each point's way outwards */
export function mitred(r: Rim): Rim {
  const n = r.x.length, way = (i: number, j: number): [number, number] | null => {
    const dx = r.x[j] - r.x[i], dz = r.z[j] - r.z[i], l = Math.hypot(dx, dz);
    return l > 1e-6 ? [-dz / l, dx / l] : null;
  };
  for (let i = 0; i < n; i++) {
    const a = i > 0 ? way(i - 1, i) : r.closed ? way(n - 1, 0) : null, b = i < n - 1 ? way(i, i + 1) : r.closed ? way(n - 1, 0) : null, u = a ?? b ?? [1, 0], v = b ?? a ?? [1, 0];
    const x = u[0] + v[0], z = u[1] + v[1], q = Math.hypot(x, z), s = q < 0.3 ? 0 : Math.min(1.5, 2 / q);
    r.nx.push(s ? (x / q) * s : u[0]), r.nz.push(s ? (z / q) * s : u[1]);
  }
  return r;
}

/** the stretches of a rim on which `of` says the same (edge i runs from point i to the next): what it says, first and last edge */
export function runs<T>(r: Rim, of: (i: number) => T): { what: T; from: number; to: number }[] {
  const n = r.x.length - (r.closed ? 0 : 1), what = Array.from({ length: n }, (_, i) => of(i)), out: { what: T; from: number; to: number }[] = [];
  let first = 0;
  // (a ring begins where it changes, if it does)
  if (r.closed) while (first < n && what[(first + n - 1) % n] === what[first]) first++;
  if (first === n) return [{ what: what[0], from: 0, to: n - 1 }];
  for (let k = 0; k < n; k++) {
    const i = (first + k) % n, last = out[out.length - 1];
    if (last && last.what === what[i]) last.to = first + k;
    else out.push({ what: what[i], from: first + k, to: first + k });
  }
  return out;
}

/** a cross-section: metres outwards from the rim and height (m), from the lower outer side over the top to the inner one */
export type Section = readonly (readonly [number, number])[];

/** Draws a cross-section along a rim's edges `from` … `to`; `caps` closes its ends where they are not the tile's side. */
export function sweep(out: Solids, r: Rim, from: number, to: number, section: (i: number) => Section, c: Paint, caps = false) {
  const n = r.x.length, at = (i: number) => {
    const k = i % n;
    return section(k).map(([o, y]): [number, number, number] => [r.x[k] + r.nx[k] * o, y, r.z[k] + r.nz[k] * o]);
  };
  let a = at(from);
  const cap = (s: [number, number, number][], back: boolean) => {
    const [x, , z] = s[0];
    if (!caps || s.length !== 4 || x < 0.02 || z < 0.02 || x > TILE - 0.02 || z > TILE - 0.02) return;
    if (back) out.quad(s[3], s[0], s[1], s[2], c);
    else out.quad(s[0], s[3], s[2], s[1], c);
  };
  const whole = r.closed && to - from + 1 >= n;
  if (!whole) cap(a, true);
  for (let i = from; i <= to; i++) {
    const b = at(i + 1);
    for (let k = 0; k + 1 < a.length; k++) out.quad(a[k], b[k], b[k + 1], a[k + 1], c);
    a = b;
  }
  if (!whole) cap(a, false);
}
