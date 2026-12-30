// Walkers and traffic together at 成子坂下. Run in the same way on each build.
//   bun --smol tools/city/naruko-crossings.ts > /path/to/old.json
//   bun --smol tools/city/naruko-crossings.ts /path/to/old.json
//   HZ=30 bun --smol tools/city/naruko-crossings.ts --north
//   HZ=30 bun --smol tools/city/naruko-crossings.ts --bed
//   HZ=30 bun --smol tools/city/naruko-crossings.ts --bed /path/to/old-bed.json
//   NIGHT=1 VISIT=1798102804 HZ=120 bun --smol tools/city/naruko-crossings.ts --bed
// Select NIGHT=1 for the same watches after dark. See docs/realism/naruko-crossings.md.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Vector3 } from 'three';
import { buildNear } from '../../src/game/city/build';
import { KIND } from '../../src/game/city/format';
import { straightened } from '../../src/game/city/kerbLines';
import { standingOf } from '../../src/game/city/people/round';
import { AT, PUT, KINDS, whenOf } from '../../src/game/city/things/kinds';
import { citySheet } from './plant-survey';
import { decodeFar, farHeight } from '../../src/game/city/far';
import { Walkers } from '../../src/game/city/people/Walkers';
import { Closed } from '../../src/game/city/people/closed';
import { TICKS } from '../../src/game/city/people/told';
import { LevelCrossings } from '../../src/game/city/traffic/crossings';
import { FLEET, fleetOf } from '../../src/game/city/traffic/fleet';
import { Schedule } from '../../src/game/city/traffic/schedule';
import { MODE, Traffic, type Car, type Ground } from '../../src/game/city/traffic/Traffic';
import { buildFrom } from '../../src/game/city/traffic/TrafficView';
import { surveyPeople } from './people-survey';
import { PACK } from './ride-world';
import { fleetModels, trafficWorld } from './traffic-world';

const { roads, web, crossings, marks, world } = await trafficWorld();
const { cast } = surveyPeople(), eye = new Vector3(-1955.5, 27, 462);
world.round(eye.x, eye.z);
const far = decodeFar(gunzipSync(readFileSync(PACK + '/far.bin'))), physics = world.physics;
const ground: Ground = {
  surface: (x, z, from) => physics.surface(x, z, from) ?? farHeight(far, x, z),
  heightAt: (x, z) => physics.heightAt(x, z) ?? farHeight(far, x, z),
  kindAt: (x, z) => physics.kindAt(x, z), indoors: (x, z, y) => physics.indoors(x, z, y),
};
const models = fleetModels(), builds = FLEET.map(k => buildFrom(models.find(m => m.id === k.id)!, k));
const gates = () => crossings.length ? new LevelCrossings(crossings) : null;
const hour = process.env.NIGHT === '1' ? 'night' : 'dawn';
const north = process.argv[2] === '--north', bed = process.argv[2] === '--bed';
const hz = north || bed ? Number(process.env.HZ ?? 30) : 10;
assert([10, 30, 60, 120].includes(hz));
const dt = 1 / hz, digest = createHash('sha256');

// Coordinates of the crossing centreline, width, stop bar and direction of approach.
const arms = [
  [-1970.462, 444.725, -1978.189, 465.204, 6.10, -1975.58, 447.95, 48, 10.16],
  [-1936.789, 457.141, -1944.872, 478.725, 6.11, -1938.64, 477.25, 178, 7.65],
  [-1970.454, 474.776, -1955.018, 480.635, 5.96, -1968.50, 480.61, 107, 7.78],
].map(([x, z, a, b, width, sx, sz, angle, span]) => {
  const len = Math.hypot(a - x, b - z), u = (a - x) / len, v = (b - z) / len;
  const dx = Math.sin(angle * Math.PI / 128), dz = Math.cos(angle * Math.PI / 128);
  return { x, z, len, u, v, width, sx, sz, dx, dz, span };
});

