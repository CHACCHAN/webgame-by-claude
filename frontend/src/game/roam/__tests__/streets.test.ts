import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { ROAD, decodeRoads, type CityIndex } from '../../city/format';
import type { CarId } from '../../vehicle/carSpecs';
import { gridDepth, gridPlaces } from '../battle';
import { ROUTE_LIMITS, RouteLine } from '../route';
import { SprintPlanner, findSites, gatesOf } from '../sprint';
import { StreetNet, wrap } from '../StreetNet';
import { nextTurn, turnsOf } from '../turns';
import { Ward } from '../Ward';
import { fakePlaces, fakeRoads } from './fakeTown';

const net = new StreetNet(fakeRoads());
const deg = (a: number) => Math.round((a * 180) / Math.PI);

/** the way hangs together, begins and ends where it was asked to, and never drives a one-way street the wrong way */
function sound(n: StreetNet, way: NonNullable<ReturnType<StreetNet['way']>>, from: { x: number; z: number }, to: { x: number; z: number }) {
  const p = way.points, first = p[0], last = p[p.length - 1];
  expect(Math.hypot(first[0] - from.x, first[1] - from.z)).toBeLessThan(0.2);
  expect(Math.hypot(last[0] - to.x, last[1] - to.z)).toBeLessThan(0.2);
  let len = 0;
  for (let i = 1; i < p.length; i++) len += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  expect(len).toBeCloseTo(way.length, 3);
  for (const l of way.legs) expect(l.dir === 1 && n.streets[l.street].oneway).toBe(false);
}

