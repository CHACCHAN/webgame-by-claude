// The ways through the parks, with their lamps and benches, for `src/game/city/parks.ts`: the map's footways as far as they run over the
// ground the pack knows as wood or lawn. Runs on the finished pack (after `pack.ts`) and writes its stamp into the index.
//   CITY_SRC=<dir with osm/> npx tsx tools/city/parks.ts [pack's dir]   (default public/city/shinjuku)
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { RASTER, STEPS, rasterOf } from '../../src/game/city/build';
import { KIND, LEVEL, PER, PROP, TILE, decodeSheet, type CityIndex } from '../../src/game/city/format';
import { tileOf as pieceOf, triangulate } from '../../src/game/city/ground';
import { GREENS, encodeParks, type Parks, type Way } from '../../src/game/city/parks';
import { readOsm, type OsmWay } from './osm';

const src = process.env.CITY_SRC ?? '.', dir = process.argv[2] ?? 'public/city/shinjuku', index = JSON.parse(readFileSync(path.join(dir, 'index.json'), 'utf8')) as CityIndex & { stamp: string };
const roads = readOsm(path.join(src, 'osm/b_roads.json')), misc = readOsm(path.join(src, 'osm/b_misc.json'));
const t0 = performance.now();
const hash = (...v: number[]) => createHash('sha1').update(v.join()).digest().readUInt32LE(0) / 2 ** 32;

// ---- the ground as the game has it, every half metre; what stands there already
interface Stand { x: number; z: number; lamp: boolean; r: number }
const ground = new Map<string, Uint8Array>(), stands = new Map<string, Stand[]>(), YARD = 32;
const stand = (s: Stand) => {
  const k = `${Math.floor(s.x / YARD)},${Math.floor(s.z / YARD)}`;
  (stands.get(k) ?? stands.set(k, []).get(k)!).push(s);
};
/** whether `ok` holds for everything that stands within a yard of a place */
const round = (x: number, z: number, ok: (s: Stand) => boolean) => {
  const i = Math.floor(x / YARD), j = Math.floor(z / YARD);
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (!(stands.get(`${i + a},${j + b}`) ?? []).every(ok)) return false;
  return true;
};
for (const name of index.sheets) {
  const sheet = decodeSheet(gunzipSync(readFileSync(path.join(dir, `${name}.bin`))));
  for (let k = 0; k < PER * PER; k++) {
    const { tile, h } = pieceOf(sheet, k), i = sheet.i * PER + (k % PER), j = sheet.j * PER + Math.floor(k / PER);
    if (!tile) continue;
    ground.set(`${i},${j}`, rasterOf(triangulate(tile, h), h).kinds);
    for (const p of tile.props) if (p.level === LEVEL.ground) stand({ x: i * TILE + p.x / 100, z: j * TILE + p.z / 100, lamp: p.t === PROP.lamp || (p.t === PROP.pole && (p.p & 1) === 1), r: p.t === PROP.tree ? 1 : 0.6 });
  }
}
const kindAt = (x: number, z: number) => {
  const i = Math.floor(x / TILE), j = Math.floor(z / TILE), g = ground.get(`${i},${j}`), c = TILE / RASTER;
  return g ? g[Math.floor((z - j * TILE) / c) * RASTER + Math.floor((x - i * TILE) / c)] & ~STEPS : -1;
};
const green = (x: number, z: number) => {
  const k = kindAt(x, z);
  return k >= 0 && ((GREENS >> k) & 1) === 1;
};

/** what is locked by night, or has no lamps of its own: 新宿御苑, the graveyards */
const GYOEN = 15772074, closed = [...misc.ways.filter((w) => w.id === GYOEN || w.tags.landuse === 'cemetery').map((w) => w.line), ...misc.areas.filter((a) => a.id === GYOEN || a.tags.landuse === 'cemetery').flatMap((a) => a.outer)];
const shut = (x: number, z: number) => closed.some((r) => {
  let odd = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) odd = !odd;
  return odd;
});

