// A small exhibition of folds in paper and clay. Original pieces for
// the gallery under the tracks. Dimensions here are metres, u goes to
// the right as one looks at the wall and d comes out towards the viewer.
import { paint, STUFF, type Paint, type Solids, type V3 } from './mesh';
import type { Plane } from './shops';

const inks = ['#c64331', '#156061', '#346c9e', '#d9922e', '#6a365d'].map((s) => paint(s, STUFF.paint));
const IVORY = paint('#f0dab0', STUFF.paint), GOLD = paint('#d7ac61', STUFF.metal);
const INK = paint('#203a45', STUFF.paint), WIRE = paint('#726455', STUFF.metal);

// Each print is drawn in its own plane. Leave a border of bare paper
// around the radiating folds. The four sweeps include all four corners.
export function fanPrint(out: Solids, f: Plane, u: number, y: number, id: number) {
  const a = inks[id], b = inks[(id + 2) % 5], n = 4 * (6 + id);
  const at = (x: number, v: number) => f.p(u + x, y + v, 0.077);
  const centre = at(0, 0);
  const spoke = (i: number) => {
    const t = 4 * i / n, x = 0.36 * (t < 1 ? 2 * t - 1 : t < 2 ? 1 : t < 3 ? 5 - 2 * t : -1);
    const z = 0.53 * (t < 1 ? -1 : t < 2 ? 2 * t - 3 : t < 3 ? 1 : 7 - 2 * t);
    const r = Math.hypot(x, z);
    const p = (d: number) => at(d * x / r, 1.29 * d * z / r);
    return [p(0.059), p(i % 2 ? 0.09 + 0.023 * id : 0.259), p(0.302), p(0.319), at(x, z)];
  };
  let l = spoke(0);
  for (let i = 1; i <= n; i++) {
    const r = spoke(i);
    out.tri(centre, l[0], r[0], GOLD);
    const colours = [i % 2 ? a : b, id % 2 ? INK : IVORY, a, id % 2 ? IVORY : INK];
    for (let j = 0; j < 4; j++) out.quad(l[j], l[j + 1], r[j + 1], r[j], colours[j]);
    l = r;
  }
}

// A pointed tail, pleated wings, a folded beak. The folds are paper,
// with the ink one sees from the other side on their backs.
function crane(o: Solids, f: Plane, u: number, y: number, d: number, scale: number, id: number) {
  const a = inks[id % 5], b = inks[(id + 2) % 5], angle = (id % 2 ? 1 : -1) * (0.48 + id * 0.048);
  const c = scale * Math.cos(angle), s = scale * Math.sin(angle);
  const p = (x: number, h: number, z: number) => f.p(u + x * c - z * s, y + scale * h, d + z * c + x * s);
  const fold = (l: V3, r: V3, t: V3, colour: Paint) => {
    o.tri(l, r, t, colour);
    o.tri(r, l, t, colour);
  };
  const base = p(0, -0.07, 0), peak = p(0.016, 0.125, 0), front = p(0.113, 0.021, 0);
  const back = p(-0.108, 0.032, 0), tail = p(-0.35, 0.294, 0);
  const head = p(0.226, 0.346, 0), beak = p(0.36, 0.234, 0), chin = p(0.258, 0.265, 0);
  for (const side of [-1, 1]) {
    const rib = p(-0.015, 0.052, 0.109 * side), root = p(0.128, -0.026, 0.033 * side);
    const tip = p(-0.102, id % 3 ? 0.2 : 0.318, side * 0.391);
    fold(peak, back, rib, b);
    fold(peak, rib, front, a);
    fold(base, back, rib, a);
    fold(base, rib, root, b);
    fold(root, front, rib, IVORY);
    fold(peak, rib, tip, IVORY);
    fold(rib, root, tip, a);
    fold(rib, back, tail, a);
    if (side === 1) fold(base, back, tail, b);
    fold(root, front, head, a);
    fold(root, head, chin, b);
  }
  fold(head, chin, beak, a);
}

// A hollow pot turned in successive, slightly offset rings.
function pot(o: Solids, f: Plane, u: number, y: number, id: number) {
  const n = 8 + 2 * (id % 3), a = inks[id], b = inks[(id + 1) % 5];
  const neck = [0.135, 0.057, 0.182, 0.089, 0.125][id], height = 0.59 + 0.057 * id;
  const ring = (h: number, radius: number, offset: number) => Array.from({ length: n }, (_, i) => {
    const t = (i + offset) * Math.PI * 2 / n;
    return f.p(u + radius * Math.cos(t), y + h * height, -0.43 + radius * Math.sin(t));
  });
  const profile = [ring(0, 0.137, 0), ring(0.08, 0.135, 0), ring(0.35 + 0.08 * id, 0.234 + 0.038 * (id % 2), 0.5),
    ring(0.8, neck, 0), ring(1, neck + 0.028, 0.5), ring(1, neck, 0.5), ring(0.74, neck - 0.025, 0)];
  const colours = [INK, a, b, a, GOLD, INK];
  for (let j = 0; j < n; j++) {
    const k = (j + 1) % n;
    for (let l = 0; l < profile.length - 1; l++) {
      const lo = profile[l], hi = profile[l + 1];
      o.tri(lo[j], hi[j], hi[k], colours[l]);
      o.tri(lo[j], hi[k], lo[k], l === 1 ? IVORY : l === 2 ? a : colours[l]);
    }
    o.tri(profile[6][k], profile[6][j], f.p(u, y + 0.52 * height, -0.43), INK);
  }
}

export function sculpture(o: Solids, f: Plane, u: number, y: number, id: number) {
  // A short plinth and the label in front of it.
  f.box(o, u - 0.286, u + 0.286, y, y + 0.119, -0.72, -0.14, INK, 31);
  f.box(o, u - 0.287, u + 0.287, y + 0.119, y + 0.135, -0.721, -0.139, GOLD, 31);
  f.box(o, u - 0.102, u + 0.102, y + 0.029, y + 0.098, -0.141, -0.13, IVORY);
  if (id % 2) return pot(o, f, u, y + 0.135, (id - 1) / 2);
  const pair = id === 2 || id === 6;
  const bird = (x: number, h: number, d: number, size: number, i: number) => {
    f.box(o, x - 0.006, x + 0.006, y + 0.135, y + h - size * 0.068, d - 0.006, d + 0.006, WIRE, 15);
    crane(o, f, x, y + h, d, size, i);
  };
  bird(u + (pair ? 0.1 : 0), pair ? 0.757 : 0.481, -0.426, pair ? 0.61 : 0.88, id);
  if (pair) bird(u - 0.097, 0.342, -0.349, 0.637, id + 1);
}
