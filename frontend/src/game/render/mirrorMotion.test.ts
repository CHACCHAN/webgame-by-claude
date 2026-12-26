import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { nextWays, wayOf } from './mirrorMotion';

/** where a place at rest was, seen from the vehicle a frame ago, as the shader works it out: `way` = R in the first three columns, the way in the fourth, the vehicle's place in the fourth row */
function apply(m: THREE.Matrix4, p: THREE.Vector3) {
  const e = m.elements, x = p.x - e[3], y = p.y - e[7], z = p.z - e[11];
  return new THREE.Vector3(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
}
const pose = (car: THREE.Object3D, x: number, y: number, z: number, turn: number, lean: number) => {
  car.position.set(x, y, z);
  car.rotation.set(lean, turn, lean * 0.4);
  car.updateMatrixWorld(true);
};

describe('how a mirror image goes over a moving vehicle', () => {
  it('takes a place at rest to where the vehicle saw it a frame ago', () => {
    const car = new THREE.Object3D(), house = new THREE.Vector3(1830.4, 41.2, -2210.7);
    pose(car, 1800, 35, -2200, 0.4, 0.01);
    wayOf(car);
    const before = car.matrixWorld.clone();
    nextWays();
    pose(car, 1800.45, 35.02, -2199.8, 0.43, 0.02);
    const away = apply(wayOf(car), house), want = house.clone().applyMatrix4(before.invert()).applyMatrix4(car.matrixWorld).sub(house);
    expect(want.length()).toBeGreaterThan(0.4);
    expect(away.distanceTo(want)).toBeLessThan(1e-6);
    // (asked for by every mesh of the vehicle: one answer a frame)
    expect(apply(wayOf(car), house).distanceTo(want)).toBeLessThan(1e-6);
  });

  it('stands still with a vehicle at rest, after a jump and after frames in which nobody asked', () => {
    const car = new THREE.Object3D(), way = () => Math.max(...wayOf(car).elements.map(Math.abs));
    nextWays();
    pose(car, 10, 0, 10, 0, 0);
    wayOf(car);
    nextWays();
    expect(way()).toBe(0);
    nextWays();
    pose(car, 60, 0, 10, 0, 0);
    expect(way()).toBe(0);
    nextWays();
    nextWays();
    pose(car, 60.5, 0, 10, 0, 0);
    expect(way()).toBe(0);
    nextWays();
    pose(car, 61, 0, 10, 0, 0);
    expect(way()).toBeGreaterThan(0.4);
  });
});
