// The sign frames on the two ramps at Yotsuya 4. Tokyo ward cloud
// 09LD1753. Positions in metres in the two adjacent tiles, with the
// same footprints for the walking and drawing workers.
import { KIND, LEVEL, type Tile } from './format';
import { refuge } from './yotsuyaCurbLot';

type Mast = readonly [x: number, z: number, radius: number];
export interface DisplayLot {
  masts: readonly Mast[];
  bank?: readonly [x: number, z: number, endX: number, endZ: number, radius: number];
}

// Keep both southern legs of the spans on the island in the game.
// From both incoming lanes the two small signs must separate in
// projection, clear of the near leg of the instrument frame.
export const outbound: DisplayLot = {
  masts: [
    [89.25, 106.12, .215], [93.15, 121.78, .215],
    [94.82, 105.80, .13], [98.57, 120.96, .14],
    [94.19, 122.04, .06], [98.30, 120.43, .06],
  ],
};
export const inbound: DisplayLot = {
  masts: [[91.86, 5.14, .215], [92.90, 4.52, .06]],
  bank: [89.2, 5.75, 96, 4.11, .69],
};

function lane(t: Tile, index: number, offset: number, path: number[]) {
  const l = t.lines[index];
  return l?.level === LEVEL.ground && l.width === 15 && path.every((v, i) => l.pts[offset + i] === v);
}

export function displayLot(x: number, z: number, t: Tile) {
  if (x !== 384 || (z !== 1280 && z !== 1408)) return;
  if (z === 1280) {
    if (t.borders.at(-1) !== refuge ||
      !lane(t, 2, 0, [8721, 11925, 9734, 11722, 10709, 11517]) ||
      !lane(t, 8, 2, [10273, 12077, 8911, 12402, 7271, 12800])) return;
  } else {
    const edge = t.borders[59];
    if (edge?.left !== KIND.road || edge.right !== KIND.tarred ||
      ![9870, 225, 10082, 175].every((v, i) => edge.pts[i] === v) ||
      !lane(t, 5, 0, [9733, 94, 8856, 319, 7203, 754])) return;
  }
  const lot = z === 1280 ? outbound : inbound;
  if (!t.props.some((p) => p.level === LEVEL.ground &&
    lot.masts.some(([x, z]) => Math.hypot(p.x / 100 - x, p.z / 100 - z) < .6))) return lot;
}
