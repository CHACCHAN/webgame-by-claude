import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { describe, expect, it } from 'vitest';
import { CAR_SPECS } from '../vehicle/carSpecs';
import { adoptMaterials } from './CarModel';
import { mergeRigidParts } from './mergeParts';

async function carScene(id: keyof typeof CAR_SPECS) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register((parser) => {
    parser.loadTextureImage = async (_index, source) =>
      Object.assign(new THREE.Texture(), { name: parser.json.images[source].name });
    return { name: 'testImages' };
  });
  const file = new URL(`../../../public/models/cars/${id}.glb`, import.meta.url);
  const { scene } = await loader.parseAsync(new Uint8Array(readFileSync(file)).buffer, '');
  return scene;
}

describe('painted panels', () => {
  it.each(['r34', 'shiden', 'raijin', 'hayate', 'su7', 'u9'] as const)('uses the same filtered %s joint coverage on colour and clear coat', async (id) => {
    const scene = await carScene(id);
    mergeRigidParts(scene);
    const { paint, accent } = adoptMaterials(scene, CAR_SPECS[id]);
    expect(paint.map?.name).toBe('panel_seams');
    expect(paint.clearcoatMap).toBe(paint.map);
    if (id === 'hayate') {
      expect(accent.map).toBe(paint.map);
      expect(accent.clearcoatMap).toBe(paint.map);
    }
    const surfaces: THREE.Mesh[] = [];
    scene.traverse((o) => { if (o instanceof THREE.Mesh && o.material === paint) surfaces.push(o); });
    if (id === 'r34') expect(surfaces).toHaveLength(1);
    expect(surfaces.length).toBeGreaterThan(0);
    for (const { geometry } of surfaces) {
      expect(geometry.attributes.uv.count).toBe(geometry.attributes.position.count);
    }
  });

  it('ends the S15 B-pillars at the belt seal, above the painted doors', async () => {
    const scene = await carScene('s15');
    scene.updateMatrixWorld(true);
    for (const side of [-1, 1]) {
      // Profile of the actual GLB, metres up from the tyres. The old black strip
      // ran down over the outside of the door for the full width of the pillar.
      const read = (y: number, z: number) => {
        const ray = new THREE.Raycaster(new THREE.Vector3(1.5 * side, y, z), new THREE.Vector3(-side, 0, 0));
        return (ray.intersectObject(scene)[0]?.object as THREE.Mesh<THREE.BufferGeometry, THREE.Material>)?.material.name;
      };
      for (const z of [-0.618, -0.59]) {
        expect(read(0.87, z)).toBe('paint');
        expect(read(0.896, z)).toBe('trim');
        expect(read(1, z)).toBe('trim');
      }
      for (const z of [-0.68, -0.52]) expect(read(1, z)).toBe('glass');
    }
  });

  it('keeps plain paint and coloured paint maps independent of clear coat', () => {
    const material = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
    material.name = 'paint';
    const { paint } = adoptMaterials(new THREE.Mesh(new THREE.BoxGeometry(), material), CAR_SPECS.r34);
    expect(paint.map).toBe(material.map);
    expect(paint.clearcoatMap).toBeNull();
  });
});
