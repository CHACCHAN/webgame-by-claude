import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { RAPIER, initRapier, groups, GROUP_GROUND, GROUP_CAR, GROUP_WALL, PHYSICS_DT, PhysicsWorld } from '../vehicle/PhysicsWorld';
import { VehicleSim, emptyInput, type VehicleInput } from '../vehicle/VehicleSim';
import { CAR_ORDER, CAR_SPECS, VEHICLE_ORDER, type CarId } from '../vehicle/carSpecs';
import { KIND_TRAITS, kindOf } from '../vehicle/kinds';
import { TRAIN_INFO, TRAIN_ORDER } from '../vehicle/trains';
import { BIKE_ORDER } from '../vehicle/bikes';
import { Track } from '../track/Track';
import { OBORO_DOWNHILL } from '../track/courseDesign';
import { RacingLine } from '../ai/RacingLine';
import { AIDriver, AI_PROFILES } from '../ai/AIDriver';
import { ProxyCar } from '../net/ProxyCar';
import { RemoteBody } from '../net/RemoteBody';
import { PeerReceiver } from '../net/PeerReceiver';
import { newPose } from '../net/PeerTrack';
import type { NetState } from '../net/codec';
import { Quaternion } from 'three';

beforeAll(async () => {
  await initRapier();
});

function flatPad() {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = PHYSICS_DT;
  // 40 km square: a Shinkansen at full power covers kilometres
  world.createCollider(RAPIER.ColliderDesc.cuboid(20000, 1, 20000).setTranslation(0, -1, 0).setCollisionGroups(groups(GROUP_GROUND, GROUP_CAR)));
  return { world } as unknown as PhysicsWorld;
}

function drive(car: CarId, seconds: number, control: (t: number, v: VehicleSim, i: VehicleInput) => void, speed = 0) {
  const phys = flatPad();
  const v = new VehicleSim(phys, CAR_SPECS[car], new Vector3(), 0);
  if (speed) v.reset(new Vector3(), 0, speed);
  const input = emptyInput();
  let maxSlip = 0;
  for (let t = 0; t < seconds; t += PHYSICS_DT) {
    control(t, v, input);
    v.input = input;
    v.preStep(PHYSICS_DT);
    phys.world.step();
    v.postStep(PHYSICS_DT);
    maxSlip = Math.max(maxSlip, Math.abs(v.slipAngle));
  }
  phys.world.free();
  return { v, maxSlip };
}

