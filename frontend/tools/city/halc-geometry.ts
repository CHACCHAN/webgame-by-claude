// Count the built pieces directly. The browser statistics for an entire
// frame also include the moving objects, shadows and the streamed tiles.
// Use the same file against both trees (see docs/realism/halc-north.md).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildNear } from '../../src/game/city/build';
import { decodeSheet, KIND, type CityIndex } from '../../src/game/city/format';
import { tileOf } from '../../src/game/city/ground';
import { addBuilding, Walls, type HouseOut } from '../../src/game/city/houses';
import { landmarksOf } from '../../src/game/city/landmarks';
import { Solids } from '../../src/game/city/mesh';
import { boardsOf } from '../../src/game/city/signs';
import { withStations } from '../../src/game/city/stations';
import { AT, PUT } from '../../src/game/city/things/kinds';
import { lifeOf } from '../../src/game/city/towns';

const dir = 'public/city/shinjuku/';
const index = JSON.parse(readFileSync(dir + 'index.json', 'utf8')) as CityIndex;
const towns = index.towns.map(t => lifeOf(t.name)), boards = { ...boardsOf(index), marks: landmarksOf(dir) };
for (const east of [false, true]) {
  const key = east ? '-2_1' : '-3_1', k = east ? 8 : 11;
  const sheet = withStations(decodeSheet(gunzipSync(readFileSync(dir + key + '.bin'))));
  const { tile, h } = tileOf(sheet, k);
  // Compare the unmodified loose stream with the one restored by
  // --before in the walking test, including all positions and slopes.
  if (!east && process.argv.includes('--before')) tile!.buildings[14].roofs[3].ring[0]++;
  if (!east) for (const near of [false, true]) {
    const out: HouseOut = { walls: new Walls(), solids: new Solids(), low: new Solids(),
      stops: [], names: new Map(), glows: [], corner: [-1152, 768] };
    const land = { kind: () => KIND.lot, y: (x: number, z: number) => h.at(x * 100, z * 100) / 100 };
    addBuilding(out, tile!.buildings[14], h, .3, near ? land : null);
    console.log('building', near ? 'near' : 'far', ...[out.walls, out.solids, out.low].map(m => m.index.out.length / 3));
  }
  for (const finer of [false, true]) {
    const light = { tops: null, key: [0, 1, 0], depths: false, finer };
    const t = buildNear(sheet, k, n => towns[n] ?? .3, light, boards, true, true, true)!;
    const pieces = [t.ground, t.walls, t.solids, t.tall, t.little, t.wires];
    const triangles = pieces.map(m => (m.drawIndex ?? m.index).length / 3);
    const raw = (v: ArrayBufferView) => Buffer.from(v.buffer, v.byteOffset, v.byteLength);
    const bytes = pieces.flatMap(m => [m.index, ...Object.values(m.attributes).map(a => a.array)])
      .reduce((n, a) => n + a.byteLength, 0);
    console.log('tile', key, finer, ...triangles, 'bytes', bytes);
    const fixed = createHash('sha256');
    for (const a of [t.ground.attributes.position.array, t.ground.index, t.ground.drawIndex,
      t.kinds, t.raise, t.stops, t.posts, t.feet, t.lamps, t.gates, t.things]) if (a) fixed.update(raw(a));
    const list = t.loose!;
    console.log('loose', key, finer, createHash('sha256').update(raw(list)).digest('hex'));
    const identity: number[] = [];
    for (let i = 0; i < list.length; i += PUT)
      for (const v of [AT.kind, AT.look, AT.when, AT.share, AT.scale, AT.lift]) identity.push(list[i + v]);
    fixed.update(raw(Float32Array.from(identity)));
    console.log('fixed', key, finer, list.length / PUT, fixed.digest('hex'));
  }
}
