import * as THREE from 'three';
import { cos, float, instanceIndex, sin, texture, uv, varying, vec2, vec4 } from 'three/tsl';
import { makeSmokeTexture } from '../render/textures';
import type { RecordedBackfire } from '../race/Ghost';
import type { Outlet } from '../render/tailpipes';
import { Backfires } from './Backfire';
import { makeSpritePool } from './SpritePool';
import { litPuff, particleLook } from './particleLight';

const MAX_PUFFS = 420;

/** One engine. A twin outlet still makes just one sound. */
export interface ExhaustState {
  lastThrottle: number;
  sinceOpen: number;
  lifted: boolean;
  carry: number;
  speed: number;
  pipe: number;
  time: number;
  pulse?: RecordedBackfire;
}

export const newExhaustState = (): ExhaustState => ({
  lastThrottle: 0, sinceOpen: Infinity, lifted: false, carry: 0, speed: 0, pipe: 0, time: 0,
});

/**
 * Time from 60% open to 15%, interpolating both crossings. Key and
 * touch release ramps at 12/s. It never traverses that interval in
 * one frame above 27 Hz. Consume the release once, even on a misfire.
 */
export function throttleLift(s: ExhaustState, throttle: number, dt: number) {
  const prev = s.lastThrottle;
  s.lastThrottle = throttle;
  if (throttle > 0.6) {
    s.sinceOpen = 0;
    return false;
  }
  s.sinceOpen += prev > 0.6 ? dt * (0.6 - throttle) / (prev - throttle) : dt;
  if (prev <= 0.15 || throttle > 0.15) return false;
  const elapsed = s.sinceOpen - dt * (0.15 - throttle) / (prev - throttle);
  s.sinceOpen = Infinity;
  return elapsed <= 0.095;
}

/**
 * How much of the exhaust gas is seen at a speed (m/s), 0…1: all of it standing still, half at 22 km/h, a tenth
 * at 65 km/h, none from 90 km/h on.
 */
export function exhaustSeen(speed: number) {
  const seen = 1 / (1 + (speed / 6) ** 2);
  return seen < 0.055 ? 0 : seen;
}

/**
 * How thick a puff is at `age` seconds of `life`, 0…1. What leaves the pipe is hot and clear: its water shows only
 * after a hand's breadth, where it has cooled, and is thinned as the puff spreads. (Whole from the mouth on and
 * standing there, a dozen puffs were one round ball at the pipe, pink in the brake lamps, 12-25.)
 */
export function vapour(age: number, life: number) {
  const t = Math.min(1, Math.max(0, age / life)), c = Math.min(1, age / 0.28);
  return c * c * (3 - 2 * c) * (1 - t) ** 1.5 / (1 + 3 * t * t);
}
/** the air is never quite still: a plume leans the same way behind every vehicle (m/s, world) */
const DRIFT = [0.22, 0.13] as const;

const tip = new THREE.Vector3(), back = new THREE.Vector3();

/**
 * Exhaust gas: thin puffs from the tailpipe (more on throttle and high revs, seen at low speed only),
 * and short backfire flames when the throttle is snapped shut at high revs.
 */
export class ExhaustFX {
  readonly group = new THREE.Group();
  private readonly puffs = makeSpritePool(MAX_PUFFS);
  private readonly vel = new Float32Array(MAX_PUFFS * 3);
  private readonly life = new Float32Array(MAX_PUFFS);
  private readonly maxLife = new Float32Array(MAX_PUFFS);
  private readonly base = new Float32Array(MAX_PUFFS);
  private cursor = 0;
  readonly flames = new Backfires();
  readonly look = particleLook();
  density = 1;
  /** how much of the gas is seen (`Game.lightPuffs`): by day next to nothing of a warm engine's */
  seen = 1;

  constructor() {
    const { material, nodes, object } = this.puffs;
    // (each puff has the pattern turned its own way, as the tyres' smoke has: its corners take their light where they are)
    const angle = float(instanceIndex).mul(2.399963), axis = vec2(cos(angle), sin(angle)), off = uv().sub(0.5);
    const turned = varying(vec2(off.dot(axis), off.dot(vec2(axis.y.negate(), axis.x))).add(0.5));
    material.colorNode = vec4(litPuff(this.look, nodes.pos, nodes.alpha, material.scaleNode), texture(makeSmokeTexture('mist'), turned).a.mul(nodes.alpha));
    object.renderOrder = 5;
    this.group.add(object, this.flames.mesh);
  }

