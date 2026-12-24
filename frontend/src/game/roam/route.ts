import type { RoamLimits, RoamRoute } from '../../api/roam';

type XZ = readonly [number, number];
const same = (a: XZ, b: XZ) => a[0] === b[0] && a[1] === b[1];

/** What the server takes for a route (config/game.php `roam.route`; `RoamLimits.route` brings the real ones). */
export const ROUTE_LIMITS: RoamLimits['route'] = { min_m: 400, max_m: 8000, max_points: 200, max_checkpoints: 24 };

/** A place on a line: the point nearest to where somebody is. */
export interface Nearest {
  /** metres along the line */
  s: number;
  /** metres to the side of it: + = right of the way it goes */
  side: number;
  /** metres to it */
  off: number;
}

/** A line over the ground, [x, z] in metres, and the way along it. Headings as everywhere: 0 = +z, x = sin, z = cos. */
export class RouteLine {
  readonly points: readonly XZ[];
  readonly length: number;
  /** metres along the line at each point */
  private readonly at: number[] = [0];

  constructor(line: readonly XZ[]) {
    const p = (this.points = line.filter((p, k) => !k || !same(p, line[k - 1])));
    if (p.length < 2) throw new Error('a line needs two places');
    for (let k = 1; k < p.length; k++) this.at.push(this.at[k - 1] + Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]));
    this.length = this.at[this.at.length - 1];
  }

  /** The piece a place lies on. */
  private piece(s: number) {
    let lo = 0, hi = this.at.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.at[mid] <= s) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  /** The place `s` metres along the line, and which way it goes there (before its start and past its end: straight on). */
  sample(s: number): { x: number; z: number; heading: number } {
    const k = this.piece(s), a = this.points[k], b = this.points[k + 1], len = this.at[k + 1] - this.at[k];
    const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len, d = s - this.at[k];
    return { x: a[0] + ux * d, z: a[1] + uz * d, heading: Math.atan2(ux, uz) };
  }

  /** The nearest point of the line's part from `from` to `to` metres. */
  nearest(x: number, z: number, from = 0, to = this.length): Nearest {
    const best: Nearest = { s: from, side: 0, off: Infinity };
    for (let k = this.piece(from); k < this.points.length - 1 && this.at[k] <= to; k++) {
      const a = this.points[k], b = this.points[k + 1], len = this.at[k + 1] - this.at[k];
      const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len, dx = x - a[0], dz = z - a[1];
      const s = Math.max(from, this.at[k], Math.min(to, this.at[k + 1], this.at[k] + dx * ux + dz * uz));
      const d = s - this.at[k], off = Math.hypot(dx - ux * d, dz - uz * d);
      if (off < best.off) {
        best.s = s;
        best.off = off;
        // (right of the heading is (−cos, sin): facing +z it is −x)
        best.side = -dx * uz + dz * ux;
      }
    }
    return best;
  }
}

/** The points of `line` that keep it within `tolerance` metres of itself (Douglas–Peucker). */
function thin(line: readonly XZ[], tolerance: number): XZ[] {
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const open: [number, number][] = [[0, line.length - 1]];
  while (open.length) {
    const [i, j] = open.pop()!;
    const [ax, az] = line[i], bx = line[j][0] - ax, bz = line[j][1] - az, len2 = bx * bx + bz * bz;
    let far = tolerance, at = -1;
    for (let k = i + 1; k < j; k++) {
      const x = line[k][0] - ax, z = line[k][1] - az;
      const u = len2 > 0 ? Math.max(0, Math.min(1, (x * bx + z * bz) / len2)) : 0;
      const d = Math.hypot(x - bx * u, z - bz * u);
      if (d > far) {
        far = d;
        at = k;
      }
    }
    if (at < 0) continue;
    keep[at] = 1;
    open.push([i, at], [at, j]);
  }
  return line.filter((_, k) => keep[k]);
}

const whole = (line: readonly XZ[]): [number, number][] =>
  line.map(([x, z]): [number, number] => [Math.round(x) + 0, Math.round(z) + 0]).filter((p, k, all) => !k || !same(p, all[k - 1]));

/**
 * A route the server takes, from a way through the streets (`way`: as many points as it needs, in metres). It keeps
 * to the way within about a metre as long as `max_points` allows. Null when it is too short or too long.
 *
 * `checkpoints`: metres along `way` where the racers have to pass (junctions where the way turns are good places: the
 * streets between two of them are everybody's own choice); left out, one every 400 m or so. `start`: the start line's
 * middle and the way the grid looks, when that is not the way's own beginning.
 */
export function routeFrom(way: readonly XZ[], opts: { start?: [number, number, number]; checkpoints?: readonly number[]; every?: number } = {}, limits = ROUTE_LIMITS): RoamRoute | null {
  let points = whole(way);
  for (let tolerance = 0.8; points.length > 2 && tolerance < 100; tolerance *= 1.4) {
    points = whole(thin(way, tolerance));
    if (points.length <= limits.max_points) break;
  }
  if (points.length < 2 || points.length > limits.max_points) return null;
  const line = new RouteLine(points), length = Math.round(line.length);
  if (length < limits.min_m || length > limits.max_m) return null;

  let gates: number[];
  if (opts.checkpoints) {
    // (thinning makes the line a little shorter: each one goes to the same place on it, not to the same figure)
    const from = new RouteLine(way);
    let last = 0;
    gates = opts.checkpoints.map((s) => {
      const p = from.sample(s), guess = (s / from.length) * line.length;
      return (last = Math.round(line.nearest(p.x, p.z, Math.max(last, guess - 60), Math.min(line.length, guess + 60)).s));
    });
  } else {
    const n = Math.max(0, Math.round(length / (opts.every ?? 400)) - 1);
    gates = Array.from({ length: n }, (_, k) => Math.round(((k + 1) * length) / (n + 1)));
  }
  gates = gates.filter((s, k) => s > 0 && s < length && (!k || s > gates[k - 1]));
  // (too many: evenly fewer)
  if (gates.length > limits.max_checkpoints) gates = Array.from({ length: limits.max_checkpoints }, (_, k) => gates[Math.floor((k * gates.length) / limits.max_checkpoints)]);

  const first = line.sample(0);
  const [x, z, heading] = opts.start ?? [first.x, first.z, first.heading];
  const r = (v: number, k: number) => Math.round(v * k) / k + 0;
  return { start: [r(x, 100), r(z, 100), r(heading, 1e4)], points, length_m: length, checkpoints: gates, laps: 1 };
}
