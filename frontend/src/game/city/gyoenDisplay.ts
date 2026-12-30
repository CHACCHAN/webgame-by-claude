// Steelwork at the east end of Shinjuku Gyoen tunnel. Sizes and
// centre lines from the ward cloud, with shorter spans to keep the
// two inside legs out of the running lanes. Heights are absolute.
import { PROP, TREE } from './format';
import { roadPanel } from './gyoenDisplayGlyphs';
import type { DisplayLot } from './gyoenDisplayLot';
import { guideSigns, restrictions } from './gyoenDisplaySigns';
import { hash, outer, paint, STUFF, type V3 } from './mesh';
import { STREET_TREES } from './planting';
import { bar, disc } from './shapes';
import type { StreetOut } from './street';

type Height = (x: number, z: number) => number;
const brown = paint('#624638', STUFF.worn), iron = paint('#373839', STUFF.metal);
const soot = paint('#272421', STUFF.paint), zinc = paint('#a6a5a1', STUFF.galv);
const mid = paint('#777675', STUFF.galv), cream = paint('#d6cdbc', STUFF.paint);
const concrete = paint('#827e73', STUFF.concrete), stone = paint('#a6a397', STUFF.concrete);
const leaves = paint('#2e421d', STUFF.leaf), dark = paint('#162214', STUFF.leaf);
const glass = paint('#181b22', STUFF.glass), joint = paint('#575651', STUFF.concrete);
// Black weatherproof coating. Worn metal shows the lamp as a broad
// bright patch over both unlit banks even behind the individual hoods.
const dim = paint('#302e2e', STUFF.membrane), louvre = paint('#121419', STUFF.membrane);
const red = paint('#6a1b20', STUFF.glass), amber = paint('#895123', STUFF.glass);
const f = .9701425001453319, s = -f / 4;

function pillars(o: StreetOut, lot: DisplayLot, y: Height) {
  const tops = lot.bank ? [40.27, 38.67] : [39.55, 39.55, 39.22, 39.52, 37.42, 37.42];
  for (const [i, [x, z, r]] of lot.masts.entries()) {
    const floor = y(x, z), top = tops[i], small = r <= .06, major = r > .2;
    const col = small ? cream : major ? brown : mid, n = small ? 10 : 16;
    const a = r * .87, b = r * (major ? .73 : .68);
    const g = o.tall;
    g.tube(x, z, floor - .08, top, a, b, n, col);
    g.tube(x, z, top - .032, top + .008, b + .008, b + .008, n, small ? zinc : iron);
    g.tube(x, z, floor - .12, floor + .122, r, r, n, concrete);
    g.tube(x, z, floor + .117, floor + .158, r, r, n, mid);
    o.posts.push(x, z, r, top - floor);
    if (!small) {
      const foot = lot.bank ? 36.4 : floor;
      g.tube(x, z, foot + .65, foot + .71, a + .008, a + .008, n, iron);
      if (o.fine) {
        const w = r * (lot.bank ? .75 : .84);
        roadPanel(o.low, x, z, foot + .93, f, s).box(0, 0, w, w * .7, .36, .026, cream);
        for (const h of [-.09, .09])
          disc(o.low, x + f * (w + .014), foot + .93 + h, z + s * (w + .014), f, s, .008, 6, mid);
      }
    }
  }
}

// Two girders. The one under the direction plates is much heavier
// than the one with the small downward-facing instruments.
function girder(o: StreetOut, lot: DisplayLot, thin: boolean) {
  const g = o.tall, n = thin ? 12 : 16, col = thin ? mid : iron;
  const [[x, z], [X, Z]] = lot.masts.slice(thin ? 2 : 0);
  const length = Math.hypot(X - x, Z - z), u = (X - x) / length, v = (Z - z) / length;
  const y = (t: number) => thin ? 38.59 + .32 * t / length : 39.085;
  const r = thin ? .063 : .148;
  const p = (t: number, h = 0, w = 0): V3 => [x + t * u - w * v, y(t) + h, z + t * v + w * u];
  bar(g, p(0), p(length), r, r, n, col);
  for (const i of [0, 1]) {
    const d = i ? -1 : 1, t = length * i;
    const [a, h, b] = p(t);
    const ring = thin ? .116 : .195;
    g.tube(a, b, h - ring, h + ring, ring, ring, n, col);
    if (thin) {
      // Parallel braces on both sides of the slim tube.
      for (const w of [-.053, .053]) {
        bar(g, p(t, -.78, w), p(t + d * 2.42, 0, w), .022, .021, 8, mid);
        bar(g, p(t, .34, w), p(t + d * 1.19, 0, w), .022, .021, 8, mid);
      }
      g.tube(a, b, h - .837, h - .73, ring, ring, n, iron);
    }
    for (const m of thin ? [.26, 2.41] : [.33, .46, 5.91]) {
      const q = t + d * m;
      bar(g, p(q - .027), p(q + .027), r + .018, r + .018, n, brown);
      for (const side of [-1, 1]) disc(g, ...p(q + side * .027), u * side, v * side, r + .018, g.sides(n), brown);
    }
  }
  if (thin) for (const t of [4.86, 10.46]) {
    const [a, h, b] = p(t);
    const gear = roadPanel(g, a, b, h, v, -u);
    gear.box(0, -.075, 0, .186, .15, .17, iron);
    gear.box(0, -.171, -.03, .395, .124, .37, soot);
    gear.box(0, -.255, -.03, .304, .062, .28, mid);
    gear.box(0, -.29, -.03, .266, .012, .244, glass);
    if (o.fine) for (const w of [-1, 1]) {
      bar(g, p(t + w * .145, -.145), p(t + w * .27, 0), .013, .013, 6, iron);
    }
  }
}

