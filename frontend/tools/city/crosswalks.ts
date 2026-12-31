/**
 * The town's crossings with a light, for its traffic and its people (`city/people/crosswalks.json`, `shut.json`):
 * - crosswalks.json: where people walk over, and with which vehicles they have green. Whoever turns off at a signal lets
 *   them over first (`traffic/paths.ts`); the roads alone say where a crossing lies only where a stop line stands before it.
 * - shut.json: the few painted ones nobody uses, for the vehicles that go straight on under them have green with their
 *   people: big junctions whose halves have lights of their own, and pairs of junctions a few metres apart whose signals
 *   go round in different times. (In the street a second stop line and one clock for both see to that; the survey's roads
 *   have neither.)
 * Run it after a new pack, and after a change of how the lanes are woven (`traffic/paths.ts`) or the crossings are found
 * (`people/ways.ts`); it takes a minute:
 *   bun tools/city/crosswalks.ts
 * `people/crosswalks.test.ts` finds what is not up to date.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeRoads, decodeSheet, type CityIndex, type Sheet } from '../../src/game/city/format';
import { withStations } from '../../src/game/city/stations';
import { clashes, lit } from '../../src/game/city/people/testLights';

const pack = new URL('../../public/city/shinjuku/', import.meta.url).pathname, out = new URL('../../src/game/city/people/', import.meta.url).pathname;
const read = (f: string) => new Uint8Array(gunzipSync(readFileSync(pack + f))), index = JSON.parse(readFileSync(`${pack}index.json`, 'utf8')) as CityIndex, roads = decodeRoads(read('roads.bin')), sheets = new Map<string, Sheet | null>();
const sheet = (i: number, j: number) => {
  const n = `${i}_${j}`;
  if (!sheets.has(n)) sheets.set(n, index.sheets.includes(n) ? withStations(decodeSheet(read(`${n}.bin`))) : null);
  return sheets.get(n)!;
};
const all = lit(index.sheets, sheet, roads, []), flat = (n: number[]) => n.map((v) => Math.round(10 * v)), byPlace = (a: number[], b: number[]) => a[1] - b[1] || a[0] - b[0];
const walks = (of: typeof all) => of.flatMap((l) => l.parts.map((p) => [...flat([...p.a, ...p.b]), p.light])).sort(byPlace).flat();
const found = clashes(roads, all, walks(all)), shut = new Set(found.map((f) => f.part.of)), open = all.filter((l) => !shut.has(l));
writeFileSync(`${out}shut.json`, `${JSON.stringify([...shut].map((l) => flat([(l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2])).sort(byPlace).flat())}\n`);
writeFileSync(`${out}crosswalks.json`, `${JSON.stringify(walks(open))}\n`);
for (const f of found) console.log(`${f.part.a.map((v) => v.toFixed(0))} → ${f.part.b.map((v) => v.toFixed(0))}: people with ${f.part.light >> 1}/${f.part.light & 1}, straight on with ${f.light >> 1}/${f.light & 1}, both green ${(100 * f.share).toFixed(0)} % of the time`);
console.log(`${open.length} crossings with a light, ${shut.size} nobody uses; ${clashes(roads, open, walks(open), true).length} under which somebody turns off who does not wait (${clashes(roads, open, [], true).length} if nobody did)`);
