import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { registerCarTemplate } from './CarModel';
import type { CarId } from '../vehicle/carSpecs';
import { baked, mergeRigidParts } from './mergeParts';
import { identifyOptics } from './rearOptics';
import { asset } from '../../files';

const SAME = new THREE.Matrix4();

/** cars whose lit tail lenses are painted (`tools/blender/cars/lens_glow.py`): the bulb's image in every rib and pillow */
export const GLOWING: ReadonlySet<CarId> = new Set<CarId>(['r34', 'hayate', 's15', 'shiden', 'supra']);

async function lensGlow(id: CarId): Promise<THREE.Texture | null> {
  if (!GLOWING.has(id)) return null;
  const loader = new THREE.ImageBitmapLoader();
  loader.setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const bitmap = await loader.loadAsync(asset(`/textures/lamps/${id}.webp`)).catch(() => null);
  if (!bitmap) return null;
  const t = new THREE.Texture(bitmap);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/**
 * What burns behind the tail lenses, on the template's own material. Always a texture of its own, never the lens' colour
 * twice: three.js lets two slots with one texture share a binding, and its shader's key does not tell such a lens from one with two.
 */
export function lightLenses(scene: THREE.Object3D, glow: THREE.Texture | null) {
  scene.traverse((o) => {
    const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (mat?.name === 'taillight' && mat.map && !mat.emissiveMap) mat.emissiveMap = glow ?? mat.map.clone();
  });
}

/** what a loaded car's scene becomes before the rigs clone it */
export function prepareCar(id: CarId, scene: THREE.Object3D) {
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
      const url = asset(`/models/cars/${id}.glb`);
      try {
        const head = await fetch(url, { method: 'HEAD' });
        const type = head.headers.get('content-type') ?? '';
        if (!head.ok || type.includes('text/html')) return;
        const [gltf, glow] = await Promise.all([loader.loadAsync(url), lensGlow(id)]);
        prepareCar(id, gltf.scene);
        lightLenses(gltf.scene, glow);
        registerCarTemplate(id, gltf.scene);
        loaded.push(id);
      } catch (e) {
        console.warn(`car model ${id} unavailable, using procedural fallback`, e);
      }
    }),
  );
  return loaded;
}
