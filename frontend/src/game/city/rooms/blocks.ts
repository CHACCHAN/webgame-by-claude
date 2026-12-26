// Pictures packed for the card as it reads them (BC1: four by four pixels in eight bytes, an eighth of what they take otherwise). Worked out
// in `rooms.worker.ts` while the town loads: the files stay WebP, a fifth of that again. DOM-free.

/** rows from the foot, as three.js has its pictures; `side`: each of the squares one under the other by itself */
export function upsideDown(px: Uint8ClampedArray, w: number, h: number, side = h): Uint8ClampedArray {
  const out = new Uint8ClampedArray(px.length), row = w * 4;
  for (let y = 0; y < h; y++) {
    const layer = Math.floor(y / side) * side;
    out.set(px.subarray(y * row, (y + 1) * row), (2 * layer + side - 1 - y) * row);
  }
  return out;
}

/** half as large: the mean of four, of the light and not of the numbers (near enough its root) */
export function halved(px: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray {
  const W = w >> 1, H = h >> 1, out = new Uint8ClampedArray(W * H * 4), row = w * 4;
  for (let y = 0, o = 0; y < H; y++) for (let x = 0, i = 2 * y * row; x < W; x++, i += 8, o += 4) for (let c = 0; c < 3; c++) {
    const p = px[i + c], q = px[i + c + 4], r = px[i + c + row], s = px[i + c + row + 4];
    out[o + c] = Math.sqrt((p * p + q * q + r * r + s * s) / 4);
  }
  return out;
}

const five = (v: number) => (v < 0 ? 0 : v > 255 ? 31 : ((v * 31) / 255 + 0.5) | 0), six = (v: number) => (v < 0 ? 0 : v > 255 ? 63 : ((v * 63) / 255 + 0.5) | 0);
const r5 = (c: number) => ((c >> 11) * 255) / 31, g6 = (c: number) => (((c >> 5) & 63) * 255) / 63, b5 = (c: number) => ((c & 31) * 255) / 31;
/** how much of the first colour a pixel has, by its two bits: 1, 0, 2/3, 1/3 */
const PART = [1, 0, 2 / 3, 1 / 3], BITS = [1, 3, 2, 0];

/** the picture (sides multiples of 4) in blocks, row by row from its first */
export function blocks(px: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const out = new Uint32Array((w * h) >> 3), row = w * 4, R = new Float64Array(16), G = new Float64Array(16), B = new Float64Array(16);
  let o = 0;
  for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) {
    let mr = 0, mg = 0, mb = 0, r0 = 255, r1 = 0, g0 = 255, g1 = 0, b0 = 255, b1 = 0;
    for (let j = 0, k = 0; j < 4; j++) for (let i = 0, a = (y + j) * row + x * 4; i < 4; i++, k++, a += 4) {
      const r = (R[k] = px[a]), g = (G[k] = px[a + 1]), b = (B[k] = px[a + 2]);
      mr += r, mg += g, mb += b;
      if (r < r0) r0 = r; if (r > r1) r1 = r; if (g < g0) g0 = g; if (g > g1) g1 = g; if (b < b0) b0 = b; if (b > b1) b1 = b;
    }
    mr /= 16, mg /= 16, mb /= 16;
    // the line its colours lie along: the box round them, from the corner where green and the others go together
    let rg = 0, bg = 0, rb = 0;
    for (let k = 0; k < 16; k++) { const r = R[k] - mr, g = G[k] - mg, b = B[k] - mb; rg += r * g, bg += b * g, rb += r * b; }
    const wide = g1 - g0 > 2;
    if (wide ? rg < 0 : false) { const t = r0; r0 = r1, r1 = t; }
    if (wide ? bg < 0 : rb < 0) { const t = b0; b0 = b1, b1 = t; }
    const in16 = 1 / 16, dr = (r1 - r0) * in16, dg = (g1 - g0) * in16, db = (b1 - b0) * in16;
    let c0 = (five(r1 - dr) << 11) | (six(g1 - dg) << 5) | five(b1 - db), c1 = (five(r0 + dr) << 11) | (six(g0 + dg) << 5) | five(b0 + db), bits = 0;
    for (let turn = 0; ; turn++) {
      if (c0 < c1) { const t = c0; c0 = c1, c1 = t; }
      if (c0 === c1) { bits = 0; break; }
      const er = r5(c1), eg = g6(c1), eb = b5(c1), lr = r5(c0) - er, lg = g6(c0) - eg, lb = b5(c0) - eb, k3 = 3 / (lr * lr + lg * lg + lb * lb);
      bits = 0;
      // (with the pixels shared out, the two ends that fit them best, once)
      let aa = 0, ab = 0, bb = 0, ar = 0, ag = 0, az = 0, br = 0, bgg = 0, bz = 0;
      for (let k = 0; k < 16; k++) {
        let t = ((R[k] - er) * lr + (G[k] - eg) * lg + (B[k] - eb) * lb) * k3 + 0.5;
        t = t < 0 ? 0 : t > 3 ? 3 : t | 0;
        const bit = BITS[t], p = PART[bit], q = 1 - p;
        bits |= bit << (2 * k);
        aa += p * p, ab += p * q, bb += q * q, ar += p * R[k], ag += p * G[k], az += p * B[k], br += q * R[k], bgg += q * G[k], bz += q * B[k];
      }
      const det = aa * bb - ab * ab;
      if (turn || det < 1e-6) break;
      const e0 = (five((ar * bb - br * ab) / det) << 11) | (six((ag * bb - bgg * ab) / det) << 5) | five((az * bb - bz * ab) / det), e1 = (five((br * aa - ar * ab) / det) << 11) | (six((bgg * aa - ag * ab) / det) << 5) | five((bz * aa - az * ab) / det);
      if ((e0 === c0 && e1 === c1) || e0 === e1) break;
      c0 = e0, c1 = e1;
    }
    out[o++] = c0 | (c1 << 16), out[o++] = bits;
  }
  return new Uint8Array(out.buffer);
}

export interface Level {
  data: Uint8Array;
  width: number;
  height: number;
}
/** all its sizes down to 4 px across, for a sheet of squares `side` high: each level has them one after the other */
export function levels(px: Uint8ClampedArray, w: number, h: number, side = h): Level[] {
  const out: Level[] = [];
  for (let p = upsideDown(px, w, h, side), n = h / side; ; p = halved(p, w, h), w >>= 1, h >>= 1) {
    out.push({ data: blocks(p, w, h), width: w, height: h / n });
    if (w % 8 || (h / n) % 8) return out;
  }
}
