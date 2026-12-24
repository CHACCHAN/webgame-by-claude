// Drives vehicles along the free mode's streets without a browser: does the ground carry them, what do kerbs, bridges
// and underpasses do to them, do they get stuck?
//   npx tsx tools/city/drive.ts [vehicles] [--km=2] [--kmh=60] [--from=x,z] [--seed=1] [--pack=<dir>] [--log] [--trace=<g>]
// A vehicle follows the road network, keeping left, turning at every few junctions. Printed: distance, mean speed, the
// hardest knocks (g, upwards on the body), the share of time with a wheel in the air, contacts with walls, places
// where it hung. --trace: the steps round the first knocks harder than that, wheel by wheel.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { Vector3 } from 'three';
import { buildNear, latticeAt } from '../../src/game/city/build';
import { CityPhysics } from '../../src/game/city/CityPhysics';
import type { CityStream, Near } from '../../src/game/city/CityStream';
import { PER, SHEET, TILE, decodeRoads, decodeSheet, type Roads, type Sheet } from '../../src/game/city/format';
import { SHINJUKU } from '../../src/game/city/shinjuku';
import { Track } from '../../src/game/track/Track';
import { CAR_SPECS, type CarId } from '../../src/game/vehicle/carSpecs';
import { GROUP_CAR, GROUP_GROUND, PHYSICS_DT, RAPIER, groups, initRapier } from '../../src/game/vehicle/PhysicsWorld';
import { VehicleSim, emptyInput } from '../../src/game/vehicle/VehicleSim';

const opt = (n: string, d: string) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const PACK = opt('pack', path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public/city/shinjuku'));
const cars = (process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'hayate,r34,e231,type10,roach').split(',') as CarId[];

/** the streamer's part the physics needs, with the tiles built here */
class Tiles {
  private readonly sheets = new Map<string, Sheet | null>();
  readonly near = new Map<string, Near>();
  physics!: CityPhysics;
  private sheet(name: string) {
    let s = this.sheets.get(name);
    if (s === undefined) {
      try {
        s = decodeSheet(gunzipSync(readFileSync(`${PACK}/${name}.bin`)));
      } catch {
        s = null;
      }
      this.sheets.set(name, s);
    }
    return s;
  }
  land(name: string) {
    return this.sheet(name)?.y ?? null;
  }
  heightAt(x: number, z: number) {
    const i = Math.floor(x / SHEET), j = Math.floor(z / SHEET), s = this.sheet(`${i}_${j}`);
    return s ? latticeAt(s.y, x - i * SHEET, z - j * SHEET) : null;
  }
  round(x: number, z: number, r = 90) {
    for (let j = Math.floor((z - r) / TILE); j <= Math.floor((z + r) / TILE); j++) for (let i = Math.floor((x - r) / TILE); i <= Math.floor((x + r) / TILE); i++) {
      const si = Math.floor(i / PER), sj = Math.floor(j / PER), k = (j - sj * PER) * PER + (i - si * PER), name = `${si}_${sj}`, key = `${name}_${k}`;
      if (this.near.has(key)) continue;
      const s = this.sheet(name), data = s && buildNear(s, k, () => 0.3);
      if (!data) continue;
      const t = { key, x: i * TILE, z: j * TILE, sheet: name, k, data } as unknown as Near;
      this.near.set(key, t);
      this.physics.add(t);
    }
  }
}

/** what stands nearest to a place: a post (with its size) or a wall */
function nearest(tiles: Tiles, x: number, z: number) {
  let best = 1e9, what = 'nothing';
  for (const t of tiles.near.values()) {
    const { posts, stops } = t.data;
    for (let i = 0; i < posts.length; i += 4) {
      const d = Math.hypot(t.x + posts[i] - x, t.z + posts[i + 1] - z) - posts[i + 2];
      if (d < best) (best = d), (what = `post r ${posts[i + 2].toFixed(2)} h ${posts[i + 3].toFixed(1)}`);
    }
    for (let i = 0; i < stops.length; i += 6) {
      const ax = t.x + stops[i], az = t.z + stops[i + 1], bx = t.x + stops[i + 2], bz = t.z + stops[i + 3], l2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1, u = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2)), d = Math.hypot(ax + (bx - ax) * u - x, az + (bz - az) * u - z);
      if (d < best) (best = d), (what = `wall ${stops[i + 4].toFixed(1)}…${stops[i + 5].toFixed(1)} m`);
    }
  }
  return `${what} at ${best.toFixed(1)} m`;
}

