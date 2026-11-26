import { Quaternion, Vector3 } from 'three';
import type { CarSpec } from '../vehicle/carSpecs';
import { EDWARDS_AIR, jetThrust } from '../vehicle/jets';

/**
 * A vehicle's take-off after the finish on Edwards AFB:
 * - Fighters (`spec.jet`, owner 2026-11-10: 「ゴール後は自動操縦で勝手に飛んで終わり」): carried along a point-mass
 *   climb (`VehicleSim.carry`), rotating on the main wheels in full afterburner, lifting off at `JetInfo.lof`,
 *   stowing the gear in `GEAR_TIME`, climbing steeply at 12°–38° until `AWAY` seconds in the air (`gone`).
 * - Giant cockroach (`spec.creature`, Edwards AFB): sprints straight down the lakebed, pitches nose-up as its wing
 *   cases snap open and hind wings unfurl & beat (`airborne = true`), lifts off smoothly with a subtle organic insect
 *   sway, and climbs steeply into the sky until `ROACH_AWAY` seconds in the air (`gone`).
 */
export type DepartureStage = 'roll' | 'rotate' | 'climb' | 'gone';

const G = 9.81;
const DEG = Math.PI / 180;
/** the nose comes up at this rate (rad/s), to at most this attitude on the ground */
const ROTATION_RATE = 4 * DEG;
const ROTATION = 10 * DEG;
/** the attitude that carries the weight at the lift-off speed */
const LIFT_OFF_ATTITUDE = 8 * DEG;
/** the pull-up's load factor */
const PULL = 2;
/** gear: up from this height (m), in this many seconds */
const GEAR_FROM = 4;
export const GEAR_TIME = 4.5;
/** seconds in the air until it is out of the picture */
const AWAY = 26;
/** giant cockroach take-off figures (m/s, rad, s) */
const ROACH_VR = 45;
const ROACH_ROTATE_RATE = 18 * DEG;
const ROACH_ROTATION = 14 * DEG;
const ROACH_CLIMB_PATH = 26 * DEG;
const ROACH_CRUISE = 125;
const ROACH_AWAY = 18;
const _pitch = new Quaternion(), _bank = new Quaternion(), _axis = new Vector3();
const UP = new Vector3(0, 1, 0);
const FWD = new Vector3(0, 0, 1);

export class Departure {
  stage: DepartureStage = 'roll';
  /** seconds since the finish, and in the air */
  t = 0;
  airborne = 0;
  /** the body's pose and velocity (the simulation's body origin) */
  readonly position = new Vector3();
  readonly quaternion = new Quaternion();
  readonly velocity = new Vector3();
  speed = 0;
  /** height above the ground run (m), attitude and flight path angle (rad) */
  height = 0;
  pitch = 0;
  path = 0;
  /** bank angle (rad; 0 for fighters, gentle organic wing-beat sway for a flying cockroach) */
  bank = 0;
  /** landing gear 0 = down … 1 = stowed; the stabilators' nose-up command (rad) */
  gear = 0;
  elevator = 0;

  private readonly origin = new Vector3();
  private readonly dir = new Vector3();
  private readonly heading = new Quaternion();
  private along = 0;
  private rotTime = 0;
  /** the body origin's distance ahead of the main wheels: the nose comes up about them */
  private readonly arm: number;

  constructor(readonly spec: CarSpec) {
    this.arm = spec.wheelbase / 2;
  }

  /** Speed (m/s) at which the ground run ends and the nose comes up. */
  get rotationSpeed(): number {
    return this.spec.jet ? this.spec.jet.vr : ROACH_VR;
  }

  /** The ground run ends here: the body's place, its heading (rad, 0 = +Z) and its speed (m/s). */
  rotate(position: Vector3, heading: number, speed: number) {
    this.origin.copy(position);
    this.dir.set(Math.sin(heading), 0, Math.cos(heading));
    this.heading.setFromAxisAngle(UP, heading);
    this.speed = speed;
    this.along = this.height = this.pitch = this.path = this.bank = this.rotTime = 0;
    this.stage = 'rotate';
    this.pose();
  }

