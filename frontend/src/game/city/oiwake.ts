// On the east side of 新宿三丁目. Dimensions from the survey and the
// four reference views in docs/realism/oiwake. Positions here are in
// metres from the tile's north-west corner, heights above
// the surveyed base of each building.
import type { Building } from './format';
import { frontRoom, PANE } from './glazing';
import type { HouseOut } from './houses';
import { paint, STUFF, type Paint, type Solids } from './mesh';
import { Plane, glow } from './shops';
import { HALL } from './signs';

const panel = paint('#c7c4c1', STUFF.paint), zinc = paint('#8c9094', STUFF.metal);
const groove = paint('#414045', STUFF.paint), trim = paint('#5d5c61', STUFF.metal);
const iron = paint('#211d21', STUFF.metal), brass = paint('#af8641', STUFF.metal);
const red = paint('#df0914', STUFF.board), core = paint('#ff6933', STUFF.board);
const cool = paint('#466062', STUFF.board), grey = paint('#262b2b', STUFF.glass);
const plaster = paint('#e4e2da', STUFF.paint), nickel = paint('#6c6b70', STUFF.metal);

const lit = (o: HouseOut) => o.street?.tall ?? o.solids;
const flat = (s: Solids, f: Plane, a: number, b: number, y0: number, y1: number, d: number, c: Paint) =>
  s.quad(f.p(a, y0, d), f.p(b, y0, d), f.p(b, y1, d), f.p(a, y1, d), c);

const tile = (corner: HouseOut['corner']) => corner?.[0] === -512 && corner[1] === 896;
export function isPoliceBox(corner: HouseOut['corner'], p: readonly number[], zero: number, height: number) {
  return tile(corner) && zero === 36.5 && height === 5.5 && p.length === 8
    && p[0] === 66.95 && p[1] === 114.1 && p[4] === 70.35 && p[5] === 116.96
    && p[6] === 68.15 && p[7] === 117.7;
}

export function isCornerStore(corner: HouseOut['corner'], b: Building) {
  const p = b.ring;
  return tile(corner) && b.base === 362 && b.height === 332 && p.length === 14
    && p[0] === 9509 && p[1] === 13017 && p[2] === 7186 && p[3] === 11696
    && p[4] === 6766 && p[5] === 10421 && p[6] === 7505 && p[7] === 8965;
}

// The vault runs the length of the booth. Its lower edge turns up at
// both ends, clear of the curved returns. Close the sides and both
// eaves, as the box is seen also from the tall building opposite.
function vault(s: Solids, f: Plane, near: boolean) {
  const w = f.L, count = near ? 16 : 8;
  const skin = (u: number, j: number, lift = 0) => {
    const t = Math.PI * j / count;
    const rise = .82 - Math.max(0, .98 - u, u - w + .65) * .42;
    return f.p(u, 5.5 - rise + (rise + lift) * Math.sin(t), -1.16 + (1.24 + lift) * Math.cos(t));
  };
  const end = (x: number, dx: number, high: number) => f.p(x, high, dx);
  for (const u of [0, w]) {
    const at = f.p(u, 4.48, -1.16);
    for (let i = 0; i < count; i++) {
      const left = skin(u, i), right = skin(u, i + 1);
      if (u === 0) s.tri(at, left, right, panel);
      else s.tri(at, right, left, panel);
    }
    for (const d of [0, count]) {
      const top = skin(u, d), base = end(u, d === 0 ? 0 : -2.32, 4.48);
      if ((d === 0) === (u === 0)) s.tri(at, base, top, panel);
      else s.tri(at, top, base, panel);
    }
  }
  const joints = [0, .98, 2.04, w - .65, w];
  for (let j = 1; j < joints.length; j++) {
    const a = joints[j - 1], b = joints[j];
    for (let i = 0; i < count; i++) {
      s.quad(skin(a, i), skin(b, i), skin(b, i + 1), skin(a, i + 1), plaster);
    }
    s.quad(end(a, 0, 4.48), end(b, 0, 4.48), skin(b, 0), skin(a, 0), trim);
    s.quad(end(b, -2.32, 4.48), end(a, -2.32, 4.48), skin(a, count), skin(b, count), trim);
  }
  if (!near) return;
  for (const x of joints) for (let i = 0; i < count; i++) {
    const a = Math.max(0, x - .016), b = Math.min(w, x + .016);
    s.quad(skin(a, i, .027), skin(b, i, .027), skin(b, i + 1, .027), skin(a, i + 1, .027), zinc);
  }
}

