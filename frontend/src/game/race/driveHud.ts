import type { VehicleSim } from '../vehicle/VehicleSim';
import { torqueAt } from '../vehicle/carSpecs';
import { damp } from '../util/math';

/**
 * What the instruments and the drawn controls show of the player's vehicle (`HudState.drive`, filled once a frame):
 * only what the simulation has. Which gauges of the real vehicles stand still because the game has no such value is
 * listed in docs/METERS.md.
 */
export interface DriveHud {
  /** the accelerator and the brake as the vehicle obeys them (0…1): in reverse the game's two keys swap roles, on the
   * grid the brakes are held on */
  throttle: number;
  brake: number;
  /** what the hands ask (−1 full left … +1 full right) and where the front wheels stand (rad, + = right) */
  steer: number;
  wheel: number;
  handbrake: boolean;
  /** held on the grid */
  hold: boolean;
  /** the gearbox shifts by itself (AT), and a change is under way (the clutch is down) */
  auto: boolean;
  shifting: boolean;
  /** the driven wheels turning faster than the road (0…1), any tyre sliding (0…1), the body's slip angle (rad, + = tail
   * out to the left) */
  spin: number;
  skid: number;
  slide: number;
  /** a bike's lean (rad, + = left); the body's pitch (+ = nose up), roll (+ = right side down) and compass heading (0 = north, rad) */
  lean: number;
  pitch: number;
  roll: number;
  heading: number;
  /** acceleration in g: forward, to the right (smoothed as a gauge is) */
  gLong: number;
  gLat: number;
  /** wheels on the ground (0…4) */
  grounded: number;
  /** what the engine or the motors give (kW): the torque curve at this speed under this much throttle */
  power: number;
  /** a train: the share of the full tractive effort at the wheels (0…1) */
  effort: number;
  /** a fighter: engine speed above idle (0…1), thrust of all engines (N), lift as a share of the weight (0…1) */
  spool: number;
  thrust: number;
  lift: number;
  /** a creature's wings, out as far as this (0…1) */
  wings: number;
  /** lamps: 0 off (by day), 1 dipped, 2 main beam */
  lamps: 0 | 1 | 2;
  /** height of the road under the vehicle in the world (m) */
  height: number;
  /** since the vehicle was put on the road: metres driven, seconds passed (they stand while it is held on a grid): the
   * instruments' own, there in every mode; a race's clock is `HudState.raceTime` */
  trip: number;
  time: number;
  /** how many times a vehicle has been put on the road (`restartDrive`): with each its levers start at rest */
  start: number;
}

export const emptyDrive = (): DriveHud => ({
  throttle: 0, brake: 0, steer: 0, wheel: 0, handbrake: false, hold: false, auto: true, shifting: false, spin: 0, skid: 0, slide: 0,
  lean: 0, pitch: 0, roll: 0, heading: 0, gLong: 0, gLat: 0, grounded: 4, power: 0, effort: 0, spool: 0, thrust: 0, lift: 0, wings: 0, lamps: 0,
  height: 0, trip: 0, time: 0, start: 0,
});

const G = 9.81;
/** speed of the last call, per snapshot (the forward acceleration is its change) */
const lastSpeed = new WeakMap<DriveHud, number>();
/** no road and no wall changes a vehicle's speed faster than this (g): it has been put somewhere else */
const JUMP = 15;

/** A vehicle is put on the road: what its instruments count and smooth begins at nought. */
export function restartDrive(d: DriveHud) {
  d.trip = d.time = d.gLong = d.gLat = 0;
  d.start++;
  lastSpeed.delete(d);
}

/** Fills the snapshot from the simulation; `dt` = seconds of game time since the last call (0 while paused). */
export function fillDrive(d: DriveHud, sim: VehicleSim, dt: number, seen: { lean: number; wings: number; lamps: DriveHud['lamps'] }) {
  const inp = sim.input, reverse = sim.gear === -1 && !inp.hold && !inp.way;
  d.throttle = reverse ? inp.brake : inp.throttle;
  d.brake = inp.hold ? 1 : reverse ? inp.throttle : inp.brake;
  d.steer = inp.steer;
  d.handbrake = inp.handbrake;
  d.hold = !!inp.hold;
  d.auto = sim.autoShift;
  d.shifting = sim.shifting;
  const v = sim.forwardSpeed, moving = Math.abs(v);
  let spin = 0, skid = 0, grounded = 0;
  for (const w of sim.wheels) {
    if (w.grounded) {
      grounded++;
      if (w.skid > skid) skid = w.skid;
    }
    // (a wheel 4 m/s faster than the road, or a third faster at speed, is spinning in earnest)
    if (w.driven) spin = Math.max(spin, (Math.abs(w.angularVelocity) * w.radius - moving - 1) / Math.max(4, moving * 0.33));
  }
  d.wheel = -(sim.wheels.find((w) => w.front)?.steer ?? 0);
  d.spin = Math.min(1, Math.max(0, spin));
  d.skid = skid;
  d.grounded = grounded;
  d.slide = sim.slipAngle;
  d.lean = seen.lean;
  d.wings = seen.wings;
  d.lamps = seen.lamps;
  d.pitch = Math.asin(Math.max(-1, Math.min(1, sim.forward.y)));
  d.roll = Math.atan2(-sim.right.y, sim.up.y);
  // (+X is east, +Z south)
  d.heading = Math.atan2(sim.forward.x, -sim.forward.z);
  d.power = d.hold || d.shifting ? 0 : (torqueAt(sim.spec, sim.rpm) * d.throttle * sim.rpm * Math.PI) / 30_000;
  d.effort = sim.spec.train ? sim.traction : 0;
  d.spool = sim.spool;
  d.thrust = sim.thrust;
  d.lift = sim.liftShare;
  d.height = sim.position.y - sim.rideHeight;
  if (dt > 0) {
    const a = (v - (lastSpeed.get(d) ?? v)) / dt / G;
    lastSpeed.set(d, v);
    d.gLong = damp(d.gLong, Math.abs(a) > JUMP ? 0 : Math.max(-3, Math.min(3, a)), 10, dt);
    // (yaw rate + = turning left: the acceleration points left)
    d.gLat = damp(d.gLat, (-sim.yawRate * v) / G, 10, dt);
    d.trip += moving * dt;
    if (!d.hold) d.time += dt;
  }
}
