// The civic centre between Shinjuku-dori and the tunnel portal.
// Keep this match available in the walking worker without any meshes.
import { USE, type Building } from './format';

const ring = [-1616, 11552, -1093, 10142, -628, 8824, -330, 8024, 614, 8255, 605, 8370,
  1848, 8681, 1890, 8567, 6323, 9661, 6237, 10037, 7483, 10364, 7347, 10805];

export function yotsuya(corner: readonly number[] | undefined, b: Building) {
  return corner?.[0] === 384 && corner[1] === 1280 && b.town === 32 && b.use === USE.school &&
    b.base === 327 && b.height === 594 && b.storeys === 13 && b.build === 2 && !b.roofs.length &&
    ring.length === b.ring.length && ring.every((q, i) => q === b.ring[i]);
}

// Distances along each survey wall as in Plane.u. The pavement climbs
// over two metres from the stair at the fork to the west entrance.
// Service doors fill in the approaches the survey generates beside the
// photographed openings. Their exact positions are estimates.
export const YOTSUYA = {
  delivery: { wall: 0, u: 4.33, width: 2.35, sill: 2.16, depth: .33 },
  west: { wall: 1, u: 4.27, width: 2.8, sill: 2.19, depth: 2.48 },
  westSide: { wall: 1, u: 1.48, width: 1.8, sill: 2.19, depth: 2.48 },
  court: { wall: 5, u: 7.44, width: 2.4, sill: 1.64, depth: 1.34 },
  east: { wall: 7, u: 3.41, width: 1.87, sill: .574, depth: .09 },
  north: { wall: 7, u: 15.51, width: 2.56, sill: .907, depth: .79 },
  northSide: { wall: 7, u: 21.92, width: 2.55, sill: 1.062, depth: .79 },
  service: { wall: 7, u: 31.32, width: 1.92, sill: 1.23, depth: .14 },
  goods: { wall: 7, u: 38.43, width: 2.5, sill: 1.388, depth: .26 },
  garage: { wall: 9, u: 11.46, width: 1.74, sill: .579, depth: .98 },
  stair: { wall: 9, u: 5.1, width: 1.58, sill: .54, depth: .85 },
} as const;

export type YotsuyaDoor = typeof YOTSUYA[keyof typeof YOTSUYA];

const doors = Object.values(YOTSUYA).map(({ wall, u, depth }) => {
  const i = 2 * wall, j = (i + 2) % ring.length;
  const dx = ring[i] - ring[j], dz = ring[i + 1] - ring[j + 1], L = Math.sqrt(dx * dx + dz * dz);
  const ux = -dz / L, uz = dx / L;
  return { wall, x: ring[j] / 100 + uz * u - ux * depth, z: ring[j + 1] / 100 - ux * u - uz * depth, ux, uz, depth };
});

// Visiting the blank end of a block leads round to the same entrance
// as the neighbouring frontage. Keep the walking strip's original
// sample and timetable, changing only the last approach to the door.
export function yotsuyaDoor(side: number, x: number, z: number, ox: number, oz: number) {
  const wall = side === 2 ? 1 : side === 3 ? 5 : side === 8 || side === 10 ? 9 : side;
  let best = Infinity, at;
  for (const door of doors) {
    if (door.wall !== wall) continue;
    const a = door.x + ox - x, b = door.z + oz - z, d = a * a + b * b;
    if (d >= best) continue;
    best = d;
    at = { x: door.x + ox, z: door.z + oz, ux: door.ux, uz: door.uz, depth: door.depth };
  }
  return at;
}
