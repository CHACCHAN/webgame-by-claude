// Drives vehicles along the free mode's streets without a browser: does the ground carry them, what do kerbs, bridges
// and underpasses do to them, do they get stuck?
//   bun tools/city/drive.ts hayate,r34 --via=10662,10673,10985 --kmh=35 --parks
// --via follows a connected sequence of survey nodes including the turns. --parks enables the optional park layer.
//   npx tsx tools/city/drive.ts [vehicles] [--km=2] [--kmh=60] [--from=x,z] [--seed=1] [--pack=<dir>] [--log] [--trace=<g>]
//   npx tsx tools/city/drive.ts [vehicles] --structures [--kmh=60] [--near=x,z,r] [--workers=8]
//   bun tools/city/drive.ts hayate,r34 --streets=14160,13301,14637 --kmh=35
// --streets checks whole streets one at a time, even where there is no ambient traffic. It fails on contact,
// a reset or a fall. Drive both directions of a two-way street, in survey order for a one-way street.
// A vehicle follows the road network, keeping left, turning at every few junctions. Printed: distance, mean speed, the
// hardest knocks (g, upwards on the body), the share of time with a wheel in the air, contacts with walls, places
// where it hung (how often it had to be put down again further on, and at how many places more than 60 m apart). --trace:
// the steps round the first knocks harder than that, wheel by wheel.
// --structures: instead over every bridge, along every viaduct and through every underpass, from the street before it to
// the street after it, in `--workers` processes (~0.55 GB each); the ways on which something went wrong are named.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { Vector3 } from 'three';
import { buildNear, latticeAt } from '../../src/game/city/build';
import { CityPhysics } from '../../src/game/city/CityPhysics';
import type { CityStream, Near } from '../../src/game/city/CityStream';
import { KIND, PER, SHEET, TILE, decodeRoads, decodeSheet, type Roads, type Sheet } from '../../src/game/city/format';
import { withStations } from '../../src/game/city/stations';
import { decodeParks, withParks } from '../../src/game/city/parks';
import { lanesOf } from '../../src/game/city/traffic/paths';
import { landmarksOf } from '../../src/game/city/landmarks';
import { SHINJUKU } from '../../src/game/city/shinjuku';
import { Track } from '../../src/game/track/Track';
import { CAR_SPECS, type CarId } from '../../src/game/vehicle/carSpecs';
import { GROUP_CAR, GROUP_GROUND, PHYSICS_DT, RAPIER, groups, initRapier } from '../../src/game/vehicle/PhysicsWorld';
import { VehicleSim, emptyInput } from '../../src/game/vehicle/VehicleSim';

