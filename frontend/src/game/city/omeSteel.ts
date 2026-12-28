// The underside of 新宿大ガード. A pair of longitudinal girders per
// track. Follow their actual survey polylines, including the slight
// bends. Only the two tiles of this crossing get this steelwork.
import { PART, type Part } from './format';
import { paint, STUFF, type Solids, type V3 } from './mesh';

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
