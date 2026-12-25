import type { CarId } from '../vehicle/carSpecs';
import type { RidePose } from '../vehicle/ride';
import { clamp, smoothstep } from '../util/math';
import type { CarRig } from './CarModel';

// Usable travel (m) from the loaded hubs. Fitted to the swept tyre against
// the exposed upper arch of each packed car, excluding the inner returns.
// Recheck these when changing a shell, tyre or wheel pivot.
// (tools/blender/cars/wheelhouse.py reads them from here)
export const ARCH: Partial<Record<CarId, readonly [front: number, rear: number]>> = {
  shiden: [0.045, 0.056], hayate: [0.034, 0.068], s15: [0.048, 0.036],
  supra: [0.042, 0.028], raijin: [0.042, 0.031], r34: [0.024, 0.018],
  u9: [0.034, 0.060], su7: [0.034, 0.035],
  cybertruck: [0.074, 0.125], // under its black flares
};

// Round the first contact over 6 mm. The slope grows from 0 to 1.
const BAND = 0.003;
function stop(excess: number) {
  return excess <= -BAND ? 0 : excess >= BAND ? excess : (excess + BAND) ** 2 / (4 * BAND);
}

// Let each angular spring take up an eighth of the imbalance at its
// lever arm. Retain at least half its deflection and never reverse it.
function relief(drop: number, difference: number) {
  return clamp(difference / 8, Math.min(0, drop * 0.5), Math.max(0, drop * 0.5));
}

/** Visual bump stops. Keep the wheels exactly on their measured contacts.
 * Use the same instantaneous pose in live play and on a replay seek. */
export function poseShell(rig: CarRig, id: CarId, p: RidePose, steer: number) {
  const { body, wheels } = rig;
  const arch = rig.fromModel && ARCH[id];
  if (!arch) {
    body.rotation.set(p.pitch, 0, p.roll);
    return;
  }

  // +X left, +Z forward. Small angles. At the front the tread shoulder
  // sweeps across the lip as the car rolls (effective arm 88% of the
  // hub offset, from the fitted profiles). At the unsteered rear the
  // loaded wheel tucks inside it, so fit the limit to axle travel alone.
  const hub = wheels[0].pivot.position;
  const x = hub.x * 0.88, z = hub.z;
  const pitch = z * p.pitch, roll = x * p.roll;
  // Allow for contact away from the hub plane at extreme pitch.
  const margin = 0.42 * Math.max(0, Math.abs(p.pitch) - 0.01);
  const front = arch[0] - margin;
  // The S15's leading and trailing edges have different clearances.
  const left = stop(p.travel[0] + pitch - roll - front - (id === 's15' ? 0.003 * smoothstep(0.22, -0.05, steer) : 0));
  const right = stop(p.travel[1] + pitch + roll - front - (id === 's15' ? 0.003 * smoothstep(0.22, -0.05, -steer) : 0));
  const rear = stop(Math.max(p.travel[2], p.travel[3]) - pitch - arch[1] + margin);

  const dp = relief(pitch, Math.max(left, right) - rear);
  const dr = relief(roll, right - left);
  body.rotation.set(p.pitch - dp / z, 0, p.roll - dr / x);
  // Clear every stop with one translation of the rigid shell. Even for
  // one loaded corner at least 3/4 of its excess remains as lift.
  body.position.y = Math.max(left - dp + dr, right - dp - dr, rear + dp);
}
