// The dry lake's clay and the desert's gravel, one tile for Edwards' ground at quality ultra (render/airbaseGround.ts):
//   npx tsx tools/desert-ground.ts [preview.png]      → public/textures/terrain/desert_ground.webp
// Our own, from numbers alone. 6 × 6 m, the same at its opposite edges. r = the clay: plates of 40 cm, cracked again into
// pieces of a hand's breadth where they dried longest, their lips curled up; 0 in a crack. g = desert pavement: stones of
// 5–45 mm pressed into sand, thick in some places and thin in others. b = the soil's own unevenness: finer and coarser
// patches, a few dry stalks. The material reads it at three sizes, so what is a crack underfoot is a fissure across the lake.
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { rng } from '../src/game/util/math';

const N = 1024;
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mod = (a: number, n: number) => ((a % n) + n) % n;

/** noise that repeats after the tile: `n` waves across it; x and y run 0 … 1 */
function noise(n: number, seed: number) {
  const random = rng(seed), v = Float32Array.from({ length: n * n }, () => random());
  return (x: number, y: number) => {
    const a = x * n, b = y * n, i = Math.floor(a), j = Math.floor(b), u = a - i, w = b - j;
    const s = u * u * (3 - 2 * u), t = w * w * (3 - 2 * w), at = (p: number, q: number) => v[mod(q, n) * n + mod(p, n)];
    return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
  };
}
/** cells round scattered points, `n` across the tile: the distance to the nearest border (in cells) and the cell's own number */
function cells(n: number, seed: number) {
  const random = rng(seed), px = Float32Array.from({ length: n * n }, () => 0.12 + 0.76 * random());
  const pz = px.map(() => 0.12 + 0.76 * random()), id = px.map(() => random());
  return (x: number, y: number): [number, number] => {
    const a = x * n, b = y * n, i = Math.floor(a), j = Math.floor(b);
    let best = 9, bx = 0, by = 0, own = 0;
    for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) {
      const c = mod(j + q, n) * n + mod(i + p, n), dx = i + p + px[c] - a, dy = j + q + pz[c] - b, d = dx * dx + dy * dy;
      if (d < best) (best = d), (bx = dx), (by = dy), (own = c);
    }
    let edge = 9;
    for (let q = -2; q <= 2; q++) for (let p = -2; p <= 2; p++) {
      const c = mod(j + q, n) * n + mod(i + p, n), dx = i + p + px[c] - a, dy = j + q + pz[c] - b;
      const ex = dx - bx, ey = dy - by, l = Math.hypot(ex, ey);
      if (l > 1e-5) edge = Math.min(edge, ((dx + bx) * ex + (dy + by) * ey) / (2 * l));
    }
    return [edge, id[own]];
  };
}

