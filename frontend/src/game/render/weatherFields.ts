import { rng } from '../util/math';
import { cloudBillows } from './cloudBillows';

/** Seeded periodic fields. This module has no renderer imports and also runs inside weather.worker. */
export const SIDE = 256;

/** The sky and the banks of valley mist share one tile. R is the broad distribution, G a billow field,
 * BA two decorrelated displacements. Every octave wraps. The domain warp, the second wind layer and
 * the light direction are applied when sampled, so they work over the whole dome and across time.
 * Filter the tile down into the horizon rather than evaluating high-frequency hashes at pixel rate. */
export function cloudNoise() {
  const data = new Uint8Array(SIDE * SIDE * 4);
  const random = rng(81421);
  const curve = (t: number) => t * t * (3 - 2 * t);
  const values = new Float32Array(SIDE * SIDE);
  for (let c = 0; c < 4; c++) {
    values.fill(0);
    let w = 1, sum = 0;
    for (let n = 4; n <= 128; n *= 2) {
      const grid = Float32Array.from({ length: n * n }, () => random() * 2 - 1);
      const mask = n - 1;
      const fx = random() * n, fy = random() * n;
      for (let y = 0; y < SIDE; y++) {
        const v = (y * n) / SIDE + fy;
        const row = (Math.floor(v) & mask) * n, next = (row + n) & (n * n - 1);
        const b = curve(v - Math.floor(v));
        for (let x = 0; x < SIDE; x++) {
          const u = (x * n) / SIDE + fx;
          const i = Math.floor(u) & mask, j = (i + 1) & mask;
          const a = curve(u - Math.floor(u));
          const low = grid[row + i] * (1 - a) + grid[row + j] * a;
          const high = grid[next + i] * (1 - a) + grid[next + j] * a;
          const h = low + b * (high - low);
          values[y * SIDE + x] += w * (c === 1 ? Math.abs(h) - 0.39 : h);
        }
      }
      sum += w;
      w *= c === 0 ? 0.57 : 0.65;
    }
    const scale = (c === 1 ? 320 : 161) / sum;
    for (let i = 0; i < values.length; i++) data[4 * i + c] = Math.round(Math.max(0, Math.min(255, values[i] * scale + 127.5)));
  }
  return data;
}

/**
 * A tile of raised beads on the clear coat. The radius distribution favours fine drops. Store slopes,
 * not unit normals, so the mip chain tends to a level film. Orange peel under the film is much finer
 * than these drops and already part of the paint's roughness. About 0.35 MB for every vehicle together.
 */
export function beadSlopes() {
  const out = new Uint8Array(SIDE * SIDE * 4);
  const rand = rng(3261);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = out[i + 1] = 128;
    out[i + 3] = 255;
  }
  for (let k = 0; k < 1200; k++) {
    const x = rand() * SIDE, y = rand() * SIDE;
    const radius = 0.65 + rand() ** 4 * 2.9;
    const stretch = 1 + rand() * 0.45;
    for (let j = Math.ceil(y - radius * stretch); j <= y + radius * stretch; j++) {
      for (let i = Math.ceil(x - radius); i <= x + radius; i++) {
        const u = (i - x) / radius, v = (j - y) / (radius * stretch);
        const h = 1 - u * u - v * v;
        if (h <= 0) continue;
        const q = (((j + SIDE) % SIDE) * SIDE + ((i + SIDE) % SIDE)) * 4;
        if (h * 255 < out[q + 2]) continue;
        const gradient = 240 * Math.sqrt(h);
        out[q] = Math.round(128 + gradient * u);
        out[q + 1] = Math.round(128 + gradient * v / stretch);
        out[q + 2] = Math.round(h * 255);
      }
    }
  }
  return out;
}

/** Periodic waves, in two frequency bands. The two pairs of channels store the slopes, not heights.
 * A wave's vector is an integer multiple of the tile's fundamental, so both the surface and its
 * derivative join exactly across the wrap. Independent advection keeps the pattern from marching in rows. */
export function waveSlopes() {
  const slopes = new Float32Array(SIDE * SIDE * 4);
  const rand = rng(670);
  const cos = Float32Array.from({ length: SIDE }, (_, i) => Math.cos((i * 2 * Math.PI) / SIDE));
  for (let k = 0; k < 40; k++) {
    const angle = (rand() - 0.5) * 2.5 + 0.8;
    const radius = k < 20 ? 3 + rand() * 14 : 17 + rand() * 36;
    const u = Math.round(radius * Math.cos(angle)), v = Math.round(radius * Math.sin(angle));
    const weight = (0.6 + rand() * 0.7) / Math.hypot(u, v);
    const phase = Math.floor(SIDE * rand());
    for (let j = 0; j < SIDE; j++) {
      let index = j * SIDE * 4 + (k < 20 ? 0 : 2);
      for (let i = 0; i < SIDE; i++, index += 4) {
        const f = cos[(phase + i * u + j * v) & (SIDE - 1)] * weight;
        slopes[index] += f * u;
        slopes[index + 1] += f * v;
      }
    }
  }
  const out = new Uint8ClampedArray(slopes.length);
  for (let i = 0; i < out.length; i++) out[i] = 127.5 + slopes[i] * 16;
  return new Uint8Array(out.buffer);
}

export const generators = { clouds: cloudNoise, beads: beadSlopes, waves: waveSlopes, billows: cloudBillows };
export type Field = keyof typeof generators;
