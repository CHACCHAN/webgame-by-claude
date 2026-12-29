// A kerbside stone, separate from the old fork inlaid in the paving.
// The date, print, drawings and street plan of the original plaque are
// not used here. The two roads are a small, schematic fork of our own.
import { paint, STUFF, type Paint, type Solids, type V3 } from './mesh';

type Point = (u: number, v: number, lift: number) => V3;
const stone = paint('#b4b2aa', STUFF.concrete), garnet = paint('#823c37', STUFF.paint);
const border = paint('#48474a', STUFF.metal), plate = paint('#e7e0cb', STUFF.paint);
const paper = paint('#d8cead', STUFF.paint), ink = paint('#283b52', STUFF.paint);
const canal = paint('#558fa5', STUFF.paint), brass = paint('#ae8940', STUFF.metal);
const granite = paint('#613c3a', STUFF.concrete);
const tau = Math.PI * 2;

// Local to -1_2/0. The same footprints are checked against both meshes
// of the pavement and the walkers in tools/city/southeast-walk.ts.
export const oiwakeMarkers = [
  { name: 'plate', x: 51, z: 3.326, r: .512 },
  { name: 'stone', x: 50.424, z: 3.014, r: .078 },
  { name: 'mast', x: 50.125, z: 3.13, r: .063 },
] as const;

function disc(s: Solids, p: Point, n: number, radius: number, centre: Paint, inner: number, ring: Paint, edge: number) {
  const ray = (r: number, a: number, h = .009) => p(r * Math.cos(a), r * Math.sin(a), h);
  for (let j = 0; j < n; j++) {
    const a = j * tau / n, b = (j + 1) * tau / n;
    const i = ray(inner, a), k = ray(inner, b), l = ray(radius, a), r = ray(radius, b);
    s.tri(p(0, 0, .009), i, k, centre);
    s.quad(i, l, r, k, ring);
    s.quad(ray(radius, a, edge), ray(radius, b, edge), r, l, border);
  }
}

