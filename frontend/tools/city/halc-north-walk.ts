// bun --smol tools/city/halc-north-walk.ts [seconds] [--start=1798099792] [--fps=20] [--before] [--entry=33.6] [--street] [--trace=ID] [--hour=night] [--slide] [--profile] [--neighbours] [--no-rank] [--frames] [--control] [--pairs] [--detail=3] [--traffic]
// Follow both regions together. The local avoidance pass sees the actual
// GLB records, including parking exclusions. --traffic adds moving vehicles. No player.
// Measure shoulders against the closed collision volumes used by Things.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Near } from '../../src/game/city/CityStream';
import { buildNear } from '../../src/game/city/build';
import { onDoorstep } from '../../src/game/city/doorSteps';
import { KIND, type CityIndex } from '../../src/game/city/format';
import { edge } from '../../src/game/city/halcParts';
import { isHalc } from '../../src/game/city/halcPlan';
import { NORTH_ENTRIES } from '../../src/game/city/halcService';
import { tileOf } from '../../src/game/city/ground';
import { addBuilding, Walls, type HouseOut } from '../../src/game/city/houses';
import { Solids } from '../../src/game/city/mesh';
import { rowsOf } from './halc-cycle-paving';
import { crosses, outlines } from './halc-cycle-mesh';
import { northProfile } from './halc-north-shell';
import { landmarksOf } from '../../src/game/city/landmarks';
import { Closed } from '../../src/game/city/people/closed';
import { DECK, FIELD, FIELDS, TICKS } from '../../src/game/city/people/told';
import { Round, standingOf } from '../../src/game/city/people/round';
import { Walkers } from '../../src/game/city/people/Walkers';
import { boardsOf } from '../../src/game/city/signs';
import { Things } from '../../src/game/city/things/Things';
import { AT, KINDS, PUT } from '../../src/game/city/things/kinds';
import { pack, readParts } from '../../src/game/city/things/shapes';
import { lifeOf } from '../../src/game/city/towns';
import { CLOSED, FLEET, NIGHT } from '../../src/game/city/traffic/fleet';
import { park, rank, strips } from '../../src/game/city/traffic/parking';
import { initRapier } from '../../src/game/vehicle/PhysicsWorld';
import { surveyPeople } from './people-survey';
import { World } from './ride-world';

const args = process.argv.slice(2);
const seconds = Number(args.find(a => !a.startsWith('--')) ?? 720);
const value = (key: string, v: number) => Number(args.find(a => a.startsWith('--' + key + '='))?.split('=')[1] ?? v);
const detail = value('detail', 3);
assert(Number.isInteger(detail) && detail >= 0 && detail <= 3);
const start = value('start', 1798099792), fps = value('fps', 20), before = args.includes('--before');
const entry = value('entry', 0);
const street = args.includes('--street'), watch = value('trace', 0);
const frames: [string, number[], number[], { clock: number; tod: string[] }][] = args.includes('--frames')
  ? JSON.parse(readFileSync('../docs/realism/views/halc-cycles.json', 'utf8')) : [];
const timeOfDay = args.find(a => a.startsWith('--hour='))?.slice(7);
if (timeOfDay) assert(['dawn', 'night', 'rain'].includes(timeOfDay));
if (entry !== 0) assert(NORTH_ENTRIES.some(([u]) => u === entry), 'Unknown entry');
for (const n of [start, fps, seconds]) assert(Number.isSafeInteger(n) && n > 0);
const eye = { x: -1034, y: 38, z: 801 }, origin = new THREE.Vector3(eye.x, eye.y, eye.z);
await initRapier();
const world = new World(), physics = world.physics;
const hall = world.sheet('-3_1')!.tiles[11]!.buildings[14];
assert(isHalc(hall));
for (const [x, z] of [[eye.x, eye.z], [-993, 856], [-991, 810], [-1053, 790], [-1070, 810]]) assert(world.round(x, z));
const ring = hall.ring.map(p => p / 100);
const { h } = tileOf(world.sheet('-3_1')!, 11);
const out: HouseOut = { walls: new Walls(), solids: new Solids(), low: new Solids(),
  stops: [], names: new Map(), glows: [], corner: [-1152, 768] };
