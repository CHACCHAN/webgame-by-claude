// Last step: everything into the files the game loads: a sheet of 512 m each (heights, ground, buildings, paint,
// furniture), the streets as a network, the far view (skyline and a coarse ground) and the index. The paint, the
// furniture and the network are left out where their step has not run.
//   CITY_WORK=… npx tsx tools/city/pack.ts [out dir]   (default public/city/shinjuku)
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { FORMAT, LATTICE, PER, POINTS, SHEET, TOP_STEP, Writer, readRoadSurvey, decodeSheet, emptyTile, encodeRoads, encodeSheet, encodeTops, fill, type Building, type CityIndex, type Tile, type Under } from '../../src/game/city/format';
import { storeys } from '../../src/game/city/floors';
import { AREA, TILE } from './area';
import type { Rail } from './network';
import { settle, type Lying } from './settle';
import type { TileFloors } from './floors';
import type { TileGround } from './tiles';

const work = process.env.CITY_WORK ?? '.', dir = process.argv[2] ?? 'public/city/shinjuku';
const t0 = performance.now(), log = (s: string) => console.log(((performance.now() - t0) / 1000).toFixed(1).padStart(6), s);
const file = (f: string) => path.join(work, f), json = <T>(f: string) => JSON.parse(readFileSync(file(f), 'utf8')) as T;
const lines = <T>(f: string): T[] => (existsSync(file(f)) ? readFileSync(file(f), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as T) : []);
const TX = (AREA.x1 - AREA.x0) / TILE, SX = (AREA.x1 - AREA.x0) / SHEET, SZ = (AREA.z1 - AREA.z0) / SHEET;

