/**
 * The town's car parks (`src/game/city/carParks.json`): every row of bays the traffic's worker finds on the survey's tarred yards
 * (`traffic/parking.ts`), whose they are (one pays by the hour, or they are let by the month), and where the mast with the
 * price stands by the way in and the machine one pays at. `city/carParks.ts` builds them. That is a tenth of a second's work a
 * sheet, too much for the workers that build the tiles: so it is done here, once.
 *
 * Run it after a new pack and after a change of `traffic/parking.ts` (half a minute):
 *   npx tsx tools/city/car-parks.ts
 * `carParks.test.ts` finds what is not up to date.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeRoads, decodeSheet, type CityIndex } from '../../src/game/city/format';
import { findCarParks } from '../../src/game/city/findCarParks';

const pack = new URL('../../public/city/shinjuku/', import.meta.url).pathname, read = (f: string) => new Uint8Array(gunzipSync(readFileSync(pack + f)));
const index = JSON.parse(readFileSync(`${pack}index.json`, 'utf8')) as CityIndex, found = findCarParks(index, decodeRoads(read('roads.bin')), (n) => decodeSheet(read(`${n}.bin`)));
const line = (l: number[], by: number) => Array.from({ length: l.length / by }, (_, k) => l.slice(by * k, by * k + by).join()).join(',\n');
writeFileSync(new URL('../../src/game/city/carParks.json', import.meta.url).pathname, `{"rows": [\n${line(found.rows, 5)}\n],\n"masts": [\n${line(found.masts, 4)}\n],\n"desks": [\n${line(found.desks, 3)}\n]}\n`);
console.log(`${found.rows.length / 5} rows, ${found.masts.length / 4} masts, ${found.desks.length / 3} machines`);
