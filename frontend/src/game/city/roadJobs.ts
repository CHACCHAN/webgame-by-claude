// A street's asphalt is not one: it was laid stretch by stretch, one side this year and the other in ten, and where two
// jobs meet there is a seam from kerb to kerb with a band of tar over it. Which stretch was done when is told here for the
// whole town (from the streets alone, so every tile and everyone sees the same), and laid as one piece from edge to edge
// that carries the street's own coordinates: across from its line and along it. By those the ground's shader draws what runs
// with the traffic (`streetFloor.ts`); between the streets' ends, on the junctions, lies the ground's own surface.
// (DOM-free: the city's workers.)
import { KIND, ROAD as CLASS, TILE, type Roads, type Street } from './format';
import { hash } from './mesh';
import { MARK, type Layer } from './paving';
import { lanesOf } from './traffic/paths';

/** a stretch laid in one go: from … to along the street's line (dm), what of its width (dm to the right of the line), how old it is (0 … 1) */
export interface Job {
  from: number;
  to: number;
  left: number;
  right: number;
  age: number;
}
export interface Jobs {
  /** per street; empty: none is laid on it (bridges, underpasses, footways) */
  of: Job[][];
  /** how old the asphalt of each junction is */
  node: Float32Array;
}

const ON = 1 << KIND.road;
/** dm a stretch is long, at most and at least */
const LONG = 1300, SHORT = 260;
const lengthOf = (s: Street) => {
  let d = 0;
  for (let k = 2; k < s.line.length; k += 2) d += Math.hypot(s.line[k] - s.line[k - 2], s.line[k + 1] - s.line[k - 1]);
  return d;
};
/** a place so far along a street's line (dm) */
const placeAt = (s: Street, d: number): [number, number] => {
  let k = 2, n = 0;
  for (; k < s.line.length; k += 2) {
    n = Math.hypot(s.line[k] - s.line[k - 2], s.line[k + 1] - s.line[k - 1]);
    if (d <= n || k + 2 >= s.line.length) break;
    d -= n;
  }
  const f = n ? d / n : 0;
  return [s.line[k - 2] + (s.line[k] - s.line[k - 2]) * f, s.line[k - 1] + (s.line[k + 1] - s.line[k - 1]) * f];
};

/** how old the asphalt under each part of a street's line is, from node to node (dm): what a lane `off` m to the right of it runs over */
export function agesAlong(roads: Roads, i: number): { from: number; to: number; at(off: number): number }[] {
  const s = roads.streets[i], { of, node } = jobsOf(roads), jobs = of[i], L = lengthOf(s);
  if (!jobs.length) return [{ from: 0, to: L, at: () => 0.5 }];
  // (what a cell half in the stretch and half on the junction says would show beside the seam as a soft edge: the junction has them)
  const over = 7.5, out = [{ from: 0, to: jobs[0].from + over, at: () => node[s.a] ?? jobs[0].age }] as { from: number; to: number; at(off: number): number }[];
  for (const from of new Set(jobs.map((j) => j.from))) {
    const mine = jobs.filter((j) => j.from === from), to = mine[0].to;
    out.push({ from: from === jobs[0].from ? from + over : from, to: to === jobs[jobs.length - 1].to ? to - over : to, at: (off) => (mine.find((j) => off * 10 < j.right) ?? mine[mine.length - 1]).age });
  }
  out.push({ from: jobs[jobs.length - 1].to - over, to: L, at: () => node[s.b] ?? jobs[jobs.length - 1].age });
  return out.filter((p) => p.to - p.from > 1);
}

/** how old a street of a class lets its asphalt get (0 a lane … 7): the big ones are laid anew long before they are cracked all over */
const KEPT = [1, 1, 0.92, 0.74, 0.58, 0.52, 0.52, 0.5];
/** where a street is laid half by half: on the line between two lanes, m to the right of its own line */
export const seamOf = (s: Street, dice: number): number | null => {
  const [fwd, back] = lanesOf(s), all = [...fwd, ...back].sort((a, b) => a - b), k = fwd.length && back.length ? fwd.length : 1 + Math.floor(dice * (all.length - 1));
  return k > 0 && k < all.length ? (all[k - 1] + all[k]) / 2 : null;
};

const known = new WeakMap<Roads, Jobs>();
export function jobsOf(roads: Roads): Jobs {
  let j = known.get(roads);
  if (!j) known.set(roads, (j = plan(roads)));
  return j;
}

