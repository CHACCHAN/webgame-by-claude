// bun tools/city/gyoen-tunnel-check.ts [seconds=120]
// Run on the integrated city. Tests the traffic paths, including the
// corrected short connections between the ramps and the westbound bore.
import { ok } from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { CityPhysics } from '../../src/game/city/CityPhysics';
import type { CityStream, Near } from '../../src/game/city/CityStream';
import { buildNear } from '../../src/game/city/build';
import { decodeRoads, decodeSheet, KIND, PROP, TREE, type CityIndex, type Sheet } from '../../src/game/city/format';
import { joinGyoenCut } from '../../src/game/city/gyoenTunnelLot';
import { landmarksOf } from '../../src/game/city/landmarks';
import { decodeParks, withParks } from '../../src/game/city/parks';
import { Closed } from '../../src/game/city/people/closed';
import crosswalks from '../../src/game/city/people/crosswalks.json';
import { Places } from '../../src/game/city/people/places';
import { Cast } from '../../src/game/city/people/schedule';
import { FIELDS, TICKS } from '../../src/game/city/people/told';
import { THING } from '../../src/game/city/planting';
import { SHINJUKU } from '../../src/game/city/shinjuku';
import { boardsOf } from '../../src/game/city/signs';
import { withStations } from '../../src/game/city/stations';
import { AT, KINDS, PUT } from '../../src/game/city/things/kinds';
import { lifeOf } from '../../src/game/city/towns';
import stops from '../../src/game/city/traffic/busStops.json';
import { LevelCrossings, cut, levelCrossings } from '../../src/game/city/traffic/crossings';
import { CLOSED, FLEET, NIGHT } from '../../src/game/city/traffic/fleet';
import { rank } from '../../src/game/city/traffic/parking';
import { weave } from '../../src/game/city/traffic/paths';
import { railways } from '../../src/game/city/traffic/rails';
import { Marks, Tracks } from '../../src/game/city/traffic/tracks';
import { Solids } from '../../src/game/city/mesh';
import { addPortals, frontsOf } from '../../src/game/city/tunnels';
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

const si = 0, sj = 2;
const ways = decodeRoads(read('roads'));
rank(ways, NIGHT);
const crossings = levelCrossings(ways, railways(index.tracks, index.lines));
const network = cut(ways, crossings);
const web = weave(network, { closed: CLOSED, crossings, nights: NIGHT, walkers: true, crosswalks, stops });
const marks = new Marks();
for (let i = si - 1; i <= si + 2; i++) for (let j = sj - 1; j <= sj + 1; j++) {
  const name = i + '_' + j;
  // withStations mutates its sheet. Keep the worker's survey intact.
  if (existsSync(path(name))) marks.add(name, withStations(decodeSheet(read(name))));
}
const tracks = new Tracks(web, network, marks);

const round = (v: number) => Math.round(v * 1000) / 1000;
const views: [string, number[], number[]][] = JSON.parse(readFileSync('../docs/realism/views/gyoen-tunnel.json', 'utf8'));
// Weaver indices move whenever traffic changes, even in another part of
// town. Select each lane by its surveyed street and each way by both ends.
function lane(street: number, slot: number) {
  const runs = web.runs.filter(r => r.pieces.some(p => !p.back && p.street === street));
  ok(runs.length === 1 && slot < runs[0].lanes, 'Missing or ambiguous lane ' + [street, slot]);
  return runs[0].first + slot;
}
function join(from: number, to: number) {
  const ways: number[] = [];
  for (let e = web.lanes; e < web.n; e++) if (web.from[e] === from && web.to[e] === to) ways.push(e);
  ok(ways.length === 1, 'Missing or ambiguous way ' + [from, to]);
  return ways[0];
}
const left = lane(15497, 0), right = lane(15497, 1), split = join(lane(15518, 2), right);
const bore = [lane(15834, 0), lane(15834, 1)], exit = [lane(15097, 0), lane(15097, 1)];
const east = exit.map((e, i) => join(e, lane(15490, i)));
const cameras = [
  [split, 0], [split, .5], [split, 1], [right, .33], [left, .37], [left, .67],
  [right, .735], [right, .875], [right, .975], [left, .97], [bore[1], .005], [bore[0], .012],
  [bore[1], .022], [exit[0], .951], [exit[1], .972], [exit[0], .985], [exit[1], .992], [east[1], .39],
];
let eye = 0, aim = 0;
for (const [i, [e, t]] of cameras.entries()) {
  const [, a, b] = views[i];
  const [x, z, dx, dz] = tracks.pose(e, web.length[e] * t, 0, [0, 0, 0, 1]);
  eye = Math.max(eye, Math.hypot(a[0] - x, a[2] - z));
  aim = Math.max(aim, Math.hypot(b[0] - x - dx * 45, b[2] - z - dz * 45));
}
console.log({ cameras: cameras.length, eyeMM: round(eye * 1000), aimMM: round(aim * 1000) });
ok(eye < .001 && aim < .001);

