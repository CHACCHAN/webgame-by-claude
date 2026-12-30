// The end of the pavement between Shinjuku-dori and the eastbound
// tunnel exit. All positions are relative to tile 11 of sheet 0_2.
import { KIND, PROP, RUN, TREE, type Tile } from './format';
import { hash, outer, paint, STUFF, type Paint, type Solids, type V3 } from './mesh';
import { MARK, type Layer } from './paving';
import { STREET_TREES, type Tree } from './planting';
import { bar, disc } from './shapes';
import { stationGlyphs } from './stationGlyphs';
import type { StreetOut } from './street';
import { crowns, curb, guide, planting, signposts, wall } from './yotsuyaCurbLot';

type Height = (x: number, z: number) => number;
const concrete = paint('#888078', STUFF.concrete), cap = paint('#aaa79f', STUFF.concrete);
const leaves = paint('#30421b', STUFF.leaf), dark = paint('#192518', STUFF.leaf);
const brown = paint('#735146', STUFF.worn), zinc = paint('#9b9996', STUFF.galv);
const clip = paint('#533426', STUFF.paint), backing = paint('#ae8153', STUFF.worn);
const blue = paint('#154879', STUFF.paint), white = paint('#edece6', STUFF.paint), red = paint('#bc2a22', STUFF.paint);

// Continue the tactile strip on the north edge only. The entire
// southern edge is occupied by planting and a fence. Let tactile()
// find the lowered ends of the new zebra by the ordinary raster.
export function civicWalk(tile: Tile, layer: Layer) {
  const borders = tile.borders.slice(0, -1);
  borders[51] = { ...borders[51], pts: borders[51].pts.slice(curb.length - 2) };
  layer.strip(guide, false, -15, 15, 1 << KIND.pavement, MARK.guide, 0, .5);
  return { borders, bars: tile.bars };
}

// Species substitute for the silhouettes in the point cloud. Use
// the same nine measured crowns for near and far and no new texture.
export function civicTrees(): Tree[] {
  return crowns.map(({ x, z, species, h, spread }, i) => {
    const model = STREET_TREES[species], scale = h / model.tall;
    return { x: x / 100, z: z / 100, species, a: hash(x, z) * 2 * Math.PI, p: species * 8 + 3,
      scale, girth: spread / (model.reach * scale), lx: 0, lz: i < 3 ? -.023 : 0, kerb: null, strip: true, wall: 2 };
  });
}

function retainingWall(o: StreetOut, y: Height, stops: number[], things: number[]) {
  const g = o.tall;
  // Stone sill, copings and a clipped green bank. Continue the
  // clipping across panel joins, keeping the separate coping stones.
  for (let i = 2; i < wall.length; i += 2) {
    const ax = wall[i - 2] / 100, az = wall[i - 1] / 100, bx = wall[i] / 100, bz = wall[i + 1] / 100;
    const len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
    const n = Math.ceil(len / 1.38), step = len / n;
    stops.push(ax, az, bx, bz, Math.min(y(ax, az), y(bx, bz)) - .06, Math.max(y(ax, az), y(bx, bz)) + 3.9);
    for (let j = 0; j < n; j++) {
      const t = (j + .5) / n, x = ax + t * (bx - ax), z = az + t * (bz - az), base = y(x, z);
      const upper = base + 1.12 - .54 * (i - 2 + 2 * t) / (wall.length - 2);
      const top = 36.62 + .32 * (i - 2 + 2 * t) / (wall.length - 2) + .08 * hash(i, j);
      g.box(x, z, base - .18, upper, step + .022, .65, dx, dz, concrete);
      g.box(x, z, upper - .065, upper + .05, step - .012, .71, dx, dz, cap);
      g.box(x, z, upper + .048, top, step + .025, .65, dx, dz, dark);
      g.box(x, z, upper + .11, top + .075, step + .014, .78, dx, dz, outer(leaves));
      if (o.planted) {
        for (const [row, h] of [0, .33, .66].entries()) {
          const shift = (hash(i, j, row) - .5) * .19, width = 1.45 + hash(j, i) * .1;
          things.push(PROP.tree, x + shift * dx, upper + (top - upper) * h, z + shift * dz,
            hash(i, j, 3 + row) * Math.PI * 2, TREE.shrub * 8 + 3, (top - upper) / 1.96, width / ((top - upper) / 1.96 * 1.16), 0, 0);
        }
      }
    }
  }
  // Hedge posts can be farther apart than the avoidance raster joins.
  // Preserve the short openings between separate pieces of railing.
  for (const { t, pts } of planting) for (let i = 2; i < pts.length; i += 2) {
    const a = pts[i - 2] / 100, b = pts[i - 1] / 100, c = pts[i] / 100, d = pts[i + 1] / 100;
    const rail = t === RUN.guard;
    stops.push(a, b, c, d, Math.min(y(a, b), y(c, d)) + (rail ? .2 : 0),
      Math.max(y(a, b), y(c, d)) + (rail ? .78 : .5));
  }
}

