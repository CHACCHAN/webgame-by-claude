// 成子坂下, behind the north kerb. Keep the original run in the sheet:
// changing the walk used to lay out the neighbourhood reassigns trips.
// The close model, vehicles and walkers avoiding them use the same posts.
// Survey and the checks of both sets of walks: docs/realism/naruko-bed.md.
import { LEVEL, PROP, RUN, TREE, type Run } from './format';
import { guardPipe } from './furniture';
import { paint, STUFF, type V3 } from './mesh';
import { STREET_TREES } from './planting';
import { addRun, type StreetOut } from './street';

const rail = [9659, 6674, 10215, 6871, 10936, 7153];
export function narukoBed(r: Run, corner: readonly [number, number]) {
  return corner[0] === -2048 && corner[1] === 384 && r.t === RUN.guard && r.level === LEVEL.ground &&
    r.p === 0 && r.pts.length === rail.length && rail.every((v, i) => r.pts[i] === v);
}

// Height over the pavement in each eighth of the bed (cm). The tile's
// kerb is half a metre further south than the step in the point cloud.
const tops = [55, 65, 61, 59, 56, 64, 66, 62];
const bed: Run = { t: RUN.hedge, level: LEVEL.ground, p: 8, pts: [10345, 6894, 10806, 7068] };
const length = Math.hypot(4.61, 1.74), u = 4.61 / length, v = 1.74 / length;
const X = (s: number, d: number) => 103.45 + u * s - v * d;
const Z = (s: number, d: number) => 68.94 + v * s + u * d;
const soil = paint('#544739', STUFF.block), stone = paint('#aaa9a2', STUFF.concrete);
const edge = [paint('#b6b5af', STUFF.stone), paint('#b0afa8', STUFF.stone)];
type Ground = (x: number, z: number) => number;

// The stones follow the grade. Return the edging across both ends and
// recess the soil so that it never shares a face with the paving.
function edging({ low }: StreetOut, y: Ground) {
  const section = (s: number) => {
    const g = y(X(s, 0), Z(s, 0));
    const p = (d: number, h: number): V3 => [X(s,d), g+h, Z(s,d)];
    return [p(.45,-.16), p(.45,.09), p(.435,.105), p(.37,.105), p(.37,.04),
      p(-.37,.04), p(-.37,.105), p(-.435,.105), p(-.45,.09), p(-.45,-.16)];
  };
  let a = section(0);
  low.quad(a[9], a[0], a[1], a[8], stone);
  low.quad(a[8], a[1], a[2], a[7], edge[0]);
  for (let i = 0; i <= 9; i++) {
    const b = section(i === 9 ? length : .08 + (length - .16) * i / 8);
    const top = edge[i % 2];
    for (const j of [0, 1, 2, 6, 7, 8])
      low.quad(a[j], b[j], b[j+1], a[j+1], j === 0 || j === 8 ? stone : top);
    if (i === 0 || i === 9) {
      low.quad(a[3], b[3], b[6], a[6], top);
      if (i === 0) low.quad(b[4], b[5], b[6], b[3], stone);
      else low.quad(a[5], a[4], a[3], a[6], stone);
    } else {
      for (const j of [3, 4, 5]) low.quad(a[j], b[j], b[j+1], a[j+1], j === 4 ? soil : stone);
    }
    a = b;
  }
  low.quad(a[0], a[9], a[8], a[1], stone);
  low.quad(a[1], a[8], a[7], a[2], edge[1]);
}

export function addNarukoBed(o: StreetOut, y: Ground, seed: number, things: number[]) {
  // Retain the first three bays at their original pitch, up to the
  // break in the run. Neither of the nearby traffic lights moves.
  const first = Math.hypot(5.56, 1.97);
  const pitch = (first + Math.hypot(7.21, 2.82)) / 7;
  guardPipe(o, Array.from({ length: 4 }, (_, i) => {
    const f = i * pitch / first, x = 96.59 + 5.56 * f, z = 66.74 + 1.97 * f;
    return [x, y(x,z), z] as const;
  }), 0);

  edging(o, y);
  // The clipped green core remains between shrubs and at a distance.
  // Here the eight colliders follow the crowns, one in each interval.
  addRun({ ...o, posts: [] }, bed, y, seed);
  const bush = STREET_TREES[TREE.shrub];
  for (let i = 0; i < tops.length; i++) {
    const s = .40 + (length - .80) * i / (tops.length - 1), x = X(s,0), z = Z(s,0);
    const scale = (tops[i] / 100 - .04) / bush.tall;
    o.posts.push(x, z, .42, .52);
    if (o.planted) things.push(PROP.tree, x, y(x,z) + .04, z, i * 2.4, TREE.shrub * 8 + 3, scale, .69 / scale, 0, 0);
  }
}
