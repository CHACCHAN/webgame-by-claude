import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoamBattle } from '../../../api/roam';
import { KIND, type CityIndex } from '../../city/format';
import type { RoadAt } from '../Gates';
import { RoamDrive, type RoamStage } from '../RoamDrive';
import { RoamMemory, type Spot } from '../roamHud';
import { fakePlaces, fakeRoads } from './fakeTown';

// The drive through the town as the game runs it, on the made-up streets, without a page.

vi.mock('../Gates', async () => {
  const { Group } = await import('three');
  return { Gates: class { group = new Group(); constructor(surface: never, road: never) { Object.assign(marks, { surface, road }); } bare() {} light() {} set() {} update() {} dispose() { marks.freed++; } } };
});
/** a battle's marks: their compile while one is out, how many were freed, what they ask about the road */
const marks = vi.hoisted(() => ({
  compile: null as Promise<void> | null, freed: 0,
  surface: null as unknown as (x: number, z: number, y: number | null) => number, road: null as unknown as (x: number, z: number, heading: number) => RoadAt,
}));
beforeEach(() => void vi.useFakeTimers({ toFake: ['performance'] }));
afterEach(() => void vi.useRealTimers());

const index = { towns: [], border: [[-50, -50, 1650, -50, 1650, 1650, -50, 1650]], places: fakePlaces } as unknown as CityIndex;

/** `ground`: where there is any; `coming`: what is not there is on its way (else it could not be had); `house`: where a body would stand in one */
function start(x: number, z: number, ground: (x: number, z: number) => boolean = () => true, coming = () => false, width = 1.6, roads = fakeRoads(), house: (x: number, z: number) => boolean = () => false) {
  const sim = { position: new THREE.Vector3(x, 0.5, z), forward: new THREE.Vector3(1, 0, 0), velocity: new THREE.Vector3(), isFlipped: false, spec: { id: 'hayate', size: { width, length: 4.4 } }, rideHeight: 0.4, collider: { shape: {} } };
  const placed: [number, number][] = [], spots: Spot[] = [], memory = new RoamMemory(), heightAt = (px: number, pz: number): number | null => (ground(px, pz) ? 0 : null);
  const physics = { heightAt, surface: (px: number, pz: number, _from: number) => heightAt(px, pz), kindAt: () => 0 as number, floorUnder: (_x: number, _z: number, _from: number): number | null => null, townAt: () => 0, world: {
    intersectionWithShape: (p: THREE.Vector3) => (house(p.x, p.z) ? {} : null),
    castShape: (p: THREE.Vector3, _turn: unknown, way: THREE.Vector3) => ([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].some((k) => house(p.x + way.x * k, p.z + way.z * k)) ? {} : null),
  } };
  const stage = {
    city: {
      files: { index: { ...index }, roads, far: { x0: -2000, z0: -2000, nx: 60, nz: 60, step: 100 } }, terrain: { heightAt: () => 0 },
      physics, stream: { progress: (px: number, pz: number) => [!ground(px, pz) && coming() ? 1 : 0, 1] },
    },
    root: new THREE.Group(), camera: new THREE.PerspectiveCamera(), track: {}, shadows: false, detail: 0,
    audio: () => null, car: () => ({ sim, visual: { flash() {} }, input: {} }), compile: () => marks.compile, rideHeight: () => 0, lamps: () => 1, night: () => 1,
    time: () => 'night', setTime() {}, timeScale: () => 1, serverNow: () => 0, toLocal: (ms: number) => ms, music() {},
    place(at: Spot) {
      placed.push([at.x, at.z]);
      spots.push(at);
      // (as `Game.placeInCity` does)
      sim.position.set(at.x, ((at.y === undefined ? physics.heightAt(at.x, at.z) : physics.surface(at.x, at.z, at.y + 0.5)) ?? 0) + 0.5, at.z);
      sim.isFlipped = false;
    },
  };
  const drive = new RoamDrive(stage as unknown as RoamStage, memory);
  /** so many seconds of frames; `each`: what the game does in a step */
  const run = (s: number, each: () => void = () => {}) => {
    for (let k = 0; k < s * 60; k++) {
      each();
      drive.frame(1 / 60, 1 / 60, performance.now());
      vi.advanceTimersByTime(1000 / 60);
    }
  };
  return { drive, sim, placed, spots, memory, run, physics, stage };
}

