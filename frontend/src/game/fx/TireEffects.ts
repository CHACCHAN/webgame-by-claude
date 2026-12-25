import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, cos, float, instanceIndex, instancedBufferAttribute, mix, sin, smoothstep, step, texture, uniform, uv, varying, vec2, vec4 } from 'three/tsl';
import { makeSmokeTexture } from '../render/textures';
import type { WheelState } from '../vehicle/VehicleSim';
import { rng, smoothstep as ease } from '../util/math';
import type { Vec4 } from '../render/tslNoise';
import { makeSpritePool, markChanged, type SpritePool } from './SpritePool';
import { aboveRoad, litPuff, particleLook } from './particleLight';

const MAX_SMOKE = 700;

/** Pooled billboard smoke particles drawn in one call. */
export class TireSmoke {
  readonly points: THREE.Object3D;
  private pool: SpritePool;
  private pos: Float32Array;
  private origin = new Float32Array(MAX_SMOKE * 3);
  private initial = new Float32Array(MAX_SMOKE);
  private plane = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SMOKE * 4), 4);
  private spray = new Uint8Array(MAX_SMOKE);
  private vel = new Float32Array(MAX_SMOKE * 3);
  private life = new Float32Array(MAX_SMOKE);
  private maxLife = new Float32Array(MAX_SMOKE);
  private size: Float32Array;
  private alpha: Float32Array;
  // Phases of the player's four wheels, then the rival's.
  private phase = new Float64Array(8);
  private cursor = 0;
  private random = rng(429);
  /** the light on it (`particleLight.ts`: the time of day's, the lamps', the headlights'), set by `Game.applyTimeOfDay` */
  readonly look = particleLook();
  density = 1;

  constructor() {
    const pool = (this.pool = makeSpritePool(MAX_SMOKE));
    this.pos = pool.pos;
    this.size = pool.size;
    this.alpha = pool.alpha;
    const { pos, alpha } = pool.nodes;
    const ground = aboveRoad(pos, pool.material.scaleNode, instancedBufferAttribute(this.plane, 'vec4'));
    // Turn just the density pattern. The four corners still receive
    // light and clip against the road at their actual world positions.
    const angle = float(instanceIndex).mul(2.399963);
    const axis = vec2(cos(angle), sin(angle));
    const offset = uv().sub(0.5);
    const coords = varying(vec2(offset.dot(axis), offset.dot(vec2(axis.y.negate(), axis.x))).add(0.5));
    pool.material.colorNode = vec4(
      litPuff(this.look, pos, alpha, pool.material.scaleNode),
      texture(makeSmokeTexture('mist'), coords).a.mul(alpha).mul(ground),
    );
    this.points = pool.object;
    this.points.renderOrder = 5;
  }

  /**
   * Spread a wheel's trail over the distance travelled since the last frame. At low frame rates this can be
   * several metres. Draw the youngest droplet as well as those already left behind by the car.
   */
  trail(path: number, wheel: Pick<WheelState, 'contactPoint' | 'contactNormal'>, v: THREE.Vector3, rate: number, intensity: number, spray: boolean, dt: number) {
    if (rate <= 0 || dt <= 0) return;
    // Emit on an evenly spaced clock for each tyre. Random rounding at 20 km/h could light just one
    // side behind the bumper for several frames in a row. Carry the fractional distance over to the next frame.
    const total = this.phase[path] + rate * dt;
    const count = Math.floor(total + 1e-10);
    const excess = this.phase[path] = Math.max(0, total - count);
    for (let k = count - 1; k >= 0; k--) {
      this.emit(wheel.contactPoint, v, intensity, spray, (excess + k) / rate, wheel.contactNormal);
    }
  }

  break(path: number) {
    this.phase[path] = 0;
  }

  emit(p: THREE.Vector3, v: THREE.Vector3, intensity: number, spray = false, age = 0, normal?: THREE.Vector3) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_SMOKE;
    const j = i * 3;
    if (normal) this.plane.setXYZW(i, normal.x, normal.y, normal.z, -normal.dot(p));
    else this.plane.setXYZW(i, 0, 1, 0, -p.y);
    markChanged(this.plane, i * 4, 4);
    // Scatter across the tyre. Offsetting along the path grouped
    // neighbouring puffs and left a gap ahead of them.
    const speed = Math.hypot(v.x, v.z);
    const across = (this.random() - 0.5) * 0.24 / Math.max(speed, 0.1);
    this.origin[j] = p.x - v.x * age + v.z * across;
    this.origin[j + 1] = p.y - v.y * age + 0.12;
    this.origin[j + 2] = p.z - v.z * age - v.x * across;
    const carry = spray ? 0.18 : 0.25;
    this.vel[j] = v.x * carry + (this.random() - 0.5) * 1.6;
    this.vel[j + 1] = v.y * carry + (spray ? 0.65 : 0.48) + this.random() * 0.84;
    this.vel[j + 2] = v.z * carry + (this.random() - 0.5) * 1.6;
    this.spray[i] = spray ? 1 : 0;
    this.maxLife[i] = spray ? 0.62 + this.random() * 0.35 : 1.6 + this.random() * 1.2;
    this.life[i] = this.maxLife[i];
    this.initial[i] = (spray ? 0.34 : 0.18) * intensity;
    this.advance(i, age);
  }

  private advance(i: number, dt: number) {
    // Integrate the drag from birth. Adding tiny steps to a rounded world position made a plume at the far
    // end of the course freeze. A warm plume rises, water settles back on the road.
    const j = i * 3;
    const spray = this.spray[i];
    this.life[i] = Math.max(0, this.life[i] - dt);
    const age = this.maxLife[i] - this.life[i];
    const drag = spray ? 2.6 : 1.6;
    const travel = (1 - Math.exp(-age * drag)) / drag;
    this.pos[j] = this.origin[j] + this.vel[j] * travel;
    this.pos[j + 1] = this.origin[j + 1] + this.vel[j + 1] * travel + (age - travel) * (spray ? -0.55 : 0.15);
    this.pos[j + 2] = this.origin[j + 2] + this.vel[j + 2] * travel;
    // Dilute by age, never by the number of frames drawn. Clamp before the fractional power, as a single
    // non-finite alpha on a near puff poisons the bloom buffer.
    const t = age / this.maxLife[i];
    this.size[i] = spray ? 0.64 + t * 2.7 : 0.57 + t * 4.8;
    this.alpha[i] = this.initial[i] * (spray ? (1 - t) ** 1.5 / (1 + 4 * t * t) : (1 - t) ** 2 / (1 + 24 * t * t));
    this.pool.mark(i);
  }

  update(dt: number) {
    for (let i = 0; i < MAX_SMOKE; i++) if (this.life[i] > 0) this.advance(i, dt);
  }

  clear() {
    this.phase.fill(0);
    this.cursor = 0;
    this.random = rng(429);
    this.life.fill(0);
    this.alpha.fill(0);
    this.pool.commit();
  }
}