// Hand-cut strokes use a 100 by 100 square, with y upwards.
const signs: Record<string, number[][]> = {
  新: [[27, 98, 27, 90], [6, 85, 49, 85], [15, 79, 21, 64], [39, 79, 33, 62], [4, 59, 49, 59], [27, 57, 27, 5], [5, 43, 48, 43], [24, 41, 6, 16], [33, 35, 48, 20], [93, 92, 61, 85, 59, 31, 50, 6], [60, 58, 96, 58], [81, 58, 81, 4]],
  宿: [[50, 98, 50, 88], [9, 70, 9, 85, 91, 85, 91, 70], [36, 77, 23, 57, 5, 40], [22, 55, 22, 5], [42, 69, 94, 69], [66, 68, 60, 53], [45, 6, 45, 51, 87, 51, 87, 6, 45, 6], [45, 29, 87, 29]],
  明: [[9, 20, 9, 85, 39, 85, 39, 20, 9, 20], [9, 54, 39, 54], [42, 5, 54, 19, 58, 38, 58, 92, 89, 92, 89, 7, 74, 7], [58, 65, 89, 65], [58, 38, 89, 38]],
  治: [[11, 91, 28, 78], [6, 65, 24, 53], [8, 7, 27, 39], [64, 95, 43, 63], [32, 61, 88, 65], [74, 84, 95, 54], [40, 8, 40, 45, 87, 45, 87, 8, 40, 8]],
  通: [[8, 90, 24, 75], [4, 57, 20, 57, 20, 19, 6, 7], [20, 20, 40, 8, 96, 8], [33, 91, 86, 91, 64, 77], [49, 83, 65, 72], [35, 18, 35, 69, 87, 69, 87, 19, 77, 19], [35, 52, 87, 52], [35, 36, 87, 36], [61, 68, 61, 18]],
  り: [[30, 92, 26, 56, 29, 37, 40, 57], [74, 94, 78, 58, 74, 31, 60, 16, 37, 6]],
  '3': [[9, 87, 27, 94, 76, 94, 88, 80, 88, 65, 75, 52, 43, 52], [74, 52, 88, 39, 88, 21, 75, 8, 23, 8, 9, 18]],
  '0': [[25, 94, 77, 94, 90, 74, 90, 27, 73, 7, 25, 7, 10, 27, 10, 74, 25, 94]],
  '5': [[88, 93, 20, 93, 14, 52, 65, 55, 88, 40, 88, 22, 75, 7, 23, 7, 10, 15]],
  S: [[91, 88, 28, 88, 13, 73, 13, 60, 26, 48, 72, 48, 88, 34, 88, 20, 72, 7, 8, 7]],
  h: [[17, 96, 17, 6], [17, 52, 37, 66, 70, 66, 82, 52, 82, 6]],
  i: [[47, 67, 47, 6], [47, 93, 47, 79]],
  n: [[15, 67, 15, 6], [15, 53, 35, 66, 71, 66, 82, 54, 82, 6]],
  j: [[64, 67, 64, 3, 52, -10, 25, -10], [64, 93, 64, 79]],
  u: [[15, 67, 15, 20, 27, 7, 58, 7, 82, 20], [82, 67, 82, 7]],
  k: [[17, 95, 17, 6], [84, 66, 21, 34], [47, 46, 89, 6]],
  '-': [[10, 40, 90, 40]],
  d: [[84, 95, 84, 7], [84, 54, 67, 66, 29, 66, 13, 54, 13, 19, 29, 7, 65, 7, 84, 19]],
  o: [[29, 66, 70, 66, 85, 51, 85, 21, 70, 7, 29, 7, 13, 21, 13, 51, 29, 66]],
  r: [[25, 66, 25, 6], [25, 50, 52, 66, 80, 66]],
  M: [[9, 7, 9, 91, 49, 45, 90, 91, 90, 7]],
  e: [[84, 9, 31, 9, 14, 21, 14, 50, 29, 66, 71, 66, 84, 52, 84, 39, 14, 39]],
  A: [[5, 5, 50, 94, 95, 5], [22, 36, 78, 36]],
  v: [[8, 67, 50, 6, 92, 67]],
  '.': [[45, 20, 45, 6]],
  ' ': [],
};
const characters = [
  [[18, 79, 8, 88], [6, 58, 21, 58, 17, 22, 5, 10], [17, 22, 37, 9, 95, 9],
    [58, 97, 51, 84], [36, 20, 36, 84, 83, 84, 83, 60, 36, 60], [36, 48, 90, 48, 90, 22, 36, 22]],
  [[36, 93, 23, 67, 6, 52], [64, 93, 73, 72, 96, 51], [19, 56, 81, 56, 76, 9, 59, 9], [46, 56, 39, 26, 16, 7]],
];

function type(s: Solids, p: Point, glyphs: number[][][], x0: number, y0: number,
  step: number, w: number, h: number, depth: number, stroke: number, color: Paint) {
  const line = penOn(s, p);
  for (const [index, glyph] of glyphs.entries()) for (const path of glyph) {
    const x = (c: number) => x0 + index * step + c * w / 100, y = (r: number) => y0 + r * h / 100;
    for (let i = 2; i < path.length; i += 2) {
      line(x(path[i - 2]), y(path[i - 1]), x(path[i]), y(path[i + 1]), stroke, depth, color);
    }
  }
}

function penOn(s: Solids, p: Point) {
  return (a: number, b: number, c: number, d: number, w: number, h: number, pen = ink) => {
    const scale = w * .5 / Math.hypot(c - a, d - b), u = (b - d) * scale, v = (c - a) * scale;
    s.quad(p(a - u, b - v, h), p(c - u, d - v, h), p(c + u, d + v, h), p(a + u, b + v, h), pen);
  };
}

