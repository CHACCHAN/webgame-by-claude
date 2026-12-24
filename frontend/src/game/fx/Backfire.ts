import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, Loop, abs, attribute, cameraPosition, ceil, cross, dot, float, int, min, positionGeometry,
  positionWorld, sin, smoothstep, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { lightTransmission } from '../render/atmosphere';
import type { FlashImage } from '../render/rearGround';
import type { Vec4 } from '../render/tslNoise';
import { markChanged } from './SpritePool';

// A closed volume from the mouth (+Z is downstream), in pipe radii.
// Only its front faces shade. One ray per covered pixel, even end-on.
const WIDTH = 3, LENGTH = 18;
const outlet = attribute('outlet', 'vec4') as unknown as Vec4;
const nozzle = attribute('nozzle', 'vec4') as unknown as Vec4;
const pulse = attribute('pulse', 'vec4') as unknown as Vec4;
const z = nozzle.xyz;
// This frame also travels with a bike on its side.
const x = cross(abs(z.y).lessThan(0.99).select(vec3(0, 1, 0), vec3(1, 0, 0)), z).normalize();
const y = cross(z, x);
const local = positionGeometry;
const world = outlet.xyz.add(x.mul(local.x).add(y.mul(local.y)).add(z.mul(local.z)).mul(outlet.w));
const eye = Fn(() => {
  const v = cameraPosition.sub(outlet.xyz).div(outlet.w);
  return vec3(dot(v, x), dot(v, y), dot(v, z));
})();

const flame = Fn(() => {
  const p = varying(local);
  const dir = p.sub(varying(eye).setInterpolation('flat', 'either')).normalize().toVar();
  const parameters = varying(pulse).setInterpolation('flat', 'either');
  const t = varying(nozzle.w).setInterpolation('flat', 'either');
  const radius2 = dot(p.xy, p.xy);
  const a = dot(dir.xy, dir.xy).max(1e-7).toVar();
  const b = dot(p.xy, dir.xy).toVar();
  const wall = b.mul(b).add(a.mul(float(WIDTH ** 2).sub(radius2).max(0))).sqrt().sub(b).div(a);
  const upstream = dir.z.lessThan(0);
  const cap = upstream.select(p.z, float(LENGTH).sub(p.z)).div(abs(dir.z).max(1e-6));
  const path = min(wall, cap).clamp(0, LENGTH + 1).toVar();
  // Integrate away from the pipe. A coarser step along the flame keeps
  // the close chase view bounded, a finer one across it resolves the rim.
  const step = abs(dir.z).mul(0.29).add(0.24).toVar();
  const count = int(ceil(path.div(step))).toVar();
  const start = upstream.select(p.add(dir.mul(path)), p);
  const delta = upstream.select(dir.negate(), dir).mul(step).toVar();
  const pos = start.add(delta.mul(0.5)).toVar();
  const light = vec3(0).toVar();
  const length = parameters.x;
  const time = t.mul(26).add(parameters.z).toVar();
  const detach = smoothstep(0.48, 1, t).mul(7).toVar();

  Loop({ start: int(0), end: count, type: 'int', condition: '<' }, ({ i }) => {
    const h = pos.z.toVar();
    const u = h.div(length).clamp().toVar();
    // Stretch the hot mixing layer downstream. The core remains
    // concentric with the bore at the lip. Eddies tear off at the tip.
    const spread = smoothstep(0, 6.5, h).toVar();
    const swirl = sin(vec2(0.94, 1.28).mul(h).sub(vec2(1, 1.21).mul(time))).toVar();
    const shear = sin(pos.yx.mul(2.7).add(h.mul(vec2(2.1, 3.1))).sub(time.mul(vec2(2.3, 2.8)))).toVar();
    const rough = sin(pos.xy.mul(6.3).sub(h.mul(vec2(4.3, 3.1))).add(time.mul(3.3)));
    const centre = swirl.mul(0.37).add(shear.mul(0.29)).add(rough.mul(0.11)).mul(spread);
    const q = pos.xy.add(centre).sub(vec2(0, u.mul(u).mul(0.52))).toVar();
    const r = q.length().toVar();
    const width = smoothstep(0.25, 1, u).oneMinus().mul(spread.mul(0.62).add(0.86)).toVar();
    const edge = r.sub(width).toVar();
    const front = smoothstep(detach.sub(1), detach.add(1.2), h).mul(smoothstep(0.64, 1, u).oneMinus()).toVar();
    const hot = smoothstep(-0.67, 0.03, edge).oneMinus().mul(u.oneMinus());
    const mantle = smoothstep(0, 0.48, abs(edge.add(0.15))).oneMinus();
    const blue = smoothstep(0.02, 0.28, u).oneMinus().mul(smoothstep(-0.3, 0.12, edge).oneMinus());
    const gas = vec3(hot, mantle, blue);
    light.addAssign(gas.mul(front).mul(path.sub(float(i).mul(step)).min(step)));
    pos.addAssign(delta);
  });
  const colour = vec3(3.6, 1.27, 0.38).mul(light.x)
    .add(vec3(1.4, 0.19, 0.018).mul(light.y))
    .add(vec3(0.35, 0.87, 3.7).mul(light.z));
  return vec4(colour.mul(parameters.y).mul(lightTransmission(positionWorld)), 1);
})();

