// Small masonry for `relieve.ts`: slabs with their edges taken off, walls and posts that stand by themselves and wear a
// cladding of their own like the houses' (`Walls.add`). Places as one stands before a wall: `u` along it, `y` over its zero,
// `o` out of it (m). DOM-free, runs in the city's workers.
import type { Face, Walls } from '../houses';
import type { Paint, Solids } from '../mesh';
import type { Plane } from '../shops';

/** a slab whose upper edges are worn or cast round (`b` m); `held`: its back is at a wall */
export function slab(s: Solids, f: Plane, u0: number, u1: number, y0: number, y1: number, o0: number, o1: number, c: Paint, b = 0.012, held = true) {
  const p = (u: number, y: number, o: number) => f.p(u, y, o), e = y1 - b, q = held ? o0 : o0 + b;
  s.quad(p(u0, y0, o1), p(u1, y0, o1), p(u1, e, o1), p(u0, e, o1), c), s.quad(p(u0, e, o1), p(u1, e, o1), p(u1 - b, y1, o1 - b), p(u0 + b, y1, o1 - b), c);
  s.quad(p(u1, y0, o1), p(u1, y0, o0), p(u1, e, o0), p(u1, e, o1), c), s.quad(p(u1, e, o1), p(u1, e, o0), p(u1 - b, y1, q), p(u1 - b, y1, o1 - b), c);
  s.quad(p(u0, y0, o0), p(u0, y0, o1), p(u0, e, o1), p(u0, e, o0), c), s.quad(p(u0, e, o0), p(u0, e, o1), p(u0 + b, y1, o1 - b), p(u0 + b, y1, q), c);
  s.quad(p(u0 + b, y1, o1 - b), p(u1 - b, y1, o1 - b), p(u1 - b, y1, q), p(u0 + b, y1, q), c);
  if (held) return;
  s.quad(p(u1, y0, o0), p(u0, y0, o0), p(u0, e, o0), p(u1, e, o0), c), s.quad(p(u1, e, o0), p(u0, e, o0), p(u0 + b, y1, q), p(u1 - b, y1, q), c);
  s.quad(p(u0, y0, o0), p(u1, y0, o0), p(u1, y0, o1), p(u0, y0, o1), c);
}

/** the four faces of a post; `g`: the ground at it */
export function pillar(walls: Walls, f: Plane, u0: number, u1: number, g: number, y0: number, y1: number, o0: number, o1: number, face: Face) {
  const add = (ua: number, oa: number, ub: number, ob: number, at: number) => walls.add(f.x(ua, oa), f.z(ua, oa), f.x(ub, ob), f.z(ub, ob), f.zero + y0, f.zero + y1, f.zero + y1, f.zero + g, at, 4, face);
  add(u1, o1, u0, o1, 0), add(u0, o1, u0, o0, 1), add(u0, o0, u1, o0, 2), add(u1, o0, u1, o1, 3);
}

/** a wall that stands by itself from u0 to u1, `w` m thick round `c`, from under the ground (`g`: its highest) to `y1`: of blocks (a paint), or clad; `ends`: which of its two ends are seen */
export function free({ walls, solids }: { walls: Walls; solids: Solids }, f: Plane, u0: number, u1: number, y0: number, g: number, y1: number, c: number, w: number, of: Face | Paint, ends: readonly [boolean, boolean]) {
  if (Array.isArray(of)) return f.box(solids, u0, u1, y0, y1, c - w / 2, c + w / 2, of as Paint);
  const face = of as Face, add = (ua: number, oa: number, ub: number, ob: number, at: number) => walls.add(f.x(ua, oa), f.z(ua, oa), f.x(ub, ob), f.z(ub, ob), f.zero + y0, f.zero + y1, f.zero + y1, f.zero + g, at, f.L, face);
  add(u1, c + w / 2, u0, c + w / 2, u0), add(u0, c - w / 2, u1, c - w / 2, f.L - u1);
  if (ends[0]) add(u0, c + w / 2, u0, c - w / 2, 0);
  if (ends[1]) add(u1, c - w / 2, u1, c + w / 2, 0);
}
