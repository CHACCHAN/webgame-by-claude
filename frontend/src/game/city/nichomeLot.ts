// The chamfered corner at Shinjuku 2-chome. The office behind the
// cafes belongs to the tile to their south. See docs/realism/nichome.
import { USE, type Building } from './format';

const chamfer = [9750, 12391, 10226, 11458, 10941, 11021, 10106, 12582];
const narrow = [10941, 11021, 11061, 10966, 11340, 11136, 9898, 13718, 9597, 13550];
const office = [11374, -1650, 13224, -611, 12343, 948, 12737, 1169, 12631, 1357, 13021, 1576, 12488, 2525, 9854, 1045];

export type Nichome = 'chamfer' | 'narrow' | 'office';
export function nichome(corner: readonly number[] | undefined, b: Building): Nichome | undefined {
  if (corner?.[0] !== -384 || b.build !== 2 || b.roofs.length || b.town !== 49) return;
  const same = (ring: number[]) => ring.length === b.ring.length && ring.every((v, j) => b.ring[j] === v);
  if (corner[1] === 1024 && b.base === 362) {
    if (b.use === USE.shop && b.storeys === 4 && b.height === 139 && same(chamfer)) return 'chamfer';
    if (b.use === USE.mixed && b.storeys === 3 && b.height === 98 && same(narrow)) return 'narrow';
  }
  if (corner[1] === 1152 && b.base === 361 && b.use === USE.office && b.storeys === 9 && b.height === 349 && same(office)) return 'office';
}

// Door centres in metres from the end of each survey wall (Plane.u).
// The three service doors on the unphotographed back of the office
// follow the places the people already use there, avoiding the
// stacked boxes outside the east stair.
export const NICHOME = {
  main: { house: 'chamfer', wall: 1, u: 5.24, width: 1.84, sill: .162, depth: .145 },
  side: { house: 'chamfer', wall: 0, u: 2.51, width: 1.81, sill: .22, depth: .145 },
  narrow: { house: 'narrow', wall: 1, u: 1.57, width: 1.64, sill: .2, depth: .31 },
  lobby: { house: 'office', wall: 0, u: 8.126, width: 1.92, sill: .225, depth: 1.094 },
  pharmacy: { house: 'office', wall: 0, u: 17.624, width: 1.92, sill: .282, depth: .189 },
  rear: { house: 'office', wall: 6, u: 1.49, width: 1.91, sill: .215, depth: .137 },
  delivery: { house: 'office', wall: 6, u: 8.496, width: 2.16, sill: .25, depth: .137 },
  stair: { house: 'office', wall: 6, u: 21.59, width: 1.54, sill: .255, depth: .137 },
} as const;
