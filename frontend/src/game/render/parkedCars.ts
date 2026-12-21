import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, mix, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CAR_SPECS } from '../vehicle/carSpecs';
import { trafficPaints } from '../vehicle/paints';
import { townParkingSpaces } from './townStreets';
import { KIRIFURI_CARS, trafficModel, TRAFFIC_PARTS, type TrafficModel } from './trafficModels';
import type { ShadeBody } from './vehicleShade';

// In each car park the unoccupied bays and the colours stay the same whenever we return.
const SPACES = [[1, 6, 9, 14, 19, 25], [4, 10, 12, 21]] as const;

/** A simplified copy of an actual car. The road traffic's four parts are combined in
 * one opaque draw. Pack the roughness and paint mask in the fourth byte of the
 * finish attribute. Headlight glass and rear lenses have no light of their own here. */
function parkedModel(model: TrafficModel) {
  const parts: THREE.BufferGeometry[] = [];
  for (const part of TRAFFIC_PARTS) {
    const src = model.parts[part];
    if (!src) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', src.attributes.position);
    g.setAttribute('normal', src.attributes.normal);
    g.setIndex(src.index);
    const color = src.attributes.color;
    const tint = new THREE.BufferAttribute(new Uint8Array(color.count * 4), 4, true);
    const rough = part === 'matte' ? 0.78 : part === 'paint' ? 0.26 : 0.16;
    for (let i = 0; i < color.count; i++) {
      const lamp = part === 'lamp' ? color.getY(i) > 0.4 ? 0.23 : 0.12 : 1;
      // sqrt encodes the dark tones of the tyres, glass and trim in a byte. Preserve any
      // vertex occlusion on the painted shell, flagged by the low half of the last channel.
      const channel = (n: number) => Math.sqrt(Math.min(n * lamp, 1));
      tint.setXYZW(i, channel(color.getX(i)), channel(color.getY(i)), channel(color.getZ(i)), rough * 0.5 + (part === 'paint' ? 0 : 0.5));
    }
    g.setAttribute('surface', tint);
    parts.push(g);
  }
  return mergeGeometries(parts)!;
}

function parkedMaterial() {
  const mat = new MeshStandardNodeMaterial();
  const a = attribute('surface', 'vec4');
  const painted = a.w.lessThan(0.5).select(1, 0);
  const pigment = attribute('pigment', 'vec3');
  mat.colorNode = vec4(a.rgb.mul(a.rgb).mul(mix(vec3(1), pigment, painted)), 1);
  mat.roughnessNode = a.w.mul(2).fract();
  mat.metalnessNode = painted.mul(0.25);
  return mat;
}

export function parkAtLake(group: THREE.Group, shadows: boolean): ShadeBody[] {
  const spaces = townParkingSpaces();
  const shade: ShadeBody[] = [];
  const material = parkedMaterial();
  for (const [k, id] of KIRIFURI_CARS.entries()) {
    const car = trafficModel(id);
    if (!car) continue;
    const paints = trafficPaints(CAR_SPECS[id]);
    const { width, height, length } = CAR_SPECS[id].size;
    const model = parkedModel(car);
    for (const lot of ['f1', 'village']) {
      const indices = SPACES[k].filter((x) => spaces[x].lot === lot);
      if (!indices.length) continue;
      // Separate frustum bounds at opposite ends of the lake, sharing the car's geometry.
      const g = new THREE.BufferGeometry();
      g.setIndex(model.index);
      for (const [key, attr] of Object.entries(model.attributes)) g.setAttribute(key, attr);
      const tint = new THREE.InstancedBufferAttribute(new Float32Array(indices.length * 3), 3);
      g.setAttribute('pigment', tint);
      const mesh = new THREE.InstancedMesh(g, material, indices.length);
      mesh.name = 'town-parked-' + id;
      mesh.receiveShadow = true;
      mesh.castShadow = shadows;
      for (const [i, bay] of indices.entries()) {
        const { x, y, z, yaw } = spaces[bay];
        const facing = yaw + Math.sin(3.7 * bay) * 0.036 + (bay === 10 || bay === 14 ? Math.PI : 0);
        const frame = new THREE.Object3D();
        frame.rotation.y = facing;
        frame.position.set(x, y, z);
        frame.translateX(Math.sin(bay * 4.3) * 0.065);
        frame.updateMatrixWorld();
        mesh.setMatrixAt(i, frame.matrix);
        const paint = new THREE.Color(paints[(i * 3 + k + (lot === 'f1' ? 1 : 3)) % paints.length]);
        tint.setXYZ(i, paint.r, paint.g, paint.b);
        // An underbody box gives contact shade beneath the luminaires too, using the
        // slots shared with the race (the closest bodies win).
        shade.push({
          root: frame, shadeSlot: -1, shadeSlots: 0,
          shade: [{ node: frame, center: new THREE.Vector3(0, 0.33 * height, 0), half: new THREE.Vector3(width * 0.49, height * 0.31, length * 0.47) }],
        });
      }
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
  }
  return shade;
}