// A small road panel seen almost square on. u is to the driver's
// right, h vertical, depth measured out from the face, all metres.
const fx = .9701425001453319, fz = fx / 4;
function panel(g: Solids, x: number, z: number, h: number) {
  const p = (u: number, v: number, d = 0): V3 => [x + fz * u + fx * d, h + v, z - fx * u + fz * d];
  const rect = (a: number, b: number, c: number, e: number, d: number, col: Paint) =>
    g.quad(p(a, b, d), p(c, b, d), p(c, e, d), p(a, e, d), col);
  const stroke = (a: number, b: number, c: number, e: number, w: number, d: number, col: Paint) => {
    const f = .5 * w / Math.hypot(c - a, e - b), s = (b - e) * f, t = (c - a) * f;
    g.quad(p(a - s, b - t, d), p(c - s, e - t, d), p(c + s, e + t, d), p(a + s, b + t, d), col);
  };
  return { p, rect, stroke };
}

// Five characters and a small Latin line. The first three use the
// same strokes as the name on the building at the other end.
const destination = [...stationGlyphs, [
  [8, 18, 92, 18], [15, 31, 85, 31, 85, 61, 15, 61, 15, 31], [17, 46, 82, 46],
  [50, 5, 50, 95], [48, 59, 29, 78, 6, 90], [52, 59, 71, 78, 94, 90],
], [[14, 91, 14, 16, 86, 16, 86, 91], [14, 82, 86, 82]]];
const latin: Record<string, number[][]> = {
  S: [[5, 7, 4, 8, 1, 8, 0, 7, 0, 5, 5, 3, 5, 1, 4, 0, 1, 0, 0, 1]],
  h: [[0, 8, 0, 0], [0, 4, 2, 5, 4, 5, 5, 4, 5, 0]],
  i: [[2, 0, 2, 5], [2, 7, 2, 8]],
  n: [[0, 0, 0, 5], [0, 4, 2, 5, 4, 5, 5, 4, 5, 0]],
  j: [[3, 7, 3, 8], [3, 5, 3, -1, 2, -2, 0, -2]],
  u: [[0, 5, 0, 1, 1, 0, 3, 0, 5, 1], [5, 0, 5, 5]],
  k: [[0, 8, 0, 0], [0, 2, 5, 5], [2, 3, 5, 0]],
  t: [[2, 8, 2, 1, 3, 0, 5, 0], [0, 5, 5, 5]],
  a: [[5, 0, 5, 4, 4, 5, 1, 5], [5, 3, 1, 3, 0, 2, 0, 1, 1, 0, 4, 0, 5, 1]],
  '.': [[2, 0, 2, 1]], '-': [[0, 3, 5, 3]],
  E: [[5, 8, 0, 8, 0, 0, 5, 0], [0, 4, 4, 4]],
  '2': [[0, 6, 1, 8, 4, 8, 5, 7, 5, 5, 0, 0, 5, 0]],
  '8': [[1, 4, 0, 5, 0, 7, 1, 8, 4, 8, 5, 7, 5, 5, 4, 4, 1, 4, 0, 3, 0, 1, 1, 0, 4, 0, 5, 1, 5, 3, 4, 4]],
  '4': [[4, 0, 4, 8, 0, 3, 5, 3]],
  '0': [[1, 0, 0, 1, 0, 7, 1, 8, 4, 8, 5, 7, 5, 1, 4, 0, 1, 0]],
};

