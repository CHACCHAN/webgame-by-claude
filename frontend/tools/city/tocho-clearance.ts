// bun tools/city/tocho-clearance.ts
// Drive envelopes along both carriageways, including the canopies
// and the underside of Tocho-dori. Report buses separately, even on lanes they cannot use.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { buildFar, buildNear, latticeAt } from '../../src/game/city/build';
import { CityPhysics } from '../../src/game/city/CityPhysics';
import type { CityStream, Near } from '../../src/game/city/CityStream';
import { decodeParks, withParks } from '../../src/game/city/parks';
import { decodeRoads, decodeSheet, decodeTops, SHEET, TILE, type CityIndex } from '../../src/game/city/format';
import type { Buffers } from '../../src/game/city/mesh';
import { landmarksOf } from '../../src/game/city/landmarks';
import { boardsOf } from '../../src/game/city/signs';
import { SHINJUKU } from '../../src/game/city/shinjuku';
import { withStations } from '../../src/game/city/stations';
import { lifeOf } from '../../src/game/city/towns';
import { along, courseOf, lanesOf, weave } from '../../src/game/city/traffic/paths';
import { routes } from '../../src/game/city/traffic/timetable';
import { PLACE, STRIDE, readFleet } from '../../src/game/city/traffic/fleetFile';
import { TOWN } from '../../src/game/city/traffic/fleet';
import { buildFrom } from '../../src/game/city/traffic/TrafficView';
import { initRapier } from '../../src/game/vehicle/PhysicsWorld';
import { Track } from '../../src/game/track/Track';

const dir = 'public/city/shinjuku';
const read = (file: string, base = dir) => new Uint8Array(gunzipSync(readFileSync(base + '/' + file + '.bin')));
const index: CityIndex = JSON.parse(readFileSync(dir + '/index.json', 'utf8'));
const sheet = withStations(withParks(decodeSheet(read('-4_2')), index.parks ? decodeParks(read('parks')) : null));
const roads = decodeRoads(read('roads'));
const web = weave(roads);
const through = roads.streets.flatMap((s, i) => {
  if (roads.names[s.name] !== 'ふれあい通り' || s.level !== 0) return [];
  const c = courseOf(s);
  if (Math.min(...c.x) >= -1660 || Math.max(...c.x) <= -1616) return [];
  const runs = web.runs.filter(r => r.pieces.some(p => p.street === i));
  assert.equal(runs.length, 1);
  const lanes = lanesOf(s)[0];
  assert.equal(lanes.length, runs[0].lanes);
  return [{ c, lanes, run: runs[0] }];
});
assert.equal(through.length, 2);

await MeshoptDecoder.ready;
const fleet = readFleet(read('fleet', 'public/models/traffic'), MeshoptDecoder);
function vehicle(id: string) {
  const k = fleet.head.kinds.findIndex(q => q.id === id);
  const kind = TOWN.find(q => q.id === id)!;
  const model = buildFrom(fleet.head.kinds[k], kind);
  const on = routes(web, kind.heavy!);
  const paths = through.map(({ run: r }) => Array.from(on.slice(r.first, r.first + r.lanes)));
  console.log(id, 'eligible lane flags', paths);
  assert.equal(paths.flat().filter(Boolean).length, id === 'truck' ? 2 : 0);
  let height = 0, half = 0, end = 0;
  for (const r of fleet.ranges[k]) {
    for (let i = r.corner; i < r.corner + r.corners; i++) {
      const p = STRIDE * i;
      height = Math.max(height, fleet.corners[p + 1] / PLACE);
      half = Math.max(half, Math.abs(fleet.corners[p]) / PLACE);
      end = Math.max(end, Math.abs(fleet.corners[p + 2]) / PLACE);
    }
  }
  console.log(id, 'height, half width and half length incl. protrusions', height, half, end);
  return { ...model, id, height, half, end };
}
const vehicles = ['truck', 'bus'].map(vehicle);
const X = -4 * SHEET, Z = 2 * SHEET, x0 = X + 3 * TILE, z0 = Z + TILE;
const close = (x: number) => x.toFixed(3);

// A vertical section through drawn ground, fascia and soffit triangles.
// Omit walls of zero projected area. Collision strips are tested separately.
function section(block: Buffers, x0: number, z0: number) {
  const p = block.attributes.position.array, index = block.drawIndex ?? block.index;
  const faces: { x: number; z: number; y: number; u: number; v: number; a: number; b: number; h: number; k: number }[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const j = 3 * index[i], r = 3 * index[i + 1], s = 3 * index[i + 2];
    const x = p[j] + x0, z = p[j + 2] + z0, y = p[j + 1];
    const u = p[r] - p[j], v = p[r + 2] - p[j + 2], a = p[s] - p[j], b = p[s + 2] - p[j + 2];
    if (Math.max(x, x + u, x + a) < -1664 || Math.min(x, x + u, x + a) > -1542 ||
        Math.max(z, z + v, z + b) < 1208 || Math.min(z, z + v, z + b) > 1270) continue;
    const det = u * b - v * a;
    if (Math.abs(det) < 1e-8) continue;
    faces.push({ x, z, y, u: u / det, v: v / det, a: a / det, b: b / det, h: p[r + 1] - y, k: p[s + 1] - y });
  }
  return (x: number, z: number, above = -Infinity) => {
    let height = Infinity;
    for (const f of faces) {
      const dx = x - f.x, dz = z - f.z;
      const r = f.b * dx - f.a * dz, s = f.u * dz - f.v * dx;
      if (r < -1e-6 || s < -1e-6 || r + s > 1 + 1e-6) continue;
      const y = f.y + r * f.h + s * f.k;
      if (y > above && y < height) height = y;
    }
    return height;
  };
}

