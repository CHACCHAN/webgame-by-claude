// Bound the complete crown from either carriageway and below the
// signal arm. The height, lean and orientation are the game's actual
// planted instance. bun tools/city/yotsuya-verge-tree.ts
import { ok } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildNear } from '../../src/game/city/build';
import { decodeSheet, TREE } from '../../src/game/city/format';
import { decodeParks, withParks } from '../../src/game/city/parks';
import { withStations } from '../../src/game/city/stations';
import { plantsOf } from '../../src/game/city/trees';
import { treeGeometry } from './tree-geometry';

const read = (s: string) => gunzipSync(readFileSync('public/city/shinjuku/' + s + '.bin'));
const sheet = withParks(withStations(decodeSheet(read('0_2'))), decodeParks(read('parks')));
const tile = buildNear(sheet, 15, () => .4)!;
const row = plantsOf(tile.things, 384, 1408, [0, 1, 2, 3, 4, 5, 6]);
const found = row.filter(t => Math.hypot(t.x - 500.28, t.z - 1411.43) < .01);
ok(found.length === 1 && found[0].species === TREE.camphor);
const tree = found[0];
const views: [string, [number, number | string, number]][] = JSON.parse(readFileSync('../docs/realism/views/yotsuya-verge.json', 'utf8'));
// One plan rectangle around the outer frame and rear platform,
// including all the rims and masts on this side of the road. Each
// approach is north-east of it. Its south-east corner sets the limit.
const sight = views.filter(([name]) => ['cross', 'curve', 'align', 'slope', 'approach'].includes(name)).map(([name, [a, , b]]) => {
  ok(a > 477.40 && b < 1413.50);
  const edge = (b - 1413.50) / (a - 477.40);
  return { name, edge, a, b };
});

for (const id of ['kusu', 'kusu.lite', 'kusu.low']) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = 0;
  let building = Infinity, kerb = Infinity, taper = Infinity, board = Infinity;
  const count = await treeGeometry(id, tree, (x, y, z) => {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
    top = Math.max(top, y);
    building = Math.min(building, (1420.70 - .3374 * (x - 494.26) - z) / Math.hypot(1, .3374));
    kerb = Math.min(kerb, (z - 1406.76 + .23 * (x - 500.02)) / Math.hypot(1, .23));
    taper = Math.min(taper, (x + z - 1904.45) / Math.SQRT2);
    for (const { edge, a, b } of sight)
      board = Math.min(board, (z - b - edge * (x - a)) / Math.hypot(1, edge));
  });
  // The nearest edge of the existing lamp post and the west edge of
  // the signal case. All vehicle and walker views are east of the tree.
  const lamp = 503.98 - .12 - x1, signal = 504.02 - x1;
  const report = { x0, x1, z0, z1, top, building, kerb, taper, board, lamp, signal };
  console.log(id, tree.variant, count, JSON.stringify(report, (_, v) => typeof v === 'number' ? +v.toFixed(3) : v));
  ok(count && sight.length === 5 && Math.abs(top - 41.826) < .14);
  ok(Math.min(building, kerb, taper, board, lamp, signal) > .25);
  ok(x0 > 494.0 && z0 > 1407.78);
}
