// bun tools/city/yotsuya-split-walk.ts 1800 [--curb | --display | --verge] [--cast-only]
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
import { displayLot, inbound, outbound } from '../../src/game/city/gyoenDisplayLot';
import { crowns, crossing, guide, planting, signposts, wall, yotsuyaCurb } from '../../src/game/city/yotsuyaCurbLot';
import { markerAt, nose, signalAt, splitAxis, splitRail, verge, yotsuyaSplit } from '../../src/game/city/yotsuyaSplitLot';
import { promenade, spur } from '../../src/game/city/yotsuyaVerge';
import { barrier, cabinet, crown, hedge, lowBank, plate } from '../../src/game/city/yotsuyaVergeLot';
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
const civic = process.argv.includes('--curb'), display = process.argv.includes('--display');
const southwest = process.argv.includes('--verge');
ok([civic, display, southwest].filter(Boolean).length <= 1);
if (display) {
  ok(displayLot(384, 1280, yotsuyaCurb(updated, 384, 1280)) === outbound);
  ok(displayLot(384, 1408, sh.tiles[15]!) === inbound);
}
if (civic) ok(yotsuyaCurb(updated, 384, 1280) !== updated);
const poles = southwest ? [
  [384 + plate[0], 1280 + plate[1], plate[2]], [384 + cabinet[0], 1408 + cabinet[1], cabinet[2]],
  [384 + crown.x, 1408 + crown.z, .237],
] : display ? [outbound, inbound].flatMap((lot, i) =>
  lot.masts.map(([x, z, r]) => [384 + x, 1280 + 128 * i + z, r])) : civic ? [...signposts.map(([x, z, r]) => [...world([x, z]), r]), ...crowns.map(({ x, z }) => [...world([x, z]), .30])] :
  [[...world(signalAt), .12], [...world(markerAt), .192]];
const X = southwest ? 502 : display ? 479 : 514, Z = southwest ? 1410 : display ? 1384.5 : 1394.4;
const [acrossX, acrossZ] = southwest ? [507.50, 1404.06] : civic || display ? world([crossing.x, crossing.z]) : [505, 1395];
const at = (u: number, v: number) => [X + (u + .25 * v) * splitAxis, Z + (v - .25 * u) * splitAxis];
const spans = (southwest ? [hedge, barrier, { pts: lowBank.pts.map((x, i) => i % 2 ? x + 12800 : x) }] : civic ? [...planting, { pts: wall }] : updated.runs.slice(-2)).flatMap(({ pts }, i) =>
  Array.from({ length: pts.length / 2 - 1 }, (_, j) => {
    const [x, z] = world(pts.slice(j * 2)), [a, b] = world(pts.slice(j * 2 + 2));
    const dx = a - x, dz = b - z, length = Math.hypot(dx, dz);
    return { x, z, ax: dx / length, az: dz / length, length, r: southwest ? [.4, .085, 1.05][i] : civic ? [.4, .5, .14, .14, .14, .4][i] : i ? .5 : .14 };
  }));
