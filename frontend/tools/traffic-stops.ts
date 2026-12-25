/**
 * The town's bus stops for its timetable (`city/traffic/busStops.json`): the poles that stand in the packed town
 * (`PROP.busStop`), as places. The worker that drives the traffic must know all of the ward's at once, and they lie
 * scattered over the pack's sheets. Run it after a new pack:
 *   npx tsx tools/traffic-stops.ts
 * A pole that has moved a little or is gone does no harm: a stop is looked for beside the lanes there are (`paths.ts`).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { PER, PROP, SHEET, TILE, decodeSheet, type CityIndex } from '../src/game/city/format';

const pack = new URL('../public/city/shinjuku/', import.meta.url).pathname, out = new URL('../src/game/city/traffic/busStops.json', import.meta.url).pathname;
const index = JSON.parse(readFileSync(`${pack}index.json`, 'utf8')) as CityIndex, at: [number, number][] = [];
for (const name of index.sheets) {
  const s = decodeSheet(gunzipSync(readFileSync(`${pack}${name}.bin`)));
  s.tiles.forEach((t, k) => t?.props.forEach((q) => {
    if (q.t === PROP.busStop) at.push([Math.round(10 * (s.i * SHEET + (k % PER) * TILE) + q.x / 10), Math.round(10 * (s.j * SHEET + Math.floor(k / PER) * TILE) + q.z / 10)]);
  }));
}
at.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
writeFileSync(out, `${JSON.stringify(at.flat())}\n`);
console.log(`${at.length} bus stops`);
