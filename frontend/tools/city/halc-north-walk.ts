// bun --smol tools/city/halc-north-walk.ts [seconds] [--start=1798099792] [--fps=20] [--before] [--entry=33.6]
// Follow both regions together. The local avoidance pass sees the actual
// GLB records, including parking exclusions. No moving vehicles or player.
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
import { northProfile } from './halc-north-shell';
import { landmarksOf } from '../../src/game/city/landmarks';
import { Closed } from '../../src/game/city/people/closed';
import { DECK, TICKS } from '../../src/game/city/people/told';
import { standingOf } from '../../src/game/city/people/round';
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
const start = value('start', 1798099792), fps = value('fps', 20), before = args.includes('--before');
const entry = value('entry', 0);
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
const shell = northProfile(out, ring);

// Use the same wall / post raster as People. It decides which side of a
// loose fitting the walker can take, even in the absence of traffic.
const closed = new Closed((x, z) => physics.tileAt(x, z), (x, z) => physics.heightAt(x, z));
const model = new Uint8Array(readFileSync('public/models/things/things.glb'));
const shapes = pack(readParts((await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(model.buffer, '')).scene));
const picture = () => ({ width: 8, height: 8 }) as unknown as ImageBitmap;
const things = new Things({ shapes, colour: picture(), surface: picture() }, { detail: 3, shadows: true });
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
  const data = buildNear(sheet, k, t => towns[t] ?? .3, undefined, boards, true, true, true, { roads })!;
  things.parked(park(sheet, roads, shut).stands);
  things.add({ key: east ? '-8,6' : '-9,6', x: east ? -1024 : -1152, z: 768, data } as Near);
  things.update(0, origin);
  console.log(east ? 'east' : 'west', data.loose!.length / PUT);
}
assert.equal(things.count.full, 0);

const round = (v: number) => +v.toFixed(5);
const reached = new Set<number>();
for (const hour of ['night', 'dawn', 'rain']) {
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
        gap: Infinity, hits: 0, who: [] as number[] };
    }).filter(p => p.d >= -.1 && p.d <= 3.2 && p.u >= -.25 && p.u <= f.L + .25);
    return { side, f, props };
  });

  const { cast } = surveyPeople();
  const people = new Walkers({
    surface: (x, z, h) => physics.surface(x, z, h) ?? world.heightAt(x, z) ?? 0,
    land: (x, z) => physics.heightAt(x, z), kindAt: (x, z) => physics.kindAt(x, z), closed: closed.at,
  });
  people.share = 1;
  people.unseen = true;
  people.round.standing = standingOf(things);
  let next = start * TICKS - 1;
  let jamb = Infinity, tried = 0, tested = 0, who: number[] = [];
  const visits = new Set<string>();
  const traced = new Map<number, { gap: number; depth: number }>();
  for (let frame = 0; frame < seconds * fps; frame++) {
    const now = start + frame / fps;
    while (next <= now * TICKS + 3) people.feed(cast.at(next++, eye.x, eye.z, hour));
    people.update(now, 1 / fps, eye);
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
