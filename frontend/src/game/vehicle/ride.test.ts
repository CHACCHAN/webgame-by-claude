import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { GhostPlayer, GhostRecorder, decodeGhost, encodeGhost } from '../race/Ghost';
import { CarVisual } from '../render/CarVisual';
import { CAR_SPECS } from './carSpecs';
import { RideMotion, RidePose, TYRE_FORCE_LIFT } from './ride';
import { PHYSICS_DT as dt } from './PhysicsWorld';

const spec = CAR_SPECS.r34;
const height = (spec.clearance ?? 0.16) + spec.size.height / 2;
function tyres() {
  return Array.from({ length: 4 }, (_, i) => ({
    radius: spec.wheelRadius, mount: new Vector3(0, spec.wheelRadius + 0.16 - height, 0),
    length: 0.16, rotation: i,
  }));
}

describe('road car body and wheel motion', () => {
  it('settles at the spring and anti-roll moments for the actual tyre impulses', () => {
    const ride = new RideMotion(spec), wheels = tyres();
    const { mass, suspension: { stiffness: k, antiRoll }, comHeight, track, wheelbase } = spec;
    const force = mass * 8, couple = force * comHeight * TYRE_FORCE_LIFT;
    const drive = (f: number, r: number) => {
      for (let j = 0; j < 3 / dt; j++) ride.step(dt, force * f * dt, force * r * dt, wheels, height);
    };
    drive(0, 0);
    expect(ride.current.pitch).toBe(0);
    drive(1, 1);
    expect(ride.current.pitch).toBeCloseTo(-couple / (k * wheelbase ** 2), 6);
    expect(ride.current.roll).toBeCloseTo(-couple / ((k + 2 * antiRoll) * track ** 2), 6);
    const { pitch, roll } = ride.current;
    drive(-1, -1);
    expect(ride.current.pitch).toBeCloseTo(-pitch, 6);
    expect(ride.current.roll).toBeCloseTo(-roll, 6);
    drive(0, 0);
    expect(ride.current.pitch).toBeCloseTo(0, 6);
    expect(ride.current.roll).toBeCloseTo(0, 6);
  });

  it('bounds an impact, then forgets wheel and spring history at respawn', () => {
    const ride = new RideMotion(spec), wheels = tyres();
    ride.step(dt, 1e9, -1e9, wheels, height);
    expect(ride.current.pitch).toBe(-0.025);
    expect(ride.current.roll).toBe(0.04);
    ride.reset();
    wheels[0].length = 0.25;
    wheels[1].length = 0.14;
    wheels[2].rotation = 32;
    ride.step(dt, 0, 0, wheels, height);
    expect(ride.previous).toEqual(ride.current);
    expect(ride.previous.spin[2]).toBe(32);
    expect(ride.current.travel[0]).toBeCloseTo(-0.09);
    expect(ride.current.travel[1]).toBeCloseTo(0.02);
    expect(ride.current.pitch + ride.current.roll).toBe(0);
  });

  it('restores independent locked, spinning and reversing wheels during a replay, keeping format 1 intact', async () => {
    const v = new Vector3(), q = new Quaternion(), rec = new GhostRecorder(), old = new GhostRecorder();
    const pose = new RidePose(), sample = new RidePose();
    for (let j = 0; j < 2; j++) {
      pose.roll = 0.01 * j;
      pose.pitch = -0.008 * j;
      pose.travel[1] += 0.04 * j;
      pose.spin[0] = 16 * j;
      pose.spin[1] = -8 * j;
      rec.sample(0.05 * j, v, q, 0.2, true, false, pose);
      old.sample(0.05 * j, v, q, 0.2);
    }
    const replay = new GhostPlayer(rec.data());
    pose.spin.fill(99);
    const p = replay.pose(0.025, v, q, sample);
    expect(p.ride).toBe(sample);
    expect(sample.pitch).toBeCloseTo(-0.004);
    expect(sample.roll).toBeCloseTo(0.005);
    expect(sample.travel[1]).toBeCloseTo(0.02);
    expect(sample.spin).toEqual([8, -4, 0, 0]);
    const car = new CarVisual(spec, { headlights: true, shadows: true, rideHeight: height });
    try {
      const hubs = car.rig.wheels.map(w => w.pivot.position.y);
      car.syncFromPose({ ...p, position: v, quaternion: q }, dt);
      expect(car.rig.body.rotation.x).toBe(sample.pitch);
      expect(car.rig.body.rotation.z).toBe(sample.roll);
      expect(car.rig.wheels.map(w => w.spin.rotation.x)).toEqual(sample.spin);
      expect(car.rig.wheels.map(w => w.pivot.position.y)).toEqual(hubs.map((y, i) => y + sample.travel[i]));
      expect(car.rig.wheels.map(w => w.pivot.rotation.y)).toEqual([0.2, 0.2, 0, 0]);
      const rear = new Vector3(), back = new Vector3();
      // (the lamps throw light behind the car only while the road's are lit)
      car.setHeadlights(1, true);
      expect(car.tailLamps(rear, back)).toBeGreaterThan(0);
      expect(back.y).toBeCloseTo(Math.sin(sample.pitch), 5);
    } finally { car.dispose(); }
    const encoded = await encodeGhost(rec.data());
    expect(encoded).toEqual(await encodeGhost(old.data()));
    const stored = new GhostPlayer(await decodeGhost(encoded));
    expect(stored.pose(0.025, v, q, sample).ride).toBeUndefined();
  });
});
