// Shinjuku Nomura, west of the SOMPO headquarters. From the sign ring
// the old generic office put lit windows across both ventilation shafts.
import type { Building } from './format';
import type { HouseOut, pack565 } from './houses';
import type { Paint } from './mesh';
import { NOMURA, nomuraLightHeight, nomuraRoofs, type Joint } from './nomuraPlan';
import { addNomuraRoof, C, edge } from './nomuraRoof';
import { elevation } from './nomuraSkin';
import type { Plane } from './shops';
import { Assembly, slab } from './tochoStone';

function panel(a: Assembly, f: Plane, height: number) {
  const { base } = NOMURA;
  slab(a.out, f, 0, f.L, base - 1.2, 34.72, C.shadow);
  slab(a.out, f, 0, f.L, 34.72, height, C.panel);
  if (a.near && f.L > 1.6)
    slab(a.out, f, f.L / 2 - .018, f.L / 2 + .018, 34.72, height, C.seam, .035);
}

// Each row has roughly 20 blades (NM01). As the projected spacing
// falls below a pixel the back and blades approach their common tone.
// Solids stores sqrt(linear) per channel. Mixing in that space gives
// the same mean as the resolved blades in a view from the street.
function grilleColour(blade: number): Paint {
  const mix = (i: number) => (Math.sqrt(C.vent[i]) * (1 - blade) + Math.sqrt(C.shade[i]) * blade) ** 2;
  return [mix(0), mix(1), mix(2), C.vent[3]];
}

const BLADES = 20, COVER = .4, MEAN = grilleColour(COVER);
const COURSES = Array.from({ length: 9 }, (_, i) => {
  const fade = Math.max(0, i - 4) / 5;
  return { back: grilleColour(COVER * fade), front: grilleColour(1 - (1 - COVER) * fade) };
});

/** South (NM01) and north. Two narrow slots, each flanked by a pair of
 * reveals. Close-set blades only on the part visible from the pavement. */
function service(a: Assembly, f: Plane) {
  const { L } = f, s = a.out.solids;
  const { core, sill, pitch, base } = NOMURA;
  const vent = (centre: number) => {
    const l = centre - L * .046, r = centre + L * .046;
    const first = 43.96, last = first + COURSES.length * pitch;
    slab(a.out, f, l, r, base - 1.2, first, C.vent, -.195);
    slab(a.out, f, l, r, a.near ? last : first, core, MEAN, -.195);
    f.box(s, l, r, core - .4, core, -.2, 0, C.rim, 40);
    f.box(s, l, r, 42.64, 43.83, -.195, 0, C.shade, 56);
    if (!a.near) return;
    const spacing = pitch / BLADES;
    COURSES.forEach(({ back, front }, i) => {
      const start = first + i * pitch;
      slab(a.out, f, l, r, start, start + pitch, back, -.195);
      for (let j = 0; j < BLADES; j++) {
        const y = start + j * spacing;
        slab(a.out, f, l, r, y, y + spacing * COVER, front, -.132);
      }
    });
    for (let y = last; y < core - .6; y += pitch)
      slab(a.out, f, l, r, y, y + .09, C.vent, -.13);
  };
  for (const centre of [.29, .71]) vent(centre * L);
  for (const [x, z, n] of [[0, .244, 2], [.336, .664, 3], [.756, 1, 2]]) {
    const l = x * L, r = z * L;
    // (at the wall's own ends the return wall round the corner is the face)
    f.box(s, l, r, base - 1.2, core, -.2, 0, C.panel, 8 | (x ? 2 : 0) | (z < 1 ? 1 : 0));
    for (let k = 1; k < n; k++) {
      const u = l + (r - l) * k / n;
      slab(a.out, f, u - .019, u + .019, 35, core, C.seam, .029);
    }
    if (a.near) for (let y = sill - pitch; y < core; y += pitch)
      slab(a.out, f, l, r, y - .034, y, C.seam, .048);
  }
}

// The seam on a mitred corner and its obstruction-light housings.
function bevel(a: Assembly, f: Plane) {
  const { eaves } = NOMURA, m = f.L / 2, s = a.out.solids;
  panel(a, f, eaves);
  for (const u of [.055, f.L - .055])
    slab(a.out, f, u - .038, u + .038, 34.72, eaves, C.shade, .018);
  for (let k = 1; k <= 4; k++) {
    const y = nomuraLightHeight(k);
    f.box(s, m - .158, m + .158, y - .275, y - .062, -.03, .22, C.slot, 59);
    if (a.near) f.box(s, m - .072, m + .072, y - .425, y - .275, -.03, .142, C.shade, 43);
  }
  s.tube(f.x(m), f.z(m), eaves - .033, eaves + .24, .137, .096, 6, C.slot);
}

export function addNomura(o: HouseOut, b: Building, P: number[], near: boolean, code: typeof pack565) {
  const a = new Assembly(o, near, code, -1408, 768), roofs = nomuraRoofs(b);
  const [west, east, south, north] = roofs.map(r => r.outline);
  const { core, end, long } = NOMURA;

  // The office wings are continuous from the ground to the parapet.
  // Only the wings of the facade flank the lower ventilation cores.
  function wing(p: Joint[], seed: number) {
    elevation(a, edge(p, 0), end, seed);
    elevation(a, edge(p, 2), long, seed + 100);
    elevation(a, edge(p, 4), end, seed + 200);
    for (const i of [1, 3]) bevel(a, edge(p, i));
  }
  wing(west, 2140);
  wing(east, 2740);

  service(a, edge(south, 5));
  service(a, edge(north, 2));
  for (const i of [3, 4]) panel(a, edge(south, i), core);
  // The southwest return is one plane, split on the roof for the coping.
  panel(a, edge([south[6], south[0]], 0), core);
  for (const i of [0, 1, 3, 4]) panel(a, edge(north, i), core);
  addNomuraRoof(a, roofs);

  // Keep the same sixteen barriers, heights and order as the generic
  // office. The small reveal of the stonework does not move a path.
  if (near) for (let i = 0; i < P.length; i += 2) {
    const j = (i + 2) % P.length;
    o.stops.push(P[i], P[i + 1], P[j], P[j + 1], b.base / 10 - 1.2, (b.base + b.height) / 10);
  }
}
