// The underpasses that can be driven (新宿御苑トンネル, 諏訪通りトンネル): their tubes and open ramps as lines with
// heights, cut into what lies in the open and what is covered, and the openings they need in the ground.
import { AREA } from './area';
import { UNDERPASS, samples, type Edge } from './network';

/** every `UNDER_STEP` metres along an underpass */
export const UNDER_STEP = 2;
/** the ground opens where the road lies this much deeper than what is beside it, and closes over it from `COVER` on */
const SINK = 0.3, COVER = 4.6;
/** under the ground from this depth on, where a street goes straight on into a hill or under a bridge */
const OVER = 2.5;

export interface Underpass {
  name: string;
  /** x, z, y (m) every UNDER_STEP */
  pts: number[];
  /** half the width between the walls (m) */
  half: number;
  /** lanes with the line, against it */
  fwd: number;
  back: number;
  /** stretches (sample indices, from … to) with a roof over them, and all of it that is a structure (open or covered) */
  roof: [number, number][];
  body: [number, number];
  /** the edges it is made of, in order; negative = run backwards (−1 − id) */
  edges: number[];
}

/** `lattice`: the ground's height; `street`: whether a street lies on the ground there */
export function underpasses(edges: Edge[], ramps: number[], y: number[][], lattice: (x: number, z: number) => number, street: (x: number, z: number) => boolean): Underpass[] {
  const mine = new Map<number, Edge>();
  for (const e of edges) if ((e.level < 0 && UNDERPASS.has(e.way)) || ramps.includes(e.id)) mine.set(e.id, e);
  const at = new Map<number, Edge[]>();
  for (const e of mine.values()) for (const j of [e.a, e.b]) (at.get(j) ?? at.set(j, []).get(j)!).push(e);
  const out: Underpass[] = [], done = new Set<number>();
  for (const t of mine.values()) {
    if (t.level >= 0 || done.has(t.id)) continue;
    // the chain: from this tube both ways as far as it goes
    const chain: { e: Edge; fwd: boolean }[] = [{ e: t, fwd: true }];
    done.add(t.id);
    for (;;) {
      const last = chain.at(-1)!, end = last.fwd ? last.e.b : last.e.a, next = at.get(end)!.find((e) => !done.has(e.id));
      if (!next) break;
      done.add(next.id);
      chain.push({ e: next, fwd: next.a === end });
    }
    for (;;) {
      const first = chain[0], end = first.fwd ? first.e.a : first.e.b, next = at.get(end)!.find((e) => !done.has(e.id));
      if (!next) break;
      done.add(next.id);
      chain.unshift({ e: next, fwd: next.b === end });
    }
    const line: number[] = [], h: number[] = [];
    for (const { e, fwd } of chain) {
      const p = samples(e.line, 4).map((q, i) => [q.x, q.z, y[e.id][i] / 100]);
      if (!fwd) p.reverse();
      for (const q of line.length ? p.slice(1) : p) line.push(q[0], q[1]), h.push(q[2]);
    }
    // the same heights at an even step
    let run = 0;
    const s = [0];
    for (let i = 2; i < line.length; i += 2) s.push((run += Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1])));
    const n = Math.max(2, Math.round(run / UNDER_STEP)), pts: number[] = [];
    for (let k = 0, i = 1; k <= n; k++) {
      const want = (run * k) / n;
      while (i < s.length - 1 && s[i] < want) i++;
      const f = Math.min(1, Math.max(0, (want - s[i - 1]) / (s[i] - s[i - 1] || 1)));
      pts.push(line[2 * i - 2] + (line[2 * i] - line[2 * i - 2]) * f, line[2 * i - 1] + (line[2 * i + 1] - line[2 * i - 1]) * f, h[i - 1] + (h[i] - h[i - 1]) * f);
    }
    const deep: number[] = [];
    for (let k = 0; k <= n; k++) deep.push(lattice(pts[3 * k], pts[3 * k + 1]) - pts[3 * k + 2]);
    // (a street that goes straight on under a bridge has no ramps: all of it that has something over it lies under the
    // roof but for its mouths, where one looks at the portal's wall)
    const lanes = t.fwd + t.back, half = Math.max(3.6, lanes * 1.625 + 0.6);
    const straight = chain.every(({ e }) => e.level < 0);
    /** the least and the most that lies over the road there, from wall to wall (a bank may meet the road askew) */
    const across = deep.map((d, k) => {
      const p = Math.max(0, k - 1), q = Math.min(n, k + 1), dx = pts[3 * q] - pts[3 * p], dz = pts[3 * q + 1] - pts[3 * p + 1], l = (half + 0.45) / (Math.hypot(dx, dz) || 1);
      const all = [d, ...[1, -1].map((o) => lattice(pts[3 * k] + dz * l * o, pts[3 * k + 1] - dx * l * o) - pts[3 * k + 2])];
      return { least: Math.min(...all), most: Math.max(...all) };
    });
    const over = across.flatMap((d, k) => (d.least >= OVER ? [k] : [])), rise = across.flatMap((d, k) => (d.most >= OVER - 1 ? [k] : []));
    const roof: [number, number][] = straight ? [[Math.max(1, over[0] ?? 1), Math.min(n - 1, over.at(-1) ?? n - 1)]] : [];
    for (let k = 0, from = -1; !straight && k <= n + 1; k++) {
      const on = k <= n && deep[k] >= COVER;
      if (on && from < 0) from = k;
      if (!on && from >= 0) {
        if (k - 1 - from >= 4) roof.push([from, k - 1]);
        from = -1;
      }
    }
    if (!roof.length) continue;
    // (short gaps between two roofs are roofed too: a dip of the ground above, not an opening)
    for (let q = roof.length - 1; q > 0; q--) if (roof[q][0] - roof[q - 1][1] < 18) roof[q - 1][1] = roof[q][1], roof.splice(q, 1);
    // (it ends where the ground has come down to it and is a street there)
    let from = roof[0][0], to = roof.at(-1)![1], more = 6;
    const bare = (k: number) => !street(pts[3 * k], pts[3 * k + 1]) && more-- > 0;
    while (from > 0 && (deep[from - 1] > SINK || bare(from))) from--;
    more = 6;
    while (to < n && (deep[to + 1] > SINK || bare(to))) to++;
    // (a tunnel straight into a bank is open before its roof as far as the portal is deep: the land rises there)
    if (straight) (from = Math.max(0, Math.min(from, roof[0][0] - 2, Math.max(rise[0] ?? n, roof[0][0] - 5)))), (to = Math.min(n, Math.max(to, roof.at(-1)![1] + 2, Math.min(rise.at(-1) ?? 0, roof.at(-1)![1] + 5))));
    out.push({ name: t.name, pts, half, fwd: t.fwd, back: t.back, roof, body: [from, to], edges: chain.map(({ e, fwd }) => (fwd ? e.id : -1 - e.id)) });
  }
  return out;
}

/** The openings in the ground: strips (rings) as wide as the ramp and its walls. */
export function openings(u: Underpass, wall = 0.45) {
  const out: number[][] = [], w = u.half + wall;
  const strip = (a: number, b: number) => {
    if (b <= a) return;
    const l: number[] = [], r: number[] = [];
    for (let k = a; k <= b; k++) {
      const p = Math.max(0, k - 1), q = Math.min(u.pts.length / 3 - 1, k + 1);
      let dx = u.pts[3 * q] - u.pts[3 * p], dz = u.pts[3 * q + 1] - u.pts[3 * p + 1];
      const n = Math.hypot(dx, dz) || 1;
      (dx /= n), (dz /= n);
      l.push(u.pts[3 * k] + dz * w, u.pts[3 * k + 1] - dx * w);
      r.unshift(u.pts[3 * k] - dz * w, u.pts[3 * k + 1] + dx * w);
    }
    out.push([...l, ...r]);
  };
  let k = u.body[0];
  for (const [a, b] of u.roof) strip(k, a), (k = b);
  strip(k, u.body[1]);
  return out;
}
export const inArea = (x: number, z: number) => x >= AREA.x0 && x < AREA.x1 && z >= AREA.z0 && z < AREA.z1;
