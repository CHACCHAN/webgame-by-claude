// Rear elevation facing the alley. Station-side and tower-side trips use
// the same doors. Dimensions and limits of the survey in halc-north.md.
import { MAT as M, edge, panel } from './halcParts';
import { HALC_CORNER, halcPavement } from './halcPlan';
import type { Face, HouseOut } from './houses';
import { paint, STUFF } from './mesh';
import { bar } from './shapes';
import type { Plane } from './shops';
import type { Assembly } from './tochoStone';

const zinc = paint('#a9afaf', STUFF.metal), dark = paint('#202c33', STUFF.paint);
const steel = paint('#637173', STUFF.metal), cream = paint('#dfd9ca', STUFF.paint);
const light = paint('#dce8da', STUFF.board, .37), go = paint('#49a881', STUFF.board, .43);
const warning = paint('#dda43d', STUFF.paint);

// The two paths at 20.586 and 21.588 share the double loading door.
// The last number keeps the height of its original eastern sill.
export const NORTH_ENTRIES: readonly (readonly [u: number, half: number, datum?: number])[] = [
  [1.572, 1.18], [8.574, 1.16], [12.578, 1.12], [21.087, 1.63, 20.586],
  [27.594, 1.17], [33.6, 1.18], [37.602, 1.02], [40.604, 1.16],
  [46.611, 1.09], [50.614, 1.14], [58.624, 1.13],
];
export const NORTH_BACK = 1.17;
const split = 33.82024;

// Raised returns visible in the 41 m slice. The shell follows the
// existing collision wall, the depth is relative to the observed face.
const returns = [
  [6.232, 41.826, .56], [13.176, 41.819, .68], [20.009, 41.795, .65],
  [26.961, 41.772, .67], [33.871, 41.812, .61], [40.776, 41.603, .71],
  [47.624, 41.598, .53], [53.601, 41.642, .59], [59.56, 41.682, .66],
];

function courses(a: Assembly, f: Plane) {
  const s = a.out.solids, low = a.out.low;
  for (const [left, right, y] of [[0, 6.56, 41.126], [6.56, split, 40.897], [split, f.L, 40.948]]) {
    f.box(s, left, right, y - .182, y, 0, .185, M.sill, 59);
    if (a.near) f.box(s, left, right, y, y + .041, -.015, .215, zinc, 59);
  }
  for (const [u, h, d] of returns) {
    f.box(s, u - .278, u + .278, h - .686, h - .057, -.006, d - .058, cream, 59);
    f.box(s, u - .341, u + .341, h - .057, h, -.016, d, zinc, 59);
    if (!a.near) continue;
    panel(low, f, u - .159, u + .159, h - .574, h - .166, d - .041, M.frame);
    for (let i = 0; i < 5; i++) {
      const y = h - .546 + i * .078;
      f.box(low, u - .176, u + .176, y, y + .035, d - .048, d + .018, M.edge, 59);
    }
  }
  // The lower roof keeps the height of the mapped slab. Its outside
  // flashing runs half a metre below it at the measured 56 m level.
  f.box(s, split, f.L, 55.942, 56.013, -.018, .136, zinc);
  f.box(s, split, f.L, 56.396, 56.525, -.14, .058, M.sill);
  f.box(s, 0, split, 69.667, 69.751, -.018, .122, zinc);
  if (!a.near) return;
  // Thin joints in the long unpierced panels. Stop at the drip edge.
  for (const [u] of returns)
    panel(s, f, u - .019, u + .019, 41.91, u < split ? 69.37 : 55.939, .013, M.joint);
}

function lights(a: Assembly, f: Plane) {
  const s = a.out.solids;
  const sash = (l: number, r: number, y: number, h: number, n = 1) => {
    a.pane(f, l, r, y, y + h, n, 820 + Math.round(y * 3 + l * 21), .041, '#39454b');
    f.box(s, l - .078, r + .078, y - .091, y, -.012, .185, M.sill, 59);
    if (!a.near) return;
    f.box(s, l - .028, r + .028, y + h, y + h + .055, 0, .119, M.frame, 59);
    for (let i = 0; i <= n; i++) {
      const u = l + i * (r - l) / n;
      f.box(s, u - .024, u + .024, y, y + h, 0, .097, zinc, 11);
    }
  };
  for (const y of [45.665, 49.129, 52.603]) {
    sash(44.15, 47.09, y, 1.59, 3);
    sash(48.207, 53.188, y, 1.59, 5);
    sash(54.18, 55.229, y, 1.59);
  }
  for (const y of [46.38, 49.87, 53.375]) sash(37.32, 40.163, y, 1.55, 3);
  for (const y of [46.24, 49.743, 53.148, 56.672, 60.133, 63.598, 67.112])
    sash(24.77, 26.271, y, 1.46, 2);
  for (const y of [50.428, 59.38, 62.864]) sash(13.548, 15.689, y, 1.398, 2);
  sash(.16, 5.943, 48.808, .93, 5);
  sash(.16, 6.352, 66.443, 1.586, 6);
}

