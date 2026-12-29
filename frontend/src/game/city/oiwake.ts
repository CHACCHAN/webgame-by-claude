// On the east side of 新宿三丁目. Dimensions from the survey and the
// four reference views in docs/realism/oiwake. Positions here are in
// metres from the tile's north-west corner, heights above
// the surveyed base of each building.
import type { Building } from './format';
import { frontRoom, PANE } from './glazing';
import type { HouseOut } from './houses';
import { paint, STUFF, type Paint, type Solids } from './mesh';
import { Plane, glow } from './shops';
import { HALL, SHOP } from './signs';
import { raisedLabel } from './yasukuni';

const panel = paint('#c7c4c1', STUFF.paint), zinc = paint('#8c9094', STUFF.metal);
const groove = paint('#414045', STUFF.paint), trim = paint('#5d5c61', STUFF.metal);
const iron = paint('#211d21', STUFF.metal), brass = paint('#af8641', STUFF.metal);
const red = paint('#ee0411', STUFF.board), core = paint('#ff926a', STUFF.tube);
const cool = paint('#547072', STUFF.board), grey = paint('#262b2b', STUFF.glass);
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
  const curve = (u: number) => .82 - Math.max(0, .98 - u, u - w + .65) * .42;
  const skin = (u: number, j: number, lift = 0) => {
    const t = Math.PI * j / count;
    const rise = curve(u);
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
    // Carry the highlight smoothly over the vault. Across each bay the
    // rise changes linearly, so its derivative gives the sideways tilt.
    const slope = (curve(b) - curve(a)) / (b - a), first = s.count;
    for (let i = 0; i <= count; i++) {
      const t = i * Math.PI / count, ny = 1.24 * Math.sin(t), lean = ny * slope * (1 - Math.sin(t));
      for (const u of [a, b]) {
        const out = curve(u) * Math.cos(t), mag = Math.hypot(lean, ny, out);
        s.vertex(...skin(u, i), (f.rx * lean + f.nx * out) / mag, ny / mag,
          (f.rz * lean + f.nz * out) / mag, plaster);
      }
      if (i) {
        const k = first + 2 * i;
        s.index.push3(k - 2, k - 1, k + 1);
        s.index.push3(k - 2, k + 1, k);
      }
    }
    s.quad(end(a, 0, 4.48), end(b, 0, 4.48), skin(b, 0), skin(a, 0), panel);
    s.quad(end(b, -2.32, 4.48), end(a, -2.32, 4.48), skin(a, count), skin(b, count), panel);
    if (near) {
      s.quad(f.p(a, 5.454 - curve(a), .094), f.p(b, 5.454 - curve(b), .094),
        skin(b, 0, .014), skin(a, 0, .014), trim);
    }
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
  }
  // The room only reflects in the lower arc of the glass. The top
  // looks into the dark loft over the counter.
  const glass = lit(o), first = glass.count;
  const shade = paint('#172127', STUFF.board), olive = paint('#41442e', STUFF.board);
  const light = paint('#999c72', STUFF.board), sill = paint('#536259', STUFF.board);
  for (let i = 0; i <= 12; i++) {
    const hue = i <= 1 ? sill : i <= 3 ? light : i <= 6 ? olive : shade;
    glass.vertex(...p(18 - i, .274, .098), f.nx, 0, f.nz, hue);
    glass.vertex(...p(18 + i, .274, .098), f.nx, 0, f.nz, hue);
    const k = first + 2 * i;
    if (i > 1) glass.index.push3(k - 2, k - 1, k + 1);
    if (i > 0 && i < 12) glass.index.push3(k - 2, k + 1, k);
  }
  flat(glass, f, 1.916, 2.249, 3.839, 3.868, .117, paint('#c9c9b4', STUFF.board));
}

