import { letters } from './guardWestType';
import { paint, STUFF, type Paint, type Solids, type V3 } from './mesh';
import { SIGNS } from './omoideSigns';
import { Plane } from './shops';

// Close the centre of the long top stroke instead of leaving a
// square end at the change in direction, visible on a 4 m letter.
export const MIYO = { ...SIGNS, O: [[5, 1.25, ...SIGNS.O[0].slice(2), 5, 1.25]] };

export const MAT = {
  tile: paint('#e2e0d7', STUFF.tile), wall: paint('#deddd9', STUFF.paint),
  smooth: paint('#eeeee9', STUFF.paint), sill: paint('#c5c3bf', STUFF.stone),
  joint: paint('#959699', STUFF.concrete), edge: paint('#a5a8ab', STUFF.metal),
  frame: paint('#63686a', STUFF.metal), blind: paint('#3c474b', STUFF.paint),
  roof: paint('#858788', STUFF.membrane), shadow: paint('#353d43', STUFF.metal),
  net: paint('#1b5348', STUFF.paint), beam: paint('#436b62', STUFF.paint),
  blue: paint('#5684a4', STUFF.paint), ink: paint('#173c78', STUFF.paint),
  paper: paint('#f5f3eb', STUFF.board, .31), red: paint('#b32c18', STUFF.board, .49),
  navy: paint('#163980', STUFF.board, .42), lamp: paint('#fbefda', STUFF.board, .64),
};

export function panel(s: Solids, f: Plane, a: number, b: number, bottom: number, top: number, d: number, c: Paint) {
  s.quad(f.p(a, bottom, d), f.p(b, bottom, d), f.p(b, top, d), f.p(a, top, d), c);
}

export function edge(p: number[], i: number) {
  const j = (i + 1) % (p.length / 2);
  const a = p[2 * i], b = p[2 * i + 1], x = p[2 * j], z = p[2 * j + 1];
  return new Plane(a, b, x, z, 0, Math.hypot(x - a, z - b));
}

// Fold the edge of each letter back to its cabinet. The bevels at
// the joins of the strokes need a return only on their outer side.
function folded(s: Solids, f: Plane, depth: number): Pick<Solids, 'tri' | 'quad'> {
  const back = ([x, y, z]: V3): V3 => [x - depth * f.nx, y, z - depth * f.nz];
  const rim = (a: V3, b: V3) => s.quad(b, a, back(a), back(b), MAT.frame);
  return {
    quad(a, b, c, d, paint) {
      s.quad(a, b, c, d, paint);
      rim(a, b);
      rim(b, c);
      rim(c, d);
      rim(d, a);
    },
    tri(a, b, c, paint) {
      s.tri(a, b, c, paint);
      rim(b, c);
    },
  };
}

export function district(s: Solids, f: Plane, x: number, y: number, width: number, h: number, d: number, ink: Paint, depth = 0) {
  letters(depth ? folded(s, f, depth) : s, f, '新宿西口', x - width / 2, x + width / 2, y, y + h, d, ink, SIGNS, .435);
}

// The shops share the game's camera counter and department store names.
export function name(s: Solids, f: Plane, x: number, y: number, w: number, h: number, d: number, red: boolean, ink?: Paint, depth = 0) {
  letters(depth ? folded(s, f, depth) : s, f, red ? 'ヒカリ堂' : 'MIYO', x - w / 2, x + w / 2, y, y + h, d,
    ink ?? (red ? MAT.red : MAT.paper), red ? undefined : MIYO, red ? undefined : .89);
}
