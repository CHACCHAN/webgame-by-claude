// bun tools/city/signal-heads.ts
// Enumerate the surveyed heads at both mesh qualities. The lamp
// corners and their controller bytes must also agree across builds.
import { ok } from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildNear } from '../../src/game/city/build';
import { decodeRoads, decodeSheet, PER, PROP, SHEET, signalOf, TILE, type CityIndex } from '../../src/game/city/format';
import { signal, walkSignal } from '../../src/game/city/furniture';
import { Walls } from '../../src/game/city/houses';
import { Solids, STUFF, Wires } from '../../src/game/city/mesh';
import { decodeParks, withParks } from '../../src/game/city/parks';
import { boardsOf } from '../../src/game/city/signs';
import { withStations } from '../../src/game/city/stations';
import type { StreetOut } from '../../src/game/city/street';

const base = 'public/city/shinjuku/';
const index: CityIndex = JSON.parse(readFileSync(base + 'index.json', 'utf8'));
const boards = boardsOf(index);
const counts = Array.from({ length: 2 }, () => Array.from({ length: 2 }, () => ({
  lamps: 0, heads: 0, triangles: 0, maxTriangles: 0, maxVertices: 0, vertices: 0, armed: 0,
})));
const hashes = counts.map(() => createHash('sha256'));
for (const name of readdirSync(base).filter((f) => /^-?\d+_-?\d+\.bin$/.test(f)).sort()) {
  const sheet = withStations(decodeSheet(gunzipSync(readFileSync(base + name))));
  for (const [k, tile] of sheet.tiles.entries()) {
    if (!tile) continue;
    const seed = Math.imul(sheet.i * 4096 + sheet.j * 64 + k, 0x9e3779b1);
    for (const [i, p] of tile.props.entries()) {
      if (p.t !== PROP.signal && p.t !== PROP.walkSignal) continue;
      const walk = p.t === PROP.walkSignal, { arm, controller, phase } = signalOf(p.p);
      const q = { ...p, x: p.x / 100, z: p.z / 100, a: p.a * Math.PI / 128, y: 0 };
      for (const fine of [false, true]) {
        const out: StreetOut = { tall: new Solids(!fine), low: new Solids(!fine), faces: new Walls(),
          wires: new Wires(), boards, lamps: [], posts: [], fine };
        (walk ? walkSignal : signal)(out, q, seed ^ (i * 7919));
        const g = out.tall.buffers(), detail = out.low.buffers(), l = g.attributes.look.array, pos = g.attributes.position.array;
        const hash = hashes[+fine];
        hash.update(JSON.stringify([name, k, i, out.posts]));
        let corners = 0;
        for (let j = 0; j < l.length; j += 4) {
          if (l[j + 3] !== STUFF.signal) continue;
          const which = l[j + 2] >> 5;
          ok((walk ? which === 3 || which === 4 : which <= 2) &&
            (l[j] + (l[j + 1] >> 5) * 256 === controller) && (((l[j + 1] >> 4) & 1) === phase));
          hash.update(JSON.stringify([...l.slice(j, j + 4), ...pos.slice(j / 4 * 3, j / 4 * 3 + 3)]));
          corners++;
        }
        ok(corners === (walk ? 8 : 12) && out.posts.length === 4);
        const stat = counts[+fine][+walk], t = (g.index.length + detail.index.length) / 3, v = out.tall.count + out.low.count;
        stat.lamps += corners / 4;
        stat.heads++;
        stat.armed += +!!arm;
        stat.triangles += t;
        stat.vertices += v;
        stat.maxTriangles = Math.max(stat.maxTriangles, t);
        stat.maxVertices = Math.max(stat.maxVertices, v);
      }
    }
  }
}
const [a, b] = hashes.map((h) => h.digest('hex'));
console.log(JSON.stringify({ lampsAndPosts: a, plain: counts[0], fine: counts[1] }, null, 2));
ok(counts[0].every((s) => s.heads > 0) && a === b);

// Confirm the camera targets from the actual worker buffers. Here
// the bases include the kerb level (not the zero used for counts).
const read = (name: string) => gunzipSync(readFileSync(base + name + '.bin'));
const roads = decodeRoads(read('roads')), parks = decodeParks(read('parks'));
const cameras = JSON.parse(readFileSync('../docs/realism/views/signal-heads.json', 'utf8')) as
  [string, [number, string, number], [number, string, number], { fov: number }][];
for (const [name, k, check] of [
  ['0_2', 15, [['five', 0, 1, 0], ['walk', 1, 4, .185], ['walk', 1, 3, -.185]]],
  ['1_2', 8, [['short', 1, 1, 0]]],
] as const) {
  const sheet = withParks(withStations(decodeSheet(read(name))), parks);
  const x = sheet.i * SHEET + (k % PER) * TILE, z = sheet.j * SHEET + Math.floor(k / PER) * TILE;
  for (const finer of [false, true]) {
    const t = buildNear(sheet, k, () => .3, { tops: null, key: [0, 1, 0], depths: false, finer },
      boards, true, true, finer, finer ? { roads } : undefined)!;
    const { look, position } = t.tall.attributes;
    for (const [label, phase, lamp, dy] of check) {
      const [, , aim] = cameras.find(([id]) => id === label)!;
      // The rear view targets the brackets, 39 cm to the left
      // and 6 cm behind the lamp when seen from the approach.
      // The two photographs use fixed camera targets. The new
      // crossing lowered the foot of the pedestrian pole by 5 cm.
      const [u, aimY, v] = aim.map(Number), heading = 138 * Math.PI / 128;
      const cy = aimY - (label === 'walk' ? .05 : 0);
      const cx = u + (label === 'short' ? .39 * Math.cos(heading) + .06 * Math.sin(heading) : 0);
      const cz = v + (label === 'short' ? .06 * Math.cos(heading) - .39 * Math.sin(heading) : 0);
      let found = 0;
      for (let i = 0; i < look.array.length; i += 4) {
        const a = look.array, p = position.array, j = i / 4 * 3;
        if (a[i + 3] !== STUFF.signal || a[i] + (a[i + 1] >> 5) * 256 !== 345 ||
          (a[i + 1] & 31) !== 1 + phase * 16 || a[i + 2] !== 1 + lamp * 32) continue;
        if (Math.hypot(x + (p[j] + p[j + 6]) / 2 - cx, (p[j + 1] + p[j + 7]) / 2 - cy - dy,
          z + (p[j + 2] + p[j + 8]) / 2 - cz) < .0002) found++;
      }
      ok(found === 1, label + ' lamp ' + lamp);
    }
  }
}
