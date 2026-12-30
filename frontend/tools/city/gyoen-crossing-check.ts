// bun tools/city/gyoen-crossing-check.ts [seconds=120]
// Compare the eight surveyed edges with the simulated city, the street's
// fixed and movable objects and the workers' actual pavement choices.
import { ok } from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { CityPhysics } from '../../src/game/city/CityPhysics';
import type { CityStream, Near } from '../../src/game/city/CityStream';
import { buildNear } from '../../src/game/city/build';
import { decodeRoads, decodeSheet, type CityIndex, type Sheet } from '../../src/game/city/format';
import { gyoenCrossing } from '../../src/game/city/gyoenCrossing';
import { landmarksOf } from '../../src/game/city/landmarks';
import { decodeParks, withParks } from '../../src/game/city/parks';
import { Closed } from '../../src/game/city/people/closed';
import { Ground, Streets } from '../../src/game/city/people/ground';
import { Places } from '../../src/game/city/people/places';
import { Cast } from '../../src/game/city/people/schedule';
import { FIELDS, TICKS } from '../../src/game/city/people/told';
import { SHINJUKU } from '../../src/game/city/shinjuku';
import { boardsOf } from '../../src/game/city/signs';
import { withStations } from '../../src/game/city/stations';
import { AT, KINDS, PUT } from '../../src/game/city/things/kinds';
import { lifeOf } from '../../src/game/city/towns';
import { LevelCrossings, levelCrossings } from '../../src/game/city/traffic/crossings';
import { railways } from '../../src/game/city/traffic/rails';
import { RELEASED } from '../../src/game/release';
import { Track } from '../../src/game/track/Track';
import { GROUP_CAR, GROUP_GROUND, GROUP_WALL, RAPIER, groups, initRapier } from '../../src/game/vehicle/PhysicsWorld';

const seconds = Number(process.argv[2] ?? 120);
ok(Number.isInteger(seconds) && seconds > 0);
const base = 'public/city/shinjuku', path = (k: string) => base + '/' + k + '.bin';
const index: CityIndex = JSON.parse(readFileSync(base + '/index.json', 'utf8'));
const read = (name: string) => gunzipSync(readFileSync(path(name)));
const roads = decodeRoads(read('roads')), parks = decodeParks(read('parks'));
const population = index.towns.map((t) => lifeOf(t.name));
const life = (i: number) => population[i] ?? .28;
const boards = { ...boardsOf(index), marks: landmarksOf(base) };
const X = -384, Z = 1152, gx = 70, gz = 77;
const sh = withParks(withStations(decodeSheet(read('-1_2'))), parks);
const buildings = sh.tiles[5]!.buildings.filter((b) => gyoenCrossing([X, Z], b));
ok(buildings.length === 2);
const lines = buildings.flatMap((b) => [0, 2, 4, 6].map((i) => {
  const j = (i + 2) % 8, a = b.ring[i] / 100, c = b.ring[i + 1] / 100;
  const dx = b.ring[j] / 100 - a, dz = b.ring[j + 1] / 100 - c;
  return { a, c, dx, dz, L: Math.hypot(dx, dz) };
}));
function margin(x: number, z: number) {
  let d = Infinity;
  // Clockwise convex footprints, with the street on each edge's left.
  for (const start of [0, 4]) {
    let inside = true;
    for (let i = start; i < start + 4; i++) {
      const { a, c, dx, dz, L } = lines[i], u = x - a, v = z - c;
      const t = Math.min(1, Math.max(0, (u * dx + v * dz) / (L * L)));
      if (u * dz > v * dx) inside = false;
      d = Math.min(d, Math.hypot(u - t * dx, v - t * dz));
    }
    if (inside) return 0;
  }
  return d;
}
const round = (v: number) => Math.round(v * 1000) / 1000;
const sheets = new Map<string, Sheet | null>();
const sheet = (i: number, j: number) => {
  const key = i + '_' + j;
  if (!sheets.has(key)) sheets.set(key, existsSync(path(key)) ? decodeSheet(read(key)) : null);
  return sheets.get(key)!;
};
const walk = new Ground(-1, 2, sheet, new Streets(roads));

