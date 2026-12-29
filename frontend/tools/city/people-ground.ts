// Check the pedestrian ground before houses and obstacles are put on it.
//   bun tools/city/people-ground.ts           # all of Shinjuku
//   bun tools/city/people-ground.ts -8_5 -7_5
// File order must not affect the painted cells. Also compare the source
// triangles, and separately the near mesh with kerb adjustments. The latter
// is a measurement, not an invariant (edges are intentionally moved).
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { RASTER, rasterOf } from '../../src/game/city/build';
import { PER, TILE, decodeSheet, type CityIndex } from '../../src/game/city/format';
import { tileOf, triangulate } from '../../src/game/city/ground';
import { letDown } from '../../src/game/city/kerbDrops';
import { straightened } from '../../src/game/city/kerbLines';
import { omePavement } from '../../src/game/city/omePlan';
import { CELL, Ground } from '../../src/game/city/people/ground';
import { withStations } from '../../src/game/city/stations';

const pack = new URL('../../public/city/shinjuku/', import.meta.url).pathname;
const index = JSON.parse(readFileSync(pack + 'index.json', 'utf8')) as CityIndex;
const targets = new Set(process.argv.slice(2)), missing = new Set(targets);
if (RASTER !== TILE / CELL) throw Error('Different cell sizes');
const cells = RASTER * RASTER, a = new Uint8Array(cells), b = new Uint8Array(cells);
let tiles = 0, order = 0, survey = 0, near = 0;
for (const name of index.sheets) {
  const [i, j] = name.split('_').map(Number);
  const keys = Array.from({ length: PER * PER }, (_, k) => (i * PER + k % PER) + '_' + (j * PER + Math.floor(k / PER)));
  if (targets.size && !keys.some(k => targets.has(k))) continue;
  const s = withStations(decodeSheet(gunzipSync(readFileSync(pack + name + '.bin'))));
  for (const [k, key] of keys.entries()) {
    if (targets.size && !targets.has(key)) continue;
    const { tile, h } = tileOf(s, k);
    if (!tile) continue;
    const [x, z] = key.split('_').map(Number);
    const t = omePavement(tile, x * TILE, z * TILE);
    Ground.paint(t, a, RASTER);
    Ground.paint({ ...t, borders: t.borders.slice().reverse() }, b, RASTER);
    const raw = rasterOf(triangulate(t, h), h).kinds;
    const drawn = { ...t, borders: straightened(t.borders) };
    const built = rasterOf(triangulate(drawn, h, letDown(drawn)), h).kinds;
    let changed = 0, different = 0, adjusted = 0;
    for (let q = 0; q < cells; q++) {
      if (a[q] !== b[q]) changed++;
      if (a[q] !== (raw[q] & 127)) different++;
      if (a[q] !== (built[q] & 127)) adjusted++;
    }
    if (targets.size || changed) console.log(key, { changed, different, adjusted });
    missing.delete(key);
    order += changed;
    survey += different;
    near += adjusted;
    tiles++;
  }
}
console.log({ tiles, cells: tiles * cells, reversedBorders: order, surveyDifference: survey, nearDifference: near });
if (!tiles || order || missing.size) throw Error('No data, order-dependent floor or unknown tiles ' + [...missing].join(', '));
