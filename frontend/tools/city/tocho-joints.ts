// A northbound car above Chuo-dori. On the very first frame both axles
// must find the deck, even if the nose has reached the street beyond it.
//   bun --smol tools/city/tocho-joints.ts [--start=1798099200] [--seconds=1190] [--fureai]
// Compare driving on with coming into the same view anew. Include both
// approaches and the avenue below. No timetable or physics substitutions.
import { Vector3 } from 'three';
import { LevelCrossings } from '../../src/game/city/traffic/crossings';
import { FLEET, fleetOf } from '../../src/game/city/traffic/fleet';
import { BACK, FIELD, FIELDS, SPOT, Schedule, type Second } from '../../src/game/city/traffic/schedule';
import { Traffic, type Car } from '../../src/game/city/traffic/Traffic';
import { buildFrom } from '../../src/game/city/traffic/TrafficView';
import { opt } from './ride-world';
import { fleetModels, trafficWorld } from './traffic-world';

// Fureai-dori used to carry vehicle 3892 through the upper parapet at
// 1798099783.001 even though the frame at the same second seen afresh
// was correct. Test repeated updates as well as the initial wheel heights.
const fureai = process.argv.includes('--fureai');
const start = +opt('start', '1798099200'), seconds = +opt('seconds', '1190');
const { roads, web, crossings, marks, world } = await trafficWorld();
const models = fleetModels(), builds = FLEET.map(k => buildFrom(models.find(m => m.id === k.id)!, k));
const schedule = new Schedule(web, roads, fleetOf(FLEET), 20, marks, () => true, crossings.length ? new LevelCrossings(crossings) : null);
const client = () => new Traffic(world.physics, FLEET, builds, roads.controllers);
const eye = fureai ? new Vector3(-1590, 38, 1242) : new Vector3(-1568, 42, 1020), traffic = client();
const sites = fureai ? [[-1598, 1240]] : [[-1508.2, 1009.5], [-1625.3, 1032.3]];
for (const [x, z] of sites) for (const d of [-6, 6, 24, 35]) world.round(x + .194 * d, z + .981 * d);

const samples = (name: string) => ({ name, through: 0, appeared: 0, moving: 0, low: Infinity, high: -Infinity, bad: 0 });
const results = (fureai ? ['Fureai'] : ['Gijido', 'Tocho']).flatMap(n => ['north', 'south', 'below'].map(d => samples(n + '-' + d)));
// Check by position and bearing only. Rejecting by height would miss exactly
// the fault we are looking for. The two roads meet at right angles.
function observe(c: Car, now: number, mode: 'through' | 'appeared' | 'moving') {
  for (const [i, [x, z]] of sites.entries()) {
    const u = c.x - x, v = c.z - z, along = -.194 * u - .981 * v, side = .981 * u - .194 * v, dz = Math.cos(c.heading);
    let dir = -1;
    if (fureai) {
      if (along >= -16 && along <= 15) {
        if (dz < -.75 && side >= -1 && side <= 16) dir = 0;
        if (dz > .75 && side > 14 && side <= 30) dir = 1;
      }
      if (Math.abs(dz) < .5 && side > -9 && side < 39 && along > -14 && along < 12) dir = 2;
    } else if (along >= -4 && along <= 8) {
      if (dz < -.75 && side >= -7 && side <= 4) dir = 0;
      if (dz > .75 && side > 4 && side <= 17) dir = 1;
    }
    if (!fureai && Math.abs(dz) < .5 && side > -7 && side < 17 && along > -34 && along < -8) dir = 2;
    if (dir < 0) continue;
    const r = results[3 * i + dir];
    r[mode]++;
    r.low = Math.min(r.low, c.y);
    r.high = Math.max(r.high, c.y);
    let rightLevel = dir === 2 ? c.y > 30 && c.y < 36 : c.y > 39 && c.y < 41;
    if (fureai) {
      const street = world.heightAt(c.x, c.z);
      rightLevel = dir === 2 ? street !== null && Math.abs(c.y - street) < .4 : c.y > 40 && c.y < 41.5;
    }
    if (!rightLevel) {
      if (!r.bad++) console.error('wrong level', r.name, mode, now, c.id, c.kind.id, c.x, c.y, c.z);
    }
    return true;
  }
  return false;
}

// Keep the exact positions, road heights and odometers sent to these drivers.
// They are on time, with no player in their way. No need for the rest of town.
function select(s: Second, ids: Set<number>): Second {
  const pick = (a: Float64Array, n: number, key: number) => {
    const b: number[] = [];
    for (let i = 0; i < a.length; i += n) if (ids.has(a[i + key])) b.push(...a.subarray(i, i + n));
    return Float64Array.from(b);
  };
  return { ...s, born: pick(s.born, 1 + BACK * SPOT, 0), cars: pick(s.cars, FIELDS, FIELD.id), lines: pick(s.lines, 3, 0) };
}

for (let now = start + 1; now <= start + seconds; now++) {
  for (const s of schedule.advance(now, eye.x, eye.z)) traffic.feed(s);
  traffic.update(now, .05, eye, []);
  const ids = new Set<number>();
  for (const c of traffic.shown) if (observe(c, now, 'through')) ids.add(c.id);
  if (!ids.size) continue;

  const seen = schedule.advance(now, eye.x, eye.z, 1e9, { again: true }).map(s => select(s, ids));
  if (fureai) {
    const moving = client();
    for (const s of seen) moving.feed(s);
    // Warm up the previously sampled road ahead of each car before
    // inspecting the next second. Reuse the same client's wheel history.
    for (let j = -96; j < 120; j++) {
      const time = now + j / 120;
      moving.update(time, 1 / 120, eye, []);
      if (j >= 0) for (const c of moving.shown) observe(c, time, 'moving');
    }
  }
  for (let j = 0; j < 10; j++) {
    const fresh = client(), time = now + j / 10;
    for (const s of seen) fresh.feed(s);
    fresh.update(time, .05, eye, []);
    for (const c of fresh.shown) observe(c, time, 'appeared');
  }
}
console.table(results);
if (results.some(r => r.bad || !r.appeared || !r.through || (fureai && !r.moving))) process.exitCode = 1;
