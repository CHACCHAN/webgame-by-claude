import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { accelerateVehicleRaycast } from './vehicleRaycast';

// Two layers, shared edges and both encodings of -1, with padding before each vertex.
function shell() {
  const positions: number[] = [], uv: number[] = [], index: number[] = [];
  for (const z of [-23000, 32000]) {
    const start = positions.length / 4;
    for (let y = 0; y <= 10; y++) for (let x = 0; x <= 10; x++) {
      positions.push(32767, x * 6000 - 32768, y * 6000 - 32767, z);
      uv.push(x / 10, y / 10);
      if (x && y) {
        const i = start + y * 11 + x;
        index.push(i - 12, i - 11, i, i - 12, i, i - 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  const data = new THREE.InterleavedBuffer(new Int16Array(positions), 4);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(data, 3, 1, true));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
}

function sameHits(mesh: THREE.Mesh, ray: THREE.Raycaster) {
  const expected: THREE.Intersection[] = [], actual: THREE.Intersection[] = [];
  THREE.Mesh.prototype.raycast.call(mesh, ray, expected);
  mesh.raycast(ray, actual);
  expect(actual.length).toBe(expected.length);
  for (const [i, hit] of actual.entries()) {
    expect(hit.object).toBe(mesh);
    expect(hit).toEqual(expected[i]);
  }
  return actual.length;
}

it('rejects most of the shell but keeps face indices, edge hits, normals and UVs in both directions', () => {
  const mesh = shell();
  const original = mesh.geometry.index;
  const ray = new THREE.Raycaster(new THREE.Vector3(-0.1, -0.2, 3), new THREE.Vector3(0, 0, -1));
  accelerateVehicleRaycast(mesh);
  const vertices = vi.spyOn(THREE.Mesh.prototype, 'getVertexPosition');
  try {
    expect(ray.intersectObject(mesh).length).toBe(2);
    expect(vertices.mock.calls.length).toBeLessThan(original!.count / 10);
  } finally {
    vertices.mockRestore();
  }
  expect(sameHits(mesh, ray)).toBe(2);
  expect(sameHits(mesh, new THREE.Raycaster(new THREE.Vector3(-1, -1, 2), ray.ray.direction))).toBeGreaterThan(0);
  mesh.rotation.set(0.3, Math.PI, -0.61);
  mesh.scale.set(-2, 0.6, 4);
  mesh.position.set(100, -7, -40);
  mesh.updateMatrixWorld();
  for (const sign of [-1, 1]) for (const slope of [-0.11, 0, 0.01, 0.2]) {
    const origin = new THREE.Vector3(0.1, 0.1, -3 * sign).applyMatrix4(mesh.matrixWorld);
    const direction = new THREE.Vector3(slope, -0.04, sign).transformDirection(mesh.matrixWorld);
    expect(sameHits(mesh, new THREE.Raycaster(origin, direction))).toBeGreaterThan(0);
    sameHits(mesh, new THREE.Raycaster(origin, direction, 10, 15));
  }
  expect(mesh.geometry.index).toBe(original);
});

it('respects partial draw ranges, material groups and custom raycasts', () => {
  const mesh: THREE.Mesh = shell();
  const ray = new THREE.Raycaster(new THREE.Vector3(0, 0, 3), new THREE.Vector3(0, 0, -1));
  accelerateVehicleRaycast(mesh);
  mesh.geometry.setDrawRange(0, 600);
  expect(sameHits(mesh, ray)).toBe(1);
  mesh.geometry.setDrawRange(0, Infinity);
  mesh.geometry.addGroup(600, 600, 0);
  mesh.material = [new THREE.MeshBasicMaterial({ side: THREE.FrontSide })];
  expect(sameHits(mesh, ray)).toBe(1);
  const custom = vi.fn();
  mesh.raycast = custom;
  accelerateVehicleRaycast(mesh);
  expect(mesh.raycast).toBe(custom);
});