/** what the body touches at this moment, where on the body and which way it is pushed */
function touching(physics: CityPhysics, sim: VehicleSim) {
  const out: string[] = [], q = sim.quaternion.clone().invert();
  physics.world.contactPairsWith(sim.collider, (o) => physics.world.contactPair(sim.collider, o, (m, flipped) => {
    const g = o.collisionGroups() >>> 16, n = m.normal(), c = m.numSolverContacts() ? m.solverContactPoint(0) : null, k = flipped ? 1 : -1;
    if (!c) return;
    const at = new Vector3(c.x, c.y, c.z).sub(sim.position).applyQuaternion(q);
    out.push(`${g === 1 ? 'ground' : g === 2 ? 'wall' : g} at ${at.x.toFixed(1)},${at.y.toFixed(2)},${at.z.toFixed(1)} pushed ${(n.x * k).toFixed(2)},${(n.y * k).toFixed(2)},${(n.z * k).toFixed(2)}`);
  }));
  return out.slice(0, 2).join(' + ') || 'no touch';
}

/** how far the body's underside is from the survey's ground and from the mesh it can touch, at the closest place (m) */
function clearance(physics: CityPhysics, sim: VehicleSim) {
  const { width, length } = sim.spec.size, half = (sim.collider.shape as unknown as { halfExtents: { y: number }; borderRadius: number }), h = half.halfExtents.y + (half.borderRadius ?? 0), at = new Vector3();
  let survey = Infinity, mesh = Infinity, where = '';
  for (let i = -3; i <= 3; i++) for (let j = -6; j <= 6; j++) {
    at.set((i / 6) * width, -h, (j / 12) * length).applyQuaternion(sim.quaternion).add(sim.position);
    const y = physics.surface(at.x, at.z, at.y + 1), hit = physics.world.castRay(new RAPIER.Ray({ x: at.x, y: at.y + 1, z: at.z }, { x: 0, y: -1, z: 0 }), 4, true, undefined, groups(GROUP_CAR, GROUP_GROUND), undefined, sim.body);
    if (y !== null) survey = Math.min(survey, at.y - y);
    if (hit && 1 - hit.timeOfImpact > -mesh) (mesh = hit.timeOfImpact - 1), (where = `${((i / 6) * width).toFixed(1)},${((j / 12) * length).toFixed(1)} = ${at.x.toFixed(2)},${at.z.toFixed(2)}`);
  }
  return `clear ${survey.toFixed(3)} survey, ${mesh.toFixed(3)} mesh at ${where}`;
}

function dice(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9), ((s ^= s >>> 13) >>> 0) / 4294967296);
}

