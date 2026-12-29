// Three short joins and a companion lane flagged by traffic-clear.ts. Check the attitude and
// dimensions that Traffic really gives the car, using the local colliders.
//   bun --smol tools/city/tocho-turns.ts [--epoch=1498416] [--stress] [--short] [--limit=1] [--koshu | --approaches | --snapshots]
import { Euler, Quaternion, Vector3 } from 'three';
import { TILE } from '../../src/game/city/format';
import { LevelCrossings } from '../../src/game/city/traffic/crossings';
import { FLEET, fleetOf } from '../../src/game/city/traffic/fleet';
import { BACK, FIELD, FIELDS, SPOT, Schedule, type Second } from '../../src/game/city/traffic/schedule';
import { EPOCH, Timetable, TRAIL, routes } from '../../src/game/city/traffic/timetable';
import { Tracks } from '../../src/game/city/traffic/tracks';
import { Traffic, type Car } from '../../src/game/city/traffic/Traffic';
import { buildFrom } from '../../src/game/city/traffic/TrafficView';
import { RAPIER } from '../../src/game/vehicle/PhysicsWorld';
import { opt } from './ride-world';
import { fleetModels, trafficWorld } from './traffic-world';

const { roads, web, crossings, marks, world } = await trafficWorld();
const models = fleetModels(), builds = FLEET.map(k => buildFrom(models.find(m => m.id === k.id)!, k));
const tracks = new Tracks(web, roads, marks), gates = () => crossings.length ? new LevelCrossings(crossings) : null;
const epoch = +opt('epoch', String(Math.floor(1798099200 / EPOCH))), start = epoch * EPOCH;
const koshu = process.argv.includes('--koshu'), approaches = process.argv.includes('--approaches');
const joins = new Map([[9311, 9317], [15497, 15834], [17128, 17127], [4960, 4970], [11897, 11898], [12126, 11757], [15743, 15394], [17708, 17700]]);
// A sample is the instant on a join that can feed a sideways tangent to Traffic.
// Include successive seconds at a red light, and count samples separately from cars.
const snapshots = process.argv.includes('--snapshots'), limit = +opt('limit', '1');
if (!Number.isFinite(limit) || limit <= 0) throw Error('Use a positive length in metres');
if ([koshu, approaches, snapshots].filter(Boolean).length > 1) throw Error('Select only one set of joins');
if ((snapshots || approaches) && process.argv.includes('--stress')) throw Error('The city survey needs scheduled trajectories, including the adjoining turns');
const turns: number[] = koshu || approaches || snapshots ? [] : [10040, 10484, 10485, 10829];
if (koshu || approaches) {
  for (let e = web.lanes; e < web.n; e++) {
    const a = web.runs[web.runOf[web.from[e]]].pieces.at(-1)!, b = web.runs[web.runOf[web.to[e]]].pieces[0];
    if (a.back !== b.back) continue;
    if (koshu ? !a.back && a.street === 15072 && b.street === 15067 :
      a.back ? (a.street === 65 && b.street === 8) || (a.street === 18055 && b.street === 18058) :
        joins.get(a.street) === b.street) turns.push(e);
  }
  if (turns.length !== (koshu ? 3 : 22)) throw Error('Check the approaches on this survey, found ' + turns.length);
}
const pose = (e: number, s: number) => tracks.pose(e, s, 0, [0, 0, 0, 1]);

// Read the same walls and cylinders as CityPhysics.stand. A wall has
// two triangles. Check it irrespective of the contact groups of the cars.
type Body = { shape: RAPIER.Shape; p: Vector3; name: string };
function near(e: number) {
  const [x, z] = pose(e, 0), out: Body[] = [];
  const tiles = new Map([...world.walls.values(), ...world.posts.values()].flat().map(({ t }) => [t.key, t]));
  for (const [key, t] of tiles) {
    const { posts, feet, stops } = t.data;
    for (let i = 0; i < posts.length; i += 4) {
      const u = t.x + posts[i], v = t.z + posts[i + 1], h = posts[i + 3] / 2;
      if (Math.hypot(u - x, v - z) < 9) out.push({ shape: new RAPIER.Cylinder(h, posts[i + 2]), p: new Vector3(u, feet[i / 4] + h, v), name: key + ' post ' + i / 4 });
    }
    for (let i = 0; i < stops.length; i += 6) {
      const [a, b, c, d, y, h] = stops.subarray(i, i + 6), p = new Vector3(t.x, 0, t.z);
      if (Math.abs(x - p.x - (a + c) / 2) > Math.abs(a - c) / 2 + 9 || Math.abs(z - p.z - (b + d) / 2) > Math.abs(b - d) / 2 + 9) continue;
      const A = new Vector3(a, y, b), B = new Vector3(c, y, d), C = new Vector3(c, h, d), D = new Vector3(a, h, b);
      for (const shape of [new RAPIER.Triangle(A, B, C), new RAPIER.Triangle(A, C, D)]) out.push({ shape, p, name: key + ' wall ' + i / 6 });
    }
  }
  return out;
}

