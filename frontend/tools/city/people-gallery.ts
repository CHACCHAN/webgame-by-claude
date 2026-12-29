// Locate a party actually traversing the tiled gallery under 新宿大ガード.
//   bun tools/city/people-gallery.ts [night] [second] [duration s] [--ticks | --trace]
// First trace the individual walkers along their plans every half second.
// Then optionally query the worker at those times, after they give way.
import { Crowd } from '../../src/game/city/people/ease';
import type { Ground } from '../../src/game/city/people/ground';
import { Cast } from '../../src/game/city/people/schedule';
import { FIELD, FIELDS, TICKS } from '../../src/game/city/people/told';
import type { Party } from '../../src/game/city/people/trips';
import { roll } from '../../src/game/city/traffic/timetable';
import { surveyPeople } from './people-survey';

const [hour = 'night', start = '1798099792', duration = '3600', ticks] = process.argv.slice(2);
const trace = ticks === '--trace';
if (!['night', 'rain', 'dawn'].includes(hour) || !Number.isSafeInteger(+start * TICKS) ||
    !Number.isSafeInteger(+duration) || +duration <= 0 || (ticks && !trace && ticks !== '--ticks')) throw new Error('unknown time or option');

// Fixed section near each mouth, just inside the two walls. Independent
// of the placement of walking strips and of the number of samples.
const inside = (x: number, z: number) => x > -942.1 && x < -904 && Math.abs(z - (681.715 - (x + 942.505) * 1.97 / 38.815)) < 1.51;
const X = -923, Z = 680.72, end = +start + +duration;
const { cast } = surveyPeople(), crowd = new Crowd();
const grounds = new Map<number, Ground>();
const passages: { first: number; last: number; id: number; heads: number; medium: boolean; direction: 'east' | 'west'; t: number; clearance: number }[] = [];
let least = Infinity, samples = 0;

for (const [i, j] of Cast.round(X, Z, 8)) {
  const r = cast.region(i, j);
  if (!r) continue;
  const g = r.ground, seen = new WeakSet<Party>();
  for (let from = +start; from < end; from += 600) {
    r.think(from, Math.min(600, end - from), hour, X, Z, 8);
    for (const p of r.parties) {
      if (p.plan || !p.near(X, Z, 3) || seen.has(p)) continue;
      seen.add(p);
      // Only count a party when its leader passes through all three
      // sections. Measure room for every member, including the last.
      let west = -1, east = -1, time = -1, nearest = 1, clear = Infinity, n = 0;
      for (let t = Math.ceil(p.start * TICKS) / TICKS; t < p.end; t += 1 / TICKS) {
        crowd.clear();
        p.at(t, crowd, X, Z, 26);
        for (let k = 0; k < crowd.n; k++) {
          const x = crowd.x[k], z = crowd.z[k];
          if (!inside(x, z)) continue;
          clear = Math.min(clear, g.clear(x - g.x0, z - g.z0));
          n++;
          if (crowd.id[k] !== p.id) continue;
          if (x < -940 && west < 0) west = t;
          if (x > -906 && east < 0) east = t;
          if (Math.abs(x - X) < nearest) nearest = Math.abs(x - X), time = t;
        }
      }
      if (time < +start || time >= end || !((west >= 0 && west < time && time < east) || (east >= 0 && east < time && time < west))) continue;
      samples += n;
      least = Math.min(least, clear);
      if (trace) grounds.set(p.id, g);
      passages.push({ first: Math.min(east, west) * TICKS, last: Math.max(east, west) * TICKS, id: p.id, heads: p.heads, direction: west < east ? 'east' : 'west', t: time,
        medium: roll(p.id, 0x5a, 0x71) < 0.5, clearance: +clear.toFixed(3) });
    }
  }
}

const worker = ticks ? surveyPeople().cast : null;
let found = 0;
for (const p of passages.sort((a, b) => a.t - b.t)) {
  if (!worker) continue;
  const { ids, data } = worker.at(p.t * TICKS, X, Z, hour);
  const at = ids.indexOf(p.id) * FIELDS;
  const here = at >= 0 && data[at + FIELD.there] > 0.5 && inside(data[at + FIELD.x], data[at + FIELD.z]);
  if (here) found++;
  console.log(JSON.stringify({ ...p, here }));
}
const east = passages.filter(p => p.direction === 'east').length;
console.log(JSON.stringify({ hour, start: +start, duration: +duration, east, west: passages.length - east,
  people: passages.reduce((n, p) => n + p.heads, 0), samples, least, found: worker ? found : undefined }));

// Trace the workers' actual ticks through both turns, including all the
// members walking abreast. Check the straight chord between consecutive
// half seconds every 10 cm at most. Walkers.ts curves them on the client,
// so use watch in city-look.cjs as well when judging the rendered feet.
if (trace && worker) {
  // Allow the last walker to round the corner after a slow leader.
  const tick = (t: number) => worker.at(t, X, Z, hour);
  let complete = 0, minimum = Infinity, tested = 0, busy = 0, gaps = 0;
  for (const p of passages) {
    const g = grounds.get(p.id)!;
    const last = new Map<number, { x: number; z: number; k: number }>(), sections = new Uint8Array(p.heads);
    let where: number[] = [], street: number[] | undefined, closest = Infinity, east = -1, west = -1;
    for (let k = p.first - 12 * TICKS; k <= p.last + 12 * TICKS; k++) {
      const { ids, data } = tick(k);
      for (let m = 0; m < p.heads; m++) {
        const i = ids.indexOf(p.id + m) * FIELDS;
        if (i < 0 || data[i + FIELD.there] < 0.5) continue;
        const x = data[i + FIELD.x], z = data[i + FIELD.z];
        const a = last.get(m);
        last.set(m, { x, z, k });
        if (!a || x < -948 || x > -898 || z < 678 || z > 684.5) continue;
        if (a.k !== k - 1) { gaps++; continue; }
        const n = Math.max(1, Math.ceil(10 * Math.hypot(x - a.x, z - a.z)));
        for (let j = 1; j <= n; j++) {
          const xx = a.x + (x - a.x) * j / n, zz = a.z + (z - a.z) * j / n;
          const d = g.clear(xx - g.x0, zz - g.z0);
          if (d < closest) closest = d, where = [p.id + m, (k - 1 + j / n) / TICKS, xx, zz].map(v => +v.toFixed(3));
          if (g.inUse(xx - g.x0, zz - g.z0)) {
            busy++;
            street ??= [p.id + m, (k - 1 + j / n) / TICKS, xx, zz].map(v => +v.toFixed(3));
          }
          tested++;
          if (xx < -943 && zz < 683.6) {
            sections[m] |= 1;
            if (!m && west < 0) west = k / TICKS;
          }
          if (inside(xx, zz) && Math.abs(xx - X) < 1) sections[m] |= 2;
          if (xx > -902.7 && zz > 681.4) {
            sections[m] |= 4;
            if (!m && east < 0) east = k / TICKS;
          }
        }
      }
    }
    complete += sections.filter(s => s === 7).length;
    minimum = Math.min(closest, minimum);
    console.log(JSON.stringify({ trace: p.id, direction: p.direction, heads: p.heads, sections: [...sections], west, east,
      closest: +closest.toFixed(3), where, street }));
  }
  console.log(JSON.stringify({ complete, tested, minimum, busy, gaps }));
}
