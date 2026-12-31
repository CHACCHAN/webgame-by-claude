// Compare one-sheet reads and near tile builds in a single process.
// Copy this file and plant-survey.ts next to the original src tree. See docs/realism/plant-footprints.md.
//   bun --smol tools/city/plant-load.ts <before/tools/city/plant-load.ts> [sheet ...]
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildNear } from '../../src/game/city/build';
import { decodeRoads, decodeTops } from '../../src/game/city/format';
import { landmarksOf } from '../../src/game/city/landmarks';
import { boardsOf } from '../../src/game/city/signs';
import { lifeOf } from '../../src/game/city/towns';
import { cityIndex, citySheet, PACK, readCity } from './plant-survey';

const boards = { ...boardsOf(cityIndex), marks: landmarksOf(PACK) };
const tops = decodeTops(readCity('tops')), roads = decodeRoads(readCity('roads'));
const towns = cityIndex.towns.map(t => lifeOf(t.name));
const life = (i: number) => towns[i] ?? .3;

export function time(key: string) {
  const start = performance.now(), sheet = citySheet(key), ready = performance.now();
  let tiles = 0, items = 0, little = 0;
  for (const [k,t] of sheet.tiles.entries()) if (t) {
    const n = buildNear(sheet, k, life, { tops, key: [-.5, .45, .6], depths: false, finer: true },
      boards, true, true, true, { roads })!;
    items += n.things.byteLength;
    little += n.little.index.length / 3;
    tiles++;
  }
  return { key, tiles, items, little, read: ready - start, total: performance.now() - start };
}

// Both functions have to run with their own unpacker. With a shared
// sheet, the WeakMaps of one revision miss the other's arcade plan.
if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [file, ...which] = process.argv.slice(2);
  if (!file) throw Error('Pass the earlier plant-load.ts as the first argument');
  const old: typeof time = (await import(pathToFileURL(resolve(file)).href)).time;
  const keys = which.length ? which : ['-2_1', '-2_2', '-3_1', '-4_2', '1_-3', '1_3'];
  old(keys[0]), time(keys[0]);
  const sum = [0, 1].map(() => ({ read: 0, total: 0, tiles: 0 }));
  for (const key of keys) {
    for (const side of [0, 1, 1, 0]) {
      const row = (side ? time : old)(key);
      sum[side].read += row.read;
      sum[side].total += row.total;
      sum[side].tiles += row.tiles;
      console.log(side ? 'after' : 'before', JSON.stringify(row));
    }
  }
  console.log('sum', JSON.stringify(sum));
}
