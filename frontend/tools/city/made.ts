// The town's tiles as its workers build them, for tools that run without a browser.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { buildNear, type NearTile } from '../../src/game/city/build';
import { PER, decodeSheet, decodeTops, type Sheet } from '../../src/game/city/format';
import { lifeOf } from '../../src/game/city/towns';

const PACK = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public/city/shinjuku');
const read = (name: string) => new Uint8Array(gunzipSync(readFileSync(path.join(PACK, name))));

/** the tile I, J (128 m each, from the town's origin), with what the finer light needs; `key`: the way to the sun or the moon */
export function tilesOf(key: readonly number[]) {
  const towns = (JSON.parse(readFileSync(path.join(PACK, 'index.json'), 'utf8')) as { towns: { name: string }[] }).towns.map((t) => lifeOf(t.name)), tops = decodeTops(read('tops.bin'));
  const sheets = new Map<string, Sheet | null>(), tiles = new Map<string, NearTile | null>();
  return (I: number, J: number): NearTile | null => {
    const name = `${I},${J}`;
    if (tiles.has(name)) return tiles.get(name)!;
    const si = Math.floor(I / PER), sj = Math.floor(J / PER), sheet = `${si}_${sj}`;
    if (!sheets.has(sheet)) {
      try {
        sheets.set(sheet, decodeSheet(read(`${sheet}.bin`)));
      } catch {
        sheets.set(sheet, null);
      }
    }
    const s = sheets.get(sheet), t = s ? buildNear(s, (J - sj * PER) * PER + (I - si * PER), (town) => towns[town] ?? 0.3, { tops, key, depths: false, finer: true }) : null;
    tiles.set(name, t);
    return t;
  };
}
