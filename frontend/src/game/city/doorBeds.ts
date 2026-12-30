// Two entrances stand outside the list used to landscape their tile.
// All coordinates are metres along the wall as built by Plane. The
// worker knows the neighbouring outline but has no shops for that tile.
import { Plane } from './shops';
import type { Spots } from './things/spots';

type Fronts = Pick<Spots, 'kept' | 'shops'>;

function apron(ax: number, az: number, bx: number, bz: number, zero: number, a: number, b: number) {
  const f = new Plane(ax, az, bx, bz, zero, Math.hypot(ax - bx, az - bz));
  // bankGreen leaves 0.55 m either side of a kept strip. Allow for
  // the whole crown of a bank azalea (0.58 × 1.7 × 1.18 m).
  const extra = 1.17 - 0.55;
  return { f, u0: a - extra, u1: b + extra, o0: 0, o: 7 };
}

// -3_0/8 #12. Both the model and its plain version have two steps.
const back = apron(8.57, 94.42, 17.43, 63.17, 36, 2.279, 4.039);
// -4_1/2 #10 as seen from -4_0/14 (128 m north). The phone shop
// and both leaves of the shutter open onto the same tiled slope.
const shops = apron(113.73, 117.02, 96.75, 156.70, 32.4, 31.3932, 42.8104);

export function slopeShops([x,z]: readonly [number, number]) {
  return x === -1792 && z === 384 ? shops : undefined;
}

/** Only planting and the soil mask. Leave the real Spots for strew. */
export function doorBeds(corner: readonly [number, number], fronts: Fronts | undefined): Fronts | undefined {
  const strip = slopeShops(corner) ?? (corner[0] === -1536 && corner[1] === 256 ? back : undefined);
  if (!strip) return fronts;
  return { shops: fronts?.shops ?? [], kept: [...(fronts?.kept ?? []), strip] };
}
