/**
 * Whose name is over which front of the town (`src/game/city/shopNames.json`): every tile is built once to hear which fronts ask for a name, then the names are given out
 * for the whole town at once (`giveNames.ts`), so that the same one does not come twice in one view. A worker that builds a tile knows nothing of the next one.
 *
 * Run it after a new pack and after a change of what decides which shops there are (`shops.ts` `streetFront` / `shop`, `stations.ts` `LANES`, the lists in `signs.ts`):
 *   npx tsx tools/city/shop-names.ts            (one core, some six minutes)
 * `shopNames.test.ts` finds what is not up to date: an old list still gives every front a name of its trade, only not so well spread.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildNear } from '../../src/game/city/build';
import { PER, SHEET, TILE, decodeSheet, type CityIndex } from '../../src/game/city/format';
import { giveNames, written, type Asked } from '../../src/game/city/giveNames';
import { asked } from '../../src/game/city/shops';
import { withStations } from '../../src/game/city/stations';
import { lifeOf } from '../../src/game/city/towns';

const pack = new URL('../../public/city/shinjuku/', import.meta.url).pathname, index = JSON.parse(readFileSync(`${pack}index.json`, 'utf8')) as CityIndex;
const life = index.towns.map((t) => lifeOf(t.name)), fronts: Asked[] = [], tiles: { name: string; from: number; to: number }[] = [];
asked.by = (x, z, kind) => fronts.push([x, z, kind]);
for (const n of index.sheets) {
  const s = withStations(decodeSheet(new Uint8Array(gunzipSync(readFileSync(`${pack}${n}.bin`))))), from = fronts.length;
  for (let k = 0; k < PER * PER; k++) {
    const at = fronts.length;
    buildNear(s, k, (t) => life[t] ?? 0.3, undefined, undefined, undefined, true);
    if (fronts.length > at) tiles.push({ name: `${Math.round((s.i * SHEET) / TILE) + (k % PER)}_${Math.round((s.j * SHEET) / TILE) + Math.floor(k / PER)}`, from: at, to: fronts.length });
  }
  console.log(n, fronts.length - from);
}
const codes = giveNames(fronts);
writeFileSync(new URL('../../src/game/city/shopNames.json', import.meta.url).pathname, `{\n${tiles.map((t) => `"${t.name}": "${written(codes.slice(t.from, t.to))}"`).join(',\n')}\n}\n`);
// ---- how often the same one comes twice
const near = (r: number, of: (c: number) => number) => { let n = 0; for (const [i, a] of fronts.entries()) if (fronts.some((b, j) => i !== j && a[2] === b[2] && of(codes[i]) === of(codes[j]) && Math.hypot(a[0] - b[0], a[1] - b[1]) < r)) n++; return `${((100 * n) / fronts.length).toFixed(1)} %`; };
console.log(`${fronts.length} fronts in ${tiles.length} tiles; the same name within 60 m: ${near(60, (c) => Math.floor(c / 12))}, in the same colours: ${near(60, (c) => c)}, within 100 m: ${near(100, (c) => c)}`);