describe('the streets as a network', () => {
  it('knows where a place lies on a street', () => {
    const on = net.nearest(330, 806)!;
    expect(net.name(on.street)).toBe('大通り');
    expect(on).toMatchObject({ x: 330, z: 800, off: 6 });
    // the line runs east: +z is to its right
    expect(on.side).toBeCloseTo(6, 9);
    expect(on.s).toBeCloseTo(130, 4);
    expect(net.width(on.street)).toBe(16);
    expect(net.project(on.street, 0, 800).s).toBe(0);
    expect(net.along(on.street, 50).x).toBeCloseTo(net.streets[on.street].line[0] / 10 + 50, 9);
  });

  it('finds the nearest street, the one that runs the way one looks at a crossing, and only those asked for', () => {
    expect(net.nearest(-3000, 0)).toBeNull();
    expect(net.nearest(4, 300, { max: 3 })).toBeNull();
    const h = (heading: number) => net.nearest(803, 797, { heading })!;
    expect(net.name(h(Math.PI / 2).street)).toBe('大通り');
    expect(net.name(h(0).street)).toBe('中央通り');
    expect(net.streets[net.nearest(803, 797, { only: (s) => s.cls === ROAD.motorway })!.street].cls).toBe(ROAD.motorway);
    // beside a wide street is nearer to it than beside a narrow one: 7 m from its middle one is on it
    expect(net.name(net.nearest(995, 806)!.street)).toBe('大通り');
  });

  it('stands a vehicle in a lane on the left half of the road, and in the middle of a one-way street without lines', () => {
    const on = net.nearest(300, 800)!, half = net.width(on.street) / 2, lanes = net.streets[on.street].fwd;
    // eastbound, left is north: of two lanes the outer one
    expect(lanes).toBe(2);
    expect(net.lane(on, 0).z).toBeCloseTo(800 - half * 0.75, 9);
    const back = net.lane(on, 1);
    expect(back.z).toBeCloseTo(800 + half * 0.75, 9);
    expect(deg(wrap(back.heading))).toBe(-90);
    const one = net.nearest(400, 300)!;
    expect(net.streets[one.street].oneway).toBe(true);
    expect(net.lane(one, 0)).toMatchObject({ x: 400, z: 300 });
  });

  it('keeps a wide vehicle clear of the kerbs, and in the middle of a street it hardly fits into', () => {
    // a side street of 6 m without lines, seen eastwards
    const on = net.nearest(300, 400)!, off = (dir: 0 | 1, width?: number) => net.lane(on, dir, width).z - 400;
    expect(net.width(on.street)).toBe(6);
    expect([off(0), off(1), off(0, 1.7), off(1, 1.7)].map((z) => +z.toFixed(6))).toEqual([-1.5, 1.5, -1.5, 1.5]);
    // a tank's tracks lay over the kerb there, by a hand's breadth; now they are that far from it
    expect(off(0, 3.24)).toBeCloseTo(-1.18, 9);
    expect(off(1, 3.24)).toBeCloseTo(1.18, 9);
    expect(off(0, 5.8)).toBeCloseTo(0, 9);
    // (the lines of an avenue's lanes are wide enough for it)
    const wide = net.nearest(300, 800)!;
    expect(net.lane(wide, 0, 3.24)).toEqual(net.lane(wide, 0));
  });

  it('knows both carriageways of a divided road', () => {
    const on = net.nearest(500, 1200)!, both = net.sides(on);
    expect(both).toHaveLength(2);
    expect(both.map((o) => o.z).sort()).toEqual([1200, 1214]);
    expect(net.sides(net.nearest(500, 800)!)).toHaveLength(1);
  });

  it('leads there by the bigger streets, never against a one-way street, never over the motorway', () => {
    const from = net.nearest(100, 600)!, to = net.nearest(1500, 1000)!;
    const way = net.way(from, to)!;
    sound(net, way, from, to);
    // (as short along any row: the avenue is the quickest)
    expect(way.legs.filter((l) => net.name(l.street) === '大通り').length).toBeGreaterThan(4);
    expect(way.legs.some((l) => net.streets[l.street].cls === ROAD.motorway)).toBe(false);
    // along the one-way street, and against it: round the block
    const a = net.nearest(400, 500)!, b = net.nearest(400, 300)!;
    const down = net.way(a, b)!, up = net.way(b, a)!;
    sound(net, down, a, b);
    sound(net, up, b, a);
    expect(down.length).toBeCloseTo(200, 3);
    expect(up.length).toBeGreaterThan(500);
    // on the same street, ahead and back
    const c = net.nearest(60, 200)!, d = net.nearest(160, 200)!;
    expect(net.way(c, d)!.length).toBeCloseTo(100, 6);
    expect(net.way(d, c)!.points).toEqual([[160, 200], [60, 200]]);
  });

  it('sets off the way the vehicle looks where that is no great detour, and never turns round in a street', () => {
    const from = net.nearest(1100, 800)!, to = net.nearest(1100, 400)!;
    const east = net.way(from, to, { heading: Math.PI / 2 })!, west = net.way(from, to, { heading: -Math.PI / 2 })!;
    expect(east.points[1][0]).toBeGreaterThan(1100);
    expect(west.points[1][0]).toBeLessThan(1100);
    for (const w of [east, west]) for (let i = 1; i < w.legs.length; i++) expect(w.legs[i].street).not.toBe(w.legs[i - 1].street);
  });

  it('leaves narrow streets out when asked to, and what lies outside the ward always', () => {
    const from = net.nearest(300, 800)!, to = net.nearest(800, 300)!;
    const wide = net.way(from, to, { minWidth: 8 })!;
    expect(wide.legs.every((l) => net.width(l.street) >= 8)).toBe(true);
    const west = new StreetNet(fakeRoads(), (x) => x < 900);
    expect(west.way(west.nearest(100, 200)!, west.nearest(1500, 200)!)).toBeNull();
  });

  it('knows which streets hang together: from each of them to any other and back', () => {
    const all = net.streets.map((s, k) => [s, k] as const).filter(([s]) => s.cls !== ROAD.motorway);
    expect(all.every(([, k]) => net.joined(k))).toBe(true);
    expect(net.streets.some((s, k) => s.cls === ROAD.motorway && net.joined(k))).toBe(false);
    // half a town: what lies beyond its border is none of it, nor what crosses it
    const west = new StreetNet(fakeRoads(), (x) => x < 900);
    west.streets.forEach((s, k) => expect(west.joined(k), `street ${k}`).toBe(s.cls !== ROAD.motorway && s.line[0] < 9000 && s.line[2] < 9000));
    // (as the search has it)
    const some = west.streets.map((_, k) => k).filter((k) => west.joined(k)), at = (k: number) => west.along(some[k % some.length], 60);
    for (let i = 0; i < 40; i++) expect(west.way(at(i * 7), at(i * 13 + 5)), `${i}`).not.toBeNull();
  });

  it('leaves out of the whole a street one cannot come out of, and a lane behind a footpath', () => {
    const roads = fakeRoads(), n = (x: number, z: number) => roads.nodes.push({ ...roads.nodes[0], x: x * 10, z: z * 10 }) - 1;
    const like = roads.streets.find((s) => s.cls === ROAD.street)!, first = roads.streets.length;
    const street = (a: number, b: number, more: object) => roads.streets.push({ ...like, a, b, line: [roads.nodes[a].x, roads.nodes[a].z, roads.nodes[b].x, roads.nodes[b].z], ...more });
    const corner = roads.nodes.findIndex((p) => p.x === 16000 && p.z === 2000), far = n(1700, 200), end = n(1800, 200), dead = n(1700, 260), steps = n(1600, 100), lane = n(1700, 100);
    street(corner, far, { oneway: true });
    street(far, end, { oneway: true });
    street(corner, dead, {});
    street(corner, steps, { cls: ROAD.walk });
    street(steps, lane, {});
    // (a footpath leaves the dead end: one turns round there all the same)
    street(dead, lane, { cls: ROAD.walk });
    const odd = new StreetNet(roads);
    expect([0, 1, 2, 3, 4, 5].map((i) => odd.joined(first + i))).toEqual([false, false, true, false, false, false]);
    expect(odd.way(odd.nearest(100, 200)!, odd.along(first + 1, 50))).not.toBeNull();
    expect(odd.way(odd.along(first + 1, 50), odd.nearest(100, 200)!)).toBeNull();
    expect(odd.way(odd.nearest(100, 200)!, odd.along(first + 4, 50))).toBeNull();
    // a one-way street into the dead end: out again the other way
    street(n(1500, 260), dead, { oneway: true });
    const back = new StreetNet(roads);
    expect(back.way(back.along(first + 6, 50), back.nearest(100, 200)!)!.legs[1]).toMatchObject({ street: first + 2, dir: 1 });
  });

  it('finds the ways to many places with one search', () => {
    const from = net.nearest(300, 800)!, reach = net.waysFrom(from, 4000);
    for (const [x, z] of [[1500, 200], [100, 1400], [500, 1200]] as const) {
      const to = net.nearest(x, z)!, one = reach(to)!;
      sound(net, one, from, to);
      expect(one.length).toBeGreaterThan(0);
    }
    const again = net.waysFrom(from, 4000), one = again(net.nearest(1500, 200)!)!.length;
    expect(one).toBeCloseTo(net.way(from, net.nearest(1500, 200)!)!.length, 3);
    expect(() => again(net.nearest(1500, 200)!)).toThrow();
    expect(net.waysFrom(from, 100)(net.nearest(1500, 200)!)).toBeNull();
  });
});

