import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { describe, expect, it } from 'vitest';
import { CAR_SPECS, type RoadCarId } from '../vehicle/carSpecs';
import { RidePose } from '../vehicle/ride';
import { registerCarTemplate } from './CarModel';
import { CarVisual } from './CarVisual';
import { mergeRigidParts } from './mergeParts';
import { identifyOptics } from './rearOptics';
import { shadeBodies, shadeTyre } from './vehicleShade';

async function load(id: RoadCarId, rideHeight = 0) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(() => ({ name: 'EXT_texture_webp', loadTexture: async () => new THREE.Texture() }));
  const file = new URL(`../../../public/models/cars/${id}.glb`, import.meta.url);
  const { scene } = await loader.parseAsync(new Uint8Array(readFileSync(file)).buffer, '');
  mergeRigidParts(scene);
  identifyOptics(id, scene);
  registerCarTemplate(id, scene);
  return new CarVisual(CAR_SPECS[id], { headlights: false, shadows: false, rideHeight });
}

describe('road car arch clearance', () => {
  // Loaded laps on Oboro, Kirifuri and Tenrou, plus a 1 m drop for the AE86.
  // Wheel, shell pitch and roll, steer, strokes in mm, spin modulo 2π,
  // then side rays by their height and place along the car from the rest hub (mm): the spots of the lip that the tyre
  // would reach there (12-25: of a grid of them over the whole arch none is reached with the stops).
  it.each([
    ['shiden', 1, 0.00674, 0.01287, 0.3222, [8.2, 93.4, -48.5, 10.0], 4.600, [[328, -195], [364, -130], [388, -104], [394, 13], [418, 52]]],
    ['hayate', 1, 0.00387, 0.01979, 0.5069, [124.4, 153.2, 116.4, 145.2], 2.547, [[334, -221], [388, -143], [418, -117], [436, -26], [448, -52]]],
    ['s15', 1, 0.00473, 0.01068, 0.3737, [25.1, 93.6, -38.5, -0.8], 2.810, [[334, -182], [364, -104], [382, -78], [388, -39], [400, -26]]],
    ['supra', 0, 0.00939, -0.02223, -0.3001, [100.3, 25.8, 10.5, -37.3], 0.796, [[280, -247], [334, -182], [376, -143], [418, -65], [442, 13]]],
    ['raijin', 1, 0.00595, 0.01699, 0.1848, [0.6, 104.5, -64.1, 28.4], 4.863, [[280, -260], [328, -169], [364, -143], [412, -65], [436, 0]]],
    ['r34', 0, 0.00921, -0.02574, -0.3446, [109.9, 32.6, 15.2, -37.7], 3.391, [[280, -260], [352, -182], [376, -195], [394, -65], [406, -91]]],
    ['cybertruck', 0, 0.00476, -0.01474, -0.4803, [75.4, 1.2, 5.9, -20.8], 2.724, [[520, -26]]],
    ['u9', 3, -0.00194, 0.00531, -0.4143, [-74.2, -33.7, -17.5, 69.4], 3.296, [[400, -156], [418, -104], [424, 91], [436, 0]]],
    ['su7', 0, 0.00544, -0.01668, -0.2054, [70.1, -6.6, 9.4, -24.9], 0.088, [[328, -234], [364, -156], [382, -143], [388, 13], [412, -117]]],
  ] as const)('keeps the %s outer panel clear of the spinning tyre', async (id, i, pitch, roll, steer, strokes, turn, spots) => {
    const visual = await load(id);
    try {
      const { body, wheels } = visual.rig;
      const { pivot, spin } = wheels[i], hub = pivot.position.clone();
      const tyre = spin.children.find(o => o instanceof THREE.Mesh && o.material.name === 'tire') as THREE.Mesh;
      const side = Math.sign(hub.x);
      visual.root.updateMatrixWorld(true);
      const ray = new THREE.Raycaster();
      // First surface from outside. Intersections with the hidden liner do not count.
      const panels = spots.map(([dy, dz]) => {
        ray.set(new THREE.Vector3(2 * side, hub.y + dy / 1000, hub.z + dz / 1000), new THREE.Vector3(-side, 0, 0));
        return ray.intersectObject(body)[0].point;
      });
      const ride = new RidePose();
      ride.pitch = pitch;
      ride.roll = roll;
      strokes.forEach((s, j) => ride.travel[j] = s / 1000);
      ride.spin[i] = turn;
      const pose = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), steer, ride };
      visual.syncFromPose(pose, 1 / 60);
      visual.root.updateMatrixWorld(true);
      const inside = (q: THREE.Vector3) => {
        // Count crossings radially out through the actual tread at this angle.
        const out = pivot.worldToLocal(q.clone());
        out.x = 0;
        ray.set(q, out.transformDirection(pivot.matrixWorld));
        const hits: THREE.Intersection[] = [];
        tyre.raycast(ray, hits);
        return hits.length % 2 === 1;
      };
      for (const panel of panels) {
        expect(inside(panel.clone().applyEuler(new THREE.Euler(pitch, 0, roll)))).toBe(true);
        expect(inside(body.localToWorld(panel))).toBe(false);
      }
      expect(pivot.position.toArray()).toEqual([hub.x, hub.y + strokes[i] / 1000, hub.z]);
      expect(pivot.rotation.y).toBe(i < 2 ? steer : 0);
      expect(spin.rotation.x).toBe(turn);

      const lift = body.position.y, x = body.rotation.x, z = body.rotation.z;
      expect(Math.abs(x)).toBeGreaterThanOrEqual(Math.abs(pitch) * 0.5 - 1e-12);
      expect(Math.abs(z)).toBeGreaterThanOrEqual(Math.abs(roll) * 0.5 - 1e-12);
      const mirror = new RidePose();
      mirror.pitch = pitch;
      mirror.roll = -roll;
      strokes.forEach((s, j) => mirror.travel[j ^ 1] = s / 1000);
      visual.syncFromPose({ ...pose, steer: -steer, ride: mirror }, 0);
      expect(body.position.y).toBeCloseTo(lift, 12);
      expect(body.rotation.x).toBeCloseTo(x, 12);
      expect(body.rotation.z).toBeCloseTo(-z, 12);
      visual.syncFromPose({ ...pose, steer: 0, ride: new RidePose() }, 0);
      expect(body.position.y).toBe(0);
    } finally {
      visual.dispose();
    }
  });

  it('moves both boxes with a loaded shell while all four shade contacts stay at the tyres', async () => {
    const car = await load('supra', 0.78);
    try {
      const ride = new RidePose();
      ride.pitch = 0.009;
      ride.roll = -0.022;
      ride.travel.splice(0, 4, 0.1, 0.025, 0.01, -0.037);
      const position = new THREE.Vector3(-250, 285, 1500);
      const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.04, 1.7, -0.05));
      car.syncFromPose({ position, quaternion, steer: -0.3, ride }, 0);
      shadeBodies(position, [car]);
      expect(car.rig.body.position.y).toBeGreaterThan(0.04);
      expect(car.shade).toHaveLength(2);
      for (const b of car.shade) expect(b.node).toBe(car.rig.body);
      const box = car.shade[0];
      car.rig.wheels.forEach(({ pivot }, i) => {
        const v = shadeTyre(car.shadeSlot, i);
        const foot = new THREE.Vector3(v.x, v.y, v.z).add(box.center).applyMatrix4(box.node.matrixWorld);
        const axle = pivot.position;
        const expected = new THREE.Vector3(axle.x, ride.travel[i], axle.z).applyMatrix4(car.rig.root.matrixWorld);
        expect(foot.distanceTo(expected)).toBeLessThan(1e-8);
      });
    } finally {
      car.dispose();
    }
  });

  it('keeps normal FD motion and meets a hard stop progressively, even across a replay seek', async () => {
    const car = await load('shiden');
    try {
      const { body } = car.rig;
      const roof = () => {
        const box = car.motion[0];
        return box.center.y + box.half.y;
      };
      const rest = roof();
      const ride = new RidePose();
      const pose = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), steer: Math.PI / 12, ride };
      ride.pitch = 0.004;
      ride.roll = -0.008;
      let previous = 0;
      for (let mm = 0; mm <= 200; mm++) {
        ride.travel[0] = mm / 1000;
        car.syncFromPose(pose, 1 / 60);
        if (mm <= 25) {
          expect(body.position.y).toBe(0);
          expect(body.rotation.x).toBe(ride.pitch);
          expect(body.rotation.z).toBe(ride.roll);
        }
        expect(body.position.y - previous).toBeGreaterThanOrEqual(-1e-12);
        expect(body.position.y - previous).toBeLessThanOrEqual(0.001001);
        previous = body.position.y;
      }
      ride.pitch = 0.025;
      ride.roll = -0.04;
      const recorded = new RidePose().copy(ride);
      car.syncFromPose(pose, 0);
      const lift = body.position.y;
      expect(lift).toBeGreaterThan(0.15);
      expect(roof()).toBeCloseTo(rest + lift, 12);
      expect(roof()).toBeCloseTo(rest + lift, 12);
      expect(ride).toEqual(recorded);
      car.syncFromPose({ ...pose, ride: new RidePose() }, 0);
      expect(body.position.y).toBe(0);
      expect(roof()).toBeCloseTo(rest, 12);
      car.syncFromPose(pose, 0);
      expect(body.position.y).toBe(lift);
    } finally {
      car.dispose();
    }
  });
});