const CAPACITY = 32;
const slots = () => new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4);
const flow = new THREE.Vector3();
const from = new THREE.Vector3(), axis = new THREE.Vector3(), tint = new THREE.Color();

/** At most one plume per outlet. Only live outlets are drawn and uploaded. */
export class Backfires {
  readonly attributes = [slots(), slots(), slots()];
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, MeshBasicNodeMaterial>;

  constructor() {
    const material = new MeshBasicNodeMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    });
    material.positionNode = world;
    material.colorNode = flame;
    const body = new THREE.CylinderGeometry(WIDTH, WIDTH, LENGTH, 14, 1)
      .rotateX(Math.PI / 2).translate(0, 0, LENGTH / 2);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = body.index;
    geo.setAttribute('position', body.attributes.position);
    geo.setAttribute('outlet', this.attributes[0]);
    geo.setAttribute('nozzle', this.attributes[1]);
    geo.setAttribute('pulse', this.attributes[2]);
    geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.name = 'backfires';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }

  clear() {
    this.mesh.geometry.instanceCount = 0;
  }

  /** A compact light at the luminous centre. The same moving source
   * drives the diffuse return on the ground and the image in water. */
  images(add: FlashImage) {
    const [mouth, direction, shape] = this.attributes;
    for (let i = 0; i < this.mesh.geometry.instanceCount; i++) {
      const age = direction.getW(i), radius = mouth.getW(i);
      axis.fromBufferAttribute(direction, i);
      const reach = shape.getX(i) * radius;
      from.fromBufferAttribute(mouth, i).addScaledVector(axis, reach * (0.34 + 0.21 * age));
      tint.setRGB(14, 5.6, 2.4).multiplyScalar(shape.getY(i));
      add(from, axis, tint, Math.sqrt(radius * reach * 0.36));
    }
  }

  add(tip: THREE.Vector3, axis: THREE.Vector3, radius: number, velocity: THREE.Vector3, age: number, seed: number, power: number) {
    const geo = this.mesh.geometry;
    if (geo.instanceCount >= CAPACITY) return;
    const i = geo.instanceCount++;
    const [mouth, direction, shape] = this.attributes;
    // A crosswind tilts the flame in a slide. Keep the root attached
    // to the current body, even at low frame rates or over a crest.
    flow.copy(axis).addScaledVector(velocity, -0.006).normalize();
    mouth.setXYZW(i, tip.x, tip.y, tip.z, radius);
    direction.setXYZW(i, flow.x, flow.y, flow.z, age);
    const reach = 4 + 12 * THREE.MathUtils.smoothstep(age, 0, 0.4) * power;
    const energy = power * (1 - THREE.MathUtils.smoothstep(age, 0.28, 1));
    shape.setXYZW(i, reach, energy, seed, 0);
    for (const a of this.attributes) markChanged(a, 4 * i, 4);
  }
}
