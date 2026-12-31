// bun tools/city/yasukuni-check.ts [before.json] > after.json
// From frontend. Run on the same pack, on both sides of the edit.
import { deepStrictEqual } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildNear } from '../../src/game/city/build';
import { decodeRoads, decodeSheet, type CityIndex } from '../../src/game/city/format';
import { landmarksOf } from '../../src/game/city/landmarks';
import { asked } from '../../src/game/city/shops';
import { boardsOf } from '../../src/game/city/signs';
import { withStations } from '../../src/game/city/stations';
import { LAMP } from '../../src/game/city/street';
import { lifeOf } from '../../src/game/city/towns';

const base = 'public/city/shinjuku';
const index: CityIndex = JSON.parse(readFileSync(base + '/index.json', 'utf8'));
const read = (file: string) => gunzipSync(readFileSync(base + '/' + file + '.bin'));
const sheet = withStations(decodeSheet(read('-2_1'))), roads = decodeRoads(read('roads'));
const life = index.towns.map((t) => lifeOf(t.name));
const boards = { ...boardsOf(index), marks: landmarksOf(base) };
interface Report {
  k: number; finer: boolean; triangles: number; bytes: number; stops: number; buildings: number;
  fixed: string; lamps: string; meshes: { name: string; triangles: number; bytes: number; digest: string }[];
}
const results: Report[] = [];
// 4 to the west, 13 at the east station entrance. Both must be unchanged.
for (const k of [4, 5, 6, 13]) for (const finer of [false, true]) {
  const source = sheet.tiles[k]!;
  const names: number[][] = [];
  asked.by = (x, z, kind) => names.push([x, z, kind]);
  const tile = buildNear(sheet, k, (i) => life[i] ?? 0.28,
    { tops: null, key: [0, 1, 0], depths: false, finer }, boards, true, true, finer, finer ? { roads } : undefined)!;
  asked.by = null;
  const stable = createHash('sha256').update(JSON.stringify(names));
  for (const key of ['kinds', 'raise', 'stops', 'posts', 'feet', 'things', 'gates', 'towns', 'nearness', 'loose'] as const) {
    const stream = tile[key];
    if (stream) stable.update(key).update(stream);
  }
  stable.update(JSON.stringify([tile.solid, tile.points, tile.floors, tile.roofs]));
  // Buildings can contribute light. Check the location of each lamp
  // separately from its photometry.
  for (let n = 0; n < tile.lamps.length; n += LAMP) stable.update(tile.lamps.subarray(n, n + 3));
  const meshes = (['ground', 'walls', 'solids', 'tall', 'little', 'wires'] as const).map((name) => {
    const mesh = tile[name], hash = createHash('sha256').update(mesh.index);
    if (mesh.drawIndex) hash.update(mesh.drawIndex);
    let bytes = mesh.index.byteLength;
    for (const attr of Object.keys(mesh.attributes).sort()) {
      const array = mesh.attributes[attr].array;
      hash.update(attr).update(array);
      bytes += array.byteLength;
    }
    const digest = hash.digest('hex');
    if (name === 'ground' || k === 4 || k === 13) stable.update(digest);
    return { name, bytes, triangles: (mesh.drawIndex ?? mesh.index).length / 3, digest };
  });
  if (tile.fronts && (k === 4 || k === 13)) stable.update(tile.fronts);
  const triangles = meshes.reduce((sum, m) => sum + m.triangles, 0);
  const bytes = meshes.reduce((sum, m) => sum + m.bytes, 0);
  results.push({ k, finer, triangles, bytes, stops: tile.stops.length / 6, buildings: source.buildings.length,
    fixed: stable.digest('hex'), lamps: createHash('sha256').update(tile.lamps).digest('hex'), meshes });
}
console.log(JSON.stringify(results, null, 2));
if (process.argv[2]) {
  const before: typeof results = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  for (const [i, { k, finer, fixed, lamps }] of results.entries()) {
    const ref = before[i];
    deepStrictEqual({ k, finer, fixed, lamps }, { k: ref.k, finer: ref.finer, fixed: ref.fixed, lamps: ref.lamps });
  }
}