function serviceHeight(half: number) {
  return half > 1.4 ? 2.915 : 2.512;
}

const first = NORTH_ENTRIES[0];
export const cornerHead = halcPavement(10, first[0]) + serviceHeight(first[1]);

// A short splay between the end post of the east shop and the inset
// first jamb. Close it below the overhanging wall and down to grade.
// A pedestrian turning into the alley cuts across the old post here.
function corner(o: HouseOut, north: Plane, east: Plane) {
  const s = o.solids, left = first[0] - first[1], t = east.L - HALC_CORNER.east;
  const d = HALC_CORNER.north, top = cornerHead;
  const a = east.p(t, top, 0), b = north.p(left, top, d);
  s.quad(east.p(t, 35, 0), north.p(left, 35, d), b, a, M.sill);
  s.quad(a, b, north.p(left, top, 0), north.p(0, top, 0), M.joint);
  // Match the apron and the floor of the recess at the two ends.
  const y = halcPavement(10, first[0]) - .024;
  s.quad(east.p(t, halcPavement(11, t) + .023, 0), north.p(0, 36.323, 0),
    north.p(left, y, 0), north.p(left, y, d), M.sill);
}

// A short service vestibule. People fade out in the first .40 m.
// Keep the back, its two leaves and the push bars behind the last
// stride. Park the open grille well above heads. No transparent wall.
function portal(a: Assembly, f: Plane, u: number, half: number, y: number) {
  const { solids: s, low } = a.out, left = u - half, right = u + half, d = -NORTH_BACK;
  const wide = half > 1.4, top = y + serviceHeight(half);
  const recess = u === first[0] ? HALC_CORNER.north : 0;
  f.box(s, left - .13, right + .13, top - .02, top + .219, 0, .596, steel, 59);
  f.box(s, left - .16, right + .16, top + .219, top + .28, -.01, .665, zinc, 59);
  if (!a.near) {
    panel(s, f, left, right, y - .09, top, .034, dark);
    return;
  }
  for (const [x, p, q, dir] of [[left, .04 + recess, d, -1], [right, d, .04, 1]]) {
    s.quad(f.p(x, y - .19, p), f.p(x, y - .19, q), f.p(x, top, q), f.p(x, top, p), M.joint);
    // (20 mm into the opening, before the reveal)
    const v = x + .035 * dir, inset = dir < 0 ? recess : 0;
    f.box(s, v - .055, v + .055, y - .08, top, inset - (inset ? .18 : .022), inset + .056, zinc, inset ? 63 : 59);
    panel(low, f, v - .04, v + .04, y + .078, y + .743, inset + .071, steel);
    if (wide) for (let i = 0; i < 4; i++)
      panel(low, f, v - .045, v + .045, y + .155 + .151 * i, y + .229 + .151 * i, .081, warning);
  }
  const floor = y - .024, lip = y + .021;
  s.quad(f.p(left, floor, .026), f.p(right, floor, .026), f.p(right, floor, d), f.p(left, floor, d), M.joint);
  s.quad(f.p(left, lip, .215), f.p(right, lip, .215), f.p(right, floor, .026), f.p(left, floor, .026), M.sill);
  f.box(s, left, right, y - .125, lip, .215, .267, zinc, 59);
  s.quad(f.p(left, top, d), f.p(right, top, d), f.p(right, top, .04), f.p(left, top, .04), M.sill);
  panel(s, f, left, right, y - .19, top, d, dark);
  const w = wide ? 1.247 : .864, centre = wide ? u : u + .068;
  for (const side of [-1, 1]) {
    const x = centre + side * w / 2, pivot = centre + side * .128;
    panel(s, f, x - w / 2 + .012, x + w / 2 - .012, floor, y + 2.129, d + .031, steel);
    panel(low, f, x - w / 2 + .021, x + w / 2 - .021, floor, y + .219, d + .056, zinc);
    panel(low, f, x - .181, x + .181, y + 1.252, y + 1.859, d + .055, zinc);
    panel(low, f, x - .16, x + .16, y + 1.274, y + 1.837, d + .066, dark);
    f.box(low, pivot - .019, pivot + .019, y + .829, y + 1.127, d + .06, d + .116, M.sill, 59);
  }
  // A shielded strip under the outer hood and the way out over the
  // inner doors. These are surfaces on the existing, batched material.
  f.box(low, u - .47, u + .47, top - .061, top - .015, .139, .332, light, 63);
  f.box(low, u - .277, u + .277, y + 2.181, y + 2.382, d + .007, d + .154, M.sill, 59);
  panel(low, f, u - .236, u + .236, y + 2.207, y + 2.356, d + .17, go);
  panel(low, f, u - .091, u + .129, y + 2.253, y + 2.288, d + .18, light);
  low.tri(f.p(u - .175, y + 2.27, d + .18), f.p(u - .092, y + 2.21, d + .18), f.p(u - .092, y + 2.33, d + .18), light);
  if (wide) {
    for (let row = 0; row < 6; row++)
      f.box(low, left, right, top - .357 + row * .06, top - .305 + row * .06, -.167, -.106, M.edge, 59);
  } else {
    f.box(low, left - .129, left - .019, y + 1.093, y + 1.33, recess + .051, recess + .084, M.frame, 63);
    panel(low, f, left - .109, left - .04, y + 1.248, y + 1.292, recess + .096, go);
  }
}

