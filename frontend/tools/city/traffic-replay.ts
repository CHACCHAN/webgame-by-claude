// Replay scheduled bodies on selected lanes AND their adjoining turns.
// Use the worker's seconds and Traffic's sprung, steered poses. No player,
// collisions or parked vehicles feed back into the trajectory. Use a compact
// group of streets, all within 400 m of the centre (one Schedule observer).
//   bun --smol tools/city/traffic-replay.ts [--epoch=1498416] [--hz=120]
//     [--streets=17483,17484,17485,17498,17499,17792,17793,17523]
// For a lane which extends past the last sheet, name the absent sheet
// explicitly, e.g. --streets=17991 --outside=-4_5. Retain these poses
// and count them separately. A missing tile inside a sheet still fails.
// --runout also follows an outgoing car after the timetable stops until
// the client takes it off the road. Use with the final lane of a route.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Euler, Quaternion, Vector3 } from 'three';
import { decodeFar, farHeight } from '../../src/game/city/far';
import { SHEET } from '../../src/game/city/format';
import { LevelCrossings } from '../../src/game/city/traffic/crossings';
import { FLEET, fleetOf } from '../../src/game/city/traffic/fleet';
import { BACK, FIELD, FIELDS, SPOT, Schedule, type Second } from '../../src/game/city/traffic/schedule';
import { EPOCH, Timetable, TRAIL } from '../../src/game/city/traffic/timetable';
import { Tracks } from '../../src/game/city/traffic/tracks';
import { Traffic, type Car, type Ground } from '../../src/game/city/traffic/Traffic';
import { buildFrom } from '../../src/game/city/traffic/TrafficView';
import { RAPIER } from '../../src/game/vehicle/PhysicsWorld';
import { PACK, World, index, opt } from './ride-world';
import { fleetModels, trafficWorld } from './traffic-world';

const runout = process.argv.includes('--runout');
const outside = opt('outside', '');
if (outside && (!/^-?\d+_-?\d+$/.test(outside) || index.sheets.includes(outside)))
  throw Error('--outside must name a sheet beyond the built city');
const [ox, oz] = outside.split('_').map(Number);
const beyond = (x: number, z: number) => Math.floor(x / SHEET) === ox && Math.floor(z / SHEET) === oz;
const outsideIds = new Set<number>();
let beyondProbes = 0, outsideSamples = 0;

const { roads, web, crossings, marks, world } = await trafficWorld();
// Match TownLife even when a vehicle has only just reached the map.
// The rear axle of an entering bus may still lie beyond the first tile.
const far = decodeFar(gunzipSync(readFileSync(PACK + '/far.bin'))), physics = world.physics;
const ground: Ground = {
  surface: (x, z, from) => physics.surface(x, z, from) ?? farHeight(far, x, z),
  heightAt: (x, z) => physics.heightAt(x, z) ?? farHeight(far, x, z),
  kindAt: (x, z) => physics.kindAt(x, z), indoors: (x, z, y) => physics.indoors(x, z, y),
};
const models = fleetModels(), builds = FLEET.map(k => buildFrom(models.find(m => m.id === k.id)!, k));
const tracks = new Tracks(web, roads, marks), gates = () => crossings.length ? new LevelCrossings(crossings) : null;
const epoch = +opt('epoch', String(Math.floor(1798099200 / EPOCH))), start = epoch * EPOCH;
const hz = +opt('hz', '120'), streets = new Set(opt('streets', '17483,17484,17485,17498,17499,17792,17793,17523').split(',').map(Number));
if (!Number.isSafeInteger(epoch) || !Number.isInteger(hz) || hz < 1 || hz > 240) throw Error('Check epoch and hz');
const paths = new Set<number>(), seen = new Set<number>();
let left = Infinity, right = -Infinity, low = Infinity, high = -Infinity;
for (let e = 0; e < web.n; e++) {
  const lanes = e < web.lanes ? [e] : [web.from[e], web.to[e]];
  for (const lane of lanes) for (const p of web.runs[web.runOf[lane]].pieces) if (streets.has(p.street)) {
    paths.add(e);
    seen.add(p.street);
  }
  if (!paths.has(e)) continue;
  const n = Math.max(1, Math.ceil(web.length[e] / 10));
  let built = false;
  for (let i = 0; i <= n; i++) {
    const [x, z] = tracks.pose(e, web.length[e] * i / n, 0, [0, 0, 0, 1]);
    left = Math.min(left, x), right = Math.max(right, x), low = Math.min(low, z), high = Math.max(high, z);
    // Load adjacent tiles too. A corner or a tyre can be across a tile seam.
    if (world.round(x, z)) built = true;
    else if (outside && beyond(x, z)) beyondProbes++;
    else throw Error('Missing road tile at ' + x + ', ' + z);
  }
  if (runout && e < web.lanes && web.outlet[web.runOf[e]]) {
    // Load the final 20 m and the wheels' reach before caching walls.
    const [x,z,dx,dz] = tracks.pose(e,web.length[e],0,[0,0,0,1]);
    for (let d = 5; d <= 30; d += 5) world.round(x + d*dx, z + d*dz);
  }
  if (!built) throw Error('Entire path outside the city: ' + e);
}
if (outside && !beyondProbes) throw Error('No path enters ' + outside);
if (seen.size !== streets.size) throw Error('No traffic on streets ' + [...streets].filter(s => !seen.has(s)));
if (Math.hypot(right - left, high - low) > 800) throw Error('Choose a smaller set of streets');
const eye = new Vector3((left + right) / 2, 38, (low + high) / 2);
console.log('selection', { epoch, hz, streets: seen.size, paths: paths.size, eye: eye.toArray() });

