// Road, collision and pedestrian checks used by the two landmark surveys.
// The same calculations run against each area's own entrances and road edges.
import { ok } from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { CityPhysics } from '../../src/game/city/CityPhysics';
import type { CityStream, Near } from '../../src/game/city/CityStream';
import { buildNear } from '../../src/game/city/build';
import { decodeRoads, decodeSheet, type CityIndex, type Sheet } from '../../src/game/city/format';
import { landmarksOf } from '../../src/game/city/landmarks';
import { decodeParks, withParks } from '../../src/game/city/parks';
import { Closed } from '../../src/game/city/people/closed';
import crosswalks from '../../src/game/city/people/crosswalks.json';
import { Ground, Streets } from '../../src/game/city/people/ground';
import { Places } from '../../src/game/city/people/places';
import { Cast } from '../../src/game/city/people/schedule';
import { FIELD, FIELDS, TICKS } from '../../src/game/city/people/told';
import { SHINJUKU } from '../../src/game/city/shinjuku';
import type { Plane } from '../../src/game/city/shops';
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
import { routes } from '../../src/game/city/traffic/timetable';
import { Marks, Tracks } from '../../src/game/city/traffic/tracks';
import { surveyPath } from './survey-path';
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

interface Scene {
  gx: number;
  gz: number;
  sh: Sheet;
  i: number;
  j: number;
  tiles: number[];
  walls: { kind: string; sides: Plane[] }[];
  reach: Record<string, number[]>;
  doors: {
    name: string; f: Plane; u: number; width: number; depth: number; sill: number;
    begin: number; end: number;
  }[];
  starts: number;
  turn: string;
  streets: [number, number];
  radius: number;
  views: string;
  cameras: [string, string, number][];
  checkTiles?: (tiles: Near[], ground: (x: number, z: number) => number) => void;
}

const round = (v: number) => Math.round(v * 1000) / 1000;
export const survey = (i: number, j: number) => withParks(withStations(decodeSheet(read(i + '_' + j))), parks);

