// Use the same tool on both builds. Compare CityPhysics' positions and
// triangles (leading points, trailing indices) independently of the overlay.
//   bun --smol tools/city/door-apron.ts > /path/to/old.json
//   bun --smol tools/city/door-apron.ts /path/to/old.json
// Also check the Naruko paint, allowing a difference only on -4_0/12:
//   bun --smol tools/city/door-apron.ts /path/to/old.json --crossings
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildNear } from '../../src/game/city/build';
import { decodeRoads, decodeTops } from '../../src/game/city/format';
import { landmarksOf } from '../../src/game/city/landmarks';
import { boardsOf } from '../../src/game/city/signs';
import { lifeOf } from '../../src/game/city/towns';
import { cityIndex, citySheet, PACK, readCity } from './plant-survey';

const roads = decodeRoads(readCity('roads')), tops = decodeTops(readCity('tops'));
const boards = { ...boardsOf(cityIndex), marks: landmarksOf(PACK) }, life = cityIndex.towns.map(t => lifeOf(t.name));
const digest = (...arrays: (Float32Array | Int8Array | Uint32Array | Uint16Array | Int16Array | Uint8Array | undefined)[]) => {
  const h = createHash('sha256');
  for (const a of arrays) h.update(String(a?.length)).update(a ?? new Uint8Array());
  return h.digest('hex');
};

type Row = { name: string; k: number; quality: string; physics: string; props: string; view: string; paving: string; triangles: number; vertices: number };
const rows: Row[] = [];
for (const name of ['-4_0', '-4_1']) {
  const s = citySheet(name);
  for (const quality of ['low', 'medium', 'high', 'ultra']) {
    const relief = quality === 'ultra', roadsHere = relief || quality === 'high';
    for (const [k, tile] of s.tiles.entries()) if (tile) {
      const n = buildNear(s, k, i => life[i] ?? .3, { tops, key: [-.5, .45, .6], depths: false, finer: relief },
        boards, true, quality !== 'low', relief, roadsHere ? { roads } : undefined)!;
      const { attributes: p, index } = n.ground;
      rows.push({
        name, k, quality,
        physics: digest(p.position.array.subarray(0, n.points * 3), index.subarray(index.length - n.solid),
          n.kinds, n.raise, n.stops, n.posts, n.feet, n.gates, ...n.floors.map(f=>f.y)),
        props: digest(n.things, n.loose, n.lamps),
        view: digest(n.walls.attributes.position.array, n.solids.attributes.position.array, n.little.attributes.position.array,
          n.tall.attributes.position.array, n.walls.index, n.solids.index, n.little.index, n.tall.index, n.wires.index, n.relief, n.fronts),
        paving: digest(p.position.array, p.normal.array, p.area.array, p.at.array, index),
        triangles: index.length / 3, vertices: p.position.array.length / 3,
      });
    }
  }
}

const file = process.argv[2];
if (!file) console.log(JSON.stringify(rows));
else {
  const old: typeof rows = JSON.parse(readFileSync(file, 'utf8'));
  const tile = process.argv.includes('--crossings') ? 12 : 14;
  assert.equal(old.length, rows.length);
  for (const [i, { paving, triangles, vertices, ...m }] of rows.entries()) {
    const { paving: previous, triangles: before, vertices: count, ...a } = old[i];
    assert.deepEqual(m, a);
    const change = m.name === '-4_0' && m.k === tile;
    assert.equal(previous !== paving, change, [m.name, m.k, m.quality].join('/'));
    if (change) {
      assert(triangles > before && vertices > count);
      console.log(m.name, m.k, m.quality, { faces: triangles - before, vertices: vertices - count });
    } else {
      assert.equal(triangles, before);
      assert.equal(vertices, count);
    }
  }
  console.log(rows.length, 'tile builds, same road, colliders, posts, lamps, plants and loose props');
}
