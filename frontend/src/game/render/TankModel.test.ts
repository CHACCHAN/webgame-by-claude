import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { expect, it, vi } from 'vitest';
import { TANK_SPECS } from '../vehicle/tanks';
import { buildTank, loadTankModel } from './TankModel';

it('keeps the Leopard tracks on the ground under all fourteen road wheels through a turn', async () => {
  const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(function (this: GLTFLoader) {
    this.register(parser => {
      parser.loadTextureImage = async () => new THREE.Texture();
      return { name: 'noImages' };
    });
    const file = new URL('../../../public/models/tanks/leopard2a5.glb', import.meta.url);
    return this.parseAsync(new Uint8Array(readFileSync(file)).buffer, '');
  });
  try {
    await loadTankModel('leopard2a5');
  } finally {
    load.mockRestore();
  }
  const { root, tank, fromModel } = buildTank(TANK_SPECS.leopard2a5);
  expect(fromModel).toBe(true);
  const anchor = new THREE.Object3D();
  tank.update(anchor, 1 / 60);
  anchor.rotation.y = 0.03;
  tank.update(anchor, 1 / 60);
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  const offsets: number[] = [];
  for (const side of ['l', 'r']) {
    const belt = root.getObjectByName('band_' + side) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    const pos = belt.geometry.getAttribute('position');
    const { map, normalMap, roughnessMap } = belt.material;
    offsets.push(map!.offset.y);
    expect(normalMap!.offset.y).toBe(map!.offset.y);
    expect(roughnessMap!.offset.y).toBe(map!.offset.y);
    const wheels: THREE.Bone[] = [];
    root.traverse(o => {
      if (o instanceof THREE.Bone && o.name.startsWith('roll_' + side) && o.position.y < 0.6) wheels.push(o);
    });
    expect(wheels).toHaveLength(7);
    for (const wheel of wheels) {
      const hub = wheel.getWorldPosition(new THREE.Vector3());
      let low = Infinity;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(belt.matrixWorld);
        // At either end a shoe straddles the turn up towards the idler
        // or sprocket. Its flat neighbour is within one link pitch.
        if (Math.abs(v.z - hub.z) < 0.185) low = Math.min(low, v.y);
      }
      expect(Math.abs(low), wheel.name).toBeLessThan(0.001);
      expect(hub.y - low).toBeCloseTo(0.4, 3);
    }
  }
  expect(offsets[0]).not.toBe(0);
  expect(offsets[0]).toBeCloseTo(-offsets[1], 7);
  tank.disposeTracks();
});
