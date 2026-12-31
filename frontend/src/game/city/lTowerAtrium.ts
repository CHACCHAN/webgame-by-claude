// Eastern glass entrance. KL01 and KL02 show the dark portal and the
// overlapping ridges of the rooflights. The depth of each run is inferred.
import type { Building } from './format';
import { CANOPY, joint, L_TOWER } from './lTowerPlan';
import { edge, METAL } from './lTowerSkin';
import type { V3 } from './mesh';
import type { Plane } from './shops';
import { slab, type Assembly } from './tochoStone';

// Leave a real break in the curtain wall. Its mullions and the
// transom at 47.08 m would otherwise cross the entrance glass.
function portal(a: Assembly, f: Plane, left: number, right: number) {
  const y = L_TOWER.terrace, s = a.out.solids, centre = (left + right) / 2;
  const lintel = y + 4.73, head = CANOPY.top - .16;
  f.box(s, left - .95, right + .95, lintel, y + 5.72, -.11, .68, METAL.stone);
  f.box(s, left - .95, left, y, lintel, -.11, .68, METAL.stone, 11);
  f.box(s, right, right + .95, y, lintel, -.11, .68, METAL.stone, 11);
  f.box(s, left, right, head, lintel, -.11, .18, METAL.shade, 40);
  a.pane(f, left, right, y, head, 8, 785, .064, '#243844');
  if (!a.near) return;

  const step = (right - left) / 8;
  f.box(s, centre - CANOPY.half, centre + CANOPY.half, head, CANOPY.top, .17, CANOPY.reach, METAL.cap);
  f.box(s, left, right, y, y + .19, .055, .126, METAL.sill, 24);
  f.box(s, left, right, y + 2.55, y + 2.67, .055, .159, METAL.shade, 56);
  for (let i = -4; i <= 4; i++) {
    const u = centre + i * step;
    f.box(s, Math.max(left, u - .057), Math.min(right, u + .057), y, head, .055, .18, METAL.shade, 11);
    // Two pairs of doors with slim pulls bolted in at both ends.
    if (Math.abs(i) !== 2) continue;
    for (const d of [-1, 1]) {
      const t = u + .112 * d;
      for (const h of [.82, 1.41]) f.box(s, t - .029, t + .029, y + h, y + h + .046, .06, .242, METAL.cap);
      f.box(s, t - .024, t + .024, y + .746, y + 1.53, .236, .284, METAL.sill);
    }
  }
}

// The six steps are not square to the world axes. Work in metres
// along the main parapet and leave narrow paths beside the wings.
const runs = [
  [23.14, 1.36, 39.88, 15.68, 6, 5], [40.62, 6.76, 46.18, 29.53, 2, 8],
  [47, 12.58, 51.75, 36.86, 2, 8], [52.97, 18.76, 58.03, 48.76, 2, 10],
  [58.09, 24.68, 63.88, 48.76, 2, 8], [64.08, 30.67, 69.44, 54.96, 2, 8],
];

function rooflights(a: Assembly) {
  const n = Math.hypot(5027, 338), dx = 5027 / n, dz = -338 / n, s = a.out.solids;
  const at = (x: number, z: number, y: number): V3 => [-20.93 + dx * x - dz * z, y, 63.98 + dx * z + dz * x];
  for (const [west, north, east, south, cols, rows] of runs) {
    const w = (east - west) / cols, d = (south - north) / rows;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const x = west + w * i, z = north + d * j;
      const tip = at(x + w / 2, z + d / 2, 53.53);
      const p = [at(x, z, 52.6), at(x + w, z, 52.6), at(x + w, z + d, 52.6), at(x, z + d, 52.6)];
      for (let k = 0; k < 4; k++) {
        const l = p[k], r = p[(k + 1) % 4];
        // One metal rib, split off the pane so two faces cannot fight.
        const m: V3 = [l[0] + .055 * (r[0] - l[0]), l[1], l[2] + .055 * (r[2] - l[2])];
        s.tri(l, tip, m, METAL.cap);
        s.tri(m, tip, r, METAL.glass);
      }
    }
  }
}

export function atrium(a: Assembly, b: Building) {
  const y = L_TOWER.terrace, s = a.out.solids;
  const corners = [joint(b, 2, 2), joint(b, 22, 1), joint(b, 22, 2), ...Array.from({ length: 14 }, (_, i) => joint(b, 25, i + 13))];
  for (let i = 1; i < corners.length; i++) {
    const f = edge(corners[i - 1], corners[i]), bays = Math.round(f.L / 1.53);
    const door = i === 13; // edge 22 to 23 of roof 25
    const centre = f.L * CANOPY.centre, left = centre - CANOPY.half - .05, right = centre + CANOPY.half + .05;
    const glass = (l: number, r: number, lo = y, rows = 3) =>
      a.pane(f, l, r, lo, 52.65, bays, 771 + i, -.095, '#2c3840', rows, l, f.L);
    if (door) {
      glass(0, left);
      glass(right, f.L);
      glass(left, right, 49.87, 1);
      portal(a, f, left, right);
    } else glass(0, f.L);
    for (const h of [y, 47.08, 49.87, 52.48]) {
      const rail = (l: number, r: number) => f.box(s, l, r, h, h + .135, -.1, .013, METAL.shade, 56);
      if (door && h < 49) { rail(0, left); rail(right, f.L); }
      else rail(0, f.L);
    }
    f.box(s, 0, f.L, 52.615, 53.1, -.1, 0, METAL.post, 40);
    for (let k = 0; k <= bays; k += a.near ? 1 : bays) {
      const u = f.L * k / bays, bottom = door && u > left && u < right ? 49.87 : y;
      f.box(s, Math.max(0, u - .043), Math.min(f.L, u + .043), bottom, 52.615, -.104, .039, METAL.sill, 11);
    }
  }
  if (a.near) rooflights(a);
  // Returns inside the parapet surrounding the glass roof.
  const inner = b.roofs[28].ring.length / 2;
  for (let i = 0; i < inner; i++) {
    const f = edge(joint(b, 28, (i + 1) % inner), joint(b, 28, i));
    slab(a.out, f, 0, f.L, 52.6, 53.1, METAL.shade);
  }
}