// The variable board is dark in the reference. The two lenses are
// coloured glass, not additional active traffic lights. The back has
// two cabinet doors and a railed catwalk for access.
function display(o: StreetOut, lot: DisplayLot) {
  const g = o.tall, [[x, z]] = lot.masts;
  const { p, rect, box } = roadPanel(g, x, z, 39.52, f, s);
  const u = 1.89;
  for (const v of [-.608, .558]) {
    box(1.863, v, 0, 3.754, .138, .15, brown);
    g.tube(x, z, 39.415 + v, 39.625 + v, .195, .195, 16, iron);
    box(.49, v, .017, .15, .195, .24, iron);
    box(3.25, v, .017, .15, .195, .24, iron);
    // The two short crosspieces carry the cabinet over the edge.
    for (const end of [-1, 1]) box(u + end * 1.05, v, .2, .097, .098, .405, iron);
  }
  box(u, .03, .557, 2.42, 1.27, .51, iron);
  box(u, .674, .555, 2.475, .049, .62, mid);
  box(u, .025, .829, 2.377, 1.219, .051, soot);
  rect(u - 1.157, -.549, u + 1.157, .604, .856, louvre);
  for (const side of [-1, 1]) {
    const a = u + side * .93;
    bar(g, p(a, .302, .827), p(a, .302, .916), .199, .18, 16, soot);
    disc(g, ...p(a, .302, .916), f, s, .178, g.sides(16), iron);
    disc(g, ...p(a, .302, .919), f, s, .154, g.sides(16), side < 0 ? amber : red);
    box(u + side * .596, .022, .286, 1.154, 1.052, .046, mid);
    box(u + side * .596, .022, .257, 1.065, .972, .026, brown);
    box(u + side * .071, .046, .227, .04, .17, .04, zinc);
  }
  // Matt louvers in front of the inactive rectangular banks. A
  // continuous pane reflected the nearest lamp as a single white spot.
  for (const v of [-.274, .262]) for (let i = 0; i < 6; i++) {
    if (v > 0 && (i === 0 || i === 5)) continue;
    const x0 = u - 1.096 + .371 * i;
    rect(x0, v - .215, x0 + .337, v + .215, .86, dim);
    for (let k = 0; k < 7; k++) {
      const y = v - .2 + k * .061;
      rect(x0 + .012, y, x0 + .325, y + .032, .865, louvre);
    }
  }
  if (o.fine) {
    const lip = roadPanel(o.low, x, z, 39.52, f, s);
    for (const v of [-.274, .262]) for (let k = 0; k < 7; k++)
      lip.box(u, v - .167 + k * .061, .868, v < 0 ? 2.183 : 1.441, .009, .022, louvre);
  }
  for (const a of [.09, 1.807, 3.58]) {
    box(a, -.69, -.153, .065, .095, 1.88, iron);
    box(a, -.252, -1.005, .037, .906, .037, brown);
  }
  for (const d of [-1.022, -.03, .792]) box(1.84, -.708, d, 3.65, .098, .06, brown);
  for (const h of [-.207, .211]) {
    box(1.84, h, -1.005, 3.58, .041, .041, brown);
    for (const a of [.09, 3.58]) box(a, h, -.5, .041, .041, 1.027, brown);
  }
  const steps = o.fine ? 22 : 11;
  for (let i = 0; i < steps; i++) box(1.84, -.63, -1.04 + 1.88 * (i + .5) / steps, 3.64, .04, 1.23 / steps, mid);
  if (o.fine) for (const a of [.49, 3.25]) for (const h of [-.608, .558]) for (const q of [-.039, .039])
    disc(g, ...p(a, h + q, .139), f, s, .018, 8, zinc);
}