describe('the ward', () => {
  // a square with a bay in its east side
  const ward = new Ward([[0, 0, 1000, 0, 1000, 400, 700, 500, 1000, 600, 1000, 1000, 0, 1000]], [{ name: '', x: 0, z: 0, r: 5000 }, { name: '東町', x: 800, z: 200, r: 200 }, { name: '西町', x: 200, z: 200, r: 300 }]);
  it('knows what is inside, and how far its border is', () => {
    expect(ward.inside(500, 500)).toBe(true);
    expect(ward.inside(900, 500)).toBe(false);
    expect(ward.inside(-1, 500)).toBe(false);
    expect(ward.margin(500, 100)).toBeCloseTo(100, 3);
    expect(ward.margin(500, -30)).toBeCloseTo(-30, 3);
    expect(ward.margin(950, 500)).toBeLessThan(0);
    expect(ward.box).toEqual({ x0: 0, z0: 0, x1: 1000, z1: 1000 });
  });
  it('lets one drive on a little beyond the border, and no further', () => {
    for (const [x, z] of [[500, 500], [500, -100], [-149, 500], [900, 500], [1100, 1100]]) expect(ward.open(x, z), `${x}, ${z}`).toBe(true);
    for (const [x, z] of [[500, -151], [-200, 500], [1110, 1110], [500, 1400]]) expect(ward.open(x, z), `${x}, ${z}`).toBe(false);
    // (as the distance has it)
    for (let i = 0; i < 400; i++) {
      const x = -400 + ((i * 97) % 1800), z = -400 + ((i * 61) % 1800);
      expect(ward.open(x, z), `${x}, ${z}`).toBe(ward.margin(x, z) > -150);
    }
  });
  it('names the quarter', () => {
    expect(ward.town(850, 150)).toBe('東町');
    expect(ward.town(100, 300)).toBe('西町');
    expect(ward.town(3000, 3000)).toBe('');
  });
});