const groups = new Map<number, Body[]>();
const shapes = FLEET.map((k, i) => new RAPIER.RoundCuboid(k.width / 2 - .12, (builds[i].height - .2) / 2 - .1, k.length / 2 - .12, .1));
const up = new Quaternion();
// Compare vehicles replayed on neighbouring lanes at the same tick. Keep
// real pairs separate from the artificial case of two identical vehicles
// rounding the mouth side by side. The two cars don't react to one another.
type Sample = { id: number; e: number; type: number; p: Vector3; q: Quaternion };
const pairs = new Map<string, Map<number, Sample[]>>();
const gaps = new Map<string, number>();
function beside(c: Car, e: number, source: string, tick: number) {
  const key = source === 'schedule' ? source : source + '-' + c.kind.id;
  let samples = pairs.get(key);
  if (!samples) pairs.set(key, (samples = new Map()));
  const others = samples.get(tick) ?? [];
  const p = new Vector3(c.x, c.y + .2 + (c.build.height - .2) / 2, c.z);
  const q = new Quaternion().setFromEuler(new Euler(-c.pitch, c.heading, 0, 'YXZ'));
  for (const other of others) {
    if (other.e === e || p.distanceTo(other.p) > 9) continue;
    const h = shapes[c.type].contactShape(p, q, shapes[other.type], other.p, other.q, 2);
    if (!h) continue;
    const a = Math.min(c.id, other.id), b = Math.max(c.id, other.id);
    const pair = key + '/' + Math.min(e, other.e) + '-' + Math.max(e, other.e) + '/' + a + '/' + b;
    gaps.set(pair, Math.min(h.distance, gaps.get(pair) ?? 2));
    if (h.distance < 0) process.exitCode = 1;
  }
  others.push({ id: c.id, e, type: c.type, p, q });
  samples.set(tick, others);
}

function sweep(e: number, id: number, seconds: Second[], t: number, source: string) {
  const traffic = new Traffic(world.physics, FLEET, builds, roads.controllers);
  const [x, z] = pose(e, 0), eye = new Vector3(x, 38, z);
  for (const s of seconds) traffic.feed(s);
  // Restore the streamed surfaces even when the cached obstacles are still here.
  if (!world.round(x, z)) throw Error('Missing tile near way ' + e);
  let bodies = groups.get(e);
  if (!bodies) groups.set(e, (bodies = near(e)));
  let tyre = 9, min = 2, n = 0, angle = 0, kind = '', worst = '';
  for (let q = -240; q < 241; q++) {
    const now = t + q / 120;
    traffic.update(now, 1 / 120, eye, []);
    const c = traffic.shown.find((c: Car) => c.id === id);
    if (!c) continue;
    if (koshu || approaches || e === 10484 || e === 10485) beside(c, e, source, Math.round(now * 120));
    if (Math.hypot(c.x - x, c.z - z) > 4) continue;
    n++;
    kind = c.kind.id;
    // Distance from the axes of the nearside tyres to the left kerb
    // beyond the westbound portal. Use the surveyed kerb, not the
    // classification of a half-metre cell at the axle centre.
    if (e === 10484 || e === 10485) {
      const [x0, z0, u, v] = web.runs[web.runOf[web.to[e]]].from;
      for (const h of [c.build.front, c.build.rear]) {
        const ax = c.x + h * Math.sin(c.heading) + c.build.track * Math.cos(c.heading);
        const az = c.z + h * Math.cos(c.heading) - c.build.track * Math.sin(c.heading);
        if ((ax - x0) * u + (az - z0) * v < 2.04) continue;
        const edge = marks.across(ax, az, u, v, 6).find(([, what]) => what === 1);
        if (edge) tyre = Math.min(tyre, -edge[0]);
      }
    }
    const pos = new Vector3(c.x, c.y + .2 + (c.build.height - .2) / 2, c.z);
    const att = new Quaternion().setFromEuler(new Euler(-c.pitch, c.heading, 0, 'YXZ'));
    const [, , dx, dz] = pose(web.to[e], 1);
    angle = Math.max(angle, Math.acos(Math.min(1, Math.max(-1, dx * Math.sin(c.heading) + dz * Math.cos(c.heading)))) * 180 / Math.PI);
    for (const { shape, p, name } of bodies) {
      const h = shapes[c.type].contactShape(pos, att, shape, p, up, 2);
      if (h && h.distance < min) {
        min = h.distance;
        worst = [name, now.toFixed(4), c.x.toFixed(3), c.z.toFixed(3), c.y.toFixed(3), c.heading.toFixed(3)].join(' ');
      }
    }
  }
  console.log('sweep', JSON.stringify({ source, e, id, t, kind, n, min, tyre, angle, worst }));
  if (!n || min < 0 || tyre < 0) process.exitCode = 1;
}

