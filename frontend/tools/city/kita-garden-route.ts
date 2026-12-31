// The directory on the planted edge at the north-east corner of 新宿警察署裏.
//   bun --smol tools/city/kita-garden-route.ts [seconds=240] [clock=1798099792]
// Cover the board and the three existing cylinders in plan, including
// their extent above car windows. Check the same places before and after.
import { Vector3 } from 'three';
import { FIELD, FIELDS, TICKS } from '../../src/game/city/people/told';
import { LevelCrossings } from '../../src/game/city/traffic/crossings';
import { FLEET, fleetOf } from '../../src/game/city/traffic/fleet';
import { Schedule } from '../../src/game/city/traffic/schedule';
import { Traffic } from '../../src/game/city/traffic/Traffic';
import { buildFrom } from '../../src/game/city/traffic/TrafficView';
import { surveyPeople } from './people-survey';
import { fleetModels, trafficWorld } from './traffic-world';

const seconds = Number(process.argv[2] ?? 240), start = Number(process.argv[3] ?? 1798099792);
if (!Number.isSafeInteger(seconds) || seconds < 1 || !Number.isSafeInteger(start * TICKS))
  throw Error('Expected a positive number of seconds and a clock');
const X = -1380.4, Z = 808.3;
const round = (v: number) => +v.toFixed(3);
const { world, web, roads, marks, crossings } = await trafficWorld();
for (const x of [-128, 0, 128]) for (const z of [-128, 0, 128])
  if (!world.round(X + x, Z + z)) throw Error('Missing surface');
const t = world.physics.tileAt(X, Z)!;
const poles: { x: number; z: number; r: number; height: number }[] = [];
// The western hedge, s increasing south from (-1381, 806.93).
const L = Math.hypot(2.92, 8.37), dx = 2.92 / L, dz = 8.37 / L;
const s = (x: number, z: number) => dx * (x + 1381) + dz * (z - 806.93);
const v = (x: number, z: number) => dx * (z - 806.93) - dz * (x + 1381);
const posts = t.data.posts;
for (let i = 0; i < posts.length; i += 4) {
  const x = t.x + posts[i], z = t.z + posts[i + 1];
  if (Math.abs(s(x, z) - 1.55) > 2.25 || Math.abs(v(x, z)) > .3) continue;
  poles.push({ x, z, r: posts[i + 2], height: round(posts[i + 3]) });
}
if (poles.length !== 3) throw Error('Check the survey at the foot of the towers');
console.log({ seconds, start, poles });

function clearance(x: number, z: number) {
  const u = s(x, z), d = v(x, z);
  // Bounds of the directory including the metal cap and projecting feet.
  let gap = Math.hypot(Math.max(0, -.72 - u, u - 3.82), Math.max(0, -.27 - d, d - .04));
  for (const p of poles) gap = Math.min(gap, Math.hypot(p.x - x, p.z - z) - p.r);
  return gap;
}

// Measure the actual reported positions, after the traffic controller
// lays the car along its trail. A circle about the model covers every
// yaw, even on the joins where the centre line changes direction.
const models = fleetModels(), shapes = FLEET.map(k => models.find(m => m.id === k.id)!);
const radius = shapes.map(({ box: b }, i) => Math.hypot(Math.max(FLEET[i].width / 2, -b[0], b[3]),
  Math.max(FLEET[i].length / 2, -b[2], b[5])));
const schedule = new Schedule(web, roads, fleetOf(FLEET), 20, marks, () => true,
  crossings.length ? new LevelCrossings(crossings) : null);
const traffic = new Traffic(world.physics, FLEET, shapes.map((m, i) => buildFrom(m, FLEET[i])), roads.controllers);
const eye = new Vector3(X, 40, Z), cars = new Set<number>();
let nearest = Infinity, samples = 0, who = '';
for (let k = -2; k < seconds; k++) {
  for (const h of schedule.advance(start + k, X, Z)) traffic.feed(h);
  for (let j = 0; j < 30; j++) {
    traffic.update(start + k + j / 30, 1 / 30, eye, []);
    if (k < 0) continue;
    for (const c of traffic.shown) if (Math.hypot(c.x - X, c.z - Z) <= 40) {
      cars.add(c.key);
      const d = clearance(c.x, c.z) - radius[c.type];
      if (d < nearest) nearest = d, who = c.kind.id + '/' + c.id;
      samples++;
    }
  }
}
console.log({ cars: cars.size, samples, who, least: round(nearest) });
if (!samples || !(nearest > 0)) process.exitCode = 1;

// The people worker sends half-second poses after crowd avoidance. Walk
// every visible segment in steps of at most 5 cm. Keep the same shoulder
// allowance as the pavement test in people/closed.ts.
for (const hour of ['dawn', 'night', 'rain']) {
  const { cast } = surveyPeople(), people = new Map<number, { t: number; x: number; z: number }>();
  let least = Infinity, closest = 0, tested = 0;
  for (let k = 0; k < TICKS * seconds; k++) {
    const { ids, data } = cast.at(TICKS * start + k, X, Z, hour);
    for (let j = 0; j < ids.length; j++) {
      const i = j * FIELDS, x = data[i + FIELD.x], z = data[i + FIELD.z];
      if (data[i + FIELD.there] <= .5 || Math.hypot(x - X, z - Z) > 12) continue;
      const p = people.get(ids[j]), u = p?.t === k - 1 ? p.x - x : 0, w = p?.t === k - 1 ? p.z - z : 0;
      const n = Math.max(1, Math.ceil(Math.hypot(u, w) / .05));
      for (let q = 0; q < n; q++) {
        const d = clearance(x + u * q / n, z + w * q / n) - .24;
        if (d < least) least = d, closest = ids[j];
        tested++;
      }
      people.set(ids[j], { t: k, x, z });
    }
  }
  console.log({ hour, people: people.size, tested, closest, least: round(least) });
  if (!tested || !(least > 0)) process.exitCode = 1;
}