function porthole(o: HouseOut, f: Plane) {
  const u = 2.09, y = 4.015, s = o.solids;
  const p = (i: number, r: number, d: number) =>
    f.p(u + r * Math.cos(i * Math.PI / 12), y + r * Math.sin(i * Math.PI / 12), d);
  for (let i = 0; i < 24; i++) {
    s.quad(p(i, .337, .042), p(i + 1, .337, .042), p(i + 1, .337, .114), p(i, .337, .114), trim);
    s.quad(p(i, .337, .114), p(i + 1, .337, .114), p(i + 1, .292, .142), p(i, .292, .142), nickel);
    s.quad(p(i, .292, .142), p(i + 1, .292, .142), p(i + 1, .274, .098), p(i, .274, .098), iron);
    lit(o).tri(f.p(u, y, .098), p(i, .274, .098), p(i + 1, .274, .098), i < 12 ? grey : cool);
  }
}

// Two short metal letters, drawn stroke by stroke at this scale.
function inscription(s: Solids, f: Plane) {
  const ink = (u: number, paths: number[][]) => {
    for (const [x, y, a, b] of paths) {
      const scale = .031, dx = a - x, dy = b - y, width = .015 / Math.hypot(dx, dy);
      const p = (i: number, j: number, t: number) => f.p(u + i * scale - t * dy * width,
        2.67 + j * scale + t * dx * width, .119);
      s.quad(p(x, y, -1), p(a, b, -1), p(a, b, 1), p(x, y, 1), iron);
    }
  };
  ink(1.69, [[4, 10, 5, 8], [0, 8, 10, 8], [3.8, 7, .4, 4.6], [6.2, 7, 9.7, 4.6],
    [2.4, 5.4, 5.6, 2], [5, 2.5, 10, .1], [7.5, 5.4, 4.6, 2.2], [5, 2.5, .2, .1]]);
  ink(2.17, [[.8, 9, 9, 10], [2, 8.6, 3, 7.2], [7.1, 7, 8.6, 8.7], [0, 7, 10, 7],
    [5, 9.3, 5, 4.6], [4.5, 6.7, .1, 4.4], [5.5, 6.7, 9.9, 4.4],
    [1.6, 4.6, 1.6, 0], [1.6, 4.1, 8.4, 4.1], [8.4, 4.6, 8.4, 0], [1.6, .4, 8.4, .4],
    [1.6, 2.3, 8.4, 2.3], [5, .4, 5, 4.1]]);
}

