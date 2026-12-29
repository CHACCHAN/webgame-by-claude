// TP02. The two curved wings stream in four independent sections.
// Measure the groups of three windows along the surveyed segments.
// Each section has a lower, flat roof behind its parapets.
import { USE, type Building } from './format';
import type { HouseOut, pack565 } from './houses';
import { Plane } from './shops';
import { Assembly, STONE as K, slab } from './tochoStone';
import { streetWall, wingRoof } from './tochoOuter';

const wings = [
  { x: -1664, z: 1024, left: 5, right: 0, groups: 5, seed: 411, street: [6],
    high: 258, roofs: 5, flat: 0, floor: 264,
    ring: [9473, 6937, 9318, 6902, 8978, 6773, 8350, 6644, 6945, 6706, 6747, 6746, 6619, 6094, 9210, 5586] },
  { x: -1664, z: 1024, left: 8, right: 19, groups: 8, seed: 416, street: [9, 10, 11, 12],
    high: 261, roofs: 8, flat: 7, floor: 249,
    ring: [12234, 9157, 11978, 8796, 11845, 8628, 11566, 8311, 11264, 8023, 10795, 7654, 10065, 7198, 9694, 7024, 9474, 6937, 9211, 5586, 14287, 4581, 14416, 5204, 15047, 5084, 15643, 8223, 12993, 8761, 13069, 9193, 12892, 9441, 12811, 9597, 12744, 9756, 12688, 9942] },
  { x: -1536, z: 1152, left: 16, right: 7, groups: 7, seed: 430, street: [2, 3, 4, 5],
    high: 261, roofs: 6, flat: 1, floor: 245,
    ring: [1109, 669, 1196, 1006, 3840, 517, 4463, 3673, 3837, 3800, 3941, 4403, -545, 5292, -885, 3567, -588, 3199, -433, 2989, -198, 2593, -20, 2227, 136, 1812, 243, 1472, 335, 1106, 424, 501, 468, 72, 636, 271, 747, 384, 947, 560] },
  { x: -1664, z: 1152, left: 2, right: 5, groups: 6, seed: 437, street: [3],
    high: 259, roofs: 5, flat: 0, floor: 263,
    ring: [11236, 4262, 11524, 4002, 11915, 3567, 12255, 5292, 9105, 5918, 8978, 5268, 9069, 5250, 9755, 5049, 11069, 4385] },
] as const;
type Wing = (typeof wings)[number];

export function wingOf(b: Building) {
  if (b.use !== USE.public || b.base !== 353 || b.storeys !== 7 || b.build !== 2) return;
  return wings.find(w => w.high === b.height && w.roofs === b.roofs.length &&
    w.ring.length === b.ring.length && w.ring.every((v, i) => v === b.ring[i]) &&
    b.roofs.every((r, i) => r.y.length === 1 && r.y[0] === (i === w.flat ? w.floor : 271)));
}

interface Row {
  f: Plane;
  first: number;
  last: number;
}