// The opening 300 seconds have no walkers on these crossings. Seek the
// first groups in an hour of street activity and sample their approaches.
const groups = [
  { clock: 1798100456, arm: 0, ids: [271017620, 271017621, 271017622] },
  { clock: 1798101152, arm: 2, ids: [6972464] },
  { clock: 1798101282, arm: 2, ids: [271013232] },
  { clock: 1798101364, arm: 1, ids: [271161700] },
  { clock: 1798101542, arm: 2, ids: [271025548] },
  { clock: 1798102136, arm: 1, ids: [5926224, 5926225, 5926226, 5926227, 7056432, 7056433] },
];

function separation(x: number, z: number, c: Car) {
  const u = Math.sin(c.heading), v = Math.cos(c.heading);
  const dx = x - c.x, dz = z - c.z;
  const a = Math.abs(u * dx + v * dz) - c.kind.length / 2;
  const b = Math.abs(v * dx - u * dz) - c.kind.width / 2;
  return a < 0 && b < 0 ? Math.max(a, b) : Math.hypot(Math.max(0, a), Math.max(0, b));
}

// The four corners of the stones lie inside this rectangle. Sample its
// perimeter at most 5 cm apart against each vehicle's horizontal envelope.
// A missed extremum could cost at most half the sample spacing.
const len = Math.hypot(4.61, 1.74), U = 4.61 / len, V = 1.74 / len;
const x0 = -2048 + 103.45, z0 = 384 + 68.94;
const rim: [number, number][] = [];
if (bed) for (const side of [-1, 1]) {
  const edge = (s: number, d: number) => rim.push([x0 + s * U - d * V, z0 + s * V + d * U]);
  for (let i = 0; i <= 100; i++) edge(len * i / 100, .45 * side);
  for (let i = 1; i < 18; i++) edge(side < 0 ? 0 : len, (i - 9) * .05);
}

// The straightened kerb opposite this stretch goes from (128,79) to
// (90.1,64.66) in tile coordinates. Check it has not moved.
if (bed) assert(straightened(citySheet('-4_0').tiles[12]!.borders).some(({ pts }) =>
  pts.some((_, i) => i % 2 === 0 && pts[i] === 12800 && pts[i+1] === 7900 && pts[i+2] === 9010 && pts[i+3] === 6466)));

function watchBed() {
  const tracks = new Map<number, {
    id: number; start: number; end: number; road: number; beyond: number;
    deepest: number; when: number; own: number; clear: number;
  }>();
  const traces = createHash('sha256');
  const people = new Set<number>(), cars = new Set<number>();
  let p = 0, c = 0, gap = Infinity, nearest = -1, at = 0, road = 0;
  let bumper = Infinity, vehicle = -1, passing = 0;
  function check(now: number, walkers: Walkers, traffic: Car[]) {
    for (const w of walkers.shown) {
      if (w.there <= .5) continue;
      const x = w.x - x0, z = w.z - z0, s = x * U + z * V, d = z * U - x * V;
      if (s >= 0 && s <= len && Math.abs(d) < 12) {
        // Positive depths are beyond the visible kerb. Check the raster
        // separately as its half-metre cells do not follow this slope.
        const depth = ((w.z - 448.66) * 37.9 - (w.x + 1957.90) * 14.34) / Math.hypot(37.9, 14.34);
        let a = tracks.get(w.id);
        if (!a) {
          a = { id: w.id, start: now, end: now, road: 0, beyond: 0, deepest: -Infinity, when: now, own: 0, clear: Infinity };
          tracks.set(w.id, a);
        }
        if (physics.kindAt(w.x, w.z) === KIND.road) a.road++;
        if (depth > 0) a.beyond++;
        if (depth > a.deepest) { a.deepest = depth; a.when = now; }
        if (w.own) a.own++;
        a.end = now;
        for (const car of traffic) a.clear = Math.min(a.clear, separation(w.x, w.z, car));
      }
      if (s < -2 || s > len + 2 || d > 2 || d < -4) continue;
      const r = Math.hypot(Math.max(0, -s, s - len), Math.max(0, Math.abs(d) - .45));
      p++;
      people.add(w.id);
      if (r < gap) { gap = r; nearest = w.id; at = now; }
      if (s >= 0 && s <= len && physics.kindAt(w.x, w.z) === KIND.road) road++;
    }
    for (const a of traffic) {
      if (Math.hypot(a.x - x0, a.z - z0) > 18) continue;
      c++;
      cars.add(a.id);
      traces.update(JSON.stringify([now, a.id, a.kind.id, a.x, a.y, a.z, a.heading, a.v, a.mode]));
      for (const [x,z] of rim) {
        const r = separation(x, z, a);
        if (r < bumper) { bumper = r; vehicle = a.id; passing = now; }
      }
    }
  }
  function result(clock: number) {
    return { clock, people: people.size, p, gap, nearest, at, road, cars: cars.size, c, bumper, vehicle, passing,
      traffic: traces.digest('hex'), walkers: [...tracks.values()].filter(a => people.has(a.id)) };
  }
  return { check, result };
}