addBuilding(out, hall, h, .3, { kind: () => KIND.lot, y: (x, z) => h.at(x * 100, z * 100) / 100 });
const shell = northProfile(out, ring), lane = rowsOf(edge(ring, 10));

// Use the same wall / post raster as People. It decides which side of a
// loose fitting the walker can take, even in the absence of traffic.
const closed = new Closed((x, z) => physics.tileAt(x, z), (x, z) => physics.heightAt(x, z));
const model = new Uint8Array(readFileSync('public/models/things/things.glb'));
const parts = readParts((await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(model.buffer, '')).scene);
const shapes = pack(parts);
const picture = () => ({ width: 8, height: 8 }) as unknown as ImageBitmap;
const things = new Things({ shapes, colour: picture(), surface: picture() }, { detail, shadows: true });
const dir = 'public/city/shinjuku', index = JSON.parse(readFileSync(dir + '/index.json', 'utf8')) as CityIndex;
const towns = index.towns.map(t => lifeOf(t.name));
const boards = { ...boardsOf(index), marks: landmarksOf(dir) };
const { roads } = surveyPeople();
if (FLEET.some(k => k.waits)) rank(roads, NIGHT);
const shut = strips(roads, index.tracks.filter(t => t.level >= 0).map(t => t.pts), CLOSED);
for (const east of [false, true]) {
  const sheet = structuredClone(world.sheet(east ? '-2_1' : '-3_1')!), k = east ? 8 : 11;
  // Use the original loose draws. A one-centimetre roof change disables
  // the custom front without touching the outline, time, seed or roads.
  if (!east && before) sheet.tiles[k]!.buildings[14].roofs[3].ring[0]++;
  const data = buildNear(sheet, k, t => towns[t] ?? .3, undefined, boards, true, detail > 0, detail === 3,
    detail > 1 ? { roads } : undefined)!;
  if (street) {
    const x = east ? -1024 : -1152, f = edge(ring, 10);
    lane.add(data.ground, data.solid, x);
    for (let j = 0; j < data.posts.length; j += 4) {
      const dx = data.posts[j] + x + 1152 - f.bx, dz = data.posts[j + 1] - f.bz;
      const u = f.rx * dx + f.rz * dz, d = f.nx * dx + f.nz * dz;
      if (d > 0 && d < 4 && u > -1 && u < f.L + 1)
        console.log('post', u.toFixed(3), d.toFixed(3), data.posts[j + 2].toFixed(3), data.posts[j + 3]);
    }
    for (const b of sheet.tiles[k]!.borders)
      if (b.left === KIND.road || b.right === KIND.road)
        for (let i = 0; i + 3 < b.pts.length; i += 2) {
          const dx = b.pts[i] / 100 + x + 1152 - f.bx, dz = b.pts[i + 1] / 100 - f.bz;
          const u = f.rx * dx + f.rz * dz, d = f.nx * dx + f.nz * dz;
          if (d > 0 && d < 4 && u > -1 && u < f.L + 1)
            console.log('border', u.toFixed(3), d.toFixed(3), ...b.pts.slice(i, i + 4));
        }
  }
  // Optimistic estimate only. Translate the bicycle's collision box
  // as close as possible to the kerb without rotating it. Ignore poles,
  // other bicycles and the grade. The real placement has less freedom.
  if (args.includes('--slide')) {
    assert(street && detail > 0);
    const list = data.loose!, f = edge(ring, 10);
    for (let j = 0; j < list.length; j += PUT) {
      const k = KINDS[list[j + AT.kind]];
      if (k.id !== 'bicycle' && k.id !== 'mama') continue;
      const dx = list[j + AT.x] - f.bx + (east ? 128 : 0), dz = list[j + AT.z] - f.bz;
      const u = f.rx * dx + f.rz * dz, d = f.nx * dx + f.nz * dz;
      if (d < 1.23 || d > 3.2 || u < 0 || u > f.L) continue;
      const half = list[j + AT.scale] / 2, turn = list[j + AT.turn];
      const s = Math.sin(turn), c = Math.cos(turn);
      let shift = Infinity;
      for (const w of [-k.size[0], k.size[0]]) for (const l of [-k.size[2], 0, k.size[2]]) {
        const a = (c * w + s * l) * half, b = (c * l - s * w) * half;
        const { kerb } = lane.at(u + f.rx * a + f.rz * b);
        shift = Math.min(shift, kerb - d - f.nx * a - f.nz * b);
      }
      if (!Number.isFinite(shift)) continue;
      shift = Math.max(0, shift - .001);
      console.log('slide', u.toFixed(3), shift.toFixed(4));
      list[j + AT.x] += f.nx * shift;
      list[j + AT.z] += f.nz * shift;
    }
  }
  things.parked(park(sheet, roads, shut).stands);
  things.add({ key: east ? '-8,6' : '-9,6', x: east ? -1024 : -1152, z: 768, data } as Near);
  things.update(0, origin);
  console.log(east ? 'east' : 'west', (data.loose?.length ?? 0) / PUT);
}
assert.equal(things.count.full, 0);

