// Run from frontend with bun tools/city/gyoen-display-check.ts.
// Include the full overhang of the lowest plates, for tall vehicles.
import { ok } from 'node:assert/strict';
import { decodeSheet } from '../../src/game/city/format';
import { displayLot, inbound, outbound } from '../../src/game/city/gyoenDisplayLot';
import { yotsuyaCurb } from '../../src/game/city/yotsuyaCurbLot';
import { yotsuyaSplit } from '../../src/game/city/yotsuyaSplitLot';
import { read, segments, verify } from './yotsuya-paths';

const routeViews = [
  ['far', '15097#0→15490#0', 0.18],
  ['reveal', '15097#1→15490#1', 0.75],
  ['mouth', '15490#0', 0.02],
  ['exit', '15490#1', 0.17],
  ['lanes', '15490#0', 0.33],
  ['over', '15490#1', 0.485],
  ['behind', '15490#0', 0.58],
  ['cross', '15518#1→15503/15497#0', 0.62],
  ['curve', '15192/15511#1→15503/15497#1', 0.83],
  ['slope', '15503/15497#0', 0.05],
  ['approach', '15503/15497#1', 0.175],
  ['ramps', '15503/15497#0', 0.28],
  ['screen', '15503/15497#0', 0.4],
  ['road', '15503/15497#1', 0.44],
  ['under', '15503/15497#0', 0.5],
  ['station', '15515#0', 0.62],
] as const;

const sh = decodeSheet(read('0_2'));
const north = yotsuyaCurb(yotsuyaSplit(sh.tiles[11]!, 384, 1280), 384, 1280);
ok(displayLot(384, 1280, north) === outbound);
ok(displayLot(384, 1408, sh.tiles[15]!) === inbound);
const [a, b, c, d] = inbound.bank!;
const bodies = [segments([a * 100, (b + 128) * 100, c * 100, (d + 128) * 100], .76)];
const poles = [outbound, inbound].flatMap((lot, k) =>
  lot.masts.map(([x, z, r]) => [100 * x, (128 * k + z) * 100, r > .06 ? r : k ? .46 : .375]));
const { runs, total } = verify({
  viewsPath: '../docs/realism/views/gyoen-display.json', routeViews, bodies, poles,
  names: 'bank north south thinNorth thinSouth left right display shoulder',
  nearby: (x, z) => x >= 446 && x <= 513 && z >= 1368 && z <= 1428,
});
ok(runs >= 25 && total >= 13000);