function direction(o: StreetOut, x: number, z: number, ground: number) {
  const g = o.tall, height = 37.64, width = 3.02;
  const { p: axis } = panel(g, x, z, height);
  const [a, , b] = axis(4.39, 0, .165);
  const { p, rect, stroke } = panel(g, a, b, height);
  g.tube(x, z, ground - .08, height + .34, .127, .104, 16, brown);
  g.tube(x, z, ground - .03, ground + .13, .144, .144, 16, zinc);
  g.tube(x, z, height - .18, height + .16, .142, .142, 16, brown);
  bar(g, axis(-.16, 0), axis(5.87, 0), .092, .06, 12, brown);
  disc(g, ...axis(-.16, 0), -fz, fx, .092, g.sides(12), brown);
  disc(g, ...axis(5.87, 0), fz, -fx, .06, g.sides(12), brown);
  // Split collar and gussets at the root of the arm. The back of
  // the small plate below it faces the oncoming driver.
  for (const h of [-.12, .12]) {
    g.tube(x, z, height + h - .014, height + h + .014, .15, .15, 16, clip);
    bar(g, axis(.115, h), axis(.41, h * .5), .025, .018, 8, clip);
  }
  const back = panel(g, x, z, ground + 2.79);
  const [sx, , sz] = back.p(-.46, 0, -.08);
  g.box(sx, sz, ground + 2.465, ground + 3.115, .76, .041, fz, -fx, backing, 63);
  for (const h of [-.233, .233]) {
    g.tube(x, z, ground + 2.77 + h, ground + 2.81 + h, .128, .128, 14, zinc);
    bar(g, back.p(-.065, h, -.04), back.p(-.775, h, -.04), .028, .028, 8, brown);
    disc(g, ...back.p(-.775, h, -.04), -fz, fx, .028, g.sides(8), brown);
  }
  back.rect(-.81, -.207, -.14, .207, -.058, zinc);
  for (const u of [-.157, -.754]) for (const h of [-.233, .233])
    disc(g, ...back.p(u, h, -.011), fx, fz, .014, 6, zinc);
  g.box(a, b, height - .548, height + .548, width, .066, fz, -fx, zinc, 63);
  for (const u of [-1.21, 0, 1.21]) {
    const [cx, , cz] = p(u, 0, -.074);
    g.box(cx, cz, height - .508, height + .508, .078, .087, fz, -fx, brown, 63);
  }
  for (const v of [.38, -.38]) {
    const [cx, , cz] = p(0, v, -.043);
    g.box(cx, cz, height + v - .02, height + v + .02, 2.98, .032, fz, -fx, zinc, 63);
  }
  rect(-1.50, -.54, 1.50, .54, .039, blue);
  rect(-1.46, -.497, 1.46, .497, .043, white);
  rect(-1.43, -.466, 1.43, .466, .047, blue);
  rect(-1.37, -.39, .998, .39, .050, white);
  rect(-1.30, -.292, -.765, .292, .054, blue);
  // Head-on train, windows and flanged wheels.
  rect(-1.209, -.139, -.856, .167, .058, white);
  rect(-1.17, .179, -.896, .204, .058, white);
  for (const u of [-1.111, -.954]) {
    rect(u - .064, .003, u + .064, .12, .061, blue);
    stroke(u, -.121, u + (u < -1 ? -.088 : .088), -.237, .032, .059, white);
    disc(g, ...p(u, -.069, .062), fx, fz, .031, 8, blue);
  }
  rect(-1.166, -.2, -.899, -.17, .061, white);
  rect(1.131, -.388, 1.337, .045, .054, white);
  g.tri(p(1.032, .044, .054), p(1.436, .044, .054), p(1.234, .394, .054), white);
  for (const [i, symbol] of destination.entries()) {
    for (const path of symbol) {
      const w = path.length % 2 ? path[path.length - 1] * .003 : .024;
      const cx = -.695 + i * .328;
      for (let k = 2; k + 1 < path.length; k += 2)
        stroke(cx + path[k - 2] * .003, .328 - path[k - 1] * .00335,
          cx + path[k] * .003, .328 - path[k + 1] * .00335, w, .055, blue);
    }
  }
  for (const [i, c] of [...'Shinjuku Sta.-E.'].entries()) for (const path of latin[c] ?? []) {
    const cx = -.686 + i * .102;
    for (let k = 2; k < path.length; k += 2)
      stroke(cx + path[k - 2] * .014, -.267 + path[k - 1] * .021,
        cx + path[k] * .014, -.267 + path[k + 1] * .021, .016, .055, blue);
  }
}