// A movement can be much shorter than the distance driven in a second.
// Read the trail, not just the two places on the timetable either side.
const T = new Timetable(web, roads.controllers, fleetOf(FLEET), 20, epoch, 1, gates());
// Count other places where a straight join may swing the car crosswise.
// Only samples on a join in a one-second snapshot are affected. This is
// a survey, not a claim about clearance at the other junctions.
const scan = process.argv.includes('--short'), across = new Set<number>();
if (scan) {
  let short = 0;
  for (let e = web.lanes; e < web.n; e++) {
    if (web.length[e] > limit) continue;
    short++;
    const a = web.from[e], b = web.to[e];
    const [, , u, v] = pose(a, web.length[a]), [, , p, q] = pose(b, 0), [, , x, z] = pose(e, web.length[e] / 2);
    if (u * p + v * q > Math.cos(Math.PI / 12) && Math.min(u * x + v * z, p * x + q * z) < Math.SQRT1_2) across.add(e);
  }
  console.log('ways', web.n - web.lanes, 'up to', limit, 'm', short, 'crosswise', across.size);
}
const active = new Set<number>(), occupied = new Set<number>();
let passed = 0, samples = 0;
const before = T.trail.slice(), trips: { e: number; id: number; t: number }[] = [];
while (T.t < start + EPOCH - 6) {
  T.step();
  for (let c = 0; c < T.n; c++) {
    const on = T.el[c];
    if (snapshots && T.t >= start + 5 && on >= web.lanes && web.length[on] <= limit) trips.push({ e: on, id: c, t: T.t });
    if (scan && T.t >= start + 5 && across.has(on)) {
      samples++;
      occupied.add(T.el[c]);
    }
    for (let k = before[c] + 1; k <= T.trail[c]; k++) {
      const e = T.trailEl[c * TRAIL + k % TRAIL];
      if (scan && T.t >= start + 5 && across.has(e)) {
        passed++;
        active.add(e);
      }
      if (turns.includes(e) && T.t >= start + 5) trips.push({ e, id: c, t: T.t });
    }
    before[c] = T.trail[c];
  }
}
if (scan) console.log('passed', passed, 'at', active.size, 'one-second samples', samples, 'at', occupied.size);
if (snapshots) console.log('scheduled snapshots', trips.length, 'on', new Set(trips.map(t => t.e)).size, 'joins');
function select(s: Second, id: number): Second {
  const pick = (a: Float64Array, n: number, key: number) => {
    const b: number[] = [];
    for (let i = 0; i < a.length; i += n) if (a[i + key] === id) b.push(...a.subarray(i, i + n));
    return Float64Array.from(b);
  };
  return { ...s, born: pick(s.born, 1 + BACK * SPOT, 0), cars: pick(s.cars, FIELDS, FIELD.id), lines: pick(s.lines, 3, 0) };
}
const schedule = new Schedule(web, roads, fleetOf(FLEET), 20, marks, () => true, gates());
// A red light can keep a car on the joint for many seconds. Keep the
// first report of the approach. By the last second of a long stop the
// worker may already have dropped the trail on which the car arrived.
type Replay = { e: number; id: number; t: number; seconds: Second[] };
const previous = new Map<number, Replay>(), ready: Replay[] = [];
for (const { e, id, t } of trips) {
  const [x, z] = pose(e, 0);
  let seconds = schedule.advance(t - 2, x, z, 1e9, { again: true }).map(s => select(s, id));
  if (snapshots) {
    const p = previous.get(id);
    if (p && p.e === e && p.t === t - 1) {
      const told = p.seconds.at(-1)!.t;
      seconds = p.seconds.concat(seconds.filter(s => s.t > told));
    }
  }
  const replay = { e, id, t, seconds };
  if (snapshots) previous.set(id, replay);
  ready.push(replay);
}
// Schedule in time order. Replay by location to avoid repeatedly
// rebuilding the same collision tiles on opposite sides of the city.
const cells = new Map<number, number>();
for (const { e } of ready) if (!cells.has(e)) {
  const [x, z] = pose(e, 0);
  cells.set(e, Math.floor(x / TILE) * 8192 + Math.floor(z / TILE));
}
ready.sort((a, b) => cells.get(a.e)! - cells.get(b.e)! || a.e - b.e);
for (const { e, id, t, seconds } of ready) sweep(e, id, seconds, t, 'schedule');