const round = (v: number) => +v.toFixed(5);
if (street) for (let u = .25; u < 60; u += .5) {
  const { kerb, inner, outer, warn } = lane.at(u);
  console.log('paving', u, ...[kerb, inner, outer, warn].map(round));
}
const body = outlines(parts, things);
if (args.includes('--traffic')) assert(street && detail === 3, 'Use --street and highest detail with --traffic');
const fleet = args.includes('--traffic') ? await (await import('./halc-cycle-traffic')).vehicleSurvey(world, origin, fps) : undefined;
const reached = new Set<number>();
for (const hour of ['night', 'dawn', 'rain']) {
  if (timeOfDay && hour !== timeOfDay) continue;
  things.dress({ night: hour === 'night' ? 1 : 0, rain: hour === 'rain' ? 1 : 0 });
  things.update(0, origin);
  const items: number[] = [];
  things.near(-1089, 794, -987, 838, items);
  const sides = [6, 10].map(side => {
    const f = edge(ring, side);
    const props = items.map(i => {
      const dx = things.x[i] - f.bx + 1152, dz = things.z[i] - f.bz - 768;
      const u = f.rx * dx + f.rz * dz, d = f.nx * dx + f.nz * dz;
      const turn = things.at(i, AT.turn), scale = things.at(i, AT.scale), k = KINDS[things.kind[i]];
      const h = k.size[1] * scale, w = k.size[0] * scale / 2, l = k.size[2] * scale / 2;
      return { i, name: k.id, u, d, w, l, h, s: Math.sin(turn), c: Math.cos(turn),
        gap: Infinity, hits: 0, who: [] as number[], mesh: 0, walkers: new Set<number>() };
    }).filter(p => p.d >= -.1 && p.d <= 3.2 && p.u >= -.25 && p.u <= f.L + .25);
    return { side, f, props };
  });

  if (args.includes('--neighbours')) {
    const cycles = sides[1].props.filter(p => p.name === 'bicycle' || p.name === 'mama');
    let tested = 0, count = 0;
    for (const a of cycles) for (const b of cycles) {
      if (a.i >= b.i || Math.abs(a.u - b.u) > 2.2) continue;
      tested++;
      const p = crosses(body(a.i).faces, body(b.i).faces);
      if (p) {
        console.log(hour, 'intersect', round(a.u), round(b.u), p.toArray().map(round));
        count++;
      }
    }
    console.log(hour, 'neighbours', cycles.length, tested, count);
  }

  const visitors = new Set<number>(), last = new Map<number, { u: number; d: number; frame: number }>();
  const peers: { id: number; u: number; d: number }[] = [];
  let pairs = 0, close = 0, crowd = 0, road = 0, feet = 0, steps = 0, jumps = 0, top = 0, sideways = 0, distance = 0;
  if (street) for (const p of sides[1].props) {
    if (p.d < 1.23) continue;
    const { f } = sides[1];
    const m = body(p.i);
    let min = Infinity, max = -Infinity, road = Infinity, tactile = Infinity;
    m.visit(v => {
      const d = p.d + (v.x - m.at.x) * f.nx + (v.z - m.at.z) * f.nz;
      min = Math.min(min, d);
      max = Math.max(max, d);
      const u = p.u + (v.x - m.at.x) * f.rx + (v.z - m.at.z) * f.rz;
      const { kerb, outer } = lane.at(u);
      road = Math.min(road, kerb - d);
      tactile = Math.min(tactile, d - outer);
    });
    console.log(hour, 'prop', p.name, p.i, round(p.u), round(p.d), round(min), round(max),
      round(p.s * f.rx + p.c * f.rz), round(p.s * f.nx + p.c * f.nz), things.at(p.i, AT.when), round(road), round(tactile));
  }
  const traffic = fleet?.(sides[1].props.map(p => ({
    ...p, x: things.x[p.i], y: things.y[p.i], z: things.z[p.i],
  })));
  const { cast } = surveyPeople();
  const people = new Walkers({
    surface: (x, z, h) => physics.surface(x, z, h) ?? world.heightAt(x, z) ?? 0,
    land: (x, z) => physics.heightAt(x, z), kindAt: (x, z) => physics.kindAt(x, z), closed: closed.at,
  });
  people.share = [.2, .5, .8, 1][detail]; // People.ts
  people.unseen = true;
  const visible = standingOf(things);
  const f = sides[1].f;
  const local = (x: number, z: number) => {
    const dx = x + 1152 - f.bx, dz = z - 768 - f.bz;
    return { u: f.rx * dx + f.rz * dz, d: f.nx * dx + f.nz * dz };
  };
  people.round.standing = args.includes('--no-rank') ? (x, z, out) => {
    visible(x, z, out);
    for (let i = out.length - 6; i >= 0; i -= 6) {
      const { u, d } = local(out[i], out[i + 1]);
      if (u >= 0 && u <= f.L && d >= 1.23 && d <= 2.9) out.splice(i, 6);
    }
  } : visible;
  let compared = 0, elsewhere = 0, different = 0;
  if (args.includes('--control')) {
    // Move this same street and all queries to the other side of the
    // origin to run the ordinary Round pass, including doors and posts.
    const dx = 1024, standing = people.round.standing;
    const base = new Round({
      surface: (x, z, h) => physics.surface(x - dx, z, h) ?? world.heightAt(x - dx, z) ?? 0,
      land: (x, z) => physics.heightAt(x - dx, z), kindAt: (x, z) => physics.kindAt(x - dx, z),
      closed: (x, z) => closed.at(x - dx, z),
    });
    const here = { x: 0, z: 0, heading: 0 };
    let hasRank = false;
    base.standing = (x, z, out) => {
      standing(x - dx, z, out);
      for (let i = 0; i < out.length; i += 6) {
        const { u, d } = local(out[i], out[i + 1]);
        hasRank ||= u >= 0 && u <= f.L && d >= 1.23 && d <= 2.9;
        out[i] += dx;
      }
    };
    const aside = people.round.aside.bind(people.round);
    people.round.aside = way => {
      const by = aside(way);
      if (!way(0, here)) return by;
      hasRank = false;
      const other = base.aside((step, p) => {
        if (!way(step, p)) return false;
        p.x += dx;
        return true;
      });
      compared++;
      if (!hasRank) elsewhere++;
      if (Math.abs(by - other) > 1e-6) {
        different++;
        assert(hasRank && !args.includes('--no-rank'), 'Unrelated path ' + [here.x, here.z, by, other].join('/'));
      }
      return by;
    };
  }
  const bins = new Map<string, number>();
  if (args.includes('--profile')) {
    for (const u of [2.5, 5.5, 6.25, 6.5, 6.75, 7, 12, 18, 22, 27, 29]) {
      console.log('across', u, ...[.48, .56, .60, .66, .7, .75, .80, .85, .90, .95, 1, 1.1].map(d => {
        const x = f.bx + f.rx * u + f.nx * d - 1152, z = f.bz + f.rz * u + f.nz * d + 768;
        return [physics.kindAt(x, z), Number(closed.at(x, z))].join('/');
      }));
    }
    const aside = people.round.aside.bind(people.round);
    const here = { x: 0, z: 0, heading: 0 };
    people.round.aside = way => {
      const by = aside(way);
      if (!way(0, here)) return by;
      const { u, d } = local(here.x, here.z);
      const h = Math.sin(here.heading) * f.rx + Math.cos(here.heading) * f.rz;
      if (u >= 1 && u < f.L && d > 0 && d <= 3.3 && Math.abs(h) > .7) {
        const key = [Math.floor(u / 10), Math.sign(h), Math.round(d * 10), Math.round((d - by * h) * 10)].join(' ');
        bins.set(key, (bins.get(key) ?? 0) + 1);
      }
      return by;
    };
  }
  const pictures = frames.filter(([, , , p]) => p.tod.includes(hour));
  let next = start * TICKS - 1;
  let jamb = Infinity, tried = 0, tested = 0, who: number[] = [];
  const visits = new Set<string>();
  const traced = new Map<number, { gap: number; depth: number }>();
  for (let frame = 0; frame < seconds * fps; frame++) {
    const now = start + frame / fps;
    const here = pictures.filter(([, , , p]) => Math.round((p.clock - start) * fps) === frame);
    while (next <= now * TICKS + 3) {
      const t = cast.at(next++, eye.x, eye.z, hour);
      if (watch) {
        const k = t.ids.indexOf(watch) * FIELDS;
        if (k >= 0) {
          const { u, d } = local(t.data[k + FIELD.x], t.data[k + FIELD.z]);
          if (u > -3 && u < 64 && d > -3 && d < 6) {
            const a = t.data[k + FIELD.heading];
            console.log('told', hour, watch, t.t / TICKS, round(u), round(d),
              round(f.rx * Math.sin(a) + f.rz * Math.cos(a)), round(t.data[k + FIELD.speed]));
          }
        }
      }
      people.feed(t);
    }
    traffic?.move(now, frame, people);
    people.update(now, 1 / fps, eye);
    peers.length = 0;
    for (const w of people.shown) {
      w.drawnAt = frame;
      if (w.there <= .01 || w.x < -1089 || w.x > -986 || w.z < 792 || w.z > 838 || w.y > 40 || w.mode >= DECK) continue;
      for (const { side, f, props } of sides) {
        const x = w.x + 1152 - f.bx, z = w.z - 768 - f.bz;
        const u = f.rx * x + f.rz * z, d = f.nx * x + f.nz * z;
        // Include the approach from the east, before the corner.
        if (side === 10 && u >= -1.8 && u <= f.L + .25 && d >= -1.95 && d <= .66) {
          const [t, half] = NORTH_ENTRIES.reduce((a, b) => Math.abs(a[0] - u) < Math.abs(b[0] - u) ? a : b);
          const gap = shell(u, d);
          if (gap < jamb) {
            jamb = gap;
            who = [w.id, now, t, u, d, w.there].map(round);
          }
          if (Math.abs(d) < .075 && Math.abs(t - u) < half) {
            visits.add(t + '/' + w.id);
            reached.add(t);
          }
          if (entry === t && Math.abs(t - u) < half && d <= .075) {
            const old = traced.get(w.id);
            traced.set(w.id, { gap: Math.min(gap, old?.gap ?? Infinity), depth: Math.min(d, old?.depth ?? Infinity) });
          }
          tried++;
        }
        if (w.there < .5 || u < -.1 || u > f.L + .1 || d > 4.1) continue;
        const foot = onDoorstep(w.x, w.y, w.z);
        if (street && side === 10 && d >= -.60) {
          for (const p of peers) {
            const gap = (p.u - u) ** 2 + (p.d - d) ** 2;
            if (gap < .48 ** 2) pairs++;
            if (gap < .28 ** 2) close++;
            if (gap < .15 ** 2) {
              if (args.includes('--pairs')) console.log('pair', hour, round(now), w.id, p.id, round(Math.sqrt(gap)), round(u), round(d));
              crowd++;
            }
          }
          if (physics.kindAt(w.x, w.z) === KIND.road) road++;
          peers.push({ id: w.id, u, d });
          visitors.add(w.id);
          traffic?.shoulder(w.x, foot, w.z, w.id, now);
          for (const [key, , target] of here)
            if (Math.hypot(w.x - target[0], w.z - target[2]) <= 5)
              console.log('frame', hour, key, round(now), w.id, round(u), round(d), round(w.x), round(w.z), round(w.there));
          feet++;
          const prev = last.get(w.id);
          if (prev?.frame === frame - 1) {
            const speed = Math.hypot(u - prev.u, d - prev.d) * fps;
            if (speed > 3) jumps++;
            if (speed > top) {
              top = speed;
              if (top > 3) console.log('peak', hour, w.id, round(now), round(top), round(u), round(d));
            }
            distance += speed;
            sideways += Math.abs(d - prev.d) * fps;
            steps++;
          }
          last.set(w.id, { u, d, frame });
          if (w.id === watch) console.log('trace', hour, w.id, round(now), round(u), round(d), round(foot), round(w.x), round(w.z));
          for (const p of props) if (body(p.i).touches(w.x, foot, w.z)) {
            p.mesh++;
            p.walkers.add(w.id);
          }
        }
        for (const p of props) {
          if (foot > things.y[p.i] + p.h + .04 || foot + 1.65 < things.y[p.i]) continue;
          if (Math.abs(p.u - u) > 1.43 || Math.abs(p.d - d) > 1.43) continue;
          const dx = w.x - things.x[p.i], dz = w.z - things.z[p.i];
          const a = Math.abs(p.c * dx - p.s * dz) - p.w, b = Math.abs(p.s * dx + p.c * dz) - p.l;
          const gap = Math.hypot(Math.max(0, a), Math.max(0, b)) + Math.min(0, Math.max(a, b)) - .24;
          tested++;
          if (gap < 0) p.hits++;
          if (gap < p.gap) {
            p.gap = gap;
            p.who = [w.id, now, u, d, w.x, w.z, w.there].map(round);
          }
        }
      }
    }
  }
  traffic?.report(hour);
  if (compared) console.log(hour, 'control', compared, 'elsewhere', elsewhere, 'different', different);
  for (const [key, count] of bins) console.log('bin', hour, key, count);
  if (street) {
    console.log(hour, 'pedestrians', visitors.size, feet, 'pairs', pairs, close, crowd, 'road', road, 'steps', steps, 'over3', jumps,
      'speed', round(top), round(distance / steps), 'lateral', round(sideways / steps));
    const all = new Set<number>();
    let total = 0;
    for (const p of sides[1].props) {
      if (!p.hits && !p.mesh) continue;
      console.log(hour, 'hit', p.name, p.i, round(p.u), p.hits, p.mesh, p.walkers.size, p.who.join('/'));
      total += p.mesh;
      for (const id of p.walkers) all.add(id);
    }
    console.log(hour, 'mesh', total, 'people', all.size);
  }
  for (const [id, w] of traced) console.log(hour, 'entry', entry, id, 'gap', round(w.gap), 'depth', round(w.depth));
  console.log(hour, 'visits', visits.size, 'jamb', tried, round(jamb), who.join('/'), 'prop tests', tested);
  if (!before) assert(jamb > 0, 'Shoulder at a jamb');
  for (const { side, props } of sides) {
    // Separate shop fittings from the cycle ranks and the kerbside.
    for (const near of [true, false]) {
      const row = props.filter(p => (p.d < 1.23) === near && Number.isFinite(p.gap));
      const hits = row.reduce((a, p) => a + p.hits, 0);
      const worst = row.sort((a, b) => a.gap - b.gap)[0];
      if (worst) console.log(hour, side, near ? 'front' : 'street', row.length, hits, round(worst.gap),
        worst.name, round(worst.u), worst.who.join('/'));
      if (near && !before) assert.equal(hits, 0);
    }
  }
}
things.dispose();
if (entry !== 0) assert(reached.has(entry), 'No visits at ' + entry);
console.log('north doors visited', [...reached].sort((a, b) => a - b).join(', '));
