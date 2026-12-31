// Passenger space and road headroom at the L Tower crossing.
// bun --smol tools/city/l-deck-route.ts [seconds=240] [clock=1798099792]
import { BRIDGE, END, HALF, LEVEL, lDeckBodies, threshold, top } from '../../src/game/city/lDeckPlan';
import { EAST_WALK, SIDE_WALK, halcBodies } from '../../src/game/city/lDeckFrontPlan';
import { TILE } from '../../src/game/city/format';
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
const X = -1034, Z = 853, ox = -1152, oz = 768;
const round = (v: number) => +v.toFixed(3);
const { world, web, roads, marks, crossings } = await trafficWorld();
for (const x of [-128, 0, 128]) for (const z of [-128, 0, 128])
  if (!world.round(X + x, Z + z)) throw Error('Missing surface');
const rings: number[][] = [];
lDeckBodies(() => {}, p => rings.push(p));
for (const east of [false, true])
  halcBodies(east, () => {}, p => rings.push(p.map((v, i) => east && i % 2 === 0 ? v + TILE : v)));

// Also check when only the nose or the tail of the vehicle passes under
// a deck. The lowest crosshead of the span is a conservative bound for
// the entire walk. Its four feet are tested separately as obstacles.
type Point = [number, number, number];
const polygon = (points: Point[], dx = 0) => points.flatMap(([x, , z]) => [x + dx, z]);
const decks = [polygon([threshold(-HALF), top(END, -HALF), top(END, HALF), threshold(HALF)])];
for (const walk of [SIDE_WALK, EAST_WALK]) for (let i = 1; i < walk.length; i++) {
  if (walk === EAST_WALK && i === 3) continue;
  const [a, d] = walk[i - 1], [b, c] = walk[i];
  decks.push(polygon([a, b, c, d], walk === EAST_WALK ? TILE : 0));
}

// Signed distance to the nearest closed footprint, clockwise in plan.
// A vehicle uses the separating axes of both convex outlines. A person
// uses the actual radius about the centre, including at each corner.
function clearance(x: number, z: number, half = 0, end = 0, sn = 0, cs = 1, test = rings) {
  x -= ox;
  z -= oz;
  let gap = Infinity;
  for (const r of test) {
    let outward = -Infinity, nearest = Infinity;
    let lo = Infinity, hi = -Infinity, left = Infinity, right = -Infinity;
    for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length;
      const u = r[j] - r[i], v = r[j + 1] - r[i + 1], a = x - r[i], b = z - r[i + 1];
      const n = u * u + v * v;
      if (!end) {
        const f = Math.max(0, Math.min(1, (a * u + b * v) / n));
        nearest = Math.min(nearest, (a - f * u) ** 2 + (b - f * v) ** 2);
        outward = Math.max(outward, a * v - b * u);
      } else {
        const d = sn * a + cs * b, w = cs * a - sn * b;
        lo = Math.min(lo, d); hi = Math.max(hi, d);
        left = Math.min(left, w); right = Math.max(right, w);
        outward = Math.max(outward, (a * v - b * u - Math.abs(v * sn - u * cs) * end
          - Math.abs(v * cs + u * sn) * half) / Math.sqrt(n));
      }
    }
    gap = Math.min(gap, end ? Math.max(outward, lo - end, -hi - end, left - half, -right - half)
      : (outward > 0 ? 1 : -1) * Math.sqrt(nearest));
  }
  return gap;
}

const models = fleetModels(), shapes = FLEET.map(k => models.find(m => m.id === k.id)!);
const boxes = shapes.map(({ box: b }, i) => ({
  half: Math.max(FLEET[i].width / 2, -b[0], b[3]), end: Math.max(FLEET[i].length / 2, -b[2], b[5]), height: b[4],
}));
const schedule = new Schedule(web, roads, fleetOf(FLEET), 20, marks, () => true,
  crossings.length ? new LevelCrossings(crossings) : null);
