// bun tools/city/southeast-drive.ts
// Query real wall colliders, then slide the stock road vehicles over the
// centred lanes and connecting curves at the corner. No lane changes here.
import { ok } from 'node:assert';
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { CityPhysics } from '../../src/game/city/CityPhysics';
import type { CityStream, Near } from '../../src/game/city/CityStream';
import { buildNear } from '../../src/game/city/build';
import { decodeRoads, decodeSheet } from '../../src/game/city/format';
import { SHINJUKU } from '../../src/game/city/shinjuku';
import { markerLevel, oiwakeMarkers } from '../../src/game/city/southeastLot';
import { withStations } from '../../src/game/city/stations';
import { CLOSED, FLEET, NIGHT } from '../../src/game/city/traffic/fleet';
import { weave } from '../../src/game/city/traffic/paths';
import { routes } from '../../src/game/city/traffic/timetable';
import { Marks, Tracks } from '../../src/game/city/traffic/tracks';
import { Track } from '../../src/game/track/Track';
import { GROUP_CAR, GROUP_WALL, RAPIER, groups, initRapier } from '../../src/game/vehicle/PhysicsWorld';

const path = (name: string) => 'public/city/shinjuku/' + name + '.bin';
const read = (name: string) => gunzipSync(readFileSync(path(name)));
const sheet = withStations(decodeSheet(read('-1_2')));
const posts = oiwakeMarkers.slice(1);
const X = -512, Z = 1024;

await initRapier();
const t = { x: X, z: Z, sheet: '-1_2', k: 0, data: buildNear(sheet, 0, () => .63)! } as Near;
const physics = new CityPhysics(new Track(SHINJUKU), { land: () => sheet.y } as unknown as CityStream);
try {
  physics.add(t);
  physics.round([{ x: -461, z: 1027 }]);
  physics.world.step();
  for (const p of oiwakeMarkers) {
    const ray = new RAPIER.Ray({ x: X + p.x, y: markerLevel(p.x, p.z) + 4, z: Z + p.z }, { x: 0, y: -1, z: 0 });
    const hit = physics.world.castRay(ray, 4, true, undefined, groups(GROUP_CAR, GROUP_WALL));
    if (!p.h) ok(!hit, 'The inlay must not stop a car');
    else {
      ok(hit && Math.abs(4 - hit.timeOfImpact - p.h) < .001);
      ok(Math.abs(hit.collider.radius() - p.r) < .0001);
    }
    console.log(p.name, 'height', hit && (4 - hit.timeOfImpact).toFixed(4));
  }
} finally {
  physics.dispose();
}

const roads = decodeRoads(read('roads')), web = weave(roads, { closed: CLOSED, nights: NIGHT });
const marks = new Marks();
for (let i = -2; i <= 0; i++) for (let j = 1; j <= 3; j++) {
  const name = i + '_' + j;
  if (existsSync(path(name))) marks.add(name, decodeSheet(read(name)));
}
const tracks = new Tracks(web, roads, marks);
const cars = FLEET.map((kind) => ({
  kind, on: kind.heavy ? routes(web, kind.heavy) : null, count: 0, gaps: posts.map(() => Infinity),
}));
const near = web.runs.map((r) => r.pieces.some(({ street }) => {
  const l = roads.streets[street].line;
  for (let k = 0; k < l.length; k += 2) if (Math.hypot(l[k] / 10 + 461, l[k + 1] / 10 - 1027) < 90) return true;
  return false;
}));
const used = new Set<number>();
for (let e = 0; e < web.n; e++) {
  if (e < web.lanes ? !near[web.runOf[e]] : !near[web.runOf[web.from[e]]] && !near[web.runOf[web.to[e]]]) continue;
  const n = Math.max(1, Math.ceil(web.length[e] / .1));
  for (let i = 0; i <= n; i++) {
    const [x, z, dx, dz] = tracks.pose(e, web.length[e] * i / n, 0, [0, 0, 0, 1]);
    if (Math.hypot(x + 461, z - 1027) > 18) continue;
    used.add(e);
    for (const car of cars) {
      if (car.on && !car.on[e]) continue;
      car.count++;
      posts.forEach((p, k) => {
        const u = p.x + X - x, v = p.z + Z - z;
        const a = Math.max(0, Math.abs(u * dx + v * dz) - car.kind.length / 2);
        const b = Math.max(0, Math.abs(u * dz - v * dx) - car.kind.width / 2);
        car.gaps[k] = Math.min(car.gaps[k], Math.hypot(a, b) - p.r);
      });
    }
  }
}
console.log('paths near the marker', used.size);
ok(used.size > 0);
for (const { kind, count, gaps } of cars) {
  console.log(kind.id, count, ...gaps.map((d) => d.toFixed(3)));
  ok(count > 0 && gaps.every((g) => g > .05), kind.id);
}
