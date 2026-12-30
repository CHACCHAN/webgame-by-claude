// The complete shared source data of the city. The check covers the
// packed survey, the paths and the street data used when placing shrubs.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeSheet, PROP, TREE, type CityIndex } from '../../src/game/city/format';
import { hash } from '../../src/game/city/mesh';
import { decodeParks, withParks } from '../../src/game/city/parks';
import { withStations } from '../../src/game/city/stations';

export const PACK = 'public/city/shinjuku';
export const cityIndex: CityIndex & { stamp: string } = JSON.parse(readFileSync(PACK + '/index.json', 'utf8'));
export const readCity = (name: string) => new Uint8Array(gunzipSync(readFileSync(PACK + '/' + name + '.bin')));
const parks = cityIndex.parks ? decodeParks(readCity('parks')) : null;
export const citySheet = (name: string) => withStations(withParks(decodeSheet(readCity(name)), parks));

export function surveyHash() {
  const hash = createHash('sha256');
  for (const file of ['index.json', 'roads.bin', 'tops.bin', ...(cityIndex.parks ? ['parks.bin'] : []),
    ...cityIndex.sheets.map(id => id + '.bin')]) hash.update(file).update(readFileSync(PACK + '/' + file));
  return hash.digest('hex');
}

// A bank's centre stands on a jittered metre grid. Park shrubs have
// their own staggered grid. Hedges and planted trees must not count.
export function plantSite(things: Float32Array, q: number, ox: number, oz: number) {
  if (things[q] !== PROP.tree || things[q + 5] !== TREE.shrub * 8 + 3) return;
  const x = things[q + 1], z = things[q + 3], X = x + ox, Z = z + oz;
  const spin = (i: number, j: number, seed: number) => Math.fround(hash(i, j, seed) * 2 * Math.PI) === things[q + 4];
  if (spin(Math.floor(X), Math.floor(Z), 66)) return { x, z, park: false };
  const j = Math.round(Z / 1.32);
  if (spin(Math.round(X / 1.32 - (j & 1) / 2), j, 88)) return { x, z, park: true };
}