  /** Advance once before all the emitters. A newborn puff starts at the mouth
   * on this frame. The flame instances are rebuilt from the current poses. */
  update(dt: number) {
    if (dt <= 0) return;
    this.flames.clear();
    const drag = Math.exp(-dt * 2.4);
    const { life, maxLife, base, vel, puffs } = this;
    for (let i = 0; i < MAX_PUFFS; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      const age = maxLife[i] - Math.max(0, life[i]), t = age / maxLife[i];
      for (let k = 3 * i; k < 3 * i + 3; k++) {
        vel[k] *= drag;
        puffs.pos[k] += vel[k] * dt;
      }
      puffs.pos[i * 3] += DRIFT[0] * dt;
      puffs.pos[i * 3 + 2] += DRIFT[1] * dt;
      vel[i * 3 + 1] += dt * 0.6;
      puffs.size[i] = 0.12 + t * 1.5;
      puffs.alpha[i] = base[i] * vapour(age, maxLife[i]);
      puffs.mark(i);
    }
  }

  /** Pass the replay's recorded pulse (null in gaps) to bypass random triggering. */
  emit(s: ExhaustState, pipes: readonly Outlet[], body: THREE.Matrix4, carVel: THREE.Vector3,
       throttle: number, rpm: number, turbo: boolean, dt: number, replay?: RecordedBackfire | null) {
    if (dt <= 0 || !pipes.length) return false;
    const seen = exhaustSeen(carVel.length());
    if (seen > 0) {
      s.carry += (9 + 34 * throttle * rpm) * this.density * dt;
      while (s.carry >= 1) {
        s.carry -= 1;
        const pipe = pipes[s.pipe++ % pipes.length];
        tip.copy(pipe.position).applyMatrix4(body);
        back.copy(pipe.axis).transformDirection(body);
        this.spawn(carVel, 2.4 + 2.6 * throttle, (0.055 + 0.24 * throttle * rpm) * seen * this.seen, pipe.radius);
      }
    } else s.carry = 0;

    let bang = false;
    s.lifted = replay === undefined && throttleLift(s, throttle, dt);
    if (replay !== undefined) {
      bang = !!replay && s.pulse !== replay;
      s.pulse = replay ?? undefined;
    } else {
      s.time += dt;
      if (s.lifted && rpm > 0.62 && Math.random() < (turbo ? 0.75 : 0.45)) {
        s.pulse = {
          time: s.time, duration: 0.1 + Math.random() * 0.1,
          power: (turbo ? 1 : 0.83) * (0.6 + rpm * 0.4), seed: Math.random() * 20,
        };
        bang = true;
      }
    }
    if (s.pulse && s.time >= s.pulse.time + s.pulse.duration) s.pulse = undefined;
    this.place(s, pipes, body, carVel);
    return bang;
  }

  /** A paused race settles the body at the latest physics pose. Align the
   * frozen pulse with that pose without emitting more gas or advancing time. */
  place(s: ExhaustState, pipes: readonly Outlet[], body: THREE.Matrix4, carVel: THREE.Vector3) {
    if (!s.pulse) return;
    const { time, duration, seed, power } = s.pulse;
    const progress = (s.time - time) / duration;
    for (let i = 0; i < pipes.length; i++) {
      const pipe = pipes[i];
      tip.copy(pipe.position).applyMatrix4(body);
      back.copy(pipe.axis).transformDirection(body);
      this.flames.add(tip, back, pipe.radius, carVel, 0.07 + 0.93 * progress, seed + i * 5, power);
    }
  }

  private spawn(carVel: THREE.Vector3, jet: number, alpha: number, radius: number) {
    const i = this.cursor;
    this.cursor = (i + 1) % MAX_PUFFS;
    const { vel, puffs } = this;
    puffs.pos[i * 3] = tip.x + (Math.random() - 0.5) * radius;
    puffs.pos[i * 3 + 1] = tip.y + (Math.random() - 0.5) * radius;
    puffs.pos[i * 3 + 2] = tip.z + (Math.random() - 0.5) * radius;
    vel[i * 3] = carVel.x * 0.85 + back.x * jet + (Math.random() - 0.5) * 0.6;
    vel[i * 3 + 1] = carVel.y * 0.85 + back.y * jet + 0.15 + Math.random() * 0.3;
    vel[i * 3 + 2] = carVel.z * 0.85 + back.z * jet + (Math.random() - 0.5) * 0.6;
    this.maxLife[i] = this.life[i] = 1.1 + Math.random() * 1.1;
    puffs.size[i] = 0.12;
    this.base[i] = alpha;
    puffs.alpha[i] = 0;
    puffs.mark(i);
  }

  clear() {
    this.life.fill(0);
    this.puffs.alpha.fill(0);
    this.puffs.commit();
    this.flames.clear();
  }
}