// Leading edge of a stationary vehicle within 3 m of a stop line. Measure
// both front corners against the lane-normal line and the skewed walk.
const waits = arms.map(() => ({ count: 0, stripe: Infinity, stop: Infinity }));
function atStop(c: Car) {
  if (c.v > .05 || c.mode === MODE.parked) return;
  const U = Math.sin(c.heading), V = Math.cos(c.heading), half = c.kind.width / 2;
  const fx = c.x + U * c.kind.length / 2, fz = c.z + V * c.kind.length / 2;
  for (const [j, a] of arms.entries()) {
    if (U * a.dx + V * a.dz < .8) continue;
    const d = (fx - a.sx) * a.dz - (fz - a.sz) * a.dx;
    if (Math.abs(d) > a.span / 2 + .5) continue;
    const s = (a.sx - fx) * a.dx + (a.sz - fz) * a.dz - half * Math.abs(V * a.dx - U * a.dz) - .225;
    if (s < -.75 || s > 3) continue;
    const r = (fz - a.z) * a.u - (fx - a.x) * a.v;
    const m = r * Math.sign(a.dx * a.v - a.dz * a.u) - half * Math.abs(V * a.v + U * a.u) - a.width / 2;
    const w = waits[j];
    w.count++;
    w.stop = Math.min(w.stop, s);
    w.stripe = Math.min(w.stripe, m);
  }
}

const closed = new Closed((x, z) => physics.tileAt(x, z), (x, z) => physics.heightAt(x, z));
function walk() {
  return new Walkers({
    surface: (x, z, h) => physics.surface(x, z, h) ?? farHeight(far, x, z), closed: closed.at,
    land: (x, z) => physics.heightAt(x, z), kindAt: (x, z) => physics.kindAt(x, z),
  });
}

function clearRoad(w: Walkers, client: Traffic) {
  const { aside } = w;
  aside.begin(eye.x, eye.z);
  // Same vehicle envelopes and range as People.meet, no player car.
  for (const c of client.shown) {
    if (c.mode === MODE.parked || Math.abs(c.x - eye.x) >= 190 || Math.abs(c.z - eye.z) >= 190) continue;
    aside.add(c, c.x, c.y, c.z, c.heading, c.v, c.kind.length / 2, c.kind.width / 2, c.mode !== MODE.loose, dt);
  }
  for (const h of client.horns) w.horn(h.x, h.z);
  aside.end();
}

// Follow the walker avoiding the taxi, from the southern pavement until he
// reaches the north sidewalk. Leave the standing props in their initial places.
// The headless view has no player, pushed-over objects or camera culling.
function standingProps() {
  const tile = buildNear(citySheet('-4_0'), 12, () => .3, undefined, undefined, true, true, true, { roads })!;
  const a = tile.loose!, offsets: number[] = [];
  for (let i = 0; i < a.length; i += PUT) {
    if ((a[i + AT.when] & whenOf(hour)) && !KINDS[a[i + AT.kind]].flat) offsets.push(i);
  }
  const x = Float32Array.from(offsets, i => a[i + AT.x] - 2048);
  const z = Float32Array.from(offsets, i => a[i + AT.z] + 384);
  return standingOf({
    x, z, off: new Uint8Array(x.length), kind: Uint8Array.from(offsets, i => a[i + AT.kind]),
    at: (s, k) => a[offsets[s] + k],
    near(x0, z0, x1, z1, out) {
      for (let i = 0; i < x.length; i++)
        if (x[i] >= x0 && x[i] <= x1 && z[i] >= z0 && z[i] <= z1) out.push(i);
    },
  });
}

