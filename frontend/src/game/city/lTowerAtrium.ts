// Eastern glass entrance. KL01 and KL02 show the dark portal and the
// overlapping ridges of the rooflights. The depth of each run is inferred.
import type { Building } from './format';
import { CANOPY, joint, L_TOWER } from './lTowerPlan';
import { edge, METAL } from './lTowerSkin';
import type { V3 } from './mesh';
import type { Plane } from './shops';
import { slab, type Assembly } from './tochoStone';

function portal(a: Assembly, f: Plane) {
  const y = L_TOWER.terrace, s = a.out.solids, centre = f.L * CANOPY.centre, l = centre - CANOPY.half - 1, r = centre + CANOPY.half + 1;
  f.box(s, l, r, y + 4.73, y + 5.72, -.11, .68, METAL.stone, 59);
  f.box(s, l, l + .95, y, y + 4.73, -.11, .68, METAL.stone, 11);
  f.box(s, r - .95, r, y, y + 4.73, -.11, .68, METAL.stone, 11);
  if (!a.near) return;
  f.box(s, l + 1, r - 1, CANOPY.top - .16, CANOPY.top, -.11, CANOPY.reach, METAL.cap);
  for (let i = -2; i <= 2; i++) {
    const u = centre + i * 2.08;
    f.box(s, u - .086, u + .086, y, y + 4.37, -.11, .23, METAL.shade, 11);
    if (i !== 0) {
      f.box(s, u - .089, u + .089, y + 1.02, y + 1.17, .18, .32, METAL.cap);
      f.box(s, u - .031, u + .031, y + .77, y + 1.49, .31, .37, METAL.sill);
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
    a.pane(f, 0, f.L, y, 52.65, bays, 771 + i, -.095, '#2c3840', 3);
    for (const h of [y, 47.08, 49.87, 52.48]) f.box(s, 0, f.L, h, h + .135, -.1, .013, METAL.shade, 56);
    f.box(s, 0, f.L, 52.615, 53.1, -.1, 0, METAL.post, 40);
    for (let k = 0; k <= bays; k += a.near ? 1 : bays) {
      const u = f.L * k / bays;
      f.box(s, Math.max(0, u - .043), Math.min(f.L, u + .043), y, 52.615, -.104, .039, METAL.sill, 11);
    }
    if (f.L > 24) portal(a, f);
  }
  if (a.near) rooflights(a);
  // Returns inside the parapet surrounding the glass roof.
  const inner = b.roofs[28].ring.length / 2;
  for (let i = 0; i < inner; i++) {
    const f = edge(joint(b, 28, (i + 1) % inner), joint(b, 28, i));
    slab(a.out, f, 0, f.L, 52.6, 53.1, METAL.shade);
  }
}
