// The ranges round the dry lake as weather has cut them, for the far land's material at quality ultra:
//   npx tsx tools/edwards-ranges.ts [preview.png]      → public/textures/terrain/desert_ranges.webp   (about three minutes)
// The far grid has a cell of 48 m: its slopes are smooth between two ravines, which is what made them look like clay. Here
// its heights are taken over to a grid of about 10 m and worn down by running water: every cell sends its water to its
// lowest neighbour, and is cut by the power of what runs over it (stream power, solved from the mouth up: Braun & Willett
// 2013; hollows are filled first: Barnes et al. 2014); steep sides slide. What is kept is what the eye sees from 5 km
// away: r / g = the ground's normal (x, z; 0.5 = level), b = how pale it lies: varnished rock 0 … the washes' sand 1, with
// less of it where the sky does not reach. The mesh is not touched, so the outline against the sky stays as it was.
// Deterministic. To be run again after a change of `MOJAVE` (track/landforms.ts) or of the course's extent: a vitest
// (airbaseGround.test.ts) compares the heights' stamp in `render/edwardsRanges.json`.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { EDWARDS } from '../src/game/track/courseDesign';
import { MOJAVE } from '../src/game/track/landforms';
import { buildTerrain } from '../src/game/track/terrain';
import { Track } from '../src/game/track/Track';
import { noise2 } from '../src/game/util/math';

const SIZE = 2048;
const far = buildTerrain(new Track(EDWARDS), MOJAVE).far;
const W = (far.nx - 1) * far.cell, D = (far.nz - 1) * far.cell;
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** the far grid's height between its points, without the creases of its triangles (Catmull-Rom) */
function land(x: number, z: number) {
  const fx = clamp((x - far.x0) / far.cell, 0, far.nx - 1.001), fz = clamp((z - far.z0) / far.cell, 0, far.nz - 1.001);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const w = (t: number) => [((2 - t) * t - 1) * t / 2, ((3 * t - 5) * t * t + 2) / 2, ((4 - 3 * t) * t + 1) * t / 2, ((t - 1) * t * t) / 2];
  const wu = w(u), wv = w(v);
  let h = 0;
  for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) {
    h += wu[a] * wv[b] * far.heights[clamp(j + b - 1, 0, far.nz - 1) * far.nx + clamp(i + a - 1, 0, far.nx - 1)];
  }
  return h;
}

interface Field { n: number; dx: number; dz: number; h: Float64Array; base: Float64Array; area: Float64Array }

const NX = [-1, 0, 1, -1, 1, -1, 0, 1], NZ = [-1, -1, -1, 0, 0, 1, 1, 1];

