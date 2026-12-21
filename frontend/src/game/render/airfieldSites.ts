import { EDWARDS_FIELD, edwardsFrame, edwardsHeight } from '../track/courseDesign';
import { rng } from '../util/math';

// All distances in the 04R survey frame. Share the frontage, the pavement
// and the position of the lamps. A mast in front of an open hangar blocked
// the route to its door, even with nothing parked there.
const { a0, a1, b1 } = EDWARDS_FIELD.apron;
export const hangar = { width: 96, depth: 62, height: 19, front: b1 + 8, bayDepth: 31 };
export const sunshade = { bays: 3, pitch: 66, offset: 79, width: 26.4, span: 12.2, ridge: 9.38 };
export const operations = { a: a0 + 395, b: b1 + 112 };
export const research = [
  { a: 4360, b: 340, w: 114 },
  { a: 4490, b: 440, w: 88 },
  { a: 4240, b: 420, w: 66 },
];

const random = rng(412);
export const flightLine = Array.from({ length: 6 }, (_, i) => ({
  a: a0 + 82 + i * 125, tone: 0.48 + random() * 0.06, open: i === 1 || i === 4,
}));
// On the outside bays use the outer jamb only. The two driveways each have
// a mast on one side and the work lights on the first three shelters also
// reach the near one. Keep to ten poles and four lights per grid cell.
export const apronMasts = flightLine.flatMap(({ a }, i) =>
  i === 0 ? [a - 45] : i === flightLine.length - 1 ? [a + 45] : [a - 45, a + 45]);
export const workshops = Array.from({ length: 10 }, (_, i) => {
  const w = 32 + random() * 38, d = 18 + random() * 18, h = 6.5 + random() * 7;
  const a = a0 - 40 + i * 92 + random() * 20, b = b1 + 165 + random() * 90;
  if (Math.abs(a - operations.a) < 55) return null;
  return { w, d, h, a, b, tone: 0.42 + random() * 0.12 };
}).filter(site => site !== null);

/** Only open spans need to stop the rain under the roof. The near rain
 * takes quads whose centres are within 67 m. Keep each half-diagonal
 * below 14 m so a 70 m rain box and the 3 m re-pick margin fit. */
export function fieldCovers(lane: number) {
  const covers: number[] = [];
  const { at } = edwardsFrame();
  function cover(a: number, b: number, width: number, depth: number, height: number) {
    const n = Math.ceil(width / 19), m = Math.ceil(depth / 19);
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      const u = a + width * (i / n - 0.5), v = u + width / n;
      const x = b + depth * (j / m - 0.5), y = x + depth / m;
      covers.push(...at(u, x), ...at(v, x), ...at(v, y), ...at(u, y), edwardsHeight(a) + height);
    }
  }
  for (const { a, open } of flightLine) {
    if (open) cover(a, hangar.front + hangar.bayDepth / 2, hangar.width - 16, hangar.bayDepth, hangar.height);
  }
  for (let i = 0; i < sunshade.bays; i++) {
    cover(a0 + (i + 0.5) * sunshade.pitch, lane + sunshade.offset, sunshade.width, sunshade.span * 2, sunshade.ridge);
  }
  return new Float32Array(covers);
}

// Disjoint rectangles on a common grade. Leave the middle aisle for the
// flagstaff. Go around the back of the flight line on two service drives.
type Paving = { from: number; to: number; near: number; far: number; asphalt: boolean; covered?: boolean; radius?: number };
const concrete = (from: number, to: number, near: number, far: number): Paving => ({ from, to, near, far, asphalt: false });
const road = (from: number, to: number, near: number, far: number): Paving => ({ from, to, near, far, asphalt: true });
const throat = hangar.front + 16, cross = b1 + 84;
const lane = cross + 10;
const branch = (a: number) => ({ ...road(a - 5, a + 5, throat, cross), radius: 7 });
const ops = operations.a;

// Run the same floor into both open bays, without overlapping the outside
// surface or carrying a rain sheen all the way to the back of the hall.
function forecourt() {
  const parts: Paving[] = [];
  let cursor = a0;
  for (const { a, open } of flightLine) {
    if (!open) continue;
    parts.push(concrete(cursor, a - 41, b1, throat));
    parts.push({ ...concrete(a - 41, a + 41, b1, hangar.front + hangar.bayDepth + 1), covered: true });
    cursor = a + 41;
  }
  return [...parts, concrete(cursor, a1, b1, throat)];
}

export const serviceAreas: Paving[] = [
  ...forecourt(),
  ...flightLine.map(({ a }) => concrete(a - 37, a + 37, hangar.front + hangar.depth - 1, cross)),
  branch((flightLine[0].a + flightLine[1].a) / 2),
  branch((flightLine[4].a + flightLine[5].a) / 2),
  road(1870, 2780, cross, lane),
  concrete(ops - 26, ops + 26, lane, operations.b + 31),
  ...workshops.flatMap(({ a, b, w, d }) => {
    const yard = b - d / 2 - 11;
    return [{ ...road(a - 4, a + 4, lane, yard), radius: 6 }, concrete(a - w / 2 - 1, a + w / 2 + 1, yard, b + d / 2 + 1)];
  }),
  // The road follows the clear ground outside the band of creosote.
  road(2780, 2790, 584, lane),
  road(2790, 4162, 584, 594),
  road(4162, 4172, 252, 594),
  road(4172, 4195, 252, 262),
  // The research ramp has a common turning area and two deeper doorways.
  concrete(4195, 4540, 220, 320),
  concrete(4195, 4290, 320, research[2].b - 22),
  concrete(4440, 4540, 320, research[1].b - 22),
];

/** Leave the terrain just under the bevels of the service roads and aprons.
 * Most vertices of the survey are kilometres outside these two strips. */
export function underServiceArea(a: number, b: number, pad: number) {
  if (a < 1860 - pad || a > 4540 + pad || b < 220 - pad || b > 1050 + pad) return false;
  if (a < 4162 - pad && b < 584 - pad) return false;
  if (a > 2790 + pad && a < 4162 - pad) return b <= 594 + pad;
  for (const q of serviceAreas) {
    const side = pad + (q.radius ?? 0);
    if (a >= q.from - side && a <= q.to + side && b >= q.near - pad && b <= q.far + pad) return true;
  }
  return false;
}
