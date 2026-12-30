// The retail frontage of -4_1/2 projects onto the pavement of -4_0/14.
// Keep the walking worker independent of the mesh and of the shop dice.
import { USE, type Building } from './format';

const ring = [7709,2183, 9299,-1944, 11373,-1098, 9675,2870];
const dx = (ring[4] - ring[6]) / 100, dz = (ring[5] - ring[7]) / 100;
const length = Math.sqrt(dx*dx + dz*dz), ux = -dz / length, uz = dx / length;

// The phone shop's doors stand open at u = 32.499 .. 35.856 m.
// The neighbouring shop is shut. Use both sides of the open span,
// keeping the original samples, service rates and destination choices.
export function narukoDoor(corner: readonly number[], b: Building, wall: number, x: number, z: number, ox: number, oz: number) {
  if (corner[0] !== -1792 || corner[1] !== 512 || b.town !== 84 || b.use !== USE.office || wall !== 2 ||
      b.base !== 324 || b.height !== 547 || b.storeys !== 14 || b.build !== 2 ||
      b.ring.length !== ring.length || !ring.every((p,i) => p === b.ring[i])) return;
  const bx = ox + ring[6] / 100, bz = oz + ring[7] / 100;
  const u = (x-bx)*uz - (z-bz)*ux;
  if (u < 31.393 || u > 42.811) return;
  const target = u < 34.18 ? 33.59 : 34.78, depth = .3;
  return { x: bx + target*uz - depth*ux, z: bz - target*ux - depth*uz, ux, uz, depth };
}