function inscription(s: Solids, p: Point) {
  const line = penOn(s, p);
  // Follow the canal from the lower road toward the outer moat.
  line(-.04, -.401, -.039, -.212, .023, .0098, canal);
  line(-.039, -.212, -.151, -.051, .023, .0098, canal);
  line(-.151, -.051, -.369, .102, .023, .0098, canal);
  line(.031, -.391, .012, .093, .016, .0105);
  line(.012, .093, .29, .219, .016, .0105);
  line(.012, .093, -.318, .182, .016, .0105);
  line(-.216, -.191, .222, -.243, .009, .0106);
  line(-.258, -.093, .273, -.168, .009, .0106);
  line(.198, .012, .204, -.298, .009, .0107);
  line(-.124, -.174, -.11, .008, .009, .0107);
  line(-.013, .094, .036, .094, .047, .0116, garnet);
  // A bridge at sunset under a hand-lettered 追分. Keep both it
  // and the medallions independent of the historical print.
  const panel = (x: number, y: number, u: number, v: number, d: number, c: Paint) =>
    s.quad(p(x, y, d), p(u, y, d), p(u, v, d), p(x, v, d), c);
  panel(.061, -.149, .344, .044, .011, ink);
  panel(.068, -.142, .337, .037, .0113, plate);
  panel(.068, -.142, .337, -.119, .0116, canal);
  for (const x of [.099, .207, .296]) panel(x - .007, -.139, x + .007, -.104, .0119, ink);
  line(.075, -.114, .201, -.089, .013, .0121, garnet);
  line(.201, -.089, .332, -.114, .013, .0121, garnet);
  type(s, p, characters, .078, -.081, .133, .111, .111, .0118, .008, ink);

  // The ring tells the journey with a cart, lantern, and two bronze
  // emblems. Positive x runs clockwise, positive z out from the centre.
  for (let i = 0; i < 24; i++) {
    const a = tau * i / 24, c = Math.cos(a), t = Math.sin(a);
    const q: Point = (x, z, d) => p((.46 + z) * c + x * t, (.46 + z) * t - x * c, d);
    const rect = (x: number, z: number, u: number, v: number, h: number, color: Paint) =>
      s.quad(q(x, z, h), q(u, z, h), q(u, v, h), q(x, v, h), color);
    if (i % 4 === 0) {
      rect(-.045, -.018, .045, .028, .0104, ink);
      rect(-.042, .022, .042, .031, .011, brass);
      for (const x of [-.026, 0, .026]) rect(x - .009, -.003, x + .009, .015, .011, plate);
      for (const x of [-.026, .026]) for (let j = 0; j < 8; j++) {
        const wheel = (k: number) => q(x + .012 * Math.cos(k * tau / 8), -.023 + .012 * Math.sin(k * tau / 8), .0108);
        s.tri(q(x, -.023, .0108), wheel(j), wheel(j + 1), ink);
      }
    } else if (i % 4 === 2) {
      rect(-.014, -.036, .014, .036, .0106, ink);
      rect(-.024, -.028, .024, .028, .0111, garnet);
      rect(-.009, -.024, .009, .025, .0115, brass);
      for (const y of [-.017, .014]) rect(-.024, y, .024, y + .003, .0118, ink);
    } else {
      s.quad(q(-.038, 0, .0106), q(0, -.025, .0106), q(.038, 0, .0106), q(0, .025, .0106), ink);
      s.quad(q(-.024, 0, .011), q(0, -.033, .011), q(.024, 0, .011), q(0, .033, .011), brass);
      rect(-.009, -.009, .009, .009, .0115, paper);
    }
  }
  // Dark tile joints cross the inlay itself, cut at its outer edge.
  for (const x of [-.246, .052, .358]) {
    const h = Math.sqrt(.508 ** 2 - x * x);
    line(x, -h, x, h, .003, .0126, border);
  }
  for (const z of [-.448, -.152, .143, .443]) {
    const h = Math.sqrt(.508 ** 2 - z * z);
    line(-h, z, h, z, .003, .0126, border);
  }
}

function guide(s: Solids, base: Point) {
  const r = oiwakeMarkers[1].r;
  const n = s.sides(24);
  const at = (r: number, a: number, y: number) => base(r * Math.cos(a), r * Math.sin(a), y);
  const seam = (a: number) => .327 + .287 * Math.cos(a + .314);
  const cap = (a: number) => .712 + .028 * Math.sin(a);
  for (let j = 0; j < n; j++) {
    const a = j * tau / n, b = (j + 1) * tau / n;
    const i = at(r, a, seam(a)), k = at(r, b, seam(b));
    s.quad(at(r, a, -.071), at(r, b, -.071), k, i, granite);
    s.quad(i, k, at(r, b, cap(b)), at(r, a, cap(a)), stone);
    s.quad(at(r, a, cap(a)), at(r, b, cap(b)), at(.072, b, cap(b) + .005), at(.072, a, cap(a) + .005), border);
    s.tri(base(0, 0, .717), at(.072, a, cap(a) + .005), at(.072, b, cap(b) + .005), plate);
  }
  // Repeat our own inscription in two vertical characters. The rim
  // and strokes lie on the inclined face, not on a horizontal disk.
  const top: Point = (x, v, h) => base(x, v, .717 + h + v * .028 / .072);
  const rim = (k: number, r: number) => top(r * Math.cos(k * tau / n), r * Math.sin(k * tau / n), .0012);
  for (let k = 0; k < n; k++) {
    s.quad(rim(k, .061), rim(k, .064), rim(k + 1, .064), rim(k + 1, .061), brass);
  }
  characters.forEach((glyph, i) => type(s, top, [glyph], -.023, .004 - i * .049, 0, .046, .042, .0016, .0034, ink));
}

