// The chamfered corner of Shinjuku-dori and Gaien-higashi-dori.
// Profiles and uncertainties in docs/realism/fire-museum. The walking
// worker can use this lot without importing the rendering code.
import { USE, type Building } from './format';

const ring = [2129, 3244, 1655, 3837, -1701, 4224, -1757, 3619, -2080, 3633, -2150, 2959,
  -1869, 2948, -1920, 2347, -1185, 2274, -1279, 1413, 2573, 1026, 2498, 2812, 2471, 2864,
  2424, 2898, 2313, 2919, 2332, 3106, 2119, 3127];

// The upper walls follow individual edges of these roofs. Avoid
// putting the facade on a differently divided survey, even if the
// street outline stays the same. Rise in dm followed by corners in cm.
const roofs = [
  [55, 2498, 2812, 2471, 2864, 2424, 2898, 2313, 2919, 2303, 2741, 2502, 2721],
  [55, 2303, 2741, 2332, 3106, 2119, 3127, 2090, 2763],
  [191, 25, 3470, 68, 3593, 116, 3653, 220, 3710, 319, 3728, 349, 3988, -1701, 4224, -1757, 3619, -2080, 3633, -2096, 3485, -1812, 3452, -1869, 2948, -378, 2778, -294, 3507],
  [154, -1185, 2274, -1612, 2454, -1859, 2479, -1920, 2347],
  [109, 1660, 3831, 1634, 3605, 1740, 3526, 1787, 3467, 1820, 3409, 1851, 3267, 2129, 3244],
  [154, -1577, 2813, -1612, 2454, -1185, 2274, 135, 2131, 170, 2432, 82, 2486, -26, 2595, -51, 2649, -63, 2742, -1869, 2948, -1920, 2347, -1859, 2479, -1823, 2837],
  [416, 1749, 2490, 1773, 2561, 2066, 2531, 2129, 3244, 1851, 3267, 1820, 3409, 1787, 3467, 1740, 3526, 1634, 3605, 1602, 3332, 1653, 3207, 1673, 3110, 1657, 2881, 1627, 2755, 1579, 2646, 1514, 2571, 1483, 2300, 1560, 2316, 1663, 2380],
  [140, -1185, 2274, -1208, 2068, 1043, 1822, 1065, 2030],
  [462, 196, 3304, 154, 3178, 140, 3071, 162, 2856, 203, 2723, 135, 2131, 1447, 1988, 1514, 2571, 1579, 2646, 1627, 2755, 1657, 2881, 1673, 3110, 1653, 3207, 1602, 3332, 1657, 3834, 349, 3988, 289, 3469],
  [110, 1065, 2030, 1043, 1822, -1208, 2068, -1279, 1413, 2573, 1026, 2502, 2721, 2090, 2763, 2066, 2531, 1773, 2561, 1749, 2490, 1663, 2380, 1560, 2316, 1483, 2300, 1447, 1988],
  [416, 140, 3071, 154, 3178, 196, 3304, 289, 3469, 319, 3728, 220, 3710, 116, 3653, 68, 3593, 25, 3470, -294, 3507, -378, 2778, -63, 2742, -51, 2649, -26, 2595, 82, 2486, 170, 2432, 203, 2723, 162, 2856],
  [169, -1812, 3452, -2096, 3485, -2150, 2959, -1869, 2948],
  [154, 154, 180, 180, -1859, 2479, -1612, 2454, -1577, 2813, -1823, 2837],
];

export function fireMuseum(corner: readonly number[] | undefined, b: Building) {
  return corner?.[0] === 896 && corner[1] === 1280 && b.town === 60 && b.use === USE.public &&
    b.build === 2 && b.storeys === 10 && b.base === 343 && b.height === 187 &&
    b.ring.length === ring.length && ring.every((v, i) => b.ring[i] === v) &&
    b.roofs.length === roofs.length && b.roofs.every(({ y, ring }, i) => {
      const roof = roofs[i];
      return y.length + ring.length === roof.length && y.every((v, j) => v === roof[j]) &&
        ring.every((v, j) => v === roof[j + y.length]);
    });
}

