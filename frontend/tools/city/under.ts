// The underpasses that can be driven (新宿御苑トンネル, 諏訪通りトンネル): their tubes and open ramps as lines with
// heights, cut into what lies in the open and what is covered, and the openings they need in the ground.
import { AREA } from './area';
import { UNDERPASS, pitOf, samples, type Edge } from './network';
import { MOUTH, type PitMouth } from './pit';

/** every `UNDER_STEP` metres along an underpass */
export const UNDER_STEP = 2;
/** the ground opens where the road lies this much deeper than what is beside it, and closes over it from `COVER` on */
const SINK = 0.3, COVER = 4.6;
/** under the ground from this depth on, where a street goes straight on into a hill or under a bridge */
const OVER = 2.5;
/** so far (m) into the street it comes out as may the mouth of such a one lie, where the map ends the tunnel while the bank is still over it */
const ON = 12;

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
  const out: Underpass[] = [], done = new Set<number>(), pit = pitOf(edges, y);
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
    const line: number[] = [], h: number[] = [], straight = chain.every(({ e }) => e.level < 0);
    const along = (e: Edge, fwd: boolean) => {
      const p = samples(e.line, 4).map((q, i) => [q.x, q.z, y[e.id][i] / 100]);
      return fwd ? p : p.reverse();
    };
    for (const { e, fwd } of chain) for (const q of along(e, fwd).slice(line.length ? 1 : 0)) line.push(q[0], q[1]), h.push(q[2]);
    /** the places where it comes out into the pit before the station */
    const mouths = ([0, 1] as const).map((end) => {
      const { e, fwd } = chain.at(-end)!, node = fwd === !!end ? e.b : e.a, i = end ? line.length - 2 : 0;
      return pit?.streets.some((q) => q.a === node || q.b === node) ? [line[i], line[i + 1]] : null;
    });
    if (straight) for (const end of [0, 1] as const) {
      const { e, fwd } = chain.at(end ? -1 : 0)!, node = fwd === !!end ? e.b : e.a, n = line.length, dx = end ? line[n - 2] - line[n - 4] : line[0] - line[2], dz = end ? line[n - 1] - line[n - 3] : line[1] - line[3];
      if (lattice(line[end ? n - 2 : 0], line[end ? n - 1 : 1]) - h[end ? h.length - 1 : 0] < OVER - 1) continue;
      const next = edges.filter((q) => q !== e && !mine.has(q.id) && (q.a === node || q.b === node) && q.fwd + q.back > 0).map((q) => {
        const p = along(q, q.a === node), rx = p[1][0] - p[0][0], rz = p[1][1] - p[0][1];
        return { p, turn: (rx * dx + rz * dz) / (Math.hypot(rx, rz) * Math.hypot(dx, dz) || 1) };
      }).sort((a, b) => b.turn - a.turn)[0];
      if (!next || next.turn < 0.7) continue;
      for (let i = 1, run = 0; i < next.p.length && run < ON; i++) {
        const [a, b] = [next.p[i - 1], next.p[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), f = Math.min(1, (ON - run) / (l || 1)), q = a.map((v, k) => v + (b[k] - v) * f);
        if (end) line.push(q[0], q[1]), h.push(q[2]);
        else line.unshift(q[0], q[1]), h.unshift(q[2]);
        run += l;
      }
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
    /** the least and the most that lies over the road there, from wall to wall (a bank may meet the road askew) */
    const across = deep.map((d, k) => {
      const p = Math.max(0, k - 1), q = Math.min(n, k + 1), dx = pts[3 * q] - pts[3 * p], dz = pts[3 * q + 1] - pts[3 * p + 1], l = (half + 0.45) / (Math.hypot(dx, dz) || 1);
      const all = [d, ...[1, -1].map((o) => lattice(pts[3 * k] + dz * l * o, pts[3 * k + 1] - dx * l * o) - pts[3 * k + 2])];
      return { least: Math.min(...all), most: Math.max(...all) };
    });
    const over = across.flatMap((d, k) => (d.least >= OVER ? [k] : []));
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
    // (a tunnel straight into a bank is open before its roof until the bank is over no part of the road any more; where
    // it goes on along it, as a wall beside the road, until the middle is free)
    if (straight) {
      const go = (k: number, o: 1 | -1, on: (k: number) => boolean) => {
        while (k + o >= 0 && k + o <= n && on(k + o)) k += o;
        return k;
      };
      const clear = (k: number, o: 1 | -1) => {
        const all = go(k, o, (q) => across[q].most >= OVER - 1), end = go(k, o, (q) => deep[q] >= OVER - 1) + o, mid = deep[end] > 0.1 && end > 0 && end < n ? end + o : end;
        return all > 0 && all < n && Math.abs(all - k) <= 5 && (all - mid) * o > 0 ? all : mid;
      };
      (from = Math.max(0, Math.min(from, roof[0][0] - 2, clear(roof[0][0], -1)))), (to = Math.min(n, Math.max(to, roof.at(-1)![1] + 2, clear(roof.at(-1)![1], 1))));
    }
    // (there a wall stands upright over the mouth: the roof begins right behind it)
    mouths.forEach((m, end) => {
      if (!m) return;
      const far = (k: number) => Math.hypot(pts[3 * k] - m[0], pts[3 * k + 1] - m[1]);
      let k = 0;
      for (let i = 1; i <= n; i++) if (far(i) < far(k)) k = i;
      if (end) (roof.at(-1)![1] = k + MOUTH / UNDER_STEP), (to = k + MOUTH / UNDER_STEP + 1);
      else (roof[0][0] = k - MOUTH / UNDER_STEP), (from = k - MOUTH / UNDER_STEP - 1);
    });
    out.push({ name: t.name, pts, half, fwd: t.fwd, back: t.back, roof, body: [from, to], edges: chain.map(({ e, fwd }) => (fwd ? e.id : -1 - e.id)) });
  }
  return out;
}

/** The ends of the roofs that come out at the bottom of the station's pit, and the way out of them: there its wall stands (`Pit.find`). */
export function pitMouths(edges: Edge[], ramps: number[], y: number[][]): PitMouth[] {
  const nodes = (pitOf(edges, y)?.streets ?? []).flatMap(({ line }) => [line.slice(0, 2), line.slice(-2)]);
  // (where they lie does not depend on the ground over them)
  return underpasses(edges, ramps, y, () => 1e3, () => true).flatMap(({ pts, half, roof }) => [roof[0][0], roof.at(-1)![1]].flatMap((k, end) => {
    const x = pts[3 * k], z = pts[3 * k + 1], a = 3 * Math.max(0, k - 1), b = Math.min(pts.length - 3, 3 * k + 3), o = (end ? 1 : -1) / (Math.hypot(pts[b] - pts[a], pts[b + 1] - pts[a + 1]) || 1);
    return nodes.some((n) => Math.hypot(n[0] - x, n[1] - z) < MOUTH + UNDER_STEP) ? [{ x, z, dx: (pts[b] - pts[a]) * o, dz: (pts[b + 1] - pts[a + 1]) * o, half: half + WALLS }] : [];
  }));
}

/** the walls beside an open ramp (m) */
const WALLS = 0.45;
/** The openings in the ground: strips (rings) as wide as the ramp and its walls. */
export function openings(u: Underpass, wall = WALLS) {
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