/** a way through the network, x, z …, on the left lane */
function stroll(g: Roads, from: [number, number], metres: number, seed: number): { line: [number, number][]; names: string[] } {
  const rnd = dice(seed), at = g.nodes.map(() => [] as { s: number; away: boolean }[]);
  g.streets.forEach((s, i) => {
    if (s.level < 0 && !s.y.length) return;
    at[s.a].push({ s: i, away: true });
    if (!s.oneway) at[s.b].push({ s: i, away: false });
  });
  let best = 0, near = Infinity;
  g.streets.forEach((s, i) => {
    for (let k = 0; k < s.line.length; k += 2) {
      const d = Math.hypot(s.line[k] / 10 - from[0], s.line[k + 1] / 10 - from[1]);
      if (d < near && s.cls >= 2) (near = d), (best = i);
    }
  });
  const line: [number, number][] = [], names: string[] = [];
  type Step = { s: number; away: boolean };
  let step: Step | null = { s: best, away: true }, run = 0;
  const seen = new Map<number, number>();
  while (step && run < metres) {
    const now: Step = step, s: Roads['streets'][number] = g.streets[now.s], n = s.line.length / 2, pts: [number, number][] = [];
    for (let k = 0; k < n; k++) pts.push([s.line[2 * k] / 10, s.line[2 * k + 1] / 10]);
    if (!step.away) pts.reverse();
    seen.set(step.s, (seen.get(step.s) ?? 0) + 1);
    if (g.names[s.name] && names[names.length - 1] !== g.names[s.name]) names.push(g.names[s.name]);
    const left = (step.away ? s.l : s.r) / 10, right = (step.away ? s.r : s.l) / 10, off = s.oneway ? (left - right) / 2 : left * 0.5;
    const cut = Math.min(8, Math.hypot(pts[pts.length - 1][0] - pts[0][0], pts[pts.length - 1][1] - pts[0][1]) * 0.3);
    let gone = 0, all = 0;
    for (let k = 1; k < n; k++) all += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
    for (let k = 0; k < n; k++) {
      if (k) gone += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(n - 1, k + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      let [x, z] = pts[k];
      // (the ends lie in the middle of a junction: kept clear of it, the corner is rounded by the driver)
      if (k === 0 && n > 1) (x += ((pts[1][0] - x) / Math.hypot(pts[1][0] - x, pts[1][1] - z)) * cut), (z += ((pts[1][1] - pts[0][1]) / Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1])) * cut);
      else if (k === n - 1 && n > 1) (x += ((pts[n - 2][0] - x) / Math.hypot(pts[n - 2][0] - x, pts[n - 2][1] - z)) * cut), (z += ((pts[n - 2][1] - pts[n - 1][1]) / Math.hypot(pts[n - 2][0] - pts[n - 1][0], pts[n - 2][1] - pts[n - 1][1])) * cut);
      line.push([x + ((b[1] - a[1]) / L) * off, z - ((b[0] - a[0]) / L) * off]);
    }
    run += all;
    const end: number = step.away ? s.b : s.a, h = Math.atan2(pts[n - 1][0] - pts[n - 2][0], pts[n - 1][1] - pts[n - 2][1]);
    let pick: Step | null = null, low = Infinity;
    for (const o of at[end]) {
      if (o.s === step.s) continue;
      const q = g.streets[o.s], m = q.line.length, first = o.away ? [q.line[0], q.line[1], q.line[2], q.line[3]] : [q.line[m - 2], q.line[m - 1], q.line[m - 4], q.line[m - 3]];
      const w = Math.atan2(first[2] - first[0], first[3] - first[1]);
      let d = Math.abs(w - h);
      if (d > Math.PI) d = 2 * Math.PI - d;
      if (d > 2.3) continue;
      const cost = d + rnd() * 1.4 + (seen.get(o.s) ?? 0) * 2 + (q.cls < 2 ? 0.7 : 0);
      if (cost < low) (low = cost), (pick = o);
    }
    step = pick;
  }
  return { line, names };
}

/** the line every metre, its corners rounded */
function smooth(line: [number, number][]): [number, number][] {
  let pts = line;
  for (let r = 0; r < 3; r++) {
    const out: [number, number][] = [pts[0]];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.4) continue;
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    out.push(pts[pts.length - 1]);
    pts = out;
  }
  const out: [number, number][] = [pts[0]];
  let left = 1;
  for (let i = 1; i < pts.length; i++) {
    let [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    let L = Math.hypot(bx - ax, bz - az);
    while (L >= left) (ax += ((bx - ax) / L) * left), (az += ((bz - az) / L) * left), out.push([ax, az]), (L = Math.hypot(bx - ax, bz - az)), (left = 1);
    left -= L;
  }
  return out;
}