// A crossing of the two streets. Each arrow is a thin folded metal
// sleeve, printed on both sides. Its bottom clears passing heads.
const blue = paint('#15588f', STUFF.paint), white = paint('#eef0e4', STUFF.paint);
function direction(s: Solids, x: number, z: number, y: number, a: number, b: number, meiji: boolean) {
  const radius = meiji ? .603 : .543, h = .148, d = .056, norm = Math.hypot(a, b);
  const u = a / norm, v = b / norm;
  const coord: Point = (along, up, out) => [x + u * along - v * out, y + up, z + v * along + u * out];
  const ends = [[-radius + .088, -h], [radius - .088, -h], [radius, 0],
    [radius - .088, h], [-radius + .088, h], [-radius, 0]];
  for (let k = 0; k < 6; k++) {
    const [i, j] = ends[k], [l, m] = ends[(k + 1) % 6];
    s.quad(coord(i, j, -d), coord(l, m, -d), coord(l, m, d), coord(i, j, d), border);
  }
  for (const side of [-1, 1]) {
    const p: Point = (a, b, c) => coord(a * side, b, c * side);
    const slab = (centre: number, w: number, h: number, trim: number, z: number, color: Paint) => {
      const l = centre - w + trim, r = centre + w - trim;
      s.quad(p(l, -h, z), p(r, -h, z), p(r, h, z), p(l, h, z), color);
      s.tri(p(l - trim, 0, z), p(l, -h, z), p(l, h, z), color);
      s.tri(p(r, -h, z), p(r + trim, 0, z), p(r, h, z), color);
    };
    slab(0, radius, h, .088, d, blue);
    slab(0, radius - .103, h - .021, .062, d + .005, white);
    if (meiji) {
      slab(-.319, .135, .097, .049, d + .009, blue);
      type(s, p, [...'305'].map(c => signs[c]), -.408, -.046, .061, .053, .096, d + .014, .011, white);
    }
    const start = meiji ? -.168 : -.339, step = meiji ? .157 : .178;
    type(s, p, [...(meiji ? '明治通り' : '新宿通り')].map(c => signs[c]), start, -.006, step, .129, .122, d + .011, .009, blue);
    const roman = meiji ? 'Meiji-dori Ave.' : 'Shinjuku-dori Ave.';
    type(s, p, [...roman].map(c => signs[c]), start, -.096, meiji ? .041 : .038, .033, .074, d + .011, .0067, blue);
    for (const u of [-radius + .064, radius - .064]) {
      s.quad(p(u - .011, 0, d + .011), p(u, -.011, d + .011), p(u + .011, 0, d + .011), p(u, .011, d + .011), white);
    }
  }
}

export function addSoutheastMarker(s: Solids) {
  // The slab follows the surveyed grade to within 1 mm, clear of the
  // kerb and tactile strip. The top of the stone faces the same reader.
  const [disk, post, mast] = oiwakeMarkers;
  const v = .251, u = Math.sqrt(1 - v * v);
  const level = (x: number, z: number) => 36.76975 - .0099 * (x - disk.x) - .00842 * (z - disk.z);
  const p: Point = (a, b, h) => {
    const x = disk.x + u * a - v * b, z = disk.z - v * a - u * b;
    return [x, level(x, z) + h, z];
  };
  disc(s, p, s.sides(52), disk.r, paper, .411, plate, -.015);
  inscription(s, p);
  guide(s, (a, b, h) => [post.x + u * a - v * b, level(post.x, post.z) + h, post.z - v * a - u * b]);
  const { x, z } = mast, y = level(x, z);
  s.tube(x, z, y - .07, y + .021, mast.r, mast.r, 18, border);
  s.tube(x, z, y, y + 2.545, .032, .028, 14, white, false);
  direction(s, x, z, y + 2.224, -.481, .877, true);
  direction(s, x, z, y + 2.551, .873, .488, false);
}
