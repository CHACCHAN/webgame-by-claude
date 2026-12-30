// Entrances that stand outside the list used to landscape their tile.
// All coordinates are metres along the wall as built by Plane. The
// worker knows the neighbouring outline but has no shops for that tile.
import type { Building } from './format';
import { isGrandTower } from './grandTowerPlan';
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

// -4_0/14 #6. The visitor strips turn away from the eastern frontage
// toward the north. Clear 40 cm on each side of the actual paths as
// well as the azalea crowns. See tools/city/grand-tower.ts --doors.
const grand = [
  [1.198,2.725,.027],[11.748,13.251,.023],[19.843,19.843,.011],[24.338,26.844,.011],
  [32.351,32.351,.011],[35.844,35.844,.011],[44.532,44.532,-.013],[49.112,49.112,-.173],
  [58.807,58.807,-.377],[63.624,63.624,-.377],
].map(([a,b,sine])=>{
  const dx = 38.42, dz = -93.61, length = Math.hypot(dx,dz), cos = Math.sqrt(1-sine*sine);
  const rx = dx/length, rz = dz/length;
  const x = 15.77+rx*a, z = 121.63+rz*a;
  return apron(x+rx*cos+rz*sine,z+rz*cos-rx*sine,x,z,26.4,-.4,(b-a)*cos+.4);
});

// The pavement also carries people along this frontage. Each survey
// station is a strip starting u metres from the corner, left to right
// as seen from the road, with the walking width [a,b] from the glass.
const path = [
  [3.4,2.24,5.12],[9.3,2.06,4.54],[15.2,1.91,4.36],[21.1,1.6,4.98],
  [27,2.68,5.36],[32.9,2.66,5.37],[38.8,2.73,5.83],[44.7,3.10,6.11],
  [54.85,6.95,8.54],[56.2,5.12,6.81],[58.61,8.23,9.71],
].map(([u,a,b])=>{
  const length = Math.hypot(38.42,-93.61),rx = 38.42/length,rz = -93.61/length;
  const x = 15.77+rx*u, z = 121.63+rz*u;
  return apron(x+rz,z-rx,x,z,26.4,-b,-a);
});

/** Only planting and the soil mask. Leave the real Spots for strew. */
export function doorBeds(corner: readonly [number, number], fronts: Fronts | undefined, houses?: readonly Building[]): Fronts | undefined {
  const strip = slopeShops(corner) ?? (corner[0] === -1536 && corner[1] === 256 ? back : undefined);
  if (!strip) return fronts;
  const kept = [...(fronts?.kept ?? []), strip];
  if (strip===shops && houses?.some(isGrandTower)) kept.push(...grand,...path);
  return { shops: fronts?.shops ?? [], kept };
}
