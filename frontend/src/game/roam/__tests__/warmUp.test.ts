import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerCarTemplate } from '../../render/CarModel';
import { CarVisual } from '../../render/CarVisual';
import { mergeRigidParts } from '../../render/mergeParts';
import { identifyOptics } from '../../render/rearOptics';
import { CAR_SPECS, type RoadCarId } from '../../vehicle/carSpecs';
import { warmUp } from '../warmUp';

/** a new template of a car, as `carAssets` loads it: nothing has been worked out for it yet */
async function fresh(id: RoadCarId) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(() => ({ name: 'EXT_texture_webp', loadTexture: async () => new THREE.Texture() }));
  const { scene } = await loader.parseAsync(new Uint8Array(readFileSync(new URL(`../../../../public/models/cars/${id}.glb`, import.meta.url))).buffer, '');
  mergeRigidParts(scene);
  identifyOptics(id, scene);
  registerCarTemplate(id, scene);
}

const hulls = (v: CarVisual) => {
  const out: THREE.BufferGeometry[] = [];
  v.root.traverse((o) => void (o.userData.shadowHull && out.push((o as THREE.Mesh).geometry)));
  return out;
};

describe('a model prepared before its first vehicle', () => {
  afterEach(() => void vi.restoreAllMocks());

  it('leaves no hull and no wheels to be made by the vehicle, which throws the same shadows', async () => {
    const make = () => new CarVisual(CAR_SPECS.raijin, { headlights: true, shadows: true, rideHeight: 0.4 });
    // (a hull's bounding sphere is worked out once, when it is made)
    const made = vi.spyOn(THREE.BufferGeometry.prototype, 'computeBoundingSphere');
    const bare = () => made.mock.contexts.filter((g) => Object.keys((g as THREE.BufferGeometry).attributes).join() === 'position').length;

    await fresh('raijin');
    const plain = make(), without = bare(), shape = hulls(plain).map((g) => [g.attributes.position.count, g.index!.count]);
    // (one a wheel: the body's paint and its trim are a mesh each and seen from different sides, so they throw their own)
    expect(without).toBeGreaterThanOrEqual(4);

    await fresh('raijin');
    let steps = 0;
    const over = await warmUp(CAR_SPECS.raijin, undefined, true, async () => (steps++, true));
    // (the body, four wheels, their joining, and the vehicle itself: each in a frame of its own)
    expect(steps).toBeGreaterThanOrEqual(7);
    made.mockClear();
    const visual = make();
    expect(bare()).toBe(0);
    expect(hulls(visual).map((g) => [g.attributes.position.count, g.index!.count])).toEqual(shape);
    over();
    visual.dispose();
    plain.dispose();
  });

  it('stops where nobody wants it any more', async () => {
    await fresh('r34');
    let steps = 0;
    const over = await warmUp(CAR_SPECS.r34, undefined, true, async () => (steps++, false));
    expect(steps).toBeLessThanOrEqual(2);
    over();
  });
});
