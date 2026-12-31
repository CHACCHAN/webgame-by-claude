// Shared by the roof geometry and the red lights in the far sheets.
// In the face's coordinates, u runs south and d west. Heights in m.
import type { Building } from './format';

export function isWestStationBlock(b: Building) {
  const p = b.ring;
  // Coordinates in cm. Check both breaks in height, the roof slab
  // under the cranes and the outline before replacing two shop faces.
  const roof = (height: number, j: number, x: number, z: number, u: number, v: number) =>
    b.roofs.some(({ring,y}) => y.length===1 && y[0]===height &&
      ring[j]===x && ring[j+1]===z && ring[j+2]===u && ring[j+3]===v);
  return b.build === 2 && b.storeys === 14
    && b.base === 375 && b.height === 419 && p.length === 78
    && p[28] === 5136 && p[29] === 9801 && p[30] === 7447 && p[31] === -1608
    && p[32] === 7090 && p[33] === -4649 && b.roofs.length === 66
    && roof(351,0,6606,2540,7447,-1608) && roof(500,4,5728,6876,6606,2540)
    && roof(647,0,5729,6875,5793,6888) && roof(647,2,5439,8638,5361,8690)
    && roof(500,6,5136,9801,5361,8690) && roof(326,18,6686,2557,7528,-1596)
    && roof(569,0,9240,4882,9162,4934) && roof(569,0,9686,11137,9622,11077);
}

export const CRANES = [
  { u: 25.12, d: -9, turn: 62.76, reach: 18.58, rise: 18.73, spread: 1, hook: 9.7 },
  { u: 34.86, d: -13, turn: 55.4, reach: 13.64, rise: 12.72, spread: .739, hook: 8.5 },
] as const;

// Roofs 14/51 at the crest of the lift, and 10/18 behind. The latter
// are 7.8 m lower. Assuming a flat roof leaves four lamps in the air.
// [u, d, bottom of stanchion, height of light above it]
export const WEST_LIGHTS = [
  [86.98,-.285,64.7,1.15], [104.45,-.285,64.7,1.15],
  [60.48,-29.93,56.9,1.15], [118.4,-46.52,56.9,1.15],
  ...CRANES.map(({u,reach,d,turn,rise}) => [u-reach,d+1.58,turn+rise,.62]),
] as const;

export function westStationLamps(b: Building, out: number[], dx: number, dz: number) {
  const ring = b.ring;
  const x = ring[28]-ring[30], z = ring[29]-ring[31], length = Math.hypot(x,z);
  for (const [u,d,h,rise] of WEST_LIGHTS) {
    out.push(dx+ring[30]/100+(x*u-z*d)/length, b.base/10+h+rise,
      dz+ring[31]/100+(z*u+x*d)/length, -1);
  }
}
