// TP02, the two curved wings around the plaza. All four parts can
// stream independently. Measure the repeated groups of three lights
// along the supplied outline, splitting them at its actual corners.
import type { Building } from './format';
import type { HouseOut, pack565 } from './houses';
import { Plane } from './shops';
import { Assembly, PLAZA, STONE as K, slab } from './tochoStone';

const WEST = -1664, EAST = -1536, NORTH = 1024, SOUTH = 1152;
const wings = [
  // First two vertices (cm), size in plan and elevation, tile,
  // leftmost pier looking from the plaza, last pier, number of groups.
  { at: [9473, 6937, 9318, 6902], n: 8, high: 258, roofs: 5, x: WEST, z: NORTH, left: 5, right: 0, groups: 5, seed: 411 },
  { at: [12234, 9157, 11978, 8796], n: 20, high: 261, roofs: 8, x: WEST, z: NORTH, left: 8, right: 19, groups: 8, seed: 416 },
  { at: [1109, 669, 1196, 1006], n: 20, high: 261, roofs: 6, x: EAST, z: SOUTH, left: 16, right: 7, groups: 7, seed: 430 },
  { at: [11236, 4262, 11524, 4002], n: 9, high: 259, roofs: 5, x: WEST, z: SOUTH, left: 2, right: 5, groups: 6, seed: 437 },
] as const;

type Wing = (typeof wings)[number];

export function wingOf(b: Building) {
  if (b.use !== 7 || b.base !== 353 || b.storeys !== 7 || b.build !== 2) return;
  return wings.find(w => w.n * 2 === b.ring.length && w.high === b.height &&
    w.roofs === b.roofs.length && w.at.every((v, i) => b.ring[i] === v));
}

/** Roof parts have their own parapet returns. Keep their horizontal
 * surfaces and all elevations outward of the plaza, including the
 * four external walls that meet the central pavilion. */
export function facesPlaza(w: Wing, q: number[], i: number, j: number) {
  const r = (k: number) => Math.hypot(w.x + q[2 * k] - PLAZA.x, w.z + q[2 * k + 1] - PLAZA.z);
  return r(i) < 60 && r(j) < 60;
}

interface Row {
  f: Plane;
  first: number;
  last: number;
}

function row(a: Assembly, part: Row, start: number, pitch: number, seed: number) {
  const { out, near } = a, { f, first, last } = part;
  const width = Math.min(start + pitch, last) - Math.max(start, first);
  if (width < .001) return;
  const u = Math.max(start, first) - first, v = u + width, offset = u + first - start;

  // The narrow spandrels come back between the two floors behind each
  // opening. Keep glass UV and room seed continuous through the corner.
  for (const [lo, hi, tint] of [[34.1, 45.42, '#373c39'], [46.92, 53.1, '#394645'], [54.86, 61.12, '#253638']] as const) {
    const ground = lo < 35;
    a.pane(f, u, v, lo, hi, ground ? 4 : 3, seed + Math.round(lo), 0, tint, 2, offset, pitch);
    if (ground) {
      slab(out, f, u, v, 41.1, 42.59, K.cap, .062);
      slab(out, f, u, v, 40.9, 41.14, K.bronze, .12);
      if (near) slab(out, f, u, v, 42.5, 42.64, K.sash, .12);
    } else {
      const y = (lo + hi) / 2;
      slab(out, f, u, v, y - .84, y + .84, K.bronze, .071);
    }
  }

  const column = (x: number, radius: number, lo: number, hi: number, depth: number) => {
    const p = Math.max(0, start - first + x - radius), q = Math.min(f.L, start - first + x + radius);
    if (q - p < .001) return;
    const skin = depth > .14 ? K.wall : K.sash;
    f.box(out.solids, p, q, lo, hi, -.04, depth, skin, near ? 11 : 8);
  };
  // Upper windows are about 1.2 m wide on a 1.6 m pitch, in threes.
  const half = pitch * .293;
  for (const centre of [pitch / 2 - half / 2, pitch / 2 + half / 2]) column(centre, .185, 46.92, 61.12, .19);
  if (near) for (const k of [1, 2, 3]) column(k * pitch / 4, .04, 34.1, 45.42, .135);
}

export function addWing(w: Wing, out: HouseOut, p: number[], near: boolean, code: typeof pack565) {
  const a = new Assembly(out, near, code, w.x, w.z);
  const parts: Row[] = [];
  let along = 0;
  for (let i: number = w.left; i !== w.right;) {
    const j = (i + w.n - 1) % w.n;
    const x = p[2 * i], z = p[2 * i + 1], X = p[2 * j], Z = p[2 * j + 1];
    const span = Math.hypot(X - x, Z - z);
    parts.push({ f: new Plane(X, Z, x, z, 0, span), first: along, last: along + span });
    along += span;
    i = j;
  }
  const pitch = along / w.groups;
  for (const part of parts) {
    const { f, first, last } = part;
    for (const [lo, hi] of [[45.42, 46.92], [53.1, 54.86], [61.12, 62.94]]) {
      f.box(out.solids, 0, f.L, lo, hi, -.13, .215, K.wall, near ? 56 : 8);
      if (near) slab(out, f, 0, f.L, (lo + hi) / 2 - .028, (lo + hi) / 2 + .028, K.joint, .254);
    }
    // Horizontal return to the variable height of the existing flat roof.
    f.box(out.solids, 0, f.L, 62.46, 62.94, -1.55, .201, K.cap, 20);
    f.box(out.solids, 0, f.L, 59.68, 62.51, -1.55, -1.51, K.joint, 4);
    if (near) f.box(out.solids, 0, f.L, 62.919, 63.02, -.09, .24, K.joint, 8);
    for (let i = 0; i < w.groups; i++) row(a, part, i * pitch, pitch, w.seed + i);
    for (let i = 0; i <= w.groups; i++) {
      const centre = pitch * i - first;
      if (centre < -.52 || centre > last - first + .52) continue;
      const u = Math.max(0, centre - .48), v = Math.min(f.L, centre + .48);
      if (u >= v) continue;
      for (const [lo, hi] of [[34.1, 45.42], [46.92, 61.12]])
        f.box(out.solids, u, v, lo, hi, -.04, .203, K.wall, near ? 11 : 8);
      if (near && v - u > .37) {
        slab(out, f, u, v, 36.92, 37.21, K.lintel, .245);
        slab(out, f, u, v, 45.83, 46.51, K.sash, .28);
        const c = (u + v) / 2;
        slab(out, f, c - .09, c + .09, 45.83, 46.51, K.bronze, .313);
      }
    }
  }
}
