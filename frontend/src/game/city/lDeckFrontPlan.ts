// HALC faces the bus loop and spans two adjoining sheets. The start
// of u is the corner of its long straight wall. v runs towards the kerb.
// Each part has local coordinates in the tile that owns its geometry.
import { PROP, TILE, type Tile } from './format';
import { END, HALF, LANDING, axis, deckFeet, stepsAt, top, type Edge, type Steps } from './lDeckPlan';
import type { Tree } from './planting';
import type { V3 } from './mesh';

export function hasHalcWalk(x: number, z: number, tile: Tile) {
  return x === -1024 && z === 768 &&
    tile.props.some(p => p.t === PROP.tree && p.x === 738 && p.z === 9347 && p.p === 22 && p.a === 22) &&
    tile.props.some(p => p.t === PROP.lamp && p.x === 82 && p.z === 9293 && p.a === 248 && p.p === 0);
}

const line = (offset: number) => axis(101.54 - offset, 77.38, 61.08, 11.63);
export const SIDE = line(0), NEXT = line(TILE);
const START = 24.76, DEPTH = 6.38;
const [x, , z] = NEXT.p(START, DEPTH, 0);
export const SOUTH: Steps = {
  line: axis(x, z, NEXT.dx, NEXT.dz), half: 2, solid: 8.34, top: LANDING,
  arrival: 39.6 - START,
  // One intermediate landing, u=31.90 to 33.10. The local pavement is
  // 13 cm higher than the sampled base, meeting the lower rise at 26.42.
  flights: [[1.66, 38.7, 0], [7.14, 41.81, 19], [8.34, 41.81, 0], [13.61, LANDING, 19]],
  covered: { foot: -2.48, start: 1.6, end: 12.25, roofStart: .65, roofEnd: 11.66, roofLip: 15.91, low: 2.91, high: 3.14 },
};

type Section = [V3, V3];
// Direct returns from the two sides of the crossing at its oblique
// junction. The outer rail stays inside the existing street lamps.
// The stairwell is open along its length, including under the canopy.
function sections(east: boolean): Section[] {
  const f = east ? NEXT : SIDE;
  const ends = (u: number, v: number, w: number): Section => [f.p(u, v, LANDING), f.p(u, w, LANDING)];
  // The open landing meets the facade from the western tangent to
  // the chamfer. Retain the outer outline and the stairwell.
  const seam = ends(22, 0, DEPTH - 2);
  if (!east) return [
    [top(END, -HALF), top(END, HALF)],
    ends(-5.65, .34, 6.54),
    ends(0, 0, 7.38),
    ends(7.54, 0, 7.89),
    ends(16.74, 0, 7.89),
    ends(19.68, 0, 7.63),
    seam,
  ];
  return [
    seam, ends(30.6, 0, DEPTH - 2), ends(39.6, 0, DEPTH - 2),
    ends(39.6, 0, DEPTH + 2), ends(42.28, 0, 9.2),
    ends(50.32, 0, 9.86), ends(57.84, 0, 9.22),
    ends(Math.hypot(61.08, 11.63), 0, 9.18), ends(66.62, .5, 8.32), ends(70.61, -.9, 7.17),
  ];
}
export const SIDE_WALK = sections(false), EAST_WALK = sections(true);
export const SIDE_FEET = [[-4.76, 4.84], [6.42, 5.51], [17.16, 5.32]];
export const EAST_FEET = [[25.4, 3.25], [35.84, 3.14], [44.51, 6.28], [56.12, 5.87], [66, 5.73]];

// The stems sit off centre to clear a subway entrance and a vent.
// Carry both stringers on the same transverse head, even at the wide
// east bay. Intersect the two boundaries separately at an oblique join.
export function capAt(east: boolean, u: number) {
  const walk = east ? EAST_WALK : SIDE_WALK, f = east ? NEXT : SIDE;
  const i = walk.findIndex(([a]) => f.u(a) >= u);
  const across = (k: number) => {
    const a = walk[i - 1][k], b = walk[i][k];
    return f.v(a) + (f.v(b) - f.v(a)) * (u - f.u(a)) / (f.u(b) - f.u(a));
  };
  const low = across(0), high = across(1);
  return (t: number) => f.p(u, low + t * (high - low), LANDING);
}

export function halcBodies(east: boolean, put: Edge, inside?: (p: number[]) => void, core?: Edge) {
  const { post, base } = deckFeet(put, inside, core);
  for (const [u, v] of east ? EAST_FEET : SIDE_FEET)
    post(east ? NEXT : SIDE, u, v, LANDING - 1.05);
  if (east) base(SOUTH);
}

function within(p: V3, a: V3, b: V3) {
  return (b[0] - a[0]) * (p[2] - a[2]) >= (b[2] - a[2]) * (p[0] - a[0]) - 1e-7;
}

export function halcAt(x: number, z: number) {
  // The side and the landing extend a little past their tile. Select
  // the actual footprint, even in the last cells of the other sheet.
  const a: V3 = [x, 0, z], b: V3 = [x - TILE, 0, z];
  const roof = stepsAt(SOUTH, b);
  if (roof) return roof;
  for (const walk of [SIDE_WALK, EAST_WALK]) {
    const p = walk === SIDE_WALK ? a : b;
    for (let i = 1; i < walk.length; i++) {
      if (walk === EAST_WALK && i === 3) continue; // opening at stair head
      const [u, v] = walk[i - 1], [s, t] = walk[i];
      if (within(p, u, s) && within(p, s, t) && within(p, t, v) && within(p, v, u)) return LANDING;
    }
  }
  return 0;
}

// The one plane tree rooted against the upper stair. Train the crown
// out over the planting strip. Keep the original root, stem collision,
// tree species and height, through the two levels of the town.
export function byStair(trees: Tree[]) {
  return trees.map(t => t.x === 7.38 && t.z === 93.47 && t.p === 22
    ? { ...t, a: 7 * Math.PI / 16, girth: t.girth * .43, lx: -NEXT.dz * .145, lz: NEXT.dx * .145 } : t);
}