describe('the corners of a route', () => {
  it('are told with their side and how sharp they are', () => {
    // east, right (south), left (east), and a slight right
    const line = new RouteLine([[0, 0], [300, 0], [300, 300], [600, 300], [900, 480]]), turns = turnsOf(line);
    expect(turns.map((t) => [Math.round(t.s / 10) * 10, t.kind, t.angle > 0 ? 'left' : 'right'])).toEqual([[300, 'turn', 'right'], [600, 'turn', 'left'], [900, 'slight', 'right']]);
    expect(nextTurn(turns, 0)!.s).toBe(turns[0].s);
    expect(nextTurn(turns, 299)!.s).toBe(turns[1].s);
    expect(nextTurn(turns, 950)).toBeNull();
  });
  it('are one where a wide junction has two, and none where they cancel out', () => {
    const over = turnsOf(new RouteLine([[0, 0], [300, 0], [300, 14], [0, 14]]));
    expect(over).toHaveLength(1);
    expect(over[0].kind).toBe('back');
    // (a little over half a circle is still turning back, and still to the right)
    const more = turnsOf(new RouteLine([[0, 0], [300, 0], [299, 16], [0, 12]]));
    expect(more.map((t) => [t.kind, t.angle < 0])).toEqual([['back', true]]);
    expect(turnsOf(new RouteLine([[0, 0], [300, 0], [306, 10], [600, 10]]))).toHaveLength(0);
  });
});

describe('a sprint', () => {
  const inside = (x: number, z: number) => x > -50 && x < 1650 && z > -50 && z < 1650;
  const cars = (n: number, car: CarId = 'hayate') => Array.from({ length: n }, () => ({ car_id: car }));

  it('starts on a straight wide enough for the grid, near whoever asked', () => {
    const racers = cars(4), sites = findSites(net, 500, 700, racers, { inside });
    expect(sites.length).toBeGreaterThan(0);
    const { start, on, away } = sites[0];
    expect(['大通り', '中央通り', '環状通り']).toContain(net.name(on.street));
    expect(away).toBeLessThan(400);
    // everybody stands on the carriageway, looking along it
    for (const p of gridPlaces(racers, start)) {
      const s = net.nearest(p.x, p.z, { heading: p.heading })!;
      expect(Math.abs(s.side - net.middle(s.street))).toBeLessThan(net.width(s.street) / 2 - 1);
      expect(Math.abs(Math.sin(s.heading - p.heading))).toBeLessThan(0.05);
    }
    expect(gridDepth(racers)).toBeGreaterThan(5);
    // only side streets: nowhere
    expect(findSites(net, 1500, 100, racers, { inside, max: 200 })).toHaveLength(0);
    // nothing where a post stands on the road
    expect(findSites(net, 500, 700, racers, { inside, max: 150, clear: () => false })).toHaveLength(0);
  });

  it('is offered to landmarks at the right distance, never to a school or out of the ward', () => {
    const planner = new SprintPlanner(net, fakePlaces, inside);
    expect(planner.goals.map((g) => g.name).sort()).toEqual(['北の碑', '南の社', '東の駅', '西の公園'].sort());
    const offers = planner.offers(100, 800);
    expect(offers.map((o) => o.goal.name)).toContain('東の駅');
    for (const o of offers) {
      expect(o.length).toBeGreaterThanOrEqual(1400);
      expect(o.seconds).toBeGreaterThan(o.length / 60);
    }
    expect(planner.offers(100, 800, 1)).toHaveLength(1);
  });

  it('knows how long the ways are without laying them out', () => {
    const from = net.nearest(130, 790)!, places = [[1560, 790], [30, 830], [830, 1560], [790, 40], [420, 1190], [160, 800]].map(([x, z]) => net.nearest(x, z)!);
    const long = places.map(net.waysFrom(from, 9000)).map((w) => w?.length ?? null), short = places.map(net.lengthsFrom(from, 9000));
    expect(long.filter((m) => m !== null).length).toBeGreaterThan(4);
    long.forEach((m, i) => (m === null ? expect(short[i]).toBeNull() : expect(short[i]).toBeCloseTo(m, 0)));
  });

  it('is laid as the server takes it, from the grid to the goal', async () => {
    const planner = new SprintPlanner(net, fakePlaces, inside), goal = planner.goals.find((g) => g.name === '東の駅')!;
    let breaths = 0;
    const s = (await planner.plan(150, 780, goal, cars(2), { breathe: async () => void breaths++ }))!;
    expect(breaths).toBeGreaterThan(0);
    const { route, site } = s, line = new RouteLine(route.points);
    expect(route.length_m).toBe(Math.round(line.length));
    expect(route.length_m).toBeGreaterThanOrEqual(ROUTE_LIMITS.min_m);
    expect(route.points.length).toBeLessThanOrEqual(ROUTE_LIMITS.max_points);
    expect(route.start.slice(0, 2).map(Math.round)).toEqual(route.points[0]);
    // it sets off the way the grid looks, and ends near the goal
    expect(Math.abs(wrap(line.sample(5).heading - route.start[2]))).toBeLessThan(0.1);
    const [ex, ez] = route.points[route.points.length - 1];
    expect(Math.hypot(ex - goal.x, ez - goal.z)).toBeLessThan(120);
    expect(site.away).toBeLessThan(900);
    route.checkpoints.forEach((c, i) => expect(c - (route.checkpoints[i - 1] ?? 0)).toBeGreaterThan(100));
    // nothing leads out of a place without streets
    expect(await planner.plan(9000, 9000, goal, cars(2))).toBeNull();
  });

  it('leads nobody along a street that the widest of them does not fit into', async () => {
    const roads = fakeRoads();
    // side streets of 4.4 m, and on the way south from the avenue 200 m of the main street that are 3 m wide
    for (const s of roads.streets) if (s.cls === ROAD.street) s.l = s.r = 22;
    const alley = roads.streets.find((s) => s.line.join() === '8000,8000,8000,10000')!;
    alley.l = alley.r = 15;
    const planner = new SprintPlanner(new StreetNet(roads), fakePlaces, inside), goal = planner.goals.find((g) => g.name === '南の社')!;
    const byTheAlley = async (...ids: CarId[]) => {
      const line = new RouteLine((await planner.plan(150, 780, goal, ids.map((car_id) => ({ car_id }))))!.route.points);
      return Array.from({ length: Math.floor(line.length / 10) }, (_, k) => line.sample(k * 10)).some((p) => Math.abs(p.x - 800) < 10 && Math.abs(p.z - 900) < 50);
    };
    expect(await byTheAlley('hayate', 'r34')).toBe(true);
    // (whoever of them it is)
    expect(await byTheAlley('hayate', 'm1a2')).toBe(false);
    expect(await byTheAlley('type10', 'hayate')).toBe(false);
  });

  it('has a checkpoint after each corner and on the long straights', () => {
    expect(gatesOf(2000, [300, 900])).toEqual([332, 932, 1466]);
    // two corners close together: one gate; none right before the finish
    expect(gatesOf(900, [300, 380, 850])).toEqual([332]);
    expect(gatesOf(500, [])).toEqual([]);
    // (a tunnel from 900 to 1300 m has no room for one: behind it; where the next one is near there before it, or none)
    expect(gatesOf(2000, [300, 900], [[900, 1300]])).toEqual([332, 1330, 1466]);
    expect(gatesOf(2000, [300, 900], [[900, 1400]])).toEqual([332, 870, 1466]);
    expect(gatesOf(2000, [700, 900], [[850, 1500]])).toEqual([366, 732, 1530]);
  });
});

