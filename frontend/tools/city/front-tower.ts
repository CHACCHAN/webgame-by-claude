// Before/after check on the four streets around Shinjuku Front Tower.
//   bun --smol tools/city/front-tower.ts > before.json
//   bun --smol tools/city/front-tower.ts before.json [tiles-before.json tiles-after.json]
//   bun --smol tools/city/front-tower.ts --mesh  # wall and fitting buffers, without the ground
// The optional tile sets are the outputs of door-apron.ts on both builds.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { citySheet } from './plant-survey';
import { checkStreet, towerMesh, towerStreet } from './tower-street';

if (process.argv[2] === '--mesh') {
  towerMesh([13]);
  process.exit(0);
}

const tile = citySheet('-4_0').tiles[13]!, b = tile.buildings[2];
assert(b.storeys===35 && b.base===264 && b.town===82 && b.ring[12]===2085 && b.ring[13]===7697);
const { visits,physics } = await towerStreet({
  eye: [-1877,29,457], x: [-1906,-1866,-1826], z: [393,433,482],
  houses: [[13,2]], clearance: .36,
});

// At the new doors, check both jambs and the centre of the threshold
// against the game's paving. These checks also run on the old build.
for (const [s,d,y,east] of [[19,-2.18,27.54,false],[33.4,-2.18,27.82,false],
                           [44.22,-19.8,27.84,true],[44.22,-37.9,27.51,true]] as const) {
  for (const j of [-1.125,0,1.125]) {
    const a = s+(east ? .02 : j), t = d+(east ? -j : .02);
    const x = -1898.6942+.93692224*a-.34953787*t;
    const z = 460.826+.34953787*a+.93692224*t;
    const ground = physics.surface(x,z,28);
    assert(ground !== null && Math.abs(y-ground)<.04, `door ${s},${d} at ${j} meets ground ${ground}, expected ${y}`);
  }
}

if (process.argv[3]) checkStreet([13],process.argv[3],process.argv[4]);
if (process.argv[2]) assert.deepEqual(visits,JSON.parse(readFileSync(process.argv[2],'utf8')));
console.log(JSON.stringify(visits));
