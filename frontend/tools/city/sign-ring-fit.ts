// Project the actual arc edges and the three facing signals into the
// 2000×1500 view looking along 北通り. No image is read or copied.
//   bun tools/city/sign-ring-fit.ts
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeSheet } from '../../src/game/city/format';
import { Solids, STUFF, Wires, type V3 } from '../../src/game/city/mesh';
import { addSignRing } from '../../src/game/city/signRing';
import { fitSignRing, RING } from '../../src/game/city/signRingPlan';
import { Walls } from '../../src/game/city/houses';
import type { StreetOut } from '../../src/game/city/street';

// C05 in cocoon-fit.py. Use its lens, horizon and roll. Refit the eye and
// bearing with the nearby circle and the tower centre held in the distance.
const rad = Math.PI / 180, a = 26.80912 * rad, tilt = 15.69 * rad, roll = 0.06 * rad;
const f = 1435.18, cx = 988.52, delta = Math.atan((cx - 1000) * Math.cos(tilt) / f);
function project([X, Y, Z]: V3) {
  const x = X + 1426.64456, y = Y - 40.29, z = Z - 809.03113;
  const u = z * Math.cos(a) - x * Math.sin(a), v = x * Math.cos(a) + z * Math.sin(a);
  const depth = (v * Math.cos(delta) - u * Math.sin(delta)) * Math.cos(tilt) + y * Math.sin(tilt);
  if (depth <= 0) return null;
  const h = (u * Math.cos(delta) + v * Math.sin(delta)) * f / depth - (cx - 1000);
  const m = -y * f / (depth * Math.cos(tilt));
  return [cx + h * Math.cos(roll) - m * Math.sin(roll), 1133 + m * Math.cos(roll) + h * Math.sin(roll)];
}

// Pixel readings of the silhouette (x, top, bottom), without the heads.
const edges = [
  [0, 930, 969], [105, 944, 980], [245, 957, 991], [395, 970, 1002],
  [595, 984, 1013], [802, 992, 1019], [1003, 997, 1023], [1120, 998, 1023],
  [1310, 995, 1022], [1480, 989, 1018], [1625, 984, 1013], [1795, 974, 1006],
  [1950, 959, 995], [1999, 955, 990],
];
const bounds = edges.map(() => [Infinity, -Infinity]);
const poles: number[][] = [], centres: number[][] = [];
const name = new URL('../../public/city/shinjuku/-3_1.bin', import.meta.url);
const sheet = decodeSheet(gunzipSync(readFileSync(name)));
fitSignRing(sheet);
let triangles = 0;
for (const [k, x] of [[8, -1536], [9, -1408]]) {
  const tile = sheet.tiles[k]!, tall = new Solids();
  const o: StreetOut = {
    tall, low: new Solids(), wires: new Wires(), faces: new Walls(),
    boards: { guides: [], plates: [] }, lamps: [], posts: [],
  };
  addSignRing(tall, tile, x, 768, () => 39, o);
  const { attributes, index } = tall.buffers();
  const look = attributes.look.array, p = attributes.position.array;
  triangles += index.length / 3;
  const point = (i: number): V3 => [x + p[i * 3], p[i * 3 + 1], 768 + p[i * 3 + 2]];
  // Only the two long edge lines on each face of the box.
  for (let j = 0; j < index.length; j++) {
    const u = point(index[j]), v = point(index[j + (j % 3 === 2 ? -2 : 1)]);
    if (u[1] !== v[1] || Math.min(Math.abs(u[1] - RING.top), Math.abs(u[1] - RING.bottom)) > 0.0001) continue;
    if (Math.hypot(u[0] - v[0], u[2] - v[2]) < 0.7) continue;
    const a = project(u), b = project(v);
    if (!a || !b || a[0] === b[0]) continue;
    for (let i = 0; i < edges.length; i++) {
      const t = (edges[i][0] - a[0]) / (b[0] - a[0]);
      if (t < 0 || t > 1) continue;
      const h = a[1] + t * (b[1] - a[1]);
      bounds[i][0] = Math.min(bounds[i][0], h);
      bounds[i][1] = Math.max(bounds[i][1], h);
    }
  }
  if (k === 9) {
    for (const m of tile.props) if (m.ring) poles.push(project([x + m.x / 100, RING.mastTop, 768 + m.z / 100])!);
    for (let i = 0; i < look.length; i += 4) {
      if (look[i + 3] !== STUFF.signal || (look[i + 1] & 15) !== 1 || look[i + 2] !== 33) continue;
      const u = point(i / 4), v = point(i / 4 + 2);
      if (Math.hypot(u[0] - RING.x, u[2] - RING.z) > RING.radius) continue;
      const q = project([(u[0] + v[0]) / 2, (u[1] + v[1]) / 2, (u[2] + v[2]) / 2]);
      if (q && q[0] > 0 && q[0] < 2000) centres.push(q);
    }
  }
}

function report(label: string, diff: number[], limit: number) {
  const rms = Math.sqrt(diff.reduce((s, d) => s + d * d, 0) / diff.length);
  const max = Math.max(...diff.map(Math.abs));
  console.log(label, diff.length, 'components, RMS', rms.toFixed(3), 'max', max.toFixed(3), 'px');
  if (!Number.isFinite(max) || max > limit) process.exitCode = 1;
}
function residuals(points: number[][], guides: number[][]) {
  if (points.length !== guides.length) throw Error('Targets missing or doubled');
  return points.sort((a, b) => a[0] - b[0]).flatMap((p, i) => p.map((v, j) => v - guides[i][j]));
}
report('edges', bounds.flatMap((p, i) => p.map((v, j) => v - edges[i][j + 1])), 4);
report('mast tips', residuals(poles, [[580, 745], [1510, 746]]), 12);
report('amber lenses', residuals(centres, [[194, 975], [783, 1010], [1716, 998]]), 12);
console.log(triangles, 'triangles on the near arc, heads and supports, before plates');