describe('VehicleSim', () => {
  it('restarts tangent to the lane on the steep Oboro hairpin, at rest and rolling', () => {
    const track = new Track(OBORO_DOWNHILL);
    const physics = new PhysicsWorld(track);
    try {
      const v = new VehicleSim(physics, CAR_SPECS.r34, track.pointAt(60), track.headingAt(60));
      physics.step();
      for (const [s, lat, speed] of [[1097.4, 2, 16.7], [1097.4, -2, 0], [1097.4, 2, 0]]) {
        v.resetOnTrack(s, lat, speed);
        const across = track.pointAt(s, 1).sub(track.pointAt(s, -1)).normalize();
        const reprojection = v.position.clone().addScaledVector(v.up, -v.rideHeight);
        expect(reprojection.distanceTo(track.pointAt(s, lat))).toBeLessThan(0.0001);
        expect(v.up.dot(across)).toBeCloseTo(0, 5);
        expect(v.wheels.every(w => w.compression > 0)).toBe(true);
        expect(v.forward.dot(v.velocity)).toBeCloseTo(speed, 4);
        expect(v.forward.y).toBeLessThan(-0.04);
        expect(v.prevQuaternion.angleTo(v.quaternion)).toBeLessThan(0.001);
        let landing = 0;
        for (let i = 0; i < 90; i++) {
          v.preStep(PHYSICS_DT);
          physics.step();
          v.postStep(PHYSICS_DT);
          landing = Math.max(landing, v.impact);
        }
        expect(landing).toBeLessThan(0.25);
        expect(v.wheels.every(w => w.grounded)).toBe(true);
      }
    } finally {
      physics.dispose();
    }
  });

  it.each(CAR_ORDER)('%s settles on its suspension and accelerates', (car) => {
    const { v } = drive(car, 8, (_t, _v, i) => (i.throttle = 1));
    expect(v.speed * 3.6).toBeGreaterThan(80);
    expect(v.up.y).toBeGreaterThan(0.95);
    expect(v.wheels.every((w) => w.grounded)).toBe(true);
  });

  it('stops from 100 km/h within a sensible distance', () => {
    // release the pedal once stopped (holding it would engage reverse)
    const { v } = drive('hayate', 6, (_t, car, i) => (i.brake = car.forwardSpeed > 0.3 ? 1 : 0), 100 / 3.6);
    expect(v.speed).toBeLessThan(0.5);
    expect(Math.abs(v.position.z)).toBeLessThan(50);
  });

  it('handbrake + steer starts a slide, and the assist prevents spinning out', () => {
    const { maxSlip } = drive('hayate', 3, (t, _v, i) => {
      i.throttle = 0.5;
      i.steer = t > 0.2 && t < 1.2 ? -0.8 : 0;
      i.handbrake = t > 0.2 && t < 0.6;
    }, 60 / 3.6);
    expect(maxSlip).toBeGreaterThan(0.3);
    const abuse = drive('shiden', 4, (_t, _v, i) => { i.throttle = 1; i.steer = 1; }, 80 / 3.6);
    expect(abuse.maxSlip).toBeLessThan(1.6);
  });

  it('a 45° wall hit at 100 km/h glances off: no bounce, not spun round, not thrown out into the road', () => {
    for (const car of ['hayate', 's15', 'shiden'] as CarId[]) {
      const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
      world.timestep = PHYSICS_DT;
      world.createCollider(RAPIER.ColliderDesc.cuboid(5000, 1, 5000).setTranslation(0, -1, 0).setCollisionGroups(groups(GROUP_GROUND, GROUP_CAR)));
      // a long wall along z at x = 0, the course walls' material
      world.createCollider(RAPIER.ColliderDesc.cuboid(0.2, 1, 2000).setTranslation(-0.2, 1, 0).setCollisionGroups(groups(GROUP_WALL, GROUP_CAR)).setFriction(0.05).setRestitution(0.15));
      const phys = { world } as unknown as PhysicsWorld;
      const heading = -Math.PI / 4;
      const v = new VehicleSim(phys, CAR_SPECS[car], new Vector3(4, 0, 0), heading);
      v.reset(new Vector3(4, 0, 0), heading, 100 / 3.6);
      const input = emptyInput();
      input.throttle = 0.4;
      let hit = -1, bounce = 0, yaw0 = 0, yaw1 = 0, off = 0;
      const yawOf = () => { const f = new Vector3(0, 0, 1).applyQuaternion(v.quaternion); return Math.atan2(f.x, f.z); };
      for (let t = 0; t < 3; t += PHYSICS_DT) {
        v.input = input;
        v.preStep(PHYSICS_DT);
        world.step();
        v.postStep(PHYSICS_DT);
        if (hit < 0 && v.impact > 0) { hit = t; yaw0 = yawOf(); }
        if (hit >= 0 && t - hit <= 1) { bounce = Math.max(bounce, v.velocity.x); yaw1 = yawOf(); off = v.position.x; }
      }
      world.free();
      expect(hit).toBeGreaterThan(0);
      // (before: S15 and RX-7 bounced off at ~35 km/h, turned 92° and ended 6 m from the wall)
      expect(bounce * 3.6).toBeLessThan(5);
      expect(Math.abs(yaw1 - yaw0)).toBeLessThan((55 * Math.PI) / 180);
      expect(off).toBeLessThan(2);
    }
  });

  it('a power slide (a stab of the throttle mid-corner) settles at a holdable angle, and the 4WD cars drift too', () => {
    const slide = (car: CarId) => {
      let held = 0, peak = 0;
      drive(car, 4, (t, v, i) => {
        i.throttle = t < 0.4 ? 0.3 : 1;
        i.steer = t < 2.5 ? 0.7 : 0;
        const s = Math.abs((v.slipAngle * 180) / Math.PI);
        if (s > 15 && v.speed > 5) held += PHYSICS_DT;
        peak = Math.max(peak, s);
      }, 70 / 3.6);
      return { held, peak };
    };
    for (const car of ['hayate', 's15', 'shiden'] as CarId[]) {
      const { held, peak } = slide(car);
      // (before: 73–77°, at the edge of a spin)
      expect(held).toBeGreaterThan(2);
      expect(peak).toBeLessThan(60);
    }
    // (before: the Impreza and the R34 could not power over at all)
    for (const car of ['raijin', 'r34'] as CarId[]) expect(slide(car).held).toBeGreaterThan(1.5);
  });

  it('a bend taken flat out at full lock, or braked into, stays a grip corner (no slide unless asked for)', () => {
    const corner = (car: CarId, kmh: number, control: (t: number, i: VehicleInput) => void) => {
      let peak = 0;
      drive(car, 3, (t, v, i) => {
        control(t, i);
        peak = Math.max(peak, Math.abs((v.slipAngle * 180) / Math.PI));
      }, kmh / 3.6);
      return peak;
    };
    for (const car of CAR_ORDER) {
      // keyboard style: floored on the straight, then full lock (before: every car slid to 32–54°)
      expect(corner(car, 60, (t, i) => { i.throttle = 1; i.steer = t > 0.5 ? 1 : 0; })).toBeLessThan(15);
      // braking into the bend with the wheel turned (before: 25–47° at 90 km/h)
      expect(corner(car, 90, (t, i) => { i.brake = t < 0.6 ? 0.7 : 0; i.steer = 0.8; i.throttle = t > 0.6 ? 0.6 : 0; })).toBeLessThan(15);
    }
    // a bike grips through the same inputs: no drift state, side grip on its lean, the throttle and engine braking
    // held to what the rear tyre has left (before: spun round at every braked corner entry)
    for (const bike of BIKE_ORDER) {
      expect(corner(bike, 60, (t, i) => { i.throttle = 1; i.steer = t > 0.5 ? 1 : 0; })).toBeLessThan(15);
      expect(corner(bike, 90, (t, i) => { i.brake = t < 0.6 ? 0.7 : 0; i.steer = 0.8; i.throttle = t > 0.6 ? 0.6 : 0; })).toBeLessThan(22);
      expect(corner(bike, 70, (t, i) => { i.handbrake = t < 0.35; i.steer = 0.8; i.throttle = t > 0.35 ? 0.8 : 0; })).toBeLessThan(15);
    }
    // a short tap of the brake with a big steer is still a feint into a drift
    expect(corner('s15', 70, (t, i) => { i.brake = t < 0.3 ? 0.8 : 0; i.steer = 0.8; i.throttle = t > 0.3 ? 0.9 : 0; })).toBeGreaterThan(30);
  });

  it('the cockroach (joke entry) out-accelerates, outruns and outbrakes every other vehicle, up to Mach 1', () => {
    const perf = (car: CarId) => {
      let t100 = Infinity, vmax = 0;
      drive(car, 60, (t, v, i) => {
        i.throttle = 1;
        if (t100 === Infinity && v.speed * 3.6 >= 100) t100 = t;
        vmax = Math.max(vmax, v.speed * 3.6);
      });
      // braking distance from 100 km/h (a held brake would then engage reverse)
      let stop = Infinity;
      drive(car, 25, (t, v, i) => {
        i.brake = 1;
        // (the derived speed is set by the first step)
        if (stop === Infinity && t > 0.1 && v.speed < 0.5) stop = Math.abs(v.position.z);
      }, 100 / 3.6);
      return { t100, vmax, stop };
    };
    const roach = perf('roach');
    // twice the grip, pull and brakes it had (0-100 km/h in 1.56 s, 21 m from 100 km/h), the top speed Mach 1 (1225 km/h)
    expect(roach.t100).toBeLessThan(0.95);
    expect(roach.vmax).toBeGreaterThan(1215);
    expect(roach.vmax).toBeLessThan(1240);
    expect(roach.stop).toBeLessThan(13);
    for (const car of [...CAR_ORDER, ...BIKE_ORDER, 'e5'] as CarId[]) {
      const p = perf(car);
      expect(roach.t100).toBeLessThan(p.t100);
      expect(roach.vmax).toBeGreaterThan(p.vmax);
      expect(roach.stop).toBeLessThan(p.stop);
    }
  });

  it('held on the line it revs but neither moves nor drops into reverse', () => {
    for (const car of [...CAR_ORDER, ...TRAIN_ORDER, 'roach'] as CarId[]) {
      let maxRpm = 0;
      const { v } = drive(car, 4, (_t, sim, i) => {
        i.hold = true;
        i.handbrake = true;
        i.throttle = 0.8;
        maxRpm = Math.max(maxRpm, sim.rpm);
      });
      expect(v.gear).not.toBe(-1);
      expect(Math.abs(v.forwardSpeed)).toBeLessThan(0.2);
      if (!CAR_SPECS[car].engine.electric) expect(maxRpm).toBeGreaterThan(3000);
    }
  });

  it('flat out before the green light every vehicle still starts in first, and no slower for it', () => {
    const start = (car: CarId, throttle: number, auto: boolean) => {
      const HELD = 3, gears = new Set<number>(), launch = new Set<number>();
      const { v } = drive(car, HELD + 4, (t, sim, i) => {
        sim.autoShift = auto;
        i.hold = t < HELD;
        i.handbrake = i.hold;
        i.throttle = i.hold ? throttle : 1;
        i.shiftUp = !auto && i.hold;
        if (t > 0 && t <= HELD) gears.add(sim.gear);
        else if (t > HELD && t < HELD + 0.35) launch.add(sim.gear);
      });
      return { gears: [...gears], launch: [...launch], distance: v.position.z };
    };
    for (const car of VEHICLE_ORDER) {
      const revved = start(car, 1, true), quiet = start(car, 0, true);
      expect([car, revved.gears, revved.launch]).toEqual([car, [1], [1]]);
      expect(revved.distance, car).toBeGreaterThan(quiet.distance * 0.98);
    }
    // (a manual's lever does nothing on the line either)
    expect(start('r34', 1, false).gears).toEqual([1]);
  });

  it('reverses when braking from standstill', () => {
    const { v } = drive('raijin', 3, (_t, _v, i) => (i.brake = 1));
    expect(v.gear).toBe(-1);
    expect(v.forwardSpeed).toBeLessThan(-1);
  });

  it('goes backwards no faster than its kind can: the cockroach used to reach 245 m/s, an electric car 70', () => {
    for (const id of ['raijin', 'cybertruck', 'u9', 'su7', 'nsr250r', 'hayabusa', 'roach'] as CarId[]) {
      const { v } = drive(id, 15, (_t, _v, i) => (i.brake = 1)), most = KIND_TRAITS[kindOf(CAR_SPECS[id])].astern;
      expect(v.gear, id).toBe(-1);
      expect(-v.forwardSpeed, id).toBeGreaterThan(Math.min(1, most * 0.5));
      expect(-v.forwardSpeed, id).toBeLessThan(most * 1.02);
    }
  });

  it('a fighter has no reverse: its brakes hold it, the engines at idle', () => {
    // (the swapped pedals used to run them up to full afterburner: 46 m/s after 8 s of braking)
    for (const id of ['f15j', 'su47'] as CarId[]) {
      const { v } = drive(id, 8, (_t, _v, i) => (i.brake = 1));
      expect(v.gear, id).toBe(1);
      expect(Math.abs(v.forwardSpeed), id).toBeLessThan(0.1);
      expect(v.afterburner, id).toBe(0);
    }
  });

  it('with a reverser of its own (`way`) a train goes where that is set, and a brake left on holds it', () => {
    const still = drive('e233', 4, (_t, _v, i) => Object.assign(i, { brake: 0.84, way: 1 })).v;
    expect(still.gear).toBe(1);
    expect(Math.abs(still.forwardSpeed)).toBeLessThan(0.05);
    // back, under the same handle that drives it forwards
    const back = drive('e233', 6, (_t, _v, i) => Object.assign(i, { throttle: 1, way: -1 })).v;
    expect(back.gear).toBe(-1);
    expect(back.forwardSpeed).toBeLessThan(-2);
    // the brake stops it there, and the other way is taken at a standstill only
    const { v } = drive('e233', 14, (t, car, i) => {
      if (t < 5) Object.assign(i, { throttle: 1, brake: 0, way: -1 });
      else {
        const running = car.forwardSpeed < -0.6;
        Object.assign(i, { throttle: 0, brake: 1, way: 1 });
        if (running) expect(car.gear).toBe(-1);
      }
    });
    expect(v.gear).toBe(1);
    expect(Math.abs(v.forwardSpeed)).toBeLessThan(0.05);
  });
});

