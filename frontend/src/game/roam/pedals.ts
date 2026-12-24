import type { VehicleInput, VehicleSim } from '../vehicle/VehicleSim';

/**
 * The pedals of a vehicle nobody drives at the moment: behind a menu, in the dark between two places, or left standing
 * at the kerb. `VehicleSim` reads the pedals as the player's keys: in reverse the two have swapped parts.
 */

/** The brakes on: softly while it rolls, whichever way, and to stay where it stands then. */
export function rest(sim: VehicleSim, input: VehicleInput) {
  const slow = Math.abs(sim.forwardSpeed) < 1.5, back = sim.gear === -1 && !input.way;
  // (a train's whole service brake is less than a third of a car's)
  const foot = sim.spec.train ? 0.8 : slow ? 0.25 : 0.35;
  input.throttle = back ? foot : 0;
  input.brake = back ? 0 : foot;
  // (on a train that is the emergency brake: a driver who stops leaves a brake notch in)
  input.handbrake = slow && !sim.spec.train;
  input.park = true;
}

/** It stands and nobody touches anything: it stays there, as a driver leaves it (a train rolled off down a street by itself). */
export function stand(sim: VehicleSim, input: VehicleInput) {
  input.park = false;
  if (Math.abs(sim.forwardSpeed) > 0.5 || input.handbrake || Math.max(input.throttle, input.brake) > 0.02) return;
  // (a tank turns on the spot by its steering alone)
  if (!sim.spec.tank || Math.abs(input.steer) < 0.02) rest(sim, input);
}
