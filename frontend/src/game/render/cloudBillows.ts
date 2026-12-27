import { rng } from '../util/math';

/** texels of the tile's side, and the metres it covers (`cloudSea.ts`) */
export const BILLOW_SIDE = 512, BILLOW_METRES = 4300;
/** from its deepest gap to its highest head (m) */
export const BILLOW_DEPTH = 125;
/** a slope of this much is a byte's end */
export const BILLOW_SLOPE = 1.6;

/**
 * The top of a sea of clouds as a tile of heights: heads grown on heads grown on swells, which is what a layer of
 * stratocumulus over a cold valley is made of. (Sums of noise give waves; what tells a cloud from water on a photograph is
 * that its heads are round on top and meet in creases.) Some of it is heaped up, some lies as a nearly level sheet.
 *
 * R the height, G and B its slopes along x and z (128 = level), A how much of the sky a place sees. Repeats at its edges.
 * No renderer in here: it is worked out in `weather.worker.ts`.
 */
export function cloudBillows() {
  const N = BILLOW_SIDE, cell = BILLOW_METRES / N, random = rng(2671), wrap = (i: number) => ((i % N) + N) % N;
  const curve = (t: number) => t * t * (3 - 2 * t);
  /** noise of `n` waves across the tile */
  const waves = (n: number) => {
    const v = Float32Array.from({ length: n * n }, () => random());
    return (x: number, y: number) => {
      const a = (x / N) * n, b = (y / N) * n, i = Math.floor(a), j = Math.floor(b), s = curve(a - i), t = curve(b - j);
      const at = (p: number, q: number) => v[(((q % n) + n) % n) * n + (((p % n) + n) % n)];
      return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
    };
  };
  const broad = waves(4), middle = waves(9), small = waves(23);
  const h = new Float32Array(N * N), heaped = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = y * N + x, b = broad(x, y), m = middle(x, y);
    heaped[k] = Math.min(1, Math.max(0.1, (b * 0.62 + m * 0.38 - 0.34) * 3.4));
    h[k] = b * 34 + m * 22 + small(x, y) * 7;
  }
  /** `count` heads of radius `r0` … `r1` (m), each standing on what is there already */
  const grow = (count: number, r0: number, r1: number, stands: number, flat: number) => {
    for (let q = 0; q < count; q++) {
      const cx = random() * N, cy = random() * N, k = Math.floor(cy) * N + Math.floor(cx), heap = heaped[k];
      const r = r0 + (r1 - r0) * random() ** 1.8;
      if (random() > heap * 1.2) continue;
      const reach = r / cell, tall = r * flat * (0.45 + 0.55 * heap), foot = h[k] + tall * (stands - 1), long = 0.8 + 0.4 * random(), turn = random() * Math.PI;
      const cos = Math.cos(turn), sin = Math.sin(turn), R = Math.ceil(reach * 1.25);
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        const dx = Math.floor(cx) + i - cx, dy = Math.floor(cy) + j - cy;
        const u = (dx * cos + dy * sin) / (reach * long), v = (dy * cos - dx * sin) * long / reach, d = u * u + v * v;
        if (d >= 1) continue;
        const at = wrap(Math.floor(cy) + j) * N + wrap(Math.floor(cx) + i), top = foot + tall * Math.sqrt(1 - d);
        if (top > h[at]) h[at] = top;
      }
    }
  };
  grow(420, 110, 300, 0.42, 0.34);
  grow(3600, 42, 105, 0.4, 0.42);
  grow(15000, 17, 40, 0.4, 0.46);
  /** the mean over a square of 2·`r` + 1 texels, three times over: as good as a bell */
  const soft = (from: Float32Array, r: number) => {
    let a = from.slice(), b = new Float32Array(N * N);
    for (let pass = 0; pass < 6; pass++) {
      const along = pass % 2 ? N : 1, across = pass % 2 ? 1 : N;
      for (let q = 0; q < N; q++) {
        let sum = 0;
        for (let i = -r; i <= r; i++) sum += a[q * across + wrap(i) * along];
        for (let i = 0; i < N; i++) {
          b[q * across + i * along] = sum / (2 * r + 1);
          sum += a[q * across + wrap(i + r + 1) * along] - a[q * across + wrap(i - r) * along];
        }
      }
      [a, b] = [b, a];
    }
    return a;
  };
  // (a head's rim is vapour: no crease in it is sharper than some metres)
  const rim = soft(h, 1), top = h.map((v, k) => v * 0.55 + rim[k] * 0.45), about = soft(top, 3), wide = soft(top, 9);
  let lo = Infinity, hi = -Infinity;
  for (const v of top) lo = Math.min(lo, v), hi = Math.max(hi, v);
  const data = new Uint8Array(N * N * 4), byte = (v: number) => Math.round(Math.min(255, Math.max(0, v)));
  const span = Math.max(1, hi - lo), scale = BILLOW_DEPTH / span;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = y * N + x;
    const sx = ((top[y * N + wrap(x + 1)] - top[y * N + wrap(x - 1)]) * scale) / (2 * cell), sy = ((top[wrap(y + 1) * N + x] - top[wrap(y - 1) * N + x]) * scale) / (2 * cell);
    const under = Math.max(0, about[k] - top[k]) / 11 + Math.max(0, wide[k] - top[k]) / 36;
    data.set([byte(((top[k] - lo) / span) * 255), byte(128 + (sx / BILLOW_SLOPE) * 127), byte(128 + (sy / BILLOW_SLOPE) * 127), byte(255 / (1 + under))], 4 * k);
  }
  return data;
}
