// Compare the actual traffic graph and all cars for one epoch before
// and after fitting the two minor streets. No collision world or server.
//   bun --smol tools/city/naruko-fit.ts [--people]
import { isDeepStrictEqual } from 'node:util';
import { decodeRoads, readRoadSurvey } from '../../src/game/city/format';
import crosswalks from '../../src/game/city/people/crosswalks.json';
import { Places } from '../../src/game/city/people/places';
import { Cast } from '../../src/game/city/people/schedule';
import { FIELD, FIELDS, TICKS } from '../../src/game/city/people/told';
import stops from '../../src/game/city/traffic/busStops.json';
import { cut, levelCrossings, LevelCrossings } from '../../src/game/city/traffic/crossings';
import { CLOSED, FLEET, fleetOf, NIGHT } from '../../src/game/city/traffic/fleet';
import { rank } from '../../src/game/city/traffic/parking';
import { weave } from '../../src/game/city/traffic/paths';
import { railways } from '../../src/game/city/traffic/rails';
import { EPOCH, Timetable } from '../../src/game/city/traffic/timetable';
import { RELEASED } from '../../src/game/release';
import { surveyPeople } from './people-survey';
import { cityIndex as index, readCity } from './plant-survey';

const survey = readCity('roads'), epoch = Math.floor(1798099792 / EPOCH);
function streets(before: boolean) {
  const town = decodeRoads(survey);
  if (before) {
    const raw = readRoadSurvey(survey);
    for (const id of [12336, 12337]) {
      if (isDeepStrictEqual(town.streets[id].line, raw.streets[id].line)) throw Error('Missing adjustment ' + id);
      town.streets[id].line = raw.streets[id].line;
      if (!isDeepStrictEqual(town.streets[id], raw.streets[id])) throw Error('Street controls differ ' + id);
    }
  }
  return town;
}

function make(before: boolean) {
  const town = streets(before);
  const crossings = RELEASED.cityline ? levelCrossings(town, railways(index.tracks, index.lines)) : [];
  const rails = RELEASED.cityline ? [] : index.tracks.filter(t => t.main && !t.level && /山手|中央|埼京|総武/.test(index.lines[t.name] ?? '')).map(t => t.pts.filter((_, i) => i % 3 < 2));
  if (FLEET.some(k => k.waits)) rank(town, NIGHT);
  const roads = crossings.length ? cut(town, crossings) : town;
  const web = weave(roads, { closed: CLOSED, crossings, rails, nights: NIGHT, walkers: RELEASED.citypeople,
    crosswalks: RELEASED.citypeople ? crosswalks : undefined, stops: FLEET.some(k => k.heavy?.calls) ? stops : undefined });
  return new Timetable(web, roads.controllers, fleetOf(FLEET), 20, epoch, 1, crossings.length ? new LevelCrossings(crossings) : null);
}

// Same local street edits as in the traffic check. Include observations
// at the guard and station to catch a change of a longer journey too.
function walks() {
  const { sheet, cast } = surveyPeople(), town = streets(true);
  const gates = RELEASED.cityline ? new LevelCrossings(levelCrossings(town, railways(index.tracks, index.lines))) : null;
  const old = new Cast(town, new Places(index, town), sheet, gates);
  const places = [['tax', -1524.25, 325.55], ['hill', -1686.77, 528.17], ['west', -1410, 821],
    ['guard', -923, 708], ['east', -817, 881]] as const;
  for (const [name, x, z] of places) for (const hour of ['dawn', 'night']) {
    let all = 0, local = 0;
    for (let k = 0; k < 6; k++) {
      const t = (1798099792 + k * 37) * TICKS, a = old.at(t, x, z, hour), b = cast.at(t, x, z, hour);
      if (!isDeepStrictEqual(a.ids, b.ids) || !isDeepStrictEqual(a.data, b.data))
        throw Error('Walkers differ at ' + [name, hour, t / TICKS].join(' '));
      all += a.ids.length;
      for (let i = 0; i < a.data.length; i += FIELDS) if (a.data[i + FIELD.there] > .5 &&
        Math.hypot(a.data[i + FIELD.x] - x, a.data[i + FIELD.z] - z) < 60) local++;
    }
    console.log(name, hour, { all, local });
  }
}

if (process.argv.includes('--people')) walks();
else {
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
}
