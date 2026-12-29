// At 新宿三丁目: a round corner between the long, straight rows of
// vertical lights on 新宿通り and 明治通り. Heights and the first
// three camera fits are in docs/realism/department/.
import type { Building } from './format';
import { frontRoom, PANE } from './glazing';
import type { HouseOut } from './houses';
import { paint, STUFF, type Paint, type Solids } from './mesh';
import { Plane, glow } from './shops';
import { SHOP } from './signs';

/** Survey coordinates in cm. Keep the ordinary shops if the block changes. */
export function isDepartment(corner: HouseOut['corner'], b: Building) {
  const p = b.ring;
  return corner?.[0] === -512 && corner[1] === 896 && b.base === 363 && b.height === 314
    && b.walls.length === 22 && p[0] === 4694 && p[1] === 8878 && p[12] === 3333 && p[13] === 9511
    && p[40] === 8717 && p[41] === 406 && p[42] === 4778 && p[43] === 8718;
}
export const departmentSide = (i: number) => (i >= 0 && i <= 6) || i === 20 || i === 21;

const STONE = paint('#cfc2b1', STUFF.stone), RIB = paint('#e4d7bf', STUFF.stone);
const JOINT = paint('#897867', STUFF.stone), FOOT = paint('#7f7168', STUFF.stone);
const BRONZE = paint('#625342', STUFF.metal), FRAME = paint('#393638', STUFF.paint);
const GOLD = paint('#ae8855', STUFF.metal), RAIL = paint('#938c83', STUFF.metal);
const GLASS = paint('#383b49', STUFF.glass), LOUVRE = paint('#302d31', STUFF.metal);
const BANNER = paint('#202765', STUFF.paint), CHERRY = paint('#a01925', STUFF.board);
const CREAM = paint('#dfb26e', STUFF.board), LIGHT = paint('#f7c882', STUFF.board);
const DIM = paint('#51331c', STUFF.board), SHADE = paint('#120e10', STUFF.board);
const TWILIGHT = paint('#151620', STUFF.board), COOL = paint('#202329', STUFF.board);
const COPPER = paint('#342721', STUFF.board), SOFT = paint('#301e12', STUFF.board);
const BRASS = paint('#9a6942', STUFF.board), ONYX = paint('#302d2b', STUFF.paint);
const lit = (o: HouseOut) => o.street?.tall ?? o.solids;

// The old stand reservations stay where the player expects them.
// Keep the same bodies, right down to the wheels. Change only their
// printed insert, to services inside the store (things/stands.json).
const TENANTS = [26, 9, 12, 14]; // beauty salon, coffee room, sushi, bar
export function departmentStands(o: HouseOut, planes: Plane[]) {
  if (!o.spots) return;
  let i = 0;
  for (const stand of o.spots.lit) {
    if (departmentSide(planes.indexOf(stand.f))) stand.sign = TENANTS[i++ % TENANTS.length];
  }
}
const TOP = 32.82, HEAD = 9.72;
const rect = (s: Solids, f: Plane, a: number, b: number, lo: number, hi: number, d: number, c: Paint) =>
  s.quad(f.p(a, lo, d), f.p(b, lo, d), f.p(b, hi, d), f.p(a, hi, d), c);

// A wash on the lower part of each light. Interpolating the source
// on the wall keeps all 80 or so uplights out of the lamp field.
function wash(o: HouseOut, f: Plane, a: number, b: number, lo: number, hi: number, d: number, from: Paint, to: Paint) {
  const s = lit(o), v = s.count;
  for (const [x, y] of [[a, lo], [b, lo], [b, hi], [a, hi]]) {
    s.vertex(f.x(x, d), f.zero + y, f.z(x, d), f.nx, 0, f.nz, y === lo ? from : to);
  }
  s.index.push3(v, v + 1, v + 2);
  s.index.push3(v, v + 2, v + 3);
}

