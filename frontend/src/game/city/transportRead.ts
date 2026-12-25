// What the shader makes of a tile's light (`render/townLight.ts`), in plain numbers: for tests and tools.
import { CELLS, FOOT, LEVELS, LISTED, RECT_WORDS, RISE, STEP, nearShare, type TileTransport } from './transport';

const halfOf = (h: number) => {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
  return e ? s * 2 ** (e - 15) * (1 + m / 1024) : s * 2 ** -14 * (m / 1024);
};

/** the four words of a place as twelve numbers (the mean, and what leans to x, y, z) and the share of the sky */
export function unpackLight(a: Uint32Array, q: number): number[] {
  const w = a[q], s = 2 ** ((w >>> 27) - 24), mean = [(w & 511) * s, ((w >>> 9) & 511) * s, ((w >>> 18) & 511) * s], out = [...mean];
  let sky = 0;
  for (let e = 0; e < 3; e++) {
    const v = a[q + 1 + e];
    for (let c = 0; c < 3; c++) out.push((((v >>> (10 * c)) & 1023) / 1023 * 2 - 1) * mean[c]);
    sky |= (v >>> 30) << (2 * e);
  }
  return [...out, sky / 63];
}

/** a rectangle's texel (`packRect`) as numbers: its middle, the way it looks, half its size, its colour, its range */
export function unpackRect(r: Uint32Array, o: number) {
  const a = ((r[o + 1] >>> 14) & 4095) * (Math.PI / 2048), s = 2 ** ((r[o + 2] >>> 27) - 24);
  return { at: [(r[o] & 65535) / 341 - 32, (r[o + 1] & 16383) / 50 - 20, (r[o] >>> 16) / 341 - 32], way: [Math.cos(a), Math.sin(a)], size: [halfOf(r[o + 3] & 0xffff), halfOf(r[o + 3] >>> 16)], colour: [0, 9, 18].map((e) => ((r[o + 2] >>> e) & 511) * s), range: (r[o + 1] >>> 26) / 4 };
}

/** the light a face turned to `n` gets from a mean and what leans (as the shader: sharper than a straight sum, never under 0) */
export function facing(mean: number, x: number, y: number, z: number, n: readonly number[]) {
  const l = Math.hypot(x, y, z);
  if (!(mean > 1e-9) || l < 1e-9) return Math.PI * mean;
  const r = Math.min(0.98, l / mean), q = 0.5 * (1 + (x * n[0] + y * n[1] + z * n[2]) / l), p = 1 + 2 * r, a = (1 - r) / (1 + r);
  return Math.PI * mean * (a + (1 - a) * (p + 1) * q ** p);
}

/**
 * the light on a face at (x, `ground` + `over`, z), m from the tile's corner, turned to `n`: r, g, b. `p`: the face's own place,
 * where the cells are asked a little before it (a wall)
 */
export function lightAt(t: TileTransport, x: number, ground: number, over: number, z: number, n: readonly number[], p: readonly number[] = [x, ground + over, z]): number[] {
  const u = Math.min(CELLS - 1.001, Math.max(0, x / STEP - 0.5)), v = Math.min(CELLS - 1.001, Math.max(0, z / STEP - 0.5)), k = Math.min(LEVELS - 1.001, Math.max(0, Math.log2(Math.max(1, (over - FOOT) / 2 + 1)) / RISE));
  const i = Math.floor(u), j = Math.floor(v), l = Math.floor(k), sum = new Array<number>(13).fill(0);
  for (let c = 0; c < 2; c++) for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
    const w = (a ? u - i : 1 - u + i) * (b ? v - j : 1 - v + j) * (c ? k - l : 1 - k + l);
    unpackLight(t.volume, 4 * ((l + c) * CELLS * CELLS + (j + b) * CELLS + i + a)).forEach((e, q) => (sum[q] += w * e));
  }
  const out = [0, 1, 2].map((c) => facing(sum[c], sum[3 + c], sum[6 + c], sum[9 + c], n));
  const ci = Math.min(CELLS - 1, Math.max(0, Math.floor(p[0] / STEP))), cj = Math.min(CELLS - 1, Math.max(0, Math.floor(p[2] / STEP))), fx = p[0] / STEP - ci, fz = p[2] / STEP - cj;
  for (let q = 0; q < LISTED; q++) {
    const w = t.lists[4 * ((2 * cj + (q >> 3)) * 2 * CELLS + 2 * ci + ((q >> 2) & 1)) + (q & 3)];
    if (!w) break;
    const sees = ((((w >>> 16) & 15) * (1 - fx) + ((w >>> 20) & 15) * fx) * (1 - fz) + (((w >>> 24) & 15) * (1 - fx) + ((w >>> 28) & 15) * fx) * fz) / 15, { at, way, size, colour, range } = unpackRect(t.rects, ((w & 0xffff) - 1) * RECT_WORDS), to = [0, 1, 2].map((c) => p[c] - at[c]);
    const e = rectLight(to, way, size, n);
    if (e) for (let c = 0; c < 3; c++) out[c] += Math.PI * e * sees * nearShare(to[0] ** 2 + to[1] ** 2 + to[2] ** 2, range) * colour[c];
  }
  return out;
}

/** the share of what a face turned to `n` looks at that an upright rectangle takes up, weighed by the cosine (its light / π); `p`: from the rectangle's middle to the face */
export function rectLight(p: readonly number[], way: readonly number[], size: readonly number[], n: readonly number[]): number {
  if (p[0] * way[0] + p[2] * way[1] <= 0) return 0;
  const corner = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
    const v = [-way[1] * size[0] * a - p[0], size[1] * b - p[1], way[0] * size[0] * a - p[2]], l = Math.hypot(...v);
    return v.map((e) => e / l);
  });
  const f = [0, 0, 0];
  for (let q = 0; q < 4; q++) {
    const a = corner[q], b = corner[(q + 1) % 4], c = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])), g = Math.acos(c) / Math.max(1e-6, Math.sqrt(1 - c * c)) / (2 * Math.PI);
    (f[0] += (a[1] * b[2] - a[2] * b[1]) * g), (f[1] += (a[2] * b[0] - a[0] * b[2]) * g), (f[2] += (a[0] * b[1] - a[1] * b[0]) * g);
  }
  // (either way round; the part under the face's own horizon as for a ball of that size and place)
  let up = f[0] * n[0] + f[1] * n[1] + f[2] * n[2];
  const l = Math.hypot(...f);
  if (f[0] * p[0] + f[1] * p[1] + f[2] * p[2] > 0) up = -up;
  return Math.max(0, (l * l + up) / (l + 1));
}