// A low, stepped retaining wall under the service platform. The
// clipped bank sits on the higher, rear half of the lip. Set its
// separate shrubs back from the small sign and the drainage edge.
function plantedBase(o: StreetOut, bank: NonNullable<DisplayLot['bank']>, y: Height, stops: number[], things: number[]) {
  const [x, z, a, b, r] = bank, len = Math.hypot(a - x, b - z);
  const dx = (a - x) / len, dz = (b - z) / len, g = o.tall;
  const pos = (u: number, v: number) => [x + dx * u - dz * v, z + dz * u + dx * v] as const;
  const ends = [pos(0, -r), pos(len, -r), pos(len, r), pos(0, r)];
  for (const [i, [p, q]] of ends.entries()) {
    const [m, n] = ends[(i + 1) % 4];
    stops.push(p, q, m, n, Math.min(y(p, q), y(m, n)) - .09, 36.25);
  }
  const top = (u: number) => 34.64 - .15 * u / len;
  for (let i = 0; i < 6; i++) {
    const step = len / 6, u = (i + .5) * step, [a, b] = pos(u, 0);
    const [m, n] = pos(u, .185), floor = y(a, b), base = top(u) - .918;
    g.box(a, b, floor - .18, base - .06, step + .008, 2 * r - .124, dx, dz, concrete);
    g.box(a, b, floor - .06, floor + .077, step, 2 * r - .103, dx, dz, joint);
    g.box(a, b, base - .122, base, step - .009, 2 * r, dx, dz, stone);
    g.box(m, n, base - .028, top(u) - .057, step, .845, dx, dz, concrete);
    g.box(m, n, top(u) - .102, top(u), step - .009, .918, dx, dz, stone);
    if (o.fine) for (const side of [-1, 1]) {
      const q = roadPanel(o.low, a, b, floor, -dz * side, dx * side);
      q.box(0, .218, r - .064, .136, .122, .02, stone);
      disc(o.low, ...q.p(0, .218, r - .051), -dz * side, dx * side, .045, 10, joint);
    }
  }
  const shrub = STREET_TREES[TREE.shrub];
  for (let i = 0; i < 13; i++) {
    const u = (i + .5) * len / 13;
    const [a, b] = pos(u, .146 + .04 * hash(i, 25));
    // The lower row reaches the first cluster of cloud returns at
    // 34.5–34.6 m. Keep the tall shoots behind it, clear of the signs.
    const [m, n] = pos(u, -.424);
    const shoulder = top(u) - .102 + .147 * hash(i, 26);
    g.box(m, n, top(u) - .96, shoulder - .138, .565, .339, dx, dz, dark);
    g.box(m, n, top(u) - .934, shoulder - .061, .578, .426, dx, dz, outer(leaves));
    if (o.planted) {
      const scale = (shoulder - top(u) + 1) / shrub.tall;
      things.push(PROP.tree, m, top(u) - .96, n, 6.28 * hash(i, 33), TREE.shrub * 8 + 3,
        scale, .31 / (shrub.reach * scale), 0, 0);
    }
    // The near end of the hedge lies directly in front of the lowest
    // plate as the road curves. Cut both the core and the outer shoots
    // down there. Keep the taller crown behind the instrument cabinet.
    const clip = Math.min(1, Math.max(0, (u - 1.85) / 1.6));
    const h = 36.095 + .19 * hash(i, 24) - .865 * clip - (i === 0 || i === 12 ? .15 : 0);
    const crown = h - top(u);
    g.box(a, b, top(u) - .05, h - .31, .58, .62, dx, dz, dark);
    g.box(a, b, top(u) - .018, h - (o.planted ? .185 : .04), .565, .82 + .048 * hash(i, 11), dx, dz, outer(leaves));
    if (o.planted) for (let j = 0; j < 3; j++) {
      const [m, n] = pos(u + .136 * (hash(i, j, 2) - .5), .133 + .12 * (hash(i, j, 4) - .5));
      const rise = crown * (.48 + .085 * hash(i, j, 7));
      const scale = rise / shrub.tall;
      const girth = (.48 + .06 * hash(i, j, 8)) / (shrub.reach * scale);
      things.push(PROP.tree, m, top(u) + j * (crown - rise) / 2, n, 6.28 * hash(i, j, 9), TREE.shrub * 8 + 3, scale, girth, 0, 0);
    }
  }
}

export function addGyoenDisplay(o: StreetOut, lot: DisplayLot, y: Height, stops: number[], things: number[]) {
  pillars(o, lot, y);
  restrictions(o, lot);
  if (lot.bank) {
    plantedBase(o, lot.bank, y, stops, things);
    display(o, lot);
  } else {
    guideSigns(o.tall);
    girder(o, lot, false);
    girder(o, lot, true);
  }
}