// Two short metal letters, drawn stroke by stroke at this scale.
function inscription(s: Solids, f: Plane) {
  const ink = (u: number, paths: number[][]) => {
    for (const [x, y, a, b] of paths) {
      const scale = .023, dx = a - x, dy = b - y, width = .012 / Math.hypot(dx, dy);
      const p = (i: number, j: number, t: number) => f.p(u + i * scale - t * dy * width,
        2.727 + j * scale + t * dx * width, .119);
      s.quad(p(x, y, -1), p(a, b, -1), p(a, b, 1), p(x, y, 1), iron);
    }
  };
  ink(1.735, [[4, 10, 5, 8], [0, 8, 10, 8], [3.8, 7, .4, 4.6], [6.2, 7, 9.7, 4.6],
    [2.4, 5.4, 5.6, 2], [5, 2.5, 10, .1], [7.5, 5.4, 4.6, 2.2], [5, 2.5, .2, .1]]);
  ink(2.211, [[.8, 9, 9, 10], [2, 8.6, 3, 7.2], [7.1, 7, 8.6, 8.7], [0, 7, 10, 7],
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
    f.box(s, x - .087, x + .087, 2.86, 3.26, .009, .123, zinc);
    const lens = lit(o);
    f.box(lens, x - .069, x + .069, 2.876, 3.244, .111, .2, red);
    if (near) {
      lens.tube(f.x(x, .192), f.z(x, .192), zero + 2.88, zero + 3.24, .068, .068, 14, red);
      // Round ends to the hot strip behind the pressed glass.
      const p = (i: number, a: number, b: number) => {
        const t = i * Math.PI / 6;
        return f.p(x + a * Math.cos(t), 3.06 + b * Math.sin(t), .265);
      };
      for (let i = 0; i < 12; i++) lens.tri(f.p(x, 3.06, .265), p(i, .035, .142), p(i + 1, .035, .142), core);
    }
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

const china = paint('#eeece6', STUFF.paint), stone = paint('#c6beb0', STUFF.stone);
const dyed = paint('#684c39', STUFF.metal), bronze = paint('#8a6c51', STUFF.metal);
const vein = paint('#c2bfb8', STUFF.paint), ink = paint('#292228', STUFF.paint);
const unlit = paint('#0f0f12', STUFF.glass), dining = paint('#3d3224', STUFF.board);
const linen = paint('#a68f60', STUFF.board), honey = paint('#795f40', STUFF.board);
const gilt = paint('#76603d', STUFF.board), foil = paint('#988051', STUFF.board);
const candle = paint('#f7f2e8', STUFF.board), wire = paint('#393336', STUFF.metal);

function band(s: Solids, f: Plane, a: number, b: number, y: number) {
  f.box(s, a, b, y - .15, y + .15, .079, .179, nickel, 56);
  flat(s, f, a, b, y - .053, y + .047, .202, groove);
}

// The narrow strip above the shop and the restaurant windows beyond
// each screen. Only a few slits of the taller part look into a room.
function strip(o: HouseOut, f: Plane, a: number, b: number, y0: number, y1: number, seed: number) {
  const s = o.solids, n = Math.max(2, Math.round((b - a) / 1.72)), w = (b - a) / n;
  f.box(s, a, b, y0, y1, .075, .148, iron);
  for (let i = 0; i < n; i++) {
    const x = a + i * w, y = (i * 3 + seed * 7 + i * seed) % 13;
    flat(lit(o), f, x + .049, x + w - .048, y0 + .08, y1 - .08, .177, y === 1 || y === 4 || y === 9 ? dining : unlit);
    if (y === 1 || y === 4 || y === 9) {
      flat(lit(o), f, x + .09, x + w - .09, y1 - .32, y1 - .15, .204, honey);
      flat(lit(o), f, x + .31, x + .56, y1 - .246, y1 - .15, .233, linen);
      flat(s, f, x + .1, x + w - .1, y0 + .11, y0 + .386, .211, ink);
      flat(s, f, x + w * .52, x + w * .54, y0 + .17, y1 - .11, .225, zinc);
    }
  }
  for (const y of [y0, y1]) f.box(s, a, b, y - .069, y + .061, .091, .229, trim, 56);
}

// Widths and heights come from the long street-side seams in cornerfit.
// Carry each band beyond the end just far enough to meet the next face.
function cladding(o: HouseOut, f: Plane, side: number, near: boolean) {
  const s = o.solids, w = f.L;
  const a = side === 2 ? 0 : -.088, b = side === 0 ? w : w + .088;
  f.box(s, a, b, -1.2, 34.84, -.41, .092, china, 31);
  const lines = [12.53, 16.63, 20.46, 24.36, 28.1, 32.56];
  if (!near) {
    for (const y of lines) flat(s, f, a, b, y - .13, y + .13, .136, trim);
    for (const y of [9.56, 28.64]) flat(lit(o), f, a, b, y, y + 1.57, .153, unlit);
    return;
  }
  for (const y of lines) band(s, f, a, b, y);
  // Butt joints, one third of a panel out of step above each course.
  // Keep them behind the glass, moulding and prints.
  const rows = [8.11, 9.56, 11.15, ...lines, 34.6];
  const pitch = w / Math.round(w / 2.23);
  for (let i = 1; i < rows.length; i++) {
    const lo = rows[i - 1], hi = rows[i];
    if (i === 2) continue;
    const n = Math.max(1, Math.round((hi - lo) / 1.57));
    for (let j = 0; j < n; j++) {
      const y = lo + (hi - lo) * j / n, y1 = lo + (hi - lo) * (j + 1) / n;
      if (j) flat(s, f, a, b, y - .019, y + .019, .136, vein);
      for (let x = pitch * ((j + i) % 3 + 1) / 3; x < w - .1; x += pitch) {
        if (side === 1 && x > 2 && x < 11.32 && y >= 16.63 && y1 <= 28.1) continue;
        if (side === 0 && x > 5.79 && x < 14.58 && y >= 16.63 && y1 <= 28.1) continue;
        flat(s, f, x - .019, x + .019, y + .019, y1 - .019, .136, vein);
      }
    }
  }
  strip(o, f, a, b, 9.56, 11.15, 1 + side);
  strip(o, f, a, b, 28.64, 30.22, side + 5);
  if (side !== 1) {
    const [l, r] = side === 2 ? [1.42, 5.34] : [19.82, 23.59];
    for (let i = 0; i < 4; i++) {
      const lo = lines[i], hi = lines[i + 1];
      strip(o, f, l, r, lo + .47, hi - .92, 7 + side * 9 + i);
      if (side === 2) strip(o, f, w - 3.41, w - .63, lo + .52, hi - .99, i + 3);
    }
  } else {
    raisedLabel(o, f, 'GLEAM', w * .77, 3.76, 33.14, .754, .167, ink, .36, .71);
  }
  f.box(s, a, b, 34.81, 34.91, -.74, .19, panel, 59);
}

// The panels carry the shop's own collection. Four corner colours on
// each patch give the dyed fabric and its gold fittings a directional
// sheen within the existing street mesh, without a texture or a light.
function shade(s: Solids, f: Plane, left: number, right: number, lo: number, hi: number, d: number, base: Paint, top: Paint) {
  const i = s.count;
  for (const [x, y] of [[left, lo], [right, lo], [right, hi], [left, hi]]) {
    s.vertex(f.x(x, d), f.zero + y, f.z(x, d), f.nx, 0, f.nz, y === lo ? base : top);
  }
  s.index.push3(i, i + 1, i + 2);
  s.index.push3(i, i + 2, i + 3);
}

const card = paint('#806e65', STUFF.board), silk = paint('#978473', STUFF.board);
const sky = paint('#677186', STUFF.board), night = paint('#323147', STUFF.board);
const hide = paint('#681823', STUFF.board), berry = paint('#9e3135', STUFF.board);
const seam = paint('#40191c', STUFF.board), garnet = paint('#3c1719', STUFF.board);
const pale = paint('#c99457', STUFF.board), dark = paint('#2f2026', STUFF.board);
const labelInk = paint('#251a20', STUFF.board), reflected = paint('#8c7145', STUFF.board);
const powder = paint('#ae8a64', STUFF.board), hem = paint('#654633', STUFF.board);
const shine = paint('#dcb787', STUFF.board), redLight = paint('#c25c51', STUFF.board);

function silkPrint(o: HouseOut, f: Plane, corner: boolean, near: boolean) {
  const a = corner ? 1.81 : 5.63, b = corner ? 11.4 : 14.78, x = (a + b) / 2;
  const s = lit(o), lo = 16.62, hi = 27.92;
  f.box(o.solids, a, b, lo, hi, .063, .279, stone);
  shade(s, f, a + .061, b - .061, lo + .07, hi - .07, .308, corner ? card : night, corner ? silk : sky);
  flat(s, f, a + .074, b - .074, lo + .08, lo + 1.45, .335, silk);

  // A cast shadow and a two-tone folded leather clutch, with opposite
  // lighting on the two panels. The fillet and turnlock have their own
  // height. Its handle follows the rise of the upper edge.
  const p = (u: number, y: number, d: number) => f.p(x + u, 19.88 + y + u * (corner ? .165 : -.257), .37 + d);
  const face = corner ? hide : powder, edge = corner ? garnet : hem, lip = corner ? berry : pale;
  const highlight = corner ? redLight : shine;
  const fold = (a: number, b: number, lo: number, hi: number, d: number, bottom: Paint, top: Paint) => {
    const k = s.count;
    for (const [u, y] of [[-a, lo], [a, lo], [b, hi], [-b, hi]]) {
      s.vertex(...p(u, y, d), f.nx, 0, f.nz, y === hi ? top : bottom);
    }
    s.index.push3(k, k + 1, k + 2);
    s.index.push3(k, k + 2, k + 3);
  };
  s.quad(p(-3.4, -.5, 0), p(3.6, -.35, 0), p(2.58, 3.74, 0), p(-2.9, 3.78, 0), corner ? hem : night);
  fold(3, 2.79, 0, 1.31, .034, lip, face);
  fold(2.79, 2.44, 1.31, 3.59, .034, face, edge);
  s.quad(p(-3.04, -.09, .07), p(3.02, -.09, .07), p(2.99, .18, .07), p(-2.99, .18, .07), edge);
  const q = (u: number, y: number) => p(u, y, .105);
  fold(2.69, 2.52, 2.07, 3.6, .105, lip, highlight);
  fold(2.52, 2.5, 3.6, 3.75, .105, highlight, lip);
  s.tri(q(-2.69, 2.07), q(0, 1.6), q(2.69, 2.07), lip);
  const count = near ? 24 : 12;
  for (let i = 0; i < count; i++) {
    const at = (j: number, r: number, d: number) => {
      const t = j * Math.PI / count;
      return p(r * Math.cos(t), 3.53 + 1.32 * r * Math.sin(t), d);
    };
    s.quad(at(i, 1.86, .07), at(i + 1, 1.86, .07), at(i + 1, 1.59, .07), at(i, 1.59, .07), edge);
    if (near) s.quad(at(i, 1.8, .11), at(i + 1, 1.8, .11), at(i + 1, 1.71, .11), at(i, 1.71, .11), corner ? berry : powder);
  }
  if (!near) return;
  for (const side of [-1, 1]) {
    const a = side * 1.74;
    s.quad(p(a - .21, 3.14, .15), p(a + .21, 3.14, .15), p(a + .22, 3.92, .15), p(a - .22, 3.92, .15), pale);
    // Light on the piping around the gusset and the seam at the flap.
    const u = 2.69 * side;
    const line = (a: number, b: number, lo: number, hi: number, tint: Paint) => {
      s.quad(p(a * side - .036, lo, .128), p(a * side + .036, lo, .128),
        p(b * side + .036, hi, .128), p(b * side - .036, hi, .128), tint);
    };
    line(2.87, 2.58, .26, 2.09, side === 1 ? lip : edge);
    line(2.55, 2.39, 2.17, 3.62, side === 1 ? highlight : face);
    for (let j = 0; j < 7; j++) {
      const a = side * (.68 + j * .26), y = 1.72 + Math.abs(a) * .17;
      s.quad(p(a - .083, y, .158), p(a + .083, y, .158),
        p(a + .083, y + .035, .158), p(a - .083, y + .035, .158), highlight);
    }
    if (side > 0) s.quad(p(0, 1.43, .15), p(u, 1.9, .15), p(u, 2.05, .15), p(0, 1.59, .15), seam);
    else s.quad(p(u, 1.9, .15), p(0, 1.43, .15), p(0, 1.59, .15), p(u, 2.05, .15), seam);
  }
  for (const [dx, dy, d, c] of [[.61, .38, .17, dark], [.48, .31, .21, pale], [.371, .209, .24, shine], [.199, .127, .265, hem]] as const) {
    s.quad(p(-dx, 1.72 - dy, d), p(dx, 1.72 - dy, d), p(dx, 1.72 + dy, d), p(-dx, 1.72 + dy, d), c);
  }
  if (corner) raisedLabel(o, f, 'VALMIE', x + 1.78, 3.59, lo + .686, .691, .347, labelInk, .21, .72);
  for (let i = 0; i < 5; i++) {
    const u = a + (b - a) * (i + .5) / 5;
    f.box(o.solids, u - .06, u + .06, 28.31, 28.43, .18, .9, wire);
    f.box(o.solids, u - .19, u + .19, 28.19, 28.38, .71, .96, zinc);
    f.box(s, u - .156, u + .156, 28.12, 28.2, .727, .927, candle, 43);
  }
}

// The ribs catch the light across their width. Share the long edges
// and shade across the folds instead of overlaying thin, opaque slats.
// Overlaid edges formed a strong moiré when driving up to the corner.
function flutedGlass(s: Solids, f: Plane, a: number, b: number, bay: number) {
  const count = 2 * Math.round((b - a) / .143), first = s.count;
  for (let i = 0; i <= count; i++) {
    const u = a + i * (b - a) / count, valley = i % 2 === 0;
    const x = f.x(u, valley ? .156 : .176), z = f.z(u, valley ? .156 : .176);
    s.vertex(x, f.zero + 4.93, z, f.nx, 0, f.nz, valley ? gilt : bay % 2 ? honey : reflected);
    s.vertex(x, f.zero + 8.106, z, f.nx, 0, f.nz, valley ? foil : linen);
    if (i) {
      const k = first + i * 2;
      s.index.push3(k - 2, k, k + 1);
      s.index.push3(k - 2, k + 1, k - 1);
    }
  }
}

// A glass floor with fine vertical fins, a dark bronze lintel, then a
// white band with the name of the shop in raised metal. The front of
// the lower room is on a different plane from the glass above it.
function shop(o: HouseOut, f: Plane, side: number, near: boolean) {
  const s = o.solids, a = side === 2 ? 6.34 : 0, b = side === 0 ? 17.86 : f.L;
  const n = side === 0 ? 4 : side === 1 ? 3 : 2, w = (b - a) / n;
  if (!near) {
    flat(lit(o), f, a, b, .49, 3.98, .14, linen);
    flat(lit(o), f, a, b, 4.89, 8.09, .14, honey);
    return;
  }
  f.box(s, a - .13, b + .13, -.56, .14, -.26, .127, stone);
  f.box(s, a - .095, b + .095, 3.967, 4.931, -.25, .297, dyed, 59);
  f.box(s, a - .13, b + .13, 8.104, 9.46, .119, .273, china, 59);
  f.box(s, a - .145, b + .145, 8.061, 8.145, .125, .351, bronze);
  for (let j = 0; j < n; j++) {
    const start = a + j * w, end = start + w, l = start + .115, r = end - .115;
    const door = (side === 1 && j === 0) || (side === 0 && j === 1) || (side === 2 && j === n - 1);
    if (!door) f.box(s, start, end, .08, .65, .089, .205, stone);
    pane(o, f, l, r, door ? .107 : .634, 3.934, .152, 724 + side * 29 + j * 7,
      door ? SHOP.lobby : SHOP.clothes, door ? .97 : .75, door ? 1.92 : 0);
    f.box(s, l, r, 3.902, 4.037, .057, .318, bronze, 56);
    flat(lit(o), f, l, r, 3.908, 3.954, .345, linen);
    for (const u of door ? [l + .96, r - .96, (l + r) / 2] : [(l + r) / 2]) {
      f.box(s, u - .029, u + .029, door ? .094 : .588, 3.925, .13, .229, bronze, 11);
    }
    if (door) for (const u of [(l + r) / 2 - .12, (l + r) / 2 + .12]) {
      f.box(s, u - .027, u + .027, 1.17, 2.09, .141, .348, brass);
    }
    flutedGlass(lit(o), f, start, end, j);
    flat(lit(o), f, l + .54, l + 1.08, 7.75, 7.86, .221, candle);
    if ((side === 1 && j === 0) || (side === 0 && j === 2)) {
      raisedLabel(o, f, 'VALMIE', (l + r) / 2, 2.37, 4.43, .367, .315, candle, .26, .85);
    }
  }
  for (let j = 0; j <= n; j++) {
    const u = a + j * w;
    f.box(s, u - .122, u + .122, -.46, 3.995, .061, .27, bronze);
    f.box(s, u - .053, u + .053, 4.878, 8.1, .091, .23, wire);
  }
  if (side === 1) raisedLabel(o, f, 'VALMIE', 3.784, 4.19, 8.804, .654, .294, ink, .29, .8);
}

// The lift and the narrow panel of tenants at each end are in the
// existing walls and signs batches. No extra sign sheet.
function lobby(o: HouseOut, f: Plane, east: boolean) {
  const s = o.solids, l = east ? 18.01 : .09, r = east ? f.L - .09 : 6.2;
  const u = east ? r - 1.05 : l + 1.05;
  f.box(s, l, r, -.8, 8.08, -.16, .148, trim);
  pane(o, f, l + .28, r - .28, .23, 4.1, .183, east ? 318 : 159, HALL.stone, .71, 1.95);
  strip(o, f, l + .12, r - .12, 4.7, 7.56, east ? 2 : 6);
  f.box(s, l, r, 4.1, 4.31, .17, .95, wire);
  flat(lit(o), f, l + .13, r - .13, 4.15, 4.22, .978, honey);
  // Individual backlit plates, including a small duplicate beside the
  // entrance. They use fictitious names from the town's directory.
  const ids = [49, 39, 101, 12, 52, 18, 41, 42];
  f.box(s, u - .688, u + .688, 5.75, 30.21, .08, .802, wire, 59);
  for (const [j, id] of ids.entries()) {
    const lo = .81 + j * .341, y = 5.89 + j * 3.03;
    const x = u + (east ? .36 : -.36);
    f.box(s, x - .454, x + .454, lo - .016, lo + .325, .08, .342, ink);
    f.board(o.walls, 'N', id, x - .425, x + .425, lo, lo + .308, .383, .35);
    flat(s, f, u - .599, u + .599, y, y + 2.906, .837, j % 3 ? panel : bronze);
    f.board(o.walls, 'N', id, u - .592, u + .592, y + .92, y + 1.86, .886, .65);
  }
}

export function addCornerStore(o: HouseOut, P: readonly number[], zero: number, near: boolean) {
  for (const i of [2, 1, 0]) {
    const a = P[2 * i], c = P[2 * i + 1], b = P[2 * i + 2], d = P[2 * i + 3];
    const f = new Plane(a, c, b, d, zero, Math.hypot(b - a, d - c));
    cladding(o, f, i, near);
    shop(o, f, i, near);
    if (i !== 2) silkPrint(o, f, i === 1, near);
    if (near && i !== 1) lobby(o, f, i === 0);
  }
}
