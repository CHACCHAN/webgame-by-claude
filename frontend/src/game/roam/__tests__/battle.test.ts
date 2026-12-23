import { describe, expect, it } from 'vitest';
import type { RoamBattle, RoamRacer } from '../../../api/roam';
import type { CarId } from '../../vehicle/carSpecs';
import { footprint } from '../../net/grid';
import { CAR_SPECS } from '../../vehicle/carSpecs';
import { BattleRun, FINISH_HALF, GATE_RADIUS, gridDepth, gridPlaces, phaseOf, standing, standings, type Runner } from '../battle';
import { ROUTE_LIMITS, RouteLine, routeFrom } from '../route';

/** the rules of App\Support\RoamRoute */
function valid(r: NonNullable<ReturnType<typeof routeFrom>>, limits = ROUTE_LIMITS) {
  let len = 0;
  r.points.forEach((p, k) => {
    expect(p.every(Number.isInteger)).toBe(true);
    if (k) len += Math.hypot(p[0] - r.points[k - 1][0], p[1] - r.points[k - 1][1]);
  });
  expect(r.points.length).toBeGreaterThanOrEqual(2);
  expect(r.points.length).toBeLessThanOrEqual(limits.max_points);
  expect(r.length_m).toBe(Math.round(len));
  expect(r.length_m).toBeGreaterThanOrEqual(limits.min_m);
  expect(r.length_m).toBeLessThanOrEqual(limits.max_m);
  expect(r.checkpoints.length).toBeLessThanOrEqual(limits.max_checkpoints);
  r.checkpoints.forEach((s, k) => expect(Number.isInteger(s) && s > (r.checkpoints[k - 1] ?? 0) && s < r.length_m).toBe(true));
  expect(Math.hypot(r.start[0] - r.points[0][0], r.start[1] - r.points[0][1])).toBeLessThanOrEqual(30);
}

/** east 600 m, then south 400 m, then west 300 m */
const bent = routeFrom([[0, 0], [600, 0], [600, 400], [300, 400]], { checkpoints: [600, 1000] })!;

describe('a route', () => {
  it('goes along its line, and finds the nearest place on it', () => {
    const line = new RouteLine([[0, 0], [0, 0], [100, 0], [100, 50]]);
    expect(line.length).toBe(150);
    expect(line.points).toHaveLength(3);
    expect(line.sample(40)).toMatchObject({ x: 40, z: 0 });
    // heading: 0 = +z, a quarter turn = +x
    expect(line.sample(40).heading).toBeCloseTo(Math.PI / 2, 9);
    expect(line.sample(120)).toEqual({ x: 100, z: 20, heading: 0 });
    // straight on past its ends
    expect(line.sample(-10).x).toBe(-10);
    expect(line.sample(170).z).toBe(70);
    // facing +x, +z is to the right
    expect(line.nearest(30, 4)).toEqual({ s: 30, side: 4, off: 4 });
    expect(line.nearest(30, -4).side).toBe(-4);
    // facing +z, −x is
    expect(line.nearest(97, 25)).toEqual({ s: 125, side: 3, off: 3 });
    expect(line.nearest(130, 0).off).toBe(30);
    // only a part of it
    expect(line.nearest(100, 40, 0, 90)).toMatchObject({ s: 90 });
    expect(line.nearest(0, 0, 60, 150)).toMatchObject({ s: 60, off: 60 });
  });

  it('is made from a way through the streets, in whole metres and as few points as the server takes', () => {
    // a wandering street with a place every two metres
    const way: [number, number][] = Array.from({ length: 2500 }, (_, k) => [k * 2 - 2500 + 0.3, 300 * Math.sin(k / 90) + 12 * Math.sin(k / 11)]);
    const r = routeFrom(way)!;
    valid(r);
    const made = new RouteLine(r.points);
    let worst = 0;
    for (const p of way) worst = Math.max(worst, made.nearest(p[0], p[1]).off);
    expect(worst).toBeLessThan(4);
    expect(r.checkpoints.length).toBeGreaterThan(8);
    expect(r.start[2]).toBeCloseTo(made.sample(0).heading, 3);
    // a street that is simpler than that stays exact
    expect(bent.points).toEqual([[0, 0], [600, 0], [600, 400], [300, 400]]);
    expect(bent).toMatchObject({ length_m: 1300, checkpoints: [600, 1000], laps: 1 });
    valid(bent);
  });

  it('is none when it is too short or too long', () => {
    expect(routeFrom([[0, 0], [399, 0]])).toBeNull();
    expect(routeFrom([[0, 0], [0.3, 0.2]])).toBeNull();
    expect(routeFrom([[-4000, 0], [4000, 0], [4000, 100]])).toBeNull();
    expect(routeFrom([[-4000, 0], [4000, 0]])!.length_m).toBe(8000);
  });

  it('keeps its checkpoints in order and within what the server takes', () => {
    const r = routeFrom([[0, 0], [3000, 0]], { checkpoints: Array.from({ length: 60 }, (_, k) => 50 * k) })!;
    valid(r);
    expect(r.checkpoints).toHaveLength(24);
    valid(routeFrom([[0, 0], [500, 0]], { checkpoints: [0, 100, 100.2, 499.9, 500] })!);
    expect(routeFrom([[0, 0], [500, 0]], { checkpoints: [0, 100, 100.2, 499.9, 500] })!.checkpoints).toEqual([100]);
  });
});