const MAX_SEGMENTS = 3000, REFILL = 2.6;

// One strip of cast rubber, 3.6 m along the road. Fine striations, grooves,
// scuffed shoulders and missing grains. Mips keep the grooves from crawling.
function tread() {
  const width = 96, height = 512, rand = rng(80237);
  const pixels = new Uint8Array(width * height);
  for (let i = 0; i < width; i++) {
    const x = ((i + 0.5) / width - 0.5) * 2;
    const pressure = (0.8 + 0.2 * rand()) * (1 - ease(0.69, 0.99, Math.abs(x)));
    const channel = Math.min(Math.abs(Math.abs(x) - 0.52), Math.abs(Math.abs(x) - 0.18));
    const groove = 0.47 + ease(0.013, 0.052, channel) * 0.53;
    let smear = 1;
    for (let j = 0; j < height; j++) {
      if (rand() < 0.11) smear = 0.56 + rand() * 0.44;
      pixels[j * width + i] = Math.round(255 * pressure * groove * smear * (0.54 + 0.46 * rand()));
    }
  }
  const t = new THREE.DataTexture(pixels, width, height, THREE.RedFormat);
  t.name = 'tyre pressure';
  t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipMapLinearFilter;
  t.generateMipmaps = t.needsUpdate = true;
  return t;
}

function trailEnd() {
  return { point: new THREE.Vector3(), side: new THREE.Vector3(), live: false, born: 0, distance: 0, intensity: 0 };
}

const _point = new THREE.Vector3(), _side = new THREE.Vector3(), _along = new THREE.Vector3();

/** Sliding rubber and short-lived breaks in a film of water. A black source
 * attenuates the radiance already on the road. A fixed grey mark would shine
 * in the dark and cover the aggregate in sunlight. */
export class SkidMarks {
  readonly mesh: THREE.Mesh;
  private positions = new Float32Array(MAX_SEGMENTS * 4 * 3);
  private trace = new Float32Array(MAX_SEGMENTS * 4 * 4);
  private cursor = 0;
  private used = 0;
  private readonly ends: ReturnType<typeof trailEnd>[];
  private readonly clock = uniform(0);

