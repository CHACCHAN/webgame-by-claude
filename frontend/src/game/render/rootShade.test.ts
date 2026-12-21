import * as THREE from 'three';
import { float, vec4 } from 'three/tsl';
import { MeshPhysicalNodeMaterial } from 'three/webgpu';
import { expect, it } from 'vitest';
import { rng } from '../util/math';
import { shadowForests } from './forestInstances';
import { gpuBytes } from './gpuBytes';
import { rootShade } from './rootShade';
import type { ForestSpecies } from './vegetation';

function stand(points: number[][]) {
  const group = new THREE.Group();
  const lods = [null, null, new THREE.BoxGeometry(1, 1, 1)];
  const model = { id: 'kusa', variants: [{ lods }] };
  const rows = new Float32Array(points.flatMap(([x, z, size = 1]) => [x, 0, z, 0, size, 1, 0, 0]));
  shadowForests.set(group, {
    species: [{ model } as unknown as ForestSpecies],
    chunks: [{ x: 0, z: 0, radius: 220, d: 0, sets: new Map([[0, rows]]), casters: new Map() }],
  });
  return group;
}

function prepare(group: THREE.Group) {
  const mat = new MeshPhysicalNodeMaterial();
  mat.specularIntensityNode = float(1);
  mat.colorNode = vec4(1);
  const update = rootShade(group, mat)!;
  const map = (mat as typeof mat & { rootMap: THREE.DataTexture }).rootMap;
  return { mat, map, update, data: map.image.data as Uint8Array };
}

it('covers even the grass that casts no directional shadow and owns one R8 texture', () => {
  const p = [0.125, 0.125];
  const { map, update, data, mat } = prepare(stand([p, [1.125, 0.125, 0.01], [5.125, 0.125], [5.125, 0.125]]));
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  expect(gpuBytes(mesh, mesh.clone())).toBe(512 * 512);
  expect(map.format).toBe(THREE.RedFormat);
  expect(map.generateMipmaps).toBe(false);
  update(new THREE.Vector3());
  const zero = 256 * 512 + 256;
  expect(data[zero]).toBeGreaterThan(data[zero + 1]);
  expect(data[zero + 1]).toBeGreaterThan(0);
  expect(data[zero + 4]).toBe(0);
  expect(data[zero + 20]).toBeGreaterThan(data[zero]);
  expect(data[zero + 20]).toBeLessThan(237);
  const version = map.version;
  const centre = data[zero];
  for (const x of [7, 10, 9, 11, -11, 0]) update(new THREE.Vector3(x, 4, 9));
  expect(map.version).toBe(version);
  update(new THREE.Vector3(12, 4, 9));
  expect(map.version).toBe(version + 1);
  expect(data[zero - 64]).toBe(centre); // same row after a 16 m step
  expect(data[zero]).toBe(0);
});

it('retains the exact world grid across turns, reversals, diagonal steps and teleports', () => {
  const random = rng(12791);
  const points = Array.from({ length: 1700 }, () => [random() * 300 - 150, random() * 300 - 150, 0.3 + 6 * random()]);
  // Footprints straddling both sides of the seam, including a large tree.
  points.push([15.93, -16.6, 1.4], [-64.2, 47.89, 20], [64, 15.95, 0.5]);
  const scene = stand(points);
  const rolling = prepare(scene);
  for (const [x, z] of [[0, 0], [0, 1], [2, 1], [1, 3], [0, 2], [-3, 5], [-5, 4], [-2, 1], [5, -6], [1, 0], [441, -180], [0, 0]]) {
    const eye = new THREE.Vector3(16 * x, 3, 16 * z);
    const fresh = prepare(scene);
    fresh.update(eye);
    rolling.update(eye);
    expect(Buffer.compare(fresh.data, rolling.data)).toBe(0);
    fresh.map.dispose();
    fresh.mat.dispose();
  }
});

it('does not attach a sampler when no group provides plant instances', () => {
  const mat = new MeshPhysicalNodeMaterial();
  mat.colorNode = vec4(1);
  expect(rootShade(new THREE.Group(), mat)).toBeUndefined();
  expect('rootMap' in mat).toBe(false);
});
