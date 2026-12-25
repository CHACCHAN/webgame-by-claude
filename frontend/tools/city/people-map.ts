// A place of Shinjuku from above with its people: the kinds of ground, walls, posts, rails, parked cars, the strips people
// walk along, the crossings with their signal, and everybody at a second of the shared clock.
//   npx tsx tools/city/people-map.ts <out.png> <x> <z> [width m = 120] [px a metre = 8] [second = 1000] [night|rain|dawn] [ways,links,doors,trace]
// `ways`: the strips; `links`: crossings and mouths; `doors`: where people come from and where they stand; `trace`: where everybody walks in the next 12 s.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { deflateSync, gunzipSync, crc32 } from 'node:zlib';
import { KIND, LEVEL, PER, PROP, RUN, SHEET, TILE, decodeRoads, decodeSheet, fill, type CityIndex, type Sheet } from '../../src/game/city/format';
import { walk } from '../../src/game/city/signals';
import { BODY, heading } from '../../src/game/city/people/ground';
import { Places } from '../../src/game/city/people/places';
import { Cast } from '../../src/game/city/people/schedule';
import { FIELD, FIELDS, MODE, TICKS } from '../../src/game/city/people/told';
import { LINK, SORT } from '../../src/game/city/people/ways';
import { LevelCrossings, levelCrossings } from '../../src/game/city/traffic/crossings';
import { railways } from '../../src/game/city/traffic/rails';
import { RELEASED } from '../../src/game/release';

const [out, X, Z, W = '120', S = '8', SECOND = '1000', HOUR = 'night', WHAT = ''] = process.argv.slice(2);
if (!out || !X || !Z) throw new Error('people-map.ts <out.png> <x> <z> [width] [px/m] [second] [hour] [what]');
const pack = new URL('../../public/city/shinjuku/', import.meta.url).pathname, w = +W, s = +S, x0 = +X - w / 2, z0 = +Z - w / 2, n = Math.round(w * s), what = new Set(WHAT.split(','));
const sheets = new Map<string, Sheet | null>();
const sheet = (i: number, j: number) => {
  const f = `${i}_${j}`;
  if (!sheets.has(f)) sheets.set(f, existsSync(`${pack}${f}.bin`) ? decodeSheet(gunzipSync(readFileSync(`${pack}${f}.bin`))) : null);
  return sheets.get(f)!;
};
const roads = decodeRoads(gunzipSync(readFileSync(`${pack}roads.bin`))), index = JSON.parse(readFileSync(`${pack}index.json`, 'utf8')) as CityIndex;
// (CITYLINE=1: with the private line, at whose crossings they wait)
const cast = new Cast(roads, new Places(index, roads), sheet, RELEASED.cityline ? new LevelCrossings(levelCrossings(roads, railways(index.tracks, index.lines))) : null);

