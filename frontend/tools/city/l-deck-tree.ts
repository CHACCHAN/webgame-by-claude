// The one plane tree beside the HALC stair. Bound the entire mesh of each
// model, including transparent parts of a card. This is a still-air check.
// bun tools/city/l-deck-tree.ts
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { treeGeometry } from './tree-geometry';
import { buildNear } from '../../src/game/city/build';
import { decodeSheet } from '../../src/game/city/format';
import { SOUTH } from '../../src/game/city/lDeckFrontPlan';
import { withStations } from '../../src/game/city/stations';
import { plantsOf } from '../../src/game/city/trees';

const sheet = withStations(decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/-2_1.bin'))));
const tile = buildNear(sheet, 8, () => .4)!;
const row = plantsOf(tile.things, 0, 0, [0, 1, 2, 3, 4, 5, 6]);
const tree = row.find(t => Math.hypot(t.x - 7.38, t.z - 93.47) < .01)!;

for (const id of ['suzukake', 'suzukake.lite', 'suzukake.low']) {
  let min = Infinity, max = -Infinity;
  const count = await treeGeometry(id, tree, (x, _, z) => {
    min = Math.min(min, SOUTH.line.v([x, 0, z]) - SOUTH.half);
    max = Math.max(max, SOUTH.line.u([x, 0, z]));
  });
  const end = SOUTH.arrival! - max;
  console.log(id, tree.variant, count, +min.toFixed(3), +end.toFixed(3));
  if (!count || !(min > 0 && end > 0)) process.exitCode = 1;
}
