// The finer light of the free mode's streets (`src/game/city/transport.ts`) without a browser: how long a worker takes for
// it, and what falls on the ground as seen from above.
//   npx tsx tools/city/light-map.ts <x,z> [--day] [--tiles=3] [--out=<file.ppm>] [--level=0]
// The picture has 4 pixels a metre: the light on level ground at a height (`--level`), what the cells hold and what the
// rectangles near a place add to it as the shader does; white = 1.5 of the picture's units by night, 6 by day.
import { writeFileSync } from 'node:fs';
import { TILE } from '../../src/game/city/format';
import { SKY_HIGH, SKY_WIDE, transport, type TileTransport } from '../../src/game/city/transport';
import { lightAt } from '../../src/game/city/transportRead';
import { tilesOf } from './made';

const args = process.argv.slice(2), opt = (n: string, d: string) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d, day = args.includes('--day');
const KEY = day ? [-0.55, 0.45, 0.7] : [0.38, 0.5, 0.78], long = Math.hypot(...KEY), key = KEY.map((v) => v / long), tile = tilesOf(key);
// (a plain sky: by day blue, paler at the horizon; by night next to nothing)
const sky = new Float32Array(SKY_WIDE * SKY_HIGH * 3);
for (let j = 0; j < SKY_HIGH; j++) for (let i = 0; i < SKY_WIDE; i++) {
  const up = (j + 0.5) / SKY_HIGH, o = 3 * (j * SKY_WIDE + i), c = day ? [0.55 - 0.35 * up, 0.6 - 0.25 * up, 0.72 - 0.05 * up] : [0.02, 0.025, 0.04];
  for (let e = 0; e < 3; e++) sky[o + e] = c[e];
}
const sun = day ? [3.9, 2.6, 1.3] : [0, 0, 0], burn = day ? { glass: 0.6, sign: 0.18, rooms: 0.3, lamps: 0 } : { glass: 1, sign: 1, rooms: 1, lamps: 1 };

const place = args.find((a) => /^-?\d/.test(a)) ?? '-760,660', [x, z] = place.split(',').map(Number), n = Number(opt('tiles', '3')), I0 = Math.floor(x / TILE) - (n >> 1), J0 = Math.floor(z / TILE) - (n >> 1);
const made = new Map<string, TileTransport>(), ms: number[] = [];
for (let round = 0; round < 2; round++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
  const round9 = [-1, 0, 1].flatMap((b) => [-1, 0, 1].map((a) => tile(I0 + i + a, J0 + j + b)));
  if (!round9[4]) continue;
  const t0 = performance.now(), t = transport({ facts: round9.map((t) => t?.facts ?? null), shade: round9.map((t) => t?.light.shade ?? null), sky, key, sun, burn });
  if (round) ms.push(performance.now() - t0), made.set(`${i},${j}`, t), console.log(`tile ${I0 + i},${J0 + j}: ${ms[ms.length - 1].toFixed(0)} ms (${t.took.map((v) => v.toFixed(0)).join(' ')}), ${t.rects.length / 8} rectangles, most in a cell ${busiest(t)}`);
}
ms.sort((a, b) => a - b);
console.log(`median ${ms[ms.length >> 1]?.toFixed(0)} ms, worst ${ms[ms.length - 1]?.toFixed(0)} ms`);
function busiest(t: TileTransport) {
  let most = 0, all = 0, cells = 0;
  for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) {
    let c = 0;
    for (let k = 0; k < 16; k++) if (t.lists[4 * ((2 * j + (k >> 3)) * 128 + 2 * i + ((k >> 2) & 1)) + (k & 3)]) c++;
    if (c) (all += c), cells++;
    most = Math.max(most, c);
  }
  return `${most}, mean ${(all / Math.max(1, cells)).toFixed(1)} of ${cells}`;
}
const file = opt('out', '');
if (file) {
  const S = 4 * TILE, W = n * S, out = Buffer.alloc(W * W * 3), h = Number(opt('level', '0')) || 0.02, white = day ? 6 : 1.5;
  for (const [name, t] of made) {
    const [i, j] = name.split(',').map(Number), f = tile(I0 + i, J0 + j)!.facts!;
    for (let v = 0; v < S; v++) for (let u = 0; u < S; u++) {
      const px = (u + 0.5) / 4, pz = (v + 0.5) / 4, c = Math.floor(pz / 2) * 64 + Math.floor(px / 2), o = 3 * ((j * S + v) * W + i * S + u);
      if (f.roof[c] > -32768) {
        out[o] = out[o + 1] = out[o + 2] = 0;
        continue;
      }
      const e = lightAt(t, px, f.ground[c] / 100, h, pz, [0, 1, 0]);
      for (let q = 0; q < 3; q++) out[o + q] = Math.min(255, Math.round(255 * (e[q] / white) ** (1 / 2.2)));
    }
  }
  writeFileSync(file, Buffer.concat([Buffer.from(`P6\n${W} ${W}\n255\n`), out]));
}