await initRapier();
const roads = decodeRoads(gunzipSync(readFileSync(`${PACK}/roads.bin`)));
const from = opt('from', '-430,830').split(',').map(Number) as [number, number], cap = +opt('kmh', '60') / 3.6, LOG = process.argv.includes('--log'), TRACE = +opt('trace', '0');
const way = stroll(roads, from, +opt('km', '2') * 1000, +opt('seed', '1')), path1 = smooth(way.line);
console.log(`${(path1.length / 1000).toFixed(2)} km: ${way.names.join(' → ')}`);
const heading = (i: number) => Math.atan2(path1[Math.min(path1.length - 1, i + 1)][0] - path1[Math.max(0, i - 1)][0], path1[Math.min(path1.length - 1, i + 1)][1] - path1[Math.max(0, i - 1)][1]);
/** the speed each metre allows (m/s) */
const pace = (lat: number) => {
  const v = path1.map((_, i) => {
    let d = Math.abs(heading(Math.min(path1.length - 1, i + 3)) - heading(Math.max(0, i - 3)));
    if (d > Math.PI) d = 2 * Math.PI - d;
    return Math.min(cap, Math.max(2.5, Math.sqrt(lat / Math.max(1e-4, d / 6))));
  });
  for (let i = v.length - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * 3.2));
  return v;
};

