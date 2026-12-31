// bun tools/city/south-check.ts [before.json] > after.json
// Same downloaded sheet, same instruments on both checkouts. Inspect the
// near meshes and compare the wheel, pavement and lamp inputs byte for byte.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { deepStrictEqual } from 'node:assert';
import { buildNear } from '../../src/game/city/build';
import { decodeRoads, decodeSheet, type CityIndex } from '../../src/game/city/format';
import { wallTops } from '../../src/game/city/houses';
import { withStations } from '../../src/game/city/stations';
import { boardsOf } from '../../src/game/city/signs';
import { landmarksOf } from '../../src/game/city/landmarks';
import { lifeOf } from '../../src/game/city/towns';
import { edgeOf } from '../../src/game/city/bridges';

const dir = 'public/city/shinjuku';
const index: CityIndex = JSON.parse(readFileSync(dir + '/index.json', 'utf8'));
const read = (name: string) => gunzipSync(readFileSync(dir + '/' + name + '.bin'));
const life = index.towns.map((t) => lifeOf(t.name)), boards = { ...boardsOf(index), marks: landmarksOf(dir) };
const sheet = withStations(decodeSheet(read('-2_2'))), roads = decodeRoads(read('roads'));
// The east entrance shares the drawn strokes. Tiles 4 and 6 see
// the same bridge, outside the two matching white edge lines. Check
// all six render batches, including decorative marks, on these controls.
const east = withStations(decodeSheet(read('-2_1')));
const components = ['ground', 'walls', 'solids', 'tall', 'little', 'wires'] as const;
function controlSignature(zone: typeof sheet, k: number, finer: boolean) {
  const tile = buildNear(zone, k, (i) => life[i] ?? 0.28,
    { tops: null, key: [0, 1, 0], depths: false, finer }, boards, true, true, finer, finer ? { roads } : undefined)!;
  const hash = createHash('sha256');
  for (const key of components) {
    const mesh = tile[key];
    hash.update(key).update(mesh.index);
    if (mesh.drawIndex) hash.update(mesh.drawIndex);
    for (const a of Object.keys(mesh.attributes).sort()) hash.update(a).update(mesh.attributes[a].array);
  }
  if (tile.fronts) hash.update(tile.fronts);
  return hash.digest('hex');
}

interface Inputs { k: number; finer: boolean; signature: string; controls: Record<string, string> }
const records = [];
for (const [k, building, wall] of [[1, 1, 2], [5, 0, 4]]) {
  const source = sheet.tiles[k]!, b = source.buildings[building], P = b.ring.map((v) => v / 100);
  const len = b.walls.map((_, j) =>
    Math.hypot(P[2 * j] - P[(2 * j + 2) % P.length], P[2 * j + 1] - P[(2 * j + 3) % P.length]));
  const top = wallTops(b, P, len, b.base / 10, (b.base + b.height) / 10)[wall];
  for (const finer of [false, true]) {
    const tile = buildNear(sheet, k, (i) => life[i] ?? 0.28,
      { tops: null, key: [0, 1, 0], depths: false, finer }, boards, true, true, finer, { roads })!;
    const safe = ['kinds', 'raise', 'stops', 'lamps', 'posts', 'feet', 'gates', 'things', 'nearness', 'loose'] as const;
    const hash = createHash('sha256');
    for (const name of safe) {
      hash.update(name);
      const v = tile[name];
      if (v) hash.update(v);
    }
    // The first points and last indices belong to the driving surface.
    // Decorative paint is cut out of it and may add more vertices.
    hash.update(tile.ground.attributes.position.array.subarray(0, tile.points * 3));
    hash.update(tile.ground.index.subarray(tile.ground.index.length - tile.solid));
    hash.update(JSON.stringify([tile.points, tile.solid, tile.floors, tile.roofs]));
    const meshes = components.map((name) => {
      const p = tile[name], triangles = (p.drawIndex ?? p.index).length / 3;
      const bytes = p.index.byteLength + Object.values(p.attributes).reduce((n, a) => n + a.array.byteLength, 0);
      return { name, triangles, bytes };
    });
    const controls: Record<string, string> = k === 1
      ? { east: controlSignature(east, 13, finer) }
      : { westApproach: controlSignature(sheet, 4, finer), eastApproach: controlSignature(sheet, 6, finer) };
    records.push({
      k, finer, roof: +top.toFixed(2), length: +len[wall].toFixed(2), edge: edgeOf(source.parts, 38),
      stops: tile.stops.length / 6, signature: hash.digest('hex'), controls, meshes,
      bytes: meshes.reduce((n, a) => n + a.bytes, 0), triangles: meshes.reduce((n, a) => n + a.triangles, 0),
    });
  }
}
console.log(JSON.stringify(records, null, 2));
const file = process.argv[2];
if (file) {
  const before = JSON.parse(readFileSync(file, 'utf8')) as Inputs[];
  const inputs = (r: Inputs) => [r.k, r.finer, r.signature, r.controls];
  deepStrictEqual(records.map(inputs), before.map(inputs));
}