function row(a: Assembly, part: Row, start: number, pitch: number, seed: number) {
  const { out, near } = a, { f, first, last } = part;
  const width = Math.min(start + pitch, last) - Math.max(start, first);
  if (width < .001) return;
  const u = Math.max(start, first) - first, v = u + width, offset = u + first - start;
  const s = out.solids;
  // Keep room coordinates and blinds continuous through a change
  // of normal. Ground-floor glass has four leaves under each group.
  a.pane(f, u, v, 34.1, 45.24, 4, seed + 34, 0, '#303731', 2, offset, pitch);
  slab(out, f, u, v, 41.07, 42.67, K.lintel, .091);
  slab(out, f, u, v, 40.91, 41.08, K.bronze, .11);
  if (near) {
    slab(out, f, u, v, 42.51, 42.67, K.cap, .116);
    slab(out, f, u, v, 39.25, 39.49, K.cap, .114);
    slab(out, f, u, v, 36.24, 36.42, K.joint, .085);
  }
  for (const [lo, hi, low, high] of [[47.34, 53.16, 49.11, 50.96], [54.93, 60.98, 57.05, 58.78]]) {
    a.pane(f, u, v, lo, hi, 3, seed + Math.round(lo), 0, '#223638', 2, offset, pitch);
    slab(out, f, u, v, low, high, K.bronze, .041);
    if (near) slab(out, f, u, v, high - .04, high + .02, K.sash, .059);
  }
  const clip = (x: number) => Math.max(u, Math.min(v, u + x - offset));
  const post = (x: number, radius: number, lo: number, hi: number, depth: number) => {
    const p = clip(x - radius), q = clip(x + radius);
    if (q - p > .001) f.box(s, p, q, lo, hi, -.016, depth, depth > .14 ? K.wall : K.sash, near ? 11 : 8);
  };
  // Heavy piers separate triplets. The dark strip stops before each pier.
  const spacing = pitch * .29, left = clip(.29), right = clip(pitch - .29);
  for (const x of [(pitch - spacing) / 2, (pitch + spacing) / 2]) {
    post(x, .18, 47.34, 53.16, .172);
    post(x, .18, 54.93, 60.98, .172);
  }
  if (right > left) slab(out, f, left, right, 53.63, 54.36, K.bronze, .235);
  if (!near) return;
  for (const k of [1, 2, 3]) post(k * pitch / 4, .035, 34.1, 45.24, .126);
  const x = clip(pitch / 2 - .22), X = clip(pitch / 2 + .22);
  if (X > x) f.box(s, x, X, 41.76, 41.96, .09, .167, K.cap, 43);
}

function arcade(a: Assembly, parts: Row[], w: Wing, pitch: number) {
  const { out, near } = a;
  for (const part of parts) {
    const { f, first } = part;
    for (const [lo, hi] of [[45.24, 47.34], [53.16, 54.93], [60.98, 63.06]]) {
      const cap = hi > 63;
      f.box(out.solids, 0, f.L, lo, hi, -.018, .196, K.wall, near ? (cap ? 40 : 56) : 8);
      if (near) for (const y of [lo + .47, hi - .43])
        slab(out, f, 0, f.L, y - .014, y + .014, K.joint, .221);
    }
    for (let i = 0; i < w.groups; i++) row(a, part, i * pitch, pitch, w.seed + i);
    for (let i = 0; i <= w.groups; i++) {
      const c = pitch * i - first, u = Math.max(0, c - .45), v = Math.min(f.L, c + .45);
      if (v - u < .001) continue;
      for (const [lo, hi] of [[34.1, 45.24], [47.34, 53.16], [54.93, 60.98]])
        f.box(out.solids, u, v, lo, hi, -.02, .186, K.wall, near ? 11 : 8);
      if (!near) continue;
      for (const y of [36.56, 44.35]) slab(out, f, u, v, y, y + .76, K.lintel, .219);
      const l = Math.max(0, c - .24), r = Math.min(f.L, c + .24);
      if (r > l) slab(out, f, l, r, 45.76, 46.77, K.bronze, .24);
      const x = Math.max(0, c - .017), X = Math.min(f.L, c + .017);
      if (X > x) slab(out, f, x, X, 45.27, 63.05, K.joint, .26);
    }
  }
}

export function addWing(w: Wing, out: HouseOut, p: number[], near: boolean, code: typeof pack565) {
  const a = new Assembly(out, near, code, w.x, w.z), n = p.length / 2;
  const edges: Plane[] = [], parts: Row[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, x = p[2 * i], z = p[2 * i + 1], X = p[2 * j], Z = p[2 * j + 1];
    edges.push(new Plane(x, z, X, Z, 0, Math.hypot(X - x, Z - z)));
    if (near) out.stops.push(x, z, X, Z, 34.1, (353 + w.high) / 10);
  }
  // In the survey the inward-facing sides run right to left.
  let along = 0, i: number = w.left;
  while (i !== w.right) {
    i = (i + n - 1) % n;
    const f = edges[i];
    parts.push({ f, first: along, last: along + f.L });
    along += f.L;
  }
  arcade(a, parts, w, along / w.groups);
  for (let j: number = w.left; j !== w.right; j = (j + 1) % n)
    streetWall(a, edges[j], w.seed + 100 + j, w.street.some(i => i === j));
  wingRoof(a, edges, parts.map(r => r.f), (353 + w.floor) / 10);
}