const opt = (n: string, d: string) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const PACK = opt('pack', path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public/city/shinjuku'));
// The posts of the four entrances are placed in the worker, not in the .bin files.
const boards = { guides: [], plates: [], marks: landmarksOf(PACK) };
const via = opt('via', '');
if (!via && process.argv.some((arg) => arg === '--via' || arg === '--via=')) throw Error('Supply --via=node,node,...');
if (via && (process.argv.includes('--structures') || opt('streets', ''))) throw Error('Use --via on its own');
const parks = process.argv.includes('--parks') ? decodeParks(gunzipSync(readFileSync(`${PACK}/parks.bin`))) : null;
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
        s = withParks(withStations(decodeSheet(gunzipSync(readFileSync(`${PACK}/${name}.bin`)))), parks);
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
  /** whether the town is built there */
  built(x: number, z: number) {
    const i = Math.floor(x / TILE), j = Math.floor(z / TILE), a = Math.floor(i / PER), b = Math.floor(j / PER);
    return !!this.sheet(`${a}_${b}`)?.tiles[(j - b * PER) * PER + (i - a * PER)];
  }
  round(x: number, z: number, r = 90) {
    for (let j = Math.floor((z - r) / TILE); j <= Math.floor((z + r) / TILE); j++) for (let i = Math.floor((x - r) / TILE); i <= Math.floor((x + r) / TILE); i++) {
      const si = Math.floor(i / PER), sj = Math.floor(j / PER), k = (j - sj * PER) * PER + (i - si * PER), name = `${si}_${sj}`, key = `${name}_${k}`;
      if (this.near.has(key)) continue;
      const s = this.sheet(name), data = s && buildNear(s, k, () => 0.3, undefined, boards);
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

type Step = { s: number; away: boolean };
/** a place on a way: x, z, and how high the street lies there where it is not on the ground (null) */
type Spot = [x: number, z: number, y: number | null];
/** where two cars do not pass each other one drives in the middle (m; as `narrow.ts` has it) */
const ALONE = 4.7;
/** one street of a way, on its left lane */
function lane(g: Roads, step: Step, whole = false): { pts: Spot[]; length: number; h: number; from: number } {
  const s = g.streets[step.s], pts: [number, number][] = [], run = [0], out: Spot[] = [];
  for (let k = 0; k < s.line.length; k += 2) {
    // (where it does not lie on the ground every few metres: between two corners its height goes up and down)
    const x = s.line[k] / 10, z = s.line[k + 1] / 10, [px, pz] = pts[pts.length - 1] ?? [x, z], more = s.y.length > 1 ? Math.floor(Math.hypot(x - px, z - pz) / 6) : 0;
    for (let i = 1; i <= more; i++) pts.push([px + ((x - px) * i) / (more + 1), pz + ((z - pz) * i) / (more + 1)]);
    pts.push([x, z]);
  }
  const n = pts.length;
  if (!step.away) pts.reverse();
  for (let k = 1; k < n; k++) run.push(run[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
  // (a piece with no open street between its two ends lies in a junction: as wide as that one, it has no lane)
  const left = (step.away ? s.l : s.r) / 10, right = (step.away ? s.r : s.l) / 10, all = run[n - 1];
  // Follow the painted left lane for an explicit route. The survey
  // centreline may run close to one kerb (1.4 m left, 7.1 m right at
  // the gate). Keep the original default for the random stress runs.
  const painted = via && (s.fwd || s.back) ? lanesOf(s)[step.away ? 0 : 1][0] : undefined;
  const off = s.ma + s.mb >= 10 * all - 2 ? 0 : painted !== undefined ? (step.away ? -painted : painted)
    : s.oneway || left + right < ALONE ? (left - right) / 2 : left * 0.5;
  const cut = whole ? 0 : Math.min(8, Math.hypot(pts[n - 1][0] - pts[0][0], pts[n - 1][1] - pts[0][1]) * 0.3), height = (u: number) => {
    if (s.y.length < 2) return null;
    const f = Math.max(0, Math.min(1, u / (all || 1))) * (s.y.length - 1), i = Math.min(s.y.length - 2, Math.floor(f)), y = (s.y[i] + (s.y[i + 1] - s.y[i]) * (f - i)) / 100;
    return y;
  };
  for (let k = 0; k < n; k++) {
    const a = pts[Math.max(0, k - 1)], b = pts[Math.min(n - 1, k + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let [x, z] = pts[k];
    // (the ends lie in the middle of a junction: kept clear of it, the corner is rounded by the driver)
    if (cut && k === 0 && n > 1) (x += ((pts[1][0] - x) / Math.hypot(pts[1][0] - x, pts[1][1] - z)) * cut), (z += ((pts[1][1] - pts[0][1]) / Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1])) * cut);
    else if (cut && k === n - 1 && n > 1) (x += ((pts[n - 2][0] - x) / Math.hypot(pts[n - 2][0] - x, pts[n - 2][1] - z)) * cut), (z += ((pts[n - 2][1] - pts[n - 1][1]) / Math.hypot(pts[n - 2][0] - pts[n - 1][0], pts[n - 2][1] - pts[n - 1][1])) * cut);
    out.push([x + ((b[1] - a[1]) / L) * off, z - ((b[0] - a[0]) / L) * off, height(step.away ? run[k] : all - run[k])]);
  }
  return { pts: out, length: all, h: Math.atan2(pts[n - 1][0] - pts[n - 2][0], pts[n - 1][1] - pts[n - 2][1]), from: Math.atan2(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) };
}
/** the streets that can be entered at each node */
const entries = (g: Roads) => {
  const at = g.nodes.map(() => [] as Step[]);
  g.streets.forEach((s, i) => {
    if (s.level < 0 && !s.y.length) return;
    at[s.a].push({ s: i, away: true });
    if (!s.oneway) at[s.b].push({ s: i, away: false });
  });
  return at;
};
const turned = (a: number, b: number) => Math.abs(a - b - Math.PI * 2 * Math.round((a - b) / (Math.PI * 2)));

/** a way through the network on the left lane */
function stroll(g: Roads, from: [number, number], metres: number, seed: number): { line: Spot[]; names: string[] } {
  const rnd = dice(seed), at = entries(g);
  let best = 0, near = Infinity;
  g.streets.forEach((s, i) => {
    for (let k = 0; k < s.line.length; k += 2) {
      const d = Math.hypot(s.line[k] / 10 - from[0], s.line[k + 1] / 10 - from[1]);
      if (d < near && s.cls >= 2) (near = d), (best = i);
    }
  });
  const line: Spot[] = [], names: string[] = [];
  let step: Step | null = { s: best, away: true }, run = 0;
  const seen = new Map<number, number>();
  while (step && run < metres) {
    const now: Step = step, s: Roads['streets'][number] = g.streets[now.s], { pts, length, h } = lane(g, now);
    seen.set(now.s, (seen.get(now.s) ?? 0) + 1);
    if (g.names[s.name] && names[names.length - 1] !== g.names[s.name]) names.push(g.names[s.name]);
    line.push(...pts);
    run += length;
    let pick: Step | null = null, low = Infinity;
    for (const o of at[now.away ? s.b : s.a]) {
      if (o.s === now.s) continue;
      const q = g.streets[o.s], m = q.line.length, first = o.away ? [q.line[0], q.line[1], q.line[2], q.line[3]] : [q.line[m - 2], q.line[m - 1], q.line[m - 4], q.line[m - 3]];
      const d = turned(Math.atan2(first[2] - first[0], first[3] - first[1]), h);
      if (d > 2.3) continue;
      const cost = d + rnd() * 1.4 + (seen.get(o.s) ?? 0) * 2 + (q.cls < 2 ? 0.7 : 0);
      if (cost < low) (low = cost), (pick = o);
    }
    step = pick;
  }
  return { line, names };
}

/** a way with no more than `reach` metres on the ground before and after what is not */
function trimmed(line: Spot[], reach: number): Spot[] {
  const off = (from: number, by: 1 | -1) => {
    let i = from, run = 0;
    for (; i + by >= 0 && i + by < line.length; i += by) {
      const L = Math.hypot(line[i + by][0] - line[i][0], line[i + by][1] - line[i][1]), f = (reach - run) / (L || 1);
      if (run + L >= reach) return { i, p: [line[i][0] + (line[i + by][0] - line[i][0]) * f, line[i][1] + (line[i + by][1] - line[i][1]) * f, line[i][2]] as Spot };
      run += L;
    }
    return { i, p: line[i] };
  };
  const first = line.findIndex((p) => p[2] !== null);
  if (first < 0) return line;
  let last = line.length - 1;
  while (line[last][2] === null) last--;
  const a = off(first, -1), b = off(last, 1);
  return [a.p, ...line.slice(a.i, b.i + 1), b.p];
}

/** the ways over, along and through what does not lie on the ground, straight on, from the streets before to those after */
function structures(g: Roads): { line: Spot[]; name: string; at: Step }[] {
  const out: { line: Spot[]; name: string; at: Step }[] = [], away = entries(g), seen = new Set<number>();
  const back = g.nodes.map(() => [] as Step[]);
  g.streets.forEach((s, i) => {
    if (s.level < 0 && !s.y.length) return;
    back[s.b].push({ s: i, away: true });
    if (!s.oneway) back[s.a].push({ s: i, away: false });
  });
  const known = new Map<number, ReturnType<typeof lane>>(), of = (o: Step) => {
    const key = 2 * o.s + (o.away ? 1 : 0);
    return known.get(key) ?? known.set(key, lane(g, o, true)).get(key)!;
  };
  g.streets.forEach((first, i) => {
    if (!first.level || seen.has(i) || first.cls < 1) return;
    // (a lane by a river ends at a house: only as much of it as brings a vehicle up to speed)
    const way: Step[] = [{ s: i, away: true }], reach = first.cls < 3 ? 18 : 70;
    for (const ahead of [true, false]) for (let run = 0; run < reach;) {
      const end = ahead ? way[way.length - 1] : way[0], s = g.streets[end.s], q = of(end);
      let pick: Step | null = null, low = first.cls < 3 ? 0.4 : 0.7;
      for (const o of (ahead ? away : back)[ahead === end.away ? s.b : s.a]) {
        if (way.some((w) => w.s === o.s) || g.streets[o.s].cls < 1) continue;
        const d = turned(ahead ? of(o).from : of(o).h, ahead ? q.h : q.from) + (g.streets[o.s].level ? 0 : 0.05);
        if (d < low) (low = d), (pick = o);
      }
      if (!pick) break;
      if (ahead) way.push(pick);
      else way.unshift(pick);
      run = g.streets[pick.s].level ? 0 : run + of(pick).length;
    }
    for (const w of way) if (g.streets[w.s].level) seen.add(w.s);
    out.push({ line: trimmed(way.flatMap((w) => of(w).pts), reach), name: [...new Set(way.map((w) => g.names[g.streets[w.s].name]).filter(Boolean))].join(', '), at: way.find((w) => g.streets[w.s].level)! });
  });
  return out;
}

/** the line every metre, its corners rounded */
function smooth(line: Spot[]): Spot[] {
  const mix = (a: Spot, b: Spot, u: number): Spot => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] === null || b[2] === null ? (u < 0.5 ? a : b)[2] : a[2] + (b[2] - a[2]) * u];
  let pts = line;
  for (let r = 0; r < 3; r++) {
    const out: Spot[] = [pts[0]];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.4) continue;
      out.push(mix(a, b, 0.25), mix(a, b, 0.75));
    }
    out.push(pts[pts.length - 1]);
    pts = out;
  }
  const out: Spot[] = [pts[0]];
  let left = 1;
  for (let i = 1; i < pts.length; i++) {
    let a = pts[i - 1];
    const b = pts[i];
    let L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (L >= left) (a = mix(a, b, left / L)), out.push(a), (L = Math.hypot(b[0] - a[0], b[1] - a[1])), (left = 1);
    left -= L;
  }
  return out;
}

/** the stretches of a line that lie in the town, up to a little before the parapet that closes a road at its edge */
function within(line: Spot[], tiles: Tiles): Spot[][] {
  const out: Spot[][] = [], EDGE = 16;
  for (let i = 0, from = -1; i <= line.length; i++) {
    const on = i < line.length && tiles.built(line[i][0], line[i][1]);
    if (on && from < 0) from = i;
    if (on || from < 0) continue;
    const part = line.slice(from ? from + EDGE : 0, i < line.length ? i - EDGE : i);
    if (part.length > 40 && part.some((p) => p[2] !== null)) out.push(part);
    from = -1;
  }
  return out;
}

/** what a drive was like */
interface Drive {
  km: number;
  s: number;
  worst: number;
  /** ms with more than 1.6 g on the body */
  hard: number;
  air: number;
  tilt: number;
  hits: number;
  hung: string[];
  /** … and at how many places */
  spots: number;
  falls: number;
  knocks: { g: number; x: number; z: number; v: number }[];
  hitAt: string[];
  /** the first place where it was under the ground */
  fell: string;
  /** ms of work for a simulated second */
  cost: number;
}

const cap = +opt('kmh', '60') / 3.6, LOG = process.argv.includes('--log'), TRACE = +opt('trace', '0'), track = new Track(SHINJUKU);

/** one vehicle along a way */
function drive(id: CarId, way: Spot[]): Drive {
  const heading = (i: number) => Math.atan2(way[Math.min(way.length - 1, i + 1)][0] - way[Math.max(0, i - 1)][0], way[Math.min(way.length - 1, i + 1)][1] - way[Math.max(0, i - 1)][1]);
  /** the speed each metre allows (m/s) */
  const pace = (lat: number) => {
    const v = way.map((_, i) => Math.min(cap, Math.max(2.5, Math.sqrt(lat / Math.max(1e-4, turned(heading(Math.min(way.length - 1, i + 3)), heading(Math.max(0, i - 3))) / 6)))));
    for (let i = v.length - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * 3.2));
    return v;
  };
  const spec = CAR_SPECS[id], tiles = new Tiles(), physics = new CityPhysics(track, tiles as unknown as CityStream);
  tiles.physics = physics;
  tiles.round(way[2][0], way[2][1]);
  // (what lies round the start, before it is asked how high the road is there)
  const ready = (p: { x: number; z: number }) => (tiles.round(p.x, p.z), physics.round([p as Vector3]), physics.round([p as Vector3]));
  ready({ x: way[2][0], z: way[2][1] });
  /** is there room for its wheels on both sides of a place on the way: no water, no edge of a deck? */
  const firm = (i: number) => {
    const [x, z, y] = way[i], a = heading(i), half = CAR_SPECS[id].size.width / 2 + 0.3;
    return [-half, half].every((o) => {
      const px = x + Math.cos(a) * o, pz = z - Math.sin(a) * o;
      return y === null ? physics.kindAt(px, pz) !== KIND.water : Math.abs((physics.surface(px, pz, y + 1) ?? -99) - y) < 1;
    });
  };
  /** where the road lies there: on the ground, or as high as the street does */
  const road = ([x, z, y]: Spot) => (y === null ? physics.heightAt(x, z) : physics.surface(x, z, y + 1)) ?? y ?? 0;
  const sim = new VehicleSim(physics, spec, new Vector3(way[2][0], road(way[2]), way[2][1]), heading(2)), v = pace(spec.train || spec.tank ? 2.2 : 4.5), input = emptyInput();
  sim.assist = 1, (sim.autoShift = true);
  let at = 2, t = 0, air = 0, hits = 0, lastHit = -9, worst = 0, tilt = 0, falls = 0, slow = 0, off = 0, hard = 0, last = new Vector3();
  /** `*`: on what is not on the ground, or less than 12 m from it */
  const where = () => (way.slice(Math.max(0, at - 12), at + 12).some((q) => q[2] !== null) ? '*' : '');
  const knocks: Drive['knocks'] = [], hung: string[] = [], hitAt: string[] = [], past: string[] = [];
  let show = 0, shown = 0, fell = '', spots = 0, lastHung = -99;
  const t0 = performance.now(), most = Math.max(900, (way.length / cap) * 3);
  while (at < way.length - 4 && t < most) {
    const p = sim.position;
    if (Math.round(t / PHYSICS_DT) % 30 === 0) ready(p);
    // where it is on the way
    for (let k = at, low = Infinity; k < Math.min(way.length, at + 25); k++) {
      const d = Math.hypot(way[k][0] - p.x, way[k][1] - p.z);
      if (d < low) (low = d), (at = k), (off = d);
    }
    const speed = sim.forwardSpeed, look = Math.max(4 + spec.wheelbase * 0.5, speed * 0.55), aim = way[Math.min(way.length - 1, at + Math.round(look))], f = sim.forward;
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
    if (Math.abs(up) > 1.6 && t > 0.3) knocks.push({ g: up, x: p.x, z: p.z, v: speed }), (hard += PHYSICS_DT * 1000);
    if (t > 0.3) worst = Math.max(worst, Math.abs(up));
    if (sim.wheels.some((w) => !w.grounded)) air += PHYSICS_DT;
    tilt = Math.max(tilt, Math.acos(Math.min(1, sim.up.y)));
    // (the first moments: it is being set down on its wheels)
    if (sim.impact > 0.15 && t > 0.3 && t - lastHit > 0.5) hits++, (lastHit = t), hitAt.length < 6 && hitAt.push(`${where()}${p.x.toFixed(0)},${p.z.toFixed(0)} (${touching(physics, sim)}; ${nearest(tiles, p.x, p.z)}; ground ${(physics.surface(p.x, p.z, p.y + 1) ?? NaN).toFixed(1)}, car ${p.y.toFixed(1)})`);
    if (p.y < (physics.surface(p.x, p.z, (way[at][2] ?? physics.heightAt(p.x, p.z) ?? p.y) + 1) ?? p.y) - 3) falls++, (fell ||= `${where()}${p.x.toFixed(0)},${p.z.toFixed(0)}`);
    slow = speed < 0.6 ? slow + PHYSICS_DT : 0;
    if (slow > 4 || off > 14 || sim.isFlipped) {
      hung.push(`${where()}${p.x.toFixed(0)},${p.z.toFixed(0)}${sim.isFlipped ? ' on its roof' : off > 14 ? ' off the way' : ''}`);
      if (at - lastHung > 60) spots++;
      (slow = 0), (at += 12);
      // (a bend cut over the water beside a bridge, or over its parapet, is no place to put it down: it needs its width and its length there)
      while (at < way.length - 5 && ![-3, 0, 3].every((k) => firm(Math.max(0, at + k)))) at++;
      lastHung = at;
      // (no such place up to the way's end: the drive is over. Put down at its last metre it would hang there again and again)
      if (at >= way.length - 5) break;
      ready({ x: way[at][0], z: way[at][1] });
      sim.reset(new Vector3(way[at][0], road(way[at]), way[at][1]), heading(at), 0);
      last.set(0, 0, 0);
      if (hung.length > 25) break;
    }
    if (LOG && Math.round(t / PHYSICS_DT) % 240 === 0) console.log(t.toFixed(0), `${p.x.toFixed(0)},${p.z.toFixed(0)}`, `${(speed * 3.6).toFixed(0)} km/h`, `off ${off.toFixed(1)}`, `y ${p.y.toFixed(1)}${way[at][2] === null ? '' : ` of ${way[at][2]!.toFixed(1)}`}`);
  }
  physics.dispose();
  knocks.sort((a, b) => Math.abs(b.g) - Math.abs(a.g));
  return { km: at / 1000, s: t, worst, hard, air, tilt: (tilt * 180) / Math.PI, hits, hung, spots, falls, fell, knocks: knocks.filter((k, i) => i === 0 || knocks.slice(0, i).every((q) => Math.hypot(q.x - k.x, q.z - k.z) > 4)).slice(0, 5), hitAt, cost: (performance.now() - t0) / t };
}
const told = (d: Drive) => [
  d.knocks[0] && `   knocks ${d.knocks.map((k) => `${k.g.toFixed(1)} g at ${k.x.toFixed(0)},${k.z.toFixed(0)} (${(k.v * 3.6).toFixed(0)} km/h)`).join(' | ')}`,
  d.fell && `   fell at ${d.fell}`,
  d.hung.length && `   hung ${d.hung.slice(0, 8).join(' | ')}`,
  d.hitAt.length && `   hit ${d.hitAt.join(' | ')}`,
].filter(Boolean).join('\n');