const tiles = new Map<number, Tile>();
for (const t of lines<TileGround>('tiles.ndjson')) tiles.set(t.j * TX + t.i, { ...emptyTile(t.mid), borders: t.arcs });
const into = <T extends { i: number; j: number }>(f: string, put: (t: Tile, v: T) => void) => {
  for (const v of lines<T>(f)) {
    const t = tiles.get(v.j * TX + v.i);
    if (t) put(t, v);
  }
};
// (the sheds of the platforms are drawn with these: `railway.ts`)
const sheds = new Set((existsSync(file('sheds.json')) ? json<[number, number, number][]>('sheds.json') : []).map((q) => q.join()));
into<{ i: number; j: number; b: Building[] }>('houses.ndjson', (t, v) => {
  const [gone, left] = [true, false].map((q) => v.b.filter((_, n) => sheds.has(`${v.i},${v.j},${n}`) === q));
  // (a wall that stood against one of them is seen now)
  const bare = (x: number, z: number) => gone.some(({ ring: r }) => r.some((_, i) => {
    if (i % 2) return false;
    const q = (i + 2) % r.length, dx = r[q] - r[i], dz = r[q + 1] - r[i + 1], u = Math.min(1, Math.max(0, ((x - r[i]) * dx + (z - r[i + 1]) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(r[i] + dx * u - x, r[i + 1] + dz * u - z) < 130;
  }));
  t.buildings = gone.length ? left.map((b) => ({ ...b, walls: b.walls.map((w, i) => (w.gap <= 1 && bare((b.ring[2 * i] + b.ring[(2 * i + 2) % b.ring.length]) / 2, (b.ring[2 * i + 1] + b.ring[(2 * i + 3) % b.ring.length]) / 2) ? { ...w, gap: 5 } : w)) })) : left;
});
into<{ i: number; j: number } & Pick<Tile, 'lines' | 'bars' | 'glyphs'>>('marks.ndjson', (t, v) => ((t.lines = v.lines), (t.bars = v.bars), (t.glyphs = v.glyphs)));
into<{ i: number; j: number } & Pick<Tile, 'props' | 'runs'>>('props.ndjson', (t, v) => ((t.props = v.props), (t.runs = v.runs)));
into<TileFloors>('floors.ndjson', (t, v) => ((t.floors = v.floors.map((f) => ({ ...f, y: Int16Array.from(f.y) }))), (t.parts = v.parts), t.lines.push(...v.lines)));

const height = new Int16Array(new Uint8Array(readFileSync(file('height.bin'))).buffer), gx = (AREA.x1 - AREA.x0) / LATTICE + 1;
mkdirSync(dir, { recursive: true });
for (const f of readdirSync(dir)) if (/^(-?\d+_-?\d+|roads|far|tops)\.bin$/.test(f)) rmSync(path.join(dir, f));
const stamp = createHash('sha1');
let bytes = 0;
const save = (name: string, raw: Uint8Array) => {
  const z = gzipSync(raw, { level: 9 });
  // (no time of writing in the file: the same data gives the same bytes)
  z.writeUInt32LE(0, 4);
  z[9] = 255;
  stamp.update(name).update(z);
  bytes += z.length;
  writeFileSync(path.join(dir, name), z);
  return z.length;
};

const sheets: string[] = [], sizes: number[] = [];
for (let sj = 0; sj < SZ; sj++) for (let si = 0; si < SX; si++) {
  const mine: (Tile | null)[] = [];
  for (let j = 0; j < PER; j++) for (let i = 0; i < PER; i++) mine.push(tiles.get((sj * PER + j) * TX + si * PER + i) ?? null);
  if (!mine.some(Boolean)) continue;
  const y = new Int16Array(POINTS * POINTS), n = SHEET / LATTICE;
  for (let j = 0; j < POINTS; j++) for (let i = 0; i < POINTS; i++) y[j * POINTS + i] = 2 * Math.round(height[(sj * n + j) * gx + si * n + i] / 2);
  // sheets are counted from the city's origin
  const i = si + AREA.x0 / SHEET, j = sj + AREA.z0 / SHEET, raw = encodeSheet({ i, j, y, tiles: mine });
  if (sheets.length % 40 === 0 && JSON.stringify(decodeSheet(raw).tiles) !== JSON.stringify(mine)) throw new Error(`sheet ${i}_${j} does not come back as it went in`);
  sizes.push(save(`${i}_${j}.bin`, raw));
  sheets.push(`${i}_${j}`);
}
log(`${sheets.length} sheets, ${(bytes / 1e6).toFixed(2)} MB (median ${(sizes.sort((a, b) => a - b)[sizes.length >> 1] / 1e3).toFixed(0)} kB, largest ${(sizes.at(-1)! / 1e3).toFixed(0)} kB)`);

// ---- far away: ground every 32 m with what it is made of, and boxes for the buildings
{
  const w = new Writer(), step = 32, k = step / LATTICE, fx = (AREA.x1 - AREA.x0) / step + 1, fz = (AREA.z1 - AREA.z0) / step + 1;
  const surface = readFileSync(file('surface.bin')), nx = (AREA.x1 - AREA.x0) * 2, nz = (AREA.z1 - AREA.z0) * 2;
  w.u8(FORMAT), w.s(AREA.x0), w.s(AREA.z0), w.u(step), w.u(fx), w.u(fz);
  let last = 0;
  for (let j = 0; j < fz; j++) for (let i = 0; i < fx; i++) {
    const y = Math.round(height[j * k * gx + i * k] / 10);
    w.s(y - last), (last = y);
  }
  // the share of green, of water and of street round each point (eighths)
  for (let j = 0; j < fz; j++) for (let i = 0; i < fx; i++) {
    let g = 0, b = 0, r = 0, n = 0;
    for (let v = -28; v <= 28; v += 8) for (let u = -28; u <= 28; u += 8) {
      const a = i * step * 2 + u, c = j * step * 2 + v;
      if (a < 0 || c < 0 || a >= nx || c >= nz) continue;
      const s = surface[c * nx + a];
      n++, (g += s === 4 || s === 5 ? 1 : 0), (b += s === 9 ? 1 : 0), (r += s <= 1 ? 1 : 0);
    }
    w.u(Math.round((g / n) * 7) | (Math.round((b / n) * 7) << 3) | (Math.round((r / n) * 7) << 6));
  }
  const sky = json<number[][]>('skyline.json');
  w.u(sky.length);
  // x, z, half length, half depth (dm), turn (mrad), base, height (dm), use; `full` ones stand in the built zone too
  for (const b of sky) {
    w.s(b[0]), w.s(b[1]), w.u(Math.max(5, b[2])), w.u(Math.max(5, b[3])), w.s(b[4]), w.s(b[5]), w.u(b[6]), w.u8(b[7]);
  }
  log(`far view: ${(save('far.bin', w.bytes) / 1e3).toFixed(0)} kB, ${sky.length} boxes`);
}
// ---- how high the houses stand, every 4 m: what shades a street
{
  const cell = 4, nx = (AREA.x1 - AREA.x0) / cell, nz = (AREA.z1 - AREA.z0) / cell, a = new Uint8Array(nx * nz);
  for (const [k, t] of tiles) for (const b of t.buildings) {
    // (a house over a street leaves the street open)
    if (b.build === 3) continue;
    const ox = (k % TX) * TILE, oz = Math.floor(k / TX) * TILE;
    const put = (h: number) => (i: number, j: number) => (a[j * nx + i] = Math.max(a[j * nx + i], Math.min(255, Math.round((b.base + h) / 10 / TOP_STEP))));
    fill(b.ring, cell, nx, nz, put(b.roofs.length ? 25 : b.height), 0.01, ox, oz);
    for (const r of b.roofs) fill(r.ring, cell, nx, nz, put(r.y.reduce((s, v) => s + v, 0) / r.y.length), 0.01, ox, oz);
  }
  log(`roofs: ${(save('tops.bin', encodeTops({ x0: AREA.x0, z0: AREA.z0, cell, nx, nz, a })) / 1e3).toFixed(0)} kB, ${((100 * a.reduce((s, v) => s + (v ? 1 : 0), 0)) / a.length).toFixed(0)} % built over`);
}
if (existsSync(file('roads.bin'))) {
  // (a street over or under the ground is as high as the floor it lies on)
  const made = new Map<number, Lying[]>(), floorsOf = (i: number, j: number) => {
    const k = j * TX + i, t = tiles.get(k);
    return made.get(k) ?? made.set(k, t ? storeys(t, [AREA.x0 + i * TILE, AREA.z0 + j * TILE], 0, { fine: 1.2, coarse: 7 }) : []).get(k)!;
  };
  const net = readRoadSurvey(readFileSync(file('roads.bin'))), off: number[] = [];
  for (const s of net.streets) if (s.y.length > 1) {
    const y = settle(s, floorsOf);
    y.forEach((h, k) => off.push(Math.abs(h - s.y[k])));
    s.y = y;
  }
  off.sort((a, b) => a - b);
  log(`streets: ${(save('roads.bin', encodeRoads(net)) / 1e3).toFixed(0)} kB; the heights over and under the ground settled by ${off[Math.floor(off.length * 0.95)]} cm at 95 %, ${off.at(-1)} cm at most (${off.length})`);
}

// ---- the index
const profiles = json<{ rails: (Rail & { y: number[] })[] }>('profiles.json');
const near = (x: number, z: number) => {
  const i = Math.floor((x - AREA.x0) / TILE), j = Math.floor((z - AREA.z0) / TILE);
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (tiles.has((j + b) * TX + i + a)) return true;
  return false;
};
/** the lines whose trains go on through their tunnels (the others' tracks under the ground lead nowhere here) */
const CARRIED = /^中央(本|緩行)線$/;
const railNames: string[] = [''];
const index: CityIndex & { stamp: string } = {
  format: FORMAT, stamp: '', sheets,
  towns: json('towns.json'),
  border: json<{ outer: number[][] }>('ward.json').outer.map((r) => r.map((v) => Math.round(v * 10) / 10)),
  under: json<(Under & { edges: number[] })[]>('under.json').map(({ edges: _, ...u }) => ({ ...u, pts: u.pts.map((v) => Math.round(v * 100) / 100) })),
  tracks: profiles.rails.filter((r) => (r.level >= 0 || CARRIED.test(r.name)) && !(r.name === '' && r.length < 12)).filter((r) => near(r.line[0], r.line[1]) || near(r.line.at(-2)!, r.line.at(-1)!)).map((r) => {
    let n = railNames.indexOf(r.name);
    if (n < 0) n = railNames.push(r.name) - 1;
    // (heights were found at even steps along the line: the line is taken at the same places)
    const pts: number[] = [], m = r.y.length - 1;
    let run = 0, i = 2;
    for (let k = 0; k <= m; k++) {
      const s = (r.length * k) / m;
      let seg = Math.hypot(r.line[i] - r.line[i - 2], r.line[i + 1] - r.line[i - 1]);
      while (run + seg < s - 1e-6 && i + 2 < r.line.length) (run += seg), (i += 2), (seg = Math.hypot(r.line[i] - r.line[i - 2], r.line[i + 1] - r.line[i - 1]));
      const f = seg ? Math.min(1, (s - run) / seg) : 0;
      pts.push(Math.round((r.line[i - 2] + (r.line[i] - r.line[i - 2]) * f) * 100) / 100, Math.round((r.line[i - 1] + (r.line[i + 1] - r.line[i - 1]) * f) * 100) / 100, r.y[k] / 100);
    }
    return { pts, level: r.level, main: r.main, name: n };
  }),
  lines: railNames,
  guides: existsSync(file('guides.json')) ? json('guides.json') : [],
  crossings: existsSync(file('crossings.json')) ? json('crossings.json') : {},
  places: existsSync(file('places.json')) ? json('places.json') : [],
};
stamp.update(JSON.stringify(index));
index.stamp = stamp.digest('hex').slice(0, 12);
writeFileSync(path.join(dir, 'index.json'), JSON.stringify(index));
log(`index: ${(gzipSync(JSON.stringify(index)).length / 1e3).toFixed(0)} kB gzipped; ${index.tracks.length} tracks; stamp ${index.stamp}; ${(bytes / 1e6).toFixed(2)} MB in all`);
