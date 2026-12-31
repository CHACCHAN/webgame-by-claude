// Run from frontend with bun tools/city/yotsuya-split-check.ts.
import { ok } from 'node:assert/strict';
import { decodeSheet } from '../../src/game/city/format';
import { footing, markerAt, nose, signalAt, splitAxis, splitRail, verge, yotsuyaSplit } from '../../src/game/city/yotsuyaSplitLot';
import { read, segments, verify } from './yotsuya-paths';

const along = (x: number, z: number) =>
  [(x - 514 - (z - 1394.4) * .25) * splitAxis, (z - 1394.4 + (x - 514) * .25) * splitAxis];

const routeViews = [
  ['approach', '15518#2→15503/15497#1', 0], ['branch', '15518#2→15503/15497#1', .4],
  ['nose', '15518#2→15503/15497#1', .68], ['tail', '15518#2→15503/15497#1', .92],
  ['corner', '15518#1→15503/15497#0', .75], ['west', '15503/15497#1', .035],
  ['green', '15503/15497#1', .21], ['joint', '15503/15497#1', .60],
  ['east', '15490#1', 0], ['strip', '15490#1', .43], ['stop', '15490#1', .91],
  ['turn', '15490#1→15854b/16119b#1', .115], ['exit', '15490#1→15854b/16119b#1', .285],
  ['north', '16119/15854#0→15515#0', .47], ['south', '15192/15511#1→15503/15497#1', .65],
] as const;

const tile = decodeSheet(read('0_2')).tiles[11]!;
const fresh = yotsuyaSplit(tile, 384, 1280);
ok(fresh !== tile);
const bodies = [segments(verge.pts), segments(nose.pts), segments(footing.flat().map((v) => 100 * v)),
  segments(splitRail.pts, .14), segments(fresh.runs.at(-1)!.pts, .5)];
const poles = [[...signalAt, .12], [...markerAt, .192]];
verify({
  viewsPath: '../docs/realism/views/yotsuya-split.json', routeViews, bodies, poles,
  names: 'west east plinth rail hedge signal beacon',
  nearby: (x, z) => {
    const [u, v] = along(x, z);
    return u >= -72 && u <= 9 && Math.abs(v) <= 12;
  },
});