const sh = withParks(withStations(decodeSheet(read('0_2'))), parks);
const front = frontsOf(sh.tiles[15]!.parts)[0];
const X = 384 + front.x, Z = 1408 + front.z, { dx, dz, y: Y } = front;
const pos = (u: number, v: number) => [X - u * dz + v * dx, Z + u * dx + v * dz];
const local = (x: number, z: number) => [(z - Z) * dx - (x - X) * dz, (x - X) * dx + (z - Z) * dz];
const portal = { corner: [384, 1408] as const, solids: new Solids(), low: new Solids(), stops: [] as number[] };
addPortals(portal, [front], () => 0);
const main = portal.solids.buffers(), little = portal.low.buffers();
const walls: number[][] = [];
for (let i = 0; i < portal.stops.length; i += 6) {
  const [x, z, a, b] = portal.stops.slice(i, i + 4);
  walls.push([x + 384, z + 1408, a + 384, b + 1408]);
}
console.log({ triangles: (main.index.length + little.index.length) / 3, walls: walls.length });
function margin(x: number, z: number) {
  let d = Infinity;
  for (const [a, b, c, f] of walls) {
    const r = c - a, w = f - b, u = x - a, v = z - b;
    const t = Math.max(0, Math.min(1, (u * r + v * w) / (r * r + w * w)));
    d = Math.min(d, Math.hypot(u - r * t, v - w * t));
  }
  return d;
}
const close: number[][] = [];
const kerb = joinGyoenCut(sh, 15, sh.tiles[15]!).borders.find((b) =>
  b.left === KIND.road && b.right === KIND.tiled && b.pts[0] === 4940 && b.pts[1] === 1341)!;
const curb = Array.from({ length: 8 }, (_, i) =>
  kerb.pts.slice(i * 2, i * 2 + 4).map((v, j) => v / 100 + (j % 2 ? 1408 : 384)));

