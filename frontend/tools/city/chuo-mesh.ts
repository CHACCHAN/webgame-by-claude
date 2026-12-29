// Re-project actual streamed vertices, not the parameters used to draw them.
// bun tools/city/chuo-mesh.ts /private/path/mesh.json
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildFar, buildNear } from '../../src/game/city/build';
import { chuoTower } from '../../src/game/city/chuo';
import { decodeSheet, PER, TILE } from '../../src/game/city/format';
import { FRONT } from '../../src/game/city/fronts';
import type { Buffers, V3 } from '../../src/game/city/mesh';
import { Plane } from '../../src/game/city/shops';

const sheet = decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/-3_1.bin')));
type Surface = { walls: Buffers; solids: Buffers };

function elevation(mesh: Surface, near: boolean, index: number, side: number, inside = 2) {
  const tower = sheet.tiles[index]!.buildings.find(b => chuoTower(b))!;
  const ring = tower.ring.map(x => x / 100), a = side * 2, b = (a + 2) % ring.length;
  const X = near ? 0 : (index % PER) * TILE, Z = near ? 0 : Math.floor(index / PER) * TILE;
  const f = new Plane(ring[a], ring[a + 1], ring[b], ring[b + 1], tower.base / 10,
    Math.hypot(ring[a] - ring[b], ring[a + 1] - ring[b + 1]));
  function points(block: Buffers, curtain: boolean): V3[] {
    const list: V3[] = [], p = block.attributes.position.array, face = block.attributes.face?.array;
    for (let j = 0; j < p.length; j += 3) {
      if (curtain && face![4 * j / 3] !== FRONT.curtain) continue;
      const dx = p[j] - X - f.bx, dz = p[j + 2] - Z - f.bz;
      const depth = dx * f.nx + dz * f.nz;
      if (depth < -inside || depth > 2) continue;
      const x = dx * f.rx + dz * f.rz - f.L / 2;
      if (Math.abs(x) > f.L / 2 + 0.001) continue;
      list.push([x, p[j + 1] - f.zero, depth]);
    }
    return list;
  }
  return { glass: points(mesh.walls, true), hardware: points(mesh.solids, false) };
}

const close = (x: number, y: number) => Math.abs(x - y) < 0.0002;
const middle = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

// Intersect a column by its lateral bounds. Collect all heights, including
// the repeated vertices of the triangular soffits and lintels, once each.
function column(pts: V3[], x: number, half: number, count: number) {
  const edges: V3[][] = [[], []];
  for (const p of pts) {
    if (p[1] < 6 || p[2] < 0.04) continue;
    for (const j of [0, 1]) if (close(p[0], x + (j ? half : -half))) edges[j].push(p);
  }
  const [left, right] = edges.map(edge => edge.sort((a, b) => a[1] - b[1]).filter((p, i) => !i || !close(p[1], edge[i - 1][1])));
  assert.equal(left.length, 2 * count, 'left of ' + x);
  assert.equal(right.length, 2 * count, 'right of ' + x);
  const apertures = [];
  for (let i = 0; i < left.length; i += 2) {
    for (const q of [i, i + 1]) assert.ok(close(left[q][1], right[q][1]));
    const a = left[i + 1], b = right[i];
    apertures.push({ a, b, mid: middle(a, b) });
  }
  return apertures;
}

function center(near: boolean, mesh: Surface) {
  const { glass, hardware } = elevation(mesh, near, 13, 4);
  const x = (i: number) => (i - 5.5) * 3;
  const vents = [3, 8].flatMap(i => column(hardware, x(i), near ? 0 : 0.76, 54).slice(0, 52).map(r => r.mid));
  const runs = [0, 1, 2, 9, 10, 11];
  const bands = runs.map(i => column(hardware, x(i), near ? 0 : 0.31, 4));
  const slits = [0, 1, 2].flatMap(row => bands.map(set => set[row].mid));
  const panes = [2, 9].map(i => column(glass, x(i), 0.785, 50));
  const frames = Array.from({ length: 8 }, (_, j) => panes.flatMap(s => [s[j + 4].a, s[j + 4].b])).flat();
  const offset = frames.reduce((s, p) => s + p[2], 0) / frames.length;
  return [...vents, ...slits, ...frames].map(([u, v, z]) => [u, v, z - offset]);
}

// Project the structural plane of the east end. Read the X hubs where
// the fan of triangles meets, and the upper/lower edges of each crossbeam.
function mitsui(near: boolean, mesh: Surface) {
  const { hardware } = elevation(mesh, near, 8, 3);
  const joints = new Map<string, { point: V3; uses: number }>();
  for (const p of hardware) {
    if (p[2] <= 0.6) continue;
    const key = p.map(v => v.toFixed(3)).join(',');
    const cell = joints.get(key) ?? { point: p, uses: 0 };
    cell.uses++;
    joints.set(key, cell);
  }
  const hubs = [...joints.values()].filter(c => c.uses === 16).map(c => c.point);
  assert.equal(hubs.length, 8);
  const girders = [-1, 1].map(side => {
    const edges = [...joints.values()].map(c => c.point)
      .filter(([x, , z]) => side * x > 8 && side * x < 10 && z > 0.70 && z < 0.72)
      .sort((a, b) => b[1] - a[1]);
    assert.equal(edges.length, 18);
    return Array.from({ length: 9 }, (_, k) => middle(edges[2 * k], edges[2 * k + 1]));
  });
  // The white roof enclosure is behind the parapet. Read both outer
  // corners from the top edge visible in CH05 (south long side).
  const roof = elevation(mesh, near, 8, 0, 9).hardware
    .filter(([, y]) => y > 215)
    .sort((a, b) => a[0] - b[0]);
  assert.ok(roof.length > 1);
  const screen = [roof[0], roof[roof.length - 1]].map(([x, y, z]) => [x, y, z + 45.55 / 2]);
  return { hubs: hubs.sort((a, b) => b[1] - a[1]), girders, screen };
}

const far = buildFar(sheet, () => 0.4);
const visits = {
  near: center(true, buildNear(sheet, 13, () => 0.4)!),
  far: center(false, far),
  braces: {
    near: mitsui(true, buildNear(sheet, 8, () => 0.4)!),
    far: mitsui(false, far),
  },
};
writeFileSync(process.argv[2], JSON.stringify(visits));
console.log('West windows and vents per view:', visits.near.length, 'east braces:', visits.braces.near.hubs.length);
