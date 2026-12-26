// What the free mode's tiles weigh and how long a worker makes one, without a browser.
//   npx tsx tools/city/weigh.ts [x,z …] [--pack=<dir>] [--ultra]
// Per place the 5 × 5 tiles round it: milliseconds a tile (the median, the worst), and per part of it kB and thousands
// of triangles (means). `--ultra`: with what the best quality asks for (the finer light, the houses' relief, the photographed ground).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { buildNear, type NearTile } from '../../src/game/city/build';
import { PER, TILE, decodeRoads, decodeSheet, decodeTops, type Sheet } from '../../src/game/city/format';
import type { Buffers } from '../../src/game/city/mesh';
import { lifeOf } from '../../src/game/city/towns';

const args = process.argv.slice(2), PACK = args.find((a) => a.startsWith('--pack='))?.slice(7) ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public/city/shinjuku');
const places = args.filter((a) => /^-?\d/.test(a)).map((a) => a.split(',').map(Number));
if (!places.length) places.push([-600, 660], [870, 0], [-1750, -880], [-1630, 1150]);
const read = (name: string) => new Uint8Array(gunzipSync(readFileSync(path.join(PACK, name))));
const towns = (JSON.parse(readFileSync(path.join(PACK, 'index.json'), 'utf8')) as { towns: { name: string }[] }).towns.map((t) => lifeOf(t.name)), tops = decodeTops(read('tops.bin')), ultra = args.includes('--ultra'), roads = ultra ? decodeRoads(read('roads.bin')) : null, sheets = new Map<string, Sheet>();
const bytes = (b: Buffers) => Object.values(b.attributes).reduce((s, a) => s + a.array.byteLength, b.index.byteLength);
const PARTS = ['ground', 'walls', 'solids', 'tall', 'little', 'wires'] as const;
console.log(`${'place'.padEnd(14)} tiles  median ms  worst   ${PARTS.map((p) => p.padEnd(16)).join('')}rest kB   all kB`);
for (const [x, z] of places) {
  const ms: number[] = [], kb = PARTS.map(() => 0), tri = PARTS.map(() => 0);
  let n = 0, rest = 0;
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    const I = Math.floor(x / TILE) + i, J = Math.floor(z / TILE) + j, si = Math.floor(I / PER), sj = Math.floor(J / PER), name = `${si}_${sj}`;
    let s = sheets.get(name);
    if (!s) {
      try {
        sheets.set(name, (s = decodeSheet(read(`${name}.bin`))));
      } catch {
        continue;
      }
    }
    const t0 = performance.now(), t: NearTile | null = buildNear(s, (J - sj * PER) * PER + (I - si * PER), (town) => towns[town] ?? 0.3, { tops, key: [-0.5, 0.45, 0.6], depths: true, finer: ultra }, undefined, undefined, undefined, ultra, ultra ? { roads } : undefined);
    if (!t) continue;
    ms.push(performance.now() - t0), n++;
    PARTS.forEach((p, k) => ((kb[k] += bytes(t[p]) / 1024), (tri[k] += t[p].index.length / 3000)));
    rest += (t.stops.byteLength + t.kinds.byteLength + t.raise.byteLength + t.lamps.byteLength + t.posts.byteLength + t.things.byteLength + t.sights.byteLength + (t.depths?.byteLength ?? 0) + Object.values(t.light).reduce((q, a) => q + a.byteLength, 0)) / 1024;
  }
  ms.sort((a, b) => a - b);
  console.log(`${`${x},${z}`.padEnd(14)} ${String(n).padStart(5)}  ${ms[n >> 1].toFixed(0).padStart(9)}  ${ms[n - 1].toFixed(0).padStart(5)}   ${PARTS.map((_, k) => `${(kb[k] / n).toFixed(0)} (${(tri[k] / n).toFixed(1)}k)`.padEnd(16)).join('')}${(rest / n).toFixed(0).padStart(7)}  ${((kb.reduce((a, b) => a + b, 0) + rest) / n).toFixed(0).padStart(7)}`);
}
