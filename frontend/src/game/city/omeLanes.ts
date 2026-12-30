// The approaches to the two divider walls of 青梅街道ガード. The
// survey lines follow the road centre lines, through one pier and
// across the nose of the other. Only change the paint. The traffic
// tracks use those survey lines to line up each incoming lane.
import { KIND, LEVEL, PER, TILE, type Line, type Sheet, type Tile } from './format';
import { MARK, type Layer } from './paving';
import { omeWalks, X, Z } from './omePlan';

// Town metres. Keep off the swept path of a 10.5 m
// bus even on a turn: stop at the line before the western crossing,
// restart the tapers where there is room for the split. Both tiles
// cut the same strips out of their own triangles at the eastern joint.
const north = [
  [-940.1, 699.55, -938, 699.11, -935.6, 698.71, -933, 698.29, -925, 697.67, -907.11, 696.73, -903.09, 696.56, -899.08, 696.24],
  [-940.1, 699.55, -938, 699.96, -935.35, 700.31, -932, 700.64, -905.96, 703.27, -898.98, 704.17],
];
const south = [
  [-943.88, 714.65, -940.2, 714.45, -936, 714.61, -933, 714.95, -924, 716.24, -906, 718.72, -899, 719.75, -897.53, 720.03, -895.68, 720.41, -889.48, 721.43, -887.8, 721.18],
  [-943.88, 714.65, -941.78, 715.27, -938, 716.28, -934.16, 717.25, -926, 718.88, -906, 722.31, -901, 722.96, -898, 723.23, -895.78, 723.18, -893, 722.6, -889.48, 721.43],
];
const edges = [
  ...north, ...south,
  [-957.46, 698.16, -954.45, 698.03, -951.78, 698.08],
  [-954.32, 713.98, -951.95, 714.23, -951.25, 714.32],
  [-954.43, 714.65, -952.22, 714.56, -951.28, 714.58],
];

// The first two groups point west. The last one, across the tile
// joint, points east. Town metres at the tip, width across one arm
// in cm. Each pair of sides is ordered from lower to higher z.
const groups = [
  { sides: north, facing: -1, tips: [[-938.65, 699.54, 19], [-937.73, 699.53, 21], [-936.76, 699.52, 23]] },
  { sides: south, facing: -1, tips: [[-942.07, 714.87, 21], [-940.83, 715, 25],
    [-939.55, 715.17, 28], [-938.27, 715.37, 30], [-937.18, 715.53, 30]] },
  { sides: south, facing: 1, tips: [[-894.48, 721.77, 32], [-893.45, 721.74, 32],
    [-892.12, 721.65, 28], [-890.97, 721.56, 22]] },
];

// Cut the ends parallel to the white edge. A square-ended strip left
// one corner in the edge and the other short of it. The two arms meet
// at a mitre. Like Layer.strip, leave 2 cm for filtering on either side.
function chevrons(l: Layer, x: number) {
  for (const { sides, facing, tips } of groups) for (const [a, b, width] of tips) {
    if (a < x - 2 || a > x + TILE + 2) continue;
    const h = (width / 2 + 2) / 100 * Math.SQRT2;
    for (const [i, edge] of sides.entries()) {
      const inward = i === 0 ? 1 : -1, slope = facing * inward;
      // Intersect the arm's two boundaries with the inside of the
      // taper, inset 5 cm from the paint. Solve in town metres.
      const end = (d: number) => {
        for (let j = 0; j + 3 < edge.length; j += 2) {
          const u = edge[j], v = edge[j + 1], w = edge[j + 2];
          const m = (edge[j + 3] - v) / (w - u), z = v + 0.125 * inward * Math.hypot(1, m);
          const r = (a + d - u + slope * (z - b)) / (1 - slope * m);
          if (r >= 0 && r <= w - u) return [(u + r - x) * 100, (z + m * r - Z) * 100];
        }
        return null;
      };
      const p = end(-h), q = end(h);
      if (!p || !q) continue;
      const tx = (a - x) * 100, tz = (b - Z) * 100, k = Math.SQRT1_2 / 100;
      l.lay([tx - h * 100, tz, ...p, ...q, tx + h * 100, tz],
        [k * (slope * tz - tx), k, -slope * k, 0, 0, 0], 1 << KIND.road, MARK.white, width / 100);
    }
  }
}

// First point, last point and number of knots. Fail closed on both
// tiles if either approach is re-surveyed. Line order is immaterial.
const west = [
  [-960.69, 698.4, -899.08, 696.24, 7],
  [-896, 721.78, -958.92, 714.84, 12],
  [-896.12, 725.58, -934.16, 717.25, 4],
  [-945.01, 715.15, -959.13, 713.48, 3],
  [-960.2, 698.31, -898.98, 704.17, 8],
];
const east = [[-887.8, 721.18, -896, 721.78, 5]];

const cm = (a: number, b: number) => Math.round(100 * (a - b));
function select(t: Tile, x: number, ends: number[][]) {
  const found: Line[] = [];
  for (const [a, b, c, d, n] of ends) {
    const match = t.lines.filter(({ pts: p, on, width, level, colour }) =>
      !on && !colour && width === 15 && level === LEVEL.ground && p.length === 2 * n &&
      p[0] === cm(a, x) && p[1] === cm(b, Z) && p.at(-2) === cm(c, x) && p.at(-1) === cm(d, Z));
    if (match.length !== 1) return null;
    found.push(match[0]);
  }
  return found;
}

/** Lay the chevrons and return the corresponding line work for paintRoad. */
export function omePaint(s: Sheet, k: number, t: Tile, layer: Layer): Tile {
  if (s.i !== -2 || s.j !== 1 || (k !== PER && k !== PER + 1)) return t;
  const a = s.tiles[PER], b = s.tiles[PER + 1];
  if (!a || !b || !omeWalks(X, Z, a) || !omeWalks(X + TILE, Z, b)) return t;
  const l = select(a, X, west), r = select(b, X + TILE, east);
  if (!l || !r) return t;
  const omit = k === PER ? l : r;
  const lines = t.lines.filter((q) => !omit.includes(q));
  if (lines.length + omit.length !== t.lines.length) return t;
  const x = k === PER ? X : X + TILE;
  chevrons(layer, x);
  const width = 15;
  for (const world of edges) {
    const pts = world.map((v, i) => cm(v, i % 2 ? Z : x));
    if (pts.every((v, i) => i % 2 || v < -width) || pts.every((v, i) => i % 2 || v > TILE * 100 + width)) continue;
    lines.push({ ...omit[0], width, pts });
  }
  return { ...t, lines };
}
