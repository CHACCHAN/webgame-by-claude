// SOMPO headquarters, north of the sign ring. SP01 and SP03 give the
// count of the projecting white fins and the profile above the plinth.
// See docs/realism/sompo.md for the projections and their residuals.
import type { Building } from './format';
import type { HouseOut, pack565 } from './houses';
import type { V3 } from './mesh';
import type { Plane } from './shops';
import { cores, seam } from './sompoCores';
import { outside, side, SOMPO } from './sompoPlan';
import { rooftop } from './sompoRoof';
import { FINISH as C, office } from './sompoSkin';
import { Assembly, slab } from './tochoStone';

function base(a: Assembly, f: Plane, i: number) {
  // The trees hide much of the low floors. Keep the white course
  // continuous over the shadowed gallery; the door divisions below
  // it are estimates. Keep everything within the measured footprint.
  const { L } = f, { sill } = SOMPO, s = a.out.solids;
  const spans = L > 30 ? 9 : 3, pitch = L / spans, ledge = 53.25;
  const zero = 33.6, kerb = 35.36, glass = -.48;
  slab(a.out, f, 0, L, zero, kerb, C.shade);
  a.pane(f, 0, L, kerb, 42.08, spans * 3, 1123 + i, glass, '#393635', 2);
  a.pane(f, 0, L, 43.75, ledge, spans * 3, 1527 + i, glass, '#2d3034', 2);
  f.box(s, 0, L, kerb - .08, kerb, glass, .012, C.joint, 24);
  f.box(s, 0, L, 42.08, 43.75, glass, 0, C.bronze, 56);
  f.box(s, 0, L, ledge, sill, glass, 0, C.white, 40);
  // Close the recessed wall at its two ends, including the corners
  // where a return meets the straight flank of the service core.
  for (const u of [0, L]) {
    // (as wide as deep: the next side's front covers this one's end)
    const l = Math.max(0, u - .62), r = Math.min(L, u + .62);
    f.box(s, l, r, kerb, ledge, glass - .12, .024, C.back, 11);
  }
  for (let k = 1; k < spans; k++) {
    const u = k * pitch;
    f.box(s, u - .38, u + .38, kerb, ledge, glass, .024, C.back, 11);
    if (a.near) {
      slab(a.out, f, u - .32, u + .32, kerb + .17, ledge, C.white, .047);
      f.box(s, u - .399, u + .399, kerb, kerb + .17, glass, .064, C.joint, 27);
    }
  }
  if (!a.near) return;
  for (let k = 1; k < 3 * spans; k++) {
    const u = k * pitch / 3;
    seam(a, f, u, ledge, sill - .16 - ledge, true);
    if (k % 3) {
      f.box(s, u - .053, u + .053, kerb, 42.08, glass, -.31, C.seal, 11);
      f.box(s, u - .053, u + .053, 43.75, ledge, glass, -.31, C.seal, 11);
    }
  }
  slab(a.out, f, 0, L, sill - .16, sill, C.back, .037);
  slab(a.out, f, 0, L, 42.22, 42.39, C.shade, .011);
  for (const h of [38.65, 48.42]) f.box(s, 0, L, h, h + .15, glass, -.3, C.seal, 56);
}

export function addSompo(o: HouseOut, b: Building, P: number[], near: boolean, code: typeof pack565) {
  const a = new Assembly(o, near, code, -1280, 768);
  const point = (i: number): V3 => [P[2 * i], SOMPO.sill, P[2 * i + 1]];
  // Preserve the twelve original wall segments, with the same ordering
  // and absolute heights as the city's ordinary office building.
  const zero = b.base / 10;
  for (let i = 0; i < 12; i++) {
    const [x, , z] = point(i), [u, , v] = point((i + 1) % 12);
    if (near) o.stops.push(x, z, u, v, zero - 1.2, zero + b.height / 10);
    if (i % 6 >= 3) base(a, side(u, v, x, z), i);
  }
  for (const east of [false, true]) {
    const [p, q, r, t] = (east ? [9, 10, 11, 0] : [3, 4, 5, 6]).map(point);
    const { width, point: edge } = outside(east);
    a.roof([p, q, r, t, edge(0, SOMPO.sill), edge(width, SOMPO.sill)], C.back);
    office(a, east);
  }
  cores(a);
  rooftop(a, b);
}
