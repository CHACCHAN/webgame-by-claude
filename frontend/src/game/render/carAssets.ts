import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { registerCarTemplate } from './CarModel';
import type { CarId } from '../vehicle/carSpecs';
import { baked, mergeRigidParts } from './mergeParts';
import { identifyOptics } from './rearOptics';
import { asset } from '../../files';

/**
 * The remodelled cars that wait for the owner's look (docs/CAR_REMODEL.md): `<id>.next.glb`, built beside the model the
 * game loads and shown in its place with `?nextcars=1`. Once the owner has taken one it becomes `<id>.glb` and leaves
 * this list.
 */
export const NEXT_CARS: ReadonlySet<CarId> = new Set<CarId>([
  'r34',
  's15',
  'supra',
  'hayate',
  'raijin',
  'u9',
  'shiden',
  'su7',
  'cybertruck',
]);
const next = typeof location !== 'undefined' && new URLSearchParams(location.search).get('nextcars') === '1';

const SAME = new THREE.Matrix4();

/** what a loaded car's scene becomes before the rigs clone it */
export function prepareCar(id: CarId, scene: THREE.Object3D, remodelled = false) {
  // (its measured places are its own: `tailpipes`)
  scene.userData.remodelled = remodelled;
  mergeRigidParts(scene);
  // three.js 0.186 keys a pipeline by an attribute's name, item size and stride counted in elements, not by its type
  // (`RenderObject.getGeometryCacheKey`): sixteen-bit normals would be read through the layout of the first car drawn
  // with the same material, whose normals have eight, and come out as a camouflage of black patches. The merged parts
  // are floats already; so are the single ones from here on. (The wheels keep their eight bits: `joinWheels`.)
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry.attributes.normal?.array instanceof Int16Array) m.geometry = baked(m.geometry, SAME);
  });
  identifyOptics(id, scene);
}

/**
 * Loads the car GLBs from /models/cars/<id>.glb. Missing or broken files are
 * skipped silently and the procedural builder is used instead.
 */
export async function loadCarTemplates(ids: CarId[]) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const loaded: CarId[] = [];
  await Promise.all(
    ids.map(async (id) => {
      const remodelled = next && NEXT_CARS.has(id);
      const url = asset(`/models/cars/${id}${remodelled ? '.next' : ''}.glb`);
      try {
        const head = await fetch(url, { method: 'HEAD' });
        const type = head.headers.get('content-type') ?? '';
        if (!head.ok || type.includes('text/html')) return;
        const gltf = await loader.loadAsync(url);
        prepareCar(id, gltf.scene, remodelled);
        registerCarTemplate(id, gltf.scene);
        loaded.push(id);
      } catch (e) {
        console.warn(`car model ${id} unavailable, using procedural fallback`, e);
      }
    }),
  );
  return loaded;
}
