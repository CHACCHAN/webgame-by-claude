// bun tools/city/gyoen-check.ts [seconds=120]
// Check the gate against the actual colliders, the pavement and the
// schedule of people in this neighbourhood. No renderer or database.
import { ok } from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { CityPhysics } from '../../src/game/city/CityPhysics';
import type { CityStream, Near } from '../../src/game/city/CityStream';
import { buildNear } from '../../src/game/city/build';
import { decodeRoads, decodeSheet, type CityIndex, type Sheet } from '../../src/game/city/format';
import { gateAt, gateCorners, gateParts } from '../../src/game/city/gyoenLot';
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
const X = -256, Z = 1152, [gx, gz] = gateAt(0, 0), [x1, z1] = gateAt(1, 0);
const rx = x1 - gx, rz = z1 - gz;
const sh = withParks(withStations(decodeSheet(read('-1_2'))), parks);
const gate = gateParts(X, Z, sh.tiles[6]!)!;
const margin = (x: number, z: number) => {
  const dx = x - gx, dz = z - gz;
  let d = Infinity;
  for (const part of gate) {
    const a = Math.max(0, Math.abs(dx * rx + dz * rz - part.u) - part.width / 2);
    const b = Math.max(0, Math.abs(dz * rx - dx * rz - part.d) - part.depth / 2);
    d = Math.min(d, Math.hypot(a, b));
  }
  return d;
};
const round = (v: number) => Math.round(v * 1000) / 1000;
const sheets = new Map<string, Sheet | null>();
const sheet = (i: number, j: number) => {
  const key = i + '_' + j;
  if (!sheets.has(key)) sheets.set(key, existsSync(path(key)) ? decodeSheet(read(key)) : null);
  return sheets.get(key)!;
};
const walk = new Ground(-1, 2, sheet, new Streets(roads));