// Where a short movement gets a timetable sample of its own. Also try
// the car laid on both lanes with no sample inside the joint. Keep the
// speed fixed. These are driven poses, not a claim about trips at this hour.
if (process.argv.includes('--stress')) for (const k of koshu ? FLEET.map(k => k.id) : ['truck', 'taxi', 'saloon']) {
  const type = FLEET.findIndex(f => f.id === k), h = FLEET[type].heavy;
  const allowed = h && routes(web, h);
  for (const e of turns) {
    if (allowed && !allowed[e]) continue;
    const len = web.length[e], a = web.from[e], b = web.to[e];
    for (const speed of [3, 6, 10, 13]) for (const mid of [len / 2, speed / 2]) {
      const point = (d: number) => {
        // Timetable.step moves into the new lane from its measured
        // lateral offset. Schedule.pose also turns the heading with it.
        const off = tracks.entry(e, web.aside[e]), span = Math.min(45, Math.max(9 + 3 * Math.abs(web.aside[e]), 3.2 * speed));
        const q = (d - len) / span, over = Math.abs(off) > .05 && q > 0 && q < 1;
        const by = over ? off * (1 - q * q * (3 - 2 * q)) : 0;
        const slope = over ? -off * 6 * q * (1 - q) / span : 0;
        const [x, z, u, v] = d < 0 ? pose(a, web.length[a] + d) : d > len ? tracks.pose(b, d - len, by, [0, 0, 0, 1]) : pose(e, d);
        const m = Math.hypot(u - v * slope, v + u * slope), dx = (u - v * slope) / m, dz = (v + u * slope) / m;
        const lane = d < 0 ? a : b, r = web.runs[web.runOf[lane]], p = d < 0 ? r.pieces.at(-1)! : r.pieces[0];
        const { y, level } = roads.streets[p.street];
        const deck = y.length < 2 ? NaN : y[(d < 0) !== p.back ? y.length - 1 : 0] / 100;
        return [100 + d, x, z, dx, dz, speed, deck, level < 0 ? 1 : 0];
      };
      const born = new Float64Array(1 + BACK * SPOT).fill(NaN), t = 10;
      born[0] = 1;
      for (let i = 4; i > 2; i--) born.set(point(mid - i * speed), 1 + (BACK + 2 - i) * SPOT);
      const seconds: Second[] = [];
      for (let i = -2; i <= 3; i++) {
        const [o, ...s] = point(mid + i * speed);
        seconds.push({ t: t + i, epoch: 0, cars: Float64Array.of(1, type, o, speed, ...s, 0), born: i === -2 ? born : new Float64Array(), lines: new Float64Array() });
      }
      sweep(e, 1, seconds, t, 'stress-' + speed + (mid <= len ? '-join' : '-lanes'));
    }
  }
}

for (const [name, gap] of gaps) console.log('abreast', name, gap.toFixed(4));