  step(dt: number) {
    this.t += dt;
    if (this.stage === 'roll' || this.stage === 'gone') return;
    if (!this.spec.jet) {
      this.stepCreature(dt);
      return;
    }
    const jet = this.spec.jet, w = jet.wing, mass = this.spec.mass;
    const v = Math.max(this.speed, 1);
    const q = 0.5 * EDWARDS_AIR.density * v * v;
    const mach = v / EDWARDS_AIR.sound;
    // the attitude that carries the weight at this speed (lift ∝ v² × attitude)
    const carries = (load: number) => Math.min(Math.max(LIFT_OFF_ATTITUDE * (jet.lof / v) ** 2 * load, 1.2 * DEG), 13 * DEG);
    let load = 1;
    if (this.stage === 'rotate') {
      this.pitch = Math.min(this.pitch + ROTATION_RATE * dt, ROTATION);
      this.elevator = 0.3;
      if (this.speed >= jet.lof && this.pitch >= carries(1)) this.stage = 'climb';
    } else {
      this.airborne += dt;
      const thrust = jetThrust(jet.engines, 1, 1, mach);
      const excess = (thrust - q * w.area * (w.cd0 + 0.035 * smooth(0.85, 1.05, mach))) / (mass * G);
      const want = Math.min(Math.max(Math.asin(Math.min(Math.max(excess, 0), 1)) * 0.6, 12 * DEG), 38 * DEG);
      // (the pull begins gently: the first second off the ground is flown flat)
      const rate = (((PULL - 1) * G) / v) * smooth(0.2, 1.4, this.airborne);
      const step = Math.min(Math.max(want - this.path, -rate * dt), rate * dt);
      this.path += step;
      load = 1 + (v * (step / dt)) / G;
      const attitude = this.path + carries(load);
      this.pitch += (attitude - this.pitch) * (1 - Math.exp(-dt * 3));
      this.elevator += ((step > 1e-6 ? 0.16 : 0.03) - this.elevator) * (1 - Math.exp(-dt * 4));
      if (this.height > GEAR_FROM) this.gear = Math.min(1, this.gear + dt / GEAR_TIME);
      if (this.airborne > AWAY) this.stage = 'gone';
    }
    // along the flight path: thrust in full afterburner, less the drag (gear, lift by the load, the transonic rise)
    const cl = (load * mass * G) / (q * w.area);
    const cd = w.cd0 + w.cdGear * (1 - this.gear) + 0.15 * cl * cl * (this.stage === 'rotate' ? 0 : 1) + 0.035 * smooth(0.85, 1.05, mach);
    const accel = (jetThrust(jet.engines, 1, 1, mach) - q * w.area * cd) / mass - G * Math.sin(this.path);
    this.speed = Math.max(this.speed + accel * dt, 30);
    this.along += this.speed * Math.cos(this.path) * dt;
    this.height += this.speed * Math.sin(this.path) * dt;
    this.pose();
  }

  private stepCreature(dt: number) {
    const v = Math.max(this.speed, 1);
    if (this.stage === 'rotate') {
      this.rotTime += dt;
      this.pitch = Math.min(this.pitch + ROACH_ROTATE_RATE * dt, ROACH_ROTATION);
      // wings snap open during the first ~0.35 s, then the cockroach launches into a steep insect climb
      if (this.rotTime >= 0.35 && this.pitch >= 6 * DEG) this.stage = 'climb';
    } else {
      this.airborne += dt;
      const pullRate = Math.min((2.2 * G) / v, 1.0) * smooth(0.05, 0.85, this.airborne);
      const step = Math.min(Math.max(ROACH_CLIMB_PATH - this.path, -pullRate * dt), pullRate * dt);
      this.path += step;
      const attitude = Math.min(this.path + 8 * DEG, 38 * DEG);
      this.pitch += (attitude - this.pitch) * (1 - Math.exp(-dt * 4));
      this.bank = Math.sin(this.airborne * 2.8) * (5 * DEG) * smooth(0.25, 1.4, this.airborne);
      if (this.airborne > ROACH_AWAY) this.stage = 'gone';
    }
    // converge smoothly from whatever crossing speed (45…340 m/s) to a brisk wing-powered climb
    const accel = Math.min(Math.max((ROACH_CRUISE - this.speed) * 0.14, -22), 18);
    this.speed = Math.max(this.speed + accel * dt, 35);
    this.along += this.speed * Math.cos(this.path) * dt;
    this.height += this.speed * Math.sin(this.path) * dt;
    this.pose();
  }

  private pose() {
    // (on its main wheels the centre of mass rises as the nose comes up)
    const lift = this.arm * Math.sin(Math.min(this.pitch, ROTATION));
    this.position.copy(this.origin).addScaledVector(this.dir, this.along);
    this.position.y += this.height + lift;
    // nose up = a turn about the aircraft's left wing (+X) by −pitch (and optional bank about +Z)
    _axis.set(1, 0, 0);
    this.quaternion.copy(this.heading).multiply(_pitch.setFromAxisAngle(_axis, -this.pitch));
    if (this.bank) this.quaternion.multiply(_bank.setFromAxisAngle(FWD, this.bank));
    this.velocity.copy(this.dir).multiplyScalar(this.speed * Math.cos(this.path));
    this.velocity.y = this.speed * Math.sin(this.path);
  }
}

function smooth(a: number, b: number, x: number) {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
}