// The car doors are deeper than the glazed stair on the east. The
// short walk through each recess ends at its actual back wall. Leave
// the original sampled approaches, their choice and timing intact.
export const FIRE_DOORS = {
  west: { wall: 1, u: 4.34, width: 1.8, sill: .87, depth: 1.24 },
  lobby: { wall: 1, u: 17.43, width: 1.8, sill: .836, depth: 1.24 },
  hall: { wall: 1, u: 23.49, width: 1.8, sill: .757, depth: 1.24 },
  shop: { wall: 1, u: 29.68, width: 1.8, sill: .691, depth: 1.24 },
  stair: { wall: 15, u: 1.03, width: 1.48, sill: .278, depth: .54 },
  pump: { wall: 10, u: 3.16, width: 1.6, sill: .247, depth: 1.9 },
  yard: { wall: 10, u: 14.65, width: 1.8, sill: .217, depth: 1.9 },
} as const;

export type FireDoor = { wall: number; u: number; width: number; sill: number; depth: number };
export const MUSEUM: FireDoor = { wall: 0, u: 3.79, width: 1.48, sill: .396, depth: 1.36 };

export const PUMP_FLOOR = { lip: .332, flat: .468, run: 3.7, depth: 9.62 } as const;

// The public pavement falls away sharply from the south to the east.
// For each doorway, list the breaks in the paving slope along the
// outer edge, height there and height inside by the glass. Match the
// built street surface in both detail levels. There are no steps on
// these approaches. The garage's middle roller has no pedestrian door.
export function landing(door: FireDoor | undefined, a: number, b: number) {
  switch (door) {
    case MUSEUM:
      return [[a, .579, .568], [2.93, .422, .427], [3.75, .389, .403], [5.62, .281, .396], [b, .299, .396]];
    case FIRE_DOORS.west:
      return [[a, .853, .87], [b, .858, .87]];
    case FIRE_DOORS.lobby:
      return [[a, .824, .861], [16.66, .839, .855], [17.8, .807, .836], [b, .78, .836]];
    case FIRE_DOORS.hall:
      return [[a, .777, .772], [24.1, .752, .757], [b, .72, .757]];
    case FIRE_DOORS.shop:
      return [[a, .704, .706], [b, .628, .691]];
    case FIRE_DOORS.stair:
      return [[a, .264, .278], [b, .279, .278]];
    case FIRE_DOORS.pump:
      return [[a, .226, .285], [1.76, .269, .341], [3.42, .232, .332], [b, .206, .28]];
    case FIRE_DOORS.yard:
      return [[a, .21, .217], [15.2, .212, .217], [b, .199, .217]];
    default:
      return [[a, .205, PUMP_FLOOR.lip], [b, .208, PUMP_FLOOR.lip]];
  }
}

const doors = Object.values(FIRE_DOORS).map(({ wall, u, depth }) => {
  const i = 2 * wall, j = (i + 2) % ring.length, dx = ring[i] - ring[j], dz = ring[i + 1] - ring[j + 1];
  const len = Math.sqrt(dx * dx + dz * dz), ux = -dz / len, uz = dx / len;
  return { wall, x: ring[j] / 100 + uz * u - ux * depth, z: ring[j + 1] / 100 - ux * u - uz * depth, ux, uz, depth };
});

export function fireDoor(side: number, x: number, z: number, ox: number, oz: number) {
  let best = Infinity, at;
  for (const door of doors) if (side === door.wall) {
    const a = door.x + ox - x, b = door.z + oz - z, d = a * a + b * b;
    if (d < best) {
      best = d;
      at = { x: door.x + ox, z: door.z + oz, ux: door.ux, uz: door.uz, depth: door.depth };
    }
  }
  return at;
}
