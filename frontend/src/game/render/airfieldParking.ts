import { Matrix4 } from 'three';
import { EDWARDS_FIELD as field, edwardsFrame, edwardsHeight } from '../track/courseDesign';

// Positions of stationary equipment are also the source for contact shade in
// the concrete. Coordinates are metres along 04R (a) and to its left (b).
export const equipment = {
  Rescue: { length: 10.2, width: 3.25, track: 1.42, radius: 0.61, axles: [-3.18, 1.7, 3.22] },
  Tanker: { length: 12.9, width: 2.76, track: 1.23, radius: 0.53, axles: [-5.65, 2.45, 3.9] },
  Escort: { length: 5.2, width: 2.32, track: 1.09, radius: 0.42, axles: [-1.68, 1.68] },
  Tug: { length: 3.8, width: 1.92, track: 0.90, radius: 0.37, axles: [-1.22, 1.22] },
  Cart: { length: 2.6, width: 1.45, track: 0.69, radius: 0.24, axles: [-0.88, 0.88] },
} as const;

export type Equipment = keyof typeof equipment;
export interface Parked { type: Equipment; a: number; b: number; yaw: number }
// Both sites face the runway across the parallel taxiway. Keep the buildings,
// observation mast and waiting truck outside the clear strip.
export const fireStation = { a: 1320, b: field.taxiway + 95, forecourt: 24 };
export const observationPost = { a: 112, b: field.taxiway + 77, forecourt: 14 };
export const fuelFarm = { a: 780, b: field.taxiway + 125, forecourt: 45 };
export const jetBays = [0, 1, 2, 3, 5, 6, 7, 8, 9];

export function parkedEquipment(lane: number) {
  const { a0 } = field.apron;
  const vehicles: Parked[] = [
    ...[-15, 5].map((d) => ({ type: 'Rescue' as const, a: fireStation.a + d, b: fireStation.b - fireStation.forecourt, yaw: 0 })),
    { type: 'Rescue', a: observationPost.a + 24, b: observationPost.b - observationPost.forecourt, yaw: -0.3 },
    { type: 'Tanker', a: a0 + 305, b: lane + 77.2, yaw: 0.15 - Math.PI / 2 },
    { type: 'Tanker', a: a0 + 675, b: lane + 85.2, yaw: -0.3 - Math.PI / 2 },
    { type: 'Escort', a: a0 + 365, b: lane + 62, yaw: 0.4 },
  ];
  for (const k of jetBays) {
    const a = a0 + 33 + k * 66;
    if (k % 2 === 0) vehicles.push({ type: 'Tug', a: a - 14.5, b: lane + 71.5, yaw: 0.22 });
    vehicles.push({ type: 'Cart', a: a + 13.5, b: lane + 74, yaw: -0.35 });
  }
  return vehicles;
}

/** The origin of each model sits on the concrete. Grade the chassis in the field
 * frame, after turning it on its spot. */
export function parkedTransform({ a, b, yaw }: Omit<Parked, 'type'>, lift: number) {
  const [x, z] = edwardsFrame().at(a, b);
  const grade = Math.atan((field.top - field.lake) / field.runway.length);
  return new Matrix4().makeRotationY(Math.PI - field.bearing * Math.PI / 180)
    .multiply(new Matrix4().makeRotationX(grade)).multiply(new Matrix4().makeRotationY(yaw))
    .setPosition(x, edwardsHeight(a) + lift, z);
}

// The designation atlas stores paint in red, the broad loss of skylight
// in green and tyre contacts in blue. Each band covers three bays, with
// the fire bays and observation post in the fifth band, fuel in the sixth.
export const PARKING = { metres: 198, depth: 50, bands: 6, centre: 78 };

export function yardPoint(a: number, b: number) {
  const site = a < (observationPost.a + fuelFarm.a) / 2 ? observationPost :
    a > (fuelFarm.a + fireStation.a) / 2 ? fireStation : fuelFarm;
  const offset = site === fuelFarm ? 5.5 : site === fireStation ? 4.25 : 4.75;
  return [offset * PARKING.metres + a - site.a, site.b - site.forecourt - b];
}

export function paintParking(g: CanvasRenderingContext2D, lane: number, vehicles: readonly Parked[]) {
  const { metres, depth, bands, centre } = PARKING;
  const sx = g.canvas.width / metres, sy = g.canvas.height / (depth * bands);
  g.save();
  g.globalCompositeOperation = 'lighter';
  function stamp(along: number, lat: number, yaw: number, length: number, width: number, strength: number, contact = false) {
    const row = Math.floor(along / metres);
    const x = (along - row * metres) * sx, y = ((row + 0.5) * depth - lat) * sy;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    // X points away from the runway (+b) before yaw. Z follows +a.
    g.setTransform(-sx * length * s, sy * length * c, sx * width * c, sy * width * s, x, y);
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    const rgb = contact ? '0,0,255' : '0,255,0';
    grad.addColorStop(0, `rgba(${rgb},${strength})`);
    grad.addColorStop(0.48, `rgba(${rgb},${strength * 0.81})`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = grad;
    g.fillRect(-1, -1, 2, 2);
  }
  for (const { type, a, b, yaw } of vehicles) {
    const [u, v] = type === 'Rescue' ? yardPoint(a, b) : [a - field.apron.a0, lane + centre - b];
    const spec = equipment[type];
    const shift = type === 'Tanker' ? -0.86 : 0;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    stamp(u - s * shift, v - c * shift, yaw, spec.length * 0.66, spec.width * 0.85, 0.68);
    for (const x of spec.axles) for (const z of [-spec.track, spec.track]) {
      stamp(u - s * x + c * z, v - c * x - s * z, yaw, spec.radius + 0.32, spec.radius + 0.16, 0.98, true);
    }
  }
  // A broad loss of skylight under the wings and the canopy and a compact
  // footprint at each tyre. The F-15's forward axis is -b, its left is +a.
  for (const k of jetBays) {
    const u = 33 + k * 66;
    stamp(u, -1.2, 0, 10.5, 4.25, 0.38);
    stamp(u, 2.74, 0, 0.79, 0.61, 1, true);
    for (const x of [-1.36, 1.36]) stamp(u + x, -2.71, 0, 0.93, 0.65, 1, true);
    stamp(u + 9.2, 3.2, Math.PI / 2, 2.4, 1, 0.7);
    stamp(u - 11.5, -5, 0, 0.78, 0.76, 0.76);
    if (k > 2) continue;
    stamp(u, -1, 0, 16.4, 17.1, 0.48);
    for (const x of [-10, 10]) for (const z of [-10.5, 10.5]) stamp(u + z, -1 - x, 0, 1.3, 1.3, 0.85);
  }
  const [x, y] = yardPoint(observationPost.a, observationPost.b);
  stamp(x, y, 0, 6, 8.9, 0.42);
  const [front, apron] = yardPoint(fireStation.a, fireStation.b - 14);
  stamp(front, apron, 0, 5.4, 28, 0.43);
  const [pump, pad] = yardPoint(fuelFarm.a, fuelFarm.b - 41);
  stamp(pump, pad, 0, 7.8, 9.5, 0.61);
  g.restore();
}
