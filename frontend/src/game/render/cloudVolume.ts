import { rng } from '../util/math';

// A repeating 9.6 × 9.6 × 1.2 km layer in the sun's frame, 50 metres per voxel.
// Samples along the light ray are baked in the worker once. No render passes or
// image downloads. The vertical edges stay transparent, horizontal edges repeat.
export const CLOUD_SIDE = 192, CLOUD_DEPTH = 24;
const W = CLOUD_SIDE, D = CLOUD_DEPTH, AREA = W * W;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const blend = (x: number) => x * x * (3 - 2 * x);
const byte = (x: number) => Math.round(255 * clamp(x));

/** Build one octave of value noise with a vertical shear. Large cells set the
 * outline and fine, folded octaves cut pockets of clear air between billows. */
function octave(dst: Float32Array, random: () => number, cells: number, weight: number) {
  const levels = Math.max(cells / 8, 1);
  const grid = Float32Array.from({ length: cells * cells * (levels + 2) }, () => random() * 2 - 1);
  const ox = random() * cells, oy = random() * cells, oz = random();
  const mask = cells - 1, step = cells / W;
  const ix = new Int32Array(W), ax = new Float32Array(W);
  for (let z = 0; z < D; z++) {
    const fz = oz + z * levels / D, iz = Math.floor(fz), az = blend(fz - iz);
    for (let x = 0; x < W; x++) {
      const fx = ox + (x + 0.32 * z) * step;
      ix[x] = Math.floor(fx) & mask;
      ax[x] = blend(fx - Math.floor(fx));
    }
    for (let y = 0; y < W; y++) {
      const fy = oy + (y + z * 0.22) * step, iy = Math.floor(fy), ay = blend(fy - iy);
      const a = (iz * cells + (iy & mask)) * cells, b = (iz * cells + ((iy + 1) & mask)) * cells;
      const c = a + cells * cells, d = b + cells * cells;
      let k = (z * W + y) * W;
      for (let x = 0; x < W; x++, k++) {
        const i = ix[x], j = (i + 1) & mask, u = ax[x], v = 1 - u;
        const low = (grid[a + i] * v + grid[a + j] * u) * (1 - ay) + (grid[b + i] * v + grid[b + j] * u) * ay;
        const high = (grid[c + i] * v + grid[c + j] * u) * (1 - ay) + (grid[d + i] * v + grid[d + j] * u) * ay;
        const f = low + az * (high - low);
        dst[k] += weight * (cells >= 32 ? 0.41 - Math.abs(f) * 1.52 : f);
      }
    }
  }
}

/**
 * Transmittance from every voxel to the top in the direction of the sun.
 * Sweep right to left and bottom to top. The light entering the next column
 * is interpolated from the preceding one. Lead in across one full tile so
 * even low sun rays meeting a seam start outside the bank.
 */
function sunlight(out: Uint8Array, extinction: Float32Array, channel: number, degrees: number) {
  const rise = Math.tan(degrees * Math.PI / 180);
  const beam = new Float32Array(D + 1);
  for (let y = 0; y < W; y++) {
    beam.fill(1);
    for (let x = 2 * W - 1; x >= 0; x--) {
      let k = y * W + x % W;
      for (let z = 0; z < D; z++, k += AREA) {
        const previous = beam[z] + (beam[z + 1] - beam[z]) * rise;
        const next = previous * extinction[k];
        beam[z] = next;
        if (x < W) out[k * 4 + channel] = byte((previous + next) * 0.5);
      }
    }
  }
}

/** RGBA8 = density, direct light at 9° and 26°, and overhead skylight. */
export function cloudVolume() {
  const random = rng(506281);
  const field = new Float32Array(AREA * D);
  let weight = 1;
  for (let cells = 4; cells <= 128; cells *= 2) {
    octave(field, random, cells, weight);
    weight *= 0.64;
  }
  const out = new Uint8Array(field.length * 4);
  const sky = new Float32Array(AREA).fill(1);
  for (let z = D - 1; z >= 0; z--) {
    const h = z / (D - 1);
    const floor = blend(clamp((h - 0.04) * 8));
    const top = blend(clamp((1 - h) * 2.2));
    const threshold = 0.075 + 0.44 * h * h + 0.3 * (1 - floor);
    for (let i = 0; i < AREA; i++) {
      const k = i + z * AREA;
      const density = floor * top * blend(clamp((field[k] - threshold) * 2.1));
      const transmittance = Math.exp(-density * 0.42);
      out[4 * k] = byte(density);
      field[k] = transmittance;
      out[4 * k + 3] = byte(sky[i] * (1 + transmittance) * 0.5);
      sky[i] *= transmittance;
    }
  }
  sunlight(out, field, 1, 9);
  sunlight(out, field, 2, 26);
  return out;
}
