import { clamp, lerp, smoothstep } from '../util/math';

/** World metres, [x, z]. A building's origin is at grade (its footing extends below it).
 * yaw rotates its local +Z (the lake face of a hotel, the entrance of a house) about world Y. */
export type TownPoint = readonly [x: number, z: number];

/** One boundary for the earthwork and for planting. Reject most queries at the bounding box. */
function site<const P extends readonly TownPoint[]>(outline: P) {
  const xs = outline.map(([x]) => x), zs = outline.map(([, z]) => z);
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...zs), bottom = Math.max(...zs);
  const distance = (x: number, z: number, reach: number) => {
    if (x < left - reach || x > right + reach || z < top - reach || z > bottom + reach) return Infinity;
    let inside = false, d2 = Infinity;
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
      const [ax, az] = outline[j], [bx, bz] = outline[i];
      const dx = bx - ax, dz = bz - az, px = x - ax, pz = z - az;
      if ((az > z) !== (bz > z) && px < dx * pz / dz) inside = !inside;
      const t = clamp((px * dx + pz * dz) / (dx * dx + dz * dz), 0, 1);
      d2 = Math.min(d2, (px - dx * t) ** 2 + (pz - dz * t) ** 2);
    }
    return inside || d2 < 1e-16 ? 0 : Math.sqrt(d2);
  };
  return { outline, distance };
}

const townLevel = 347.6;
const shore = [
  [-158, 1005], [-150, 984], [-138, 970], [-110, 974], [-75, 977],
  [-40, 980], [-5, 982], [22, 984], [40, 988],
] as const;

/** The vertical face belongs to the revetment mesh. Tuck the 4 m terrain grid beneath
 * it so soil doesn't cover the face above water. At either headland keep the natural bank. */
function bank(x: number, z: number, height: number) {
  const front = smoothstep(-141, -125, x) * smoothstep(33, 12, x);
  if (!front) return height;
  for (let i = 1; i < shore.length; i++) {
    const [ax, az] = shore[i - 1], [bx, bz] = shore[i];
    if (x > bx) continue;
    const inland = z - lerp(az, bz, (x - ax) / (bx - ax));
    const slope = townLevel - 4 + 2 * Math.max(-3, inland);
    return lerp(height, Math.min(height, slope), front * smoothstep(-23, -5, inland));
  }
  return height;
}

/** The street behind the hotel meets the right shoulder via the side street at s = 2660.
 * The last leg of each access runs to track.pointAt(s, side * (track.width[s] / 2 + SHOULDER)). */
export const KIRIFURI_TOWN = {
  level: townLevel,
  bank,
  shore,
  ...site([
    ...shore,
    // Along the outside of the right shoulder, from the bend to the runoff.
    [34.65, 989.56], [24.88, 993.8], [15.49, 998.83], [6.57, 1004.62], [-1.76, 1010.89],
    [-9.65, 1017.32], [-55.84, 1055.62], [-70, 1046], [-100, 1040], [-130, 1036], [-152, 1028],
  ]),
  hotel: { x: -95, y: townLevel, z: 988, yaw: Math.PI },
  houses: [
    { x: -143, y: townLevel, z: 1022, yaw: Math.PI },
    { x: -100, y: townLevel, z: 1028, yaw: Math.PI },
    { x: -124, y: townLevel, z: 1017, yaw: Math.PI },
    { x: -82, y: townLevel, z: 1029, yaw: Math.PI },
    { x: -67, y: townLevel, z: 1017, yaw: Math.PI },
    { x: -25, y: townLevel, z: 1013, yaw: Math.PI - 0.1 },
  ],
  lane: [[-150, 1003], [-62, 1003], [-42, 1003], [5, 997]],
  access: { s: 2660, side: 1, from: [-42, 1003], via: [-33, 1034] },
} as const;

const f1Level = 353.6;
const hotelB = { x: 515.7, y: f1Level, z: 834.7, yaw: -Math.PI + 0.1663 };

/** F1 in plan. Local +X follows the race road, +Z points to the forecourt, road and lake. */
export function f1Point(x: number, z: number): TownPoint {
  const c = Math.cos(hotelB.yaw), s = Math.sin(hotelB.yaw);
  return [hotelB.x + x * c + z * s, hotelB.z - x * s + z * c];
}

export const KIRIFURI_F1 = {
  level: f1Level,
  hotel: hotelB,
  ...site([
    // Left shoulder, s = 1995…2070, then behind the hotel.
    [552.08, 803.67], [535.12, 808.39], [517.02, 812.02], [495.26, 815.66], [477.5, 818.61],
    f1Point(35, -16), f1Point(-39, -16),
  ]),
  forecourt: [f1Point(-32, 9), f1Point(-32, 21), f1Point(32, 21), f1Point(32, 9)],
  access: { s: 2035, side: -1, from: f1Point(0, 21) },
} as const;

/** Both developed sites, including a margin in metres for crowns or verge planting. */
export function inKirifuriTown(x: number, z: number, margin = 0) {
  return KIRIFURI_TOWN.distance(x, z, margin) <= margin || KIRIFURI_F1.distance(x, z, margin) <= margin;
}
