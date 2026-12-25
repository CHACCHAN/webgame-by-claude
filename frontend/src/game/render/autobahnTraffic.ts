import * as THREE from 'three';
import { SpriteNodeMaterial } from 'three/webgpu';
import { cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp as clampNode, dot, exp, instancedBufferAttribute, instancedDynamicBufferAttribute, max, normalize, saturate as clamp01, select, smoothstep as smoothstepNode, uv, varying, vec4 } from 'three/tsl';
import { lightTransmission } from './atmosphere';
import { ownBuffers } from './threeFixes';
import type { Float, Vec3, Vec4 } from './tslNoise';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Track } from '../track/Track';
import { clamp, rng, smoothstep } from '../util/math';
import { CAR_ORDER, CAR_SPECS } from '../vehicle/carSpecs';
import { trafficPaints } from '../vehicle/paints';
import { trafficGeometry, TrafficBodyMaterial } from './trafficBody';
import { trafficModel, type TrafficModel } from './trafficModels';
import { measureCar, VEHICLE_SHADE, type ShadeBody, type ShadeBox } from './vehicleShade';

/**
 * The autobahn's background traffic (no physics, nobody to hit): the game's own cars coming the other way on the
 * opposite carriageway, and tail lights far ahead in our direction that keep their distance (they fade out before
 * the player catches up with them). The lamps share one instanced sprite draw; within `modelRange` a
 * car is drawn as a light copy of its model (render/trafficModels.ts: one instanced mesh per car model, paint
 * coloured per instance), the lorries ahead as a dark box. All moved on the CPU every frame (~100 vehicles).
 */

/** light sprites per vehicle (a car uses four) */
const LIGHTS = 10;

interface Vehicle {
  s: number;
  /** +1 our direction, −1 oncoming */
  dir: 1 | -1;
  lat: number;
  speed: number;
  cruise: number;
  half: number;
  truck: boolean;
  /** which car (index into CAR_ORDER) */
  kind: number;
  color: THREE.Color;
}

interface LightDef {
  /** metres ahead of the vehicle's centre (its own forward), to its right, up */
  f: number;
  r: number;
  h: number;
  color: THREE.Color;
  size: number;
  /** +1 shines forward, −1 backward, 0 all round */
  facing: number;
}

const HEAD = new THREE.Color(1.0, 0.9, 0.74).multiplyScalar(3.2);
const XENON = new THREE.Color(0.86, 0.92, 1.0).multiplyScalar(3.4);
const TAIL = new THREE.Color(1.0, 0.06, 0.03).multiplyScalar(1.7);
const AMBER = new THREE.Color(1.0, 0.45, 0.08).multiplyScalar(1.2);
const _lamp = new THREE.Vector3(), _facing = new THREE.Vector3();

function carLights(xenon: boolean): LightDef[] {
  const head = xenon ? XENON : HEAD;
  return [
    { f: 2.32, r: 0.68, h: 0.66, color: head, size: 0.55, facing: 1 },
    { f: 2.32, r: -0.68, h: 0.66, color: head, size: 0.55, facing: 1 },
    { f: -2.32, r: 0.66, h: 0.86, color: TAIL, size: 0.4, facing: -1 },
    { f: -2.32, r: -0.66, h: 0.86, color: TAIL, size: 0.4, facing: -1 },
  ];
}

/** the lamps where the car's model has them (pop-ups: warm halogen) */
function modelLights(model: TrafficModel | undefined, xenon: boolean): LightDef[] {
  if (!model || model.glare.length !== 4) return carLights(xenon);
  const head = xenon && !model.popUps ? XENON : HEAD;
  return [
    ...model.glare.slice(0, 2).map((a) => ({ f: a.z, r: -a.x, h: a.y, color: head, size: 0.55, facing: 1 })),
    ...model.glare.slice(2).map((a) => ({ f: a.z, r: -a.x, h: a.y, color: TAIL, size: 0.4, facing: -1 })),
  ];
}