/** one age of running water over the field: `k` how hard it cuts, `talus` the steepest side that stands */
function wear(f: Field, k: number, lift: number, talus: number) {
  const { n, dx, dz, h, base, area } = f, N = n * n;
  const dist = NX.map((a, q) => Math.hypot(a * dx, NZ[q] * dz));
  // from the lowest open cell inwards, every hollow filled to its brim: `order` runs from the mouths up
  const fill = new Float64Array(N).fill(Infinity), order = new Int32Array(N), to = new Int32Array(N).fill(-1);
  const heap = new Int32Array(N + 1);
  let size = 0, done = 0;
  const push = (c: number) => {
    let i = ++size;
    while (i > 1 && fill[heap[i >> 1]] > fill[c]) (heap[i] = heap[i >> 1]), (i >>= 1);
    heap[i] = c;
  };
  const pop = () => {
    const top = heap[1], c = heap[size--];
    let i = 1;
    for (;;) {
      let q = i * 2;
      if (q > size) break;
      if (q < size && fill[heap[q + 1]] < fill[heap[q]]) q++;
      if (fill[heap[q]] >= fill[c]) break;
      (heap[i] = heap[q]), (i = q);
    }
    heap[i] = c;
    return top;
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const c = j * n + i;
    // the basin's floor and the grid's edge take the water
    if (base[c] < 712 || !i || !j || i === n - 1 || j === n - 1) (fill[c] = h[c]), push(c);
  }
  while (size) {
    const c = pop(), i = c % n, j = (c / n) | 0;
    order[done++] = c;
    // (its way: the steepest of the neighbours that were there before it)
    let best = 0;
    for (let q = 0; q < 8; q++) {
      const a = i + NX[q], b = j + NZ[q];
      if (a < 0 || b < 0 || a >= n || b >= n) continue;
      const d = b * n + a;
      if (fill[d] === Infinity) (fill[d] = Math.max(h[d], fill[c] + 1e-4)), push(d);
      else if (to[d] !== c && (fill[c] - fill[d]) / dist[q] > best) (best = (fill[c] - fill[d]) / dist[q]), (to[c] = d);
    }
    if (base[c] < 712) to[c] = -1;
  }
  area.fill(dx * dz);
  for (let q = N - 1; q >= 0; q--) if (to[order[q]] >= 0) area[to[order[q]]] += area[order[q]];
  for (let q = 0; q < N; q++) {
    const c = order[q], d = to[c];
    if (d < 0) continue;
    const s = Math.hypot((c % n - (d % n)) * dx, (((c / n) | 0) - ((d / n) | 0)) * dz);
    // (the fans at the foot are loose gravel laid down by the same water: it hardly cuts them)
    const cut = (k * area[c] ** 0.46 * (0.03 + 0.97 * smooth(745, 850, base[c]))) / s;
    // (the land rises back towards what the mesh has, or a long rain would leave none of it)
    const old = h[c] + (base[c] - h[c]) * lift;
    h[c] = Math.min(Math.max(h[c], old), (old + cut * h[d]) / (1 + cut));
    h[c] = Math.min(h[c], h[d] + talus * s);
  }
}

function finer(f: Field, n: number, rough: number): Field {
  const g: Field = { n, dx: W / n, dz: D / n, h: new Float64Array(n * n), base: new Float64Array(n * n), area: new Float64Array(n * n) };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = far.x0 + (i + 0.5) * g.dx, z = far.z0 + (j + 0.5) * g.dz, c = j * n + i;
    const b = (g.base[c] = land(x, z));
    const high = smooth(745, 880, b);
    let cut = 0;
    if (f.n) {
      const u = clamp(((i + 0.5) * f.n) / n - 0.5, 0, f.n - 1.001), v = clamp(((j + 0.5) * f.n) / n - 0.5, 0, f.n - 1.001);
      const a = Math.floor(u), e = Math.floor(v), s = u - a, t = v - e, q = e * f.n + a;
      const less = (p: number) => f.h[p] - f.base[p];
      cut = (less(q) * (1 - s) + less(q + 1) * s) * (1 - t) + (less(q + f.n) * (1 - s) + less(q + f.n + 1) * s) * t;
    }
    // what the water finds to begin with: knobs, harder and softer beds
    g.h[c] = b + cut + high * rough * (noise2(x / 190, z / 190) * 30 + noise2(x / 71 + 9, z / 71) * 15 + noise2(x / 27, z / 27 + 5) * 6);
  }
  return g;
}

let f = finer({ n: 0, dx: 0, dz: 0, h: new Float64Array(), base: new Float64Array(), area: new Float64Array() }, 512, 1);
for (let k = 0; k < 60; k++) wear(f, 0.16, 0.05, 0.95);
f = finer(f, 1024, 0.6);
for (let k = 0; k < 40; k++) wear(f, 0.12, 0.05, 1);
f = finer(f, SIZE, 0.4);
for (let k = 0; k < 9; k++) wear(f, 0.1, 0.05, 1.05);