const SHARDS = Math.max(1, +opt('workers', '8')), ALL = process.argv.includes('--structures');
const chosen = opt('streets', '');
if (ALL && chosen) throw Error('Pick either --structures or --streets');
if (ALL && !process.env.SHARD && !TRACE && !LOG) {
  // every way with every vehicle, shared out over some processes
  const t0 = performance.now(), parts = await Promise.all(Array.from({ length: SHARDS }, (_, k) => new Promise<string>((ok, bad) => {
    let s = '';
    const p = spawn(process.execPath, [...process.execArgv, ...process.argv.slice(1)], { env: { ...process.env, SHARD: `${k}` }, stdio: ['ignore', 'pipe', 'inherit'] });
    p.stdout.on('data', (d: Buffer) => (s += d)), p.on('exit', (code) => (code ? bad(new Error(`part ${k} ended with ${code}`)) : ok(s)));
  }))), all = parts.flatMap((s) => s.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as { id: CarId; name: string; x: number; z: number; d: Drive }));
  for (const id of cars) {
    const mine = all.filter((a) => a.id === id), sum = (f: (d: Drive) => number) => mine.reduce((s, a) => s + f(a.d), 0), bad = mine.filter(({ d }) => d.hung.length || d.falls || d.hits || d.worst > 6).sort((a, b) => b.d.hung.length - a.d.hung.length || b.d.falls - a.d.falls || b.d.hits - a.d.hits || b.d.worst - a.d.worst);
    console.log(`${id.padEnd(8)} ${mine.length} ways, ${sum((d) => d.km).toFixed(1)} km in ${sum((d) => d.s).toFixed(0)} s: hardest knock ${Math.max(...mine.map((a) => a.d.worst)).toFixed(1)} g, over 1.6 g ${sum((d) => d.hard).toFixed(0)} ms, a wheel in the air ${((sum((d) => d.air) / sum((d) => d.s)) * 100).toFixed(1)} %, tilt ${Math.max(...mine.map((a) => a.d.tilt)).toFixed(0)}°, walls hit ${sum((d) => d.hits)}, hung ${sum((d) => d.hung.length)} at ${sum((d) => d.spots)} places, under the ground ${sum((d) => d.falls)}; trouble on ${bad.length} ways`);
    for (const { name, x, z, d } of bad.slice(0, +opt('list', '12'))) console.log(`  (${x.toFixed(0)}, ${z.toFixed(0)}) ${name || '-'}: ${d.km.toFixed(2)} km, ${d.worst.toFixed(1)} g, hung ${d.hung.length}, hit ${d.hits}, under the ground ${d.falls}\n${told(d)}`);
  }
  console.log(`${((performance.now() - t0) / 1000).toFixed(0)} s`);
  process.exit(0);
}
await initRapier();
const roads = decodeRoads(gunzipSync(readFileSync(`${PACK}/roads.bin`)));
if (chosen) {
  const town = new Tiles();
  for (const key of chosen.split(',')) {
    const s = Number(key);
    if (!/^\d+$/.test(key) || !roads.streets[s]) throw Error(`Invalid street ${key}`);
    for (const away of roads.streets[s].oneway ? [true] : [true, false]) {
      const line = smooth(lane(roads, { s, away }, true).pts);
      if (line.length < 8 || !line.every(([x, z]) => town.built(x, z))) throw Error(`No complete drive on street ${s}`);
      for (const id of cars) {
        const d = drive(id, line);
        const finished = Math.round(1000 * d.km) >= line.length - 4 && !d.hits && !d.hung.length && !d.falls;
        console.log(JSON.stringify({ s, away, id, m: line.length - 1, finished, hits: d.hits, hung: d.hung, falls: d.falls,
          seconds: +d.s.toFixed(2), hard: Math.round(d.hard), worst: +d.worst.toFixed(2) }));
        if (!finished) {
          if (told(d)) console.log(told(d));
          process.exitCode = 1;
        }
      }
    }
  }
} else if (ALL) {
  const [nx, nz, nr] = opt('near', '0,0,1e9').split(',').map(Number), k = +(process.env.SHARD ?? -1);
  const town = new Tiles(), jobs = structures(roads).map((w) => ({ ...w, x: roads.streets[w.at.s].line[0] / 10, z: roads.streets[w.at.s].line[1] / 10 })).filter((w) => Math.hypot(w.x - nx, w.z - nz) < nr).flatMap((w) => within(smooth(w.line), town).flatMap((line) => cars.map((id) => ({ id, w, line }))));
  // (the longest first, each to who has the least so far)
  const load = new Array<number>(SHARDS).fill(0);
  for (const j of jobs.sort((a, b) => b.line.length - a.line.length)) {
    const to = load.indexOf(Math.min(...load));
    load[to] += j.line.length;
    if (k < 0) console.log(`${j.id} ${j.w.name || '-'}: ${(j.line.length / 1000).toFixed(2)} km from ${j.line[0][0].toFixed(0)},${j.line[0][1].toFixed(0)}`), console.log(told(drive(j.id, j.line)));
    else if (to === k) await new Promise<void>((ok) => process.stdout.write(JSON.stringify({ id: j.id, name: j.w.name, x: j.line[0][0], z: j.line[0][1], d: drive(j.id, j.line) }) + '\n', () => ok()));
  }
} else if (via) {
  const nodes = via.split(',').map((str) => {
    if (!/^\d+$/.test(str) || !roads.nodes[Number(str)]) throw Error(`Invalid node ${str}`);
    return Number(str);
  });
  if (nodes.length < 2) throw Error('Give at least two nodes for --via');
  const at = entries(roads), chain: Step[] = [];
  for (let k = 1; k < nodes.length; k++) {
    const list = at[nodes[k - 1]].filter(({ s, away }) => (away ? roads.streets[s].b : roads.streets[s].a) === nodes[k]);
    if (list.length !== 1) throw Error(`Expected one connection ${nodes[k - 1]} → ${nodes[k]}, got ${list.length}`);
    chain.push(list[0]);
  }
  const town = new Tiles(), line = smooth(chain.flatMap((step) => lane(roads, step).pts));
  if (line.length < 8 || !line.every(([x, z]) => town.built(x, z))) throw Error('No complete drive on the requested route');
  console.log('streets', chain.map(({ s, away }) => (away ? '' : '-') + s).join(','));
  for (const id of cars) {
    const d = drive(id, line);
    const finished = Math.round(1000 * d.km) >= line.length - 4 && !d.hits && !d.hung.length && !d.falls;
    console.log(JSON.stringify({ id, finished, m: line.length - 1, hits: d.hits, hung: d.hung, falls: d.falls,
      seconds: +d.s.toFixed(2), hard: Math.round(d.hard), worst: +d.worst.toFixed(2) }));
    if (!finished) {
      if (told(d)) console.log(told(d));
      process.exitCode = 1;
    }
  }
} else {
  const from = opt('from', '-430,830').split(',').map(Number) as [number, number], way = stroll(roads, from, +opt('km', '2') * 1000, +opt('seed', '1')), all = smooth(way.line), town = new Tiles();
  // (a street may lead out of what is built: the free mode turns a player back there)
  const out = all.findIndex(([x, z]) => !town.built(x, z)), line = out < 0 ? all : all.slice(0, Math.max(8, out - 16));
  console.log(`${(line.length / 1000).toFixed(2)} km: ${way.names.join(' → ')}`);
  for (const id of cars) {
    const d = drive(id, line);
    console.log(`${id.padEnd(8)} ${d.km.toFixed(2)} km in ${d.s.toFixed(0)} s (${((d.km * 3600) / d.s).toFixed(0)} km/h), hardest knock ${d.worst.toFixed(1)} g, over 1.6 g ${d.hard.toFixed(0)} ms, a wheel in the air ${((d.air / d.s) * 100).toFixed(1)} %, tilt ${d.tilt.toFixed(0)}°, walls hit ${d.hits}, hung ${d.hung.length}, under the ground ${d.falls}; ${d.cost.toFixed(1)} ms a simulated second`);
    if (told(d)) console.log(told(d));
  }
}
