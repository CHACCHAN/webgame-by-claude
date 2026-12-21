import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { describe, expect, it } from 'vitest';
import { CAR_ORDER, CAR_SPECS } from '../vehicle/carSpecs';
import { rigFromTemplate } from './CarModel';
import { CarVisual } from './CarVisual';
import { mergeRigidParts } from './mergeParts';
import { identifyOptics } from './rearOptics';
import { MOTION, motionBox, motionCut, motionFrame, motionScene, motionState } from './motionBlur';

function setup() {
  const root = new THREE.Group();
  const box = motionBox(root, new THREE.Vector3(0, 0.6, 0), new THREE.Vector3(0.9, 0.6, 2.3));
  const body = { root, motion: [box] };
  const wheels = box.wheels = [1, -1, 1, -1].map((side, i) => {
    const pivot = new THREE.Group(), spin = new THREE.Group();
    root.add(pivot);
    pivot.add(spin);
    pivot.position.set(side * 0.75, 0.33, i < 2 ? 1.3 : -1.3);
    const brake = { center: new THREE.Vector3(0, 0.04, -0.13), half: new THREE.Vector3(0.06, 0.09, 0.06) };
    return { pivot, spin, radius: 0.33, halfWidth: 0.12, brake, back: -0.04 };
  });
  const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 2000);
  const move = (x: number, z = 0) => {
    camera.position.set(x, 1.5, z);
    camera.lookAt(root.position);
  };
  move(6);
  const draw = (dt = 1 / 60, active = true, allowed = true) => {
    motionScene(active, [body], dt);
    motionFrame(camera, 1920, 1080, allowed);
    return motionState().wheelSweep;
  };
  motionCut();
  expect(draw()).toEqual([]);
  return { root, wheels, move, draw };
}

describe('motion blur on a steered road wheel', () => {
  it.each(CAR_ORDER)('measures all four %s rims separately from the tyres and fixed brakes', async id => {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    loader.register(() => ({ name: 'EXT_texture_webp', loadTexture: async () => new THREE.Texture() }));
    const file = new URL(`../../../public/models/cars/${id}.glb`, import.meta.url);
    const { scene } = await loader.parseAsync(new Uint8Array(readFileSync(file)).buffer, '');
    mergeRigidParts(scene);
    identifyOptics(id, scene);
    const spec = CAR_SPECS[id], rig = rigFromTemplate(scene, spec), root = new THREE.Group();
    root.add(rig.root);
    const hubs = rig.wheels.map(({ pivot }) => pivot.position.y);
    // Exercise the real getters without creating lights or loading textures.
    const car: CarVisual = Object.assign(Object.create(CarVisual.prototype), { spec, rig, root, hubs, rideHeight: 0 });
    rig.wheels[0].spin.rotation.x = 100.25;
    rig.wheels[0].pivot.rotation.y = 0.35;
    const wheels = car.motion[0].wheels!;
    expect(wheels).toHaveLength(4);
    expect(car.motion[0].wheels).toBe(wheels);
    const box = car.motion[0], floor = () => car.motion[0].center.y - box.half.y;
    const top = box.center.y + box.half.y;
    expect(floor()).toBeCloseTo(0.055);
    rig.wheels[0].spin.rotation.x += Math.PI / 4;
    expect(floor()).toBeCloseTo(0.055);
    rig.wheels[1].pivot.position.y += 0.02;
    rig.wheels[2].pivot.position.y -= 0.01;
    expect(floor()).toBeCloseTo(0.09);
    expect(box.center.y + box.half.y).toBeCloseTo(top);
    for (const [i, w] of wheels.entries()) {
      expect(w.pivot).toBe(rig.wheels[i].pivot);
      expect(w.spin).toBe(rig.wheels[i].spin);
      expect(w.radius / hubs[i]).toBeGreaterThan(0.6);
      expect(w.radius / hubs[i]).toBeLessThan(0.83);
      expect(w.brake.half.y).toBeLessThan(w.radius);
      const front = Math.sign(w.pivot.position.x) * w.brake.center.x + w.brake.half.x;
      expect(front + 0.004).toBeLessThan(w.halfWidth * 0.78);
    }
  });

  it('takes independent unwrapped angles, including a full turn, a reversal and a locked wheel', () => {
    const { wheels, draw } = setup();
    wheels[0].pivot.rotation.y = 0.25;
    wheels[0].spin.rotation.x += Math.PI * 2;
    wheels[2].spin.rotation.x -= 0.7;
    const sweep = draw(1 / 30);
    expect(sweep[0]).toBeCloseTo(2 * Math.PI * 30 * MOTION.exposure);
    expect(sweep[1]).toBeCloseTo(-0.7 * 30 * MOTION.exposure);
    wheels[2].spin.rotation.x -= 0.35;
    const one = draw();
    expect(one).toHaveLength(1);
    expect(one[0]).toBeCloseTo(sweep[1], 12);
    expect(draw()).toEqual([]);
  });

  it('selects the outward faces, skips distant and edge-on wheels, and follows the sign of the axle', () => {
    const { wheels, move, draw } = setup();
    const spin = () => wheels.forEach((w, i) => { w.spin.rotation.x += (i + 1) * 0.4; });
    move(-6);
    spin();
    expect(draw()).toEqual([]); // camera jump
    spin();
    const left = draw();
    expect(left).toHaveLength(2);
    expect(left[0]).toBeCloseTo(-0.8 * 60 * MOTION.exposure);
    expect(left[1]).toBeCloseTo(-1.6 * 60 * MOTION.exposure);
    for (const [x, z] of [[0, 8], [100, 0]]) {
      move(x, z);
      spin(); draw();
      spin();
      expect(draw()).toEqual([]);
    }
  });

  it('drops stale motion at cuts, pauses, teleports, hidden cars and changes of phase or quality', () => {
    const { wheels, root, move, draw } = setup();
    const spin = () => { wheels[0].spin.rotation.x += 1; };
    spin();
    expect(draw()).toHaveLength(1);
    for (const change of [motionCut, () => { root.position.z += 26; }, () => { draw(0.1, false); },
      () => { draw(0.1, true, false); }, () => { root.visible = false; draw(); root.visible = true; }]) {
      change();
      spin();
      expect(draw()).toEqual([]);
      root.position.z = 0;
      move(6);
      draw();
      spin();
      expect(draw()).toHaveLength(1);
    }
    spin();
    expect(draw(0)).toEqual([]);
    spin();
    const before = draw()[0], shutter = MOTION.exposure;
    try {
      MOTION.hold = true;
      MOTION.exposure *= 0.5;
      expect(draw(0)[0]).toBeCloseTo(before * 0.5);
    } finally {
      MOTION.hold = false;
      MOTION.exposure = shutter;
    }
    spin();
    expect(draw()).toEqual([]);
  });
});