// CityPhysics.stand uses two triangles for each wall. Index the shapes
// within a car's reach once per 4 m cell. Walls are indexed every metre.
type Body = { shape: RAPIER.Shape; p: Vector3; name: string; x: number; z: number; dx: number; dz: number };
const bodies = new Map<number, Body[]>();
const radius = FLEET.map((k, i) => Math.hypot(k.width, k.length, builds[i].height) / 2);
const cells = Math.ceil((Math.max(...radius) + 3) / 4);
function nearby(x: number, z: number) {
  const here = World.cell(x, z), cached = bodies.get(here);
  if (cached) return cached;
  const group: Body[] = [], added = new Set<string>();
  for (let i = -cells; i <= cells; i++) for (let j = -cells; j <= cells; j++) {
    const cell = World.cell(x + i * 4, z + j * 4);
    for (const { t, k } of world.walls.get(cell) ?? []) {
      const name = t.key + ' wall ' + k / 6;
      if (added.has(name)) continue;
      added.add(name);
      const [a, b, c, d, y, h] = t.data.stops.subarray(k, k + 6), p = new Vector3(t.x, 0, t.z);
      const A = new Vector3(a, y, b), B = new Vector3(c, y, d), C = new Vector3(c, h, d), D = new Vector3(a, h, b);
      for (const shape of [new RAPIER.Triangle(A, B, C), new RAPIER.Triangle(A, C, D)]) {
        group.push({ shape, p, name, x: t.x + (a + c) / 2, z: t.z + (b + d) / 2, dx: Math.abs(a - c) / 2, dz: Math.abs(b - d) / 2 });
      }
    }
    for (const { t, k } of world.posts.get(cell) ?? []) {
      const name = t.key + ' post ' + k / 4;
      if (added.has(name)) continue;
      added.add(name);
      const { posts: a, feet } = t.data, h = a[k + 3] / 2, r = a[k + 2], p = new Vector3(t.x + a[k], feet[k / 4] + h, t.z + a[k + 1]);
      group.push({ shape: new RAPIER.Cylinder(h, r), p, name, x: p.x, z: p.z, dx: r, dz: r });
    }
  }
  bodies.set(here, group);
  return group;
}
const shapes = FLEET.map((k, i) => new RAPIER.RoundCuboid(k.width / 2 - .12, (builds[i].height - .2) / 2 - .1, k.length / 2 - .12, .1));
const up = new Quaternion();

function select(s: Second, id: number): Second {
  const pick = (a: Float64Array, n: number, key: number) => {
    const b: number[] = [];
    for (let i = 0; i < a.length; i += n) if (a[i + key] === id) b.push(...a.subarray(i, i + n));
    return Float64Array.from(b);
  };
  return { ...s, born: pick(s.born, 1 + BACK * SPOT, 0), cars: pick(s.cars, FIELDS, FIELD.id), lines: pick(s.lines, 3, 0) };
}

// The road just entered may also have been left before the next second.
// Test every one-second interval that touches the selection, once per car.
const T = new Timetable(web, roads.controllers, fleetOf(FLEET), 20, epoch, 1, gates());
const schedule = new Schedule(web, roads, fleetOf(FLEET), 20, marks, () => true, gates());
const before = T.trail.slice(), previous = T.el.slice(), clients = new Map<number, Traffic>();
const actual = new Set<number>(), ids = new Set<number>(), types = new Set<string>();
const p = new Vector3(), q = new Quaternion(), euler = new Euler(0, 0, 0, 'YXZ');
let gaps = 0, intervals = 0, samples = 0, missing = 0, contacts = 0, pairHits = 0, checked = 0;
let min = 2, beside = 2, roll = 0, pitch = 0;
let worst = '', tightest = '', tilt = '', grade = '';
function at(c: Car, now: number) {
  return [c.id, c.kind.id, now.toFixed(4), c.x.toFixed(2), c.y.toFixed(2), c.z.toFixed(2)].join(' ');
}

