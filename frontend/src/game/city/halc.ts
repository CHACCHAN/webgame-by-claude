// A deep, windowless band under the slits, two layers of shop
// windows, and the long tower on the south roof. See halc.md.
import { CLAD } from './cladding';
import { FRONT, HAS } from './fronts';
import type { Building } from './format';
import { foldedPosts, shopWindows } from './halcFront';
import { MAT as M, edge, panel } from './halcParts';
import { HALC_CORNER, HALC_DOORS, HALC_PORTAL, halcHalf, halcPavement, halcPerimeter } from './halcPlan';
import { cornerHead, serviceFront } from './halcService';
import { halcRoof } from './halcRoof';
import { gallery, storeName, windows } from './halcSkin';
import type { Face, HouseOut, pack565 } from './houses';
import type { Plane } from './shops';
import { Assembly } from './tochoStone';

function delivery(a: Assembly, f: Plane, side: number) {
  const s = a.out.solids;
  for (const y of [44.85, 51.2, 59.19, 67.97]) f.box(s, 0, f.L, y, y + .155, 0, .105, M.sill, 56);
  for (const y of [46.77, 54.49, 62.85]) {
    const n = Math.floor(f.L / 4.1);
    if (!n) continue;
    const pitch = f.L / n;
    for (let i = 0; i < n; i++) {
      const u = pitch * (i + .5);
      a.pane(f, u - .83, u + .83, y, y + 1.69, 1, 900 + i + Math.round(y) * 7, .035);
      if (a.near) f.box(s, u - .915, u + .915, y - .104, y, 0, .155, M.edge, 59);
    }
  }
  if (side !== 8 || !a.near) return;
  for (let k = 0; k < 3; k++) {
    const x = f.L / 2 + (k - 1) * 5.7;
    const h = halcPavement(side, x);
    f.box(s, x - 2.4, x + 2.4, h - .32, h + 4.38, 0, .049, M.frame, 27);
    f.box(s, x - 2.5, x + 2.5, h + 4.38, h + 4.59, 0, .712, M.sill, 59);
    for (let j = 0; j < 22; j++) panel(s, f, x - 2.29, x + 2.29,
      h + .19 * j, h + .19 * j + .167, .075, M.edge);
  }
}

// Leave the ten apertures clear all the way to the vestibule. Keep
// the whole wall's texture coordinates on both sides of each cut.
function frontage(o: HouseOut, f: Plane, face: Face, side: number, near: boolean) {
  const doors = near && HALC_DOORS[side];
  if (!doors) {
    o.walls.add(f.ax, f.az, f.bx, f.bz, 35, 69.4, 69.4, 35, 0, f.L, face);
    return;
  }
  const wall = (a: number, b: number, low: number, high: number) =>
    o.walls.panel([f.p(a, low, 0), f.p(b, low, 0), f.p(b, high, 0), f.p(a, high, 0)],
      a, low - 35, b, high - 35, f.L, 34.4, face);
  let left = 0;
  for (const u of doors) {
    const y = halcPavement(side, u) + HALC_PORTAL.sill, half = halcHalf(side, u);
    wall(left, u - half, 35, 69.4);
    wall(u - half, u + half, 35, y + HALC_PORTAL.bottom);
    wall(u - half, u + half, y + HALC_PORTAL.top, 69.4);
    left = u + half;
  }
  if (side === 11) {
    const returnAt = f.L - HALC_CORNER.east;
    wall(left, returnAt, 35, 69.4);
    wall(returnAt, f.L, cornerHead, 69.4);
  } else wall(left, f.L, 35, 69.4);
}

export function addHalc(out: HouseOut, b: Building, p: number[], near: boolean, code: typeof pack565) {
  const a = new Assembly(out, near, code, 0, 0);
  const body = halcPerimeter(p);
  for (let i = 0; i < b.walls.length; i++) {
    // Continue round the two lower ledges at the north loading dock.
    const f = i === 9 ? edge(body, 9) : edge(p, i);
    const tile = i === 0 || i === 1, clad = tile ? CLAD.mosaic : CLAD.paint;
    const face = { front: FRONT.blank, seed: 65 + i, bays: 1, storeys: 0,
      ground: 35, storey: 3, has: HAS.blank, gap: 0, clad, under: clad,
      colour: code(tile ? '#dcd6c7' : '#e7e5df'), age: 1 };
    if (i === 10) {
      serviceFront(a, p, face);
      continue;
    }
    frontage(out, f, face, i, near);
    if (i === 9) continue; // the openings here follow the stair
    if (i === 7 || i === 8) {
      delivery(a, f, i);
      continue;
    }
    if (i === 1) continue;
    shopWindows(a, f, i);
    if (i !== 0) windows(a, f, i);
    if (i >= 2 && i <= 4) storeName(out, f, i, near);
    gallery(out, f, i, near);
  }
  if (near) foldedPosts(out, p);
  halcRoof(out, b, p, near);
}
