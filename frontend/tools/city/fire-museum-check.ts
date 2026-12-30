// bun tools/city/fire-museum-check.ts [seconds=120]
import { ok } from 'node:assert/strict';
import { FIRE_DOORS, MUSEUM, PUMP_FLOOR, fireMuseum, landing, type FireDoor } from '../../src/game/city/fireMuseumLot';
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
  checkTiles(_, ground) {
    // Measure the ninth apron as well. There are eight entrances,
    // seven with generated pedestrian starts. The central shutter
    // and the chamfered entrance have no sampled starts.
    let samples = 0, min = Infinity, max = 0, lip = 0;
    const list: [number, number, number, FireDoor?][] = [
      [0, .72, sides[0].L - .72, MUSEUM], [1, 1.38, 6.42, FIRE_DOORS.west],
      [1, 14.68, 19.62, FIRE_DOORS.lobby], [1, 21.32, 25.98, FIRE_DOORS.hall],
      [1, 26.96, 31.98, FIRE_DOORS.shop], [15, .09, sides[15].L - .09, FIRE_DOORS.stair],
      [10, .68, 5.6, FIRE_DOORS.pump], [10, 6.43, 11.38], [10, 12.21, 17.14, FIRE_DOORS.yard],
    ];
    for (const [wall, a, b, door] of list) {
      const f = sides[wall], rows = landing(door, a, b), length = door?.depth ?? 1.9;
      for (let i = 1; i < rows.length; i++) {
        const [u, y, l] = rows[i - 1], [v, z, r] = rows[i], n = Math.ceil((v - u) / .06);
        for (let j = 0; j <= n; j++) {
          const t = j / n, at = u + (v - u) * t;
          for (let k = 0; k <= 40; k++) {
            // Same diagonal as the tile's two triangles.
            const w = k / 40, d = -length * w;
            const height = w < t ? y * (1 - t) + z * (t - w) + r * w : y * (1 - w) + r * t + l * (w - t);
            const gap = height + f.zero - ground(f.x(at, d), f.z(at, d));
            min = Math.min(min, gap);
            max = Math.max(max, gap);
            if (!k) lip = Math.max(lip, gap);
            samples++;
          }
        }
      }
    }
    console.log({ aprons: samples, min, max, lip });
    ok(min > .002 && lip < .04 && max < .14);
    const { lip: start, flat, run, depth } = PUMP_FLOOR, wall = sides[10];
    let clearance = Infinity, tested = 0;
    for (let i = 0; i <= 99; i++) for (let j = 0; j <= 155; j++) {
      const u = 6.43 + 4.95 * i / 99, length = 1.9 + (depth - 1.9) * j / 155;
      const tooled = wall.zero + start + (flat - start) * Math.min(1, (length - 1.9) / (run - 1.9));
      clearance = Math.min(clearance, tooled - ground(wall.x(u, -length), wall.z(u, -length)));
      tested++;
    }
    console.log({ underPump: tested, clearance });
    ok(clearance > .003 && Number.isFinite(clearance));
  },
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
