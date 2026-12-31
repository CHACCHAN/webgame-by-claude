import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { isPane } from './TrainModel';
import { TRAIN_INFO, TRAIN_ORDER, trainModelKey, trainNoseZ, trainTailZ, type LampPair } from '../vehicle/trains';

/**
 * The glowing lenses are placed by figures (`TrainInfo.lamps`), the lamps themselves are parts of the model: after a
 * change of a cab's model the figures must follow, or the light burns beside its lamp.
 */
const LENS = { head: /_(head|lamp|reflector)$/, tail: /_tail$/ };
/** (one part holds the E5's white and red lamps, and the L0's: its two lamps of a side are one head, one tail) */
const SHARED = /_(lamp|tail)$/, sharing = (key: string) => key.startsWith('e5') || key === 'l0';
const lines = TRAIN_ORDER.flatMap((id) => TRAIN_INFO[id].liveries
  .filter((livery, i, all) => all.findIndex((l) => l.variant === livery.variant) === i)
  .map((livery) => ({ key: trainModelKey(id, livery), train: TRAIN_INFO[id], lamps: livery.lamps ?? TRAIN_INFO[id].lamps! })));

/** how much wider than the model's red parts a lit lamp may be: the Keikyu's are two bulbs behind one pane, and that half of the pane is lit */
const WIDER: Record<string, number> = { 'keikyu1000 tail': 3.2 };

async function cars(key: string) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register((parser) => {
    parser.loadTextureImage = async () => new THREE.Texture();
    return { name: 'testImages' };
  });
  const { scene } = await loader.parseAsync(new Uint8Array(readFileSync(new URL(`../../../public/models/trains/${key}.glb`, import.meta.url))).buffer, '');
  scene.updateMatrixWorld(true);
  return [scene.getObjectByName('car0')!, scene.getObjectByName('car2')!];
}

/** The lens parts round a lamp's place, in the car's frame: their extent across the face. */
function lensAt(car: THREE.Object3D, x: number, y: number, lamp: LampPair, part: RegExp) {
  const toCar = car.matrixWorld.clone().invert(), box = new THREE.Box2(), at = new THREE.Matrix4();
  const corner = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], middle = new THREE.Vector3();
  car.traverse((o) => {
    const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    if (!mesh.isMesh || !part.test(mesh.material.name)) return;
    const { index, attributes: { position } } = mesh.geometry;
    at.multiplyMatrices(toCar, mesh.matrixWorld);
    for (let i = 0, n = index?.count ?? position.count; i < n; i += 3) {
      corner.forEach((p, k) => p.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(at));
      middle.copy(corner[0]).add(corner[1]).add(corner[2]).divideScalar(3);
      // within the lamp's own size of its middle, and at the cab end (a Shinkansen's stand 7.5 m behind its nose)
      const reach = lamp.gap ? lamp.gap / 2 : Math.max(lamp.w, lamp.h) * 0.7;
      if (Math.abs(middle.x - x) > reach || Math.abs(middle.y - y) > reach || middle.z < 6) continue;
      for (const p of corner) box.expandByPoint(new THREE.Vector2(p.x, p.y));
    }
  });
  return box;
}

describe('the trains\' glowing lenses', () => {
  it.each(lines)('$key: each stands over a lamp of the model', async ({ key, lamps }) => {
    const [first, last] = await cars(key);
    for (const [what, car] of [['head', first], ['tail', last]] as const) {
      const lamp = lamps[what];
      for (const side of [1, -1]) {
        for (let i = 0; i < (lamp.n ?? 1); i++) {
          const x = side * (lamp.x + i * (lamp.gap ?? 0));
          const lens = lensAt(car, x, lamp.y, lamp, sharing(key) ? SHARED : LENS[what]), where = `${key} ${what} ${x.toFixed(3)}`;
          expect(lens.isEmpty(), where).toBe(false);
          const centre = lens.getCenter(new THREE.Vector2()), size = lens.getSize(new THREE.Vector2());
          expect(Math.abs(centre.x - x), `${where}: across, model ${centre.x.toFixed(3)}`).toBeLessThan(0.02);
          expect(Math.abs(centre.y - lamp.y), `${where}: up, model ${centre.y.toFixed(3)}`).toBeLessThan(0.02);
          expect(lamp.w, `${where}: width, model ${size.x.toFixed(3)}`).toBeLessThan(size.x * (WIDER[`${key} ${what}`] ?? 1.6));
          expect(lamp.h, `${where}: height, model ${size.y.toFixed(3)}`).toBeLessThan(size.y * (WIDER[`${key} ${what}`] ?? 1.6));
        }
      }
    }
  });

  it.each(lines)('$key: what mirrors like a pane is smooth in the model', async ({ key }) => {
    const panes = new Map<string, number>();
    for (const car of await cars(key)) car.traverse((o) => {
      const m = (o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material;
      if (m && isPane(m)) panes.set(m.name, m.roughness);
    });
    for (const [name, roughness] of panes) expect(roughness, name).toBeLessThan(0.2);
    // (a Shinkansen's windscreen belongs to the picture of its body)
    expect(panes.size, `${key}: panes`).toBeGreaterThan(key.startsWith('e5') ? -1 : 0);
  });

  it.each(lines)('$key: the end cars are as long as the model', async ({ key, train }) => {
    // both end cars are modelled with the cab ahead (+Z), from the middle between their bogies; the coupler's head is
    // the first thing there
    const reach = (car: THREE.Object3D) => {
      const toCar = car.matrixWorld.clone().invert(), at = new THREE.Matrix4(), p = new THREE.Vector3();
      let z = 0;
      car.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        at.multiplyMatrices(toCar, mesh.matrixWorld);
        const { position } = mesh.geometry.attributes;
        for (let i = 0; i < position.count; i++) z = Math.max(z, p.fromBufferAttribute(position, i).applyMatrix4(at).z);
      });
      return z;
    };
    const [first, last] = await cars(key);
    expect(Math.abs(reach(first) - trainNoseZ(train)), `front ${reach(first).toFixed(2)}`).toBeLessThan(0.25);
    expect(Math.abs(reach(last) - trainTailZ(train)), `rear ${reach(last).toFixed(2)}`).toBeLessThan(0.25);
  });
});