function regulations(o: StreetOut, x: number, z: number, ground: number) {
  const g = o.tall, n = 32, sides = g.sides(n);
  g.tube(x, z, ground - .05, ground + 4.36, .093, .081, 12, zinc);
  g.tube(x, z, ground + .02, ground + .145, .109, .109, 16, zinc);
  for (const [i, h] of [3.98, 3.11, 2.11].entries()) {
    const { p, stroke, rect } = panel(g, x, z, ground + h);
    bar(g, p(0, 0, .077), p(0, 0, .121), .304, .304, n, zinc);
    disc(g, ...p(0, 0, .077), -fx, -fz, .304, sides, zinc);
    disc(g, ...p(0, 0, .122), fx, fz, .30, sides, red);
    disc(g, ...p(0, 0, .125), fx, fz, .245, sides, i === 2 ? blue : white);
    for (const dh of [-.17, .17]) {
      g.box(x, z, ground + h + dh - .018, ground + h + dh + .018, .45, .041, fz, -fx, zinc, 63);
      for (const u of [-.194, .194]) bar(g, p(u, dh), p(u, dh, .08), .016, .016, 6, zinc);
    }
    if (i === 0) {
      for (const [j, c] of [...'40'].entries()) for (const path of latin[c]) {
        const left = j === 0 ? -.171 : .026;
        for (let k = 2; k < path.length; k += 2)
          stroke(left + path[k - 2] * .029, -.132 + path[k - 1] * .033,
            left + path[k] * .029, -.132 + path[k + 1] * .033, .034, .129, blue);
      }
    }
    if (i === 1) {
      const curve = [-.093, -.157, -.093, .075, -.067, .131, 0, .155, .067, .131, .093, .075, .093, -.056];
      for (let k = 2; k < curve.length; k += 2)
        stroke(curve[k - 2], curve[k - 1], curve[k], curve[k + 1], .052, .129, blue);
      g.tri(p(.029, -.047, .13), p(.093, -.151, .13), p(.157, -.047, .13), blue);
    }
    if (i) stroke(-.189, .189, .189, -.189, .05, .134, red);
    if (i !== 2) {
      const [a, , b] = p(0, 0, .101);
      const y = i === 0 ? -.408 : -.562;
      g.box(a, b, ground + h + y - .081, ground + h + y + .081, .52, .048, fz, -fx, zinc, 63);
      rect(-.254, y - .075, .254, y + .075, .127, white);
      rect(-.193, y - .017, .105, y + .017, .131, red);
      g.tri(p(.101, y - .052, .131), p(.207, y, .131), p(.101, y + .052, .131), red);
      if (i === 1) {
        g.box(a, b, ground + h - .48, ground + h - .327, .52, .048, fz, -fx, zinc, 63);
        rect(-.254, -.475, .254, -.333, .127, white);
        for (const [j, c] of [...'8-20'].entries()) for (const path of latin[c]) {
          const left = -.182 + j * .101;
          for (let k = 2; k < path.length; k += 2)
            stroke(left + path[k - 2] * .0125, -.455 + path[k - 1] * .013,
              left + path[k] * .0125, -.455 + path[k + 1] * .013, .013, .131, clip);
        }
      }
    }
  }
}

export function civicFixtures(o: StreetOut, y: Height, stops: number[], things: number[]) {
  retainingWall(o, y, stops, things);
  for (const [i, [a, b, r]] of signposts.entries()) {
    const x = a / 100, z = b / 100;
    (i === 0 ? direction : regulations)(o, x, z, y(x, z));
    o.posts.push(x, z, r, i === 0 ? 5.3 : 4.36);
  }
}
