// From frontend/ run bun tools/city/kita-garden-fit.ts [--residuals] [--centres=file.json].
// Project the actual board faces in the street tile. Only readings from
// C05, at its original 2000 × 1500, are used. See docs/realism/kita.md.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildNear, RASTER } from '../../src/game/city/build';
import { decodeRoads, decodeSheet, decodeTops, KIND, type CityIndex } from '../../src/game/city/format';
import { FRONT } from '../../src/game/city/fronts';
import { tileOf } from '../../src/game/city/ground';
import { Solids } from '../../src/game/city/mesh';
import { decodeParks, withParks } from '../../src/game/city/parks';
import { boardsOf, SECOND } from '../../src/game/city/signs';
import { withStations } from '../../src/game/city/stations';
import { lifeOf } from '../../src/game/city/towns';
import { weeds } from '../../src/game/city/weeds';
import { projectC05 } from './kita-camera';

// Horizontal extent of each light heading, y at its top and bottom.
// Only four bottom edges of the lower labels clear the parked objects.
const heading = [[120, 143, 1121, 1134], [149, 170, 1121, 1134], [176, 198, 1122, 1134],
  [203, 224, 1122, 1134], [230, 252, 1122, 1134], [257, 280, 1122, 1134]];
const lower = [1154, 1161, 1164, 1160];
const file = process.argv.find(v => v.startsWith('--centres='))?.slice('--centres='.length);
const root = new URL('../../public/city/shinjuku/', import.meta.url);
const read = (key: string) => gunzipSync(readFileSync(new URL(key + '.bin', root)));
const index: CityIndex = JSON.parse(readFileSync(new URL('index.json', root), 'utf8'));
const s = withStations(withParks(decodeSheet(read('-3_1')), index.parks ? decodeParks(read('parks')) : null));
const { h, tile } = tileOf(s, 9);
const towns = index.towns.map(v => lifeOf(v.name)), life = (i: number) => towns[i] ?? .3;
const alive = tile!.buildings.reduce((n, b) => n + life(b.town), 0) / tile!.buildings.length;
const report = (label: string, values: number[]) => {
  const rms = Math.sqrt(values.reduce((n, x) => n + x * x, 0) / values.length);
  const max = Math.max(...values.map(Math.abs));
  console.log(label, values.length, 'RMS', rms.toFixed(2), 'max', max.toFixed(2), 'px');
  if (process.argv.includes('--residuals')) console.log(values.map(x => x.toFixed(2)).join(' '));
  if (!Number.isFinite(rms) || max > 3) process.exitCode = 1;
};

for (const planted of [false, true]) {
  const t = buildNear(s, 9, life, { tops: decodeTops(read('tops')), key: [-.5, .45, .6], depths: true, finer: true },
    boardsOf(index), planted, undefined, true, { roads: decodeRoads(read('roads')) })!;
  const { face, position, wall } = t.walls.attributes;
  const centres = new Map<number, number[]>();
  const rows = new Map<number, number[][]>();
  for (let i = 0; i < position.array.length / 3; i++) {
    const x = position.array[i * 3], y = position.array[i * 3 + 1], z = position.array[i * 3 + 2];
    if (x < 26 || x > 29 || z < 38 || z > 43 || y < 39 || y > 40.7 || face.array[4 * i] !== FRONT.board ||
        Math.floor(wall.array[4 * i]) !== SECOND) continue;
    const key = face.array[4 * i + 1];
    const points = rows.get(key) ?? [];
    const centre = centres.get(key) ?? [0, 0, 0];
    centre[0] += (x - 1408) / 4;
    centre[1] += y / 4;
    centre[2] += (z + 768) / 4;
    centres.set(key, centre);
    points.push(projectC05([x - 1408, y, z + 768])!);
    rows.set(key, points);
  }
  console.log(planted ? 'planted' : 'plain', rows.size, 'plates');
  if (rows.size !== 20 || [...rows.values()].some(p => p.length !== 4)) throw Error('Expected one front per plate');
  if (planted && file) writeFileSync(file, JSON.stringify([...centres.values()]));
  report('headings', heading.flatMap(([l, r, a, b], i) => {
    const [p, q, u, v] = rows.get(17 * i)!;
    return [v[0] - l, u[0] - r, .5 * (u[1] + v[1]) - a, .5 * (p[1] + q[1]) - b];
  }));
  report('lower edge', lower.map((y, i) => {
    const [p, q] = rows.get(17 * i + (i ? 3 : 2))!;
    return .5 * (p[1] + q[1]) - y;
  }));

  // Isolate the places where lifting a post to board height can allow
  // grass. Keep the post order because the seed depends on that order.
  const posts = Array.from(t.posts), feet = Array.from(t.feet);
  let count = 0;
  for (let i = 0; i < posts.length; i += 4) {
    if (Math.hypot(posts[i] - 27.6, posts[i + 1] - 40.3) > 2.25 || posts[i + 3] < 1) posts[i + 3] = 0;
    else count++;
  }
  if (count !== 3) throw Error('Expected three raised post tops');
  const out = new Solids();
  const cell = (x: number, z: number) => Math.floor(z / 50) * RASTER + Math.floor(x / 50);
  const kindAt = (x: number, z: number) => t.kinds[cell(x, z)] & 127;
  const n = weeds({ houses: tile!.buildings, posts, feet, stops: [], corner: [-1408, 768], alive, kindAt,
    y: (x, z) => (h.at(x * 100, z * 100) + t.raise[cell(x * 100, z * 100)]) / 100 }, out);
  let outside = 0;
  const p = out.pos.out;
  for (let i = 0; i < p.length; i += 3) {
    const k = kindAt(p[i] * 100, p[i + 2] * 100);
    if (k === KIND.road || k === KIND.pavement) outside++;
  }
  console.log(n, n === 1 ? 'tuft,' : 'tufts,', out.count, 'vertices,', outside, 'over the road or pavement');
  if (outside) process.exitCode = 1;
}
