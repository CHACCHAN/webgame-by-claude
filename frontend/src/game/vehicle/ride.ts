import type { CarSpec } from './carSpecs';
import type { WheelState } from './VehicleSim';
import { lerp } from '../util/math';

/** Tyre forces enter the rigid body part of the way from the contact patch to
 * its centre of mass. The remaining moment moves just the visual body shell. */
export const TYRE_FORCE_LIFT = 0.35;

/** Body angles in radians, four suspension displacements from rest in metres,
 * and continuous wheel angles, in FL, FR, RL, RR order. */
export class RidePose {
  pitch = 0;
  roll = 0;
  readonly travel = [0, 0, 0, 0];
  readonly spin = [0, 0, 0, 0];

  copy(a: RidePose) {
    this.pitch = a.pitch;
    this.roll = a.roll;
    for (let i = 0; i < 4; i++) {
      this.travel[i] = a.travel[i];
      this.spin[i] = a.spin[i];
    }
    return this;
  }

  interpolate(a: RidePose, b: RidePose, alpha: number) {
    this.pitch = lerp(a.pitch, b.pitch, alpha);
    this.roll = lerp(a.roll, b.roll, alpha);
    for (let i = 0; i < 4; i++) {
      this.travel[i] = lerp(a.travel[i], b.travel[i], alpha);
      // Unwrapped angles preserve direction and full revolutions between recordings.
      this.spin[i] = lerp(a.spin[i], b.spin[i], alpha);
    }
    return this;
  }
}

/** A spring for the visual share of pitch or roll. An implicit step keeps the
 * response stable for stiff suspensions and brief impulses over a kerb. */
class Axis {
  speed = 0;
  constructor(readonly inertia: number, readonly stiffness: number, readonly damping: number, readonly limit: number) {}

  step(angle: number, moment: number, dt: number) {
    const k = this.stiffness;
    this.speed = (this.inertia * this.speed + (moment - k * angle) * dt)
      / (this.inertia + dt * (this.damping + dt * k));
    const next = angle + this.speed * dt;
    if (Math.abs(next) <= this.limit) return next;
    this.speed = 0;
    return Math.sign(next) * this.limit;
  }
}

/** Presentation only. Sample on the fixed physics clock, including during a
 * replay recording. No value from this object enters the force calculation. */
export class RideMotion {
  readonly previous = new RidePose();
  readonly current = new RidePose();
  private readonly pitch: Axis;
  private readonly roll: Axis;
  private readonly lever: number;
  private ready = false;

  constructor(spec: CarSpec) {
    const { size, mass, wheelbase, suspension: { stiffness: k, damping: c, antiRoll } } = spec;
    const pitchArm2 = wheelbase ** 2;
    const rollArm2 = ((spec.frontTrack ?? spec.track) ** 2 + spec.track ** 2) / 2;
    // Each spring acts at half the axle spacing. The two anti-roll bars
    // respond to the full left-right difference. Inertias match VehicleSim.
    this.pitch = new Axis(mass / 12 * (size.height ** 2 + size.length ** 2) * 0.9, k * pitchArm2, c * pitchArm2, 0.025);
    this.roll = new Axis(mass / 12 * (size.height ** 2 + size.width ** 2) * 1.2, (k + 2 * antiRoll) * rollArm2, c * rollArm2, 0.04);
    this.lever = spec.comHeight * TYRE_FORCE_LIFT;
  }

  reset() {
    this.pitch.speed = this.roll.speed = this.current.pitch = this.current.roll = 0;
    this.current.travel.fill(0);
    this.previous.copy(this.current);
    this.ready = false;
  }

  step(dt: number, forwardImpulse: number, rightImpulse: number, wheels: readonly Pick<WheelState, 'radius' | 'mount' | 'length' | 'rotation'>[], rideHeight: number) {
    const { current: p } = this;
    this.previous.copy(p);
    // +Z points forward, +X left. Forward thrust lifts the nose, a left
    // turn loads the right tyres. Free wheels apply no moment.
    p.pitch = this.pitch.step(p.pitch, -forwardImpulse * this.lever / dt, dt);
    p.roll = this.roll.step(p.roll, -rightImpulse * this.lever / dt, dt);
    for (let i = 0; i < 4; i++) {
      const w = wheels[i];
      // The artist set the loaded hub height, which can differ from the
      // rolling radius. Carry only the stroke, including full droop.
      p.travel[i] = w.mount.y - w.length + rideHeight - w.radius;
      p.spin[i] = w.rotation;
    }
    if (!this.ready) {
      this.previous.copy(p);
      this.ready = true;
    }
  }
}
