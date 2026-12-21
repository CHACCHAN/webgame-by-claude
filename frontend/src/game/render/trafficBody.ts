import * as THREE from 'three';
import { MeshStandardNodeMaterial, type NodeBuilder } from 'three/webgpu';
import { attribute, mix, varying, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TRAFFIC_PARTS, type TrafficModel, type TrafficPart } from './trafficModels';
import type { Vec3, Vec4 } from './tslNoise';

// Each traffic shell used four draws with identical instance matrices. All
// its parts are opaque and double sided. Keep the exact material settings
// on the vertices so one shader handles all four, with a single transform.
const FINISH: Record<TrafficPart, number[]> = {
  // metallic, roughness (percent), takes per-car paint, unlit
  paint: [50, 30, 255, 0],
  gloss: [60, 26, 0, 0],
  matte: [10, 65, 0, 0],
  lamp: [0, 100, 0, 255],
};

export function trafficGeometry(model: TrafficModel, tint: THREE.InstancedBufferAttribute) {
  const parts = TRAFFIC_PARTS.map((key) => model.parts[key]!);
  const g = mergeGeometries(parts);
  const data = new Uint8Array(g.getAttribute('position').count * 4);
  let offset = 0;
  for (const key of TRAFFIC_PARTS) {
    const n = model.parts[key]!.getAttribute('position').count;
    const finish = FINISH[key];
    for (let i = 0; i < n; i++, offset += 4) data.set(finish, offset);
  }
  g.setAttribute('trafficFinish', new THREE.BufferAttribute(data, 4, true));
  g.setAttribute('paintTint', tint);
  return g;
}

const finish = attribute('trafficFinish', 'vec4') as unknown as Vec4;
const instance = attribute('paintTint', 'vec3') as unknown as Vec3;
const base = attribute('color', 'vec3') as unknown as Vec3;
const albedo = varying(base.mul(mix(vec3(1), instance, finish.z)));

/** Use the existing lamp radiance instead of the lit result for just
 * the lens triangles. Both results take the same fog and tone mapping. */
export class TrafficBodyMaterial extends MeshStandardNodeMaterial {
  constructor() {
    super({ side: THREE.DoubleSide });
    this.name = 'traffic-shell';
    this.colorNode = albedo;
    this.metalnessNode = finish.x.mul(2.55);
    this.roughnessNode = finish.y.mul(2.55);
  }

  override setupLighting(builder: NodeBuilder) {
    return mix(super.setupLighting(builder) as unknown as Vec3, albedo, finish.w);
  }
}
