// The ground's height: the Geospatial Information Authority's 5 m elevation tiles (標高タイル DEM5A / DEM5B, airborne
// laser survey), fetched once into CITY_WORK/dem/ and resampled to a 2.5 m grid in the game's metres.
//   CITY_WORK=… npx tsx tools/city/dem.ts        → dem.f32 (row by row from the north-west) + dem.json
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { toLatLon } from './geo';
import { AREA } from './area';

const work = process.env.CITY_WORK ?? '.', dir = path.join(work, 'dem');
mkdirSync(dir, { recursive: true });
const Z = 15, N = 2 ** Z, CELL = 2.5;
const tile = (lat: number, lon: number): [number, number] => {
  const r = (lat * Math.PI) / 180;
  return [((lon + 180) / 360) * N, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * N];
};
const [latN, lonW] = toLatLon(AREA.x0, AREA.z0), [latS, lonE] = toLatLon(AREA.x1, AREA.z1);
const [tx0, ty0] = tile(latN + 0.001, lonW - 0.001).map(Math.floor), [tx1, ty1] = tile(latS - 0.001, lonE + 0.001).map(Math.floor);

const grids = new Map<string, Float32Array>();
const wanted: [number, number][] = [];
for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) wanted.push([x, y]);
let fetched = 0;
async function load([x, y]: [number, number]) {
  const g = new Float32Array(256 * 256).fill(NaN);
  // (5B, photogrammetry, fills what 5A leaves out)
  for (const kind of ['dem5a_png', 'dem5b_png']) {
    const file = path.join(dir, `${kind}-${Z}-${x}-${y}.png`);
    if (!existsSync(file)) {
      const r = await fetch(`https://cyberjapandata.gsi.go.jp/xyz/${kind}/${Z}/${x}/${y}.png`, { headers: { 'User-Agent': 'map-data-fetch/1.0' } });
      writeFileSync(file, r.ok ? Buffer.from(await r.arrayBuffer()) : Buffer.alloc(0));
      fetched++;
    }
    const png = readFileSync(file);
    if (!png.length) continue;
    const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < 256 * 256; i++) {
      const v = data[i * info.channels] * 65536 + data[i * info.channels + 1] * 256 + data[i * info.channels + 2];
      if (v !== 0x800000 && Number.isNaN(g[i])) g[i] = (v < 0x800000 ? v : v - 0x1000000) * 0.01;
    }
  }
  grids.set(`${x}/${y}`, g);
}
for (let i = 0; i < wanted.length; i += 4) await Promise.all(wanted.slice(i, i + 4).map(load));

const at = (px: number, py: number) => grids.get(`${px >> 8}/${py >> 8}`)?.[(py & 255) * 256 + (px & 255)] ?? NaN;
const nx = Math.round((AREA.x1 - AREA.x0) / CELL) + 1, nz = Math.round((AREA.z1 - AREA.z0) / CELL) + 1;
const h = new Float32Array(nx * nz).fill(NaN);
let holes = 0;
for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
  const [tx, ty] = tile(...toLatLon(AREA.x0 + i * CELL, AREA.z0 + j * CELL));
  const px = tx * 256 - 0.5, py = ty * 256 - 0.5, x = Math.floor(px), y = Math.floor(py), u = px - x, v = py - y;
  let s = 0, w = 0;
  for (const [a, b, k] of [[0, 0, (1 - u) * (1 - v)], [1, 0, u * (1 - v)], [0, 1, (1 - u) * v], [1, 1, u * v]]) {
    const q = at(x + a, y + b);
    if (!Number.isNaN(q)) (s += q * k), (w += k);
  }
  if (w > 0.2) h[j * nx + i] = s / w;
  else holes++;
}
// what the survey has no ground for (water, big roofs) is filled from around it
for (let round = 0; holes > 0 && round < 400; round++) {
  const next: [number, number][] = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    if (!Number.isNaN(h[j * nx + i])) continue;
    let s = 0, n = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const q = i + a >= 0 && i + a < nx && j + b >= 0 && j + b < nz ? h[(j + b) * nx + i + a] : NaN;
      if (!Number.isNaN(q)) (s += q), n++;
    }
    if (n) next.push([j * nx + i, s / n]);
  }
  for (const [k, q] of next) (h[k] = q), holes--;
  if (!next.length) break;
}
writeFileSync(path.join(work, 'dem.f32'), Buffer.from(h.buffer));
writeFileSync(path.join(work, 'dem.json'), JSON.stringify({ x0: AREA.x0, z0: AREA.z0, cell: CELL, nx, nz }));
let lo = Infinity, hi = -Infinity;
for (const q of h) (lo = Math.min(lo, q)), (hi = Math.max(hi, q));
console.log('tiles', wanted.length, 'fetched', fetched, 'grid', nx, nz, 'heights', lo.toFixed(1), hi.toFixed(1), 'left open', holes);
