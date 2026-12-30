// The two hotels are a single PLATEAU complex on sheet -3_2, tile 1.
// Check the shared footprint, the main outer ribs and the south block
// together: a re-indexed roof survey needs another look at these details.
import { USE, type Building, type Sheet } from './format';
import { crownWall, keepTreeClearance } from './treeCanopy';
import { hash, paint, STUFF, type Solids } from './mesh';

// TP05. The low roof projects past the doors at the southeast corner.
// Coordinates in the host tile, centimetres. The same plan supplies the
// visible walls, the car stops, the light grid and pedestrians.
const OLD = [4299, 14402];
const SETBACK = [4161, 13711, 3422, 13858, 3561, 14550];
export const KEIO_POST = [4059, 14393, 4039, 14297, 4135, 14278, 4155, 14374];

function matches(p: number[], at: number, pattern: number[]) {
  return pattern.every((v, i) => p[at + i] === v);
}

function onPlan(b: Building) {
  return b.use === USE.hotel && b.build === 2 && b.storeys === 47 && b.base === 364 && b.height === 497 &&
    b.roofs.length === 60 && b.ring[0] === -1490 && b.ring[1] === 10759 &&
    b.roofs[57].ring[0] === -2652 && b.roofs[57].y[0] === 1663 &&
    b.roofs[22].ring[0] === 2759 && b.roofs[22].y[0] === 1288 &&
    b.roofs[42].ring[0] === -2890 && b.roofs[42].y[0] === 1728 &&
    matches(b.roofs[31].ring, 0, [1659, 1630, 1516, 1978]) &&
    matches(b.roofs[20].ring, 4, [1516, 1978, 1773, 1697]) &&
    matches(b.roofs[8].ring, 10, [3463, 10743, 3392, 10462, 3476, 10442]) &&
    matches(b.ring, 22, [1659, 1630, 1773, 1697, 3476, 10091, 3328, 10139, 3385, 10434, 3499, 10405]) && matches(b.ring, b.ring.length - 8, [-2623, 15790]) &&
    matches(b.roofs[38].ring, 0, [3561, 14550, 3554, 14514, 4245, 14363, 3476, 10442, 3499, 10405, ...OLD]) &&
    matches(b.roofs[8].ring, 0, [4245, 14363, 3554, 14514, 3355, 13523]);
}

export function isKeio(b: Building) {
  return onPlan(b) && b.ring.length === 48 && matches(b.ring, 34, SETBACK);
}

export function openKeio(s: Sheet) {
  if (s.i !== -3 || s.j !== 2) return;
  const b = s.tiles[1]?.buildings[8];
  if (!b || !onPlan(b) || b.ring.length !== 44 || !matches(b.ring, 34, OLD)) return;
  keepTreeClearance(b);
  b.ring.splice(34, 2, ...SETBACK);
  b.walls.splice(17, 0, ...[0, 1].map(() => ({ street: 0, gap: 7, set: 0 })));
}

// The old shop lottery must see the same walls in the same order.
export function oldKeio(b: Building): Building {
  return { ...b, ring: crownWall(b)!, walls: [...b.walls.slice(0, 17), ...b.walls.slice(19)] };
}

export function keioLightRoofs(b: Building) {
  if (!isKeio(b)) return b.roofs;
  const copy = b.roofs.slice();
  // Retract only the narrow rim and the inset roof behind it. Keep
  // the surveyed shell (it still casts a shadow over the doors).
  const end = [4119, 13719];
  copy[38] = { ...copy[38], ring: [...end, ...copy[38].ring.slice(6, 10), ...SETBACK.slice(0, 2)] };
  copy[8] = { ...copy[8], ring: [...end, ...SETBACK.slice(2, 4), ...copy[8].ring.slice(4)] };
  copy.push({ ring: KEIO_POST.slice(), y: copy[8].y });
  return copy;
}

// The screen on the south pavement belongs to the same hotel in
// the neighbouring tile, in front of a lower entrance to the subway.
export function keioScreen(b: Building) {
  return b.use === USE.hotel && b.build === 1 && b.base === 374 && b.height === 111 &&
    !b.roofs.length && b.ring.length === 8 &&
    matches(b.ring, 0, [3608, 2156, 3651, 2379, 2647, 2574, 2604, 2351]);
}