function upper(o: HouseOut, f: Plane, a: number, b: number, n: number, near: boolean, rich: boolean) {
  const s = o.solids, pitch = (b - a) / n;
  for (let i = 0; i < n; i++) {
    const u = a + pitch * (i + .5), half = pitch * (rich ? .32 : .266), l = u - half, r = u + half;
    rect(s, f, l, r, 12.12, 29.24, .109, GLASS);
    if (!near) continue;
    // Alternating floor bands, and deep returns visible down the street.
    for (const y of [14.02, 17.8, 21.76, 25.55]) {
      rect(s, f, l, r, y, y + 1.77, .138, LOUVRE);
      // The bronze edges return just enough light to read the floors
      // also at night. Leave alternate panes clear to the sky.
      rect(lit(o), f, l, r, y + 1.704, y + 1.795, .184, y < 18 ? COPPER : COOL);
      rect(lit(o), f, l, r, y - .035, y + .034, .184, y < 15 ? COPPER : TWILIGHT);
      if (y > 18 && rich) wash(o, f, l, r, y + 1.795, y + 3.79, .16, SHADE, TWILIGHT);
    }
    for (const sign of [-1, 1]) {
      const x = u + sign * (half + .096);
      f.box(s, x - .105, x + .105, 11.62, TOP + .09, .078, .344, RIB, 27);
    }
    rect(s, f, l, r, 29.24, 29.47, .14, FRAME);
    rect(s, f, l, r, 30.04, 30.13, .144, JOINT);
    wash(o, f, l, r, 12.12, 14.02, .162, rich ? DIM : SOFT, SOFT);
    wash(o, f, l, r, 14.02, 15.753, .163, SOFT, SHADE);
    f.box(s, l - .055, r + .055, 11.5, 12.125, .09, .476, STONE, 43);
    rect(lit(o), f, l, r, 11.528, 11.612, .507, rich ? CREAM : BRASS);
    // Pierced ornament below the sill and the recessed moulding above
    // the transom. The full relief is confined to the rounded end.
    if (rich) {
      const p = (x: number, y: number) => f.p(u + x, y, .195);
      s.quad(p(-.28, 10.93), p(0, 10.57), p(.28, 10.93), p(0, 11.29), JOINT);
      for (const d of [-.46, .46]) rect(s, f, u + d - .055, u + d + .055, 10.14, 11.42, .164, JOINT);
    }
  }
}

// A raised bezel and a flower with six folded petals. The bevel is
// visible from below, the shadowed ground between the petals head-on.
function rosette(s: Solids, f: Plane, u: number, y: number, scale: number) {
  const point = (i: number, r: number, d: number) =>
    f.p(u + scale * r * Math.cos(i * Math.PI / 6), y + scale * r * Math.sin(i * Math.PI / 6), d);
  const centre = f.p(u, y, .267);
  for (let i = 0; i < 12; i++) {
    const a = point(i, .868, .274), b = point(i + 1, .868, .274);
    s.quad(point(i, 1, .196), point(i + 1, 1, .196), b, a, BRONZE);
    s.quad(a, b, point(i + 1, .794, .227), point(i, .794, .227), GOLD);
    if (i % 2) continue;
    const l = point(i - 1, .28, .214), m = point(i, .705, .244), r = point(i + 1, .28, .214);
    s.tri(centre, l, m, GOLD);
    s.tri(centre, m, r, BRONZE);
  }
}

/** One display case or an entrance. A ceiling light shines through
 * the fanlight above the bronze panel. */
