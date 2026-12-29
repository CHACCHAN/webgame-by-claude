// bun tools/city/gyoen-fit.ts
// Correspondences measured at 99 dpi in the site plan at docs/realism/gyoen.
// [building, vertex, horizontal pixel, vertical pixel]. Origin at upper left.
import { ok } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeSheet } from '../../src/game/city/format';
import { centreFront, gateAt } from '../../src/game/city/gyoenLot';

const corners = [
  [0, 0, 688, 687], [0, 1, 721, 721], [0, 2, 646, 791], [0, 3, 615, 760],
  [2, 3, 618, 823], [2, 4, 531, 758], [2, 0, 553, 726], [2, 1, 613, 761],
  [4, 0, 968, 796], [4, 1, 995, 810], [4, 2, 949, 892], [4, 3, 918, 878],
  [1, 0, 1013, 837], [1, 1, 1044, 853], [1, 2, 1000, 924], [1, 3, 971, 907],
];
const sheet = decodeSheet(gunzipSync(readFileSync('public/city/shinjuku/-1_2.bin')));
const tile = sheet.tiles[10]!;
const marks = corners.map(([index, j, x, y]) => {
  const p = tile.buildings[index].ring;
  return [x, y, p[2 * j] / 100 - 256, p[2 * j + 1] / 100 + 1280];
});

// Similarity fit: one rotation, a common scale and a translation.
const mean = (f: (p: number[]) => number) => marks.reduce((sum, p) => sum + f(p), 0) / marks.length;
const [u, v, x, z] = [0, 1, 2, 3].map((i) => mean((p) => p[i]));
const sum = mean(([a, b]) => (a - u) ** 2 + (b - v) ** 2);
const c = mean(([a, b, p, q]) => (a - u) * (p - x) + (b - v) * (q - z)) / sum;
const s = mean(([a, b, p, q]) => (a - u) * (q - z) - (b - v) * (p - x)) / sum;
const map = (a: number, b: number) => [x + c * (a - u) - s * (b - v), z + s * (a - u) + c * (b - v)];
const rms = Math.sqrt(mean(([a, b, p, q]) => {
  const [i, j] = map(a, b);
  return (i - p) ** 2 + (j - q) ** 2;
}));
const [a, b] = map(469.5, 532.5), [gx, gz] = gateAt(0, 0);
const shift = Math.hypot(gx - 256 - a, gz + 1152 - b);
console.log({ scalePixelsPerM: 1 / Math.hypot(c, s), rms, centre: [a, b], aligned: [gx - 256, gz + 1152], shift });
ok(rms < 1 && shift < 3);

// 2018 front photograph linked from docs/realism/gyoen. Scale the
// 126 px between the outer jambs against the survey's 8th edge.
const p = sheet.tiles[6]!.buildings[6].ring;
const m = Math.hypot(p[16] - p[18], p[17] - p[19]) / (100 * (342 - 216));
const rise = (row: number) => centreFront.threshold + (266 - row) * m;
const estimate = { width: (334 - 224) * m, head: rise(185), canopy: (358 - 200) * m, spring: rise(159), radius: 42 * m };
console.log({ metresPerPixel: m, front: estimate });
for (const key of Object.keys(estimate) as (keyof typeof estimate)[]) ok(Math.abs(centreFront[key] - estimate[key]) < .02, key);

// Both published views are 461 px wide. The 2019 photograph was made
// at 4.50 mm (25 mm equivalent). The nearer one's 7.29 mm is assumed
// to be on the same sensor format. Weak perspective at the door itself.
// Extrapolate each ray from the glazing to where the two heights agree.
function roof(farWidth: number) {
  const eye = 1.58, base = centreFront.threshold + eye;
  const view = (width: number, focalMm: number, bottom: number) => {
    const scale = width / centreFront.width;
    const range = 461 * (25 * focalMm / 4.5) / 36 / scale;
    return { range, above: (pixel: number) => (bottom - pixel) / scale - eye };
  };
  const close = view(110, 7.29, 266), far = view(farWidth, 4.5, 165);
  const a = close.above(90), b = far.above(98);
  const setback = (b - a) / (a / close.range - b / far.range);
  const ridge = base + a * (1 + setback / close.range);
  const hip = setback - 3.5;
  const lip = base + (close.above(129) * (1 + hip / close.range) + far.above(116) * (1 + hip / far.range)) / 2;
  const highArch = base + far.above(103) * (1 + (hip - .12) / far.range);
  return { ridge, setback, lip, highArch };
}
const measured = roof(37);
console.log({ roof: measured, onePixelEitherWay: [roof(36), roof(38)] });
for (const key of Object.keys(measured) as (keyof typeof measured)[]) ok(Math.abs(centreFront[key] - measured[key]) < .02, key);
