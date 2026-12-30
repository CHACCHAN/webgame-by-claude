// Five fixed driver views and every scripted vehicle at the new
// pavement. Run from frontend with bun tools/city/yotsuya-verge-check.ts.
import { ok } from 'node:assert/strict';
import { decodeSheet } from '../../src/game/city/format';
import { yotsuyaCurb } from '../../src/game/city/yotsuyaCurbLot';
import { yotsuyaSplit } from '../../src/game/city/yotsuyaSplitLot';
import { barrier, cabinet, crown, east, front, hedge, lowBank, plate, shoulder, west, yotsuyaVerge } from '../../src/game/city/yotsuyaVergeLot';
import { read, segments, verify } from './yotsuya-paths';

const routeViews = [
  ['cross', '15518#1→15503/15497#0', .62],
  ['curve', '15192/15511#1→15503/15497#1', .83],
  ['slope', '15503/15497#0', .05],
  ['approach', '15503/15497#1', .175],
  ['ramps', '15503/15497#0', .28],
] as const;
const sheet = decodeSheet(read('0_2'));
const before = yotsuyaCurb(yotsuyaSplit(sheet.tiles[11]!, 384, 1280), 384, 1280);
ok(yotsuyaVerge(sheet, 11, before).borders.includes(front));
ok(yotsuyaVerge(sheet, 15, sheet.tiles[15]!).borders.includes(east));
const fromSouth = (points: number[]) => points.map((v, i) => i % 2 ? v + 12800 : v);
const rim = [...fromSouth(west), ...front.pts.slice(2), ...fromSouth(east.pts.slice(2))];
const bodies = [
  segments(rim, 0, false), segments(hedge.pts, .45), segments(barrier.pts, .085), segments(fromSouth(lowBank.pts), 1.18),
  // Enclose the 15 cm white paint, including the joins.
  segments(shoulder, .095),
];
const poles = [
  // Enclose both outside corners of the sign, as seen from above.
  [plate[0] * 100, plate[1] * 100, .4],
  [cabinet[0] * 100, (128 + cabinet[1]) * 100, cabinet[2]],
  [crown.x * 100, (128 + crown.z) * 100, .32],
];
const { runs, total, minima } = verify({
  viewsPath: '../docs/realism/views/yotsuya-verge.json', routeViews, bodies, poles,
  names: 'kerb hedge rail bank stripe plate cabinet stem',
  nearby: (x, z) => x >= 471 && x <= 528 && z >= 1368 && z <= 1436,
});
ok(runs >= 30 && total > 16000);
for (const gaps of minima) {
  ok(gaps[4] > 1.7);
  ok(Math.min(...gaps.filter((_, i) => i !== 4)) > 2.4);
}