for (const id of cars) {
  const spec = CAR_SPECS[id], tiles = new Tiles(), track = new Track(SHINJUKU), physics = new CityPhysics(track, tiles as unknown as CityStream);
  tiles.physics = physics;
  tiles.round(path1[2][0], path1[2][1]);
  const y0 = physics.heightAt(path1[2][0], path1[2][1]) ?? 0, sim = new VehicleSim(physics, spec, new Vector3(path1[2][0], y0, path1[2][1]), heading(2)), v = pace(spec.train || spec.tank ? 2.2 : 4.5), input = emptyInput();
  sim.assist = 1, (sim.autoShift = true);
  let at = 2, t = 0, air = 0, hits = 0, lastHit = -9, hang = 0, worst = 0, tilt = 0, falls = 0, slow = 0, off = 0, last = new Vector3();
  const knocks: { g: number; x: number; z: number; v: number }[] = [], hung: string[] = [], hitAt: string[] = [];
  const past: string[] = [];
  let show = 0, shown = 0;
  const t0 = performance.now();
  while (at < path1.length - 4 && t < 900) {
    const p = sim.position;
    if (Math.round(t / PHYSICS_DT) % 30 === 0) tiles.round(p.x, p.z), physics.round([p]), physics.round([p]);
    // where it is on the way
    for (let k = at, low = Infinity; k < Math.min(path1.length, at + 25); k++) {
      const d = Math.hypot(path1[k][0] - p.x, path1[k][1] - p.z);
      if (d < low) (low = d), (at = k), (off = d);
    }
    const speed = sim.forwardSpeed, look = Math.max(4 + spec.wheelbase * 0.5, speed * 0.55), aim = path1[Math.min(path1.length - 1, at + Math.round(look))], f = sim.forward;
    const dx = aim[0] - p.x, dz = aim[1] - p.z, D = Math.hypot(dx, dz) || 1, side = (dx * -f.z + dz * f.x) / D;
    // (+ = to the right of where it looks)
    const want = Math.atan((2 * spec.wheelbase * side) / D);
    input.steer = Math.max(-1, Math.min(1, want / (((spec.maxSteerDeg * Math.PI) / 180) * 0.8)));
    const goal = v[at];
    input.throttle = speed < goal - 0.3 ? Math.min(1, (goal - speed) * 0.5 + 0.15) : 0;
    input.brake = speed > goal + 0.7 ? Math.min(1, (speed - goal) * 0.25) : 0;
    sim.input = input;
    sim.preStep(PHYSICS_DT);
    physics.step();
    sim.postStep(PHYSICS_DT);
    t += PHYSICS_DT;
    const up = (sim.velocity.y - last.y) / PHYSICS_DT / 9.81;
    last.copy(sim.velocity);
    if (TRACE) {
      const wheels = sim.wheels.map((w) => (w.grounded ? `${w.length.toFixed(3)}@${w.contactPoint.y.toFixed(3)}/${w.contactNormal.y.toFixed(2)}k${physics.kindAt(w.contactPoint.x, w.contactPoint.z)}` : 'air')).join(' ');
      past.push(`   ${t.toFixed(3)} ${p.x.toFixed(2)},${p.y.toFixed(3)},${p.z.toFixed(2)} v ${speed.toFixed(2)} vy ${sim.velocity.y.toFixed(3)} up ${up.toFixed(1)} g | ${wheels} | ${touching(physics, sim)} | ${clearance(physics, sim)}`);
      if (past.length > 6) past.shift();
      if (Math.abs(up) > TRACE && t > 0.3 && !show && shown < 6) (show = 5), shown++, console.log(`-- knock ${up.toFixed(1)} g`), past.slice(0, -1).forEach((l) => console.log(l));
      if (show) console.log(past[past.length - 1]), show--;
    }
    if (Math.abs(up) > 1.6 && t > 0.3) knocks.push({ g: up, x: p.x, z: p.z, v: speed });
    if (t > 0.3) worst = Math.max(worst, Math.abs(up));
    if (sim.wheels.some((w) => !w.grounded)) air += PHYSICS_DT;
    tilt = Math.max(tilt, Math.acos(Math.min(1, sim.up.y)));
    // (the first moments: it is being set down on its wheels)
    if (sim.impact > 0.15 && t > 0.3 && t - lastHit > 0.5) hits++, (lastHit = t), hitAt.length < 6 && hitAt.push(`${p.x.toFixed(0)},${p.z.toFixed(0)} (${touching(physics, sim)}; ${nearest(tiles, p.x, p.z)}; ground ${(physics.heightAt(p.x, p.z) ?? NaN).toFixed(1)}, car ${p.y.toFixed(1)})`);
    if (p.y < (physics.heightAt(p.x, p.z) ?? p.y) - 3) falls++;
    slow = speed < 0.6 ? slow + PHYSICS_DT : 0;
    if (slow > 4 || off > 14 || sim.isFlipped) {
      hung.push(`${p.x.toFixed(0)},${p.z.toFixed(0)}${sim.isFlipped ? ' on its roof' : off > 14 ? ' off the way' : ''}`);
      hang++, (slow = 0), (at = Math.min(path1.length - 5, at + 12));
      tiles.round(path1[at][0], path1[at][1]);
      sim.reset(new Vector3(path1[at][0], physics.surface(path1[at][0], path1[at][1], 1e4) ?? p.y, path1[at][1]), heading(at), 0);
      last.set(0, 0, 0);
      if (hang > 25) break;
    }
    if (LOG && Math.round(t / PHYSICS_DT) % 240 === 0) console.log(t.toFixed(0), `${p.x.toFixed(0)},${p.z.toFixed(0)}`, `${(speed * 3.6).toFixed(0)} km/h`, `off ${off.toFixed(1)}`);
  }
  knocks.sort((a, b) => Math.abs(b.g) - Math.abs(a.g));
  console.log(`${id.padEnd(8)} ${((at / 1000)).toFixed(2)} km in ${t.toFixed(0)} s (${((at / t) * 3.6).toFixed(0)} km/h), hardest knock ${worst.toFixed(1)} g, over 1.6 g ${(knocks.length * PHYSICS_DT * 1000).toFixed(0)} ms, a wheel in the air ${((air / t) * 100).toFixed(1)} %, tilt ${((tilt * 180) / Math.PI).toFixed(0)}°, walls hit ${hits}, hung ${hang}, under the ground ${falls}; ${((performance.now() - t0) / t).toFixed(1)} ms a simulated second`);
  if (knocks[0]) console.log('   knocks', knocks.filter((k, i) => i === 0 || knocks.slice(0, i).every((q) => Math.hypot(q.x - k.x, q.z - k.z) > 4)).slice(0, 5).map((k) => `${k.g.toFixed(1)} g at ${k.x.toFixed(0)},${k.z.toFixed(0)} (${(k.v * 3.6).toFixed(0)} km/h)`).join(' | '));
  if (hung.length) console.log('   hung', hung.slice(0, 8).join(' | '));
  if (hitAt.length) console.log('   hit', hitAt.join(' | '));
  physics.dispose();
}