type RGB = readonly [number, number, number];
const img = new Uint8Array(3 * n * n).fill(34);
const dot = (i: number, j: number, c: RGB, a = 1) => {
  if (i < 0 || j < 0 || i >= n || j >= n) return;
  for (let k = 3 * (j * n + i), q = 0; q < 3; q++) img[k + q] = img[k + q] * (1 - a) + c[q] * a;
};
const disc = (x: number, z: number, r: number, c: RGB, a = 1) => {
  const q = Math.max(r, 0.6 / s);
  for (let j = Math.floor((z - q - z0) * s); j <= (z + q - z0) * s; j++) for (let i = Math.floor((x - q - x0) * s); i <= (x + q - x0) * s; i++) if (((i + 0.5) / s + x0 - x) ** 2 + ((j + 0.5) / s + z0 - z) ** 2 <= q * q) dot(i, j, c, a);
};
const line = (ax: number, az: number, bx: number, bz: number, c: RGB, a = 1) => {
  const L = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) * s));
  for (let k = 0; k <= L; k++) dot(Math.floor((ax + ((bx - ax) * k) / L - x0) * s), Math.floor((az + ((bz - az) * k) / L - z0) * s), c, a);
};
const COLOUR: Record<number, RGB> = {
  [KIND.road]: [70, 72, 78], [KIND.pavement]: [200, 196, 186], [KIND.island]: [120, 150, 120], [KIND.lot]: [150, 146, 136], [KIND.green]: [110, 160, 90], [KIND.wood]: [70, 120, 60], [KIND.dirt]: [160, 130, 90], [KIND.gravel]: [150, 140, 120], [KIND.ballast]: [120, 110, 100],
  [KIND.water]: [70, 110, 170], [KIND.void]: [20, 20, 20], [KIND.tarred]: [110, 108, 112], [KIND.site]: [180, 160, 110], [KIND.tiled]: [220, 210, 170], [KIND.earth]: [150, 120, 80], [KIND.air]: [30, 30, 60], [KIND.wall]: [180, 60, 60],
};
const cover = (i0: number, j0: number, size: number) => i0 * size < x0 + w && (i0 + 1) * size > x0 && j0 * size < z0 + w && (j0 + 1) * size > z0;
const each = (size: number, f: (i: number, j: number) => void) => {
  for (let j = Math.floor(z0 / size); j <= Math.floor((z0 + w) / size); j++) for (let i = Math.floor(x0 / size); i <= Math.floor((x0 + w) / size); i++) if (cover(i, j, size)) f(i, j);
};
const mod = (a: number, b: number) => ((a % b) + b) % b;
// the ground, tile by tile
each(TILE, (i, j) => {
  const t = sheet(Math.floor(i / PER), Math.floor(j / PER))?.tiles[mod(j, PER) * PER + mod(i, PER)], ox = i * TILE, oz = j * TILE;
  if (!t) return;
  for (let r = Math.max(0, Math.floor((oz - z0) * s)); r < Math.min(n, (oz + TILE - z0) * s); r++) {
    const z = 100 * ((r + 0.5) / s + z0 - oz), row: [number, number, number][] = [];
    for (const b of t.borders) for (let p = b.pts, m = p.length / 2, k = 0; k < (b.closed ? m : m - 1); k++) {
      const q = (k + 1) % m, az = p[2 * k + 1], bz = p[2 * q + 1];
      if (az <= z === bz <= z) continue;
      row.push([p[2 * k] + ((p[2 * q] - p[2 * k]) * (z - az)) / (bz - az), bz > az ? b.left : b.right, bz > az ? b.right : b.left]);
    }
    row.sort((a, b) => a[0] - b[0]);
    for (let c = Math.max(0, Math.floor((ox - x0) * s)), k = 0, kind = row.length ? row[0][2] : t.mid; c < Math.min(n, (ox + TILE - x0) * s); c++) {
      while (k < row.length && row[k][0] <= 100 * ((c + 0.5) / s + x0 - ox)) kind = row[k++][1];
      dot(c, r, COLOUR[kind] ?? [255, 0, 255]);
    }
  }
});
// (houses reach over their tiles' borders)
for (let j = Math.floor(z0 / TILE) - 2; j <= Math.floor((z0 + w) / TILE) + 2; j++) for (let i = Math.floor(x0 / TILE) - 2; i <= Math.floor((x0 + w) / TILE) + 2; i++) {
  const ox = i * TILE, oz = j * TILE;
  for (const b of sheet(Math.floor(i / PER), Math.floor(j / PER))?.tiles[mod(j, PER) * PER + mod(i, PER)]?.buildings ?? []) {
    fill(b.ring, 1 / s, n, n, (p, q) => dot(p, q, b.build === 3 ? [120, 90, 120] : [95, 80, 72], b.build === 3 ? 0.4 : 1), 0.01, ox - x0, oz - z0);
    for (let p = b.ring, m = p.length / 2, k = 0; k < m; k++) line(ox + p[2 * k] / 100, oz + p[2 * k + 1] / 100, ox + p[2 * ((k + 1) % m)] / 100, oz + p[2 * ((k + 1) % m) + 1] / 100, b.walls[k]?.street ? [255, 190, 90] : [50, 40, 36]);
  }
}
each(TILE, (i, j) => {
  const t = sheet(Math.floor(i / PER), Math.floor(j / PER))?.tiles[mod(j, PER) * PER + mod(i, PER)], ox = i * TILE, oz = j * TILE;
  if (!t) return;
  for (const b of t.bars) {
    const [dx, dz] = heading(b.a), cx = ox + b.x / 100, cz = oz + b.z / 100, half = b.w / 200, deep = b.zebra ? b.l / 200 : 0;
    if (b.level === LEVEL.ground) for (let q = -half + (b.zebra ? 0.2 : 0); q < half; q += b.zebra ? 0.9 : 0.5 / s) for (let u = 0; u < (b.zebra ? 0.45 : 0.01); u += 0.5 / s) line(cx + dz * (q + u) - dx * deep, cz - dx * (q + u) - dz * deep, cx + dz * (q + u) + dx * deep, cz - dx * (q + u) + dz * deep, [250, 250, 250], 0.7);
  }
  for (const r of t.runs) if (r.t !== RUN.wires && !r.level) for (let k = 0; k + 3 < r.pts.length; k += 2) line(ox + r.pts[k] / 100, oz + r.pts[k + 1] / 100, ox + r.pts[k + 2] / 100, oz + r.pts[k + 3] / 100, r.t === RUN.guard ? [240, 240, 255] : r.t === RUN.hedge ? [20, 140, 20] : [90, 40, 20]);
  for (const p of t.props) if (!p.level && p.t === PROP.walkSignal) {
    const [dx, dz] = heading(p.a);
    line(ox + p.x / 100, oz + p.z / 100, ox + p.x / 100 + dx, oz + p.z / 100 + dz, [60, 255, 120]);
  }
});
// what the people know of it: bodies, strips
const POSTS: RGB = [255, 150, 40];
each(SHEET, (i, j) => {
  const t0 = performance.now(), region = cast.region(i, j);
  if (!region) return;
  const { ground: g, ways } = region;
  console.log(`${i}_${j}: ${(performance.now() - t0).toFixed(0)} ms, ${ways.n} samples, ${region.doors.length} doors, ${region.stands.length} stands`);
  const mine = (x: number, z: number) => x >= i * SHEET && z >= j * SHEET && x < (i + 1) * SHEET && z < (j + 1) * SHEET;
  for (let k = 0; k < g.type.length; k++) {
    const [ax, az, bx, bz, r] = g.body.slice(5 * k, 5 * k + 5), px = ax + g.x0, pz = az + g.z0;
    if (!mine(px, pz) || g.type[k] === BODY.wall) continue;
    if (ax === bx && az === bz) disc(px, pz, r, POSTS);
    else line(px, pz, bx + g.x0, bz + g.z0, g.type[k] === BODY.car ? [90, 160, 255] : g.type[k] === BODY.low ? [0, 230, 230] : g.type[k] === BODY.post ? POSTS : [230, 90, 60]);
  }
  if (what.has('ways')) for (let q = 0; q < ways.n; q++) {
    const px = ways.x[q] + g.x0, pz = ways.z[q] + g.z0, nx = ways.nx[q], nz = ways.nz[q];
    if (!mine(px, pz)) continue;
    disc(px, pz, 0.08, [255, 60, 200]);
    if (ways.a[q] > ways.b[q]) continue;
    const c: RGB = ways.sort[q] === SORT.pavement ? [40, 120, 255] : ways.sort[q] === SORT.edge ? [255, 80, 80] : [60, 220, 120];
    line(px + nx * ways.a[q], pz + nz * ways.a[q], px + nx * ways.b[q], pz + nz * ways.b[q], c, 0.35);
    for (const o of [ways.lo[q], ways.hi[q]]) disc(px + nx * o, pz + nz * o, 0.1, c);
  }
  if (what.has('links')) for (const l of ways.links) {
    if (!mine(l.ax + g.x0, l.az + g.z0)) continue;
    const c: RGB = l.kind === LINK.zebra ? (l.signal < 0 ? [255, 255, 0] : [0, 255, 120]) : l.kind === LINK.mouth ? [255, 90, 255] : l.kind === LINK.end ? [255, 140, 0] : [120, 200, 255];
    line(l.ax + g.x0, l.az + g.z0, l.bx + g.x0, l.bz + g.z0, c);
    line(l.ax + g.x0, l.az + g.z0, ways.x[l.g] + g.x0, ways.z[l.g] + g.z0, c, 0.5), line(l.bx + g.x0, l.bz + g.z0, ways.x[l.h] + g.x0, ways.z[l.h] + g.z0, c, 0.5);
    if (l.kind !== LINK.over) for (const [x, z] of [[l.ax, l.az], [l.bx, l.bz]]) disc(x + g.x0, z + g.z0, 0.3, c);
  }
});

