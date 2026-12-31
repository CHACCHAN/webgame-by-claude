// Shared parts of the L Tower bridge. All points are in the same tile.
// Closed bottom faces matter here: the road passes under the walkway.
import { paint, STUFF, type Paint, type Solids, type V3 } from './mesh';

export const FINISH = {
  stone: paint('#b1a598', STUFF.stone),
  seam: paint('#927565', STUFF.tile),
  slab: paint('#d8cdb9', STUFF.paint),
  edge: paint('#e0d7c8', STUFF.paint),
  wall: paint('#d1c7b5', STUFF.tile),
  steel: paint('#6c7073', STUFF.metal),
  post: paint('#9b9892', STUFF.metal),
  grille: paint('#887e73', STUFF.net),
  bronze: paint('#945d48', STUFF.paint),
  joint: paint('#574d49', STUFF.metal),
  rubber: paint('#34383b', STUFF.metal),
  base: paint('#8c827b', STUFF.concrete),
  dark: paint('#615e5a', STUFF.concrete),
  glass: paint('#375567', STUFF.glass),
  shell: paint('#8ba1a9', STUFF.glass),
  strip: paint('#afa092', STUFF.board),
};

export type Panel = [V3, V3, V3, V3];
export const above = ([x, y, z]: V3, h: number): V3 => [x, y + h, z];
export const between = (a: V3, b: V3, t: number): V3 =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function level(s: Solids, [a, b, c, d]: Panel, depth: number, finish: Paint,
                      side = finish, bottom = side, faces = 63) {
  const p = above(a, -depth), q = above(b, -depth), r = above(c, -depth), t = above(d, -depth);
  if (faces & 1) s.quad(r, q, b, c, side);
  if (faces & 2) s.quad(p, t, d, a, side);
  if (faces & 4) s.quad(q, p, a, b, side);
  if (faces & 8) s.quad(t, r, c, d, side);
  if (faces & 16) s.quad(d, c, b, a, finish);
  if (faces & 32) s.quad(p, q, r, t, bottom);
}

// Rectangular rails can climb with the pavement. Width and depth are
// measured in plan and vertically, so successive lengths meet flush.
export function rail(s: Solids, a: V3, b: V3, low: number, high: number, wide: number, tone: Paint, faces = 63) {
  const x = b[0] - a[0], z = b[2] - a[2], step = wide * .5 / Math.hypot(x, z);
  const at = (p: V3, k: number): V3 => [p[0] - z * step * k, p[1] + high, p[2] + x * step * k];
  level(s, [at(a, -1), at(b, -1), at(b, 1), at(a, 1)], high - low, tone, tone, tone, faces);
}

export function fence(s: Solids, a: V3, b: V3, near: boolean, stairs = false) {
  const y = stairs ? .96 : 1.12, f = FINISH;
  const dx = b[0] - a[0], dz = b[2] - a[2], length = Math.hypot(dx, dz);
  rail(s, a, b, stairs ? -.2 : -.08, stairs ? .14 : .22, stairs ? .108 : .18, f.edge);
  rail(s, a, b, y - .071, y, .083, stairs ? f.post : f.bronze);
  if (!stairs) {
    const p = above(a, .22), q = above(b, .22), r = above(b, .93), t = above(a, .93);
    s.quad(p, q, r, t, f.grille);
    s.quad(q, p, t, r, f.grille);
    if (near) rail(s, a, b, .93, .977, .052, f.post);
  }
  if (!near) return;
  const n = Math.ceil(length / (stairs ? 1.47 : 1.92));
  for (let i = 0; i <= n; i++) {
    const [x, h, z] = between(a, b, (i + (i === n ? -.035 : i === 0 ? .035 : 0)) / n);
    s.box(x, z, h + .107, h + y - .05, .061, .064, dx / length, dz / length, f.steel, 15);
  }
  if (stairs) rail(s, a, b, .44, .476, .043, f.post);
}