await initRapier();
for (const finer of [false, true]) {
  const physics = new CityPhysics(new Track(SHINJUKU), { land: () => sh.y } as unknown as CityStream);
  let loose = Infinity, posts = Infinity;
  try {
    for (const k of [15, 11]) {
      const x = 384, z = k === 15 ? 1408 : 1280;
      const data = buildNear(sh, k, life, { tops: null, key: [0, 1, 0], depths: false, finer },
        boards, true, true, finer, finer ? { roads } : undefined)!;
      physics.add({ x, z, k, sheet: '0_2', data } as Near);
      physics.round([{ x: X, z: Z }]);
      const props = data.loose ?? [];
      for (let i = 0; i < props.length; i += PUT) {
        const [w, , d] = KINDS[props[i + AT.kind]].size;
        loose = Math.min(loose, margin(x + props[i + AT.x], z + props[i + AT.z]) - Math.hypot(w, d) * props[i + AT.scale] / 2);
      }
      for (let i = 0; i < data.posts.length; i += 4) {
        posts = Math.min(posts, margin(x + data.posts[i], z + data.posts[i + 1]) - data.posts[i + 2]);
      }
      if (!finer) continue;
      for (let i = 0; i < data.stops.length; i += 6) {
        const [a, b, c, d, low, high] = data.stops.slice(i, i + 6);
        const [u, v] = local(a + x, b + z);
        if (high < Y + .16 || low > Y + 3.26 || Math.abs(u) > 13 || v > 4 || v < -26) continue;
        close.push([a + x, b + z, c + x, d + z]);
      }
    }
    physics.world.step();
    const cast = (x: number, y: number, z: number, dx: number, dy: number, dz: number, length: number, mask: number) =>
      physics.world.castRay(new RAPIER.Ray({ x, y, z }, { x: dx, y: dy, z: dz }),
        length, true, undefined, groups(GROUP_CAR, mask))?.timeOfImpact ?? Infinity;
    const closed = new Closed((x, z) => physics.tileAt(x, z), (x, z) => physics.tileAt(x, z) ? physics.heightAt(x, z) : null);
    // Left edge of the road and the walk behind the wire. Look at
    // the summit as well as the approach, where the old gutter
    // rose over 40 cm in less than a metre.
    let shoulder = 0, rise = 0, open = 0, blocked = 0;
    for (let i = 0; i <= 12; i++) {
      let last = 0;
      for (let j = 0; j <= 230; j++) {
        const s = 1 + j * .05;
        const [x, z] = pos(-9.4 + .042 * s + .15 + .1 * i, -s);
        const y = Y + 1.2 - cast(x, Y + 1.2, z, 0, -1, 0, 2, GROUP_GROUND);
        ok(y > Y + .23 && y < Y + .67, 'kerb ' + [x, z, y]);
        if (last) rise = Math.max(rise, Math.abs(y - last));
        last = y;
        shoulder++;
      }
    }
    for (let j = 0; j < 140; j++) {
      const s = 5 + j * .05;
      const [x, z] = pos(-10.65, -s);
      if (!closed.at(x, z) && margin(x, z) > .6) open++;
      const [a, b] = pos(-9.36 + .028 * (s + .28), -s);
      if (closed.at(a, b)) blocked++;
    }
    console.log({ finer, shoulder, riseMM: round(rise * 1000), open, blocked });
    ok(rise < .006 && open === 140 && blocked === 140);
    // An oblique view suggested the shrubs might be suspended
    // above the northern bank. Check their origins on its mesh.
    const bank = physics.tileAt(X, Z - 10)!;
    let shrubs = 0, high = -Infinity, low = Infinity;
    for (let i = 0; i < bank.data.things.length; i += THING) {
      const q = bank.data.things;
      if (q[i] !== PROP.tree || (q[i + 5] >> 3) !== TREE.shrub) continue;
      const x = bank.x + q[i + 1], z = bank.z + q[i + 3], [u, v] = local(x, z);
      if (u < 5 || u > 28 || v < -17 || v > 16) continue;
      const y = Y + 8 - cast(x, Y + 8, z, 0, -1, 0, 10, GROUP_GROUND);
      high = Math.max(high, q[i + 2] - y);
      low = Math.min(low, q[i + 2] - y);
      shrubs++;
    }
    console.log({ shrubs, high: round(high), low: round(low) });
    ok(shrubs > 0 && high <= .01 && low > -.4);
    let hits = 0, missed = 0, error = 0, step = 0, delta = 0, samples = 0;
    for (const [a, b, c, d] of walls) {
      const L = Math.hypot(c - a, d - b), nx = (d - b) / L, nz = (a - c) / L;
      for (const t of [.2, .5, .8]) {
        const x = a + (c - a) * t, z = b + (d - b) * t;
        const distance = (s: number) => cast(x + .09 * nx * s, Y + 1.5, z + .09 * nz * s, -nx * s, 0, -nz * s, .14, GROUP_WALL);
        error = Math.max(error, Math.min(Math.abs(distance(1) - .09), Math.abs(distance(-1) - .09)));
        hits++;
      }
    }
    for (const side of [-1, 1]) for (let i = 0; i <= 130; i++) {
      let last = 0;
      for (let j = 0; j <= 100; j++) {
        const [x, z] = pos(side * (2.5 + i * .05), -1 + j * .05);
        const y = Y + 1.2;
        const height = y - cast(x, y, z, 0, -1, 0, 2, GROUP_GROUND);
        const surface = physics.surface(x, z, y);
        if (!Number.isFinite(height) || surface === null) missed++;
        else {
          if (last) step = Math.max(step, Math.abs(height - last));
          delta = Math.max(delta, Math.abs(height - surface));
        }
        samples++;
        last = height;
      }
    }
    console.log({ finer, samples, missed, hits, errorMM: round(error * 1000), step: round(step), delta: round(delta), loose: round(loose), posts: round(posts) });
    ok(hits === 57 && error < .001 && missed === 0 && step < .02 && delta < .04 && loose > .5 && posts > .5);
  } finally {
    physics.dispose();
  }
}