function display(o: HouseOut, f: Plane, a: number, b: number, count: number, seed: number, door: boolean, rich: boolean) {
  const s = o.solids, u = (a + b) / 2, w = b - a, pitch = w / count;
  const base = door ? .17 : 1.30, head = door ? 4.42 : 3.97, h = head - base;
  const room = door ? SHOP.lobby : seed < 100 ? [SHOP.flowers, SHOP.clothes, SHOP.salon][(seed - 94) >> 1]
    : [SHOP.clothes, SHOP.books, SHOP.salon, SHOP.flowers][seed % 4];
  const light = door ? .89 : .55 + .12 * (seed % 3);
  const width = door ? 1.84 : 0;
  o.walls.pane(f.p(a, base, .126), f.p(b, base, .126), f.p(b, head, .126), f.p(a, head, .126),
    [0, 0, w, h], w, h, seed, room, PANE.hall, light, [w / 2, width, 0]);
  frontRoom(o.walls, f, a, base, .126, w, h, seed, room, light, door ? { u, w: width } : undefined);
  glow(o.glows, f, u, w / 2, base + h / 2, .18, [.93, .73, .48], w * h * .27 * light, h / 2, light * 1.3, 0);
  if (!door) {
    f.box(s, a - .03, b + .03, base - .17, base, .07, .312, STONE, 24);
    rect(s, f, a, b, head, 4.55, .154, BRONZE);
  }
  rect(s, f, a, b, 4.46, HEAD, .11, FRAME);
  f.box(s, a, b, head, head + .185, .078, door ? 1.58 : .348, FRAME, 59);
  if (door) {
    f.box(lit(o), a + .2, b - .2, head - .054, head, .36, 1.46, LIGHT, 32);
    for (const x of [u - .92, u, u + .92]) rect(s, f, x - .05, x + .05, base, head, .151, BRONZE);
    rect(s, f, a, b, 2.96, 3.04, .153, BRONZE);
    for (const x of [u - .16, u + .16]) f.box(o.low, x - .029, x + .029, 1.31, 2.09, .123, .236, GOLD);
  }
  f.box(s, a, b, 7.21, 7.39, .09, .291, BRONZE, 56);
  // Where a broad window turns the corner the upright has two faces.
  if (a === 0) {
    f.box(s, -.116, .073, base, HEAD, .048, .271, FRAME, 11);
    f.box(s, -.078, .071, -.18, base, .036, .337, FOOT, 27);
  }
  if (b === f.L) f.box(s, f.L - .081, f.L + .087, base, HEAD, .039, .243, BRONZE, 11);
  const lamp = rich && (count === 3 || seed === 96 || seed === 97);
  for (let i = 0; i < count; i++) {
    const l = a + i * pitch, r = l + pitch, m = (l + r) * .5;
    if (i) rect(s, f, l - .057, l + .057, base, head, .182, FRAME);
    if (i) f.box(s, l - .074, l + .074, 4.61, HEAD, .075, .267, BRONZE, 11);
    rect(s, f, l + .105, r - .105, 5.04, 6.97, .159, BRONZE);
    rect(s, f, l + .16, r - .16, 5.13, 6.88, .185, FRAME);
    if (rich) rosette(o.low, f, m, 5.98, Math.min(.61, .32 * pitch));
    if (lamp) {
      wash(o, f, l + .12, r - .12, 7.46, 9.56, .159, SHADE, BRASS);
      for (let j = 1; j < 3; j++) {
        const x = l + pitch * j / 3;
        f.box(o.low, x - .049, x + .049, 7.46, 9.56, .15, .281, ONYX, 11);
      }
    } else rect(s, f, l + .13, r - .13, 7.53, 9.61, .151, GLASS);
  }
}

// A wall lantern, its bracket and the small pennant hung across the
// pavement from the foot of the bracket. No lights in the scene graph.
function lantern(o: HouseOut, f: Plane, u: number, flag: boolean) {
  const s = o.solids;
  f.box(s, u - .156, u + .156, 5.32, 8.1, .232, .54, BRONZE);
  f.box(s, u - .228, u + .228, 5.84, 7.82, .446, .81, FRAME);
  const p = (x: number, y: number) => f.p(u + x, y, .834);
  lit(o).quad(p(-.068, 6.08), p(.068, 6.08), p(.126, 7.58), p(-.126, 7.58), CREAM);
  for (const sign of [-1, 1]) {
    const d = .253 * sign;
    f.box(lit(o), u + d - .005, u + d + .005, 6.06, 7.61, .51, .739, CREAM, sign > 0 ? 1 : 2);
  }
  for (const y of [5.84, 7.71]) f.box(o.low, u - .248, u + .248, y, y + .096, .426, .861, GOLD, 11);
  if (!flag) return;
  f.box(s, u - .043, u + .043, 5.18, 5.25, .216, 1.476, BRONZE);
  f.box(s, u - .017, u + .017, 3.55, 5.18, .462, 1.38, BANNER, 3);
  for (const sign of [-1, 1]) {
    const x = u + .05 * sign;
    for (const y of [3.74, 4.91]) f.box(o.low, x - .008, x + .008, y, y + .048, .528, 1.31, GOLD, sign > 0 ? 1 : 2);
    const k = (d: number, y: number) => f.p(x, y, .92 + d * sign);
    o.low.quad(k(.205, 4.34), k(0, 4.04), k(-.205, 4.34), k(0, 4.64), RIB);
  }
}

