// The underside of 新宿大ガード. A pair of longitudinal girders per
// track. Follow their actual survey polylines, including the slight
// bends. Only the two tiles of this crossing get this steelwork.
import { along } from './bridges';
import { PART, type Part } from './format';
import { paint, STUFF, type Paint, type Solids, type V3 } from './mesh';
import { sweep, type Rim } from './rims';

const GREEN = paint('#587768', STUFF.paint), SIDE = paint('#40594d', STUFF.paint);
const JOINT = paint('#64826f', STUFF.paint), BOLT = paint('#37463d', STUFF.metal);
const DEPTH = 8; // dm

/** A point on the underside of a plate at a given northing, in tile metres. */
function at({ pts }: Part, z: number): V3 {
  const end = pts.length - 3, forward = pts[end + 1] > pts[1];
  let i = 0;
  while (i + 3 < end && (z * 100 > pts[i + 4]) === forward) i += 3;
  const t = (z * 100 - pts[i + 1]) / (pts[i + 4] - pts[i + 1]);
  const mix = (k: number) => (pts[i + k] + (pts[i + k + 3] - pts[i + k]) * t) / 100;
  return [mix(0), mix(2) - DEPTH / 10, z];
}

// Rectangular steel with a grade. Ends inside a web or gusset.
// The camera can see the underside and the two cheeks.
function brace(out: Solids, [x, y, z]: V3, [u, v, w]: V3, rise: number, width: number, depth: number) {
  const r = width * 0.5 / Math.hypot(u - x, w - z), a = (z - w) * r, b = (u - x) * r;
  const p: V3 = [x + a, y + rise, z + b], q: V3 = [u + a, v + rise, w + b];
  const s: V3 = [x - a, y + rise, z - b], t: V3 = [u - a, v + rise, w - b];
  const up = ([x, y, z]: V3): V3 => [x, y + depth, z];
  out.quad(s, t, q, p, GREEN);
  out.quad(p, q, up(q), up(p), SIDE);
  out.quad(t, s, up(s), up(t), SIDE);
}

function lattice(out: Solids, a: Part, b: Part) {
  const first = (p: Part) => Math.min(p.pts[1], p.pts[p.pts.length - 2]) / 100;
  const last = (p: Part) => Math.max(p.pts[1], p.pts[p.pts.length - 2]) / 100;
  const z0 = Math.max(first(a), first(b), 46.6) + 0.25;
  const z1 = Math.min(last(a), last(b), 94.8) - 0.25;
  if (z1 <= z0) return;
  const n = Math.ceil((z1 - z0) / 3.65);
  for (let i = 0; i <= n; i++) {
    const z = z0 + (z1 - z0) * (i / n), p = at(a, z), q = at(b, z);
    brace(out, p, q, 0.045, 0.19, 0.30);
    for (const [x, y] of [p, q]) {
      out.box(x, z, y - 0.026, y + 0.026, 0.425, 0.365, 1, 0, JOINT, 47);
      if (out.sides(8) === 8) {
        for (const k of [-1, 1]) out.box(x + 0.12 * k, z, y - 0.053, y - 0.024, 0.047, 0.047, 1, 0, BOLT, 47);
      }
    }
    if (!i) continue;
    const prev = z0 + (z1 - z0) * ((i - 1) / n);
    brace(out, at(a, prev), q, 0.068, 0.132, 0.053);
    brace(out, at(b, prev), p, 0.126, 0.132, 0.053);
  }
}

export function omeGirders(low: Solids, parts: readonly Part[], main: boolean): readonly Part[] {
  const plate = (p: Part) => p.t === PART.girder && p.p[0] === 1;
  if (main) {
    const beams = parts.filter(plate).sort((a, b) => at(a, 68)[0] - at(b, 68)[0]);
    // The easternmost pair continues across a tile edge. End its last
    // brace at the joint. The two continuations keep the same depth.
    for (let i = 1; i < beams.length; i += 2) lattice(low, beams[i - 1], beams[i]);
  }
  // The shallowest generic webs were embedded in the slab. Keep their
  // upper edges and the surveyed railway above in place.
  return parts.map((q) => plate(q) ? { ...q, p: [1, q.p[1], DEPTH, q.p[3]] } : q);
}

// The outer girders have a horizontal angle and vertical ribs with a
// broad toe. The posts of the top rail stand over the ribs. See the
// oblique view towards 西新宿 in docs/SHINJUKU.md.
const EDGE = paint('#549080', STUFF.paint), SHADE = paint('#2e574c', STUFF.paint);
export function omeRibs(low: Solids, r: Rim, from: number, to: number, under: number, over: number) {
  const beam = (a: number, b: number, lo: number, hi: number, c: Paint, back = false) =>
    sweep(low, r, from, to, (i) => {
      const h = r.y[i], s: [number, number][] = [[a, h + lo], [b, h + lo], [b, h + hi], [a, h + hi]];
      if (back) s.push(s[0]);
      return s;
    }, c);
  beam(0.01, 0.138, -0.145, -0.086, EDGE);
  beam(0.01, 0.075, -0.20, -0.132, SHADE);
  beam(0.01, 0.163, -under - 0.007, -under + 0.058, SHADE);
  beam(-0.094, 0.046, over + 0.568, over + 0.65, EDGE, true);
  for (const [x, z, y, dx, dz] of along(r, from, to, (i) => r.y[i], 1.56)) {
    const box = (offset: number, lo: number, hi: number, width: number, thick: number, c: Paint, faces: number) =>
      low.box(x - dz * offset, z + dx * offset, y + lo, y + hi, width, thick, dx, dz, c, faces);
    box(-0.02, over + 0.02, over + 0.57, 0.083, 0.084, EDGE, 15);
    box(0.079, -under, over, 0.045, 0.14, SHADE, 3);
    box(0.159, -under - 0.014, over + 0.015, 0.108, 0.037, EDGE, 15);
    if (low.sides(8) === 8) for (const h of [-under + 0.11, -0.27, 0.02, over - 0.10])
      box(0.184, h - 0.018, h + 0.018, 0.036, 0.018, BOLT, 59);
  }
}
