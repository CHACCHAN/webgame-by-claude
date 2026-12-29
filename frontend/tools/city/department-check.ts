// bun tools/city/department-check.ts [before.json] > after.json
// Use the same copy of this tool on the two builds, in frontend.
import { deepStrictEqual, ok } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildFar, buildNear } from '../../src/game/city/build';
import { decodeRoads, decodeSheet, type CityIndex } from '../../src/game/city/format';
import { landmarksOf } from '../../src/game/city/landmarks';
import { asked } from '../../src/game/city/shops';
import { boardsOf } from '../../src/game/city/signs';
import { withStations } from '../../src/game/city/stations';
import { lifeOf } from '../../src/game/city/towns';

const base = 'public/city/shinjuku';
const index: CityIndex = JSON.parse(readFileSync(base + '/index.json', 'utf8'));
const read = (name: string) => gunzipSync(readFileSync(base + '/' + name + '.bin'));
const roads = decodeRoads(read('roads'));
const population = index.towns.map((t) => lifeOf(t.name));
const life = (i: number) => population[i] ?? .28;
const boards = { ...boardsOf(index), marks: landmarksOf(base) };
const hash = (data: NodeJS.ArrayBufferView | string) => createHash('sha256').update(data).digest('hex');
const rows = [];
for (const [name, k] of [['-1_1', 12], ['-1_1', 8], ['-2_1', 15], ['-1_2', 0]] as const) {
  const sheet = withStations(decodeSheet(read(name)));
  for (const finer of [false, true]) {
    const requests: number[][] = [];
    asked.by = (x, z, kind) => requests.push([x, z, kind]);
    const near = buildNear(sheet, k, life, { tops: null, key: [0, 1, 0], depths: false, finer },
      boards, true, true, finer, finer ? { roads } : undefined)!;
    asked.by = null;
    const fixed: Record<string, string> = {
      names: hash(JSON.stringify(requests)),
      decks: hash(JSON.stringify([near.solid, near.points, near.floors, near.roofs])),
    };
    for (const key of ['kinds', 'raise', 'stops', 'posts', 'feet', 'things', 'gates', 'towns',
      'nearness', 'loose', 'lamps'] as const) {
      const a = near[key];
      if (a) fixed[key] = hash(a);
    }
    const main = name === '-1_1' && k === 12;
    let triangles = 0, bytes = 0;
    for (const kind of ['ground', 'walls', 'solids', 'little', 'tall', 'wires'] as const) {
      const m = near[kind], idx = m.drawIndex ?? m.index;
      const check = createHash('sha256').update(m.index);
      if (idx !== m.index) check.update(idx);
      triangles += idx.length / 3;
      bytes += idx.byteLength;
      for (const att of Object.values(m.attributes)) {
        check.update(att.array);
        bytes += att.array.byteLength;
      }
      ok(m.attributes.position.array.every(Number.isFinite));
      if (kind === 'ground' || !main) fixed[kind] = check.digest('hex');
    }
    if (!main && near.fronts) fixed.fronts = hash(near.fronts);
    const far = main && !finer ? buildFar(sheet, life, true) : null;
    rows.push({ name, k, finer, fixed, triangles, bytes, fronts: near.fronts?.length, relief: near.relief?.length,
      distant: far && (far.solids.index.length + far.walls.index.length) / 3 });
  }
}
console.log(JSON.stringify(rows, null, 2));
if (process.argv[2]) {
  type Check = { name: string; k: number; finer: boolean; fixed: Record<string, string> };
  const before: Check[] = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const stable = ({ name, k, finer, fixed }: Check) => ({ name, k, finer, fixed });
  deepStrictEqual(rows.map(stable), before.map(stable));
}