  constructor(wheels: number) {
    this.ends = Array.from({ length: wheels }, trailEnd);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('trace', new THREE.BufferAttribute(this.trace, 4));
    // Two copies of the indices let the draw range wrap across the seam
    // of the ring. Once a wet print refills it costs no fragments.
    const idx = new Uint16Array(MAX_SEGMENTS * 12);
    for (let i = 0; i < MAX_SEGMENTS; i++) {
      const b = i * 4;
      idx.set([b, b + 2, b + 1, b + 1, b + 2, b + 3], i * 6);
    }
    idx.set(idx.subarray(0, MAX_SEGMENTS * 6), MAX_SEGMENTS * 6);
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    // One empty quad at first, so the precompile sees the material.
    geo.setDrawRange(0, 6);
    const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, fog: false });
    const strip = attribute('trace', 'vec4') as unknown as Vec4;
    const fade = smoothstep(0.28, REFILL, this.clock.sub(strip.z));
    const keep = mix(1, fade.oneMinus(), step(0, strip.z));
    const alpha = strip.w.mul(texture(tread(), strip.xy).r).mul(keep);
    mat.colorNode = vec4(0, 0, 0, alpha);
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  update(dt: number) {
    this.clock.value += dt;
    if (!this.used) return;
    let head = this.head();
    while (this.used) {
      const time = this.trace[head * 16 + 14];
      if (time < 0 || time + REFILL > this.clock.value) break;
      this.used--;
      head = (head + 1) % MAX_SEGMENTS;
    }
    // With none left the last refilled print is drawn, which shows nothing: an empty range is a draw call all the same,
    // and Chrome's console remarks on it.
    if (this.used) this.mesh.geometry.setDrawRange(head * 6, this.used * 6);
    else this.mesh.geometry.setDrawRange(((head + MAX_SEGMENTS - 1) % MAX_SEGMENTS) * 6, 6);
  }

  private head() {
    return (this.cursor + MAX_SEGMENTS - this.used) % MAX_SEGMENTS;
  }

  /** Use actual travel, including a backwards slide. For the stored
   * winding the second edge must be on the normal × travel side. */
  add(w: number, p: THREE.Vector3, n: THREE.Vector3, intensity: number, halfWidth: number, wet: boolean) {
    const end = this.ends[w];
    if (intensity <= 0.01) return this.break(w);
    const pt = _point.copy(p).addScaledVector(n, 0.008);
    const delta = _along.subVectors(pt, end.point);
    const length = delta.length();
    const now = wet ? this.clock.value : -1;
    if (!end.live || length > 5 || (end.born >= 0) !== wet) {
      end.live = true;
      end.point.copy(pt);
      end.side.set(0, 0, 0);
      end.distance = w * 0.378;
      end.intensity = intensity;
      end.born = now;
      return;
    }
    if (length < 0.28) return;
    const side = _side.crossVectors(n, delta);
    if (side.lengthSq() < 1e-6) return this.break(w);
    side.normalize().multiplyScalar(halfWidth);
    const ps = end.side;
    if (ps.dot(side) < halfWidth * halfWidth * 0.5) ps.copy(side);

    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_SEGMENTS;
    const o = i * 12, prev = end.point;
    const v = end.distance + length / 3.6;
    this.positions.set([prev.x - ps.x, prev.y - ps.y, prev.z - ps.z, prev.x + ps.x, prev.y + ps.y, prev.z + ps.z,
      pt.x - side.x, pt.y - side.y, pt.z - side.z, pt.x + side.x, pt.y + side.y, pt.z + side.z], o);
    this.trace.set([0, end.distance, end.born, end.intensity, 1, end.distance, end.born, end.intensity,
      0, v, now, intensity, 1, v, now, intensity], i * 16);
    end.point.copy(pt);
    ps.copy(side);
    end.intensity = intensity;
    end.distance = v;
    end.born = now;
    const g = this.mesh.geometry;
    if (this.used < MAX_SEGMENTS) this.used++;
    g.setDrawRange(this.head() * 6, this.used * 6);
    markChanged(g.attributes.position as THREE.BufferAttribute, o, 12);
    markChanged(g.attributes.trace as THREE.BufferAttribute, i * 16, 16);
  }

  break(w: number) {
    this.ends[w].live = false;
  }

  clear() {
    // Keep the first quad empty when no paths are active.
    this.trace.fill(0, 0, 16);
    markChanged(this.mesh.geometry.attributes.trace as THREE.BufferAttribute, 0, 16);
    this.clock.value = this.used = this.cursor = 0;
    this.mesh.geometry.setDrawRange(0, 6);
    for (const end of this.ends) end.live = false;
  }
}