function plan(roads: Roads): Jobs {
  const node = new Float32Array(roads.nodes.length).fill(0.5), best = new Float32Array(roads.nodes.length).fill(-1);
  const of = roads.streets.map((s, i): Job[] => {
    if (s.level !== 0 || s.cls <= CLASS.walk) return [];
    const L = lengthOf(s), a = s.ma, b = L - s.mb, wide = s.l + s.r;
    if (b - a < 40) return [];
    // (streets of one name are one job more often than not, some 90 m of them at a time)
    const cut = [a];
    for (let d = a; ;) {
      d += SHORT + hash(i, cut.length, 61) * (LONG - SHORT);
      if (d > b - SHORT * 0.7) break;
      cut.push(d);
    }
    cut.push(b);
    const out: Job[] = [];
    for (let k = 1; k < cut.length; k++) {
      const [x, z] = placeAt(s, (cut[k] + cut[k - 1]) / 2), cx = Math.floor(x / 900), cz = Math.floor(z / 900);
      const kept = KEPT[s.cls] ?? 1, age = (s.name ? hash(s.name * 131 + cx, cz, 17) : hash(i, k, 17)) * kept;
      // (one side of a wide street by itself, or one lane of it: some years before or after the other)
      const at = wide >= 75 && s.fwd + s.back >= 2 && hash(i, k, 67) < 0.36 ? seamOf(s, hash(i, k, 83)) : null, years = (0.12 + 0.2 * hash(i, k, 71)) * kept;
      const seam = at === null ? 0 : at * 10, other = age < kept / 2 ? age + years : age - years;
      if (at !== null) out.push({ from: cut[k - 1], to: cut[k], left: -s.l, right: seam, age }, { from: cut[k - 1], to: cut[k], left: seam, right: s.r, age: other });
      else out.push({ from: cut[k - 1], to: cut[k], left: -s.l, right: s.r, age });
    }
    // (a junction was laid with its bigger street, or by itself where signals stand)
    const rank = s.cls * 1000 + wide;
    for (const [n, job] of [[s.a, out[0]], [s.b, out[out.length - 1]]] as const) if (n < node.length && rank > best[n]) (best[n] = rank), (node[n] = roads.nodes[n].signal && hash(n, 5, 73) < 0.6 ? hash(n, 6, 73) * (KEPT[s.cls] ?? 1) : job.age);
    return out;
  });
  return { of, node };
}

/** a piece's `shade` */
export const jobShade = (age: number) => Math.max(0, Math.min(1, age));

/** `x`, `z`: the tile's corner (m, from the city's origin) */
export function layJobs(l: Layer, roads: Roads, x: number, z: number) {
  const jobs = jobsOf(roads), side = TILE * 10, X = x * 10, Z = z * 10;
  for (const [i, s] of roads.streets.entries()) {
    const mine = jobs.of[i];
    if (!mine.length) continue;
    const room = Math.max(s.l, s.r) + 10;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let k = 0; k < s.line.length; k += 2) (x0 = Math.min(x0, s.line[k])), (x1 = Math.max(x1, s.line[k])), (z0 = Math.min(z0, s.line[k + 1])), (z1 = Math.max(z1, s.line[k + 1]));
    if (x1 < X - room || z1 < Z - room || x0 > X + side + room || z0 > Z + side + room) continue;
    for (const job of mine) {
      const line = piece(s, job.from, job.to);
      for (let k = 0; k < line.length; k += 2) (line[k] = (line[k] - X) * 10), (line[k + 1] = (line[k + 1] - Z) * 10);
      // (`strip` tells to the left of the way: right of it is negative)
      l.strip(line, false, -job.right * 10, -job.left * 10, ON, MARK.job, jobShade(job.age), 0.04, job.from / 10, false);
      // (the seam across its end, tarred over: 8 cm, or a band one sees from afar)
      const n = line.length, w = (job.right - job.left) * 10, dx = line[n - 2] - line[n - 4], dz = line[n - 1] - line[n - 3], q = Math.hypot(dx, dz) || 1, m = ((job.right + job.left) / 2) * 10;
      const tar = hash(i, Math.round(job.to), 79), thick = tar < 0.35 ? 0.09 : 0.03;
      for (const [px, pz, on] of [[line[n - 2], line[n - 1], true], [line[0], line[1], job.from === s.ma]] as const) if (on) l.rect(px - (dz / q) * m, pz + (dx / q) * m, Math.atan2(dx, dz) + Math.PI / 2, thick * 100 + 5, w, ON, MARK.tar, thick, 0.06);
    }
  }
}

/** the piece of a street's line between two places along it (dm) */
export function piece(s: Street, from: number, to: number): number[] {
  const out = [...placeAt(s, from)];
  let d = 0;
  for (let k = 2; k < s.line.length - 2; k += 2) {
    d += Math.hypot(s.line[k] - s.line[k - 2], s.line[k + 1] - s.line[k - 1]);
    if (d > from + 1 && d < to - 1) out.push(s.line[k], s.line[k + 1]);
  }
  out.push(...placeAt(s, to));
  return out;
}