function measure(c: Car, now: number, others: Car[]) {
  if (!Number.isFinite(c.y + c.pitch + c.roll)) throw Error('Unsupported ' + at(c, now));
  samples++;
  if (outside && beyond(c.x, c.z)) outsideIds.add(c.id), outsideSamples++;
  ids.add(c.id);
  types.add(c.kind.id);
  if (Math.abs(c.roll) > roll) roll = Math.abs(c.roll), tilt = at(c, now);
  if (Math.abs(c.pitch) > pitch) pitch = Math.abs(c.pitch), grade = at(c, now);
  // Traffic.take/stand: pitch about the vehicle's transverse axis.
  p.set(c.x, c.y + .2 + (c.build.height - .2) / 2, c.z);
  q.setFromEuler(euler.set(-c.pitch, c.heading, 0));
  const car = shapes[c.type], reach = radius[c.type] + 2;
  for (const b of nearby(c.x, c.z)) {
    if (Math.abs(c.x - b.x) > reach + b.dx || Math.abs(c.z - b.z) > reach + b.dz) continue;
    const h = car.contactShape(p, q, b.shape, b.p, up, 2);
    if (!h) continue;
    if (h.distance < min) min = h.distance, worst = at(c, now) + ' ' + b.name;
    if (h.distance < 0) contacts++;
  }
  for (const d of others) {
    if (Math.hypot(c.x - d.x, c.z - d.z) > reach + radius[d.type]) continue;
    const u = new Vector3(d.x, d.y + .2 + (d.build.height - .2) / 2, d.z);
    const v = new Quaternion().setFromEuler(euler.set(-d.pitch, d.heading, 0));
    const h = car.contactShape(p, q, shapes[d.type], u, v, 2);
    checked++;
    if (!h) continue;
    if (h.distance < beside) beside = h.distance, tightest = at(c, now) + ' ' + at(d, now);
    if (h.distance < 0) pairHits++;
  }
  others.push(c);
}

// Schedule sends FLAG.out at whole seconds. A client can still show
// the car driving beyond the last point. Stop at that car's departure,
// even if the next trip has already been allocated the same id.
const leaving = new Map<Traffic, Car>();
let exits = 0, extraSamples = 0;
function checkDepartures(now: number, others: Car[]) {
  for (const [client, car] of leaving) {
    client.update(now, 1 / hz, eye, []);
    if (client.shown[0] !== car) {
      leaving.delete(client);
      continue;
    }
    if (now > car.goneAt + 5) throw Error('Still visible after the outlet: ' + at(car, now));
    if (!world.round(car.x,car.z) && !(outside && beyond(car.x,car.z))) throw Error('Missing outlet tile: ' + at(car, now));
    extraSamples++;
    measure(car, now, others);
  }
}

while (T.t < start + EPOCH - 6) {
  previous.set(T.el);
  before.set(T.trail);
  T.step();
  if (T.t < start + 5) continue;
  const current = new Set<number>();
  const note = (id: number, e: number) => { if (paths.has(e)) current.add(id), actual.add(e); };
  for (let id = 0; id < T.n; id++) {
    // Newly spawned traffic has no position before its first sample.
    if (previous[id] < 0) continue;
    note(id, previous[id]);
    for (let i = before[id] + 1; i <= T.trail[id]; i++) note(id, T.trailEl[id * TRAIL + i % TRAIL]);
    note(id, T.el[id]);
  }
  for (const id of clients.keys()) if (!current.has(id)) clients.delete(id);
  if (!current.size && !leaving.size) continue;
  // Start two seconds early on each approach. Keep the same car through
  // the stop line, the turn and the exit, however long it waits there.
  const seconds = schedule.advance(T.t - 2, eye.x, eye.z, 1e9, { again: clients.size !== current.size });
  for (const id of current) {
    let client = clients.get(id);
    const fresh = !client;
    if (!client) clients.set(id, client = new Traffic(ground, FLEET, builds, roads.controllers));
    for (const second of seconds) if (second.t > client.told) client.feed(select(second, id));
    if (fresh) for (let i = -2 * hz; i < 0; i++) client.update(T.t - 1 + i / hz, 1 / hz, eye, []);
    intervals++;
  }
  const others: Car[] = [];
  for (let i = 0; i < hz; i++) {
    const now = T.t - 1 + i / hz;
    others.length = 0;
    for (const [id, client] of clients) {
      client.update(now, 1 / hz, eye, []);
      const car = client.shown[0];
      if (car) measure(car, now, others);
      else {
        if (!i && gaps++ < 5) console.log('no pose', id, T.t, previous[id], T.el[id]);
        missing++;
      }
    }
    if (runout) checkDepartures(now, others);
  }
  if (runout) for (const [id,client] of clients) {
    const car = client.shown[0];
    if (car?.out && car.goneAt === T.t && T.el[id] < 0) {
      leaving.set(client, car);
      clients.delete(id);
      exits++;
    }
  }
}
if (runout) {
  for (let i = 0; leaving.size; i++) checkDepartures(T.t + i / hz, []);
  if (!exits || !extraSamples) throw Error('No visible departure on the selected streets');
}
console.log(JSON.stringify({ epoch, hz, paths: paths.size, visited: actual.size, absent: [...paths].filter(e => !actual.has(e)),
  ...(runout && { exits, extraSamples }),
  ...(outside && { outside, outsideCars: outsideIds.size, outsideSamples, beyondProbes }),
  cars: ids.size, types: [...types], intervals, samples, missing, contacts, min, worst, checked, pairHits, beside, tightest, roll, tilt, pitch, grade }));
if (samples === outsideSamples || contacts || pairHits || missing || roll > .2 || pitch > .2) process.exitCode = 1;
