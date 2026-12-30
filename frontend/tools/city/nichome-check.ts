// bun tools/city/nichome-check.ts [seconds=120]
// Test both tiles' wall contacts and approaches to all eight doors.
import { ok } from 'node:assert/strict';
import { NICHOME, nichome } from '../../src/game/city/nichomeLot';
import { Plane } from '../../src/game/city/shops';
import { checkLandmark, survey } from './landmark-check';

const gx = -271, gz = 1134;
const sh = survey(-1, 2);
const walls = [1, 5].flatMap((k) => {
  const x = -384, z = k === 1 ? 1024 : 1152;
  return sh.tiles[k]!.buildings.flatMap((b) => {
    const kind = nichome([x, z], b);
    if (!kind) return [];
    return [{ kind, sides: b.walls.map((_, i) => {
      const j = (i * 2 + 2) % b.ring.length, a = x + b.ring[i * 2] / 100, c = z + b.ring[i * 2 + 1] / 100;
      const u = x + b.ring[j] / 100, v = z + b.ring[j + 1] / 100;
      return new Plane(a, c, u, v, b.base / 10, Math.hypot(u - a, v - c));
    }) }];
  });
});
ok(walls.length === 3 && walls.flatMap((w) => w.sides).length === 17);
const side = (kind: string, i: number) => walls.find((w) => w.kind === kind)!.sides[i];
const doors = Object.entries(NICHOME).map(([name, d]) => ({ name, ...d, f: side(d.house, d.wall),
  // The carriageway runs along the chamfer. The rear has a bicycle.
  begin: name === 'rear' ? .9 : .8, end: name === 'main' ? 1 : name === 'side' ? 1.92 : 2.75,
}));

const turn = '14653b#1→14657/15101#2';
await checkLandmark({
  gx, gz, sh, walls, doors, i: -1, j: 2, tiles: [1, 2, 5, 6], starts: 13, radius: 61,
  turn, streets: [14653, 14657], views: 'nichome',
  cameras: [['entry', turn, 0], ['start', turn, .25], ['curve', turn, .5], ['end', turn, .75]],
  reach: { chamfer: [.68, .84], narrow: [0, .56], office: [.18, 0, 0, 0, 0, 0, .41] },
  checkTiles(tiles) {
    // The lamp housing and the mast stand higher than their collider.
    // Inspect vertices of the tall furniture at the near corner.
    const mast = side('chamfer', 1), v = tiles[0].data.tall.attributes.position.array;
    let height = -Infinity;
    for (let i = 0; i < v.length; i += 3) {
      if (Math.hypot(v[i] + tiles[0].x - mast.x(2.86, .36), v[i + 2] + tiles[0].z - mast.z(2.86, .36)) < .12) {
        height = Math.max(height, v[i + 1] - mast.zero);
      }
    }
    console.log({ pole: height, toHem: 3.6 - height });
    ok(height > 3.1 && height < 3.54);
  },
});
