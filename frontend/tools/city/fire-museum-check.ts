// bun tools/city/fire-museum-check.ts [seconds=120]
import { ok } from 'node:assert/strict';
import { FIRE_DOORS, fireMuseum } from '../../src/game/city/fireMuseumLot';
import { Plane } from '../../src/game/city/shops';
import { checkLandmark, survey } from './landmark-check';

const sh = survey(1, 2), b = sh.tiles[11]!.buildings[21];
ok(fireMuseum([896, 1280], b));
const sides = b.walls.map((_, i) => {
  const j = (i * 2 + 2) % b.ring.length, a = 896 + b.ring[i * 2] / 100, c = 1280 + b.ring[i * 2 + 1] / 100;
  const u = 896 + b.ring[j] / 100, v = 1280 + b.ring[j + 1] / 100;
  return new Plane(a, c, u, v, b.base / 10, Math.hypot(u - a, v - c));
});
const doors = Object.entries(FIRE_DOORS).map(([name, d]) => ({ name, ...d, f: sides[d.wall], begin: .8, end: 2 }));
await checkLandmark({
  gx: 910, gz: 1315, sh, doors, i: 1, j: 2, tiles: [10, 11], starts: 11, radius: 62,
  turn: '15520/15528/15529#0→15549#0', streets: [15529, 15549], views: 'fire-museum',
  walls: [{ kind: 'fire', sides }], reach: { fire: sides.map(() => .12) },
  cameras: [
    ['shinjuku', '15520/15528/15529#0', 0.72],
    ['front', '15520/15528/15529#0', 0.865],
    ['turn', '15520/15528/15529#0→15549#0', 0.56],
    ['east', '15592/15574#1', 0.91],
    ['west', '15592/15574#0→15547/15532#0', 0.32],
    ['north', '15555#0', 0],
    ['curve', '15555#0→15547/15532#0', 0.38],
    ['south', '15542#1→15547/15532#2', 0.42],
    ['bays', '15549#0', 0.06],
  ],
});
