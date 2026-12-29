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
