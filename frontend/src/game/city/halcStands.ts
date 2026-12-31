// Set out the shop stands and the racks behind HALC after every draw.
// Match a prop by its kind and measured position, never by draw number.
import { KIND, type Tile } from './format';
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
  // Two outliers left a single-file gap by the pole and the guide.
  // Place them in line with the bags by the same kerb.
  ['sack', 36.517, 1.837, 37.36, 2.54], ['sack', 40.304, 2.072, 39.41, 2.54],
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

// Three rows of wheels along the same kerb on sheet -2_1.
// Old and new centres in metres from x=0 along the kerb. Keep the
// breaks at the tactile paving. Leave 99 cm between two child seats
// and 77 cm between two smaller bicycles.
const PARKING: readonly [number, number][] = [
  [34.443, 33.61], [33.763, 32.84], [32.991, 32.07], [32.201, 31.22],
  [31.454, 30.37], [30.789, 29.52], [30.076, 28.53], [29.299, 27.68],
  [26.081, 26.76], [24.779, 25.91], [24.146, 24.92], [23.349, 24.07],
  [22.56, 23.3], [21.865, 22.45], [21.185, 21.6], [20.451, 20.83],
  [19.794, 20.06], [18.461, 19.14], [17.728, 18.29], [16.954, 17.52],
  [16.242, 16.75], [15.502, 15.9], [14.727, 14.91], [14.06, 14.06],
  [13.307, 13.29], [12.615, 12.52],
  [8.63, 8.95], [7.972, 8.09], [7.279, 7.23], [6.502, 6.37],
  [5.805, 5.51],
];

function cycleRank(tile: Tile): Rearrange | undefined {
  if (!tile.borders.some(({ left, right, pts }) =>
    ((left === KIND.road && right === KIND.pavement) || (right === KIND.road && left === KIND.pavement)) &&
    pts[0] === 0 && pts[1] === 3505 && pts[2] === 3909 && pts[3] === 4262)) return;
  const len = Math.hypot(39.09, 7.57), tx = 39.09 / len, tz = 7.57 / len;
  return {
    replaced: () => false,
    move(name, x, z) {
      if (name !== 'mama' && name !== 'bicycle') return;
      const u = x * tx + (z - 35.05) * tz, d = (z - 35.05) * tx - x * tz;
      if (Math.min(Math.abs(d - .65), Math.abs(d - .87)) > .001) return;
      for (const [from, along] of PARKING) {
        if (Math.abs(from - u) > .001) continue;
        // Park each child seat the opposite way along the same
        // diagonal to clear its neighbour’s basket and handlebars.
        let turn = Math.atan2(tx, tz) + .475;
        if (name === 'mama') turn += Math.PI;
        return { x: along * tx - .68 * tz, z: 35.05 + along * tz + .68 * tx, turn };
      }
    },
  };
}

export function halcStands([x, z]: [number, number], tile: Tile): Rearrange | undefined {
  if (x === -1024 && z === 768) return cycleRank(tile);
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
        // Separate two bicycles in the shorter west rank.
        if (f === north && name === 'bicycle') {
          const t = dx * f.rx + dz * f.rz;
          if (Math.abs(d - 2.298) < .002 && Math.abs(t - 51.513) < .002) return { x: f.x(51.4, d), z: f.z(51.4, d) };
          // The last bicycle blocked the turning space by the post.
          // Add it to the diagonal and leave the next two end to end.
          if (Math.abs(t - 59.372) < .002 && Math.abs(d - 1.757) < .002)
            return { x: f.x(54.73, 2.265), z: f.z(54.73, 2.265), turn: Math.atan2(-f.rx, -f.rz) + .415 };
          for (const [from, deep, to] of [[55.885, 2.520, 56.65], [57.855, 2.507, 58.56]]) {
            if (Math.abs(t - from) < .002 && Math.abs(d - deep) < .002)
              return { x: f.x(to, 2.48), z: f.z(to, 2.48) };
          }
        }
        if (d < .21 || d > (name === 'sack' && f === north ? 2.1 : .56)) continue;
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
