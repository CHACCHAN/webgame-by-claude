// The end of the pavement between Shinjuku-dori and the eastbound
// tunnel exit. All positions are relative to tile 11 of sheet 0_2.
import { KIND, PROP, RUN, TREE, type Tile } from './format';
import { hash, outer, paint, STUFF, type Solids, type V3 } from './mesh';
import { MARK, type Layer } from './paving';
import { STREET_TREES, type Tree } from './planting';
import { bar, disc } from './shapes';
import { destination, latin, roadPanel } from './gyoenDisplayGlyphs';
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

// Keep a low, rounded outline when the close leaves stop drawing.
// The top of the hedge stands lower than the shoots. Vary the
// shoulders independently of the stone and soften both ends.
function clippedBank(o: StreetOut, y: Height, things: number[]) {
  const g = o.tall, shrub = STREET_TREES[TREE.shrub];
  const centre: { x: number; z: number; dx: number; dz: number; base: number; top: number; r: number }[] = [];
  for (let i = 2; i < wall.length; i += 2) {
    const a = wall[i - 2] / 100, b = wall[i - 1] / 100, u = wall[i] / 100 - a, v = wall[i + 1] / 100 - b;
    const len = Math.hypot(u, v), dx = u / len, dz = v / len, n = Math.ceil(len / .58);
    const shape = (s: number) => {
      const x = a + dx * s, z = b + dz * s, f = (i - 2 + 2 * s / len) / (wall.length - 2);
      const rim = Math.min(1, i === 2 ? s : i === wall.length - 2 ? len - s : 1);
      const base = y(x, z) + 1.12 - .54 * f;
      const top = 36.73 + .22 * f + .08 * Math.sin(x * 1.6) - .49 * (1 - rim) ** 2;
      return { x, z, dx, dz, base, top, r: Math.min(1, .23 + 1.5 * rim) };
    };
    for (let k = i === 2 ? 0 : 1; k <= n; k++) centre.push(shape(len * k / n));
    if (!o.planted) continue;
    // Rows overlap, with a different pitch and phase on each tier.
    // Keep the first and last cushions near the ends of the coping.
    for (let row = 0; row < 3; row++) {
      const count = Math.ceil(len / [.88, .78, .84][row]), step = len / count;
      for (let k = 0; k < count; k++) {
        const t = (k + .25 + .48 * hash(i, k, row)) * step;
        const { x, z, base, top } = shape(t);
        const side = .21 * (hash(i, k, row + 3) - .5);
        const height = top - base, offset = (.286 * row - .012 + .048 * hash(i, k, row + 6)) * height;
        const scale = height * (.41 + .052 * hash(i, k, row + 9)) / shrub.tall;
        const girth = (.77 + .18 * hash(i, k, row + 12)) / (scale * shrub.reach);
        things.push(PROP.tree, x - dz * side, base + offset, z + dx * side, hash(i, k, row + 15) * 2 * Math.PI,
          TREE.shrub * 8 + 3, scale, girth, 0, 0);
      }
    }
  }
  for (const skin of [false, true]) {
    const col = skin ? outer(leaves) : dark;
    let prior: V3[] | undefined;
    for (const [i, { x, z, dx, dz, base, top, r }] of centre.entries()) {
      const height = top - base - (skin ? .08 : .23), edge = (skin ? .40 : .265) * r;
      const at = (u: number, h: number): V3 => [x - dz * u, base + h, z + dx * u];
      const p = [at(edge * .8, -.06), at(edge, .34 * height), at(edge * .91, height - .23),
        at(edge * .59, height - .042), at(0, height), at(-edge * .72, height - .09),
        at(-edge, height - .31), at(-edge * .92, .38 * height), at(-edge * .72, -.06)];
      const end = i === centre.length - 1;
      for (let k = 0; k < p.length; k++) {
        const j = (k + 1) % p.length;
        if (prior && j !== 0) g.quad(prior[k], p[k], p[j], prior[j], col);
        if (!prior || end) g.tri(at(0, height / 2), p[end ? j : k], p[end ? k : j], col);
      }
      prior = p;
    }
  }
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
      g.box(x, z, base - .18, upper, step + .022, .65, dx, dz, concrete);
      g.box(x, z, upper - .065, upper + .05, step - .012, .71, dx, dz, cap);
    }
  }
  clippedBank(o, y, things);
  // Hedge posts can be farther apart than the avoidance raster joins.
  // Preserve the short openings between separate pieces of railing.
  for (const { t, pts } of planting) for (let i = 2; i < pts.length; i += 2) {
    const a = pts[i - 2] / 100, b = pts[i - 1] / 100, c = pts[i] / 100, d = pts[i + 1] / 100;
    const rail = t === RUN.guard;
    stops.push(a, b, c, d, Math.min(y(a, b), y(c, d)) + (rail ? .2 : 0),
      Math.max(y(a, b), y(c, d)) + (rail ? .78 : .5));
  }
}

const fx = .9701425001453319, fz = fx / 4;
const panel = (g: Solids, x: number, z: number, h: number) => roadPanel(g, x, z, h, fx, fz);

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
      const w = path.length % 2 ? path[path.length - 1] * .00345 : .028;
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
        cx + path[k] * .014, -.267 + path[k + 1] * .021, .019, .055, blue);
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
              left + path[k] * .0125, -.455 + path[k + 1] * .013, .016, .131, clip);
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
