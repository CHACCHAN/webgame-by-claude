// Compare the tile of the service entrance and all 15 neighbours.
// Use this same tool in the earlier checkout to make the first file.
//   bun --smol tools/city/door-service.ts > /path/to/old.json
//   bun --smol tools/city/door-service.ts /path/to/old.json
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildNear } from '../../src/game/city/build';
import { decodeRoads, decodeTops } from '../../src/game/city/format';
import { landmarksOf } from '../../src/game/city/landmarks';
import { THING } from '../../src/game/city/planting';
import { PART, PUT } from '../../src/game/city/relief/parts';
import { boardsOf } from '../../src/game/city/signs';
import { lifeOf } from '../../src/game/city/towns';
import { cityIndex, citySheet, PACK, plantSite, readCity } from './plant-survey';

const roads = decodeRoads(readCity('roads')), tops = decodeTops(readCity('tops'));
const boards = { ...boardsOf(cityIndex), marks: landmarksOf(PACK) }, life = cityIndex.towns.map(t => lifeOf(t.name));
const digest = (...arrays: (Float32Array | Int8Array | Uint32Array | Uint16Array | Int16Array | Uint8Array | undefined)[]) => {
  const h = createHash('sha256');
  for (const a of arrays) h.update(String(a?.length)).update(a ?? new Uint8Array());
  return h.digest('hex');
};
const sheet = citySheet('-3_0'), length = Math.hypot(8.86,31.25);
const rows = [];
for (const quality of ['low','medium','high','ultra-gl','ultra']) {
  const relief = quality === 'ultra', roadsHere = quality !== 'low' && quality !== 'medium';
  for (const [k,tile] of sheet.tiles.entries()) if (tile) {
    const n = buildNear(sheet, k, i => life[i] ?? .3, { tops, key: [-.5,.45,.6], depths: false, finer: relief },
      boards,true,quality !== 'low',relief,roadsHere ? {roads} : undefined)!;
    const t = n.things, kept: number[] = [];
    let removed = 0;
    for (let i=0; i<t.length; i+=THING) {
      if (k === 8) {
        const plant = plantSite(t,i,-1536,256);
        if (plant && !plant.park) {
          const x = plant.x-17.43, z = plant.z-63.17;
          const u = (-8.86*x + 31.25*z)/length, d = (-31.25*x - 8.86*z)/length;
          if (u > 2.279-1.17 && u < 4.039+1.17 && d>=0 && d<=7) { removed++; continue; }
        }
      }
      for (let j=0; j<THING; j++) kept.push(t[i+j]);
    }
    const leaves: number[] = [];
    if (k === 8 && n.relief) {
      const a = n.relief, p = new Float32Array(a.buffer,a.byteOffset,a.length);
      for (let i=0; i<a.length; i+=PUT) if ((a[i+3] & 255) === PART.shaft &&
          Math.hypot(p[i]+1519.43,p[i+2]-322.2)<1) leaves.push(a[i+6]);
    }
    rows.push({
      quality,k,leaves,removed,
      physical: digest(n.ground.attributes.position.array,n.ground.index,n.kinds,n.raise,n.stops,n.posts,n.feet,n.gates,...n.floors.map(f=>f.y)),
      others: digest(n.loose,n.lamps,n.relief,n.fronts,n.walls.attributes.position.array,n.walls.index,n.wires.index,n.tall.index,new Float32Array(kept)),
      paving: digest(n.ground.attributes.area.array),
      solids: digest(n.solids.attributes.position.array,n.solids.index),
      little: digest(n.little.attributes.position.array,n.little.index),
      main: n.solids.index.length/3, fine: n.little.index.length/3,
    });
  }
}
const file = process.argv[2];
if (!file) console.log(JSON.stringify(rows));
else {
  const old: typeof rows = JSON.parse(readFileSync(file,'utf8'));
  assert.equal(old.length,rows.length);
  for (const [i,tile] of rows.entries()) {
    const prev = old[i];
    if (tile.k!==8 || tile.quality==='ultra') { assert.deepEqual(tile,prev); continue; }
    assert.equal(tile.quality,prev.quality);
    assert.equal(tile.physical,prev.physical);
    assert.equal(tile.others,prev.others);
    assert.equal(tile.removed,0);
    const green = tile.quality === 'high' || tile.quality === 'ultra-gl';
    assert.equal(prev.removed,green ? 3 : 0);
    assert.equal(tile.paving !== prev.paving,green);
    assert.notEqual(tile.solids,prev.solids);
    assert.equal(tile.main-prev.main,92);
    assert.equal(tile.fine-prev.fine,92-(green ? 612 : 0));
    console.log(tile.quality,{shrubs:prev.removed,main:tile.main-prev.main,fine:tile.fine-prev.fine,soil:tile.paving!==prev.paving});
  }
  console.log(rows.length,'tiles, only the service entrance changed');
}