// how far a place lies under its surroundings (the mean of a square round it, by a summed table)
const { n, h, base, area, dx, dz } = f;
function under(r: number) {
  const sum = new Float64Array((n + 1) * (n + 1)), out = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0, row = 0; i < n; i++) (row += h[j * n + i]), (sum[(j + 1) * (n + 1) + i + 1] = sum[j * (n + 1) + i + 1] + row);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - r), b = Math.min(n, i + r + 1), c = Math.max(0, j - r), d = Math.min(n, j + r + 1);
    out[j * n + i] = (sum[d * (n + 1) + b] - sum[c * (n + 1) + b] - sum[d * (n + 1) + a] + sum[c * (n + 1) + a]) / ((b - a) * (d - c)) - h[j * n + i];
  }
  return out;
}
const close = under(3), wide = under(14);
const rgb = Buffer.alloc(n * n * 3);
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
  const c = j * n + i, l = i ? c - 1 : c, r = i < n - 1 ? c + 1 : c, u = j ? c - n : c, d = j < n - 1 ? c + n : c;
  const gx = (h[r] - h[l]) / (2 * dx), gz = (h[d] - h[u]) / (2 * dz), len = Math.hypot(gx, gz, 1);
  const steep = Math.hypot(gx, gz);
  // sand and gravel lie where it is flat and in the bed of what runs; the sides are bare and varnished
  const bed = smooth(3.9, 5.7, Math.log10(area[c]));
  // (old fans have a dark, varnished pavement of their own: only the washes across them are pale)
  const fan = smooth(745, 850, base[c]);
  const sand = Math.max((1 - smooth(0.1, 0.42, steep)) * (0.55 + 0.45 * fan), bed * 0.85);
  const x = far.x0 + (i + 0.5) * dx, z = far.z0 + (j + 0.5) * dz;
  const kind = 0.5 + noise2(x / 1700 + 3, z / 1300) * 0.6 + noise2(x / 330, z / 290) * 0.4;
  const rock = 0.12 + 0.36 * kind + clamp(-close[c] / 16, 0, 0.18);
  const sky = 1 - 0.3 * clamp(close[c] / 14) - 0.38 * clamp(wide[c] / 60);
  // (nothing on the floor itself, nor on the backs of the outer ranges, which nobody sees)
  const rim = Math.min(i * dx, j * dz, W - i * dx, D - j * dz), high = smooth(708, 722, base[c]) * smooth(1000, 1250, rim);
  rgb[c * 3] = Math.round(127.5 - 127.5 * (gx / len) * high);
  rgb[c * 3 + 1] = Math.round(127.5 - 127.5 * (gz / len) * high);
  rgb[c * 3 + 2] = Math.round(255 * (0.86 + (clamp((rock + (0.86 - rock) * sand) * sky) - 0.86) * high));
}
const file = fileURLToPath(new URL('../public/textures/terrain/desert_ranges.webp', import.meta.url));
if (process.env.RAW) writeFileSync(process.env.RAW, rgb);
const info = await sharp(rgb, { raw: { width: n, height: n, channels: 3 } }).webp({ quality: +(process.env.Q || 37), smartSubsample: true, effort: 6 }).toFile(file);
const stamp = createHash('sha256').update(Buffer.from(far.heights.buffer, far.heights.byteOffset, far.heights.byteLength)).digest('hex').slice(0, 12);
writeFileSync(fileURLToPath(new URL('../src/game/render/edwardsRanges.json', import.meta.url)), JSON.stringify({ heights: stamp, x0: far.x0, z0: far.z0, w: W, d: D }) + '\n');
if (process.argv[2]) {
  // the ground lit from the west, 25° up, for the eye
  const grey = Buffer.alloc(n * n * 3), s = [-0.8, 0.42, 0.42];
  for (let c = 0; c < n * n; c++) {
    const nx = rgb[c * 3] / 127.5 - 1, nz = rgb[c * 3 + 1] / 127.5 - 1, ny = Math.sqrt(Math.max(0, 1 - nx * nx - nz * nz));
    const lit = 0.25 + 0.95 * Math.max(0, nx * s[0] + ny * s[1] + nz * s[2]), t = rgb[c * 3 + 2] / 255;
    for (let q = 0; q < 3; q++) grey[c * 3 + q] = Math.min(255, 255 * Math.sqrt(lit * ([0.1, 0.075, 0.058][q] * (1 - t) + [0.46, 0.38, 0.27][q] * t)));
  }
  await sharp(grey, { raw: { width: n, height: n, channels: 3 } }).png().toFile(process.argv[2]);
}
console.log(`${file}: ${(info.size / 1024).toFixed(0)} kB, a texel is ${dx.toFixed(1)} × ${dz.toFixed(1)} m, heights ${stamp}`);
