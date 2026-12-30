// Translate only the loose props belonging to the two replaced faces
// after every lottery. Distances are in the respective wall's frame,
// measured at the centre of the prop. Never depend on its draw number.
import type { Tile } from './format';
import { edge } from './halcParts';
import { apronHeight, isHalc } from './halcPlan';
import type { Plane } from './shops';
import type { ThingName } from './things/kinds';
import type { Rearrange } from './things/strew';

type Move = readonly [name: ThingName, u: number, d: number, to: number, out: number, square?: boolean];
const WEST: readonly Move[] = [
  ['board', .892, .36, 2.93, .47, true], ['umbrellas', .962, .23, 3.33, .415],
  ['stool', 3.434, .22, 3.385, .405], ['stool', 3.825, .22, 3.79, .405],
  ['crate', 5.068, .22, 5.07, .40], ['crate', 5.538, .22, 5.54, .40],
  ['crate', 6.008, .22, 6.01, .40], ['case', 8.426, .23, 9.08, .385],
  ['umbrellas', 8.477, .23, 9.08, .385], ['board', 8.547, .36, 10.48, .47, true],
  ['menu', 11.511, .26, 11.51, .45],
];
const NORTH: readonly Move[] = [
  ['board', 38.431, .36, 39.09, .36], ['tall', 40.661, .30, 44.12, .30],
  ['lit', 41.716, .55, 42.18, .55], ['board', 45.981, .36, 44.94, .36],
  ['sack', 46.115, .29, 44.67, .29], ['sack', 46.615, .29, 45.17, .29],
  ['stool', 47.081, .22, 48.75, .22], ['stool', 47.472, .22, 49.15, .22],
  ['poster', 50.539, .36, 56.51, .31, true], ['lit', 57.914, .5, 55.64, .5],
];

// Each of the west stands is on a single plane of the stone apron.
// Use its two slopes in world coordinates for all levels of a stack.
function slope(f: Plane, u: number, d: number) {
  const y = apronHeight(6, u, d);
  const along = (apronHeight(6, u + .01, d) - y) / .01;
  const out = (apronHeight(6, u, d + .01) - y) / .01;
  return { y, dx: along * f.rx + out * f.nx, dz: along * f.rz + out * f.nz };
}

export function halcStands([x, z]: [number, number], tile: Tile): Rearrange | undefined {
  if (x !== -1152 || z !== 768) return;
  const b = tile.buildings[14];
  if (!b || !isHalc(b)) return;
  const ring = b.ring.map(n => n / 100);
  const west = edge(ring, 6), north = edge(ring, 10);
  const same = (f: Plane, g: Plane) => f.ax === g.ax && f.az === g.az && f.bx === g.bx && f.bz === g.bz;
  return {
    // Retire only the open-door reservations of the original proxy shops.
    replaced: (f, u) => (same(f, west) && u < 15) || (same(f, north) && u > 36 && u < 54),
    move(name, x, z) {
      for (const f of [west, north]) {
        const dx = x - f.bx, dz = z - f.bz, d = dx * f.nx + dz * f.nz;
        if (d < .21 || d > .56) continue;
        const u = dx * f.rx + dz * f.rz;
        for (const [kind, along, deep, to, out, square] of f === west ? WEST : NORTH) {
          if (kind !== name || Math.abs(u - along) > .005 || Math.abs(d - deep) > .005) continue;
          return { x: f.x(to, out), z: f.z(to, out), turn: square ? Math.atan2(f.nx, f.nz) : undefined,
            support: f === west ? slope(f, to, out) : undefined };
        }
      }
    },
  };
}
