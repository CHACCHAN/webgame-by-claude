// The remaining walkway along HALC. Each plate uses the section of the
// next one for its end, including at the sheet boundary.
import type { HouseOut } from './houses';
import { FINISH as F, above, between, fence, level, rail, type Panel } from './lDeckParts';
import { LANDING, POST } from './lDeckPlan';
import { EAST_FEET, EAST_WALK, NEXT, SIDE, SIDE_FEET, SIDE_WALK, SOUTH, capAt, halcBodies } from './lDeckFrontPlan';
import { addSteps } from './lDeckSteps';
import type { Solids, V3 } from './mesh';

function paving(s: Solids, span: Panel, near: boolean, store: boolean) {
  const [a, b, c, d] = span;
  level(s, span, .54, F.stone, F.slab, F.base, near ? 44 : 60);
  if (near) {
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 2.51));
    for (let i = 0; i < n; i++) {
      const point = (along: number, across: number) =>
        between(between(a, b, (i + along) / n), between(d, c, (i + along) / n), across);
      const strip = (x: number, y: number, z: number, w: number, seam: boolean) =>
        s.quad(point(x, w), point(y, w), point(y, z), point(x, z), seam ? F.seam : F.stone);
      for (const [x, y] of [[0, .042], [.042, 1]]) {
        strip(x, y, 0, .071, true);
        strip(x, y, .071, .929, x === 0);
        strip(x, y, .929, 1, true);
      }
      const l = point(.059, .29), r = point(.059, .71);
      rail(s, l, r, -.69, -.534, .16, F.post);
    }
  }
  for (const [u, v, guard] of [[a, b, !store], [d, c, true]] as const) {
    rail(s, u, v, -.47, -.38, .115, F.edge);
    if (near) rail(s, u, v, -.155, -.107, .109, F.joint);
    if (guard) fence(s, u, v, near);
  }
  const line = (side: number) => rail(s, between(a, d, side), between(b, c, side), -.96, -.532, .42, F.wall);
  line(.28);
  line(.72);
}

function columns(s: Solids, near: boolean, east: boolean) {
  const axis = east ? NEXT : SIDE;
  for (const [u, v] of east ? EAST_FEET : SIDE_FEET) {
    const [x, , z] = axis.p(u, v, 0);
    s.tube(x, z, 37.91, LANDING - 1.77, POST, POST, 12, F.base, false);
    s.tube(x, z, LANDING - 1.77, LANDING - 1.28, POST, .703, 12, F.wall, true);
    const head = capAt(east, u);
    rail(s, head(.14), head(.86), -1.32, -.958, .86, F.post);
    if (near) s.tube(x, z, 38.1, 38.9, POST + .024, POST + .024, 12, F.dark, true);
  }
}

export function addHalcWalk(out: HouseOut, near: boolean, east: boolean) {
  const s = out.solids, walk = east ? EAST_WALK : SIDE_WALK;
  for (let i = 1; i < walk.length; i++) {
    if (east && i === 3) continue;
    const [a, d] = walk[i - 1], [b, c] = walk[i];
    const f = east ? NEXT : SIDE;
    const store = Math.abs(f.v(a)) < 1e-5 && Math.abs(f.v(b)) < 1e-5;
    paving(s, [a, b, c, d], near, store);
  }
  columns(s, near, east);
  if (east) {
    // The old link to the station building has been taken down. Leave
    // only the stair and the high end of the walkway along the shops.
    const [a, b] = walk[walk.length - 1];
    const endFace = (u: V3, v: V3) => s.quad(above(v, -.54), above(u, -.54), u, v, F.slab);
    endFace(a, b);
    fence(s, a, b, near);
    addSteps(s, SOUTH, near);
    const p = walk[2][1], q = walk[3][1];
    s.quad(above(p, -.54), above(q, -.54), above(q, -.37), above(p, -.37), F.slab);
  }
  if (near) halcBodies(east, (x, z, u, v, y) => out.stops.push(x, z, u, v, 37.2, y));
}