const traffic = new Traffic(world.physics, FLEET, shapes.map((m, i) => buildFrom(m, FLEET[i])), roads.controllers);
const eye = new Vector3(X, 40, Z), cars = new Set<number>();
let covered = 0, allowance = Infinity;
let nearest = Infinity, headroom = Infinity, samples = 0, under = 0, who = '';
const bounds = (x: number, z: number) => x >= -1103 && x <= -975 && z >= 824 && z <= 877;
for (let k = -2; k < seconds; k++) {
  for (const h of schedule.advance(start + k, X, Z)) traffic.feed(h);
  for (let j = 0; j < 30; j++) {
    traffic.update(start + k + j / 30, 1 / 30, eye, []);
    if (k < 0) continue;
    for (const c of traffic.shown) if (bounds(c.x, c.z)) {
      const { half, end, height } = boxes[c.type];
      const d = clearance(c.x, c.z, half, end, Math.sin(c.heading), Math.cos(c.heading));
      if (d < nearest) nearest = d, who = c.kind.id + '/' + c.id;
      cars.add(c.key);
      samples++;
      const p: [number, number, number] = [c.x - ox, c.y, c.z - oz];
      // The inclined vehicles never exceed the level roof plus the
      // vertical contributions of their length and width. Take the lower
      // end of the girder as a bound through the whole central span.
      const roof = c.y + height + Math.abs(c.pitch) * end + Math.abs(c.roll) * half;
      if (clearance(c.x, c.z, half, end, Math.sin(c.heading), Math.cos(c.heading), decks) <= 0) {
        covered++;
        allowance = Math.min(allowance, LEVEL - 1.92 - roof);
      }
      if (BRIDGE.u(p) > 9 && BRIDGE.u(p) < 32 && Math.abs(BRIDGE.v(p)) <= HALF) {
        under++;
        headroom = Math.min(headroom, LEVEL - 1.16 - roof);
      }
    }
  }
}
console.log({ seconds, start, cars: cars.size, samples, who, least: round(nearest), under, headroom: round(headroom), covered, allowance: round(allowance) });
if (!under || covered < under || !(nearest > 0 && headroom > 0 && allowance > 0)) process.exitCode = 1;

// The people worker sends half-second poses after crowd avoidance. Walk
// every visible segment in steps of at most 5 cm. Keep the same shoulder
// allowance as the pavement test in people/closed.ts.
for (const hour of ['dawn', 'night', 'rain']) {
  const { cast } = surveyPeople(), people = new Map<number, { t: number; x: number; z: number }>();
  let least = Infinity, closest = 0, tested = 0, where = '', conflicts = 0;
  let fine = 0, when = 0;
  for (let k = 0; k < TICKS * seconds; k++) {
    const { ids, data } = cast.at(TICKS * start + k, X, Z, hour);
    for (let j = 0; j < ids.length; j++) {
      const i = j * FIELDS, x = data[i + FIELD.x], z = data[i + FIELD.z];
      if (data[i + FIELD.there] <= .5 || !bounds(x, z)) continue;
      const p = people.get(ids[j]), u = p?.t === k - 1 ? p.x - x : 0, w = p?.t === k - 1 ? p.z - z : 0;
      const n = Math.max(1, Math.ceil(Math.hypot(u, w) / .05));
      for (let q = 0; q < n; q++) {
        const a = x + u * q / n, b = z + w * q / n;
        const d = clearance(a, b) - .24;
        // Distance to a fixed wall changes by at most the length walked.
        // A 5 cm interval starting at least 8 cm clear cannot pass within
        // 3 cm. Inspect every closer interval at most 0.25 mm apart.
        const parts = d < .08 && (u || w) ? 200 : 1;
        tested++;
        fine += parts - 1;
        for (let r = 0; r < parts; r++) {
          const f = r / (parts * n), px = a + u * f, pz = b + w * f;
          const gap = r ? clearance(px, pz) - .24 : d;
          if (gap < 0 && ++conflicts < 6)
            console.log('touch', k, ids[j], round(gap), [x + u, z + w, x, z].map(round), round(q / n + f));
          if (gap < least) {
            least = gap;
            closest = ids[j];
            where = [k, round(px), round(pz)].join('/');
            when = start + (k - q / n - f) / TICKS;
          }
        }
      }
      people.set(ids[j], { t: k, x, z });
    }
  }
  console.log({ hour, people: people.size, tested, fine, conflicts, closest, where, when, least: +least.toFixed(6) });
  if (!tested || !(least > .000125)) process.exitCode = 1;
}