const wave = noise(5, 1), wave2 = noise(5, 2), rag = noise(37, 3), rag2 = noise(37, 4), fine = noise(211, 5), finer = noise(512, 6);
const plate = cells(15, 7), piece = cells(47, 8), age = noise(4, 9), patch = noise(7, 10), patch2 = noise(23, 11);
const clay = new Float32Array(N * N), stone = new Float32Array(N * N), soil = new Float32Array(N * N);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = (i + 0.5) / N, y = (j + 0.5) / N, c = j * N + i;
  const wx = x + (wave(x, y) - 0.5) * 0.05 + (rag(x, y) - 0.5) * 0.013, wy = y + (wave2(x, y) - 0.5) * 0.05 + (rag2(x, y) - 0.5) * 0.013;
  const [e1, id1] = plate(wx, wy), [e2, id2] = piece(wx + (rag2(x, y) - 0.5) * 0.006, wy);
  const grit = (fine(x, y) - 0.5) * 0.6 + (finer(x, y) - 0.5) * 0.4;
  // (a plate is 40 cm across, a piece 13 cm)
  const w1 = 0.007 + 0.03 * rag(y, x) ** 2, broken = smooth(0.38, 0.66, age(x, y) * 0.6 + id1 * 0.4), w2 = 0.026 * broken;
  // (many a crack ends somewhere: dust has filled the rest of it)
  const open = smooth(0.2, 0.42, patch2(x, y)), half = smooth(0.34, 0.6, rag2(y, x) * 0.5 + patch(y, x) * 0.5);
  const crack = Math.max((1 - smooth(w1 * 0.5, w1 * 1.4 + 0.012, e1)) * open, broken * half * (1 - smooth(w2 * 0.4, w2 * 1.5 + 0.03, e2)) * 0.75);
  const lip = Math.max(smooth(0.17, 0.05, e1) * 0.14, smooth(0.2, 0.07, e2) * 0.1 * broken);
  clay[c] = clamp((0.63 + (id1 - 0.5) * 0.13 + (id2 - 0.5) * 0.12 * broken + lip + grit * 0.12) * (1 - crack));
  const sandy = patch(x, y) * 0.6 + patch2(x, y) * 0.4;
  soil[c] = clamp(0.5 + (sandy - 0.5) * 1.1 + grit * 0.25);
  stone[c] = 0.36 + (sandy - 0.5) * 0.12 + grit * 0.2;
}
// ---- the stones, the small ones first
const random = rng(12), stones: [number, number, number][] = [];
for (let k = 0; k < 42000; k++) {
  const x = random(), y = random(), r = 0.002 * random() ** -0.4;
  if (random() < smooth(0.3, 0.66, patch(x, y) * 0.6 + patch2(x, y) * 0.4) + 0.12) stones.push([x, y, Math.min(r, 0.021)]);
}
stones.sort((a, b) => a[2] - b[2]);
for (const [x, y, half] of stones) {
  const r = half * 0.5 * N, turn = random() * Math.PI, long = 0.62 + 0.38 * random(), tone = 0.27 + 0.42 * random() + (random() < 0.06 ? 0.25 : 0), c = Math.cos(turn), s = Math.sin(turn);
  const corners = 5 + Math.floor(random() * 3), first = random() * 6.283, cx = x * N, cy = y * N, R = Math.ceil(r * 1.5) + 1;
  for (let q = -R; q <= R; q++) for (let p = -R; p <= R; p++) {
    const px = Math.floor(cx) + p + 0.5 - cx, py = Math.floor(cy) + q + 0.5 - cy;
    const u = (px * c + py * s) / r, v = (py * c - px * s) / (r * long);
    // a broken stone, not an egg: its outline is that of a polygon with blunt corners
    const a = mod(Math.atan2(v, u) + first, 6.283 / corners) - 3.1416 / corners, d = Math.hypot(u, v) * (0.35 + 0.65 * Math.cos(a) / Math.cos(3.1416 / corners) * 0.95);
    const at = mod(Math.floor(cy) + q, N) * N + mod(Math.floor(cx) + p, N);
    if (d < 1) stone[at] = clamp(tone * (0.72 + 0.28 * Math.sqrt(1 - d * d)) + 0.1 * (1 - d));
    else if (d < 1.5) stone[at] *= 0.62 + 0.38 * smooth(1, 1.5, d);
  }
}
// ---- stalks and husks, blown together
for (let k = 0; k < 900; k++) {
  const x = random(), y = random();
  if (patch2(y, x) < 0.56) continue;
  const turn = random() * 6.283, long = (0.006 + 0.02 * random()) * N, bend = (random() - 0.5) * 0.05;
  for (let t = 0, a = turn, u = x * N, v = y * N; t < long; t++, a += bend) {
    (u += Math.cos(a)), (v += Math.sin(a));
    soil[mod(Math.floor(v), N) * N + mod(Math.floor(u), N)] *= 0.55;
  }
}
const rgb = Buffer.alloc(N * N * 3);
for (let c = 0; c < N * N; c++) [clay[c], stone[c], soil[c]].forEach((v, q) => (rgb[c * 3 + q] = Math.round(255 * clamp(v))));
const raw = { raw: { width: N, height: N, channels: 3 as const } };
const file = fileURLToPath(new URL('../public/textures/terrain/desert_ground.webp', import.meta.url));
const info = await sharp(rgb, raw).webp({ quality: +(process.env.Q || 46), smartSubsample: true, effort: 6 }).toFile(file);
const mean = [clay, stone, soil].map((f) => (f.reduce((a, v) => a + v, 0) / f.length).toFixed(3));
if (process.argv[2]) await sharp({ create: { width: 3 * N, height: N, channels: 3, background: '#000' } })
  .composite([clay, stone, soil].map((f, q) => ({ input: Buffer.from(Uint8Array.from(f, (v) => 255 * clamp(v))), raw: { width: N, height: N, channels: 1 as const }, left: q * N, top: 0 }))).png().toFile(process.argv[2]);
console.log(`${file}: ${(info.size / 1024).toFixed(0)} kB, means ${mean.join(' / ')}`);
