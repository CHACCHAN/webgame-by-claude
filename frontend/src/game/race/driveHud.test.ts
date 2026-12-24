import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CAR_SPECS, type CarId } from '../vehicle/carSpecs';
import type { VehicleInput, VehicleSim } from '../vehicle/VehicleSim';
import { emptyDrive, fillDrive, restartDrive } from './driveHud';

const SEEN = { lean: 0, wings: 0, lamps: 0 } as const;
/** a vehicle on level ground as the instruments see it */
function sim(id: CarId, input: Partial<VehicleInput>, over: Partial<VehicleSim> = {}) {
  const wheel = { grounded: true, skid: 0, driven: true, front: true, steer: 0, radius: 0.3, angularVelocity: (over.forwardSpeed ?? 0) / 0.3 };
  return {
    spec: CAR_SPECS[id], input: { throttle: 0, brake: 0, steer: 0, handbrake: false, ...input }, gear: 1, rpm: 5000, autoShift: true, shifting: false, forwardSpeed: 0, yawRate: 0, slipAngle: 0,
    wheels: [wheel, wheel], forward: new Vector3(0, 0, 1), right: new Vector3(-1, 0, 0), up: new Vector3(0, 1, 0), position: new Vector3(0, 0.5, 0), rideHeight: 0.5, traction: 0, spool: 0, thrust: 0, liftShare: 0,
    ...over,
  } as unknown as VehicleSim;
}

describe('what the instruments are told of the vehicle', () => {
  it('the pedals as the vehicle obeys them: swapped in reverse, held on the grid, not under a reverser', () => {
    const d = emptyDrive();
    fillDrive(d, sim('hayate', { throttle: 0.7, brake: 0.1 }), 0, SEEN);
    expect([d.throttle, d.brake]).toEqual([0.7, 0.1]);
    fillDrive(d, sim('hayate', { brake: 0.8 }, { gear: -1 }), 0, SEEN);
    expect([d.throttle, d.brake]).toEqual([0.8, 0]);
    fillDrive(d, sim('hayate', { throttle: 0.9, hold: true }), 0, SEEN);
    expect([d.throttle, d.brake, d.power]).toEqual([0.9, 1, 0]);
    // a train set back by its reverser: the lever still means what it says
    fillDrive(d, sim('e233', { throttle: 0.6, way: -1 }, { gear: -1 }), 0, SEEN);
    expect([d.throttle, d.brake]).toEqual([0.6, 0]);
  });

  it('counts distance and time from the start, not while it is held on the grid or paused', () => {
    const d = emptyDrive();
    for (let i = 0; i < 60; i++) fillDrive(d, sim('hayate', { hold: true }), 1 / 60, SEEN);
    expect([d.trip, d.time]).toEqual([0, 0]);
    for (let i = 0; i < 120; i++) fillDrive(d, sim('hayate', {}, { forwardSpeed: 20 }), 1 / 60, SEEN);
    fillDrive(d, sim('hayate', {}, { forwardSpeed: 20 }), 0, SEEN);
    expect(d.trip).toBeCloseTo(40, 6);
    expect(d.time).toBeCloseTo(2, 6);
    // (a number of its own for every start: the levers of a touch screen go to rest by it)
    expect(d.start).toBe(0);
    restartDrive(d);
    expect([d.trip, d.time, d.gLong, d.gLat, d.start]).toEqual([0, 0, 0, 0, 1]);
  });

  it('shows the acceleration, but not a vehicle put back on the road as one', () => {
    const d = emptyDrive();
    let v = 0;
    for (let i = 0; i < 120; i++) fillDrive(d, sim('hayate', { throttle: 1 }, { forwardSpeed: (v += (0.5 * 9.81) / 60) }), 1 / 60, SEEN);
    expect(d.gLong).toBeCloseTo(0.5, 2);
    const before = d.gLong;
    fillDrive(d, sim('hayate', {}, { forwardSpeed: 0 }), 1 / 60, SEEN);
    expect(d.gLong).toBeLessThan(before);
    expect(d.gLong).toBeGreaterThan(0);
    // a left-hand bend pushes to the left: − to the right
    for (let i = 0; i < 120; i++) fillDrive(d, sim('hayate', {}, { forwardSpeed: 20, yawRate: 0.4 }), 1 / 60, SEEN);
    expect(d.gLat).toBeCloseTo(-0.815, 2);
  });
});