function base(o: HouseOut, f: Plane, near: boolean) {
  const s = o.solids;
  // The central roof is lower than its two wings. This wall and the
  // inside of the parapet run right over that interval.
  f.box(s, -.054, f.L + .054, -1.2, TOP, -.48, .068, STONE, 15);
  if (!near) {
    rect(s, f, .06, f.L - .06, .98, 9.68, .14, BRONZE);
    rect(lit(o), f, .06, f.L - .06, 1.23, 3.9, .24, DIM);
    return;
  }
  f.box(s, 0, f.L, TOP - .104, TOP, -.67, .282, RIB, 24);
  rect(s, f, 0, f.L, -.64, 1.14, .098, FOOT);
  f.box(s, 0, f.L, HEAD, 9.91, .042, .305, RIB, 43);
  rect(s, f, 0, f.L, 10.34, 10.42, .122, JOINT);
}

function pier(o: HouseOut, f: Plane, x: number, flag: boolean) {
  f.box(o.solids, x - .6, x + .6, -.52, 10.78, .036, .257, STONE, 11);
  f.box(o.solids, x - .66, x + .66, -.55, 1.11, .034, .313, FOOT, 27);
  f.box(o.solids, x - .32, x + .32, 9.37, 10.66, .21, .402, RIB, 43);
  lantern(o, f, x, flag);
}

// Red enamel in a cast brass hoop, and an invented eight-point motif.
// The second, smaller shaft off 明治通り carries a finial.
function towers(o: HouseOut, south: Plane, east: Plane, near: boolean) {
  // Face the crossing. A disk parallel to the long wall reads as a
  // sliver from 新宿通り. Its box and shaft stand behind the rim.
  const s = o.solids, u = 63, v = 38.2, y = 38.89;
  const c = Math.cos(.74), h = Math.sin(.74);
  const x = south.x(u, -.34), z = south.z(u, -.34);
  const front = new Plane(x + c * south.rx - h * south.nx, z + c * south.rz - h * south.nz, x, z, south.zero, 1);
  south.box(s, u - 3.9, u + 3.9, 30.44, 33.22, -7, -.24, STONE, 31);
  front.box(s, -4.2, 4.2, 33.04, 40.16, -7, -.79, STONE, 63);
  east.box(s, v - 2.25, v + 2.25, 30.37, 37.96, -7, -2.5, STONE, 31);
  if (near) {
    for (const x of [-3.72, -3.05, -2.28, -1.51, 1.51, 2.28, 3.05, 3.72]) {
      front.box(s, x - .124, x + .124, 33.05, 40.28, -.83, -.38, RIB, 59);
    }
    for (const x of [-1.8, -1.15, -.5, .5, 1.15, 1.8]) {
      east.box(s, v + x - .14, v + x + .14, 31.4, 38.09, -2.69, -2.18, RIB, 27);
    }
    o.street?.wires.line([front.p(0, 40.16, -1), front.p(0, 44.82, -1)], .064);
    o.street?.wires.line([east.p(v, 37.96, -4), east.p(v, 42.16, -4)], .052);
  }
  const n = near ? 32 : 16;
  const p = (i: number, r: number, offset: number) =>
    front.p(r * Math.cos(2 * Math.PI * i / n), y + r * Math.sin(2 * Math.PI * i / n), offset);
  // Share the perimeter with the brass hoop. An overlap disappears
  // behind the bevel on the far side when seen from street height.
  const rim = (i: number) => p(i, 3.29, .173);
  const centre = front.p(0, y, .173), pin = front.p(0, y, .342);
  for (let i = 0; i < n; i++) {
    s.quad(p(i, 3.61, -.72), p(i + 1, 3.61, -.72), p(i + 1, 3.61, .052), p(i, 3.61, .052), BRONZE);
    s.quad(p(i, 3.61, .052), p(i + 1, 3.61, .052), rim(i + 1), rim(i), GOLD);
    s.tri(front.p(0, y, -.72), p(i + 1, 3.61, -.72), p(i, 3.61, -.72), BRONZE);
    lit(o).tri(centre, rim(i), rim(i + 1), CHERRY);
  }
  for (let i = 0; i < 16; i++) {
    const tip = (k: number) => p(k * n / 16, k % 2 ? 1.13 : k % 4 ? 2.29 : 2.87, .214);
    lit(o).tri(pin, tip(i), tip(i + 1), i % 2 ? CREAM : LIGHT);
  }
}

