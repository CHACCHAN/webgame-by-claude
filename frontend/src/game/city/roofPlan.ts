/**
 * How the pitched roof of a house is made up: one roof over the box round its outline or, where the outline has a wing (an L, a T,
 * a Z), one over the main part and a lower one over each wing, which runs into the main one. All rise at one angle from eaves of
 * one height, so that their slopes meet in a valley, and no roof hangs over an open corner of the ground. (DOM-free.)
 */
import { USE, type Building } from './format';

export interface Box {
  x: number;
  z: number;
  /** along (dx, dz) and across */
  w: number;
  d: number;
  dx: number;
  dz: number;
  fill: number;
}
/** a roof over a part of a house; a wing's ridge runs outwards along (dx, dz) whatever its sides measure */
export interface RoofPart extends Box {
  /** null: the main roof; `slope`: the wing runs up against a slope of the main roof (in two valleys), `gable`: against its upright end if that has no hip */
  wing: null | 'slope' | 'gable';
}

/** the smallest box round an outline that lies along one of its walls */
export function boxOf(P: number[], A: number, least = 0.76): Box | null {
  let best: Box | null = null, size = Infinity;
  const n = P.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, L = Math.hypot(P[2 * j] - P[2 * i], P[2 * j + 1] - P[2 * i + 1]);
    if (L < 1.5) continue;
    const dx = (P[2 * j] - P[2 * i]) / L, dz = (P[2 * j + 1] - P[2 * i + 1]) / L, [u0, u1, v0, v1] = reach(P, dx, dz);
    const a = (u1 - u0) * (v1 - v0);
    if (a >= size) continue;
    size = a;
    best = { ...laid(u0, u1, v0, v1, dx, dz), fill: A / a };
  }
  return best && best.fill >= least ? best : null;
}
/** how far an outline reaches along (dx, dz) and across it */
function reach(P: readonly number[], dx: number, dz: number): [number, number, number, number] {
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let k = 0; k < P.length; k += 2) {
    const u = P[k] * dx + P[k + 1] * dz, v = -P[k] * dz + P[k + 1] * dx;
    (u0 = Math.min(u0, u)), (u1 = Math.max(u1, u)), (v0 = Math.min(v0, v)), (v1 = Math.max(v1, v));
  }
  return [u0, u1, v0, v1];
}
const laid = (u0: number, u1: number, v0: number, v1: number, dx: number, dz: number) => {
  const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
  return { x: um * dx - vm * dz, z: um * dz + vm * dx, w: u1 - u0, d: v1 - v0, dx, dz };
};
/** what of an outline lies where x·nx + z·nz < c (a wall that runs along the cut itself is no part of it) */
function cut(P: readonly number[], nx: number, nz: number, c: number): number[] {
  const out: number[] = [], n = P.length;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n, a = P[i] * nx + P[i + 1] * nz - c, b = P[j] * nx + P[j + 1] * nz - c;
    if (a < -1e-6) out.push(P[i], P[i + 1]);
    if (a < -1e-6 !== b < -1e-6) {
      const t = Math.min(1, Math.max(0, a / (a - b)));
      out.push(P[i] + (P[j] - P[i]) * t, P[i + 1] + (P[j + 1] - P[i + 1]) * t);
    }
  }
  return out;
}

/** a wing is worth a roof of its own from these measures on (m): how wide, how far out */
const WING = { wide: 1.9, out: 0.9 };

/** the roofs of a house with outline `P` (m) of `A` m²: the main one first; null: no pitched roof suits it */
export function roofPlan(P: number[], A: number): RoofPart[] | null {
  const whole = boxOf(P, A, 0);
  if (!whole) return null;
  const { dx, dz } = whole, wings: RoofPart[] = [];
  let rest = P, main = reach(P, dx, dz), covered = 0;
  const size = (r: readonly number[]) => (r[1] - r[0]) * (r[3] - r[2]);
  while (wings.length < 2 && (A - covered) / size(main) < 0.94) {
    // the cut along one of the box's two ways, through a corner, after which the two parts' boxes hold the least air
    let best: { main: typeof main; rest: number[]; wing: RoofPart; air: number } | null = null;
    for (const [ax, az] of [[dx, dz], [-dz, dx], [-dx, -dz], [dz, -dx]]) for (let k = 0; k < rest.length; k += 2) {
      // (the wing lies beyond the corner, seen along (ax, az))
      const c = rest[k] * ax + rest[k + 1] * az, [a0, a1, b0, b1] = reach(rest, ax, az);
      if (a1 - c < WING.out || c - a0 < WING.wide) continue;
      const body = cut(rest, ax, az, c), arm = cut(rest, -ax, -az, -c);
      if (body.length < 6 || arm.length < 6) continue;
      const m = reach(body, ax, az), w = reach(arm, ax, az), wide = w[3] - w[2], air = size([a0, a1, b0, b1]) - size(m) - size(w);
      // it lies before the main part, is no wider than that is deep (so that its ridge is the lower one), and saves a corner worth it
      if (wide < WING.wide || w[2] < m[2] - 0.3 || w[3] > m[3] + 0.3 || wide > Math.min(m[1] - m[0], m[3] - m[2]) + 0.05 || air < 0.06 * size([a0, a1, b0, b1])) continue;
      if (best && air <= best.air || !wings.every((o) => against(o, body))) continue;
      best = { main: reach(body, dx, dz), rest: body, air, wing: { ...laid(c, w[1], w[2], w[3], ax, az), fill: 1, wing: 'slope' } };
    }
    if (!best) break;
    wings.push(best.wing), (covered += best.wing.w * best.wing.d), (rest = best.rest), (main = best.main);
  }
  const total = size(main) + covered;
  if (A / total < 0.76) return null;
  const m: RoofPart = { ...laid(...main, dx, dz), fill: A / total, wing: null };
  // (the main ridge runs along the longer side)
  for (const w of wings) if (Math.abs(w.dx * m.dx + w.dz * m.dz) > 0.5 === m.w >= m.d) w.wing = 'gable';
  return [m, ...wings];
}
/** whether a wing still stands before what is left of the house */
function against(o: Box, body: readonly number[]) {
  const m = reach(body, o.dx, o.dz), v = -o.x * o.dz + o.z * o.dx;
  return Math.abs(m[1] - (o.x * o.dx + o.z * o.dz - o.w / 2)) < 0.3 && v - o.d / 2 > m[2] - 0.35 && v + o.d / 2 < m[3] + 0.35 && o.d <= Math.min(m[1] - m[0], m[3] - m[2]) + 0.05;
}

/** the box of a roof without walls: the survey's "other", one storey at most, long, narrow, and too low for anything else */
export function openRoof(b: Building, P: number[], A: number): Box | null {
  if (b.use !== USE.other || b.storeys > 1 || b.build === 3 || b.height < 22 || b.height > 48) return null;
  const q = boxOf(P, A, 0.7);
  if (!q) return null;
  const long = Math.max(q.w, q.d), short = Math.min(q.w, q.d);
  if (long < 10 || short > 4.8 || short < 1 || long < 3.5 * short) return null;
  return q.w >= q.d ? q : { ...q, w: q.d, d: q.w, dx: -q.dz, dz: q.dx };
}
/** … asked of the survey's outline alone */
export function isOpenRoof(b: Building): boolean {
  const P = b.ring.map((v) => v / 100), n = P.length / 2;
  let a = 0;
  for (let i = 0; i < n; i++) a += P[2 * i] * P[2 * ((i + 1) % n) + 1] - P[2 * ((i + 1) % n)] * P[2 * i + 1];
  return openRoof(b, P, Math.abs(a) / 2) !== null;
}