// ---- the ways
/** which of the map's ways, what each is made of and how wide it is (m) */
function wayOf({ tags: t }: OsmWay): { kind: number; wide: number } | null {
  if (!/^(footway|path|pedestrian|steps|cycleway|track|bridleway)$/.test(t.highway ?? '') || /^(sidewalk|crossing|traffic_island|link)$/.test(t.footway ?? '') || t.area === 'yes' || t.bridge || t.tunnel || t.indoor || t.covered === 'yes' || (t.layer && t.layer !== '0')) return null;
  const s = t.surface ?? '', kind = /asphalt/.test(s) ? KIND.tarred : /paving|sett|concrete|bricks|paved$/.test(s) && s !== 'unpaved' ? KIND.tiled : /gravel|compacted|pebble/.test(s) ? KIND.gravel : /ground|dirt|earth|unpaved|grass|wood/.test(s) ? KIND.earth : t.highway === 'path' ? KIND.earth : t.highway === 'steps' ? KIND.tiled : KIND.tarred;
  const told = parseFloat(t.width ?? '');
  return { kind, wide: told > 0.6 && told < 9 ? told : t.highway === 'pedestrian' ? 4.6 : t.highway === 'steps' ? 2.2 : t.highway === 'path' ? 1.5 : kind === KIND.earth ? 1.7 : 2.7 };
}
/** m between two points of a way as it is laid; m its end runs on into the ground beside the lawn (the lawn's rim is no straight line) */
const STEP = 2, ON = 1.2;
const ways: (Way & { m: number[]; shut: boolean })[] = [];
let km = 0;
for (const w of roads.ways) {
  const of = wayOf(w);
  if (!of || w.line.length < 4) continue;
  // the line, its corners cut twice (a way is drawn by hand from point to point; people walk it round), then every two metres
  let line = w.line;
  for (let turn = 0; turn < 2; turn++) {
    const cut = [line[0], line[1]];
    for (let i = 2; i < line.length; i += 2) {
      const [ax, az, bx, bz] = line.slice(i - 2, i + 2), L = Math.hypot(bx - ax, bz - az), f = Math.min(0.25, 2 / Math.max(L, 1e-3));
      if (i > 2) cut.push(ax + (bx - ax) * f, az + (bz - az) * f);
      if (i < line.length - 2) cut.push(bx + (ax - bx) * f, bz + (az - bz) * f);
    }
    line = [...cut, line.at(-2)!, line.at(-1)!];
  }
  const pts: number[] = [];
  let left = 0;
  for (let i = 2; i < line.length; i += 2) {
    const ax = line[i - 2], az = line[i - 1], L = Math.hypot(line[i] - ax, line[i + 1] - az);
    if (L < 1e-3) continue;
    for (; left < L; left += STEP) pts.push(ax + ((line[i] - ax) * left) / L, az + ((line[i + 1] - az) * left) / L);
    left -= L;
  }
  pts.push(line.at(-2)!, line.at(-1)!);
  // the stretches of it over a lawn or in a wood; one that only touches a planted strip is none
  let run: number[] = [];
  const close = () => {
    const long = run.length / 2 - 1;
    if (long * STEP >= 5) {
      // (on into what lies beside it: the game cuts it off at the lawn's rim)
      const n = run.length, on = (x: number, z: number, px: number, pz: number) => { const L = Math.hypot(x - px, z - pz) || 1; return [x + ((x - px) / L) * (ON + of.wide / 2), z + ((z - pz) / L) * (ON + of.wide / 2)]; };
      const grown = [...on(run[0], run[1], run[2], run[3]), ...run, ...on(run[n - 2], run[n - 1], run[n - 4], run[n - 3])];
      // points that lie on the line between their neighbours go
      const kept = [grown[0], grown[1]];
      for (let i = 2; i < grown.length - 2; i += 2) {
        const ax = kept.at(-2)!, az = kept.at(-1)!, bx = grown[i + 2], bz = grown[i + 3], L = Math.hypot(bx - ax, bz - az) || 1;
        if (Math.abs((grown[i] - ax) * (bz - az) - (grown[i + 1] - az) * (bx - ax)) / L > 0.03 || Math.hypot(grown[i] - ax, grown[i + 1] - az) > 24) kept.push(grown[i], grown[i + 1]);
      }
      kept.push(grown.at(-2)!, grown.at(-1)!);
      ways.push({ kind: of.kind, wide: Math.round(of.wide * 100), pts: kept.map((v) => Math.round(v * 100)), m: run, shut: /^(private|no)$/.test(w.tags.access ?? '') || shut(run[n >> 2 << 1], run[(n >> 2 << 1) + 1]) });
      km += (long * STEP) / 1000;
    }
    run = [];
  };
  for (let i = 0; i < pts.length; i += 2) {
    if (green(pts[i], pts[i + 1])) run.push(pts[i], pts[i + 1]);
    else close();
  }
  close();
}