type Sample = { at: number; x: number; z: number; kind: number; gap: number; id: number; own: boolean; closed: boolean };
const trail: Sample[] = [];
function northWalk(now: number, walkers: Walkers, cars: Car[]) {
  const w = walkers.shown.find(p => p.id === 271161700 && p.there > .5);
  if (!w) return;
  let gap = Infinity, id = -1;
  for (const c of cars) {
    const d = separation(w.x, w.z, c);
    if (d < gap) { gap = d; id = c.id; }
  }
  trail.push({ at: now, x: w.x, z: w.z, kind: physics.kindAt(w.x, w.z), gap, id, own: !!w.own, closed: closed.at(w.x, w.z) });
}

function showNorth() {
  const a = arms[1];
  // West of the measured paint at the north end, then the first pavement cell.
  const i = trail.findIndex(p => (p.z - a.z) * a.u - (p.x - a.x) * a.v > a.width / 2 &&
    (p.x - a.x) * a.u + (p.z - a.z) * a.v < 5);
  const j = i >= 0 ? trail.findIndex((p, k) => k >= i && p.kind === KIND.pavement) : -1;
  const closest = trail.length ? trail.reduce((p, q) => p.gap < q.gap ? p : q) : null;
  let metres = 0;
  if (i >= 0) for (let k = i; k < j; k++)
    metres += Math.hypot(trail[k + 1].x - trail[k].x, trail[k + 1].z - trail[k].z);
  console.log(JSON.stringify({
    hour, hz, actor: 271161700, seen: trail.length, closest,
    firstOutside: trail[i] ?? null, pavement: trail[j] ?? null,
    walkingSeconds: j >= 0 ? trail[j].at - trail[i].at : null, metres: j >= 0 ? metres : null,
    closedCount: trail.filter(p => p.closed).length,
    roadCount: j >= 0 ? trail.slice(i, j).filter(p => p.kind === KIND.road).length : null,
  }));
}

function record(id: number, arm: number) {
  return {
    id, arm, seen: 0, clearOutside: 0, outside: 0, gap: Infinity, outsideMetres: 0, clearGap: Infinity,
    nearest: -1, nearestKind: '', speed: 0, closestAt: 0, clearNearest: -1, start: Infinity, end: -Infinity,
  };
}

const report = groups.flatMap(g => g.ids.map(id => record(id, g.arm)));
let seconds = 0, cars = 0;
// In each watch play both the reported route and its response to traffic.
// Compare at 10 Hz for 22 s. With --north, follow one trip for 44 s.
const schedule = new Schedule(web, roads, fleetOf(FLEET), 20, marks, () => true, gates());
const visits = [1798101376, 1798101865, 1798102152, ...(hour === 'night' ? [1798102804, 1798100324] : [])]
  .filter(clock => !process.env.VISIT || clock === Number(process.env.VISIT));
