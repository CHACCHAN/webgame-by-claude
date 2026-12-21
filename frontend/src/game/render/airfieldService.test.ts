import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { expect, it, vi } from 'vitest';
import { EDWARDS, edwardsFrame, edwardsHeight } from '../track/courseDesign';
import { Track } from '../track/Track';
import { LIFT_SLAB } from './airbasePavement';
import { equipment, parkedEquipment, parkedTransform, type Equipment } from './airfieldParking';
import { addServiceVehicles, loadServiceVehicles } from './airfieldService';
import { lampCasters } from './lampCasters';

it('uses the five released assemblies for all 19 spots and seats each tyre in the contact bake', async () => {
  const bytes = readFileSync(new URL('../../../public/models/props/airfield_service.glb', import.meta.url));
  const file = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(bytes).buffer, '');
  const track = new Track(EDWARDS), frame = edwardsFrame();
  const spots = parkedEquipment(frame.of(track.pos[0], track.pos[2])[1]);
  const group = new THREE.Group();
  const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const loader = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockRejectedValueOnce(Error('offline')).mockResolvedValue(file);
  try {
    await loadServiceVehicles();
    expect(addServiceVehicles(group, spots, LIFT_SLAB, true)).toBe(spots);
    expect(group.children).toHaveLength(0);
    await Promise.all([loadServiceVehicles(), loadServiceVehicles()]);
    expect(loader).toHaveBeenCalledTimes(2);
    expect(addServiceVehicles(group, spots, LIFT_SLAB, true)).toEqual([]);
  } finally {
    log.mockRestore();
    loader.mockRestore();
  }
  expect(group.children).toHaveLength(5);
  let instances = 0, contacts = 0;
  for (const obj of group.children) {
    const mesh = obj as THREE.InstancedMesh;
    const type = mesh.userData.equipment as Equipment;
    const { axles, track: offset } = equipment[type];
    const at = spots.filter(s => s.type === type);
    expect(mesh.count).toBe(at.length);
    for (const s of at) {
      const target = new THREE.Vector3().setFromMatrixPosition(parkedTransform(s, LIFT_SLAB));
      const camera = new THREE.PerspectiveCamera(24, 1, 0.2, 32);
      camera.position.copy(target).add(new THREE.Vector3(0, 3, 18));
      camera.lookAt(target);
      camera.updateMatrixWorld();
      const view = new THREE.Frustum().setFromProjectionMatrix(
        new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      expect(mesh.intersectsFrustum(view), type).toBe(true);
    }
    expect(mesh.castShadow && mesh.receiveShadow).toBe(true);
    instances += mesh.count;
    const { position, color, _orm } = mesh.geometry.attributes;
    expect(position.normalized && color.normalized && _orm.normalized).toBe(true);
    expect(_orm.itemSize).toBe(4);
    let low = 1, high = 0;
    const m = new THREE.Matrix4(), world = new THREE.Vector3(), local = new THREE.Vector3();
    for (const [index, s] of at.entries()) {
      const body = parkedTransform(s, LIFT_SLAB).invert();
      mesh.getMatrixAt(index, m);
      const feet = axles.flatMap(x => [-offset, offset].map(z => ({ x, z, gap: Infinity })));
      for (let i = 0; i < position.count; i++) {
        low = Math.min(low, _orm.getX(i));
        high = Math.max(high, _orm.getX(i));
        world.fromBufferAttribute(position, i).applyMatrix4(m);
        local.copy(world).applyMatrix4(body);
        if (local.y > 0.005) continue;
        const [a] = frame.of(world.x, world.z);
        const gap = world.y - edwardsHeight(a) - LIFT_SLAB;
        for (const foot of feet) {
          if (Math.abs(local.x - foot.x) < 0.08 && Math.abs(local.z - foot.z) < 0.24) foot.gap = Math.min(foot.gap, gap);
        }
      }
      for (const { gap } of feet) {
        expect(Math.abs(gap), type).toBeLessThan(0.0006);
        contacts++;
      }
    }
    expect(high - low).toBeGreaterThan(0.25);
  }
  expect(instances).toBe(19);
  expect(contacts).toBe(86);
  let triangles = 0;
  const count = () => { triangles++; };
  lampCasters(group, count, [new THREE.Vector3(0, -500, 0)]);
  expect(triangles).toBe(0);
  lampCasters(group, count, [new THREE.Vector3(0, 7, 0).applyMatrix4(parkedTransform(spots[0], LIFT_SLAB))]);
  expect(triangles).toBeGreaterThan(0);
});
