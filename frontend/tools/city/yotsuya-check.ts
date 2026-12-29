// bun tools/city/yotsuya-check.ts [seconds=120]
// Check the tunnel fork, the street, both pedestrian regions and the civic centre.
import { ok } from 'node:assert/strict';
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

await checkLandmark({
  gx, gz, sh, doors, i: 0, j: 2, tiles: [10, 11, 14, 15], starts: 26, radius: 71,
  turn: 11620, streets: [15518, 15503], views: 'yotsuya',
  walls: [{ kind: 'centre', sides }], reach: { centre: sides.map(() => .12) },
  checkTiles(_, ground) {
    // At the closed garage the large-scale terrain must not obscure
    // the bend and lane marks. Trace the two ends and the centre.
    const f = sides[9];
    let low = Infinity, high = -Infinity;
    for (let i = 0; i <= 42; i++) for (const x of [6.24, 8.23, 10.23]) {
      const t = i / 42, u = x + Math.max(0, t - .25) ** 2 * 2.7, d = -4.28 * t;
      const step = f.zero + .576 - ground(f.x(u, d), f.z(u, d));
      low = Math.min(low, step);
      high = Math.max(high, step);
    }
    console.log({ ramp: [low, high] });
  },
  cameras: [
    ['approach', 4279, 0.33], ['signal', 11620, 0], ['divide', 11620, 0.5],
    ['slip', 11620, 1], ['tunnel', 4274, 0.33], ['northbound', 4261, 0],
    ['fromWest', 4251, 0.67], ['right', 11577, 0.5], ['kerb', 4255, 0.33],
  ],
});