if (display) {
  const [x, z, a, b, r] = inbound.bank!, length = Math.hypot(a - x, b - z);
  spans.length = 0;
  spans.push({ x: x + 384, z: z + 1408, ax: (a - x) / length, az: (b - z) / length, length, r });
}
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
    if (southwest) {
      for (const [i, [x, z, r]] of poles.entries()) {
        ok(g.kindAt(x - g.x0, z - g.z0) === KIND.pavement);
        ok(g.clear(x - g.x0, z - g.z0) < -.04 && closed.at(x, z), 'Pole ' + [i, x, z]);
        const hit = ray(x, 34.13, z - .7, 0, 0, 1, GROUP_WALL);
        ok(Math.abs(hit - .7 + r) < .003, 'Post ' + [i, hit, r]);
      }
      let rail = 0, plants = 0;
      for (const [i, e] of spans.entries()) {
        for (let u = .05; u < e.length; u += .05) {
          const x = e.x + u * e.ax, z = e.z + u * e.az;
          ok(g.clear(x - g.x0, z - g.z0) < -.04, 'Shrub ' + [x, z]);
          ok(closed.at(x, z), 'Closed ' + [x, z]);
          const surface = 35 - ray(x, 35, z, 0, -1, 0, GROUP_GROUND);
          const height = i === 2 ? .41 : .27;
          for (const side of [1, -1]) {
            const dx = e.az * side, dz = -e.ax * side;
            const hit = ray(x + dx, surface + height, z + dz, -dx, 0, -dz, GROUP_WALL);
            ok(hit <= 1.001, 'Rail or hedge ' + [i, x, z, hit, surface]);
          }
          if (i === 2) rail++;
          else plants++;
        }
      }
      const a = Math.PI * 202 / 128, c = Math.cos(a), s = -Math.sin(a);
      // Pass the bollard on its east side. Behind the walk signal
      // the wall narrows the usable pavement. Trace a strip for
      // the walker’s centre and allow for shoulders separately.
      const paths = [
        { name: 'crossing', from: -83, to: 108, half: 5, at: (u: number, v: number) =>
          [507.50 + c * v - s * (u - .4), 1404.06 + s * v + c * (u - .4)] },
        { name: 'pavement', from: -55, to: 103, half: 5, at: (u: number, v: number) => {
          const t = Math.max(0, Math.min(1, v - 7.4));
          return [500 + v, 1415.04 - .30 * t - .16 * Math.max(0, v - 9.25) + u * (1 - .6 * t)];
        } },
      ];
      for (const { name, from, to, half, at } of paths) {
        let near = Infinity, step = 0, count = 0;
        for (let j = -half; j <= half; j++) {
          let prev = 0;
          for (let k = from; k <= to; k++) {
            const [x, z] = at(j / 10, k / 10);
            const y = 35 - ray(x, 35, z, 0, -1, 0, GROUP_GROUND);
            ok(Number.isFinite(y), 'Hole ' + [x, z]);
            ok(!closed.at(x, z), 'Blocked at ' + [x, z, j, k]);
            const gap = Math.min(margin(x, z), g.clear(x - g.x0, z - g.z0));
            near = Math.min(near, gap);
            if (prev) step = Math.max(step, Math.abs(y - prev));
            prev = y;
            count++;
          }
        }
        console.log({ finer, name, count, stepMM: round(step * 1000), near: round(near) });
        ok(near > .50 && step < .03);
      }
      // Centre and both sides of every 30 cm tactile guide. Use
      // the worker's ground kind as well as the player's collider.
      let guidePoints = 0, guideGap = Infinity, guideRise = 0;
      for (const line of [promenade, spur]) for (let i = 2; i < line.length; i += 2) {
        const x0 = line[i - 2], z0 = line[i - 1], dx = line[i] - x0, dz = line[i + 1] - z0;
        const length = Math.hypot(dx, dz), n = Math.ceil(length / 5);
        for (const offset of [-15, 0, 15]) {
          let prev = 0;
          for (let j = 0; j <= n; j++) {
            const x = 384 + (x0 + dx * j / n - offset * dz / length) / 100;
            const z = 1408 + (z0 + dz * j / n + offset * dx / length) / 100;
            const y = 35 - ray(x, 35, z, 0, -1, 0, GROUP_GROUND);
            ok(g.kindAt(x - g.x0, z - g.z0) === KIND.pavement, 'Guide surface ' + [x, z]);
            ok(Number.isFinite(y) && !closed.at(x, z), 'Guide ' + [x, z]);
            guideGap = Math.min(guideGap, margin(x, z), g.clear(x - g.x0, z - g.z0));
            if (prev) guideRise = Math.max(guideRise, Math.abs(y - prev));
            prev = y;
            guidePoints++;
          }
        }
      }
      console.log({ guidePoints, guideGap: round(guideGap), guideMM: round(guideRise * 1000) });
      ok(guidePoints > 990 && guideGap > .6 && guideRise < .005);
      console.log({ rail, plants, loose: round(loose) });
      ok(rail > 60 && plants > 125 && loose > .25);
      continue;
    }
    if (display) {
      for (const [i, [x, z, r]] of poles.entries()) {
        const kind = g.kindAt(x - g.x0, z - g.z0);
        ok(kind === (i === 0 || i === 2 ? KIND.pavement : i < 6 ? KIND.island : KIND.tarred));
        ok(g.clear(x - g.x0, z - g.z0) < -.04 && closed.at(x, z), 'Pole ' + [i, x, z]);
        // The high ray clears the hedge and its stone plinth.
        const hit = ray(x, i < 6 ? 35.64 : 36.77, z - .7, 0, 0, 1, GROUP_WALL);
        ok(Math.abs(hit - .7 + r) < .002, 'Mast radius ' + [i, hit, r]);
      }
      const e = spans[0];
      let samples = 0;
      for (const side of [-1, 1]) for (let u = .05; u < e.length; u += .05) {
        const a = e.x + u * e.ax, b = e.z + u * e.az, dx = -e.az * side, dz = e.ax * side;
        const x = a + dx * e.r, z = b + dz * e.r;
        ok(g.clear(x - g.x0, z - g.z0) < .02 && closed.at(x, z), 'Verge ' + [x, z]);
        const hit = ray(x + dx * .3, 34.17, z + dz * .3, -dx, 0, -dz, GROUP_WALL);
        ok(Math.abs(hit - .3) < .003, 'Bank edge ' + [x, z, hit]);
        samples++;
      }
      console.log({ finer, poles: poles.length, bank: samples, loose: round(loose) });
      ok(samples > 270 && loose > .25);
      continue;
    }
    if (civic) {
      const [east, south] = world([crossing.x, crossing.z]), angle = crossing.a * Math.PI / 128;
      const dx = -Math.cos(angle), dz = Math.sin(angle);
      const zebra = g.zebras.find((q) => Math.hypot(q.x + g.x0 - east, q.z + g.z0 - south) < .001);
      ok(zebra && zebra.wide === crossing.l / 100 && zebra.half === crossing.w / 200);
      for (const [i, [x, z, r]] of poles.entries()) {
        const kind = g.kindAt(x - g.x0, z - g.z0);
        ok(kind === KIND.pavement || kind === KIND.tiled);
        ok(g.clear(x - g.x0, z - g.z0) <= -.1 && closed.at(x, z));
        const hit = ray(x, 33.64, z - .7, 0, 0, 1, GROUP_WALL);
        ok(i >= signposts.length ? hit < .62 : Math.abs(hit - .7 + r) < .002);
      }
      // From the lowered kerb of the new refuge to the north path.
      // Check the walking surface in 10 cm increments, across its width.
      const track = (name: string, half: number, first: number, last: number,
        pos: (across: number, along: number) => number[]) => {
        let rise = 0, near = Infinity, count = 0;
        for (let i = -half; i <= half; i++) {
          let previous = 0;
          for (let j = first; j <= last; j++) {
            const [x, z] = pos(i / 10, j / 10), y = 35 - ray(x, 35, z, 0, -1, 0, GROUP_GROUND);
            ok(Number.isFinite(y) && !closed.at(x, z), name + ' blocked ' + [x, z, y]);
            if (name === 'guide') ok(g.kindAt(x - g.x0, z - g.z0) === KIND.pavement);
            if (previous) rise = Math.max(rise, Math.abs(previous - y));
            near = Math.min(near, margin(x, z), g.clear(x - g.x0, z - g.z0));
            previous = y;
            count++;
          }
        }
        console.log({ finer, name, count, stepMM: round(rise * 1000), near: round(near) });
        ok(rise < .03 && near > .5);
      };
      track('zebra', 9, -55, 55, (u, v) => [east + dx * v - dz * u, south + dz * v + dx * u]);
      track('guide', 4, 0, 217, (u, v) => {
        const x = 7700 + v * 100;
        let k = 2;
        while (guide[k] < x) k += 2;
        const f = (x - guide[k - 2]) / (guide[k] - guide[k - 2]);
        return world([x, guide[k - 1] + f * (guide[k + 1] - guide[k - 1]) + u * 100]);
      });
      let samples = 0;
      for (const e of spans) {
        for (let d = .015; d < e.length; d += .08) {
          const x = e.x + e.ax * d, z = e.z + e.az * d;
          ok(g.clear(x - g.x0, z - g.z0) < -.04 && closed.at(x, z), 'Avoidance ' + [x, z]);
          const hit = ray(x + e.az, 33.086, z - e.ax, -e.az, 0, e.ax, GROUP_WALL);
          ok(hit <= 1.001, 'Rail ' + [x, z, hit]);
          samples++;
        }
      }
      console.log({ finer, signs: signposts.length, trees: crowns.length, samples, loose: round(loose) });
      ok(samples > 950 && loose > .25);
      continue;
    }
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
if ((civic || display || southwest) && !castOnly) for (const i of [0, 1]) {
  const { ways: w, ground: g } = cast.region(i, 2)!;
  // Across both ends of each step, sample eleven offsets. Between
  // those two rows, take 25 substeps. Subtract both half cell widths
  // to bound between samples too, even on a bend beside the garage.
  const point = (i: number, u: number) => {
    const d = w.lo[i] + u / 10 * (w.hi[i] - w.lo[i]);
    return [g.x0 + w.x[i] + d * w.nx[i], g.z0 + w.z[i] + d * w.nz[i]];
  };
  let samples = 0, steps = 0, low = Infinity, measured = Infinity;
  for (let j = 0; j < w.n; j++) {
    const x = g.x0 + w.x[j], z = g.z0 + w.z[j], k = w.next[j];
    if (southwest ? x < 488 || x > 515 || z < 1395 || z > 1424 :
      x < 454 || x > 508 || z < 1374 || z > (display ? 1426 : 1391)) continue;
    if (w.a[j] > w.b[j] || k < 0 || w.a[k] > w.b[k]) continue;
    let length = 0, gap = Infinity;
    for (let u = 0; u <= 10; u++) for (let v = 0; v <= 10; v++) {
      const [a, b] = point(j, u), [c, d] = point(k, v);
      length = Math.max(length, Math.hypot(c - a, d - b));
      for (let h = 0; h <= 25; h++) {
        gap = Math.min(gap, margin(a + (c - a) * h / 25, b + (d - b) * h / 25));
        samples++;
      }
    }
    low = Math.min(low, gap - length / 50 - Math.max(w.hi[j] - w.lo[j], w.hi[k] - w.lo[k]) / 20);
    measured = Math.min(measured, gap);
    steps++;
  }
  console.log({ i, steps, samples, measured: round(measured), lower: round(low) });
  ok(steps >= 30 && low > .37);
}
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
      if (Math.hypot(x - acrossX, z - acrossZ) < 2) across.add(id);
      clear = Math.min(clear, d - Math.hypot(x - a, z - b) - .37);
    });
    last = next;
  }
  console.log({ hour, seconds, people: walkers.size, within10m: near.size, across: across.size, shoulder: round(clear) });
  console.log('Cast', hour, digest.digest('hex'));
  ok(walkers.size > 0 && clear > 0);
}