await initRapier();
for (const finer of [false, true]) {
  const physics = new CityPhysics(new Track(SHINJUKU), { land: () => sh.y } as unknown as CityStream);
  try {
    const data = buildNear(sh, 5, life, { tops: null, key: [0, 1, 0], depths: false, finer },
      boards, true, true, finer, finer ? { roads } : undefined)!;
    const t = { x: X, z: Z, sheet: '-1_2', k: 5, data } as Near;
    physics.add(t);
    physics.round([{ x: X + gx, z: Z + gz }]);
    physics.world.step();
    const cast = (x: number, z: number, y: number, dx: number, dy: number, dz: number, length: number, mask: number) =>
      physics.world.castRay(new RAPIER.Ray({ x: X + x, y, z: Z + z }, { x: dx, y: dy, z: dz }),
        length, true, undefined, groups(GROUP_CAR, mask))?.timeOfImpact ?? Infinity;
    const ground = (x: number, z: number) => 39 - cast(x, z, 39, 0, -1, 0, 6, GROUP_GROUND);
    const h = ground(gx, gz);
    const closed = new Closed(() => t, () => h);
    // Three points on every wall, from 10 cm outside the original
    // footprint, including the two faces that look into the gap.
    let low = Infinity, high = -Infinity, error = 0, hits = 0;
    for (const { a, c, dx, dz, L } of lines) {
      const nx = dz / L, nz = -dx / L;
      for (const t of [.1, .5, .9]) {
        const x = a + t * dx + .1 * nx, z = c + t * dz + .1 * nz;
        const y = ground(x, z), distance = cast(x, z, y + .9, -nx, 0, -nz, .14, GROUP_WALL);
        error = Math.max(error, Math.abs(distance - .1));
        low = Math.min(low, y);
        high = Math.max(high, y);
        hits++;
      }
    }
    // The cabin and the western wall of the hall stand off the street.
    // Sweep from the curb up to the framed case, then along the west side.
    let samples = 0, shoulder = Infinity, jump = 0;
    const routes = [
      [[-325, 1227], [-320, 1225], [-316, 1224.35], [-314.35, 1224.39], [-314.15, 1224.61], [-313.27, 1224.71]],
      [[-316.8, 1224.5], [-317.3, 1228], [-320.3, 1235.1], [-321, 1237]],
    ];
    for (const nodes of routes) for (let i = 1; i < nodes.length; i++) {
      const [x, z] = nodes[i - 1], dx = nodes[i][0] - x, dz = nodes[i][1] - z;
      const L = Math.hypot(dx, dz), n = Math.ceil(L / .05);
      let last = 0;
      for (let j = 0; j <= n; j++) {
        const u = x + dx * j / n, v = z + dz * j / n, y = ground(u - X, v - Z);
        const a = u - walk.x0, b = v - walk.z0;
        ok(!closed.at(u, v) && !walk.inUse(a, b) && Number.isFinite(y),
          'path ' + [u, v, y, closed.at(u, v), walk.inUse(a, b), walk.clear(a, b)]);
        shoulder = Math.min(shoulder, walk.clear(a, b) - .37, margin(u - X, v - Z) - .37);
        if (j) jump = Math.max(jump, Math.abs(y - last));
        last = y;
        samples++;
      }
    }
    let loose = Infinity, props = Infinity;
    const stuff = data.loose ?? [];
    for (let i = 0; i < stuff.length; i += PUT) {
      const [width, , depth] = KINDS[stuff[i + AT.kind]].size;
      loose = Math.min(loose, margin(stuff[i + AT.x], stuff[i + AT.z]) - Math.hypot(width, depth) * stuff[i + AT.scale] / 2);
    }
    for (let i = 0; i < data.posts.length; i += 4) {
      props = Math.min(props, margin(data.posts[i], data.posts[i + 1]) - data.posts[i + 2]);
    }
    console.log({ finer, low: round(low), high: round(high), hits, errorMM: round(1000 * error), samples,
      shoulder: round(shoulder), jumpMM: round(1000 * jump), loose: round(loose), props: round(props) });
    ok(low > 35.6 && high < 36.5 && error < .001 && hits === 24);
    ok(shoulder > .11 && jump < .16 && props > .35 && loose > .35);
  } finally {
    physics.dispose();
  }
}

const cast = new Cast(roads, new Places(index, roads), sheet,
  RELEASED.cityline ? new LevelCrossings(levelCrossings(roads, railways(index.tracks, index.lines))) : null);
for (const hour of ['dawn', 'night', 'rain']) {
  const walkers = new Set<number>(), near = new Set<number>();
  let clear = Infinity, last = new Map<number, [number, number]>();
  for (let t = 0; t <= seconds * TICKS; t++) {
    const tick = cast.at(1798099792 * TICKS + t, X + gx, Z + gz, hour);
    const next = new Map<number, [number, number]>();
    tick.ids.forEach((id, i) => {
      const x = tick.data[FIELDS * i] - X, z = tick.data[FIELDS * i + 1] - Z;
      if (Math.hypot(x - gx, z - gz) > 65) return;
      const [a, b] = last.get(id) ?? [x, z];
      next.set(id, [x, z]);
      walkers.add(id);
      const d = margin(x, z);
      if (d < 10) near.add(id);
      // Distance to a closed set is 1-Lipschitz. Even if the person
      // traversed the whole step toward the nearest wall, is there room?
      clear = Math.min(clear, d - Math.hypot(x - a, z - b) - .37);
    });
    last = next;
  }
  console.log({ hour, seconds, people: walkers.size, within10m: near.size, shoulder: round(clear) });
  ok(walkers.size > 0 && clear > 0);
}
