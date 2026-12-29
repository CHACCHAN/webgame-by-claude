// The approaches to the two divider walls of 青梅街道ガード. The
// survey lines follow the road centre lines, through one pier and
// across the nose of the other. Only change the paint. The traffic
// tracks use those survey lines to line up each incoming lane.
import { LEVEL, PER, TILE, type Line, type Sheet, type Tile } from './format';
import { omeWalks, X, Z } from './omePlan';

// Width in cm, then town metres. Keep off the swept path of a 10.5 m
// bus even on a turn: stop at the line before the western crossing,
// restart the tapers where there is room for the split. Both tiles
// cut the same strips out of their own triangles at the eastern joint.
const edges = [
  [15, -957.46, 698.16, -954.45, 698.03, -951.78, 698.08],
  [15, -940.1, 699.55, -938, 699.11, -935.6, 698.71, -933, 698.29, -925, 697.67, -907.11, 696.73, -903.09, 696.56, -899.08, 696.24],
  [15, -940.1, 699.55, -938, 699.96, -935.35, 700.31, -932, 700.64, -905.96, 703.27, -898.98, 704.17],
  [15, -943.88, 714.65, -940.2, 714.45, -936, 714.61, -933, 714.95, -924, 716.24, -906, 718.72, -899, 719.75, -897.53, 720.03, -895.68, 720.41, -889.48, 721.43, -887.8, 721.18],
  [15, -943.88, 714.65, -941.78, 715.27, -938, 716.28, -934.16, 717.25, -926, 718.88, -906, 722.31, -901, 722.96, -898, 723.23, -895.78, 723.18, -893, 722.6, -889.48, 721.43],
  [15, -954.32, 713.98, -951.95, 714.23, -951.25, 714.32],
  [15, -954.43, 714.65, -952.22, 714.56, -951.28, 714.58],
  // The chevrons face the approaching driver. The north divider
  // already meets the raised island to the east.
  [19, -938.37, 699.27, -938.65, 699.54, -938.37, 699.8],
  [21, -937.29, 699.06, -937.73, 699.53, -937.29, 699.99],
  [23, -936.16, 698.89, -936.76, 699.52, -936.16, 700.11],
  [21, -941.78, 714.62, -942.07, 714.87, -941.78, 715.19],
  [25, -940.35, 714.54, -940.83, 715, -940.35, 715.57],
  [28, -938.94, 714.58, -939.55, 715.17, -938.94, 715.94],
  [30, -937.53, 714.64, -938.27, 715.37, -937.53, 716.31],
  [30, -936.34, 714.68, -937.18, 715.53, -936.34, 716.61],
  [32, -895.58, 720.52, -894.48, 721.77, -895.58, 723.06],
  [32, -894.35, 720.71, -893.45, 721.74, -894.35, 722.8],
  [28, -892.78, 720.97, -892.12, 721.65, -892.78, 722.44],
  [22, -891.34, 721.21, -890.97, 721.56, -891.34, 721.96],
];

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

export function omePaint(s: Sheet, k: number, t: Tile): Tile {
  if (s.i !== -2 || s.j !== 1 || (k !== PER && k !== PER + 1)) return t;
  const a = s.tiles[PER], b = s.tiles[PER + 1];
  if (!a || !b || !omeWalks(X, Z, a) || !omeWalks(X + TILE, Z, b)) return t;
  const l = select(a, X, west), r = select(b, X + TILE, east);
  if (!l || !r) return t;
  const omit = k === PER ? l : r;
  const lines = t.lines.filter((q) => !omit.includes(q));
  if (lines.length + omit.length !== t.lines.length) return t;
  const x = k === PER ? X : X + TILE;
  for (const [width, ...world] of edges) {
    const pts = world.map((v, i) => cm(v, i % 2 ? Z : x));
    if (pts.every((v, i) => i % 2 || v < -width) || pts.every((v, i) => i % 2 || v > TILE * 100 + width)) continue;
    lines.push({ ...omit[0], width, pts });
  }
  return { ...t, lines };
}