function truckLights(): LightDef[] {
  return [
    { f: 8.4, r: 0.95, h: 0.75, color: HEAD, size: 0.6, facing: 1 },
    { f: 8.4, r: -0.95, h: 0.75, color: HEAD, size: 0.6, facing: 1 },
    { f: -8.3, r: 1.05, h: 0.95, color: TAIL, size: 0.45, facing: -1 },
    { f: -8.3, r: -1.05, h: 0.95, color: TAIL, size: 0.45, facing: -1 },
    // marker lamps along the trailer and the cab roof
    { f: -4.5, r: 1.34, h: 0.62, color: AMBER, size: 0.22, facing: 0 },
    { f: -4.5, r: -1.34, h: 0.62, color: AMBER, size: 0.22, facing: 0 },
    { f: 1.5, r: 1.34, h: 0.62, color: AMBER, size: 0.22, facing: 0 },
    { f: 1.5, r: -1.34, h: 0.62, color: AMBER, size: 0.22, facing: 0 },
    { f: 7.4, r: 1.0, h: 3.85, color: AMBER, size: 0.25, facing: 1 },
    { f: 7.4, r: -1.0, h: 3.85, color: AMBER, size: 0.25, facing: 1 },
  ];
}

function bodyGeometry(truck: boolean) {
  if (truck) {
    // cab and box trailer, 16.6 m
    return mergeGeometries([
      new THREE.BoxGeometry(2.5, 2.9, 2.3).translate(0, 1.9, 7.1),
      new THREE.BoxGeometry(2.55, 3.4, 13.4).translate(0, 2.35, -1.4),
      new THREE.BoxGeometry(2.3, 0.7, 16.2).translate(0, 0.55, 0),
    ]);
  }
  return mergeGeometries([new THREE.BoxGeometry(1.8, 0.7, 4.5).translate(0, 0.62, 0), new THREE.BoxGeometry(1.5, 0.5, 2.3).translate(0, 1.2, -0.3)]);
}

interface CarKind {
  mesh: THREE.InstancedMesh;
  tint: THREE.InstancedBufferAttribute;
  used: number;
  /** its body and roof as the vehicles' shade has them (`vehicleShade.ts`), in the car's frame on the road */
  shade: Omit<ShadeBox, 'node'>[];
}

/**
 * A car of the traffic as the vehicles' shade sees it (`render/vehicleShade.ts`): a frame that is set each frame
 * (never in the scene) and the car's two boxes in it.
 */
class TrafficShade implements ShadeBody {
  readonly root = new THREE.Object3D();
  shade: ShadeBox[] = [];
  shadeSlot = -1;
  shadeSlots = 0;
  constructor() {
    this.root.matrixAutoUpdate = false;
  }
  /** the car's frame (`matrix`) and its kind's boxes */
  place(matrix: THREE.Matrix4, boxes: CarKind['shade']) {
    this.root.matrix.copy(matrix);
    this.root.matrixWorldNeedsUpdate = true; // (three.js renews `matrixWorld` only when told, with `matrixAutoUpdate` off)
    this.root.position.setFromMatrixPosition(matrix);
    if (this.shade.length !== boxes.length || this.shade[0]?.half !== boxes[0]?.half) this.shade = boxes.map((b) => ({ node: this.root, ...b }));
  }
}

/** a car's two boxes from its size alone (a kind without a model): the nine cars' roofs are ~3/4 as wide as the body, ~2/5 as long, a tenth of the length behind the middle */
function sizeBoxes(id: string): CarKind['shade'] {
  const { width: w, height: h, length: l } = CAR_SPECS[id as keyof typeof CAR_SPECS].size;
  return [
    { center: new THREE.Vector3(0, 0.3 * h, 0), half: new THREE.Vector3(w / 2, 0.3 * h, l / 2) },
    { center: new THREE.Vector3(0, 0.8 * h, -0.1 * l), half: new THREE.Vector3(0.37 * w, 0.2 * h, 0.2 * l) },
  ];
}

