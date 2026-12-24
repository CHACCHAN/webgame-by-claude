import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { GROUP_CAR, GROUP_GROUND, PHYSICS_DT, type PhysicsWorld, RAPIER, groups, initRapier } from '../../vehicle/PhysicsWorld';
import { CAR_SPECS, type CarId } from '../../vehicle/carSpecs';
import { type VehicleInput, VehicleSim, emptyInput } from '../../vehicle/VehicleSim';
import { rest, stand } from '../pedals';

beforeAll(() => initRapier());

/** on a street that falls by `grade` towards +z (`heading` 0: ahead); the input is set once a frame, as the game does */
function onStreet(car: CarId, grade: number, seconds: number, speed: number, hands: (sim: VehicleSim, input: VehicleInput, t: number) => void, heading = 0) {
  const tilt = Math.atan(grade), world = new RAPIER.World({ x: 0, y: -9.81 * Math.cos(tilt), z: 9.81 * Math.sin(tilt) });
  world.timestep = PHYSICS_DT;
  world.createCollider(RAPIER.ColliderDesc.cuboid(3000, 1, 3000).setTranslation(0, -1, 0).setCollisionGroups(groups(GROUP_GROUND, GROUP_CAR)));
  const sim = new VehicleSim({ world } as unknown as PhysicsWorld, CAR_SPECS[car], new Vector3(), heading), input = emptyInput(), speeds: number[] = [];
  if (speed) sim.reset(new Vector3(), 0, speed);
  for (let i = 0; i < seconds * 120; i++) {
    if (i % 2 === 0) hands(sim, input, i / 120);
    sim.input = input;
    sim.preStep(PHYSICS_DT);
    world.step();
    sim.postStep(PHYSICS_DT);
    speeds.push(sim.forwardSpeed);
  }
  const moved = Math.hypot(sim.position.x, sim.position.z);
  world.free();
  return { sim, moved, speeds };
}

const KINDS: CarId[] = ['r34', 'cybertruck', 'nsr250r', 'ninjah2', 'e231', 'e5', 'type10', 'type16', 'roach'];

describe('the pedals of a vehicle nobody drives', () => {
  it.each(KINDS)('%s: a menu opened while it backs up stops it, and it stays', (car) => {
    let from = 0;
    const { speeds, sim } = onStreet(car, 0, 22, 0, (v, i, t) => {
      Object.assign(i, emptyInput());
      if (t < 5) i.brake = 1;
      else rest(v, i);
      if (t < 5) from = v.forwardSpeed;
    });
    expect(from).toBeLessThan(-0.8);
    // (as it stood when the menu opened: not a bit faster afterwards, and in the end it stands)
    expect(Math.min(...speeds.slice(5.1 * 120))).toBeGreaterThan(from - 0.25);
    expect(Math.abs(speeds[speeds.length - 1])).toBeLessThan(0.05);
    expect(sim.gear).toBe(1);
  });

  it.each(KINDS)('%s: left alone on a hill of 12 % it stays where it stands', (car) => {
    for (const [grade, heading] of [[0.12, 0], [-0.12, 0], [0.12, Math.PI / 2]]) {
      const { moved, speeds, sim } = onStreet(car, grade, 12, 0, (v, i) => {
        Object.assign(i, emptyInput());
        stand(v, i);
      }, heading);
      expect(moved, `${grade} heading ${heading}`).toBeLessThan(0.1);
      expect(Math.abs(speeds[speeds.length - 1])).toBeLessThan(0.02);
      expect(Math.abs(Math.atan2(sim.forward.x, sim.forward.z) - heading)).toBeLessThan(0.01);
    }
  });

  it('a push moves a parked car, and its driver still drives off as ever', () => {
    let pushed = 0;
    const { sim } = onStreet('r34', 0, 8, 0, (v, i, t) => {
      Object.assign(i, emptyInput());
      if (t > 2 && !pushed) v.body.applyImpulse({ x: v.spec.mass * 2, y: 0, z: 0 }, true), (pushed = v.position.x);
      if (t > 5) i.throttle = 1;
      stand(v, i);
    });
    expect(Math.abs(sim.position.x - pushed)).toBeGreaterThan(0.1);
    expect(sim.forwardSpeed).toBeGreaterThan(8);
  });

  it('nobody holds a vehicle that is driven, that rolls, or a tank that turns on the spot', () => {
    const held = (car: CarId, speed: number, set: Partial<VehicleInput>) => {
      let any = false;
      onStreet(car, 0, 0.5, speed, (v, i, t) => {
        Object.assign(i, emptyInput(), set);
        // (the first step reads the speed it was given)
        if (t > 0) stand(v, i), (any ||= !!i.park);
      });
      return any;
    };
    expect(held('r34', 0, { throttle: 0.3 })).toBe(false);
    expect(held('r34', 8, {})).toBe(false);
    expect(held('type10', 0, { steer: 1 })).toBe(false);
    expect(held('r34', 0, { steer: 1 })).toBe(true);
  });
});
