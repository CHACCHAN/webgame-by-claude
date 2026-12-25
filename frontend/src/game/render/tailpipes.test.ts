import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { describe, expect, it } from 'vitest';
import { CAR_SPECS, VEHICLE_ORDER } from '../vehicle/carSpecs';
import { hasExhaust } from '../vehicle/kinds';
import { NEXT_BIKES } from './BikeModel';
import { NEXT_CARS } from './carAssets';
import { tailpipes } from './tailpipes';

const engines = VEHICLE_ORDER.filter(id => hasExhaust(CAR_SPECS[id]));
const twin = new Set(['shiden', 's15', 'nsr250r', 'ninjah2', 'hayabusa']);

describe('tailpipes on the shipped models', () => {
  it('only assigns outlets to combustion road vehicles', () => {
    for (const id of VEHICLE_ORDER) {
      expect(tailpipes(id), id).toHaveLength(hasExhaust(CAR_SPECS[id]) ? (twin.has(id) ? 2 : 1) : 0);
    }
  });

  it.each([...engines.map(id => [id, ''] as const), ...[...NEXT_CARS, ...NEXT_BIKES].map(id => [id, '.next'] as const)])('finds the inner rim around each %s%s jet axis', async (id, version) => {
    const spec = CAR_SPECS[id];
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    loader.register(parser => {
      parser.loadTextureImage = async () => new THREE.Texture();
      return { name: 'testImages' };
    });
    const file = new URL(`../../../public/models/${spec.bike ? 'bikes' : 'cars'}/${id}${version}.glb`, import.meta.url);
    const { scene } = await loader.parseAsync(new Uint8Array(readFileSync(file)).buffer, '');
    scene.updateMatrixWorld();
    for (const { position, axis, radius } of tailpipes(id, version !== '')) {
      expect(axis.length()).toBeCloseTo(1, 6);
      expect(axis.z).toBeLessThan(-0.75);
      const across = new THREE.Vector3(0, 1, 0).cross(axis).normalize();
      const up = axis.clone().cross(across);
      const p = new THREE.Vector3();
      const sectors = new Set<number>();
      const tol = spec.bike ? 0.0003 : 0.0032;
      // The FD has angled cuts across the twin tips. The H2's bores
      // start two millimetres behind the lip, inside the silencer.
      const depth = id === 'shiden' ? 0.006 : 0.0022;
      scene.traverse(o => {
        if (!(o instanceof THREE.Mesh)) return;
        const vertices = o.geometry.attributes.position;
        for (let i = 0; i < vertices.count; i++) {
          p.fromBufferAttribute(vertices, i).applyMatrix4(o.matrixWorld).sub(position);
          if (Math.abs(p.dot(axis)) > depth) continue;
          const x = p.dot(across), y = p.dot(up);
          if (Math.abs(Math.hypot(x, y) - radius) > tol) continue;
          sectors.add(Math.floor((Math.atan2(y, x) / (2 * Math.PI) + 0.51) * 12) % 12);
        }
      });
      expect(sectors.size).toBe(12);
    }
  });
});
