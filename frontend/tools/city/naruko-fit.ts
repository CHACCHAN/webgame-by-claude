// Compare the actual traffic graph and all cars for one epoch before
// and after fitting the two minor streets. No collision world or server.
//   bun --smol tools/city/naruko-fit.ts
import { isDeepStrictEqual } from 'node:util';
import { decodeRoads, readRoadSurvey } from '../../src/game/city/format';
import crosswalks from '../../src/game/city/people/crosswalks.json';
import stops from '../../src/game/city/traffic/busStops.json';
import { cut, levelCrossings, LevelCrossings } from '../../src/game/city/traffic/crossings';
import { CLOSED, FLEET, fleetOf, NIGHT } from '../../src/game/city/traffic/fleet';
import { rank } from '../../src/game/city/traffic/parking';
import { weave } from '../../src/game/city/traffic/paths';
import { railways } from '../../src/game/city/traffic/rails';
import { EPOCH, Timetable } from '../../src/game/city/traffic/timetable';
import { RELEASED } from '../../src/game/release';
import { cityIndex as index, readCity } from './plant-survey';

const survey = readCity('roads'), epoch = Math.floor(1798099792 / EPOCH);
function make(before: boolean) {
  const town = decodeRoads(survey);
  if (before) {
    const raw = readRoadSurvey(survey);
    for (const id of [12336, 12337]) {
      if (isDeepStrictEqual(town.streets[id].line, raw.streets[id].line)) throw Error('Missing adjustment ' + id);
      town.streets[id].line = raw.streets[id].line;
      if (!isDeepStrictEqual(town.streets[id], raw.streets[id])) throw Error('Street controls differ ' + id);
    }
  }
  const crossings = RELEASED.cityline ? levelCrossings(town, railways(index.tracks, index.lines)) : [];
  const rails = RELEASED.cityline ? [] : index.tracks.filter(t => t.main && !t.level && /山手|中央|埼京|総武/.test(index.lines[t.name] ?? '')).map(t => t.pts.filter((_, i) => i % 3 < 2));
  if (FLEET.some(k => k.waits)) rank(town, NIGHT);
  const roads = crossings.length ? cut(town, crossings) : town;
  const web = weave(roads, { closed: CLOSED, crossings, rails, nights: NIGHT, walkers: RELEASED.citypeople,
    crosswalks: RELEASED.citypeople ? crosswalks : undefined, stops: FLEET.some(k => k.heavy?.calls) ? stops : undefined });
  return new Timetable(web, roads.controllers, fleetOf(FLEET), 20, epoch, 1, crossings.length ? new LevelCrossings(crossings) : null);
}

const a = make(true), b = make(false);
const keys = Object.keys(a.web) as (keyof typeof a.web)[];
const changed = keys.filter(k => !isDeepStrictEqual(a.web[k], b.web[k]));
if (changed.length) throw Error('Traffic graph changed in ' + changed.join(', '));
if (a.n !== b.n || a.t !== b.t) throw Error('Initial cars differ');
const t = a.t;
while (a.t < (epoch + 1) * EPOCH) {
  a.step();
  b.step();
  for (const k of ['type', 'el', 's', 'v', 'odo', 'held', 'trail'] as const)
    if (!isDeepStrictEqual(a[k], b[k])) throw Error('Car data ' + k + ' differ at ' + a.t);
}
console.log({ epoch, paths: a.web.n, lanes: a.web.lanes, fields: keys.length, cars: a.n, seconds: a.t - t });
