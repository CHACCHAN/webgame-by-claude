// The remaining walkway along HALC. Each plate uses the section of the
// next one for its end, including at the sheet boundary.
import type { HouseOut } from './houses';
import { FINISH as F, above, between, fence, level, rail, type Panel } from './lDeckParts';
import { LANDING, POST } from './lDeckPlan';
import { EAST_FEET, EAST_WALK, NEXT, SIDE, SIDE_FEET, SIDE_WALK, SOUTH, capAt, halcBodies } from './lDeckFrontPlan';
import { addSteps } from './lDeckSteps';
import { paint, STUFF, type Paint, type Solids, type V3 } from './mesh';

const TILE = paint('#c3b7aa', STUFF.tile), MORTAR = paint('#ab8574', STUFF.tile);

// Work in metres, even on a trapezoid. An inlaid ring inscribed in
// each cell has its radius limited by the nearest edge of that cell.
// This is the surface of the slab itself, with no decal or height step.
function inlay(s: Solids, cell: Panel) {
  const p = between(between(cell[0], cell[2], .5), between(cell[1], cell[3], .5), .5);
  const r = Math.min(...cell.map(([x, , z], i) => {
    const [u, , v] = cell[(i + 1) % 4];
    return ((u - x) * (p[2] - z) - (v - z) * (p[0] - x)) / Math.hypot(u - x, v - z);
  })) * .946;
  // Four pieces along each side, sharing endpoints even at the
  // narrower end of the staircase. All faces have an upward normal.
  const centre = s.vertex(...p, 0, 1, 0, TILE);
  const start = s.count;
  for (let i = 0; i < 16; i++) {
    const j = i >> 2, q = between(cell[j], cell[(j + 1) % 4], (i & 3) / 4);
    const radius = r / Math.hypot(q[0] - p[0], q[2] - p[2]);
    const at = (u: number, finish: Paint) => s.vertex(...between(p, q, radius * u), 0, 1, 0, finish);
    at(.758, TILE);
    at(.758, F.seam);
    at(.814, F.seam);
    at(.814, TILE);
    at(1, TILE);
    at(1, MORTAR);
    s.vertex(...q, 0, 1, 0, MORTAR);
    const a = start + 7 * i, b = start + 7 * ((i + 1) % 16);
    s.index.push3(centre, b, a);
    for (const k of [1, 3, 5]) {
      s.index.push3(a + k, b + k, b + k + 1);
      s.index.push3(b + k + 1, a + k + 1, a + k);
    }
  }
}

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
      strip(0, 1, 0, .071, true);
      strip(0, 1, .929, 1, true);
      if (store) {
        const l = point(.5, .071), r = point(.5, .929);
        const rows = Math.max(1, Math.round(Math.hypot(r[0] - l[0], r[2] - l[2]) / 2.62));
        for (let j = 0; j < rows; j++) {
          const h = .071 + .858 * j / rows, t = .071 + .858 * (j + 1) / rows;
          inlay(s, [point(0, h), point(1, h), point(1, t), point(0, t)]);
        }
      } else {
        strip(0, .042, .071, .929, true);
        strip(.042, 1, .071, .929, false);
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
