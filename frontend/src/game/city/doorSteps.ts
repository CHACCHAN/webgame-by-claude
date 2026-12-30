import { onHalcApron } from './halcPlan';

// Shared by the cast concrete in doorThresholds.ts and the drawn feet.
// In metres from the wall. Treads run from the threshold outwards.
export interface Flight {
  a: number;
  b: number;
  bottom: number;
  treads: readonly (readonly [edge: number, level: number])[];
}

export const service: Flight = { a: 2.279, b: 4.039, bottom: -.85, treads: [[.34,-.22],[.59,-.365]] };
export const phone: Flight = { a: 32.45, b: 35.9, bottom: .5, treads: [[.25,1.19],[.51,1.015]] };
export const left: Flight = { a: 37.2418, b: 40.0261, bottom: .9, treads: [[.17,1.66],[.44,1.49]] };
export const right: Flight = { a: left.b, b: 42.8104, bottom: 1.25, treads: [[.17,2.23],[.44,2.06],[.71,1.89]] };

function wall(ax: number, az: number, bx: number, bz: number, zero: number) {
  const length = Math.hypot(ax-bx, az-bz);
  return { bx, bz, zero, rx: (ax-bx)/length, rz: (az-bz)/length };
}
const back = wall(-1527.43, 350.42, -1518.57, 319.17, 36);
const front = wall(-1678.27, 501.02, -1695.25, 540.7, 32.4);

/** Height of the picture only. Don't change the way somebody avoids
 * a car or where the next half second will look for his pavement. */
export function onDoorstep(x: number, y: number, z: number, relieved: boolean) {
  if (x > -1086 && x < -980 && z > 815 && z < 853 && y > 35.8 && y < 38.8)
    return onHalcApron(x, y, z);
  const f = relieved && x > -1521 && x < -1518 && z > 321 && z < 324 ? back
    : x > -1683 && x < -1677 && z > 501 && z < 512 ? front : null;
  if (!f) return y;
  const dx = x - f.bx, dz = z - f.bz;
  const u = dx*f.rx + dz*f.rz, d = dz*f.rx - dx*f.rz;
  const steps = f === back ? service : u < phone.b ? phone : u < left.b ? left : right;
  // Inside the open doorway the last 35 cm are where a person comes
  // into view (atDoor in trips.ts). Carry the level back that far and
  // another 5 cm so the shoes don't spring up at the 30 cm reveal.
  // The street side still ends exactly at the outermost nosing.
  if (u < steps.a || u > steps.b || d < (steps === phone ? -.7 : steps === service ? 0 : -.16) ||
      y < f.zero + steps.bottom || y > f.zero + steps.treads[0][1]) return y;
  for (let k = steps.treads.length - 1; k >= 0; k--) {
    const [edge, level] = steps.treads[k], top = f.zero + level;
    if (d > edge) break;
    // Roll onto the nosing over the last part of a shoe length.
    const t = Math.min(1, (edge - d) / .08);
    if (top > y) y += (top - y) * t*t*(3 - 2*t);
  }
  return y;
}