export async function checkLandmark(scene: Scene) {
  const { gx, gz, sh, walls, doors } = scene;
  const si = scene.i, sj = scene.j;
  function margin(x: number, z: number) {
    // The outlines can be concave, so use parity to find the inside.
    let d = Infinity;
    for (const { sides } of walls) {
      let inside = false;
      for (const f of sides) {
        if ((f.az > z) !== (f.bz > z) && x < f.ax + (z - f.az) / (f.bz - f.az) * (f.bx - f.ax)) inside = !inside;
        const u = Math.min(f.L, Math.max(0, (x - f.bx) * f.rx + (z - f.bz) * f.rz));
        d = Math.min(d, Math.hypot(f.x(u) - x, f.z(u) - z));
      }
      if (inside) return 0;
    }
    return d;
  }
  const sheets = new Map<string, Sheet | null>();
  const sheet = (i: number, j: number) => {
    const key = i + '_' + j;
    if (!sheets.has(key)) sheets.set(key, existsSync(path(key)) ? decodeSheet(read(key)) : null);
    return sheets.get(key)!;
  };
  const walk = new Ground(si, sj, sheet, new Streets(roads));

  // Check the driver views against the painted lane offsets and curves.
  {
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
    const streets = (e: number) => web.runs[web.runOf[e]].pieces.map((p) => p.street);
    const place = surveyPath(web);
    const targets = new Set([scene.turn, ...scene.cameras.map((c) => c[1])]);
    const paths = new Map<string, number>();
    for (let e = 0; e < web.n; e++) {
      const key = place(e);
      if (!targets.has(key)) continue;
      ok(!paths.has(key), 'ambiguous path ' + key);
      paths.set(key, e);
    }
    const resolve = (key: string) => {
      const e = paths.get(key);
      ok(e !== undefined, 'missing path ' + key);
      return e;
    };
    const turn = resolve(scene.turn);
    ok(turn >= web.lanes);
    ok(streets(web.from[turn]).includes(scene.streets[0]) && streets(web.to[turn]).includes(scene.streets[1]));
    const views: [string, number[], number[]][] = JSON.parse(readFileSync('../docs/realism/views/' + scene.views + '.json', 'utf8'));
    let origin = 0, aim = 0;
    for (const [name, key, t] of scene.cameras) {
      const edge = resolve(key);
      const [, a, b] = views.find(([key]) => key === name)!;
      const [x, z, dx, dz] = tracks.pose(edge, web.length[edge] * t, 0, [0, 0, 0, 1]);
      origin = Math.max(origin, Math.hypot(x - a[0], z - a[2]));
      aim = Math.max(aim, Math.hypot(x + 45 * dx - b[0], z + 45 * dz - b[2]));
      ok(a[1] === 1.3 && b[1] === 1.9);
    }
    console.log({ turn, originMM: round(origin * 1000), aimMM: round(aim * 1000) });
    ok(origin < .008 && aim < .012);

    // Enclose the projections below 4 m (awnings, piers, lamp
    // fittings) in a capsule along each survey edge. Project each
    // vehicle onto the axes of its own rectangle and the normal of
    // that edge. A positive separation is a lower bound at this pose.
    const edges = walls.flatMap(({ kind, sides }) => sides.map((f, i) => ({
      f, x: f.x(f.L / 2), z: f.z(f.L / 2), reach: scene.reach[kind][i] ?? 0, name: kind + i,
    })));
    const vehicles = FLEET.map((kind) => ({
      kind, on: kind.heavy ? routes(web, kind.heavy) : null,
      branch: Infinity, normal: Infinity, closest: Infinity, at: '', edge: -1,
    }));
    const used = new Set<number>();
    const local = web.runs.map((r) => r.pieces.some(({ street }) => {
      const { line, level } = network.streets[street];
      if (level !== 0) return false;
      for (let k = 0; k < line.length; k += 2) if (Math.hypot(line[k] / 10 - gx, line[k + 1] / 10 - gz) < 125) return true;
      return false;
    }));
    for (let e = 0; e < web.n; e++) {
      if (e < web.lanes ? !local[web.runOf[e]] : !local[web.runOf[web.from[e]]] && !local[web.runOf[web.to[e]]]) continue;
      const n = Math.max(1, Math.ceil(web.length[e] / .04));
      for (let k = 0; k <= n; k++) {
        const [x, z, dx, dz] = tracks.pose(e, web.length[e] * k / n, 0, [0, 0, 0, 1]);
        if (e !== turn && (Math.hypot(x - gx, z - gz) > scene.radius || margin(x, z) > 14)) continue;
        used.add(e);
        for (const { f, x: cx, z: cz, reach, name } of edges) {
          const u = x - cx, v = z - cz;
          const c = Math.abs(f.rx * dx + f.rz * dz), s = Math.abs(f.nx * dx + f.nz * dz);
          const end = Math.abs(u * dx + v * dz) - c * f.L / 2;
          const flank = Math.abs(u * dz - v * dx) - s * f.L / 2;
          const normal = Math.abs(u * f.nx + v * f.nz);
          for (const body of vehicles) {
            const l = body.kind.length / 2, w = body.kind.width / 2;
            const gap = Math.max(end - l, flank - w, normal - l * s - w * c) - reach;
            if (e === turn) body.branch = Math.min(body.branch, gap);
            if (!body.on || body.on[e]) body.normal = Math.min(body.normal, gap);
            if (gap < body.closest) {
              body.closest = gap;
              body.at = name;
              body.edge = e;
            }
          }
        }
      }
    }
    console.log('surface routes', used.size);
    for (const v of vehicles) {
      const e = v.edge, where = e < web.lanes ? streets(e) : [streets(web.from[e]), streets(web.to[e])];
      console.log(v.kind.id, 'turn', round(v.branch), 'normal', round(v.normal), 'forced', round(v.closest), v.at, e, where);
      ok(Number.isFinite(v.normal) && Number.isFinite(v.branch) && v.closest > .1);
    }
  }

  await initRapier();
  for (const finer of [false, true]) {
    const physics = new CityPhysics(new Track(SHINJUKU), { land: () => sh.y } as unknown as CityStream);
    try {
      const tiles = scene.tiles.map((k) => {
        const data = buildNear(sh, k, life, { tops: null, key: [0, 1, 0], depths: false, finer },
          boards, true, true, finer, finer ? { roads } : undefined)!;
        const tile = { x: si * 512 + 128 * (k % 4), z: sj * 512 + 128 * (k >> 2), sheet: si + '_' + sj, k, data } as Near;
        physics.add(tile);
        physics.round([{ x: gx, z: gz }]);
        return tile;
      });
      physics.world.step();
      const cast = (x: number, z: number, y: number, dx: number, dy: number, dz: number, length: number, mask: number) =>
        physics.world.castRay(new RAPIER.Ray({ x, y, z }, { x: dx, y: dy, z: dz }),
          length, true, undefined, groups(GROUP_CAR, mask))?.timeOfImpact ?? Infinity;
      const ceiling = Math.max(...doors.map(({ f, sill }) => f.zero + sill)) + 3;
      const ground = (x: number, z: number) => ceiling - cast(x, z, ceiling, 0, -1, 0, 10, GROUP_GROUND);
      scene.checkTiles?.(tiles, ground);
      const closed = new Closed((x, z) => tiles.find((t) => x >= t.x && z >= t.z && x < t.x + 128 && z < t.z + 128) ?? null, ground);
      let error = 0, samples = 0, hits = 0;
      for (const { sides } of walls) for (const f of sides) {
        // From both sides. At one common boundary the other shop's
        // wall stands between the outside probe and the target edge.
        for (const t of [.16, .48, .84]) {
          const x = f.x(t * f.L, .01), z = f.z(t * f.L, .01);
          const outside = cast(x, z, f.zero + 1.3, -f.nx, 0, -f.nz, .015, GROUP_WALL);
          const inside = cast(f.x(t * f.L, -.01), f.z(t * f.L, -.01), f.zero + 1.3, f.nx, 0, f.nz, .015, GROUP_WALL);
          error = Math.max(error, Math.min(Math.abs(outside - .01), Math.abs(inside - .01)));
          hits++;
        }
      }
      const objects = tiles.flatMap(({ x, z, data }) => {
        const a: number[][] = [], loose = data.loose ?? [];
        for (let i = 0; i < loose.length; i += PUT) {
          const [w, , h] = KINDS[loose[i + AT.kind]].size;
          a.push([x + loose[i + AT.x], z + loose[i + AT.z], Math.hypot(w, h) * loose[i + AT.scale] / 2]);
        }
        for (let i = 0; i < data.posts.length; i += 4) a.push([x + data.posts[i], z + data.posts[i + 1], data.posts[i + 2]]);
        return a;
      });
      for (const { name, f, u, sill, width, begin, end } of doors) {
        let room = Infinity, space = Infinity, jump = 0, low = Infinity, high = -Infinity;
        for (const offset of [-.2, 0, .2]) {
          let last = 0;
          const n = Math.ceil((end - begin) / .025);
          for (let j = 0; j <= n; j++) {
            const d = end - (end - begin) * j / n, x = f.x(u + offset, d), z = f.z(u + offset, d), y = ground(x, z);
            const a = x - walk.x0, b = z - walk.z0;
            ok(!closed.at(x, z) && !walk.inUse(a, b) && Number.isFinite(y),
              'path ' + [x, z, y, closed.at(x, z), walk.inUse(a, b), walk.clear(a, b), d, u]);
            room = Math.min(room, walk.clear(a, b) - .37, margin(x, z) - .37);
            for (const [px, pz, r] of objects) space = Math.min(space, Math.hypot(px - x, pz - z) - .37 - r);
            if (j) jump = Math.max(jump, Math.abs(y - last));
            last = y;
            samples++;
          }
        }
        for (const offset of [-width * .45, 0, width * .45]) {
          const step = f.zero + sill - ground(f.x(u + offset, .05), f.z(u + offset, .05));
          low = Math.min(low, step);
          high = Math.max(high, step);
        }
        console.log({ finer, name, room: round(room), space: round(space), jump: round(jump), step: [round(low), round(high)] });
        ok(room > .1 && space > .025 && jump < .08 && low >= 0 && high < .07);
      }
      console.log({ hits, errorMM: round(error * 1000), samples });
      ok(hits === 3 * walls.reduce((sum, q) => sum + q.sides.length, 0) && error < .0002);
    } finally {
      physics.dispose();
    }
  }

  const cast = new Cast(roads, new Places(index, roads), sheet,
    RELEASED.cityline ? new LevelCrossings(levelCrossings(roads, railways(index.tracks, index.lines))) : null);
  for (const hour of ['dawn', 'night', 'rain']) {
    const walkers = new Set<number>(), near = new Set<number>();
    const used = new Map<string, Set<number>>();
    let clear = Infinity, jamb = Infinity, last = new Map<number, [number, number, number]>();
    for (let t = 0; t <= seconds * TICKS; t++) {
      const tick = cast.at(1798099792 * TICKS + t, gx, gz, hour);
      const next = new Map<number, [number, number, number]>();
      tick.ids.forEach((id, i) => {
        const x = tick.data[FIELDS * i], z = tick.data[FIELDS * i + 1], opacity = tick.data[FIELDS * i + FIELD.there];
        if (Math.hypot(x - gx, z - gz) > 65) return;
        const [a, b, before] = last.get(id) ?? [x, z, opacity];
        next.set(id, [x, z, opacity]);
        walkers.add(id);
        const d = margin(x, z);
        if (d < 10) near.add(id);
        // A half-second can cross a doorway. Subdivide visible motion
        // within range to 2 cm. Use the page's .24 m shoulder radius,
        // plus half the spacing, and test the jambs while entering.
        const step = Math.hypot(x - a, z - b);
        if (d > step + 1) return;
        const n = Math.max(1, Math.ceil(step / .02)), shoulder = .24 + step / (2 * n);
        for (let k = 0; k <= n; k++) {
          const s = before + (opacity - before) * k / n;
          if (s <= 0) continue;
          const px = a + (x - a) * k / n, pz = b + (z - b) * k / n;
          const distance = margin(px, pz);
          // The west lobby in Yotsuya has more than two metres of
          // covered court in front of the glass. Someone under its
          // canopy can still be fully visible beyond the survey line.
          if (s >= 9 && distance > shoulder) {
            clear = Math.min(clear, distance - shoulder);
            continue;
          }
          if (distance > shoulder) continue;
          const doorway = doors.find(({ f, u, width, depth }) => {
            const along = (px - f.bx) * f.rx + (pz - f.bz) * f.rz, outside = (px - f.bx) * f.nx + (pz - f.bz) * f.nz;
            if (Math.abs(along - u) > width / 2 || outside < -depth - (s >= 9 ? 0 : .42) || outside > shoulder) return false;
            jamb = Math.min(jamb, width / 2 - Math.abs(along - u) - shoulder);
            return true;
          });
          ok(doorway, 'closed wall ' + [hour, id, t, px, pz, s, distance]);
          if (!used.has(doorway.name)) used.set(doorway.name, new Set());
          used.get(doorway.name)!.add(id);
        }
      });
      last = next;
    }
    console.log({ hour, seconds, people: walkers.size, within10m: near.size, shoulder: round(clear), jamb: round(jamb),
      entries: Object.fromEntries([...used].map(([key, ids]) => [key, ids.size])) });
    ok(walkers.size > 0 && clear > 0 && jamb > 0);
  }

  // The two survey windows overlap here. Match every actual starting
  // point to one of the rendered thresholds, including the doorway
  // that nobody may have used in this particular four-minute interval.
  const used = new Set<string>();
  let starts = 0;
  for (const region of cast.regions.values()) if (region) {
    for (const { threshold } of region.doors) {
      if (!threshold) continue;
      const x: number = threshold.x + region.ground.x0, z: number = threshold.z + region.ground.z0;
      // An overlapping region may also contain a different landmark.
      if (Math.hypot(x - gx, z - gz) > 65) continue;
      const match: typeof doors[number] | undefined = doors.find(({ f, u, depth }) => Math.hypot(f.x(u, -depth) - x, f.z(u, -depth) - z) < .0001 &&
        Math.abs(f.nx - threshold.ux) < .00001 && Math.abs(f.nz - threshold.uz) < .00001);
      ok(match, 'unmatched threshold ' + [x, z]);
      used.add(match.name);
      starts++;
    }
  }
  console.log({ starts, doors: used.size });
  ok(starts === scene.starts && used.size === doors.length);
}