describe('trains (joke entries) perform like the real ones on level ground', () => {
  it.each(TRAIN_ORDER)('%s: starting acceleration, top speed, emergency brake', (id) => {
    const t = TRAIN_INFO[id];
    // 0 → 30 km/h is inside the constant-torque region: the starting acceleration (km/h/s)
    let t30 = 0;
    drive(id, 30, (time, car, i) => {
      i.throttle = 1;
      if (!t30 && car.forwardSpeed * 3.6 >= 30) t30 = time;
    });
    expect(t30).toBeGreaterThan(0);
    expect(30 / t30).toBeGreaterThan(t.accel * 0.85);
    expect(30 / t30).toBeLessThan(t.accel * 1.15);
    // flat out it settles around the design top speed (the motor runs out of revs there)
    // (a Shinkansen needs minutes to get there: the peak speed counts)
    let peak = 0, t300 = 0, t500 = 0;
    drive(id, t.vmax > 200 ? 300 : 150, (time, car, i) => {
      i.throttle = 1;
      peak = Math.max(peak, car.forwardSpeed * 3.6);
      if (!t300 && peak >= 300) t300 = time;
      if (!t500 && peak >= 499) t500 = time;
    });
    expect(peak).toBeGreaterThan(t.vmax * 0.85);
    expect(peak).toBeLessThan(t.vmax * 1.08);
    if (id === 'e5') {
      // the whole run up, not only the start: 0 → 300 km/h in 269–298 s, worked out from the published figures
      // (1.71 km/h/s, 32 × 300 kW, balancing speed 360 km/h on +3 ‰; empty to full; tools/train-accel.ts)
      expect(t300).toBeGreaterThan(265);
      expect(t300).toBeLessThan(300);
    }
    if (id === 'l0') {
      // 0 → 500 km/h in about 13.4 km (JR Central): ~190 s at the guideway's near-constant thrust
      expect(t500).toBeGreaterThan(180);
      expect(t500).toBeLessThan(200);
    }
    // full brake from 80 km/h: the emergency rate (km/h/s)
    let tStop = 0;
    drive(id, 30, (time, car, i) => {
      i.brake = car.forwardSpeed > 0.3 ? 1 : 0;
      if (!tStop && time > 0.1 && car.forwardSpeed <= 0.3) tStop = time;
    }, 80 / 3.6);
    expect(80 / tStop).toBeGreaterThan(t.brake[1] * 0.9);
    expect(80 / tStop).toBeLessThan(t.brake[1] * 1.25);
  });
});

