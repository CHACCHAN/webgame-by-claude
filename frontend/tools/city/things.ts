// How many loose things stand in Shinjuku's streets (`src/game/city/things/`), and where, without a browser.
//   npx tsx tools/city/things.ts [--every=<n>]            by quarter: things a tile by day, by night and in rain, and which
//   npx tsx tools/city/things.ts <street>[@<x0>…<x1>] …   along streets by name (between two x): things per 100 m within
//                                                         14 m of the middle of the carriageway
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { buildNear } from '../../src/game/city/build';
import { PER, TILE, decodeRoads, decodeSheet, type Sheet } from '../../src/game/city/format';
import { AT, KINDS, PUT, WHEN } from '../../src/game/city/things/kinds';
import { lifeOf } from '../../src/game/city/towns';

const args = process.argv.slice(2), PACK = args.find((a) => a.startsWith('--pack='))?.slice(7) ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public/city/shinjuku');
const read = (name: string) => new Uint8Array(gunzipSync(readFileSync(path.join(PACK, name))));
const towns = (JSON.parse(readFileSync(path.join(PACK, 'index.json'), 'utf8')) as { towns: { name: string }[] }).towns.map((t) => t.name), life = towns.map(lifeOf);
const TIMES = [['dawn', WHEN.dawn], ['night', WHEN.night], ['rain', WHEN.rain]] as const;
const strewn = (s: Sheet, k: number) => buildNear(s, k, (t) => life[t] ?? 0.3, undefined, undefined, undefined, true)?.loose ?? new Float32Array();
/** how many, by kind and time of day */
class Count {
  readonly by = KINDS.map(() => [0, 0, 0]);
  /** tiles, or hundreds of metres */
  n = 0;
  /** how lively the quarter is */
  life = 0;
  add(a: Float32Array, i: number) {
    TIMES.forEach(([, bit], t) => (a[i + AT.when] & bit) !== 0 && this.by[a[i + AT.kind]][t]++);
  }
  line(name: string) {
    const all = TIMES.map((_, t) => this.by.reduce((s, k) => s + k[t], 0) / this.n);
    const most = this.by.map((k, i) => [Math.max(...k) / this.n, KINDS[i].id] as const).filter(([v]) => v >= 0.05).sort((a, b) => b[0] - a[0]);
    return `${name}\n    ${TIMES.map(([t], i) => `${t} ${all[i].toFixed(0)}`).join(', ')}: ${most.map(([v, id]) => `${id} ${v.toFixed(1)}`).join(', ')}`;
  }
}

const streets = args.filter((a) => !a.startsWith('--'));
if (streets.length) {
  const g = decodeRoads(gunzipSync(readFileSync(path.join(PACK, 'roads.bin')))), sheets = new Map<string, Sheet | null>(), tiles = new Map<string, Float32Array>();
  const tile = (I: number, J: number) => {
    const key = `${I},${J}`, si = Math.floor(I / PER), sj = Math.floor(J / PER), name = `${si}_${sj}`;
    if (!sheets.has(name)) sheets.set(name, readdirSync(PACK).includes(`${name}.bin`) ? decodeSheet(read(`${name}.bin`)) : null);
    const s = sheets.get(name);
    if (!tiles.has(key)) tiles.set(key, s ? strewn(s, (J - sj * PER) * PER + (I - si * PER)) : new Float32Array());
    return tiles.get(key)!;
  };
  for (const arg of streets) {
    const [name, span] = arg.split('@'), [x0, x1] = (span?.split('…').map(Number) ?? [-Infinity, Infinity]).sort((a, b) => a - b), count = new Count(), seen = new Set<string>();
    for (const s of g.streets) {
      if (g.names[s.name] !== name || s.level) continue;
      for (let k = 2; k < s.line.length; k += 2) {
        const [ax, az, bx, bz] = [s.line[k - 2], s.line[k - 1], s.line[k], s.line[k + 1]].map((v) => v / 10), L = Math.hypot(bx - ax, bz - az);
        if (!L || Math.min(ax, bx) < x0 || Math.max(ax, bx) > x1) continue;
        count.n += L / 100;
        for (let J = Math.floor((Math.min(az, bz) - 14) / TILE); J <= Math.floor((Math.max(az, bz) + 14) / TILE); J++) for (let I = Math.floor((Math.min(ax, bx) - 14) / TILE); I <= Math.floor((Math.max(ax, bx) + 14) / TILE); I++) {
          const a = tile(I, J);
          for (let i = 0; i < a.length; i += PUT) {
            const x = a[i + AT.x] + I * TILE - ax, z = a[i + AT.z] + J * TILE - az, t = Math.max(0, Math.min(1, (x * (bx - ax) + z * (bz - az)) / (L * L))), key = `${I},${J},${i}`;
            if (Math.hypot(x - (bx - ax) * t, z - (bz - az) * t) > 14 || seen.has(key)) continue;
            seen.add(key), count.add(a, i);
          }
        }
      }
    }
    console.log(count.n ? count.line(`${name}, ${(count.n * 100).toFixed(0)} m of it, per 100 m`) : `${name}: no such street there`);
  }
} else {
  const every = Number(args.find((a) => a.startsWith('--every='))?.slice(8) ?? 4), by = new Map<string, Count>(), ward = new Count();
  let n = 0;
  for (const f of readdirSync(PACK).filter((f) => /^-?\d+_-?\d+\.bin$/.test(f)).sort()) {
    const s = decodeSheet(read(f));
    for (let k = 0; k < PER * PER; k++) {
      const t = s.tiles[k];
      if (!t?.buildings.length || n++ % every) continue;
      const here = new Map<number, number>();
      for (const b of t.buildings) here.set(b.town, (here.get(b.town) ?? 0) + 1);
      const town = [...here].sort((a, b) => b[1] - a[1])[0][0], name = (towns[town] || '?').replace(/[一二三四五六七八九十]+丁目$/, ''), a = strewn(s, k), c = by.get(name) ?? new Count();
      by.set(name, c), c.n++, ward.n++, (c.life = Math.max(c.life, life[town] ?? 0.3));
      for (let i = 0; i < a.length; i += PUT) c.add(a, i), ward.add(a, i);
    }
  }
  for (const [name, c] of [...by].filter(([, c]) => c.n > 1).sort((a, b) => b[1].life - a[1].life || b[1].n - a[1].n)) console.log(c.line(`${name} (life ${c.life}, ${c.n} tiles), a tile of 1.6 ha`));
  console.log(ward.line(`all (${ward.n} tiles)`));
}