const battle = (cars: CarId[], over: Partial<RoamBattle> = {}): RoamBattle => ({
  id: 1, status: 'racing', seed: 1, time_of_day: 'night', route: bent, start_at_ms: 10_000, ends_at_ms: 300_000,
  racers: cars.map((car_id, k): RoamRacer => ({ id: k + 1, name: `P${k + 1}`, car_id, color: null, slot: k, finish_ms: null, retired: false, place: null })), ...over,
});

describe('the start', () => {
  it('has everybody behind the line, in the order the server drew, in each other\'s way nowhere', () => {
    for (const cars of [['hayate', 's15'], ['hayate', 's15', 'shiden', 'supra'], ['e231', 'nsr250r', 'type10'], ['e5', 'l0']] as CarId[][]) {
      const heading = 2.1, start: [number, number, number] = [812, -300, heading];
      const racers = battle(cars).racers, places = gridPlaces(racers, start);
      const fwd = [Math.sin(heading), Math.cos(heading)], right = [-Math.cos(heading), Math.sin(heading)];
      // each one's place seen from the start line, and what it takes up round that (a train's origin is its leading bogie)
      const local = places.map((p, k) => ({ at: (p.x - 812) * fwd[0] + (p.z + 300) * fwd[1], side: (p.x - 812) * right[0] + (p.z + 300) * right[1], ...footprint(CAR_SPECS[racers[k].car_id]) }));
      for (const p of local) {
        expect(p.at).toBeLessThanOrEqual(-6 + 1e-9);
        expect(Math.abs(p.side) + p.width / 2).toBeLessThanOrEqual(9.5 / 2);
      }
      expect(places.every((p) => p.heading === heading)).toBe(true);
      for (let i = 0; i < local.length; i++) {
        for (let j = 0; j < i; j++) {
          const a = local[i], b = local[j];
          const oneBehindTheOther = a.at - a.behind > b.at + b.ahead || b.at - b.behind > a.at + a.ahead;
          expect(oneBehindTheOther || Math.abs(a.side - b.side) >= (a.width + b.width) / 2).toBe(true);
        }
      }
      expect(gridDepth(racers)).toBeCloseTo(Math.max(...local.map((p) => -p.at)), 6);
    }
    // the first of the lot stands in front, to the left of the second
    const [one, two] = gridPlaces(battle(['hayate', 's15']).racers, [0, 0, 0]);
    expect(one.z).toBe(two.z);
    expect(one.x).toBeGreaterThan(two.x);
  });

  it('counts down to the server\'s green light', () => {
    const b = battle(['hayate', 's15']);
    expect(phaseOf(b, 1, 1000)).toEqual({ phase: 'grid', count: 0, left: 9000 });
    expect(phaseOf(b, 1, 7000)).toEqual({ phase: 'count', count: 3, left: 3000 });
    expect(phaseOf(b, 1, 7001).count).toBe(3);
    expect(phaseOf(b, 1, 9001)).toMatchObject({ phase: 'count', count: 1 });
    expect(phaseOf(b, 1, 10_000)).toEqual({ phase: 'racing', count: 0, left: 290_000 });
    const home = battle(['hayate', 's15']);
    home.racers[0].finish_ms = 60_000;
    home.racers[1].retired = true;
    expect(phaseOf(home, 1, 80_000).phase).toBe('home');
    expect(phaseOf(home, 2, 80_000).phase).toBe('out');
    expect(phaseOf(home, 3, 80_000).phase).toBe('out');
    expect(phaseOf({ ...home, status: 'finished' }, 1, 80_000)).toEqual({ phase: 'over', count: 0, left: 0 });
  });
});

/** drives along `way` at `v` m/s, a step every `dt` s; gives the run what the engine would */
function drive(run: BattleRun, way: [number, number][], v: number, dt: number, from = 0) {
  const line = new RouteLine(way);
  let t = from, gates = 0;
  for (let s = 0; s <= line.length && run.finishMs === null; s += v * dt, t += dt) {
    const p = line.sample(s);
    if (run.step(p.x, p.z, t * 1000)) gates++;
  }
  return { t, gates };
}