describe('AI on the course', () => {
  it('the legend completes the full downhill without respawning', () => {
    const track = new Track(OBORO_DOWNHILL);
    const physics = new PhysicsWorld(track);
    const start = track.pointAt(track.startS - 10);
    const v = new VehicleSim(physics, CAR_SPECS.shiden, start, track.headingAt(track.startS - 10));
    const ai = new AIDriver(track, new RacingLine(track), AI_PROFILES.legend);
    ai.calibrate(v);
    const input = emptyInput();
    let t = 0;
    while (t < 200 && ai.s < track.finishS) {
      ai.update(v, PHYSICS_DT, input);
      v.input = input;
      v.preStep(PHYSICS_DT);
      physics.step();
      v.postStep(PHYSICS_DT);
      t += PHYSICS_DT;
      expect(v.isFlipped).toBe(false);
    }
    expect(ai.s).toBeGreaterThanOrEqual(track.finishS);
    expect(t).toBeLessThan(130);
    physics.dispose();
  });

  it('closes up on a slow car ahead in its lane without running into it', () => {
    const track = new Track(OBORO_DOWNHILL);
    const line = new RacingLine(track);
    const physics = new PhysicsWorld(track);
    const s0 = track.startS + 10;
    const v = new VehicleSim(physics, CAR_SPECS.raijin, track.pointAt(s0, line.offsetAt(s0)), track.headingAt(s0));
    v.reset(track.pointAt(s0, line.offsetAt(s0)), track.headingAt(s0), 25);
    const ai = new AIDriver(track, line, AI_PROFILES.legend);
    ai.calibrate(v);
    const input = emptyInput();
    // a car crawling along the racing line 30 m ahead (8 m/s)
    let oppS = s0 + 30, closest = Infinity, overlap = false;
    for (let t = 0; t < 8; t += PHYSICS_DT) {
      oppS += 8 * PHYSICS_DT;
      const oppLat = line.offsetAt(oppS);
      ai.opponent = { s: oppS, lateral: oppLat, speed: 8 };
      ai.update(v, PHYSICS_DT, input);
      v.input = input;
      v.preStep(PHYSICS_DT);
      physics.step();
      v.postStep(PHYSICS_DT);
      const p = track.project(v.position.x, v.position.y, v.position.z);
      const gap = oppS - p.s;
      if (Math.abs(oppLat - p.lateral) < 1.8) {
        if (gap > 0) closest = Math.min(closest, gap);
        if (Math.abs(gap) < 4.4) overlap = true; // the two bodies would be inside each other
      }
    }
    expect(closest).toBeLessThan(12); // it did catch up
    expect(overlap).toBe(false); // but slowed or pulled out instead of ploughing into it
    physics.dispose();
  });
});