describe('back onto the road', () => {
  it('leads a tank into a street it fits into, clear of its kerbs, and a car into the one next to it', () => {
    const alleys = () => {
      const roads = fakeRoads();
      // (the street one stands in is 2.8 m wide, all others 6 m and more)
      for (const s of roads.streets) if (s.line.join() === '2000,4000,4000,4000') s.l = s.r = 14;
      return roads;
    };
    const at = (width: number) => {
      const { drive, placed, run } = start(300, 402, undefined, undefined, width, alleys());
      drive.recover();
      run(3);
      return placed.at(-1)!;
    };
    expect(Math.abs(at(1.6)[1] - 400)).toBeLessThan(1);
    const [x, z] = at(3.24), edge = Math.min(...[x, z].map((v) => Math.abs(v - 200 * Math.round(v / 200))));
    expect(Math.abs(z - 400) < 3 && x > 200 && x < 400).toBe(false);
    // (beside the middle of the other street, its side a hand's breadth from the kerb)
    expect(edge + 3.24 / 2).toBeLessThanOrEqual(2.8 + 1e-6);
  });

  it('never puts a vehicle where a house stands in the lane, however often it is asked', () => {
    // (the survey's houses stand up to 2 m inside the kerbs of many an alley)
    const front = (x: number, z: number) => Math.abs(z - 400) < 3 && x > 290 && x < 310;
    const { drive, placed } = start(300, 402, undefined, undefined, undefined, undefined, front);
    for (let k = 0; k < 3; k++) {
      drive.recover();
      expect(front(...placed.at(-1)!)).toBe(false);
    }
    // (not far for that)
    expect(Math.hypot(placed[0][0] - 300, placed[0][1] - 402)).toBeLessThan(30);
    // a jump to a station as well, once one is there
    const far = start(300, 402, undefined, undefined, undefined, undefined, (x, z) => x > 1300 && Math.abs(z - 800) < 20);
    void far.drive.warp(1560, 790);
    far.run(4);
    expect(far.placed.at(-1)![0]).toBeGreaterThan(1200);
    expect(Math.abs(far.placed.at(-1)![1] - 800)).toBeGreaterThan(20);
    // where there is a house at every place about, it is still a lane
    const shut = start(300, 402, undefined, undefined, undefined, undefined, () => true);
    shut.drive.recover();
    expect(Math.abs(shut.placed.at(-1)![1] - 400)).toBeLessThan(3);
  });

  it('puts whoever stands with his nose at a pole where he can drive on', () => {
    // (a pole in the lane at x = 306: the middle of a car 4.4 m long cannot be nearer to it than 2.2 m)
    const pole = (x: number, z: number) => Math.abs(x - 306) < 2.2 && Math.abs(z - 400) < 3;
    const { drive, placed, spots } = start(303.7, 402, undefined, undefined, undefined, undefined, pole);
    for (let k = 0; k < 3; k++) {
      drive.recover();
      const [x, z] = placed.at(-1)!, { heading } = spots.at(-1)!;
      for (let on = 0; on <= 3.9; on += 0.3) expect(pole(x + Math.sin(heading) * on, z + Math.cos(heading) * on)).toBe(false);
    }
    expect(Math.hypot(placed[0][0] - 303.7, placed[0][1] - 402)).toBeLessThan(12);
    // where one cannot drive on anywhere, a place with room for the vehicle still comes before a house
    const row = (x: number, z: number) => pole(x, z) || (Math.floor((x + z) / 3) % 2 !== 0 && !(Math.abs(x - 303.7) < 0.5));
    const tight = start(303.7, 402, undefined, undefined, undefined, undefined, row);
    tight.drive.recover();
    expect(row(...tight.placed.at(-1)!)).toBe(false);
  });

  it('puts nobody back on the rails of a level crossing', () => {
    // (two tracks across the street: 5.4 m of it on either side of the crossing's middle)
    const rails = { at: (x: number, z: number, margin = 0) => (Math.abs(x - 300) < 5.4 + margin && Math.abs(z - 400) < 3 + margin ? 0 : -1) };
    const at = (x: number, crossings: typeof rails | null) => {
      const t = start(x, 402);
      Object.assign(t.stage.city, { life: { crossings } });
      t.drive.recover();
      return t.placed.at(-1)!;
    };
    for (const x of [296, 300, 303]) {
      expect(rails.at(...at(x, rails), 2.9)).toBe(-1);
      expect(Math.hypot(at(x, rails)[0] - x, at(x, rails)[1] - 402)).toBeLessThan(20);
      // (without the line he stays where he was)
      expect(Math.abs(at(x, null)[0] - x)).toBeLessThan(1);
    }
  });

  it('asks for the houses again where they are not known yet from where the vehicle is', () => {
    // (in the middle of a block, 100 m from every street; their walls stand within 70 m of the vehicle)
    const front = (x: number, z: number) => Math.abs(z - 400) < 3 && x > 290 && x < 310;
    const t: ReturnType<typeof start> = start(300, 497, undefined, undefined, 3.24, undefined, (x, z) => Math.hypot(x - t.sim.position.x, z - t.sim.position.z) < 70 && front(x, z));
    t.drive.recover();
    t.run(3);
    const [x, z] = t.placed.at(-1)!;
    expect(front(x, z)).toBe(false);
    expect(Math.hypot(x - 300, z - 400)).toBeLessThan(40);
    expect(t.drive.hud.fade).toBe(0);
  });

  it('goes through the dark once from a place far off, however often a vehicle on its roof asks for it', () => {
    const { drive, sim, placed, run } = start(2000, 900);
    sim.isFlipped = true;
    run(1.2, () => sim.isFlipped && drive.recover());
    expect(placed.length).toBeGreaterThan(0);
    expect(new Set(placed.map(String)).size).toBe(1);
    expect(drive.state.cuts).toBe(0);
    expect(drive.hud.fade).toBe(0);
  });

  it('is never where no ground has come to: rather back to where there was some', async () => {
    // (the line is lost: the next sheet of the town does not come)
    const { drive, sim, placed, memory, run } = start(950, 797, (x) => x < 1000);
    run(0.1);
    sim.position.x = 1010;
    run(1.5);
    expect(memory.at).toMatchObject({ x: 950, z: 797 });
    drive.recover();
    expect(placed.at(-1)).toEqual([950, 797]);
    // a station on the map: dark for a moment, then one stands where one was
    const there = drive.warp(1560, 790);
    run(3);
    expect(await there).toBe(false);
    expect(placed.at(-1)).toEqual([950, 797]);
    expect(drive.hud.fade).toBe(0);
  });

  it('waits in the dark for the ground of a place far off while it is on its way, however slow the line', async () => {
    // (the ground of a place one has left goes; that of the one one is at comes after so many seconds)
    let slow = 0, since = 0;
    const { drive, sim, placed, run } = start(950, 797, (x) => Math.abs(x - sim.position.x) < 200 && performance.now() - since >= slow * 1000, () => true);
    run(1.5);
    const there = drive.warp(1560, 790);
    slow = 14, since = performance.now();
    run(12);
    expect(drive.hud.fade).toBe(1);
    expect(drive.holding).toBe(true);
    run(4);
    expect(await there).toBe(true);
    expect(placed.at(-1)![0]).toBeGreaterThan(1400);
    expect(drive.holding).toBe(false);
    expect(drive.hud.fade).toBe(0);
  });

  it('goes back to where there was ground, and waits for that as well: it has gone meanwhile', async () => {
    let since = Infinity;
    const { drive, sim, placed, run } = start(950, 797, (x) => x < 1000 && (since === Infinity || performance.now() - since > 60_000));
    run(1.5);
    const there = drive.warp(1560, 790);
    run(1.5, () => since === Infinity && sim.position.x > 1000 && (since = performance.now()));
    expect(placed.at(-1)).toEqual([950, 797]);
    // (nothing carries it yet: it is held in the dark for as long as that takes)
    run(55);
    expect(drive.holding).toBe(true);
    expect(drive.hud.fade).toBe(1);
    run(6);
    expect(await there).toBe(false);
    expect(drive.holding).toBe(false);
    expect(placed.at(-1)).toEqual([950, 797]);
  });
});

