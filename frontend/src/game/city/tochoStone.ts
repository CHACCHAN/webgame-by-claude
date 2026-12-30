// Measured on the axes of the plaza, shared by the elevations in
// different tiles. East and south start at the centre of the colonnade.
import { CLAD } from './cladding';
import { FRONT, HAS } from './fronts';
import type { Face, HouseOut, pack565 } from './houses';
import { ears, paint, STUFF, type Paint, type V3 } from './mesh';
import { Plane } from './shops';

export const PLAZA = { x: -1589.07055, z: 1148.8499, dx: .9813823, dz: -.19206452, radius: 58.507 };
// Absolute elevation including the ordinary half-metre parapet.
export const CREST = 70.5;
export const STONE = {
  wall: paint('#b4aea5', STUFF.concrete),
  joint: paint('#776f66', STUFF.concrete),
  lintel: paint('#a79c8e', STUFF.concrete),
  bronze: paint('#574e49', STUFF.stone),
  shade: paint('#544f49', STUFF.concrete),
  rim: paint('#babfc2', STUFF.metal),
  light: paint('#cbcbca', STUFF.paint),
  sash: paint('#c0bfb7', STUFF.paint),
  cap: paint('#817c76', STUFF.metal),
  glass: paint('#253238', STUFF.glass),
  dark: paint('#222529', STUFF.metal),
};

export class Assembly {
  constructor(readonly out: HouseOut, readonly near: boolean, readonly code: typeof pack565,
              private readonly x0: number, private readonly z0: number) {}

  p(east: number, south: number, y: number): V3 {
    const { x, z, dx, dz } = PLAZA;
    return [x - this.x0 + east * dx - south * dz, y, z - this.z0 + east * dz + south * dx];
  }

  // From left to right when seen from outside.
  line(a: number, b: number, c: number, d: number) {
    const [x, , z] = this.p(a, b, 0), [u, , v] = this.p(c, d, 0);
    return new Plane(u, v, x, z, 0, Math.hypot(c - a, d - b));
  }

  block(x: number, z: number, x1: number, z1: number, lo: number, hi: number, skin: Paint, faces = 63) {
    const [a, , b] = this.p((x + x1) / 2, (z + z1) / 2, 0);
    this.out.solids.box(a, b, lo, hi, x1 - x, z1 - z, PLAZA.dx, PLAZA.dz, skin, faces);
  }

  /** One continuous cap. Outline goes clockwise on the map. */
  roof(p: V3[], skin: Paint) {
    const s = this.out.solids, start = s.count;
    const t = ears(p.flatMap(([x, , z]) => [x, z]));
    for (const [x, y, z] of p) s.vertex(x, y, z, 0, 1, 0, skin);
    for (let i = 0; i < t.length; i += 3) s.index.push3(start + t[i], start + t[i + 2], start + t[i + 1]);
  }

  /** Curtain walls retain the existing reflections, interior shades and clock. */
  pane(f: Plane, a: number, b: number, lo: number, hi: number,
       bays: number, seed: number, depth: number, tone = '#394647', rows = 1, offset = 0, length = b - a) {
    const step = (hi - lo) / rows;
    const face: Face = { front: FRONT.curtain, clad: CLAD.curtain, seed: Math.round(seed) & 4095, storeys: rows,
      ground: step, storey: step, bays, corners: 0, gap: 7, has: HAS.home, colour: this.code(tone) };
    this.out.walls.panel([f.p(a, lo, depth), f.p(b, lo, depth), f.p(b, hi, depth), f.p(a, hi, depth)],
      offset, 0, offset + b - a, hi - lo, length, hi - lo, face);
  }
}

/** A single face, typically a piece of a stone course. */
export function slab(o: HouseOut, f: Plane, a: number, b: number, lo: number, hi: number, k: Paint, d = 0) {
  o.solids.quad(f.p(a, lo, d), f.p(b, lo, d), f.p(b, hi, d), f.p(a, hi, d), k);
}

/** A ring of sheet metal around a round opening with a recessed pane.
 * The outer contact is square, fitting the four adjacent courses exactly. */
export function oculus(o: HouseOut, f: Plane, y: number, r: number, half: number, d = 0) {
  const u = f.L / 2, count = 32;
  const at = (i: number, radius: number, depth: number, square = false) => {
    const a = i * Math.PI * 2 / count, c = Math.cos(a), s = Math.sin(a);
    const w = square ? radius / Math.max(Math.abs(c), Math.abs(s)) : radius;
    return f.p(u + c * w, y + s * w, d + depth);
  };
  const s = o.solids, centre = f.p(u, y, d - .22);
  for (let i = 0; i < count; i++) {
    const j = i + 1;
    const a = at(i, r, 0), b = at(j, r, 0), c = at(i, r, -.22), e = at(j, r, -.22);
    s.quad(a, at(i, half, 0, true), at(j, half, 0, true), b, STONE.light);
    s.quad(a, b, e, c, STONE.shade);
    s.tri(centre, c, e, STONE.glass);
  }
  f.box(s, u - .044, u + .044, y - r, y + r, d - .21, d - .08, STONE.rim);
}