describe('car to car contact', () => {
  it('a car running into a parked one shoves it forward and they never interpenetrate', () => {
    const phys = flatPad();
    const parked = new VehicleSim(phys, CAR_SPECS.hayate, new Vector3(0, 0, 12), 0);
    const rammer = new VehicleSim(phys, CAR_SPECS.raijin, new Vector3(0, 0, 0), 0);
    rammer.reset(new Vector3(0, 0, 0), 0, 20);
    const go = emptyInput();
    go.throttle = 1;
    const idle = emptyInput();
    let minGap = Infinity;
    for (let t = 0; t < 2.5; t += PHYSICS_DT) {
      rammer.input = go;
      parked.input = idle;
      rammer.preStep(PHYSICS_DT);
      parked.preStep(PHYSICS_DT);
      phys.world.step();
      rammer.postStep(PHYSICS_DT);
      parked.postStep(PHYSICS_DT);
      // nose to tail (within a car's width across): once the parked car is shoved aside, centres may come closer
      if (Math.abs(parked.position.x - rammer.position.x) < (CAR_SPECS.hayate.size.width + CAR_SPECS.raijin.size.width) / 2) {
        minGap = Math.min(minGap, parked.position.z - rammer.position.z);
      }
    }
    // the parked car was pushed down the road
    expect(parked.position.z).toBeGreaterThan(16);
    expect(parked.speed).toBeGreaterThan(3);
    // and the bodies stayed apart (about the two half lengths)
    expect(minGap).toBeGreaterThan((CAR_SPECS.hayate.size.length + CAR_SPECS.raijin.size.length) / 2 - 0.4);
    phys.world.free();
  });
});

