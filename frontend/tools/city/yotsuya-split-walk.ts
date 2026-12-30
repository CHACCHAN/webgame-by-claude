// bun tools/city/yotsuya-split-walk.ts 1800
// Compare the pedestrian and driving tiles at both islands.
// Cycle the cast with signals and transport at three times of day.
import { createHash } from 'node:crypto';
import { ok } from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { CityPhysics } from '../../src/game/city/CityPhysics';
import type { CityStream, Near } from '../../src/game/city/CityStream';
import { buildNear } from '../../src/game/city/build';
import { decodeRoads, decodeSheet, KIND, type CityIndex, type Sheet } from '../../src/game/city/format';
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
import { markerAt, nose, signalAt, splitAxis, splitRail, verge, yotsuyaSplit } from '../../src/game/city/yotsuyaSplitLot';
import { RELEASED } from '../../src/game/release';
import { Track } from '../../src/game/track/Track';
import { GROUP_CAR, GROUP_GROUND, GROUP_WALL, RAPIER, groups, initRapier } from '../../src/game/vehicle/PhysicsWorld';

const seconds = Number(process.argv[2] ?? 1800);
ok(Number.isInteger(seconds) && seconds > 0);
const base = 'public/city/shinjuku', path = (k: string) => base + '/' + k + '.bin';
const index: CityIndex = JSON.parse(readFileSync(base + '/index.json', 'utf8'));
const read = (name: string) => gunzipSync(readFileSync(path(name)));
const roads = decodeRoads(read('roads')), parks = decodeParks(read('parks'));
const population = index.towns.map((t) => lifeOf(t.name));
const life = (i: number) => population[i] ?? .28;
const boards = { ...boardsOf(index), marks: landmarksOf(base) };
const sh = withParks(withStations(decodeSheet(read('0_2'))), parks);
const raw = sh.tiles[11]!, updated = yotsuyaSplit(raw, 384, 1280);
ok(updated !== raw);
const world = ([x, z]: number[]) => [384 + x / 100, 1280 + z / 100];
const poles = [[...world(signalAt), .12], [...world(markerAt), .192]];
const X = 514, Z = 1394.4;
const at = (u: number, v: number) => [X + (u + .25 * v) * splitAxis, Z + (v - .25 * u) * splitAxis];
const spans = updated.runs.slice(-2).flatMap(({ pts }, i) =>
  Array.from({ length: pts.length / 2 - 1 }, (_, j) => {
    const [x, z] = world(pts.slice(j * 2)), [a, b] = world(pts.slice(j * 2 + 2));
    const dx = a - x, dz = b - z, length = Math.hypot(dx, dz);
    return { x, z, ax: dx / length, az: dz / length, length, r: i ? .5 : .14 };
  }));
const margin = (x: number, z: number) => {
  let d = Infinity;
  for (const [a, b, r] of poles) d = Math.min(d, Math.hypot(x - a, z - b) - r);
  for (const e of spans) {
    const a = x - e.x, b = z - e.z, l = Math.max(0, Math.min(e.length, a * e.ax + b * e.az));
    d = Math.min(d, Math.hypot(a - l * e.ax, b - l * e.az) - e.r);
  }
  return d;
};
const round = (v: number) => +v.toFixed(4);
const sheets = new Map<string, Sheet | null>();
const sheet = (i: number, j: number) => {
  const key = i + '_' + j;
  if (!sheets.has(key)) sheets.set(key, existsSync(path(key)) ? decodeSheet(read(key)) : null);
  return sheets.get(key)!;
};