if (bed) assert(visits.length, 'Unknown visit. Use NIGHT=1 for walks after dark.');
type Visit = ReturnType<ReturnType<typeof watchBed>['result']>;
const checks: Visit[] = [];
for (const group of bed ? visits.map(clock => ({ clock, arm: 1, ids: [] as number[] })) : groups) {
  if (north && group.clock !== 1798101364) continue;
  const traffic = new Traffic(ground, FLEET, builds, roads.controllers);
  const live = walk(), clear = walk(), { clock } = group;
  const start = north ? -16 : -12, end = north ? 28 : 10;
  if (north || bed) live.round.standing = standingProps();
  const check = bed ? watchBed() : null;
  let next = (clock + start) * TICKS - 1;
  for (let i = start * hz; i <= end * hz; i++) {
    const now = clock + i / hz;
    if (i % hz === 0) for (const s of schedule.advance(now, eye.x, eye.z, 1e9, { again: i === start * hz })) {
      traffic.feed(s);
      seconds++;
    }
    traffic.update(now, dt, eye, []);
    while (next <= now * TICKS + 3) {
      const tick = cast.at(next++, eye.x, eye.z, hour);
      live.feed(tick);
      clear.feed(tick);
    }
    clearRoad(live, traffic);
    for (const w of [live, clear]) {
      w.update(now, dt, eye);
      // Keep the walkers in view, including anyone rejoining after a detour.
      for (const p of w.shown) p.drawnAt = i - start * hz + 1;
    }
    const here = traffic.shown.filter(c => Math.hypot(c.x - eye.x, c.z - eye.z) <= 55);
    if (check) {
      check.check(now, live, here);
      continue;
    }
    if (north) {
      northWalk(now, live, here);
      continue;
    }
    for (const c of here) {
      if (i >= -100) atStop(c);
      digest.update(JSON.stringify([now, c.id, c.kind.id, c.x, c.y, c.z, c.heading, c.v, c.mode]));
      cars++;
    }
    for (const p of live.shown) {
      if (!group.ids.includes(p.id) || p.there <= .5) continue;
      const q = clear.shown.find(w => w.id === p.id);
      if (!q) continue;
      const a = arms[group.arm], r = report.find(w => w.id === p.id)!;
      const t = (p.x - a.x) * a.u + (p.z - a.z) * a.v;
      if (t < .6 || t > a.len - .6) continue;
      r.seen++;
      r.start = Math.min(r.start, t);
      r.end = Math.max(r.end, t);
      digest.update(JSON.stringify([now, p.id, p.x, p.y, p.z, p.speed, q.x, q.y, q.z]));
      const m = Math.abs((p.z - a.z) * a.u - (p.x - a.x) * a.v) - a.width / 2;
      if (m > 0) r.outside++;
      r.outsideMetres = Math.max(r.outsideMetres, m);
      if (Math.abs((q.z - a.z) * a.u - (q.x - a.x) * a.v) > a.width / 2) r.clearOutside++;
      for (const c of here) {
        const gap = separation(p.x, p.z, c);
        if (gap < r.gap) {
          r.gap = gap;
          r.nearest = c.id;
          r.nearestKind = c.kind.id;
          r.speed = c.v;
          r.closestAt = now;
        }
        const direct = separation(q.x, q.z, c);
        if (direct < r.clearGap) {
          r.clearGap = direct;
          r.clearNearest = c.id;
        }
      }
    }
  }
  if (check) checks.push(check.result(clock));
}

if (bed) {
  const result = { hour, hz, checks };
  console.log(JSON.stringify(result));
  for (const a of checks) assert(a.p && a.c && a.gap > .24 && a.bumper > .025, 'Proximity at ' + a.clock);
  if (process.argv[3]) {
    const old: typeof result = JSON.parse(readFileSync(process.argv[3], 'utf8'));
    const carsAt = ({ clock, cars, c, bumper, vehicle, passing, traffic }: Visit) =>
      ({ clock, cars, c, bumper, vehicle, passing, traffic });
    assert.equal(hour, old.hour);
    assert.equal(hz, old.hz);
    assert.deepEqual(checks.map(carsAt), old.checks.map(carsAt));
    for (let i = 0; i < checks.length; i++) {
      const a = checks[i], b = old.checks[i];
      assert.deepEqual(a.walkers.map(w => w.id).sort(), b.walkers.map(w => w.id).sort());
      assert(a.walkers.length && a.walkers.every(w => w.beyond === 0 && w.clear > .24), 'Kerb or traffic at ' + a.clock);
    }
  }
  process.exit(0);
}
if (north) {
  assert(trail.length, 'No walker at the northern kerb');
  showNorth();
  process.exit(0);
}
for (const r of report) assert(r.seen && Number.isFinite(r.gap), 'No crossing for walker ' + r.id);
for (const w of waits) assert(w.count, 'No cars at a stop');
const result = { hour, waits, report, seconds, cars, digest: digest.digest('hex') };
if (process.argv[2]) {
  const old = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  assert.deepEqual(result, old);
  console.log(hour, report.length, 'walkers with and without traffic,', cars, 'car poses agree');
  console.log('Minimum front corner clearance to the stop line and crossing, metres', waits);
  console.table(report.map(r => ({
    id: r.id, poses: r.seen, outside: r.outside, metres: +r.outsideMetres.toFixed(2),
    clear: r.clearOutside, gap: +r.gap.toFixed(2), direct: +r.clearGap.toFixed(2),
    closest: r.nearest, kind: r.nearestKind, speed: +r.speed.toFixed(2), at: r.closestAt,
  })));
} else console.log(JSON.stringify(result));
