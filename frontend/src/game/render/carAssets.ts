import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { registerCarTemplate } from './CarModel';
import type { CarId } from '../vehicle/carSpecs';
import { lensGlow, lightLenses } from './lampGlass';
import { baked, mergeRigidParts } from './mergeParts';
import { identifyOptics } from './rearOptics';
import { asset } from '../../files';

const SAME = new THREE.Matrix4();

/** what a loaded car's scene becomes before the rigs clone it */
export function prepareCar(id: CarId, scene: THREE.Object3D) {
  // (who drives rolls and pitches with the body he sits in)
  const driver = scene.getObjectByName('driver'), body = scene.getObjectByName('body');
  if (driver && body) {
    scene.updateMatrixWorld(true);
    body.attach(driver);
  }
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
