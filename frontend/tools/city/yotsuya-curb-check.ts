// Run from frontend with bun tools/city/yotsuya-curb-check.ts.
import { ok } from 'node:assert/strict';
import { decodeSheet } from '../../src/game/city/format';
import { crowns, curb, planting, refuge, signposts, wall, yotsuyaCurb } from '../../src/game/city/yotsuyaCurbLot';
import { yotsuyaSplit } from '../../src/game/city/yotsuyaSplitLot';
import { read, segments, verify } from './yotsuya-paths';

const routeViews = [
  ['divide', '15518#1→15515#0', .24], ['ramp', '15518#1→15515#0', .77],
  ['station', '15515#0', .20], ['zebra', '15515#0', .81],
  ['tip', '15515#0→15495#0', .20], ['centre', '15515#0→15495#0', .64],
  ['inner', '15515#1→15495#1', .1], ['north', '16119/15854#0→15515#0', .63],
  ['cross', '15192/15511#1→15515#1', .56],
  ['wall', '15490#0', 0], ['lane', '15490#0', .29], ['strip', '15490#0', .64],
  ['turn', '15490#0→15516/15517#0', .16], ['approach', '15498#0', .77],
] as const;

const tile = yotsuyaSplit(decodeSheet(read('0_2')).tiles[11]!, 384, 1280);
const fresh = yotsuyaCurb(tile, 384, 1280);
ok(fresh !== tile);
// Include the overhang of the elevated hedge in the vehicle envelopes.
const bodies = [segments(curb, 0, false), segments(refuge.pts), segments(wall, 1.07),
  ...planting.map((p, i) => segments(p.pts, [.40, .50, .15, .15, .15][i]))];
const poles = [...signposts, ...crowns.map(({ x, z }) => [x, z, .30])];
const { runs, total } = verify({
  viewsPath: '../docs/realism/views/yotsuya-curb.json', routeViews, bodies, poles,
  names: 'kerb refuge wall planter hedge guard north south post sign ' + crowns.map((_, k) => 'tree' + k).join(' '),
  nearby: (x, z) => x >= 442 && x <= 522 && z >= 1357 && z <= 1408,
});
ok(runs >= 20 && total >= 12000);
