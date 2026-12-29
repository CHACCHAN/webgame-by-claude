// The two raised enclosures, their recessed roofs, and the parapet
// of the lower roof between them. Keep the survey's centimetre edges
// until opposing pairs at different elevations have been identified.
import type { Building } from './format';
import { paint, STUFF, type V3 } from './mesh';
import { bar } from './shapes';
import { head } from './sompoCores';
import { outside, side, SOMPO, sompoLamps } from './sompoPlan';
import { FINISH as C } from './sompoSkin';
import { type Assembly, slab } from './tochoStone';

// SP02 and SP03 show the suspended stages at different heights.
// Park the short one under the eastern return with its rail and
// the pair of davits that support it. Dimensions are estimates.
function cradle(a: Assembly) {
  const { eaves } = SOMPO, { point } = outside(true);
  const [x, , z] = point(0, eaves), [u, , v] = point(5.7, eaves), f = side(x, z, u, v);
  const s = a.out.solids, y = eaves - 2.04;
  f.box(s, .16, 5.54, y, y + .28, .19, 1.09, C.shade, 63);
  f.box(s, .16, 5.54, y + .24, y + .85, .93, 1.11, C.joint, 63);
  for (const i of [.49, 5.21]) {
    f.box(s, i - .26, i + .26, eaves - .77, eaves + .48, -2.75, -.51, C.seal, 63);
    bar(s, f.p(i, eaves + .45, -1.02), f.p(i, eaves + 1.63, -1), .112, .084, 6, C.joint);
    bar(s, f.p(i, eaves + .45, -2.21), f.p(i, eaves + 1.66, -1), .087, .07, 5, C.joint);
    f.box(s, i - .116, i + .116, eaves + 1.53, eaves + 1.74, -1.23, .79, C.joint, 63);
    const cable = f.p(i, 0, .73);
    s.tube(cable[0], cable[2], y + .23, eaves + 1.6, .027, .027, 4, C.shade, false);
  }
  if (!a.near) return;
  for (let i = 0; i <= 5; i++) {
    const t = .21 + i * 1.055;
    f.box(s, t - .029, t + .029, y + .83, y + 1.34, .99, 1.052, C.back);
  }
  f.box(s, .16, 5.54, y + 1.29, y + 1.36, .98, 1.06, C.back, 63);
}

export function rooftop(a: Assembly, b: Building) {
  const { eaves } = SOMPO;
  const edges = new Map<string, number>();
  const key = (x: number, z: number, u: number, v: number) => [x, z, u, v].join(',');
  const sides = [];
  for (const [id, { ring, y }] of b.roofs.entries()) {
    if (y[0] < 1900) continue;
    // The short enclosure #5 shares part of #16's edge. Insert its
    // endpoints so that there is one seam and no internal flashing.
    const p = id === 16 ? [...ring.slice(0, 2), ...b.roofs[5].ring.slice(6), ...b.roofs[5].ring.slice(4, 6),
      ...ring.slice(2)] : ring;
    const top = (b.base + y[0]) / 10, points: V3[] = [];
    for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length, x = p[i], z = p[i + 1], u = p[j], v = p[j + 1];
      points.push([x / 100, top, z / 100]);
      edges.set(key(x, z, u, v), top);
      sides.push({ x, z, u, v, top, isHead: (id === 3 || id === 29) && i === 4 });
    }
    a.roof(points, top === eaves ? C.back : top === SOMPO.core ? C.white : C.roof);
  }
  for (const { x, z, u, v, top, isHead } of sides) {
    // Where no neighbour exists the roof meets the exterior of the
    // building. The well in the middle has its own inward facing rim.
    const other = edges.get(key(u, v, x, z)) ?? eaves;
    if (other === top || (other > top && top >= eaves)) continue;
    if (top < eaves) {
      const f = side(x / 100, z / 100, u / 100, v / 100);
      slab(a.out, f, 0, f.L, top, eaves, C.joint);
    } else if (other >= eaves) {
      const f = side(u / 100, v / 100, x / 100, z / 100);
      if (isHead) head(a, f);
      else slab(a.out, f, 0, f.L, other, top, C.back);
    }
  }

  // Close the short ends omitted from the surveyed parapet, including
  // the 25 cm change in width at the northwest corner.
  const rim = (p: number[]) => {
    const points: V3[] = [];
    for (let i = 0; i < p.length; i += 2) points.push([p[i], eaves, p[i + 1]]);
    a.roof(points, C.back);
  };
  rim([17.63, 9.74, 22.44, 11.5, 22.67, 11.58, 22.03, 11.88, 17.93, 10.39]);
  rim([-.71, 61.8, -.07, 61.5, 3.31, 62.73, 3.61, 63.37]);
  rim([22.44, 11.5, 24.39, 6.14, 24.63, 6.22, 22.67, 11.58]);
  rim([19.5, 18.87, 20.14, 18.57, 23.71, 19.87, 23.14, 21.41, 22.5, 21.71, 23.07, 20.17]);
  rim([36.05, 24.38, 38.71, 25.35, 39.01, 25.99, 36.35, 25.02, 35.79, 26.56, 35.49, 25.92]);

  cradle(a);
  const lamps: number[] = [], red = paint('#a12d21', STUFF.paint), s = a.out.solids;
  sompoLamps(b, lamps, 0, 0);
  for (let i = 0; i < lamps.length; i += 4) {
    const x = lamps[i], y = lamps[i + 1], z = lamps[i + 2];
    s.tube(x, z, y - .33, y - .082, .152, .122, 6, C.joint, false);
    s.tube(x, z, y - .082, y + .082, .122, .113, 6, red);
  }
}
