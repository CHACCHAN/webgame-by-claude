// bun tools/city/yotsuya-check.ts [seconds=120]
// Check the tunnel fork, the street, both pedestrian regions and the civic centre.
import { ok } from 'node:assert/strict';
import { RAMP } from '../../src/game/city/yotsuya';
import { YOTSUYA, yotsuya } from '../../src/game/city/yotsuyaLot';
import { Plane } from '../../src/game/city/shops';
import { checkLandmark, survey } from './landmark-check';

const gx = 411, gz = 1378;
const sh = survey(0, 2);
const b = sh.tiles[11]!.buildings[16];
ok(yotsuya([384, 1280], b));
const sides = b.walls.map((_, i) => {
  const j = (i * 2 + 2) % b.ring.length, a = 384 + b.ring[i * 2] / 100, c = 1280 + b.ring[i * 2 + 1] / 100;
  const u = 384 + b.ring[j] / 100, v = 1280 + b.ring[j + 1] / 100;
  return new Plane(a, c, u, v, b.base / 10, Math.hypot(u - a, v - c));
});
const doors = Object.entries(YOTSUYA).map(([name, d]) => ({ name, ...d, f: sides[d.wall],
  begin: .8, end: name === 'east' ? 1.8 : 2.12,
}));

const turn = '15518#2→15503/15497#1';
await checkLandmark({
  gx, gz, sh, doors, i: 0, j: 2, tiles: [10, 11, 14, 15], starts: 26, radius: 71,
  turn, streets: [15518, 15503], views: 'yotsuya',
  walls: [{ kind: 'centre', sides }], reach: { centre: sides.map(() => .12) },
  checkTiles(_, ground) {
    // Sample the actual ruled surface at no more than 11 cm spacing.
    const f = sides[9];
    let low = Infinity, high = -Infinity;
    for (let j = 1; j < RAMP.length; j++) {
      const a = RAMP[j - 1], b = RAMP[j];
      for (let i = j === 1 ? 0 : 1; i <= 8; i++) for (let k = 0; k <= 43; k++) {
        const t = i / 8, d = a.d + t * (b.d - a.d), u = 6.09 + 4.29 * k / 43 + a.shift + t * (b.shift - a.shift);
        const step = f.zero + a.y + t * (b.y - a.y) - ground(f.x(u, d), f.z(u, d));
        low = Math.min(low, step);
        high = Math.max(high, step);
      }
    }
    console.log({ ramp: [low, high] });
    ok(low > .005 && high < .4);
  },
  cameras: [
    ['approach', '15518#0', 0.33], ['signal', turn, 0], ['divide', turn, 0.5],
    ['slip', turn, 1], ['tunnel', '15503/15497#1', 0.33], ['northbound', '15495#0', 0],
    ['fromWest', '15476b#1', 0.67], ['right', '15476b#1→15479b#0', 0.5], ['kerb', '15479b#0', 0.33],
  ],
});