// Each 4 cm (or less), project the body onto its axes and the
// wall's normal. Include a direct run as well as three distances
// over which a lane offset can be eased out on leaving a turn.
const approach = tracks as Tracks & { entry?: (e: number, by: number) => number };
ok(approach.entry, 'The traffic corrections for 15497 → 15834 are required for the lane sweep.');
for (const turn of [join(left, bore[0]), join(right, bore[1]), ...east]) {
  const prev = web.from[turn], next = web.to[turn], offset = web.aside[turn], start = approach.entry(turn, offset);
  const gaps = FLEET.map(() => Infinity), wallsAndKerb = close.concat(curb);
  let gutter = Infinity;
  let samples = 0;
  for (const e of [prev, turn, next]) {
    const span = Math.min(36, web.length[e]), n = Math.max(1, Math.ceil(span / .04));
    for (let i = 0; i <= n; i++) {
      const d = (e === prev ? web.length[e] - span : 0) + span * i / n;
      for (const L of e === next && start ? [0, 9 + 3 * Math.abs(offset), 25, 45] : [0]) {
        const t = L ? Math.min(1, d / L) : 1;
        const side = start * (1 - t * t * (3 - 2 * t)), slope = L ? -start * 6 * t * (1 - t) / L : 0;
        const [x, z, ax, az] = tracks.pose(e, d, side, [0, 0, 0, 1]);
        const m = Math.hypot(1, slope), fx = (ax - az * slope) / m, fz = (az + ax * slope) / m;
        samples++;
        for (let j = 0; j < wallsAndKerb.length; j++) {
          const [a, b, c, f] = wallsAndKerb[j];
          const len = Math.hypot(c - a, f - b), rx = (c - a) / len, rz = (f - b) / len;
          const u = x - (a + c) / 2, v = z - (b + f) / 2;
          const cos = Math.abs(rx * fx + rz * fz), sin = Math.abs(-rz * fx + rx * fz);
          const fore = Math.abs(u * fx + v * fz) - cos * len / 2;
          const flank = Math.abs(u * fz - v * fx) - sin * len / 2;
          const along = Math.abs(-u * rz + v * rx);
          for (let k = 0; k < FLEET.length; k++) {
            const l = FLEET[k].length / 2, w = FLEET[k].width / 2;
            const gap = Math.max(fore - l, flank - w, along - l * sin - w * cos);
            if (j < close.length) gaps[k] = Math.min(gaps[k], gap);
            else gutter = Math.min(gutter, gap);
          }
        }
      }
    }
  }
  const gap = (id: string) => round(gaps[FLEET.findIndex((k) => k.id === id)]);
  console.log({ turn, samples, walls: close.length, vehicles: gaps.length, gutter: round(gutter), min: round(Math.min(...gaps)), bus: gap('bus'), truck: gap('truck') });
  ok(gutter > .25 && gaps.every((v) => Number.isFinite(v) && v > .25));
}

const sheets = new Map<string, Sheet | null>();
const sheet = (i: number, j: number) => {
  const key = i + '_' + j;
  if (!sheets.has(key)) sheets.set(key, existsSync(path(key)) ? decodeSheet(read(key)) : null);
  return sheets.get(key)!;
};

const cast = new Cast(roads, new Places(index, roads), sheet,
  RELEASED.cityline ? new LevelCrossings(levelCrossings(roads, railways(index.tracks, index.lines))) : null);
for (const hour of ['dawn', 'night', 'rain']) {
  const walkers = new Set<number>(), near = new Set<number>();
  let clear = Infinity, last = new Map<number, [number, number]>();
  for (let t = 0; t <= seconds * TICKS; t++) {
    const tick = cast.at(1798099792 * TICKS + t, X, Z, hour);
    const next = new Map<number, [number, number]>();
    tick.ids.forEach((id, i) => {
      const x = tick.data[FIELDS * i] - X, z = tick.data[FIELDS * i + 1] - Z;
      if (Math.hypot(x, z) > 65) return;
      const [a, b] = last.get(id) ?? [x, z];
      next.set(id, [x, z]);
      walkers.add(id);
      const d = margin(x + X, z + Z);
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
