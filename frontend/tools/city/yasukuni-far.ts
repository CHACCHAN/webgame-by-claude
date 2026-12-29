// bun tools/city/yasukuni-far.ts [before.json] > after.json
// Far sheets carry no atlas. Check that lighting STUFF.board cannot
// switch on anything elsewhere, even on tiles of the same sheet.
import { deepStrictEqual, ok } from 'node:assert';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildFar } from '../../src/game/city/build';
import { decodeSheet, type CityIndex } from '../../src/game/city/format';
import { STUFF } from '../../src/game/city/mesh';
import { decodeParks, withParks } from '../../src/game/city/parks';
import { withStations } from '../../src/game/city/stations';
import { lifeOf } from '../../src/game/city/towns';

const base = 'public/city/shinjuku';
const index: CityIndex = JSON.parse(readFileSync(base + '/index.json', 'utf8'));
const read = (file: string) => gunzipSync(readFileSync(base + '/' + file));
const parks = decodeParks(read('parks.bin'));
const life = index.towns.map((t) => lifeOf(t.name));
const previous = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], 'utf8')) : null;
const counts: Record<string, number> = {};
const results = [];
const names = readdirSync(base).filter((s) => /^-?\d+_-?\d+\.bin$/.test(s)).sort();

for (const name of names) {
  const sheet = withStations(withParks(decodeSheet(read(name)), parks));
  const scene = buildFar(sheet, (i) => life[i] ?? .28, true);
  const stable = createHash('sha256').update(scene.things).update(scene.reds);
  const target = name === '-2_1.bin', a = scene.solids.attributes;
  for (let i = 0; i < a.look.array.length; i += 4) {
    if (a.look.array[i + 3] !== STUFF.board) continue;
    const id = name + '/' + a.tile.array[i];
    counts[id] = (counts[id] ?? 0) + 1;
  }
  // For the target sheet the vertex bases of the later tiles have
  // moved. Compare their geometry in draw order, independent of offsets.
  for (const [j, mesh] of [scene.ground, scene.walls, scene.solids].entries()) {
    const attributes = Object.values(mesh.attributes);
    if (target && j) {
      const list = mesh.index.filter((i) => {
        const k = mesh.attributes.tile.array[i * 4];
        return k !== 5 && k !== 6;
      });
      for (const { array, size } of attributes) {
        const values = new Float32Array(list.length * size);
        for (let n = 0; n < list.length; n++) for (let c = 0; c < size; c++) values[n * size + c] = array[list[n] * size + c];
        stable.update(values);
      }
    } else {
      stable.update(mesh.index);
      for (const attr of attributes) stable.update(attr.array);
    }
  }
  const triangles = (scene.walls.index.length + scene.solids.index.length) / 3;
  results.push({ name, triangles, stable: stable.digest('hex') });
  if (results.length % 20 === 0) console.error(results.length, '/', names.length);
}
console.log(JSON.stringify({ counts, results }, null, 2));
if (previous) {
  deepStrictEqual(previous.counts, {});
  deepStrictEqual(Object.keys(counts).sort(), ['-2_1.bin/5', '-2_1.bin/6']);
  ok(previous.results.length === names.length);
  for (const [i, { name, stable }] of results.entries()) {
    deepStrictEqual({ name, stable }, { name: previous.results[i].name, stable: previous.results[i].stable });
  }
}
