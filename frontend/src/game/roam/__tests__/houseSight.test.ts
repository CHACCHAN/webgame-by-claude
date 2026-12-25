import { beforeAll, expect, it } from 'vitest';
import { GROUP_CAR, GROUP_GROUND, GROUP_WALL, RAPIER, groups, initRapier } from '../../vehicle/PhysicsWorld';
import { goesOn, standsFree } from '../houseSight';

beforeAll(initRapier);

it('finds the wall or the post a body would stand in, not the ground under it', () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }), put = (d: RAPIER.ColliderDesc, group: number) => world.createCollider(d.setCollisionGroups(groups(group, GROUP_CAR)));
  // level ground, a house's front along z at x = 1.2 from z = -4 to 4, a post at (0, 12)
  put(RAPIER.ColliderDesc.trimesh(new Float32Array([-50, 0, -50, 50, 0, -50, 50, 0, 50, -50, 0, 50]), new Uint32Array([0, 2, 1, 0, 3, 2])), GROUP_GROUND);
  put(RAPIER.ColliderDesc.trimesh(new Float32Array([1.2, 0, -4, 1.2, 0, 4, 1.2, 6, 4, 1.2, 6, -4]), new Uint32Array([0, 1, 2, 0, 2, 3])), GROUP_WALL);
  put(RAPIER.ColliderDesc.cylinder(2, 0.1).setTranslation(0, 2, 12), GROUP_WALL);
  world.step();
  // a car 1.8 m wide, 4.4 m long, and a tank
  const car = new RAPIER.RoundCuboid(0.82, 0.5, 2.12, 0.08), tank = new RAPIER.RoundCuboid(1.54, 0.85, 3.67, 0.08), at = (x: number, z: number) => ({ x, y: 0.7, z });
  expect(standsFree(world, car, at(0, 0), 0)).toBe(true);
  expect(standsFree(world, car, at(0.4, 0), 0)).toBe(false);
  // across the street its nose is in the house
  expect(standsFree(world, car, at(0, 0), Math.PI / 2)).toBe(false);
  expect(standsFree(world, tank, at(0, 0), 0)).toBe(false);
  expect(standsFree(world, tank, at(-0.6, 0), 0)).toBe(true);
  expect(standsFree(world, car, at(0.5, 11), 0)).toBe(false);
  expect(standsFree(world, car, at(0.5, 8), 0)).toBe(true);
  // from there the post is 1.7 m before its nose: no way on, but one back, and one past it
  expect(goesOn(world, car, at(0.5, 8), 0, 4)).toBe(false);
  expect(goesOn(world, car, at(0.5, 8), 0, 1)).toBe(true);
  expect(goesOn(world, car, at(-0.5, 8), Math.PI, 4)).toBe(true);
  expect(goesOn(world, car, at(1.4, 8), 0, 4)).toBe(true);
  world.free();
});
