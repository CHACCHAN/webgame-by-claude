import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CAR_SPECS, type CarId } from '../vehicle/carSpecs';
import { CarVisual, TAIL_LAMP } from './CarVisual';
import { VehicleSim } from '../vehicle/VehicleSim';

/** A posed car: at `at`, turned by `yaw` (heading 0 = +Z), in a scene. */
function posed(id: CarId, at: THREE.Vector3, yaw: number, opts: { ghost?: boolean } = {}) {
  const visual = new CarVisual(CAR_SPECS[id], { headlights: true, shadows: false, rideHeight: 0, ghost: opts.ghost });
  const scene = new THREE.Group();
  scene.add(visual.root);
  visual.root.position.copy(at);
  visual.root.rotation.set(0, yaw, 0);
  scene.updateMatrixWorld(true);
  return visual;
}

describe('the tail lamps as a light on what is behind a vehicle', () => {
  const at = new THREE.Vector3(120, 4, -30);
  const p = new THREE.Vector3(), back = new THREE.Vector3();

  it('works from the braking pedal in each gear and the hold on the grid', () => {
    const sim = Object.create(VehicleSim.prototype) as VehicleSim;
    const pedals = (gear: number, throttle: number, brake: number, hold = false) => {
      sim.gear = gear;
      sim.input = { throttle, brake, steer: 0, handbrake: false, hold };
      return sim.stopLights;
    };
    expect(pedals(1, 1, 0)).toBe(false);
    expect(pedals(1, 0, 1)).toBe(true);
    expect(pedals(-1, 0, 1)).toBe(false);
    expect(pedals(-1, 1, 0)).toBe(true);
    expect(pedals(1, 0, 0, true)).toBe(true);
  });

  it('places the reflected lamps in the visible model frame including the suspension offset', () => {
    const car = new CarVisual(CAR_SPECS.r34, { headlights: true, shadows: false, rideHeight: 0.46 });
    car.root.position.set(20, 101, -4);
    car.root.rotation.set(0.09, 0.6, -0.04);
    car.setHeadlights(1, true);
    const got: THREE.Vector3[] = [];
    car.tailImages((p) => got.push(p.clone()));
    expect(got).toHaveLength(2);
    for (const [i, source] of car.rig.anchors.taillights.entries()) {
      expect(got[i].distanceTo(car.rig.root.localToWorld(source.clone()))).toBeLessThan(1e-5);
    }
  });

  it('are out by day, lit at night, bright braking, behind the car and shining backwards', () => {
    const yaw = 0.7;
    const car = posed('r34', at, yaw);
    // (by day the lamps are at 0.6, `Game.createRacer`: braking lights no smoke then either)
    for (const day of [0, 0.6]) {
      car.setHeadlights(day, true);
      for (const braking of [true, false]) {
        car.setBrakeLights(braking);
        expect(car.tailLamps(p, back)).toBe(0);
      }
    }
    car.setHeadlights(1, true);
    expect(car.tailLamps(p, back)).toBe(TAIL_LAMP.lit);
    car.setBrakeLights(true);
    expect(car.tailLamps(p, back)).toBe(TAIL_LAMP.brake);
    // backwards: -Z of the car, turned by its yaw
    const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    expect(back.dot(fwd)).toBeCloseTo(-1, 5);
    // the pair's middle: behind the car's middle by most of half its length, on its centre line, above the road
    const rel = p.clone().sub(at);
    const along = rel.dot(fwd);
    const spec = CAR_SPECS.r34;
    expect(along).toBeLessThan(-spec.size.length * 0.3);
    expect(along).toBeGreaterThan(-spec.size.length * 0.6);
    expect(Math.abs(rel.dot(new THREE.Vector3(fwd.z, 0, -fwd.x)))).toBeLessThan(0.2);
    // (a car's tail lamps stand between knee and shoulder height)
    expect(p.y - at.y).toBeGreaterThan(0.4);
    expect(p.y - at.y).toBeLessThan(1.3);
  });

  it('light nothing behind a ghost, a train or a fighter', () => {
    const ghost = posed('r34', at, 0, { ghost: true });
    ghost.setHeadlights(1, true);
    ghost.setBrakeLights(true);
    expect(ghost.tailLamps(p, back)).toBe(0);
    for (const id of ['e231', 'f15j'] as CarId[]) {
      expect(CAR_SPECS[id]).toBeTruthy();
      const v = posed(id, at, 0);
      v.setHeadlights(1, true);
      v.setBrakeLights(true);
      expect(v.tailLamps(p, back)).toBe(0);
    }
  });
});
