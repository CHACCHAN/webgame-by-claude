// Tactile paving in the break between the two crossings at Gyoen-dori.
// Only a surface treatment. The street and the low tarred kerb keep
// their surveyed heights, kinds and collision triangles.
import { KIND } from './format';
import { BOLT, LACK, guardPipe } from './furniture';
import { islandAt, islandHeading, islandOutline, islandRail } from './gyoenIslandLot';
import { STUFF, paint } from './mesh';
import { WAY_LEVEL } from './mounds';
import { MARK, type Layer } from './paving';
import { disc } from './shapes';
import type { StreetOut } from './street';

const road = 1 << KIND.road, raised = 1 << KIND.tarred;
const point = (u: number, d: number) => islandAt(u, d).map((v) => 100 * v);

export function layIsland(l: Layer, pictured: boolean) {
  // Leave the 4 cm step exposed, just as the wheels find it. Pale
  // slabs inside the kerb, smaller blocks only on the low cut-through.
  l.lay(islandOutline, [-islandHeading, 0, 0, .5 / 8, 0, 0], raised, MARK.none, WAY_LEVEL, .7, KIND.tiled);
  l.strip(islandOutline, true, 0, -18, raised, MARK.kerb, 0, .95);
  const floor = [...point(-2.7, -1.7), ...point(.85, -1.7), ...islandOutline.slice(2, 4),
    ...islandOutline.slice(16, 18), ...point(.5, 1.7), ...point(-2.7, 1.7)];
  const uv = [-islandHeading, 0, 0, (pictured ? 7.5 : 3.5) / 8, 0, 0];
  l.lay(floor, uv, road, MARK.none, WAY_LEVEL, 1.1, pictured ? KIND.tiled : KIND.pavement);
  l.strip(floor, true, 0, -13, road, MARK.band, 0, 1.35);

  // Two rows of 30 cm blocks at either end. The garden side narrows
  // earlier at the turn of the kerb, beside the no-entry sign.
  const row = (u: number, d: number, w: number, len: number, mark: number) => {
    const [x, z] = point(u, d);
    l.rect(x, z, islandHeading, w, len, road, mark, 0, 1.6);
  };
  row(-.9, -1.2, 330, 60, MARK.warn);
  row(-.9, 0, 30, 180, MARK.guide);
  row(-1.2, 1.2, 270, 60, MARK.warn);

  // In both zebras the same guide continues in white between narrow
  // unpainted margins. Keep the ends inside the actual painted bars.
  for (const [a, b] of [[-15.07, -2], [2.08, 11.55]]) {
    const [x, z] = point(-.9, (a + b) / 2);
    l.rect(x, z, islandHeading, 44, (b - a) * 100, road, MARK.white, .36, .67);
  }
}

const granite = paint('#96928c', STUFF.stone);
export function railIsland(o: StreetOut, over: (x: number, z: number) => number) {
  const rise = .075;
  const [[x0, z0], , [x1, z1]] = islandRail, len = Math.hypot(x1 - x0, z1 - z0);
  const points = islandRail.map(([x, z]) => {
    const g = over(x, z);
    o.low.box(x, z, g - .05, g + rise, .22, .22, (x1 - x0) / len, (z1 - z0) / len, granite);
    return [x, g + rise, z] as const;
  });
  // guardPipe registers each span at its middle and end. Include the
  // first upright and measure the stopping height from street level.
  const start = o.posts.length;
  o.posts.push(points[0][0], points[0][2], .14, .8);
  guardPipe(o, points, 0);
  for (let i = start + 3; i < o.posts.length; i += 4) o.posts[i] += rise;
  const dx = (x1 - x0) / len, dz = (z1 - z0) / len;
  for (const [i, [x, y, z]] of points.entries()) {
    o.low.tube(x, z, y + .758, y + .778, .034, .034, o.fine ? 9 : 6, LACK.yellow, false);
    if (!o.fine) continue;
    // The exposed heads of the bolts through the twelve white sleeves.
    for (const dir of [-1, 1]) {
      if (!points[i + dir]) continue;
      const a = x + dir * dx * .055, b = z + dir * dz * .055;
      for (const [h, r] of [[.71, .033], [.496, .029], [.24, .029]]) {
        for (const s of [-1, 1]) disc(o.low, a - s * dz * r, y + h, b + s * dx * r, -s * dz, s * dx, .009, 6, BOLT);
      }
    }
  }
}
