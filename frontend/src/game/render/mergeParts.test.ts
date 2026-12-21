import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { expect, it } from 'vitest';
import { baked, mergeRigidParts } from './mergeParts';

function triangle(indexed: boolean) {
  const g = new THREE.BufferGeometry();
  const pos = new Int16Array([99, -32768, 7, 1303, 99, 3, 32767, 17, 99, 22019, 103, 991]);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(pos, 4), 3, 1, true));
  g.setAttribute('normal', new THREE.Int8BufferAttribute([-128, 0, 0, 0, 3, 127, 45, -69, -80], 3, true));
  g.setAttribute('uv', new THREE.Uint16BufferAttribute([0, 893, 37567, 15298, 65535, 0], 2, true));
  g.setAttribute('color', new THREE.Uint8BufferAttribute([103, 247, 255, 1, 23, 56, 0, 4, 8], 3, true));
  g.setAttribute('tangent', new THREE.Float32BufferAttribute([1, 2, 3, 1, 4, 5, 6, -1, 7, 8, 9, 1], 4));
  g.setAttribute('custom', new THREE.Int16BufferAttribute([-100, 0, 67], 1));
  if (indexed) g.setIndex([2, 0, 1]);
  return g;
}

// Reference path before the single-allocation merge. In particular the first rounding to float32
// happens before the matrix transform and before normalization of the transformed normals.
function reference(src: THREE.BufferGeometry, matrix: THREE.Matrix4) {
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(src.attributes)) {
    const array = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) array[i * a.itemSize + j] = a.getComponent(i, j);
    g.setAttribute(name, new THREE.BufferAttribute(array, a.itemSize));
  }
  const ix = src.index ? Array.from(src.index.array) : [0, 1, 2];
  if (matrix.determinant() < 0) [ix[1], ix[2]] = [ix[2], ix[1]];
  return g.setIndex(ix).applyMatrix4(matrix);
}

function sameBuffers(actual: THREE.BufferGeometry, expected: THREE.BufferGeometry) {
  expect(actual.index?.array).toEqual(expected.index?.array);
  expect(Object.keys(actual.attributes)).toEqual(Object.keys(expected.attributes));
  for (const [name, a] of Object.entries(expected.attributes)) {
    const b = actual.attributes[name];
    expect(b.itemSize).toBe(a.itemSize);
    expect(b.normalized).toBe(a.normalized);
    expect(b.array).toEqual(a.array);
  }
}

it('bakes packed and mirrored rigid parts exactly, without changing the sources or the pivot', () => {
  const scene = new THREE.Group(), pivot = new THREE.Group(), mat = new THREE.MeshStandardMaterial();
  pivot.name = 'wheel_fl';
  pivot.rotation.y = 0.48;
  scene.add(pivot);
  const parts = [true, false].map((indexed) => new THREE.Mesh(triangle(indexed), mat));
  parts[0].scale.set(-3.1, 1.9, 0.083);
  parts[1].rotation.set(0.7, -1.2, 1.6);
  parts[1].position.set(1.2, 3, -10);
  pivot.add(...parts);
  scene.updateMatrixWorld(true);
  const inverse = pivot.matrixWorld.clone().invert();
  const expected = parts.map((m) => reference(m.geometry, inverse.clone().multiply(m.matrixWorld)));
  sameBuffers(baked(parts[0].geometry, inverse.clone().multiply(parts[0].matrixWorld)), expected[0]);
  expect(mergeRigidParts(scene)).toEqual({ before: 2, after: 1 });
  sameBuffers((pivot.children[0] as THREE.Mesh).geometry, mergeGeometries(expected));
  for (const [i, m] of parts.entries()) sameBuffers(m.geometry, triangle(i === 0));
});

it('uses the actual largest index at the primitive restart boundary', () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(65536 * 3), 3));
  for (const top of [65534, 65535]) {
    g.setIndex([0, 1, top]);
    const result = baked(g, new THREE.Matrix4());
    expect(result.index!.array.constructor).toBe(g.index!.array.constructor);
    expect(result.index!.array).toEqual(g.index!.array);
  }
});

it('skips matching names with incompatible sizes, and keeps transparent parts separate on bikes', () => {
  const scene = new THREE.Group();
  const material = new THREE.MeshStandardMaterial();
  const a = triangle(true), b = triangle(false);
  b.setAttribute('color', new THREE.BufferAttribute(new Float32Array(12), 4));
  scene.add(new THREE.Mesh(a, material), new THREE.Mesh(b, material));
  expect(mergeRigidParts(scene).after).toBe(2);
  b.setAttribute('color', a.attributes.color);
  material.transparent = true;
  expect(mergeRigidParts(scene, { seeThrough: false }).after).toBe(2);
});