describe('a bridge over the river', () => {
  // (its road at 0, the water 6 m under it; further off than x = 1000 no ground has come yet)
  const bridge = '2000,4000,4000,4000';
  const river = () => {
    const roads = fakeRoads(), d = start(300, 402, undefined, undefined, undefined, roads), here = (x: number) => x < 1000;
    for (const s of roads.streets) if (s.line.join() === bridge) (s.level = 1), (s.y = [0, 0]);
    return Object.assign(d.physics, {
      kindAt: () => KIND.water, heightAt: (x: number) => (here(x) ? -6 : null),
      floorUnder: (x: number, _z: number, from: number) => (here(x) && from >= 0 ? 0 : null), surface: (x: number, _z: number, from: number) => (here(x) ? (from >= 0 ? 0 : -6) : null),
    }), d;
  };

  it('carries whoever stands on it, for as long as they like', () => {
    const { placed, run } = river();
    run(6);
    expect(placed).toEqual([]);
  });

  it('has them back on its road after a battle elsewhere or a jump that came to nothing, not in the water under it', async () => {
    const { drive, spots, memory, run } = river();
    run(2);
    expect(memory.at).toMatchObject({ x: 300, z: 402, y: 0.5 });
    const there = drive.warp(1560, 790);
    run(3);
    expect(await there).toBe(false);
    expect(spots.at(-1)).toMatchObject({ x: 300, z: 402, y: 0.5 });
  });

  it('… and whoever fell into the water under it is brought back to a street', () => {
    const { sim, placed, run } = river();
    run(4, () => void (!placed.length && (sim.position.y = -5.5)));
    expect(placed.length).toBeGreaterThan(0);
  });

  it('has them back in its own lane when they ask for the road there', () => {
    const { drive, sim, spots } = river();
    sim.position.z = 400.5;
    drive.recover();
    expect(spots).toHaveLength(1);
    // (3 m to either side of the middle: the left half going east)
    expect(spots[0]).toMatchObject({ x: 300, y: 0.5 });
    expect(spots[0].z).toBeCloseTo(398.5);
    expect(sim.position.y).toBe(0.5);
    // under it, in the street by the water, that lane is none
    sim.position.set(300, -5.5, 400.5);
    drive.recover();
    expect(spots[1]?.y).toBeUndefined();
  });

  it("carries a battle's marks as well: a gate stood in the water under it", () => {
    river();
    const { x, z, y } = marks.road(300, 400, Math.PI / 2);
    expect(marks.surface(x, z, y)).toBe(0);
  });

  it('… and in a battle, once they have fallen off it: not in the water again and again', () => {
    const { drive, sim, spots, run } = river(), racer = { name: '', car_id: 'hayate', color: null, slot: 0, finish_ms: null, retired: false, place: null };
    const route = { start: [210, 398, Math.PI / 2], points: [[210, 400], [390, 400], [590, 400]], length_m: 380, checkpoints: [], laps: 1 };
    drive.setBattle({ id: 1, status: 'racing', seed: 1, time_of_day: 'night', route, racers: [{ ...racer, id: 7 }], start_at_ms: -9000, ends_at_ms: 9e6 } as unknown as RoamBattle, 7);
    const step = () => drive.afterStep(performance.now());
    run(3, step);
    sim.position.set(320, 0.5, 398.5);
    run(0.5, step);
    spots.length = 0;
    sim.position.y = -5.5;
    run(6, step);
    expect(spots).toHaveLength(1);
    expect(spots[0].y).toBe(0.5);
    expect(Math.abs(spots[0].x - 318)).toBeLessThan(10);
  });
});

describe('the end of a stay', () => {
  it('frees the marks of a battle only once their compile is over, however soon one leaves', async () => {
    let over!: () => void;
    marks.compile = new Promise<void>((r) => (over = r));
    marks.freed = 0;
    const { drive } = start(300, 402), turn = () => new Promise<void>((r) => setImmediate(r));
    drive.dispose();
    await turn();
    // (three.js would take their geometry up again, and nothing would free it)
    expect(marks.freed).toBe(0);
    over();
    marks.compile = null;
    await turn();
    expect(marks.freed).toBe(1);
  });
});
