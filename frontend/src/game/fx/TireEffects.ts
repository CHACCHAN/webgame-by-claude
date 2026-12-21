import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, instancedBufferAttribute, texture, uv, vec4 } from 'three/tsl';
import { makeSmokeTexture } from '../render/textures';
import type { WheelState } from '../vehicle/VehicleSim';
import type { Float } from '../render/tslNoise';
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
  // The player's four wheels, then the rival's. Rain and sliding have separate rates.
  private phase = new Float64Array(16);
  private cursor = 0;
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
    pool.material.colorNode = vec4(
      litPuff(this.look, pos, alpha, pool.material.scaleNode),
      texture(makeSmokeTexture('mist'), uv()).a.mul(alpha).mul(ground),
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

  emit(p: THREE.Vector3, v: THREE.Vector3, intensity: number, spray = false, age = 0, normal?: THREE.Vector3) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_SMOKE;
    const j = i * 3;
    if (normal) this.plane.setXYZW(i, normal.x, normal.y, normal.z, -normal.dot(p));
    else this.plane.setXYZW(i, 0, 1, 0, -p.y);
    markChanged(this.plane, i * 4, 4);
    this.origin[j] = p.x - v.x * age + (Math.random() - 0.5) * 0.24;
    this.origin[j + 1] = p.y - v.y * age + 0.12;
    this.origin[j + 2] = p.z - v.z * age + (Math.random() - 0.5) * 0.24;
    const carry = spray ? 0.18 : 0.25;
    this.vel[j] = v.x * carry + (Math.random() - 0.5) * 1.6;
    this.vel[j + 1] = v.y * carry + (spray ? 0.65 : 0.48) + Math.random() * 0.84;
    this.vel[j + 2] = v.z * carry + (Math.random() - 0.5) * 1.6;
    this.spray[i] = spray ? 1 : 0;
    this.maxLife[i] = spray ? 0.62 + Math.random() * 0.35 : 1.6 + Math.random() * 1.2;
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
    this.life.fill(0);
    this.alpha.fill(0);
    this.pool.commit();
  }
}

const MAX_SEGMENTS = 3000;

/** Ring buffer of quad strips laid at sliding contact patches. */
export class SkidMarks {
  readonly mesh: THREE.Mesh;
  private positions = new Float32Array(MAX_SEGMENTS * 4 * 3);
  private alphas = new Float32Array(MAX_SEGMENTS * 4);
  private cursor = 0;
  private last: (THREE.Vector3 | null)[] = [];
  private lastSide: THREE.Vector3[] = [];

  constructor(wheels: number) {
    const geo = new THREE.BufferGeometry();
    // (static, sent a segment at a time as it is laid: as dynamic buffers all 3000 went up every frame, 192 kB)
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alphas, 1));
    const idx = new Uint32Array(MAX_SEGMENTS * 6);
    for (let i = 0; i < MAX_SEGMENTS; i++) {
      const b = i * 4;
      idx.set([b, b + 2, b + 1, b + 1, b + 2, b + 3], i * 6);
    }
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: false });
    mat.colorNode = vec4(0.02, 0.02, 0.02, (attribute('alpha', 'float') as unknown as Float).mul(0.7));
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    for (let i = 0; i < wheels; i++) {
      this.last.push(null);
      this.lastSide.push(new THREE.Vector3());
    }
  }

  /** Add a mark for wheel w at contact point p (normal n, forward dir f). */
  add(w: number, p: THREE.Vector3, n: THREE.Vector3, f: THREE.Vector3, intensity: number) {
    const prev = this.last[w];
    const side = new THREE.Vector3().crossVectors(f, n).normalize().multiplyScalar(0.11);
    const pt = p.clone().addScaledVector(n, 0.02);
    if (!prev || intensity <= 0.05) {
      this.last[w] = intensity > 0.05 ? pt : null;
      this.lastSide[w].copy(side);
      return;
    }
    if (prev.distanceToSquared(pt) < 0.09) return;
    if (prev.distanceToSquared(pt) > 9) {
      this.last[w] = pt;
      return;
    }
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_SEGMENTS;
    const ps = this.lastSide[w];
    const o = i * 12;
    this.positions.set([prev.x - ps.x, prev.y - ps.y, prev.z - ps.z, prev.x + ps.x, prev.y + ps.y, prev.z + ps.z], o);
    this.positions.set([pt.x - side.x, pt.y - side.y, pt.z - side.z, pt.x + side.x, pt.y + side.y, pt.z + side.z], o + 6);
    const a = Math.min(1, intensity);
    this.alphas.set([a, a, a, a], i * 4);
    this.last[w] = pt;
    this.lastSide[w].copy(side);
    const g = this.mesh.geometry;
    markChanged(g.attributes.position as THREE.BufferAttribute, o, 12);
    markChanged(g.attributes.alpha as THREE.BufferAttribute, i * 4, 4);
  }

  break(w: number) {
    this.last[w] = null;
  }

  clear() {
    this.alphas.fill(0);
    markChanged(this.mesh.geometry.attributes.alpha as THREE.BufferAttribute, 0, this.alphas.length);
    this.last.fill(null);
  }
}