function rack(o: HouseOut, f: Plane) {
  const s = o.solids, w = f.L, u = w / 2;
  for (const x of [.098, u, w - .098]) f.box(s, x - .046, x + .046, 32.63, 34.42, -.18, -.06, RAIL, 31);
  for (const y of [33.21, 34.26]) f.box(s, 0, w, y, y + .085, -.14, -.045, RAIL, 63);
  f.box(s, u - .051, u + .051, 32.7, 35.83, -.65, -.54, RAIL, 31);
}

// Work from left to right as seen from the crossroads. The two streets
// meet at a sequence of short chords. Split the central three-bay display
// two and one, at the turn of the actual footprint. A single diagonal
// would put a corner forty centimetres behind the surveyed wall.
export function addDepartment(o: HouseOut, P: number[], zero: number, near: boolean) {
  type XZ = [number, number];
  const pt = (i: number): XZ => [P[2 * i], P[2 * i + 1]];
  const edge = ([x, z]: XZ, [a, b]: XZ) => new Plane(a, b, x, z, zero, Math.hypot(a - x, b - z));
  const south = edge(pt(7), pt(6)), east = edge(pt(21), pt(20));
  const diagonal = edge(pt(4), pt(3)), right = edge(pt(1), pt(0));
  const at = (f: Plane, u: number, d: number): XZ => [f.x(u, d), f.z(u, d)];
  const pts = [pt(6), at(diagonal, 0, .068), at(diagonal, 2.37, .074), pt(3),
    pt(2), at(right, right.L / 2, .149), pt(21)];
  for (let i = 0; i < 6; i++) {
    const f = edge(pts[i], pts[i + 1]), left = i % 2 === 0;
    const a = left ? .83 : 0, b = f.L - (left ? 0 : .83), n = i === 2 ? 2 : 1;
    base(o, f, near);
    upper(o, f, a * .62, f.L - (f.L - b) * .62, n, near, true);
    if (!near) continue;
    display(o, f, a, b, n, 94 + i, false, true);
    if (left || i === 5) pier(o, f, left ? .14 : f.L - .14, i !== 2);
    if (i >= 1 && i < 5) rack(o, f);
  }
  for (const f of [south, east]) {
    const western = f === south, count = western ? 13 : 14, pitch = f.L / count;
    base(o, f, near);
    for (let i = 0; i < count; i++) {
      const j = western ? count - 1 - i : i, rich = j < 4;
      const a = pitch * i, b = a + pitch;
      upper(o, f, a + .14, b - .14, 3, near, rich);
      if (!near) continue;
      display(o, f, a + .77, b - .77, 3, (western ? 713 : 587) + i * 5, j === 3 || j === 8, rich);
      if (western) pier(o, f, a + .079, !(j % 2));
      else pier(o, f, b - .079, !(j % 2));
    }
  }
  towers(o, south, east, near);
}
