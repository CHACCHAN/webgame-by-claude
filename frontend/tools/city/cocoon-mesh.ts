// bun tools/city/cocoon-mesh.ts <output.json>
// Record the Float32 geometry from both worker paths for cocoon-fit.py.
// Demand contiguous copies of the measured vertices in the shipped pack.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildNear, buildFar } from '../../src/game/city/build';
import { COCOON, HALL, depth, hallPoint, isCocoon } from '../../src/game/city/cocoonShape';
import { addCocoon } from '../../src/game/city/cocoon';
import { decodeSheet, PER, TILE } from '../../src/game/city/format';
import { Walls, pack565 } from '../../src/game/city/houses';
import { Solids, STUFF, type Buffers, type V3 } from '../../src/game/city/mesh';

const sheet = decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/-3_1.bin')));
const index = 14, b = sheet.tiles[index]!.buildings.find(isCocoon)!;
const { x, z, base } = COCOON;

function geometry(near: boolean) {
  const out = { walls: new Walls(), solids: new Solids(), low: new Solids(), glows: [], names: new Map(), stops: [] };
  addCocoon(out, b, b.ring.map((v) => v / 100), near, pack565);
  const mesh = near ? buildNear(sheet, index, () => 0.4)! : buildFar(sheet, () => 0.4);
  const dx = near ? 0 : (index % PER) * TILE, dz = near ? 0 : Math.floor(index / PER) * TILE;
  function points(kind: 'walls' | 'solids', block: Buffers) {
    const p = mesh[kind].attributes.position.array, q = block.attributes.position.array;
    const start = p.findIndex((v, i) => i % 3 === 0 && v === Math.fround(q[0] + dx) && p[i + 1] === q[1] && p[i + 2] === Math.fround(q[2] + dz)
      && p[i + 3] === Math.fround(q[3] + dx) && p[i + 4] === q[4] && p[i + 5] === Math.fround(q[5] + dz));
    assert.ok(start >= 0, kind);
    const vertices: V3[] = [];
    for (let j = 0; j < q.length; j += 3) {
      const u = p[start + j] - dx, v = p[start + j + 1], w = p[start + j + 2] - dz;
      assert.ok(Math.hypot(u - q[j], v - q[j + 1], w - q[j + 2]) < 0.0001, kind + ' assembly');
      vertices.push([u - x, v - base, w - z]);
    }
    // Each normal is packed at 1/127. The second triangle of a bent
    // panel shares its first triangle's normal, including at the crown.
    const normal = block.attributes.normal.array;
    for (let j = 0; j < block.index.length; j += 3) {
      const v = block.index[j], a = vertices[v], c = vertices[block.index[j + 1]], d = vertices[block.index[j + 2]];
      const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2];
      const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const area2 = Math.hypot(nx, ny, nz);
      const dot = nx * normal[4 * v] + ny * normal[4 * v + 1] + nz * normal[4 * v + 2];
      assert.ok(area2 > 0.001 && dot > 0.98 * 127 * area2, kind + ' winding at ' + j / 3);
    }
    return vertices;
  }
  const walls = out.walls.buffers(), solids = out.solids.buffers();
  const p = points('walls', walls), q = points('solids', solids);
  const face = walls.attributes.face.array, look = solids.attributes.look.array;
  // Follow the two edges of each flat panel and of each turn-back.
  const edges: V3[][] = Array.from({ length: 6 }, () => []), cheeks: V3[][] = edges.map(() => []);
  for (let j = 0; j < p.length; j += 4) {
    const wing = face[4 * j + 1] - 1272;
    if (wing < 0 || wing > 2) continue;
    for (const [dst, first, last] of [
      [edges[wing * 2], 0, 3], [edges[wing * 2 + 1], 1, 2],
      [cheeks[wing * 2], 8, 11], [cheeks[wing * 2 + 1], 5, 6],
    ] as const) {
      if (!dst.length) dst.push(p[j + first]);
      dst.push(p[j + last]);
    }
  }
  assert.ok([...edges, ...cheeks].every((row) => row.length === 50));
  const eyes: V3[][] = [];
  for (let i = 0; i < 3; i++) {
    const a = (56.565 + 120 * i) * Math.PI / 180;
    const rim = q.filter(([u, h, w], j) => look[4 * j + 3] === STUFF.paint && h > COCOON.eye - 16 && h < COCOON.eye + 16 &&
      Math.abs(u * Math.cos(a) + w * Math.sin(a) - depth(h) - 0.41) < 0.001);
    assert.equal(rim.length, 48 * 4);
    const ring: V3[] = [];
    for (let j = 0; j < rim.length; j += 4) {
      const mid = (k: number) => (rim[j + 1][k] + rim[j + 2][k]) / 2;
      ring.push([mid(0), mid(1), mid(2)]);
    }
    ring.push(ring[0]);
    eyes.push(ring);
  }
  // The last assembly starts with a triangle on the eastern meridian.
  // A rectangular selection would include the tower, whose folded wings
  // overlap the hall in plan near the link between the two buildings.
  const [east, , mid] = hallPoint(HALL.sill, 0);
  const start = q.findIndex(([u, h, w]) => Math.hypot(u + x - east, h - HALL.sill, w + z - mid) < 0.001) - 1;
  assert.ok(start > 0 && start < q.length - 2000);
  const hall = q.slice(start);
  const triangles = (walls.index.length + solids.index.length) / 3;
  console.log(near ? 'near' : 'far', p.length, 'wall vertices', q.length, 'solid vertices', triangles, 'triangles');
  return { edges, cheeks, eyes, hall };
}

writeFileSync(process.argv[2], JSON.stringify({ near: geometry(true), far: geometry(false) }));
