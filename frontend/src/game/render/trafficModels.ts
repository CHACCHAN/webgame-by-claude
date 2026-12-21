import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { CarId } from '../vehicle/carSpecs';
import { baked } from './mergeParts';

/** Textures, vertex shading, simplification and light positions are baked by tools/traffic-models.ts. */
export type TrafficPart = 'paint' | 'gloss' | 'matte' | 'lamp';
export const TRAFFIC_PARTS: TrafficPart[] = ['paint', 'gloss', 'matte', 'lamp'];
export const KIRIFURI_CARS = ['raijin', 'r34'] as const satisfies readonly CarId[];
/** Normalised glTF colours cannot exceed 1. Restore the lamp vertices' linear intensity after decoding. */
export const TRAFFIC_LAMP_GAIN = 2.4;

export interface TrafficModel {
  id: CarId;
  parts: Partial<Record<TrafficPart, THREE.BufferGeometry>>;
  /** lamp centres in the car's frame (+X left, +Z forward, ground at y = 0) */
  headlights: THREE.Vector3[];
  taillights: THREE.Vector3[];
  /** pop-up headlamps (the glare is warm halogen) */
  popUps: boolean;
}

const cache = new Map<CarId, TrafficModel>();
const pending = new Map<CarId, Promise<void>>();

export function trafficModel(id: CarId) {
  return cache.get(id);
}

/** Each course asks only for its own copies. The caller can use its stand-in if a file is missing. */
export async function loadTrafficModels(ids: readonly CarId[]) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  await Promise.all(ids.map((id) => {
    if (cache.has(id)) return;
    let job = pending.get(id);
    if (!job) {
      job = loader.loadAsync(`/models/traffic/${id}.glb`)
        .then(({ scene }) => { cache.set(id, readModel(id, scene)); })
        .catch((err) => console.warn(`traffic model ${id} unavailable`, err))
        .finally(() => pending.delete(id));
      pending.set(id, job);
    }
    return job;
  }));
}

function readModel(id: CarId, scene: THREE.Group): TrafficModel {
  const { headlights, taillights, popUps } = scene.userData;
  const lights = (pair: number[][]) => pair.map((xyz) => new THREE.Vector3().fromArray(xyz));
  const parts: TrafficModel['parts'] = {};
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    if (!mesh.isMesh) return;
    const part = mesh.material.name as TrafficPart;
    if (!TRAFFIC_PARTS.includes(part) || parts[part]) throw new Error(`unexpected traffic part: ${part}`);
    // Unpack quantised positions in metres for the instance transforms, body measurements and shadows.
    const geo = baked(mesh.geometry, mesh.matrixWorld);
    if (part === 'lamp') {
      const color = geo.getAttribute('color').array;
      for (let i = 0; i < color.length; i++) color[i] *= TRAFFIC_LAMP_GAIN;
    }
    geo.computeBoundingSphere();
    parts[part] = geo;
  });
  if (scene.userData.id !== id || TRAFFIC_PARTS.some((p) => !parts[p])) throw new Error(`incomplete traffic car: ${id}`);
  return { id, parts, headlights: lights(headlights), taillights: lights(taillights), popUps };
}