// ---- its lamps and benches
const turn = (dx: number, dz: number) => (Math.round((Math.atan2(dx, dz) / (2 * Math.PI)) * 256) + 512) % 256;
/** m from a place to the edge of the nearest way */
const cells = new Map<string, [number, number, number, number, number][]>(), C = 16;
for (const { wide, pts } of ways) for (let i = 2; i < pts.length; i += 2) {
  const [ax, az, bx, bz] = pts.slice(i - 2, i + 2).map((v) => v / 100);
  for (let a = Math.floor((Math.min(ax, bx) - 5) / C); a <= Math.floor((Math.max(ax, bx) + 5) / C); a++) for (let b = Math.floor((Math.min(az, bz) - 5) / C); b <= Math.floor((Math.max(az, bz) + 5) / C); b++) (cells.get(`${a},${b}`) ?? cells.set(`${a},${b}`, []).get(`${a},${b}`)!).push([ax, az, bx - ax, bz - az, wide / 200]);
}
const beside = (x: number, z: number) => Math.min(5, ...(cells.get(`${Math.floor(x / C)},${Math.floor(z / C)}`) ?? []).map(([ax, az, ex, ez, r]) => {
  const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
  return Math.hypot(x - ax - ex * t, z - az - ez * t) - r;
}));
const things: Parks['things'] = [];
const free = (x: number, z: number, r: number) => beside(x, z) > r && [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([a, b]) => green(x + a, z + b)) && round(x, z, (s) => Math.hypot(s.x - x, s.z - z) > s.r + r);
const put = (t: number, x: number, z: number, a: number, lamp: boolean, r: number) => (things.push([t, Math.round(x * 100), Math.round(z * 100), a]), stand({ x, z, lamp, r }));
const unlit = (x: number, z: number, far: number) => round(x, z, (s) => !s.lamp || Math.hypot(s.x - x, s.z - z) > far);
/** the lamps the map has itself, then one every so many metres (m), now left, now right, 0.45 m off the way */
const APART = 25;
let mapped = 0;
for (const n of misc.nodes) if (n.tags.highway === 'street_lamp' && green(n.x, n.z) && beside(n.x, n.z) < 4 && !shut(n.x, n.z) && unlit(n.x, n.z, 6) && free(n.x, n.z, 0.12)) put(0, n.x, n.z, 0, true, 0.4), mapped++;
for (const { m: p, wide, kind, shut: dark } of [...ways].sort((a, b) => b.wide - a.wide || b.m.length - a.m.length)) {
  if (dark || wide < 180 || kind === KIND.earth) continue;
  for (let i = 2, s = 1; i < p.length - 2; i += 2) {
    const L = Math.hypot(p[i + 2] - p[i - 2], p[i + 3] - p[i - 1]) || 1, tx = (p[i + 2] - p[i - 2]) / L, tz = (p[i + 3] - p[i - 1]) / L;
    for (const side of [s, -s]) {
      const d = side * (wide / 200 + 0.45), x = p[i] + tz * d, z = p[i + 1] - tx * d;
      if (!unlit(x, z, APART) || !free(x, z, 0.3)) continue;
      put(0, x, z, turn(-tz * side, tx * side), true, 0.4), (s = -side);
      break;
    }
  }
}
const lamps = things.length;
for (const { m: p, wide, kind } of ways) {
  if (wide < 220 || kind === KIND.earth) continue;
  for (let i = 4; i < p.length - 4; i += 2) {
    if (hash(Math.round(p[i]), Math.round(p[i + 1])) > 0.045) continue;
    const L = Math.hypot(p[i + 2] - p[i - 2], p[i + 3] - p[i - 1]) || 1, tx = (p[i + 2] - p[i - 2]) / L, tz = (p[i + 3] - p[i - 1]) / L, side = hash(Math.round(p[i]), 7) < 0.5 ? 1 : -1, d = side * (wide / 200 + 0.7), x = p[i] + tz * d, z = p[i + 1] - tx * d;
    if (free(x, z, 0.35) && free(x + tx * 0.8, z + tz * 0.8, 0.3) && free(x - tx * 0.8, z - tz * 0.8, 0.3)) put(1, x, z, turn(-tz * side, tx * side), false, 1.2);
  }
}

const out: Parks = { ways: ways.map(({ kind, wide, pts }) => ({ kind, wide, pts })), things }, file = gzipSync(encodeParks(out), { level: 9 });
file.writeUInt32LE(0, 4), (file[9] = 255);
writeFileSync(path.join(dir, 'parks.bin'), file);
index.parks = createHash('sha1').update(file).digest('hex').slice(0, 12);
writeFileSync(path.join(dir, 'index.json'), JSON.stringify(index));
console.log(`${((performance.now() - t0) / 1000).toFixed(0)} s; ${ways.length} ways, ${km.toFixed(1)} km; ${lamps} lamps (${mapped} of them mapped), ${things.length - lamps} benches; ${(file.length / 1e3).toFixed(0)} kB; stamp ${index.parks}`);