// The west deck is convex in plan. Test both vertical clearance and
// the supporting lines of its footprint. A whole arm triangle must be
// clear of the stone along at least one of these axes.
function lampClearance(buffers: Buffers[], x: number, z: number) {
  const r = sheet.tiles[7]!.buildings[9].ring.map(a => a / 100);
  let gap = Infinity, inside = 0;
  for (const mesh of buffers) {
    const v = mesh.attributes.position.array;
    for (let k = 0; k < mesh.index.length; k += 3) {
      const a = 3 * mesh.index[k], b = 3 * mesh.index[k + 1], c = 3 * mesh.index[k + 2];
      if (Math.hypot(v[a] - x, v[a + 2] - z) > 2.3) continue;
      const below = 46.17 - Math.max(v[a+1], v[b+1], v[c+1]), above = Math.min(v[a+1], v[b+1], v[c+1]) - 47.83;
      let best = Math.max(below, above), vertex = -Infinity;
      for (let i = 0; i < r.length; i += 2) {
        const j = (i + 2) % r.length, dx = r[j] - r[i], dz = r[j+1] - r[i+1];
        const outside = (k: number) => (v[k] - r[i]) * dz - (v[k + 2] - r[i + 1]) * dx;
        vertex = Math.max(vertex, outside(a));
        best = Math.max(best, Math.min(outside(a), outside(b), outside(c)) / Math.hypot(dx, dz));
      }
      if (vertex < 0 && v[a+1] >= 46.2 && v[a+1] <= 47.83) inside++;
      gap = Math.min(gap, best);
    }
  }
  return { gap, inside };
}

const boards = { ...boardsOf(index), marks: landmarksOf(dir) };
const towns = index.towns.map(t => lifeOf(t.name)), life = (n: number) => towns[n] ?? .3;
const top = decodeTops(read('tops'));
const stream = {
  heightAt: (x: number, z: number) => latticeAt(sheet.y, x - X, z - Z),
  land: () => sheet.y,
};
await initRapier();
for (const mode of ['near', 'ultra', 'far'] as const) {
  const ultra = mode === 'ultra';
  const physics = new CityPhysics(new Track(SHINJUKU), stream as unknown as CityStream);
  const near = mode === 'far' ? null : buildNear(sheet, 7, life,
    { tops: top, key: [-0.5, 0.45, 0.6], depths: true, finer: ultra },
    boards, undefined, undefined, ultra, ultra ? { roads } : undefined);
  if (near) physics.add({ x: x0, z: z0, sheet: '-4_2', k: 7, data: near } as unknown as Near);
  if (near) {
    const original = structuredClone(sheet);
    original.tiles[7]!.props[6].a = 136;
    original.tiles[7]!.props[10].a = 8;
    const upright = buildNear(original, 7, life, undefined, boards)!;
    for (const [x, z] of [[13.71, 110.05], [10.5, 89.1]]) {
      const before = lampClearance([upright.tall, upright.little], x, z);
      console.log('old arm', x, z, 'minimum margin', close(before.gap), 'inside', before.inside);
      const { gap: dist } = lampClearance([near.tall, near.little], x, z);
      console.log(mode, 'lamp at', x, z, 'clear by at least', close(dist), 'm');
      assert.ok(Number.isFinite(dist) && dist > .2);
    }
  }
  const mesh = near ?? buildFar(sheet, life);
  const surface = (b: Buffers) => section(b, near ? x0 : X, near ? z0 : Z);
  const cover = surface(mesh.solids), ground = surface(mesh.ground);
  for (const [label, left, right] of [['passage', -1657, -1620], ['Tocho-dori', -1616, -1558]] as const) for (const v of vehicles) {
    let count = 0, worst = Infinity, closest = Infinity, shapeError = 0, below = 0;
    for (const { c, lanes } of through) {
      for (const lane of lanes) {
        // Sample half a metre apart along each lane. Align the high
        // bounding box with the plane through all four tyre contacts.
        for (let s = 0; s <= c.length; s += .5) {
          const [a, b, dx, dz] = along(c, s);
          if (a < left || a > right) continue;
          const x = a - dz * lane, z = b + dx * lane;
          // Follow the lower street. A probe cast from above both
          // roads would put the tyres on the deck we want to test.
          const from = stream.heightAt(x, z) + .85;
          const floor = (u: number, w: number) => {
            const y = physics.surface(x + dx * u - dz * w, z + dz * u + dx * w, from);
            assert.ok(y !== null && y > 31 && y < 42);
            return y;
          };
          const fl = floor(v.front, v.track), fr = floor(v.front, -v.track);
          const rl = floor(v.rear, v.track), rr = floor(v.rear, -v.track);
          const pitch = (fl + fr - rl - rr) / (2 * (v.front - v.rear));
          const roll = (fl - fr + rl - rr) / (4 * v.track);
          const y = (fl + fr) / 2 - pitch * v.front;
          const drawn = ground(x, z);
          assert.ok(Number.isFinite(drawn));
          shapeError = Math.max(shapeError, Math.abs(floor(0, 0) - drawn));
          for (const u of [-v.end, 0, v.end]) for (const w of [-v.half, 0, v.half]) {
            const px = x + dx * u - dz * w, pz = z + dz * u + dx * w;
            const h = cover(px, pz, y + .85);
            count++;
            if (h < Infinity) {
              below++;
              const available = h - (y + pitch * u + roll * w);
              worst = Math.min(worst, available);
              closest = Math.min(closest, available - v.height);
            }
          }
        }
      }
    }
    console.log(mode, label, v.id, 'checked', count, 'under', below, 'clearance m', close(worst),
      'spare m', close(closest), 'max ground discrepancy m', close(shapeError));
    assert.ok(below > 500 && closest > 2.3 && shapeError < .12);
  }
  physics.dispose();
}
