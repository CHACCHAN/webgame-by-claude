import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { describe, expect, it } from 'vitest';
import { CAR_ORDER, CAR_SPECS } from '../vehicle/carSpecs';
import { rigFromTemplate } from './CarModel';
import { mergeRigidParts } from './mergeParts';
import { identifyOptics, wireOptics } from './rearOptics';
import { addShadowHulls, CAR_MOVED, CASTER_LAYER, throwsShadow } from './shadowHull';
import { simplifyTyre } from './shadowSimplify';

function grid() {
  const g = new THREE.PlaneGeometry(0.2, 0.2, 64, 4);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, 4 * uv.getX(i));
  return g;
}

describe('car shadow profiles', () => {
  it('keeps the two edges, skips adjacent rows, and retains a whole row if one point forms a groove', () => {
    const g = grid().rotateX(0.2), original = g.attributes.position.array;
    const reduce = (extra: number) => {
      const p = Float32Array.from(original);
      p[3 * (65 + 7) + 2] += extra;
      simplifyTyre(g, p, 0);
      return p;
    };
    const row = (p: ArrayLike<number>, i: number) => Array.from(p).slice(195 * i, 195 * (i + 1));
    const straight = reduce(0.0004);
    for (const i of [0, 2, 4]) expect(row(straight, i)).toEqual(row(original, i));
    // PlaneGeometry orders its vertices from v = 1 down to v = 0.
    for (const i of [1, 3]) expect(row(straight, i)).toEqual(row(original, i + 1));
    expect(row(reduce(0.002), 1)[1]).toBe(original[195 + 1]);
    const flat = grid(), crown = Float32Array.from(flat.attributes.position.array);
    crown[195 + 2] = 0.0001;
    const before = crown.slice();
    simplifyTyre(flat, crown, 0);
    expect(row(crown, 1)).toEqual(row(before, 1));
  });

  it('takes a tyre of any number of sections, with both corners of a hard edge', () => {
    const g = new THREE.PlaneGeometry(0.2, 0.2, 60, 4), at = g.attributes.position, uv = g.attributes.uv, ix = Array.from(g.index!.array);
    // the middle row twice: the quads below it stand on corners of their own
    const add = <T extends THREE.BufferAttribute | THREE.InterleavedBufferAttribute>(a: T) => [...a.array, ...a.array.slice(2 * 61 * a.itemSize, 3 * 61 * a.itemSize)];
    const hard = new THREE.BufferGeometry();
    hard.setAttribute('position', new THREE.Float32BufferAttribute(add(at), 3)).setAttribute('uv', new THREE.Float32BufferAttribute(add(uv), 2));
    hard.setIndex(ix.map((v, i) => (i >= ix.length / 2 && v >= 122 && v < 183 ? v + 183 : v)));
    const p = Float32Array.from(hard.attributes.position.array), before = p.slice();
    simplifyTyre(hard, p, 0);
    const row = (a: Float32Array, i: number) => Array.from(a.slice(183 * i, 183 * (i + 1)));
    for (const i of [0, 2, 4, 5]) expect(row(p, i)).toEqual(row(before, i));
    for (const i of [1, 3]) expect(row(p, i)).toEqual(row(before, i + 1));
    // corners that do not meet: not the tyre it looks like
    const apart = before.slice();
    apart[3 * 310] += 0.01;
    const same = apart.slice();
    simplifyTyre(hard, apart, 0);
    expect(apart).toEqual(same);
  });

  it('leaves incomplete UV grids, missing triangles and repeated half-quads alone', () => {
    for (const damage of ['uv', 'missing', 'duplicate']) {
      const g = grid(), p = Float32Array.from(g.attributes.position.array);
      if (damage === 'uv') g.attributes.uv.setX(66, 0);
      if (damage === 'missing') g.setIndex(Array.from(g.index!.array.slice(3)));
      if (damage === 'duplicate') g.index!.array.copyWithin(0, 3, 6);
      simplifyTyre(g, p, 0);
      expect(p).toEqual(g.attributes.position.array);
    }
  });

  it('copies packed interleaved positions exactly and reverses only the mirrored triangles', () => {
    const data = new THREE.InterleavedBuffer(new Int16Array([
      77, -32768, 0, 0, 66, 77, 0, 32767, 0, 66, 77, 0, 0, 16384, 66,
    ]), 5);
    const a = new THREE.InterleavedBufferAttribute(data, 3, 1, true);
    const template = new THREE.Group();
    const expected: number[] = [];
    for (const sign of [1, -1]) {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', a));
      mesh.castShadow = true;
      mesh.scale.x = sign;
      mesh.position.y = sign * 2;
      template.add(mesh);
      mesh.updateMatrix();
      for (let i = 0; i < a.count; i++) expected.push(...new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(mesh.matrix).toArray());
    }
    const clone = template.clone(true);
    expect(addShadowHulls({ template, clone, moved: null })).toBe(1);
    const { geometry } = clone.getObjectByName('shadow-hull') as THREE.Mesh;
    expect(geometry.attributes.position.array).toEqual(new Float32Array(expected));
    expect(geometry.index!.array).toEqual(new Uint16Array([0, 1, 2, 3, 5, 4]));
  });

  it('keys by the clone’s emission and shadow side, keeps partial draws separate and reduces only a spinning tyre', () => {
    const template = new THREE.Group(), spin = new THREE.Group();
    template.add(spin);
    spin.name = 'spin_fl';
    const mat = new THREE.MeshStandardMaterial({ name: 'tire', side: THREE.DoubleSide });
    const tyre = new THREE.Mesh(grid(), mat);
    const rim = new THREE.Mesh(grid().translate(0, 0, 1), new THREE.MeshStandardMaterial({ name: 'rim', side: THREE.DoubleSide }));
    spin.add(tyre, rim);
    const make = (mode = 'normal') => {
      const clone = template.clone(true);
      for (const o of clone.children[0].children) {
        const m = o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
        m.material = m.material.clone();
        if (mode === 'lit') m.material.emissive.set('#ffd040');
        if (mode === 'one-sided') m.material.shadowSide = THREE.BackSide;
        if (mode === 'invisible' && m.material.name === 'tire') m.material.visible = false;
        m.castShadow = true;
      }
      addShadowHulls({ template, clone, moved: mode === 'rigid' ? null : CAR_MOVED });
      return clone.getObjectByName('shadow-hull') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | undefined;
    };
    const reduced = make()!;
    expect(reduced.geometry.index!.count).toBe((256 + 512) * 3);
    expect(make()!.geometry).toBe(reduced.geometry);
    for (const mode of ['lit', 'one-sided', 'rigid']) expect(make(mode)!.geometry.index!.count).toBe(1024 * 3);
    expect(make('one-sided')!.material.shadowSide).toBe(THREE.BackSide);
    expect(make('rigid')!.parent!.name).toBe('');
    expect(make('invisible')).toBeUndefined();
    tyre.geometry.setDrawRange(0, 3);
    expect(make()).toBeUndefined();
  });

  it.each(CAR_ORDER)('keeps the four spinning casters and the original visible parts for %s', async id => {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    loader.register(() => ({ name: 'EXT_texture_webp', loadTexture: async () => new THREE.Texture() }));
    const file = new URL(`../../../public/models/cars/${id}.glb`, import.meta.url);
    const { scene } = await loader.parseAsync(new Uint8Array(readFileSync(file)).buffer, '');
    mergeRigidParts(scene);
    identifyOptics(id, scene);
    const rig = rigFromTemplate(scene, CAR_SPECS[id]);
    const original = new Map<THREE.Mesh, THREE.BufferGeometry>();
    const switches = new THREE.Vector3();
    rig.root.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      wireOptics(m, id, switches);
      m.castShadow = throwsShadow(m, true);
      original.set(m, m.geometry);
    });
    const saved = addShadowHulls(rig.hullSources![0]);
    let before = 0, after = 0, lid = 0, merged = 0, hulls = 0;
    for (const [m, geo] of original) {
      expect(m.geometry).toBe(geo);
      if ((m.material as THREE.Material).transparent) expect(m.userData.inHull).toBeFalsy();
      if (!m.userData.inHull) continue;
      expect(m.castShadow).toBe(false);
      before += geo.index?.count ?? geo.attributes.position.count;
      merged++;
    }
    const spins = new Set<THREE.Object3D>();
    rig.root.traverse(o => {
      if (!o.userData.shadowHull) return;
      const m = o as THREE.Mesh;
      expect(m.layers.mask).toBe(1 << CASTER_LAYER);
      expect(m.geometry.boundingBox!.isEmpty()).toBe(true);
      expect(m.geometry.boundingSphere!.radius).toBeGreaterThan(0);
      if (m.parent!.name.startsWith('spin_')) spins.add(m.parent!);
      after += m.geometry.index!.count - m.geometry.userData.lid;
      lid += m.geometry.userData.lid;
      hulls++;
    });
    expect(spins.size).toBe(4);
    for (const wheel of rig.wheels) expect(spins.has(wheel.spin)).toBe(true);
    expect(saved).toBe(merged - hulls);
    expect(after).toBeGreaterThan(0);
    if (id === 'cybertruck') expect(after).toBe(before); // block tread
    else expect(after).toBeLessThan(before);
    // what closes the body to the sun (`lidOf`) comes on top: a coarse skin, never the shell once more
    expect(lid / 3).toBeGreaterThan(500);
    expect(lid / 3).toBeLessThan(14_000);
  });
});
