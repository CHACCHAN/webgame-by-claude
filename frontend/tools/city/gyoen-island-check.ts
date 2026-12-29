// bun tools/city/gyoen-island-check.ts [seconds=120]
// Collision, crossing accessibility and the swept vehicles at Gyoen-dori.
import { ok } from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { CityPhysics } from '../../src/game/city/CityPhysics';
import type { CityStream, Near } from '../../src/game/city/CityStream';
import { buildNear } from '../../src/game/city/build';
import { Floors } from '../../src/game/city/floors';
import { FLOOR, decodeRoads, decodeSheet, type CityIndex, type Sheet } from '../../src/game/city/format';
import { gyoenIsland, islandAt, islandRail } from '../../src/game/city/gyoenIslandLot';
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
import crosswalks from '../../src/game/city/people/crosswalks.json';
import stops from '../../src/game/city/traffic/busStops.json';
import { LevelCrossings, levelCrossings, cut } from '../../src/game/city/traffic/crossings';
import { CLOSED, FLEET, NIGHT } from '../../src/game/city/traffic/fleet';
import { rank } from '../../src/game/city/traffic/parking';
import { along, courseOf, lanesOf, weave, type Spot } from '../../src/game/city/traffic/paths';
import { routes } from '../../src/game/city/traffic/timetable';
import { Marks, Tracks } from '../../src/game/city/traffic/tracks';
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
const X = -384, Z = 1152, [gx, gz] = islandAt(0, 0);
const sh = withParks(withStations(decodeSheet(read('-1_2'))), parks);
ok(gyoenIsland(X, Z, sh.tiles[5]!));
const [[x0, z0], , [x1, z1]] = islandRail;
const length = Math.hypot(x1 - x0, z1 - z0), tx = (x1 - x0) / length, tz = (z1 - z0) / length;
function margin(x: number, z: number) {
  const u = (x - x0) * tx + (z - z0) * tz, d = (z - z0) * tx - (x - x0) * tz;
  return Math.hypot(Math.max(-u, 0, u - length), d) - .14;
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
    const floors = new Floors(data.floors.map((cells) => ({ cells })));
    let hits = 0, error = 0, foot = 0, tunnel = Infinity;
    const n = data.feet.length - 5;
    for (let i = n; i < data.feet.length; i++) {
      const [x, z, r] = data.posts.slice(4 * i, 4 * i + 4), y = ground(x, z);
      const lower = floors.below(x, z, y, (type) => type === FLOOR.tunnel);
      ok(lower !== null);
      tunnel = Math.min(tunnel, y - lower);
      foot = Math.max(foot, Math.abs(y - data.feet[i]));
      ok(Math.abs(margin(x, z) + r) < .00001);
      ok(closed.at(x + X, z + Z) && walk.clear(x + X - walk.x0, z + Z - walk.z0) < -.139);
      for (const side of [-1, 1]) {
        const dx = tz * side, dz = -tx * side;
        const t = cast(x - .45 * dx, z - .45 * dz, y + .42, dx, 0, dz, .5, GROUP_WALL);
        error = Math.max(error, Math.abs(t - (.45 - r)));
        hits++;
      }
    }
    let low = Infinity, high = -Infinity, samples = 0, jump = 0, shoulder = Infinity;
    // Between the beginning and end of the two zebras. This is still a
    // road for route planning, so check the body explicitly on the way.
    for (const u of [-.9, -.6, -.3, 0]) {
      let last = 0;
      for (let j = -300; j <= 230; j++) {
        const [x, z] = islandAt(u, j * .05), a = x + X, b = z + Z, y = ground(x, z);
        ok(Number.isFinite(y) && !closed.at(a, b));
        ok(cast(x, z, y + .08, 0, 1, 0, 1.76, GROUP_WALL) === Infinity);
        low = Math.min(low, y);
        high = Math.max(high, y);
        shoulder = Math.min(shoulder, walk.clear(a - walk.x0, b - walk.z0) - .37);
        if (last) jump = Math.max(jump, Math.abs(y - last));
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
    for (let i = 0; i < n * 4; i += 4) {
      props = Math.min(props, margin(data.posts[i], data.posts[i + 1]) - data.posts[i + 2]);
    }
    console.log({ finer, low: round(low), high: round(high), tunnel: round(tunnel), hits, errorMM: round(1000 * error), footMM: round(1000 * foot),
      samples, shoulder: round(shoulder), jumpMM: round(1000 * jump), loose: round(loose), props: round(props) });
    ok(low > 35.5 && high < 36.4 && error < .001 && foot < .02 && hits === 10 && tunnel > 5);
    ok(shoulder > .11 && jump < .06 && props > .35 && loose > .35);
  } finally {
    physics.dispose();
  }
}

// The continuous pipe and its five collision posts fit in one capsule.
// Compare their projections along the vehicle, across it, and normal to
// the pipe. Each positive separation is a lower bound on the true gap.
// The 16 cm radius encloses even the corners of the square stone shoes.
function separation([x, z, dx, dz]: Spot, l: number, w: number) {
  const u = X + (x0 + x1) / 2 - x, v = Z + (z0 + z1) / 2 - z;
  const c = Math.abs(tx * dx + tz * dz), s = Math.abs(tz * dx - tx * dz);
  return Math.max(Math.abs(u * dx + v * dz) - l - length / 2 * c,
    Math.abs(u * dz - v * dx) - w - length / 2 * s,
    Math.abs(u * tz - v * tx) - l * s - w * c) - .16;
}

const truck = FLEET.find((k) => k.id === 'truck')!, bus = FLEET.find((k) => k.id === 'bus')!;
for (const id of [15105, 15106, 15109]) {
  const street = roads.streets[id], line = courseOf(street);
  const n = Math.ceil(line.length / .04);
  for (const offset of lanesOf(street)[0]) {
    let centre = Infinity, goods = Infinity, coach = Infinity;
    for (let k = 0; k <= n; k++) {
      const [x, z, dx, dz] = along(line, line.length * k / n);
      const pose: Spot = [x - offset * dz, z + offset * dx, dx, dz];
      centre = Math.min(centre, margin(pose[0] - X, pose[1] - Z) + .14);
      goods = Math.min(goods, separation(pose, truck.length / 2, truck.width / 2));
      coach = Math.min(coach, separation(pose, bus.length / 2, bus.width / 2));
    }
    console.log('survey', id, round(offset), 'axis', round(centre), 'truck', round(goods), 'bus', round(coach));
    ok(Math.min(goods, coach) > .1);
  }
}

// As in the live worker, include the ranks, closed streets, rail
// crossings, bus stops and the phases of the pedestrian signals.
const ways = decodeRoads(read('roads'));
rank(ways, NIGHT);
const crossings = levelCrossings(ways, railways(index.tracks, index.lines));
const network = cut(ways, crossings);
const web = weave(network, { closed: CLOSED, crossings, nights: NIGHT, walkers: true, crosswalks, stops });
const marks = new Marks();
for (let i = -2; i <= 0; i++) for (let j = 1; j <= 3; j++) {
  const sh = sheet(i, j);
  if (sh) marks.add(i + '_' + j, withStations(sh));
}
const tracks = new Tracks(web, network, marks);
const vehicles = FLEET.map((kind) => ({
  kind, on: kind.heavy ? routes(web, kind.heavy) : null, count: 0, gap: Infinity, lane: -1,
  forced: Infinity, other: -1,
}));
const near = web.runs.map((r) => r.pieces.some(({ street }) => {
  const line = network.streets[street].line;
  for (let k = 0; k < line.length; k += 2) {
    if (Math.hypot(line[k] / 10 - X - gx, line[k + 1] / 10 - Z - gz) < 125) return true;
  }
  return false;
}));
const streetIds = (e: number) => web.runs[web.runOf[e]].pieces.map((p) => p.street).join('+');
const names = (e: number) => e < web.lanes ? streetIds(e) : streetIds(web.from[e]) + ' -> ' + streetIds(web.to[e]);
const used = new Set<number>(), lower = new Set<number>();
for (let e = 0; e < web.n; e++) {
  if (e < web.lanes ? !near[web.runOf[e]] : !near[web.runOf[web.from[e]]] && !near[web.runOf[web.to[e]]]) continue;
  const underground = e < web.lanes && web.runs[web.runOf[e]].pieces.every((p) => network.streets[p.street].level < 0);
  const n = Math.max(1, Math.ceil(web.length[e] / .04));
  for (let j = 0; j <= n; j++) {
    const pose = tracks.pose(e, web.length[e] * j / n, 0, [0, 0, 0, 1]);
    if (Math.hypot(pose[0] - X - gx, pose[1] - Z - gz) > 18) continue;
    if (underground) {
      lower.add(e);
      continue;
    }
    used.add(e);
    for (const v of vehicles) {
      // Timetable.draw can seek a way back when a truck misses its turn.
      // Stress every curve too, including the turns left off its route.
      const gap = separation(pose, v.kind.length / 2, v.kind.width / 2);
      if (gap < v.forced) v.forced = gap, v.other = e;
      if (v.on && !v.on[e]) continue;
      v.count++;
      if (gap < v.gap) v.gap = gap, v.lane = e;
    }
  }
}
console.log('surface', used.size, 'tunnel', [...lower].map(names));
ok(used.size > 0 && lower.size > 0);
for (const { kind, count, gap, lane, forced, other } of vehicles) {
  console.log(kind.id, count, round(gap), lane, names(lane));
  if (kind.heavy) console.log(kind.id, 'forced', round(forced), other, names(other));
  ok(count > 0 && gap > .1 && forced > .3, kind.id);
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
