// From frontend, in the CPU gate:
//   bun --smol tools/city/plant-edges.ts [--write]
// Run after repacking the survey or changing the rules for vegetation.
// The worker knows every outline on its own sheet but no neighbouring
// sheets. Keep only the outside rings that affect actual shrub sites.
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { buildNear } from '../../src/game/city/build';
import { PER, TILE } from '../../src/game/city/format';
import { landmarksOf } from '../../src/game/city/landmarks';
import { plantFootprints } from '../../src/game/city/plantFootprints';
import { THING } from '../../src/game/city/planting';
import { boardsOf } from '../../src/game/city/signs';
import { lifeOf } from '../../src/game/city/towns';
import { cityIndex, citySheet, PACK, plantSite, surveyHash } from './plant-survey';

const target = 'src/game/city/plantEdges.json', side = TILE * 100;
const boards = { ...boardsOf(cityIndex), marks: landmarksOf(PACK) };
const towns = cityIndex.towns.map(t => lifeOf(t.name));
const life = (town: number) => towns[town] ?? .3;

type Wing = { id: string; ring: number[] };
const outside = new Map<string, Wing[]>();
let buildings = 0, over = 0, crossing = 0;
for (const key of cityIndex.sheets) {
  const sheet = citySheet(key);
  for (const [k, t] of sheet.tiles.entries()) if (t) {
    const I = sheet.i * PER + k % PER, J = sheet.j * PER + Math.floor(k / PER);
    for (const [q, b] of t.buildings.entries()) {
      buildings++;
      if (b.build === 3) { over++; continue; }
      let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
      for (let i = 0; i < b.ring.length; i += 2) {
        const x = b.ring[i], z = b.ring[i + 1];
        left = Math.min(left, x), right = Math.max(right, x);
        top = Math.min(top, z), bottom = Math.max(bottom, z);
      }
      let crosses = false;
      for (let j = Math.floor(top / side); j <= Math.floor((bottom - 1) / side); j++) {
        for (let i = Math.floor(left / side); i <= Math.floor((right - 1) / side); i++) {
          const si = Math.floor((I + i) / PER), sj = Math.floor((J + j) / PER);
          if (si === sheet.i && sj === sheet.j) continue;
          crosses = true;
          const tile = (J + j - sj * PER) * PER + I + i - si * PER;
          const id = si + '_' + sj + '/' + tile;
          if (!outside.has(id)) outside.set(id, []);
          outside.get(id)!.push({ id: key + '/' + k + '/' + q, ring: b.ring.map((v, n) => v - side * (n & 1 ? j : i)) });
        }
      }
      if (crosses) crossing++;
    }
  }
}

const use = new Set<string>(), tiles: Record<string, number[][]> = {};
let reads = 0, kept = 0, tested = 0, peak = 0;
for (const key of cityIndex.sheets) {
  const sheet = citySheet(key);
  for (const [k, t] of sheet.tiles.entries()) if (t) {
    const name = key + '/' + k, candidates = outside.get(name);
    if (!candidates) continue;
    reads++;
    const ox = (sheet.i * PER + k % PER) * TILE, oz = (sheet.j * PER + Math.floor(k / PER)) * TILE;
    // Empty edge list, so an earlier bake cannot hide its own inputs.
    // Let the bank grow on the small mounds. Leave out loose props and
    // shop exclusions here to cover the less restrictive quality too.
    const data = buildNear(sheet, k, life, { tops: null, key: [0, 1, 0], depths: false, finer: false },
      boards, true, false, false, { roads: null }, [])!;
    const points: { x: number; z: number; park: boolean }[] = [];
    for (let q = 0; q < data.things.length; q += THING) {
      const p = plantSite(data.things, q, ox, oz);
      if (p) points.push(p);
    }
    for (const { id, ring } of candidates) {
      tested++;
      const inside = plantFootprints([{ build: 2, ring }]);
      if (!points.some(({ x, z, park }) => {
        if (inside(x, z)) return true;
        const n = park ? 8 : 4, r = park ? .42 * 1.6 : .42;
        for (let i = 0; i < n; i++) {
          const a = i * 2 * Math.PI / n;
          if (inside(x + r * Math.cos(a), z + r * Math.sin(a))) return true;
        }
        return false;
      })) continue;
      (tiles[name] ??= []).push(ring), use.add(id), kept++;
    }
  }
  peak = Math.max(peak, Math.round(process.memoryUsage.rss() / 1048576));
  console.log('sheet', key, reads, tested, kept, peak);
}
const payload = {
  license: 'ODbL-1.0',
  credit: '出典：国土交通省 PLATEAU（https://www.mlit.go.jp/plateau/）・国土地理院 標高タイルを加工して作成 ／ © OpenStreetMap contributors',
  stamp: cityIndex.stamp, sha256: surveyHash(), tiles,
};
const text = JSON.stringify(payload) + '\n';
console.log({ buildings, over, crossing, reads, tested, kept, unique: use.size, tiles: Object.keys(tiles).length,
  bytes: Buffer.byteLength(text), gzip: gzipSync(text, { level: 9 }).byteLength, peakMiB: peak });
if (process.argv.includes('--write')) writeFileSync(target, text);
else if (readFileSync(target, 'utf8') !== text) throw Error('Regenerate the city plant edges with --write');