export class AutobahnTraffic {
  readonly group = new THREE.Group();
  private readonly vehicles: Vehicle[] = [];
  /** Travel order within each fixed lane. The leader is always first. */
  private readonly lanes = new Map<number, Vehicle[]>();
  private readonly lights: LightDef[][] = [];
  private readonly points: THREE.Sprite;
  private readonly dynamic: THREE.InstancedBufferAttribute[] = [];
  private readonly trucks: THREE.InstancedMesh;
  private readonly kinds: CarKind[] = [];
  private readonly pos: Float32Array;
  private readonly facing: Float32Array;
  private readonly gain: Float32Array;
  private readonly r = rng(4711);
  /** per car (CAR_ORDER) the paints it comes in: only colours its maker offered (`trafficPaints`; owner 12-17) */
  private readonly paints = CAR_ORDER.map((id) => trafficPaints(CAR_SPECS[id]));
  // (the lamps sit just outside the bodies: inside a box the body hides them)
  private hint = -1;
  private last = -1;
  private windowS = 0;
  /** the cars near the camera, for the vehicles' shade (`render/vehicleShade.ts`): set by `update` */
  readonly near: TrafficShade[] = [];
  private readonly shades: TrafficShade[] = [];

  /**
   * `oncomingLanes` / `ourLanes`: lane centres (lateral offsets, + = right of the centreline) of the opposite
   * carriageway and of ours (left to right: the fast lane first).
   */
  constructor(
    private readonly track: Track,
    private readonly oncomingLanes: number[],
    private readonly ourLanes: number[],
    counts = { oncoming: 64, ahead: 22 },
    /** how far ahead a car is drawn as a model (beyond: its lamps only) */
    private readonly modelRange = 1000,
  ) {
    this.group.name = 'traffic';
    const models = CAR_ORDER.map((id) => trafficModel(id));
    for (let k = 0; k < counts.oncoming + counts.ahead; k++) {
      const dir: 1 | -1 = k < counts.oncoming ? -1 : 1;
      const v: Vehicle = { s: 0, dir, lat: 0, speed: 0, cruise: 0, half: 0, truck: false, kind: Math.floor(this.r() * CAR_ORDER.length), color: new THREE.Color() };
      this.respawn(v, dir < 0 ? -400 + this.r() * 3600 : 400 + this.r() * 3000, 0, true);
      this.vehicles.push(v);
      this.lights.push(v.truck ? truckLights() : modelLights(models[v.kind], this.r() < 0.4));
    }
    const n = this.vehicles.length * LIGHTS;
    this.pos = new Float32Array(n * 3);
    this.facing = new Float32Array(n * 3);
    this.gain = new Float32Array(n);
    const color = new Float32Array(n * 4), size = new Float32Array(n);
    this.lights.forEach((list, v) =>
      list.forEach((l, k) => {
        const o = v * LIGHTS + k;
        const car = this.vehicles[v];
        const lens = !car.truck && models[car.kind];
        color.set([l.color.r, l.color.g, l.color.b, lens ? (l.facing > 0 ? 0.42 : 0.06) : 1], o * 4);
        size[o] = l.size;
      }),
    );
    // one camera-facing quad per lamp (instanced: WebGPU has no sized points), sized in pixels of a 1080-line frame
    const dyn = (array: Float32Array, size: number) => {
      const attr = new THREE.InstancedBufferAttribute(array, size).setUsage(THREE.DynamicDrawUsage);
      this.dynamic.push(attr);
      return attr;
    };
    const aPos = instancedDynamicBufferAttribute(dyn(this.pos, 3), 'vec3') as unknown as Vec3;
    const aFacing = instancedDynamicBufferAttribute(dyn(this.facing, 3), 'vec3') as unknown as Vec3;
    const aGain = instancedDynamicBufferAttribute(dyn(this.gain, 1), 'float') as unknown as Float;
    const aColor = instancedBufferAttribute(new THREE.InstancedBufferAttribute(color, 4), 'vec4') as unknown as Vec4;
    const aSize = instancedBufferAttribute(new THREE.InstancedBufferAttribute(size, 1), 'float') as unknown as Float;
    const mat = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    mat.sizeAttenuation = false;
    const toLamp = aPos.sub(cameraPosition);
    const dist = (cameraViewMatrix.mul(vec4(aPos, 1)) as unknown as Vec4).z.negate();
    // a lamp shines towards where it faces; marker lamps (no facing) all round
    const ray = normalize(toLamp);
    const face = select(dot(aFacing, aFacing).greaterThan(0.5), smoothstepNode(0.04, 0.69, dot(aFacing, ray.negate())), 1);
    // the scene's fog dims the lamp (drawn additively: it cannot be mixed towards the fog's colour)
    const k = face.mul(lightTransmission(aPos)).mul(aGain);
    const px = aSize.mul(900).div(max(dist, 0.5));
    // far away a lamp stays a 1.6 px dot and dims instead of shrinking away
    const dim = clamp01(px.div(1.6));
    const shown = k.greaterThanEqual(0.004).and(dist.greaterThanEqual(0.5));
    const projY = (cameraProjectionMatrix as unknown as Float[][])[1][1];
    // Clear the lens along the sightline. Offsetting along the bonnet put
    // the flare outside the silhouette even at a modest three-quarter view.
    mat.positionNode = aPos.sub(ray.mul(0.14));
    mat.scaleNode = select(shown, clampNode(px, 1.6, 44).div(1080).mul(2).div(projY), 0);
    // Hand the light back to the resolved lenses as they approach. Two
    // bright spots over a continuous tail strip read as separate bulbs.
    // Stand-ins without lenses still need the full sprite at any distance.
    const glare = aColor.w.max(smoothstepNode(3, 23, dist));
    const lit = varying(aColor.xyz.mul(k).mul(dim).mul(glare));
    {
      const d = uv().sub(0.5);
      const r2 = dot(d, d).mul(4);
      // the halo fades to nothing at the sprite's rim (close up its square edge showed)
      const halo = exp(r2.mul(-7)).add(exp(r2.mul(-2.2)).mul(0.35)).mul(clamp01(r2.oneMinus()));
      mat.colorNode = vec4(lit.mul(halo), 1);
    }
    this.points = new THREE.Sprite(mat as unknown as THREE.SpriteMaterial);
    this.points.count = n;
    this.points.frustumCulled = false;
    this.points.name = 'traffic-lights';
    ownBuffers(this.points, aPos, aFacing, aGain, aColor, aSize);
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#16181b', roughness: 0.45, metalness: 0.4 });
    const combined = new TrafficBodyMaterial();
    const fallback = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.3, side: THREE.DoubleSide });
    const instanced = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number, name: string) => {
      const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.name = name;
      this.group.add(mesh);
      return mesh;
    };
    CAR_ORDER.forEach((id, kind) => {
      const n = this.vehicles.filter((v) => !v.truck && v.kind === kind).length;
      const model = models[kind];
      const tint = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 3), 3).setUsage(THREE.DynamicDrawUsage);
      const mesh = model
        ? instanced(trafficGeometry(model, tint), combined, n, `traffic-${id}`)
        : instanced(bodyGeometry(false), fallback, n, `traffic-${id}-box`);
      if (!model) mesh.instanceColor = tint;
      // Measure the same vertices as one car. Keep the boxes without the temporary frame.
      const boxes = model && measureCar(new THREE.Mesh(mesh.geometry, combined));
      const shade: CarKind['shade'] = boxes?.map(({ center, half }) => ({ center, half })) ?? sizeBoxes(id);
      if (model) shade[0].tyres = model.tyres;
      this.kinds.push({ mesh, tint, used: 0, shade });
    });
    this.trucks = instanced(bodyGeometry(true), bodyMat, this.vehicles.filter((v) => v.truck).length, 'traffic-lorries');
    this.group.add(this.points);
  }

  /** a vehicle's lane, speed and kind; at `s` relative to the camera's track distance `base` */
  private respawn(v: Vehicle, s: number, base: number, first = false) {
    const r = this.r;
    if (!first) {
      const lane = this.lanes.get(v.lat)!;
      lane.splice(lane.indexOf(v), 1);
    }
    // Keep the previous stream of paints, lanes and preferred speeds.
    const own = this.paints[v.kind];
    v.color.set(r() < 0.3 ? own[0] : own[Math.floor(r() * own.length)]);
    if (v.dir < 0) {
      // the opposite carriageway: the game's cars only, the fast lane next to the median
      const lane = Math.min(this.oncomingLanes.length - 1, Math.floor(r() * r() * 3));
      v.lat = this.oncomingLanes[lane];
      v.speed = [41, 34, 28][lane] + r() * 8;
    } else {
      if (first) v.truck = r() < 0.2;
      const lane = v.truck ? this.ourLanes.length - 1 : Math.floor(r() * this.ourLanes.length);
      v.lat = this.ourLanes[lane];
      v.speed = v.truck ? 22 + r() * 2 : [40, 33, 27][lane] + r() * 7;
    }
    v.cruise = v.speed;
    v.half = v.truck ? 8.3 : CAR_SPECS[CAR_ORDER[v.kind]].size.length * 0.5;

    // Find the nearest free interval in the chosen lane. In the signed
    // coordinate below both directions travel towards increasing distance.
    let lane = this.lanes.get(v.lat);
    if (!lane) this.lanes.set(v.lat, lane = []);
    const target = s * v.dir;
    // Do not recycle a vehicle within the span of the rendered cars.
    // A camera cut can replace many at once. Relax spacing in the far
    // stream as needed, always keeping a bumper gap and the window limits.
    const low = base + (first ? (v.dir > 0 ? 500 : -390) : 1200);
    const high = base + 3500;
    const firstS = v.dir > 0 ? low : -high, lastS = v.dir > 0 ? high : -low;
    let best = Infinity, index = 0;
    for (const lookahead of [0.72, 0.35, 0]) {
      const room = v.half + 4 + v.speed * lookahead;
      let upper = lastS;
      for (let i = 0; i <= lane.length; i++) {
        const behind = lane[i];
        const lower = behind ? Math.max(firstS, behind.s * v.dir + behind.half + room) : firstS;
        if (upper >= lower) {
          const at = clamp(target, lower, upper);
          const d = Math.abs(at - target);
          if (d < best) {
            v.s = at * v.dir;
            index = i;
            best = d;
          }
          if (target >= lower) break;
        }
        if (behind) upper = Math.min(lastS, behind.s * v.dir - behind.half - room);
      }
      if (best < Infinity) break;
    }
    lane.splice(index, 0, v);
  }

  private advance(dt: number) {
    for (const lane of this.lanes.values()) {
      for (let i = 0; i < lane.length; i++) {
        const v = lane[i], leader = lane[i - 1];
        let target = v.cruise;
        if (leader) {
          // Start matching speed before reaching one second of headway.
          const gap = (leader.s - v.s) * v.dir - leader.half - v.half;
          target = Math.min(target, leader.speed + (gap - v.speed - 4) * 0.35);
        }
        v.speed = Math.max(0, v.speed + clamp(target - v.speed, -4 * dt, 2 * dt));
        v.s += dt * v.dir * v.speed;
        if (leader) {
          const limit = leader.s * v.dir - leader.half - v.half - 3;
          v.s = v.dir * Math.min(v.s * v.dir, limit);
        }
      }
    }
  }

  /**
   * The lamps that shine along the road (heads and tails, not the markers) within `reach` m of `eye`: where, which
   * way (unit), their colour as drawn and how far faded in. For their images in the wet road (`wetRoad.ts`).
   */
  lampsNear(eye: THREE.Vector3, reach: number, add: (head: boolean, position: THREE.Vector3, facing: THREE.Vector3, color: THREE.Color, gain: number) => void) {
    const r2 = reach * reach;
    this.lights.forEach((list, n) =>
      list.forEach((l, k) => {
        const o = n * LIGHTS + k;
        const g = this.gain[o];
        if (!(g > 0) || l.facing === 0 || l.color === AMBER) return;
        _lamp.fromArray(this.pos, o * 3);
        if (_lamp.distanceToSquared(eye) > r2) return;
        add(l.facing > 0, _lamp, _facing.fromArray(this.facing, o * 3).normalize(), l.color, g);
      }),
    );
  }

  update(time: number, camera: THREE.Vector3) {
    const dt = this.last < 0 ? 0 : clamp(time - this.last, 0, 0.1);
    this.last = time;
    const track = this.track;
    const pr = track.project(camera.x, camera.y, camera.z, this.hint);
    this.hint = pr.index;
    const cs = pr.s, end = track.count - 1;
    const p = new THREE.Vector3(), f = new THREE.Vector3(), lt = new THREE.Vector3(), up = new THREE.Vector3();
    const m = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
    let iTruck = 0;
    for (const k of this.kinds) k.used = 0;
    // A camera cut to another part of the motorway keeps the lane
    // spacing. Recycling the entire stream at once left the first
    // kilometre empty after a seek to a distant replay position.
    const shift = cs - this.windowS;
    if (Math.abs(shift) > 500) for (const v of this.vehicles) v.s += shift;
    this.windowS = cs;
    this.advance(dt);
    this.near.length = 0;
    this.vehicles.forEach((v, n) => {
      const d = v.s - cs;
      if (v.dir < 0) {
        // oncoming: recycled behind the camera, far ahead again
        if (d < -450) this.respawn(v, cs + 2600 + this.r() * 700, cs);
        else if (d > 3600) this.respawn(v, cs + 1400 + this.r() * 1900, cs);
      } else if (d < 380 || d > 3600) this.respawn(v, cs + 1800 + this.r() * 1600, cs);
      const dd = v.s - cs;
      // ahead in our direction: faded in far off, faded out before the player is close
      let g = v.dir > 0 ? smoothstep(380, 620, dd) * smoothstep(3500, 3100, dd) : 1;
      if (v.s < 2 || v.s > end - 2) g = 0;
      const s = clamp(v.s, 0, end);
      track.pointAt(s, v.lat, p);
      const i = Math.min(end - 1, Math.floor(s));
      // the vehicle's frame on the road: forward (with the grade), up (the road's normal), left
      f.fromArray(track.fwd, i * 3).multiplyScalar(v.dir);
      up.fromArray(track.up, i * 3);
      lt.crossVectors(up, f).normalize();
      up.crossVectors(f, lt);
      const lights = this.lights[n];
      for (let k = 0; k < LIGHTS; k++) {
        const o = (n * LIGHTS + k) * 3;
        const l = lights[k];
        if (!l) {
          this.gain[n * LIGHTS + k] = 0;
          continue;
        }
        this.pos[o] = p.x + f.x * l.f - lt.x * l.r + up.x * l.h;
        this.pos[o + 1] = p.y + f.y * l.f - lt.y * l.r + up.y * l.h;
        this.pos[o + 2] = p.z + f.z * l.f - lt.z * l.r + up.z * l.h;
        this.facing[o] = f.x * l.facing;
        this.facing[o + 1] = f.y * l.facing;
        this.facing[o + 2] = f.z * l.facing;
        this.gain[n * LIGHTS + k] = g;
      }
      m.makeBasis(lt, up, f).setPosition(p);
      if (v.truck) this.trucks.setMatrixAt(iTruck++, g > 0.05 ? m : zero);
      else if (g > 0.05 && dd > -250 && dd < this.modelRange) {
        const kind = this.kinds[v.kind];
        const slot = kind.used++;
        kind.mesh.setMatrixAt(slot, m);
        kind.tint.setXYZ(slot, v.color.r, v.color.g, v.color.b);
        if (p.distanceToSquared(camera) < VEHICLE_SHADE.far * VEHICLE_SHADE.far) {
          // (one per vehicle, not per place in the list: the motion blur follows a box from frame to frame)
          const shade = (this.shades[n] ??= new TrafficShade());
          shade.place(m, kind.shade);
          this.near.push(shade);
        }
      }
    });
    for (const attr of this.dynamic) attr.needsUpdate = true;
    this.trucks.instanceMatrix.needsUpdate = true;
    for (const { mesh, used, tint } of this.kinds) {
      mesh.count = used;
      mesh.visible = used > 0;
      mesh.instanceMatrix.needsUpdate = true;
      tint.needsUpdate = true;
    }
  }
}
