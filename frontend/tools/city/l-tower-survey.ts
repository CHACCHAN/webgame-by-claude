// In frontend/ run bun tools/city/l-tower-survey.ts [--bands=file.json].
// The index and tile coordinates refer to docs/realism/l-tower.md.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeSheet, KIND, SHEET, TILE } from '../../src/game/city/format';
import { tileOf } from '../../src/game/city/ground';
import { addBuilding, Walls, type HouseOut } from '../../src/game/city/houses';
import { FINE, rasterOf } from '../../src/game/city/light';
import { Solids } from '../../src/game/city/mesh';
import { redLamps } from '../../src/game/city/redlamps';
import { withStations } from '../../src/game/city/stations';

const sheet = withStations(decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/-3_1.bin'))));
const k = 11, { tile, h } = tileOf(sheet, k), b = tile!.buildings[16];
const N = SHEET / FINE, corner = [3 * TILE, 2 * TILE] as const;
const single = rasterOf({ ...sheet, tiles: sheet.tiles.map((t, i) =>
  i === k && t ? { ...t, buildings: [b] } : null) });
const others = rasterOf({ ...sheet, tiles: sheet.tiles.map((t, i) =>
  i === k && t ? { ...t, buildings: t.buildings.filter(other => other !== b) } : t) });
const all = rasterOf(sheet), missing = [];
let cells = 0, overlap = 0;
for (let i = 0; i < single.length; i++) {
  if (all[i] !== Math.max(single[i], others[i])) throw Error('Neighbour overwritten in cell ' + i);
  if (!single[i]) continue;
  cells++;
  if (others[i] > 0) overlap++;
  if (single[i] === b.base / 10 + 2.5)
    missing.push([(i % N + .5) * FINE - corner[0], (Math.floor(i / N) + .5) * FINE - corner[1]]);
}
console.log(cells, 'roof cells,', overlap, 'shared,', missing.length, 'at fallback height', JSON.stringify(missing));

const lights: number[] = [];
redLamps(b, lights);
console.log(lights.length / 4, 'lights', JSON.stringify(lights.map(v => +v.toFixed(3))));
const ground = { kind: () => KIND.lot, y: (x: number, z: number) => h.at(x * 100, z * 100) / 100 };
const file = process.argv.find(arg => arg.startsWith('--bands='))?.slice('--bands='.length);
for (const near of [false, true]) {
  const o: HouseOut = { walls: new Walls(), solids: new Solids(), low: new Solids(), names: new Map(),
    glows: [], stops: [], corner: [-1152, 768] };
  addBuilding(o, b, h, .3, near ? ground : null);
  const counts = [o.walls, o.solids, o.low].map(piece => piece.index.n / 3);
  console.log(near ? 'near' : 'far', counts.reduce((x, y) => x + y, 0), 'triangles', counts.join('/'),
    o.names.size, 'name keys,', o.glows.length, 'glow values,', o.stops.length / 6, 'stops');
  if (!file || !near) continue;

  // On the long west elevation only. Follow a plumb line 49 m south
  // of its north end, selecting the faces whose normals point west.
  const p = o.solids.pos.out, z = 49, norm = Math.hypot(5027, 338), dx = 5027 / norm, dz = -338 / norm;
  const u = (i: number) => -(p[3 * i] + 20.93) * dz + (p[3 * i + 2] - 63.98) * dx;
  const v = (i: number) => (p[3 * i] + 20.93) * dx + (p[3 * i + 2] - 63.98) * dz;
  const y = (i: number) => p[3 * i + 1];
  const ranges: number[][] = [];
  for (let i = 0; i < o.solids.index.n; i += 3) {
    const j = o.solids.index.out[i], l = o.solids.index.out[i + 1], m = o.solids.index.out[i + 2];
    if (Math.abs(v(j)) > .01 || Math.abs(v(l)) > .01 || Math.abs(v(m)) > .01) continue;
    const side = (u(l) - u(j)) * (y(m) - y(j)) - (u(m) - u(j)) * (y(l) - y(j));
    if (side < 1e-5 || z < Math.min(u(j), u(l), u(m)) || z > Math.max(u(j), u(l), u(m))) continue;
    ranges.push([Math.min(y(j), y(l), y(m)), Math.max(y(j), y(l), y(m))]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const gaps = [];
  let previous = 51; // above the lobby glazing
  for (const [lo, hi] of ranges) {
    if (lo - previous > .3) gaps.push([previous, lo]);
    previous = Math.max(previous, hi);
  }
  if (gaps.length !== 27) throw Error('Expected 27 openings, found ' + gaps.length);
  writeFileSync(file, JSON.stringify(gaps));
}
