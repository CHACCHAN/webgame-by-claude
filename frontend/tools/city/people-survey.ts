// Offline counterpart of people.worker.ts. Keep raw ground intact until
// Ground applies local surveys. In particular, the station entrances and
// objects set by hand affect both the doors and the random order of trips.
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeRoads, decodeSheet, type CityIndex, type Sheet } from '../../src/game/city/format';
import { withStations } from '../../src/game/city/stations';
import { Places } from '../../src/game/city/people/places';
import { Cast } from '../../src/game/city/people/schedule';
import { LevelCrossings, levelCrossings } from '../../src/game/city/traffic/crossings';
import { railways } from '../../src/game/city/traffic/rails';
import { RELEASED } from '../../src/game/release';

const pack = new URL('../../public/city/shinjuku/', import.meta.url).pathname;

export function surveyPeople() {
  const sheets = new Map<string, Sheet | null>();
  const sheet = (i: number, j: number) => {
    const f = `${i}_${j}`;
    if (!sheets.has(f)) sheets.set(f, existsSync(`${pack}${f}.bin`) ? withStations(decodeSheet(gunzipSync(readFileSync(`${pack}${f}.bin`)))) : null);
    return sheets.get(f)!;
  };
  const roads = decodeRoads(gunzipSync(readFileSync(`${pack}roads.bin`))), index = JSON.parse(readFileSync(`${pack}index.json`, 'utf8')) as CityIndex;
  // (with the private line, at whose crossings they wait)
  const cast = new Cast(roads, new Places(index, roads), sheet, RELEASED.cityline ? new LevelCrossings(levelCrossings(roads, railways(index.tracks, index.lines))) : null);
  return { roads, sheet, cast };
}