// Keep the collider of the original little building. All of this,
// including the hood on the pavement side, goes to the visual meshes.
export function addPoliceBox(o: HouseOut, P: readonly number[], len: readonly number[], zero: number, near: boolean) {
  const edge = (i: number) => {
    const j = (i + 1) % 4;
    return new Plane(P[i * 2], P[i * 2 + 1], P[j * 2], P[j * 2 + 1], zero, len[i]);
  };
  const s = o.solids, f = edge(3), w = f.L;
  f.box(s, 0, w, -.72, 4.48, -2.32, 0, panel, 15);
  vault(s, f, near);
  for (const x of [.53, 3.46]) {
    f.box(s, x - .087, x + .087, 2.83, 3.27, .038, .123, zinc);
    f.box(lit(o), x - .069, x + .069, 2.87, 3.23, .111, .232, red);
    if (near) flat(lit(o), f, x - .026, x + .026, 2.903, 3.197, .261, core);
  }
  if (!near) {
    flat(s, f, .41, 3.59, .84, 2.15, .05, grey);
    return;
  }
  for (let i = 0; i < 4; i++) {
    const side = edge(i);
    // The curved returns are the side faces of narrow rails. The
    // darker horizontal joints carry across both the lamps and desk.
    for (const y of [.13, 1.1, 1.82, 2.58, 3.53, 4.41]) {
      flat(s, side, 0, side.L, y, y + .025, .037, trim);
    }
    const seams = i === 3 ? [.33, .68, 1.02, 2.09, 3.09, 3.45] : [side.L * .23, side.L * .74];
    for (const x of seams) {
      flat(s, side, x - .012, x + .012, .1, 4.45, .037, trim);
    }
    if (i !== 3) {
      const x = side.L / 2;
      side.box(s, x - .5, x + .5, .92, 1.94, 0, .075, zinc);
      flat(s, side, x - .465, x + .465, .968, 1.89, .104, grey);
      if (i === 1) {
        for (let n = 0; n < 8; n++) flat(s, side, x - .37, x + .37, 1 + n * .106, 1.06 + n * .106, .14, zinc);
      } else flat(lit(o), side, x - .43, x + .43, 1.01, 1.83, .135, cool);
    }
  }
  f.box(s, .985, 3.12, 4.46, 4.52, 0, .145, groove);
  porthole(o, f);
  inscription(s, f);
  s.quad(f.p(2, 3.38, .086), f.p(2.09, 3.29, .086), f.p(2.18, 3.38, .086), f.p(2.09, 3.47, .086), brass);
  // The counter behind the glazed doors shares the existing indoor
  // room type, with a lower cool white level than the store beside it.
  pane(o, f, .37, 3.59, .18, 2.16, .074, 613, HALL.clinic, .51, 1.77);
  for (const x of [.37, .87, 1.03, 1.99, 2.94, 3.09, 3.59]) {
    f.box(s, x - .033, x + .033, .09, 2.22, .058, .178, zinc);
  }
  for (const [a, b, y] of [[.38, .9, .83], [1.01, 1.98, .78], [3.09, 3.59, .83]]) {
    f.box(s, a, b, .04, y, .06, .14, panel);
  }
  for (const y of [.12, 2.17]) f.box(s, .32, 3.65, y, y + .078, .023, .205, zinc);
  f.box(s, .99, 3.14, 2.32, 2.47, .064, .527, trim);
  f.box(s, 1, 3.12, 2.25, 2.345, .11, .56, panel);
  for (let j = 0; j < 14; j++) {
    const x = 1 + j * .15;
    s.tri(f.p(x, 2.25, .56), f.p(x + .075, 2.192, .56), f.p(x + .15, 2.25, .56), panel);
  }
  for (const x of [.89, 3.18]) {
    f.box(s, x - .063, x + .063, 2.28, 2.78, .051, .197, groove);
    flat(s, f, x - .048, x + .048, 2.51, 2.75, .227, iron);
  }
}

function pane(o: HouseOut, f: Plane, a: number, b: number, y0: number, y1: number, d: number,
  seed: number, room: number, light: number, opening = 0) {
  const w = b - a, h = y1 - y0, u = a + w / 2;
  o.walls.pane(f.p(a, y0, d), f.p(b, y0, d), f.p(b, y1, d), f.p(a, y1, d),
    [0, 0, w, h], w, h, seed, room, PANE.hall, light, [w / 2, opening, 0]);
  frontRoom(o.walls, f, a, y0, d, w, h, seed, room, light, opening ? { u, w: opening } : undefined);
  const rgb: [number, number, number] = room === HALL.clinic ? [.59, .77, .83] : [1, .69, .38];
  glow(o.glows, f, u, w / 2, y0 + h / 2, d + .044, rgb, .244 * w * h * light, h / 2, 1.19 * light, 0);
}
