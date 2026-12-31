import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { beforeAll, expect, it, vi } from 'vitest';
import { COURSES } from '../track/courses';
import { nearShare } from './coatGlint';
import { loadProps, prop, type PropModel } from './props';
import { vendingMachines } from './vendingMachines';

let model: PropModel;
beforeAll(async () => {
  const bytes = readFileSync(new URL('../../../public/models/props/vending_machine.glb', import.meta.url));
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(() => ({ name: 'EXT_texture_webp', loadTexture: async () => new THREE.Texture() }));
  const file = await loader.parseAsync(new Uint8Array(bytes).buffer, '');
  const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(async (url) => {
    if (url.includes('vending')) return file;
    throw Error('not here');
  });
  const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
  await loadProps(COURSES['oboro-downhill']);
  load.mockRestore();
  log.mockRestore();
  model = prop('vending')!;
});

const boxOf = (sign: number) => {
  const box = new THREE.Box3();
  for (const p of model.pieces.filter((q) => q.sign === sign)) box.union(new THREE.Box3().setFromBufferAttribute(p.geometry.getAttribute('position') as THREE.BufferAttribute));
  return box;
};

it('holds three machines of the published size, each on its pad', () => {
  expect(model.pieces).toHaveLength(9);
  for (const k of [0, 1, 2]) {
    const { min, max } = boxOf(k);
    // 1830 high on a pad of 40 mm that reaches into the ground; 738 deep, the card reader 26 mm before the door
    expect(max.y).toBeCloseTo(1.87, 2);
    expect(min.y).toBeCloseTo(-0.15, 2);
    // (the pads are wider than the machines and still pass between their neighbours, 1.3 m on)
    expect(max.x - min.x).toBeLessThan(1.2);
    const triangles = model.pieces.filter((p) => p.sign === k).reduce((n, p) => n + p.geometry.index!.count / 3, 0);
    expect(triangles).toBeGreaterThan(5000);
    expect(triangles).toBeLessThan(12000);
  }
});

it('draws them as one mesh for the cabinets, one for what shines, and the panes from quality high on', () => {
  const centre = new THREE.Vector3(100, 20, -50), turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.7);
  const along = new THREE.Vector3(1.3, 0, 0).applyQuaternion(turn);
  const at = [-1, 0, 1].map((k) => new THREE.Matrix4().compose(centre.clone().addScaledVector(along, k), turn, new THREE.Vector3(1, 1, 1)));
  for (const [detail, meshes] of [[0, 2], [1, 2], [2, 3], [3, 3]]) {
    const glowing: THREE.MeshStandardMaterial[] = [];
    const group = vendingMachines(model, at, centre, detail, glowing);
    const [body, lit, pane] = group.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[];
    expect(group.children).toHaveLength(meshes);
    // the cabinets keep the group's name: they stand in the street lamps' light (`lampCasters.ts`)
    expect([group.name, body.name, lit.name]).toEqual(['vending-machines', '', 'vending-lit']);
    expect([body.castShadow, lit.castShadow]).toEqual([true, false]);
    expect(glowing).toEqual([lit.material]);
    expect(lit.material.emissiveMap).toBeTruthy();
    expect(body.material.emissiveMap).toBeNull();
    body.geometry.computeBoundingBox();
    const size = body.geometry.boundingBox!.getSize(new THREE.Vector3());
    expect(size.y).toBeCloseTo(2.02, 2);
    expect(Math.hypot(size.x, size.z)).toBeGreaterThan(3.6);
    // the light before them reaches the cabinets a little, the cases not at all, and neither shares a shader with other props
    expect([body, lit].map((m) => m.material.userData.nearShare)).toEqual([0.2, 0]);
    expect(new Set([new THREE.MeshStandardMaterial(), body.material, lit.material].map((m) => m.customProgramCacheKey())).size).toBe(3);
    if (pane) expect(pane.material).toMatchObject({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  }
});

it('keeps a share of the near light in the shader’s key', () => {
  const m = nearShare(new THREE.MeshStandardMaterial(), 0.5);
  expect(m.userData.nearShare).toBe(0.5);
  expect(m.customProgramCacheKey()).toContain('near:0.5');
});

it('has the same machines for low, with pictures of half the side', () => {
  const read = (name: string) => {
    const b = readFileSync(new URL(`../../../public/models/props/${name}`, import.meta.url)), end = 20 + b.readUInt32LE(12);
    const json = JSON.parse(b.toString('utf8', 20, end)), bin = b.subarray(end + 8);
    const sides = json.images.map((i: { bufferView: number }) => {
      const at = json.bufferViews[i.bufferView].byteOffset ?? 0, chunk = bin.toString('latin1', at + 12, at + 16);
      // (the width's place in a lossy, an extended or a lossless WebP)
      return chunk === 'VP8 ' ? bin.readUInt16LE(at + 26) & 0x3fff : chunk === 'VP8X' ? 1 + bin.readUIntLE(at + 24, 3) : 1 + (bin.readUInt16LE(at + 21) & 0x3fff);
    });
    return { json, sides, size: b.length };
  };
  const whole = read('vending_machine.glb'), lite = read('vending_machine.lite.glb');
  expect(lite.sides).toEqual(whole.sides.map((w: number) => w / 2));
  expect(lite.json.accessors).toEqual(whole.json.accessors);
  expect(lite.json.materials).toEqual(whole.json.materials);
  expect(lite.size).toBeLessThan(whole.size / 2);
});
