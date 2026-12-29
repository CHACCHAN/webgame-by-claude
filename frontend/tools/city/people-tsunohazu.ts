// All walkers told to the game at 角筈ガード, sampled after crowd avoidance.
//   bun --smol tools/city/people-tsunohazu.ts night 1798099792 360
// A crossing counts when the same person passes both landings and the
// middle, in order. Keep partial traces too, e.g. at the end of the run.
import { FIELD, FIELDS, TICKS } from '../../src/game/city/people/told';
import { roll } from '../../src/game/city/traffic/timetable';
import { surveyPeople } from './people-survey';

const [hour = 'night', start = '1798099792', duration = '360'] = process.argv.slice(2);
if (!['night', 'rain', 'dawn'].includes(hour) || !Number.isSafeInteger(+start * TICKS) ||
    !Number.isSafeInteger(+duration) || +duration < 1) throw Error('Expected time of day, seconds and a positive duration');
const { cast } = surveyPeople(), g = cast.region(-2,1)!.ground;
interface Point { x: number; z: number; t: number }
interface Trace {
  id: number;
  points: Point[];
  west?: number;
  east?: number;
  middle?: number;
}
const X = -891, Z = 841.92;
const people = new Map<number,Trace>();
const round = (x: number) => +x.toFixed(3);
for (let t = +start * TICKS; t < (+start + +duration) * TICKS; t++) {
  const {ids,data} = cast.at(t, X, Z, hour);
  for (let j = 0; j < ids.length; j++) {
    const i = j * FIELDS, x = data[i + FIELD.x], z = data[i + FIELD.z];
    if (x < -922 || x > -857 || z < 836 || z > 845 || data[i + FIELD.there] <= .5) continue;
    const id = ids[j];
    let p = people.get(id);
    if (!p) people.set(id, p = { id, points: [] });
    p.points.push({x,z,t});
    if (x < -917 && z >= 839 && z < 844.8) p.west ??= t;
    if (x > -863 && x < -858 && z >= 838.6 && z < 843) p.east ??= t;
    if (Math.abs(x - X) < .6 && Math.abs(z - Z) < 1.3) p.middle ??= t;
  }
}
let east = 0, west = 0, busy = 0, tested = 0, gaps = 0, least = Infinity, partial = 0;
for (const {id,west:a,east:b,middle:m,points} of people.values()) {
  if (!m) continue;
  if (!a || !b || Math.min(a,b) >= m || m >= Math.max(a,b)) { partial++; continue; }
  if (a < b) east++; else west++;
  let nearest = Infinity, where: number[] = [], street: number[] | undefined;
  for (let i = 1; i < points.length; i++) {
    const u = points[i-1], v = points[i];
    if (u.t < Math.min(a,b) || v.t > Math.max(a,b)) continue;
    if (v.t !== u.t+1) { gaps++; continue; }
    const n = Math.max(1,Math.ceil(10 * Math.hypot(v.x - u.x,v.z - u.z)));
    for (let j = 1; j <= n; j++) {
      const x = u.x + (v.x - u.x) * j / n, z = u.z + (v.z - u.z) * j / n;
      const d = g.clear(x - g.x0,z - g.z0);
      if (d < nearest) nearest = d, where = [x,z,(u.t + j/n)/TICKS].map(round);
      if (g.inUse(x - g.x0,z - g.z0)) {
        street ??= [x,z,(u.t + j/n)/TICKS].map(round);
        busy++;
      }
      tested++;
    }
  }
  least = Math.min(nearest,least);
  // As in Walkers, the quality setting draws or skips a whole party.
  const medium = roll(id - id%4,0x5a,0x71) < .5;
  console.log(JSON.stringify({id,west:a/TICKS,east:b/TICKS,middle:m/TICKS,medium,clear:round(nearest),where,street}));
}
console.log(JSON.stringify({hour,start:+start,duration:+duration,east,west,partial,tested,gaps,busy,least:round(least)}));