// From a step beyond the kerb take the mapped path into the park,
// then start again and take the paved branch up to the glass doors.
// Use three tracks at walking width all the way through each bend.
function approach(closed: Closed, ground: (x: number, z: number) => number) {
  const ways = sh.tiles[6]!.ways!;
  const path = ways.find((w) => w.wide === 460 && w.pts[0] === 622 && w.pts[1] === 8249)!;
  const branch = ways.find((w) => w.wide === 1360 && w.pts[0] === 468 && w.pts[1] === 9388)!;
  const ring = sh.tiles[6]!.buildings[6].ring;
  const toDoor = Math.hypot(branch.pts[2] - (ring[16] + ring[18]) / 2, branch.pts[3] - (ring[17] + ring[19]) / 2);
  ok(toDoor > 95 && toDoor < 105);
  const entrance = path.pts.slice(0, 14);
  ok(entrance[12] === 1499 && entrance[13] === 11952);
  // The first 1.52 m of the mapped line include part of the carriageway.
  entrance[0] = 602;
  entrance[1] = 8400;
  for (const [name, points] of [['gate', entrance], ['centre', [...entrance.slice(0, 2), ...branch.pts]]] as const) {
    let sampled = 0, jump = 0, room = Infinity, length = 0;
    for (let i = 2; i < points.length; i += 2) {
      const [a, b, c, d] = points.slice(i - 2, i + 2).map((cm) => cm / 100);
      const dx = c - a, dz = d - b, L = Math.hypot(dx, dz), n = Math.ceil(L / .05);
      length += L;
      for (const u of [-.75, 0, .75]) {
        let last = 0;
        for (let j = 0; j <= n; j++) {
          const x = a + dx * j / n + u * dz / L, z = b + dz * j / n - u * dx / L;
          const y = ground(x, z), xx = X + x - walk.x0, zz = Z + z - walk.z0;
          ok(Number.isFinite(y) && !walk.inUse(xx, zz) && !closed.at(X + x, Z + z), name + ' ' + [x, z, y]);
          room = Math.min(room, walk.clear(xx, zz) - .37);
          if (j > 0) jump = Math.max(jump, Math.abs(y - last));
          last = y;
          sampled++;
        }
      }
    }
    console.log('approach', name, { m: round(length), sampled, shoulder: round(room), stepMM: round(jump * 1000) });
    ok(room > .05 && jump < .16);
  }
}
await initRapier();
for (const finer of [false, true]) {
  const physics = new CityPhysics(new Track(SHINJUKU), { land: () => sh.y } as unknown as CityStream);
  try {
    const data = buildNear(sh, 6, life, { tops: null, key: [0, 1, 0], depths: false, finer },
      boards, true, true, finer, finer ? { roads } : undefined)!;
    const t = { x: X, z: Z, sheet: '-1_2', k: 6, data } as Near;
    physics.add(t);
    physics.round([{ x: X + gx, z: Z + gz }]);
    physics.world.step();
    const cast = (x: number, z: number, y: number, dx: number, dy: number, dz: number, length: number, mask: number) =>
      physics.world.castRay(new RAPIER.Ray({ x: X + x, y, z: Z + z }, { x: dx, y: dy, z: dz }),
        length, true, undefined, groups(GROUP_CAR, mask))?.timeOfImpact ?? Infinity;
    const ground = (x: number, z: number) => 39 - cast(x, z, 39, 0, -1, 0, 6, GROUP_GROUND);
    const h = ground(gx, gz);
    const closed = new Closed(() => t, () => h);
    approach(closed, ground);
    // The west return abuts the mapped block wall. Both of the wall's
    // first two 0.50 m collision cylinders overlap the end of this wing.
    const joint = (x: number, z: number, r: number) =>
      r === .5 && x >= 0 && x < .5 && Math.abs(z - 115.51 - x * 1.39 / .69) < .03;
    // Real triangles are sampled rather than the lattice or the map.
    let terrain = 0, error = 0, count = 0, abuts = 0;
    for (const part of gate) {
      const corners = gateCorners(part);
      for (const [i, [x, z]] of corners.entries()) {
        const [a, b] = corners[(i + 1) % 4], L = Math.hypot(a - x, b - z);
        const nx = (b - z) / L, nz = (x - a) / L;
        const u = (x + a) / 2, v = (z + b) / 2;
        terrain = Math.max(terrain, Math.abs(ground(x, z) - h));
        // Back-to-back edges of adjoining parts need no space between them.
        if (margin(u + nx * .08, v + nz * .08) < .07) continue;
        const d = cast(u + nx * .08, v + nz * .08, h + .8, -nx, 0, -nz, .12, GROUP_WALL);
        if (part.kind === 'wing' && u < .12) {
          // The ray towards this end starts inside the adjoining wall.
          ok(d === 0 && Math.hypot(u, v - 115.51) < .42);
          abuts++;
          continue;
        }
        error = Math.max(error, Math.abs(d - .08));
        count++;
      }
    }
    ok(abuts === 1 && count === 33 && terrain < .07 && error < .001, JSON.stringify({ count, terrain, error }));
    // Walk and ray-test the centre opening and both wickets from both
    // sides. The left and right edges of the park path itself stay free.
    for (const u of [-4.1, -3.76, -2.3, -1.4, 0, 1.4, 2.3, 3.76, 4.1]) {
      for (const side of [-1, 1]) {
        const [x, z] = gateAt(u, side * 3);
        const d = cast(x, z, h + .92, side * rz, 0, -side * rx, 6, GROUP_WALL);
        ok(!Number.isFinite(d), 'blocked at ' + [u, side, d]);
      }
    }
    let pass = 0, wickets = 0;
    for (const u of [-3.975, -1.4, 0, 1.4, 3.975]) for (let i = -24; i <= 24; i++) {
      const [x, z] = gateAt(u, i / 8);
      if (!closed.at(X + x, Z + z)) {
        if (Math.abs(u) > 2) wickets++;
        else pass++;
      }
    }
    let loose = Infinity, props = Infinity, joined = 0;
    const stuff = data.loose ?? [];
    for (let i = 0; i < stuff.length; i += PUT) {
      const [width, , depth] = KINDS[stuff[i + AT.kind]].size;
      loose = Math.min(loose, margin(stuff[i + AT.x], stuff[i + AT.z]) - Math.hypot(width, depth) * stuff[i + AT.scale] / 2);
    }
    for (let i = 0; i < data.posts.length; i += 4) {
      const x = data.posts[i], z = data.posts[i + 1], r = data.posts[i + 2], gap = margin(x, z) - r;
      if (joint(x, z, r)) {
        ok(gap < 0);
        joined++;
      } else props = Math.min(props, gap);
    }
    ok(joined === 2);
    console.log({ finer, m: round(h), terrainMM: round(1000 * terrain), hits: count, errorMM: round(1000 * error),
      centre: pass + '/147', wickets: wickets + '/98', loose: round(loose), props: round(props) });
    // The half-metre raster is conservative within the 1.25 m wickets.
    // Check the narrow openings against the actual Rapier faces above.
    ok(loose > .35 && props > .35 && pass === 147);
  } finally {
    physics.dispose();
  }
}

// Keep the schedule's own source sheets. Do not send its people down
// the path by hand. Measure who actually gets near the gate and how far.
const cast = new Cast(roads, new Places(index, roads), sheet,
  RELEASED.cityline ? new LevelCrossings(levelCrossings(roads, railways(index.tracks, index.lines))) : null);
for (const u of [-3.975, -1.4, 0, 1.4, 3.975]) {
  let clearance = Infinity;
  for (let i = -60; i <= 60; i++) {
    const [x, z] = gateAt(u, i / 20);
    clearance = Math.min(clearance, walk.clear(X + x - walk.x0, Z + z - walk.z0));
  }
  console.log('gate', u, 'shoulder', round(clearance - .37));
  ok(clearance > .37);
}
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
      // traversed the whole step toward the nearest pier, is there room?
      clear = Math.min(clear, d - Math.hypot(x - a, z - b) - .37);
    });
    last = next;
  }
  console.log({ hour, seconds, people: walkers.size, within10m: near.size, shoulder: round(clear) });
  ok(walkers.size > 0 && clear > 0);
}
