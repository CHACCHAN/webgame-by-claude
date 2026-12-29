// The narrow cores continue past the two sides of the tower. Most of
// the brown wall visible below the shoulder is occupied by no windows.
import type { Plane } from './shops';
import { type Assembly, slab } from './tochoStone';
import { FINISH as C } from './sompoSkin';
import { outside, side, SOMPO, sompoGrid } from './sompoPlan';

// A hairline at full contrast breaks into isolated dots at C05. Keep
// its integrated dark width, with the colour fading onto either slab.
export function seam(a: Assembly, f: Plane, x: number, y: number, span: number, vertical: boolean) {
  const s = a.out.solids, d = vertical ? .026 : .042;
  for (const offset of [-.098, 0, .098]) {
    const i = s.count, paint = offset ? C.white : C.groove;
    const v = (u: number, h: number) => s.vertex(...f.p(u, h, d), f.nx, 0, f.nz, paint);
    if (vertical) {
      v(x + offset, y + span);
      v(x + offset, y);
    } else {
      v(x, y + offset);
      v(x + span, y + offset);
    }
    if (offset > -.098) {
      s.index.push3(i - 2, i - 1, i + 1);
      s.index.push3(i - 2, i + 1, i);
    }
  }
}

function joints(a: Assembly, f: Plane, l: number, r: number, y: number, top: number, count: number) {
  slab(a.out, f, l, r, y, top, C.white);
  if (!a.near) return;
  for (let k = 1; k < count; k++) {
    const u = l + (r - l) * k / count;
    seam(a, f, u, y, top - y, true);
  }
  for (const h of sompoGrid()) {
    if (h <= y || h >= top) continue;
    seam(a, f, l, h, r - l, false);
  }
}

function slot(a: Assembly, f: Plane, top: number) {
  const l = f.L / 2 - 2.48, r = f.L - l, s = a.out.solids;
  const grid = [33.6, 39.12, 44.38, 50.02, ...sompoGrid()];
  joints(a, f, 0, l, grid[0], top, 3);
  joints(a, f, r, f.L, grid[0], top, 3);
  // Deep recess with one continuous shadow, a projecting brown
  // parapet at each landing and a narrow view of the rail behind.
  slab(a.out, f, l, r, grid[0], top, C.seal, -.93);
  s.quad(f.p(l, grid[0], 0), f.p(l, grid[0], -.93), f.p(l, top, -.93), f.p(l, top, 0), C.back);
  s.quad(f.p(r, grid[0], -.93), f.p(r, grid[0], 0), f.p(r, top, 0), f.p(r, top, -.93), C.back);
  for (let i = 0; i + 1 < grid.length; i++) {
    const y = grid[i], h = grid[i + 1], end = h - (i === 10 ? 3.15 : 1.55);
    f.box(s, l, r, y, end, -.93, -.16, C.bronze, 56);
    if (!a.near) continue;
    f.box(s, l, r, end - .06, end + .045, -.38, -.13, C.seal, 56);
    if (i < 11) {
      for (const x of [.25, .5, .75]) {
        const u = l + x * (r - l);
        slab(a.out, f, u - .032, u + .032, end, h, C.joint, -.7);
      }
    }
  }
  f.box(s, l, r, top - .23, top, -.94, 0, C.white, 40);
}

// The stripe continues up the outer face of both roof enclosures.
export function head(a: Assembly, f: Plane) {
  const l = f.L / 2 - 2.48, r = f.L - l, { eaves, core } = SOMPO;
  joints(a, f, 0, l, eaves, core, 3);
  joints(a, f, r, f.L, eaves, core, 3);
  slab(a.out, f, l, r, eaves, core, C.bronze);
  if (a.near) {
    const h = eaves + 2.41;
    slab(a.out, f, l, r, h, h + .96, C.seal, .027);
    seam(a, f, 0, h, l, false);
    seam(a, f, r, h, l, false);
  }
}

// One short side of a core next to the ribbed wall. A single column
// of small grilles runs up the western strip (C05, SP01).
function flank(a: Assembly, f: Plane, west: boolean) {
  const grid = sompoGrid();
  joints(a, f, 0, f.L, 33.6, SOMPO.eaves, Math.max(2, Math.round(f.L / 2)));
  if (!west) return;
  const x = f.rz < 0 ? f.L - .95 : .95;
  for (let i = 0; i + 1 < grid.length; i++) {
    const h = grid[i] + 1.23;
    slab(a.out, f, x - .425, x + .425, h, h + 1.49, C.seal, .051);
    if (a.near) for (let j = 1; j <= 4; j++) {
      const y = h + j * .29;
      slab(a.out, f, x - .4, x + .4, y, y + .058, C.joint, .078);
    }
  }
}

// At both ends of the ribbed front, the wall grows wider towards the
// bottom. Build it from the side's own edge curve; where it meets the
// service core, one end stays put all the way down.
function cheek(a: Assembly, east: boolean, last: boolean, x: number, z: number) {
  const { point, width } = outside(east), u = last ? width : 0;
  const grid = sompoGrid().filter((h, k) => h < SOMPO.bend && (a.near || !(k % 2)));
  grid.push(SOMPO.bend, SOMPO.eaves);
  for (let i = 0; i + 1 < grid.length; i++) {
    const y = grid[i], h = grid[i + 1], p = point(u, y), q = point(u, h);
    if (last) a.out.solids.quad(p, [x, y, z], [x, h, z], q, C.bronze);
    else a.out.solids.quad([x, y, z], p, q, [x, h, z], C.bronze);
  }
}

export function cores(a: Assembly) {
  // South, then north. Keep the survey's north outline through the
  // ground floors; the upper return is 25 cm shorter.
  slot(a, side(.79, 71.34, 19.01, 77.63), SOMPO.eaves);
  flank(a, side(3.61, 63.37, .79, 71.34), true);
  flank(a, side(19.01, 77.63, 21.89, 70.04), false);
  cheek(a, false, true, 3.61, 63.37);
  cheek(a, true, false, 21.89, 70.04);
  slot(a, side(43.21, 13, 24.39, 6.14), SOMPO.eaves);
  flank(a, side(24.39, 6.14, 22.44, 11.5), true);
  flank(a, side(41.63, 17.34, 43.21, 13), false);
  cheek(a, false, false, 22.44, 11.5);
  cheek(a, true, true, 41.63, 17.34);
}