if (what.has('doors')) each(SHEET, (i, j) => {
  const r = cast.region(i, j);
  for (const d of r?.doors ?? []) disc(d.x + r!.ground.x0, d.z + r!.ground.z0, 0.35, d.stairs ? [0, 255, 255] : [255, 220, 0]);
  for (const q of r?.stands ?? []) disc(r!.ways.x[q.g] + r!.ways.nx[q.g] * q.o + r!.ground.x0, r!.ways.z[q.g] + r!.ways.nz[q.g] * q.o + r!.ground.z0, 0.25, [255, 60, 60]);
});
// the lights for people at that second, and everybody
const second = +SECOND;
each(SHEET, (i, j) => {
  const r = cast.region(i, j);
  for (const l of r?.ways.links ?? []) if (l.signal >= 0) {
    const w = walk(roads.controllers[l.signal >> 1], (l.signal & 1) as 0 | 1, second), c: RGB = w === 'walk' ? [0, 255, 90] : w === 'blink' ? [255, 230, 0] : [255, 30, 30];
    for (const [x, z] of [[l.ax, l.az], [l.bx, l.bz]]) disc(x + r!.ground.x0, z + r!.ground.z0, 0.5, c);
  }
});
const MODES: Record<number, RGB> = { [MODE.walk]: [20, 60, 230], [MODE.wait]: [230, 30, 30], [MODE.phone]: [200, 0, 200], [MODE.talk]: [0, 130, 60], [MODE.look]: [230, 120, 0] };
if (what.has('trace')) for (let k = 0; k <= 24; k++) {
  const q = cast.at(TICKS * second + k, +X, +Z, HOUR);
  q.ids.forEach((id, i) => disc(q.data[FIELDS * i], q.data[FIELDS * i + 1], 0.05, [(id * 37) % 200, (id * 91) % 200, (id * 53) % 200], 0.9));
}
const tick = cast.at(TICKS * second, +X, +Z, HOUR);
let seen = 0;
tick.ids.forEach((_, i) => {
  const o = FIELDS * i, x = tick.data[o], z = tick.data[o + 1], h = tick.data[o + FIELD.heading], there = Math.min(1, Math.max(0, tick.data[o + FIELD.there])), c = MODES[tick.data[o + FIELD.mode] & 15];
  if (x < x0 || z < z0 || x > x0 + w || z > z0 + w) return;
  seen++;
  // (shoulders and a nose)
  for (let a = -0.24; a <= 0.24; a += 0.04) disc(x + Math.cos(h) * a, z - Math.sin(h) * a, 0.13, c, there);
  line(x, z, x + Math.sin(h) * 0.5, z + Math.cos(h) * 0.5, [255, 255, 255], there);
});
console.log(`${tick.ids.length} people within reach, ${seen} in the picture`);

const chunk = (name: string, d: Uint8Array) => {
  const b = Buffer.concat([Buffer.from(name, 'latin1'), Buffer.from(d)]), o = Buffer.alloc(b.length + 8);
  o.writeUInt32BE(d.length, 0), b.copy(o, 4), o.writeUInt32BE(crc32(b) >>> 0, b.length + 4);
  return o;
};
const raw = Buffer.alloc((3 * n + 1) * n), head = Buffer.alloc(13);
for (let j = 0; j < n; j++) raw.set(img.subarray(3 * n * j, 3 * n * (j + 1)), (3 * n + 1) * j + 1);
head.writeUInt32BE(n, 0), head.writeUInt32BE(n, 4), (head[8] = 8), (head[9] = 2);
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 6 })), chunk('IEND', new Uint8Array(0))]));