const castOnly = process.argv.includes('--cast-only');
if (!castOnly) await initRapier();
for (const finer of castOnly ? [] : [false, true]) {
  // Use the west and east worker windows. Both must see the full
  // width of the crossing and all the posts, including the beacon.
  const g = new Ground(finer ? 1 : 0, 2, sheet, new Streets(roads));
  const physics = new CityPhysics(new Track(SHINJUKU), { land: () => sh.y } as unknown as CityStream);
  try {
    let loose = Infinity;
    for (const k of [11, 15]) {
      const x = 384, z = k === 15 ? 1408 : 1280;
      const data = buildNear(sh, k, life, { tops: null, key: [0, 1, 0], depths: false, finer },
        boards, true, true, finer, finer ? { roads } : undefined)!;
      physics.add({ x, z, k, sheet: '0_2', data } as Near);
      physics.round([{ x: 483, z: 1400 }]);
      const props = data.loose ?? [];
      for (let i = 0; i < props.length; i += PUT) {
        const [w, , d] = KINDS[props[i + AT.kind]].size;
        loose = Math.min(loose, margin(x + props[i + AT.x], z + props[i + AT.z]) - Math.hypot(w, d) * props[i + AT.scale] / 2);
      }
    }
    physics.world.step();
    const ray = (x: number, y: number, z: number, dx: number, dy: number, dz: number, mask: number) =>
      physics.world.castRay(new RAPIER.Ray({ x, y, z }, { x: dx, y: dy, z: dz }),
        5, true, undefined, groups(GROUP_CAR, mask))?.timeOfImpact ?? Infinity;
    const closed = new Closed((x, z) => physics.tileAt(x, z), (x, z) => physics.tileAt(x, z) ? physics.heightAt(x, z) : null);
    for (const [x, z, r] of poles) {
      ok(g.kindAt(x - g.x0, z - g.z0) === KIND.island);
      ok(g.clear(x - g.x0, z - g.z0) < -.11 && closed.at(x, z));
      ok(Math.abs(ray(x, 33.64, z - .7, 0, 0, 1, GROUP_WALL) - .7 + r) < .002);
    }
    // An extra ring would add new path indices further along the street
    // and change the crowd. Only the surfaces and obstacles belong here.
    for (const border of [verge, nose]) {
      const [x, z] = world(border.pts.slice(-2));
      ok(!g.edges.some((e) => e.closed && Math.hypot(e.x[0] + g.x0 - x, e.z[0] + g.z0 - z) < .001));
    }
    for (const b of updated.bars.slice(5, 7)) {
      const x = 384 + b.x / 100, z = 1280 + b.z / 100;
      const zebra = g.zebras.find((q) => Math.hypot(q.x + g.x0 - x, q.z + g.z0 - z) < .001);
      ok(zebra && zebra.wide === 4 && zebra.half === b.w / 200);
    }
    let rail = 0, missing = 0, missedRays = 0, near = Infinity;
    for (const e of spans.slice(0, splitRail.pts.length / 2 - 1)) {
      for (let d = .04; d < e.length; d += .06) {
        const x = e.x + e.ax * d, z = e.z + e.az * d;
        ok(g.clear(x - g.x0, z - g.z0) < -.04);
        if (!closed.at(x, z)) missing++;
        const hit = ray(x + e.az, 33.605, z - e.ax, -e.az, 0, e.ax, GROUP_WALL);
        if (hit > 1.001) missedRays++;
        rail++;
      }
    }
    let samples = 0, rise = 0;
    for (let i = -15; i <= 15; i++) {
      let last = 0;
      for (let j = -64; j <= 145; j++) {
        const [x, z] = at(-8.7 + i / 10, j / 10);
        const y = 35 - ray(x, 35, z, 0, -1, 0, GROUP_GROUND);
        ok(Number.isFinite(y) && !closed.at(x, z), 'Zebra ' + [x, z, y]);
        near = Math.min(near, g.clear(x - g.x0, z - g.z0));
        if (last) rise = Math.max(rise, Math.abs(y - last));
        last = y;
        samples++;
      }
    }
    console.log({ finer, samples, stepMM: round(rise * 1000), near: round(near), rail, missing, missedRays, loose: round(loose) });
    ok(samples === 6510 && rise < .02 && near > .4);
    ok(!missing && !missedRays && loose > .25);
  } finally {
    physics.dispose();
    g.forget();
  }
}

const cast = new Cast(roads, new Places(index, roads), sheet,
  RELEASED.cityline ? new LevelCrossings(levelCrossings(roads, railways(index.tracks, index.lines))) : null);
for (const hour of ['dawn', 'night', 'rain']) {
  const digest = createHash('sha256');
  const walkers = new Set<number>(), near = new Set<number>(), across = new Set<number>();
  let clear = Infinity, last = new Map<number, [number, number]>();
  for (let t = 0; t <= seconds * TICKS; t++) {
    const tick = cast.at(1798099792 * TICKS + t, X, Z, hour);
    digest.update(tick.ids).update(tick.data);
    const next = new Map<number, [number, number]>();
    tick.ids.forEach((id, i) => {
      const x = tick.data[FIELDS * i], z = tick.data[FIELDS * i + 1];
      if (Math.hypot(x - X, z - Z) > 65) return;
      const [a, b] = last.get(id) ?? [x, z];
      next.set(id, [x, z]);
      walkers.add(id);
      const d = margin(x, z);
      if (d < 10) near.add(id);
      if (Math.hypot(x - 505, z - 1395) < 2) across.add(id);
      clear = Math.min(clear, d - Math.hypot(x - a, z - b) - .37);
    });
    last = next;
  }
  console.log({ hour, seconds, people: walkers.size, within10m: near.size, across: across.size, shoulder: round(clear) });
  console.log('Cast', hour, digest.digest('hex'));
  ok(walkers.size > 0 && clear > 0);
}