// The upper wall turns back at the step. The taller and shorter
// building outlines there deviate by less than 5 mm at street level.
export function serviceFront(a: Assembly, p: number[], face: Face) {
  const f = edge(p, 10), walls = a.out.walls;
  const wall = (l: number, r: number, lo: number, hi: number) =>
    walls.panel([f.p(l, lo, 0), f.p(r, lo, 0), f.p(r, hi, 0), f.p(l, hi, 0)],
      l, lo - 35, r, hi - 35, f.L, 34.4, face);
  // Above the loading dock is the break in the two roof heights.
  // One of the less frequent destinations lies right below that break.
  wall(0, split, 56.5, 69.4);
  if (a.near) corner(a.out, f, edge(p, 11));
  let prev = 0;
  for (const [u, half, datum = u] of NORTH_ENTRIES) {
    const y = halcPavement(10, datum), top = y + serviceHeight(half);
    if (a.near) {
      wall(prev, u - half, prev === 0 ? top : 35, 56.5);
      wall(u - half, u + half, 35, y - .19);
      wall(u - half, u + half, top, 56.5);
      prev = u + half;
    }
    portal(a, f, u, half, y);
  }
  wall(prev, f.L, 35, 56.5);
  courses(a, f);
  lights(a, f);
}

// The retained flights meet each floor on a 35 cm plate, unsuitable
// for the turn through a door. Continue that plate towards the street,
// keeping both flights, their supports and the collision stop intact.
// Coordinates and levels come directly from the flight generator.
export function escapeLanding(o: HouseOut, f: Plane, stair: number, y: number) {
  const s = o.solids, low = o.low, r = stair - .35, l = r - 1.152;
  f.box(s, l, r, y - .114, y, .012, 2.02, steel, 63);
  f.box(s, l + .067, r - .073, y, y + 2.143, -.012, .081, M.frame, 59);
  panel(s, f, l + .112, r - .119, y + .024, y + 2.087, .098, zinc);
  panel(low, f, l + .293, r - .346, y + 1.167, y + 1.874, .11, dark);
  f.box(low, r - .38, r - .199, y + .975, y + 1.022, .098, .18, steel);
  f.box(low, l + .247, r - .26, y + 2.215, y + 2.312, 0, .261, M.frame, 59);
  f.box(low, l + .29, r - .31, y + 2.207, y + 2.214, .086, .226, light, 63);
  for (const d of [.22, 1.086, 1.985]) {
    f.box(low, l, l + .039, y, y + 1.087, d - .02, d + .02, steel, 59);
    if (d > 1.9) continue;
    bar(low, f.p(l + .023, y + .061, d), f.p(l + .023, y + 1.054, d + .855), .018, .018, 4, steel);
  }
  for (const h of [.534, 1.064]) {
    f.box(low, l, l + .041, y + h, y + h + .04, .126, 2.004, zinc, 63);
    f.box(low, l + .041, r, y + h, y + h + .04, 1.963, 2.004, zinc, 63);
  }
  for (const u of [l + .115, r - .168])
    bar(low, f.p(u, y - .102, 1.527), f.p(u, y - .696, .013), .047, .047, 4, steel);
}