describe('online stand-in car', () => {
  it('takes a hit with real mass and then returns to its network position', () => {
    const phys = flatPad();
    const probe = new VehicleSim(phys, CAR_SPECS.supra, new Vector3(0, 0, -50), 0);
    const target = new Vector3(0, probe.rideHeight, 14);
    probe.dispose();
    const proxy = new ProxyCar(phys, CAR_SPECS.supra, target, new Quaternion());
    const rammer = new VehicleSim(phys, CAR_SPECS.s15, new Vector3(0, 0, 0), 0);
    rammer.reset(new Vector3(0, 0, 0), 0, 20);
    const go = emptyInput();
    go.throttle = 1;
    let pushed = 0, minGap = Infinity, slowest = Infinity;
    for (let t = 0; t < 4; t += PHYSICS_DT) {
      // the remote car is parked: network target and velocity stay put
      proxy.drive(target, new Quaternion(), new Vector3());
      rammer.input = t < 1.2 ? go : emptyInput();
      rammer.preStep(PHYSICS_DT);
      phys.world.step();
      rammer.postStep(PHYSICS_DT);
      pushed = Math.max(pushed, proxy.position.distanceTo(target));
      minGap = Math.min(minGap, proxy.position.z - rammer.position.z);
      if (t > 0.3) slowest = Math.min(slowest, rammer.forwardSpeed);
    }
    expect(slowest).toBeLessThan(12); // the rammer was stopped by a car-sized mass
    expect(pushed).toBeGreaterThan(0.15); // ...which gave way a little
    expect(proxy.position.distanceTo(target)).toBeLessThan(0.3); // and went back to its network track
    expect(minGap).toBeGreaterThan((CAR_SPECS.supra.size.length + CAR_SPECS.s15.size.length) / 2 - 0.4);
    phys.world.free();
  });

  it('gives way on its grid place while nothing has been heard of it, and is not flung by its first word', () => {
    const phys = flatPad();
    const probe = new VehicleSim(phys, CAR_SPECS.supra, new Vector3(0, 0, -50), 0);
    const berth = new Vector3(0, probe.rideHeight, 14);
    probe.dispose();
    const rx = new PeerReceiver(2), body = new RemoteBody(rx, newPose());
    const proxy = body.proxy = new ProxyCar(phys, CAR_SPECS.supra, berth, new Quaternion());
    const rammer = new VehicleSim(phys, CAR_SPECS.s15, new Vector3(0, 0, 0), 0);
    rammer.reset(new Vector3(0, 0, 0), 0, 20);
    let pushed = 0, step = 0;
    const run = (seconds: number) => {
      for (const end = step + Math.round(seconds / PHYSICS_DT); step < end; step++) {
        const at = 1000 + step * PHYSICS_DT * 1000;
        body.step(at, at, rammer.position);
        rammer.input = emptyInput();
        rammer.preStep(PHYSICS_DT);
        phys.world.step();
        rammer.postStep(PHYSICS_DT);
        pushed = Math.max(pushed, proxy.position.distanceTo(berth));
      }
    };
    run(6);
    expect(pushed).toBeGreaterThan(0.15);
    expect(proxy.position.distanceTo(berth)).toBeLessThan(0.05);
    // its game speaks at last, from three metres to the side: it is led over there, not shot
    const now = 1000 + step * PHYSICS_DT * 1000;
    const there = berth.clone().add(new Vector3(3, 0, 0));
    const word: NetState = {
      seq: 1, t: now, age: 0, p: [there.x, there.y, there.z], q: [0, 0, 0, 1], vel: [0, 0, 0], acc: [0, 0, 0], w: [0, 0, 0], st: 0, s: 14, br: 0, ep: 0, th: 0, rp: 0.1,
    };
    expect(rx.receive(word, now, 1)).toBe(true);
    let fastest = 0;
    for (let k = 0; k < 30; k++) {
      run(PHYSICS_DT);
      const v = proxy.body.linvel();
      fastest = Math.max(fastest, Math.hypot(v.x, v.y, v.z));
    }
    expect(fastest).toBeLessThan(10);
    phys.world.free();
  });
});
