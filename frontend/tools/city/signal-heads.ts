// bun tools/city/signal-heads.ts
// Enumerate the surveyed heads at both mesh qualities. The lamp
// corners and their controller bytes must also agree across builds.
import { ok } from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeSheet, PROP, signalOf, type CityIndex } from '../../src/game/city/format';
import { signal, walkSignal } from '../../src/game/city/furniture';
import { Walls } from '../../src/game/city/houses';
import { Solids, STUFF, Wires } from '../../src/game/city/mesh';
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