describe('the way along the route', () => {
  it('is measured from the grid to the finish, to the millisecond at any rate', () => {
    for (const dt of [1 / 120, 1 / 60, 1 / 20]) {
      const run = new BattleRun(bent);
      const { gates } = drive(run, [[0, 0], [600, 0], [600, 400], [250, 400]], 25, dt);
      expect(gates).toBe(3);
      expect(run.passed).toBe(2);
      expect(run.finishMs).toBe(52_000);
      expect(run.toGo).toBe(0);
      expect(run.splits[0]).toBeGreaterThan((600 - GATE_RADIUS - 25 * dt) * 40);
      expect(run.splits[0]).toBeLessThan((600 - GATE_RADIUS + 2 * 25 * dt) * 40 + 1);
    }
  });

  it('counts nothing before the green light', () => {
    const run = new BattleRun(routeFrom([[0, 0], [500, 0]], { checkpoints: [10] })!);
    run.step(-6, 0, -3000);
    run.step(5, 0, -10);
    expect(run.passed).toBe(0);
    run.step(6, 0, 10);
    expect(run.passed).toBe(1);
  });

  it('leaves the streets between two checkpoints free, and brings nobody ahead who leaves one out', () => {
    const run = new BattleRun(bent);
    // a side street through the block, past the first checkpoint's corner on the inside … too far from it
    drive(run, [[0, 0], [300, 0], [300, 400], [250, 400]], 20, 1 / 60);
    expect(run.finishMs).toBeNull();
    expect(run.passed).toBe(0);
    // so near the end of the route, but as far as the nearest place before the checkpoint
    expect(run.s).toBeLessThanOrEqual(600);
    expect(run.offRoute).toBe(true);
    // the same battle by a longer way round that takes both in: allowed
    const other = new BattleRun(bent);
    drive(other, [[0, 0], [0, -200], [600, -200], [600, 390], [620, 420], [250, 402]], 40, 1 / 60);
    expect(other.passed).toBe(2);
    expect(other.finishMs).not.toBeNull();
  });

  it('is not fooled by a route that comes back past itself', () => {
    // out on one side of the street and back on the other, 8 m apart
    const loop = routeFrom([[0, 0], [800, 0], [800, 8], [0, 8]], { checkpoints: [804] })!;
    const run = new BattleRun(loop);
    drive(run, [[0, 0], [770, 0]], 30, 1 / 60);
    expect(run.s).toBeCloseTo(770, 0);
    drive(run, [[770, 0], [800, 0], [800, 8], [400, 8]], 30, 1 / 60, 100);
    expect(run.passed).toBe(1);
    expect(run.s).toBeCloseTo(loop.length_m - 400, 0);
  });

  it('crosses the finish line on the street only, from either side', () => {
    const straight = routeFrom([[0, 0], [500, 0]], { checkpoints: [] })!;
    const wide = new BattleRun(straight);
    drive(wide, [[0, 0], [400, FINISH_HALF + 8], [560, FINISH_HALF + 8]], 30, 1 / 60);
    expect(wide.finishMs).toBeNull();
    // round the block and over the line the other way: home
    drive(wide, [[560, FINISH_HALF + 8], [560, 2], [480, 2]], 30, 1 / 60, 60);
    expect(wide.finishMs).not.toBeNull();
  });

  it('tells who drives the wrong way, and is quiet again when they have turned', () => {
    const run = new BattleRun(bent);
    drive(run, [[0, 0], [300, 0]], 20, 1 / 60);
    expect(run.wrongWay).toBe(false);
    drive(run, [[300, 0], [280, 0]], 20, 1 / 60, 20);
    expect(run.wrongWay).toBe(false);
    drive(run, [[280, 0], [220, 0]], 20, 1 / 60, 25);
    expect(run.wrongWay).toBe(true);
    expect(run.s).toBeCloseTo(220, 0);
    drive(run, [[220, 0], [260, 0]], 20, 1 / 60, 30);
    expect(run.wrongWay).toBe(false);
    // put back by R: the jump is no driving, and no finish either
    const far = new BattleRun(routeFrom([[0, 0], [500, 0]], { checkpoints: [] })!);
    drive(far, [[0, 0], [495, 0]], 30, 1 / 60);
    far.moved();
    far.step(505, 0, 17_000);
    expect(far.finishMs).toBeNull();
  });
});

describe('who leads', () => {
  const r = (id: number, s: number, finishMs: number | null = null, retired = false): Runner => ({ id, s, finishMs, retired });

  it('is who is home first, then who has come furthest; who gave up is last', () => {
    const all = [r(1, 500), r(2, 1300, 61_000), r(3, 900, null, true), r(4, 700), r(5, 1300, 60_000)];
    expect(standings(all).map((x) => x.id)).toEqual([5, 2, 4, 1, 3]);
    expect(standing(all, 4)).toEqual({ place: 3, of: 5, ahead: null, behind: 200 });
    expect(standing(all, 1)).toEqual({ place: 4, of: 5, ahead: 200, behind: null });
    expect(standing(all, 5)).toEqual({ place: 1, of: 5, ahead: null, behind: null });
    // side by side: the same order on both screens
    expect(standings([r(9, 10), r(3, 10)]).map((x) => x.id)).toEqual([3, 9]);
  });
});
