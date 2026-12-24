// Draws the expressway's bends as bends. The map gives a way as a chain of straight pieces, 15–30 m each where it curves:
// lanes, parapets and a car's course laid along those have a corner at every joint of theirs. Here a way runs through the
// same places on curves (cubic pieces that share their direction at each place), and on over the junctions: a way and the
// one that carries it on, and the ramps that part or join there, have one direction where they meet.
import type { Edge } from './network';

type V = readonly [number, number];
/** two ways run on into each other, and a ramp runs along with them, where they turn less than this (cos of 20°) */
const ON = 0.94;
/** a piece of the drawn curve turns at most so far (radians) and is at least so long (m) */
const TURN = 0.022, LEAST = 3;
/** a bend whose middle lies nearer to the straight line than this stays straight (m) */
const FLAT = 0.015;

const unit = (x: number, z: number): V => {
  const l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
};
/** the direction at q of the circle through p, q and r */
function through(p: V, q: V, r: V): V {
  const a = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, b = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1;
  return unit(((q[0] - p[0]) / a) * b + ((r[0] - q[0]) / b) * a, ((q[1] - p[1]) / a) * b + ((r[1] - q[1]) / b) * a);
}
/** the direction at one end of a chord that belongs, on a circle, to the one at its other end */
const mirrored = (t: V, c: V): V => {
  const d = 2 * (t[0] * c[0] + t[1] * c[1]);
  return [d * c[0] - t[0], d * c[1] - t[1]];
};

/** a line through the same places on curves; `first`, `last`: its directions at its ends, if they are given */
export function curved(l: readonly number[], first: V | null = null, last: V | null = null): number[] {
  const n = l.length / 2, at = (i: number): V => [l[2 * i], l[2 * i + 1]];
  if (n < 2 || (n === 2 && !first && !last)) return [...l];
  const chord = (i: number) => unit(l[2 * i + 2] - l[2 * i], l[2 * i + 3] - l[2 * i + 1]);
  const T: V[] = [];
  for (let i = 1; i < n - 1; i++) T[i] = through(at(i - 1), at(i), at(i + 1));
  T[0] = first ?? mirrored(n > 2 ? T[1] : last!, chord(0));
  T[n - 1] = last ?? mirrored(T[n - 2], chord(n - 2));
  const out = [l[0], l[1]];
  for (let i = 0; i + 1 < n; i++) {
    const [px, pz] = at(i), [qx, qz] = at(i + 1), d = Math.hypot(qx - px, qz - pz), c = unit(qx - px, qz - pz), [a, b] = [T[i], T[i + 1]];
    const off = (t: V) => Math.abs(Math.atan2(t[0] * c[1] - t[1] * c[0], t[0] * c[0] + t[1] * c[1])), bent = Math.max(off(a), off(b));
    const m = (d * bent) / 4 < FLAT ? 1 : Math.max(2, Math.min(Math.floor(d / LEAST), Math.ceil((off(a) + off(b)) / TURN)));
    for (let k = 1; k < m; k++) {
      const t = k / m, u = 1 - t, h0 = u * u * (1 + 2 * t), h1 = t * t * (3 - 2 * t), g0 = u * u * t * d, g1 = -t * t * u * d;
      out.push(h0 * px + h1 * qx + g0 * a[0] + g1 * b[0], h0 * pz + h1 * qz + g0 * a[1] + g1 * b[1]);
    }
    out.push(qx, qz);
  }
  return out;
}

/** Bends the expressway's ways in place: their places, ends and junctions stay where the map has them. */
export function bendWays(edges: Pick<Edge, 'cls' | 'link' | 'a' | 'b' | 'line'>[]) {
  type Way = (typeof edges)[number];
  const ways = edges.filter((e) => e.cls === 'motorway' && e.line.length >= 4), ins = new Map<number, Way[]>(), outs = new Map<number, Way[]>();
  const add = (m: Map<number, Way[]>, k: number, e: Way) => (m.get(k) ?? m.set(k, []).get(k)!).push(e);
  for (const e of ways) add(outs, e.a, e), add(ins, e.b, e);
  const begins = new Map<Way, V>(), ends = new Map<Way, V>();
  for (const [node, from] of ins) {
    const to = outs.get(node) ?? [];
    let best = ON, dir: V | null = null;
    for (const p of from) for (const q of to) {
      const i = p.line.length, u = unit(p.line[i - 2] - p.line[i - 4], p.line[i - 1] - p.line[i - 3]), v = unit(q.line[2] - q.line[0], q.line[3] - q.line[1]), cos = u[0] * v[0] + u[1] * v[1];
      if (cos < ON) continue;
      const worth = cos + (p.link || q.link ? 0 : 1);
      if (worth > best) (best = worth), (dir = through([p.line[i - 4], p.line[i - 3]], [q.line[0], q.line[1]], [q.line[2], q.line[3]]));
    }
    if (!dir) continue;
    for (const p of from) {
      const i = p.line.length, u = unit(p.line[i - 2] - p.line[i - 4], p.line[i - 1] - p.line[i - 3]);
      if (u[0] * dir[0] + u[1] * dir[1] > ON) ends.set(p, dir);
    }
    for (const q of to) {
      const v = unit(q.line[2] - q.line[0], q.line[3] - q.line[1]);
      if (v[0] * dir[0] + v[1] * dir[1] > ON) begins.set(q, dir);
    }
  }
  for (const e of ways) e.line = curved(e.line, begins.get(e) ?? null, ends.get(e) ?? null);
}
