// Locate a party actually traversing the tiled gallery under 新宿大ガード.
//   bun tools/city/people-gallery.ts [night] [second] [duration s] [--ticks]
// First trace the individual walkers along their plans every half second.
// Then optionally query the worker at those times, after they give way.
import { Crowd } from '../../src/game/city/people/ease';
import { Cast } from '../../src/game/city/people/schedule';
import { FIELD, FIELDS, TICKS } from '../../src/game/city/people/told';
import type { Party } from '../../src/game/city/people/trips';
import { roll } from '../../src/game/city/traffic/timetable';
import { surveyPeople } from './people-survey';

const [hour = 'night', start = '1798099792', duration = '3600', ticks] = process.argv.slice(2);
if (!['night', 'rain', 'dawn'].includes(hour) || !Number.isSafeInteger(+start * TICKS) ||
    !Number.isSafeInteger(+duration) || +duration <= 0 || (ticks && ticks !== '--ticks')) throw new Error('unknown time or option');

// Fixed section near each mouth, just inside the two walls. Independent
// of the placement of walking strips and of the number of samples.
const inside = (x: number, z: number) => x > -942.1 && x < -904 && Math.abs(z - (681.715 - (x + 942.505) * 1.97 / 38.815)) < 1.51;
const X = -923, Z = 680.72, end = +start + +duration;
const { cast } = surveyPeople(), crowd = new Crowd();
const passages: { id: number; heads: number; medium: boolean; direction: 'east' | 'west'; t: number; clearance: number }[] = [];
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
      passages.push({ id: p.id, heads: p.heads, direction: west < east ? 'east' : 'west', t: time,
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
