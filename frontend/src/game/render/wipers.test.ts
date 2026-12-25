import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { expect, it } from 'vitest';
import { CAR_ORDER } from '../vehicle/carSpecs';
import { screenOf } from './wipers';

it.each(CAR_ORDER)("finds the %s's windscreen, not its roof or its rear window", async (id) => {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register((parser) => {
    parser.loadTextureImage = async () => new THREE.Texture();
    return { name: 'testImages' };
  });
  const { scene } = await loader.parseAsync(new Uint8Array(readFileSync(new URL(`../../../public/models/cars/${id}.glb`, import.meta.url))).buffer, '');
  scene.updateMatrixWorld(true);
  const found: THREE.Vector4[] = [];
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m.material as THREE.Material).name !== 'glass') return;
    const at = screenOf(m.geometry, m.matrixWorld, false);
    if (at) found.push(at);
  });
  expect(found).toHaveLength(1);
  const [y, z, wide, hand] = found[0].toArray();
  expect(y).toBeGreaterThan(0.75);
  expect(y).toBeLessThan(1.4);
  expect(z).toBeGreaterThan(0.4);
  expect(wide).toBeGreaterThan(0.5);
  expect(wide).toBeLessThan(1);
  expect(hand).toBe(-1);
});