// (the real town, where its data is there: a checkout without it has the made-up one only)
const pack = new URL('../../../../public/city/shinjuku/', import.meta.url);
describe.runIf(existsSync(new URL('roads.bin', pack)))('Shinjuku itself', () => {
  const read = (f: string) => {
    const b = readFileSync(new URL(f, pack));
    return b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b;
  };
  const index = () => JSON.parse(read('index.json').toString()) as CityIndex;

  it('leads from anywhere to a landmark, with a start for four', async () => {
    const i = index(), ward = new Ward(i.border, i.towns), roads = decodeRoads(new Uint8Array(read('roads.bin')));
    const city = new StreetNet(roads, (x, z) => ward.inside(x, z)), planner = new SprintPlanner(city, i.places, (x, z) => ward.inside(x, z));
    expect(planner.goals.length).toBeGreaterThan(60);
    for (const [x, z] of [[-20, 920], [-1500, 900], [2300, -100], [-2100, -1600]]) {
      const offers = planner.offers(x, z);
      expect(offers.length).toBeGreaterThan(3);
      const s = await planner.plan(x, z, offers[0].goal, [{ car_id: 'hayate' }, { car_id: 'type10' }, { car_id: 'e231' }]);
      expect(s, `${x} ${z}`).not.toBeNull();
      expect(s!.route.length_m).toBeLessThan(offers[0].length * 1.6 + 600);
      const line = new RouteLine(s!.route.points);
      // (the way from the middle of the road over to the street's line is no corner)
      expect(turnsOf(line)[0]?.s ?? Infinity, `first corner from ${x} ${z}`).toBeGreaterThan(30);
      for (let u = 0; u < line.length; u += 25) {
        const p = line.sample(u);
        expect(ward.margin(p.x, p.z), `${Math.round(p.x)} ${Math.round(p.z)}`).toBeGreaterThan(-60);
      }
    }
  });
});