// Ground-level pieces in three neighbouring tiles. The storey count
// describes their parent, not the height of these annexes.
export function keioWing(b: Building) {
  if (b.use !== USE.hotel || b.build !== 2 || b.storeys !== 47 || b.town !== 46) return;
  if (b.base === 355 && b.height === 110 && b.roofs.length === 4 && b.ring.length === 36 &&
    matches(b.ring, 4, [12144, 10858, 8561, 11589, 6897, 3172, 10369, 2519])) return 'west';
  if (b.base === 403 && b.height === 58 && b.roofs.length === 7 && b.ring.length === 28 &&
    matches(b.ring, 4, [10171, 2993, 8995, 3211, 8253, -674, 9027, -817])) return 'terrace';
  if (b.base === 391 && b.height === 50 && !b.roofs.length && b.ring.length === 8 &&
    matches(b.ring, 0, [3342, 7287, 3657, 8919, 3267, 9022, 2927, 7344])) return 'east';
}

// The conspicuous pole just west of the main stair in TP04 and the
// shorter one above the north slot of the south wing in TP06.
export function keioMasts() {
  return [
    { x: -22.202, z: 108.767, y0: 203.2, y1: 213.95 },
    { x: 14.772, z: 113.117, y0: 165.7, y1: 171.44 },
  ];
}

const LIGHTS = [[57, 0, 203.2, 4], [57, 1, 203.2, 4], [32, 0, 203.2, 4], [32, 1, 203.2, 4],
                [2, 0, 165.7, 3], [2, 1, 165.7, 3], [22, 0, 165.7, 3], [22, 1, 165.7, 3]];

export function addKeioMasts(s: Solids, b: Building) {
  const red = paint('#a03c2e', STUFF.metal), white = paint('#d6d5cd', STUFF.paint);
  function light(x: number, z: number, y: number) {
    s.tube(x, z, y - .26, y - .09, .16, .124, 6, white);
    s.tube(x, z, y - .1, y + .088, .104, .093, 6, red);
  }
  for (const [i, j, h] of LIGHTS) {
    const p = b.roofs[i].ring;
    light(p[2 * j] / 100, p[2 * j + 1] / 100, h + .22);
  }
  const p = b.roofs[42].ring;
  for (const i of [0, 2]) light(p[2 * i] / 100, p[2 * i + 1] / 100, 209.45);
  for (const { x, z, y0, y1 } of keioMasts()) {
    s.tube(x, z, y0 - .03, y0 + .51, .239, .19, 6, white);
    const n = y1 - y0 > 7 ? 5 : 3;
    const radius = (j: number) => .166 - .083 * j / n;
    for (let i = 0; i < n; i++) s.tube(x, z, y0 + i * (y1 - y0) / n, y0 + (i + 1) * (y1 - y0) / n,
      radius(i), radius(i + 1), 6, i % 2 ? white : red, false);
    light(x, z, y1 + .06);
  }
}

// The two crowns differ in elevation by 37.5 m. Treating their extreme
// corners as one roof had left two lights floating above the south lift.
export function keioLamps(b: Building, out: number[], dx: number, dz: number) {
  const phase = hash(b.ring[0], b.ring[1]) * .999;
  for (const [i, j, h, n] of LIGHTS) {
    const p = b.roofs[i].ring;
    for (let k = 1; k <= n; k++) {
      if (k !== n && j) continue;
      const y = k === n ? h + .22 : 39 + (h - 39) * k / n;
      out.push(dx + p[2 * j] / 100, y, dz + p[2 * j + 1] / 100, i >= 32 && k === n ? phase : -1);
    }
  }
  for (const m of keioMasts()) out.push(dx + m.x, m.y1 + .06, dz + m.z, phase);
  for (const i of [0, 2]) {
    const r = b.roofs[42].ring;
    out.push(dx + r[2 * i] / 100, 209.45, dz + r[2 * i + 1] / 100, phase);
  }
}
