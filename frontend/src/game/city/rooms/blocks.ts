// Pictures packed for the card as it reads them: BC1 (four by four pixels in eight bytes, an eighth of what they take otherwise), or BC7 where a
// slow change of colour must stay one, or a pixel is only partly covered (sixteen bytes; its mode 6: one line of sixteen colours a block).
// Worked out in `rooms.worker.ts` while the town loads: the files stay WebP, a fifth of that again. DOM-free.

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
  for (let y = 0, o = 0; y < H; y++) for (let x = 0, i = 2 * y * row; x < W; x++, i += 8, o += 4) {
    for (let c = 0; c < 3; c++) {
      const p = px[i + c], q = px[i + c + 4], r = px[i + c + row], s = px[i + c + row + 4];
      out[o + c] = Math.sqrt((p * p + q * q + r * r + s * s) / 4);
    }
    out[o + 3] = (px[i + 3] + px[i + 7] + px[i + row + 3] + px[i + row + 7] + 2) >> 2;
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

/** likewise as BC7, how much is covered with it */
export function fineBlocks(px: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const out = new Uint32Array((w * h) >> 2), row = w * 4, R = new Float64Array(16), G = new Float64Array(16), B = new Float64Array(16), A = new Float64Array(16), steps = new Int32Array(16), end = new Int32Array(10);
  /** seven bits a colour and one more that all four share, as near these four as they come: into `end` from `e` on, the shared one last */
  const ends = (e: number, r: number, g: number, b: number, a: number) => {
    const of = (v: number, p: number) => (v <= p ? 0 : v >= 254 + p ? 127 : ((v - p) / 2 + 0.5) | 0);
    let best = Infinity;
    for (let p = 0; p < 2; p++) {
      const r7 = of(r, p), g7 = of(g, p), b7 = of(b, p), a7 = of(a, p), dr = 2 * r7 + p - r, dg = 2 * g7 + p - g, db = 2 * b7 + p - b, da = 2 * a7 + p - a, off = dr * dr + dg * dg + db * db + 4 * da * da;
      if (off < best) (best = off), (end[e] = r7), (end[e + 1] = g7), (end[e + 2] = b7), (end[e + 3] = a7), (end[e + 4] = p);
    }
  };
  let o = 0;
  for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4, o += 4) {
    let mr = 0, mg = 0, mb = 0, ma = 0;
    for (let j = 0, k = 0; j < 4; j++) for (let i = 0, q = (y + j) * row + x * 4; i < 4; i++, k++, q += 4) (mr += R[k] = px[q]), (mg += G[k] = px[q + 1]), (mb += B[k] = px[q + 2]), (ma += A[k] = px[q + 3]);
    (mr /= 16), (mg /= 16), (mb /= 16), (ma /= 16);
    // the line its colours lie along: the way they spread most (from the widest of the four, turned towards it a few times)
    let rr = 0, gg = 0, bb = 0, aa = 0, rg = 0, rb = 0, ra = 0, gb = 0, ga = 0, ba = 0;
    for (let k = 0; k < 16; k++) {
      const r = R[k] - mr, g = G[k] - mg, b = B[k] - mb, a = A[k] - ma;
      (rr += r * r), (gg += g * g), (bb += b * b), (aa += a * a), (rg += r * g), (rb += r * b), (ra += r * a), (gb += g * b), (ga += g * a), (ba += b * a);
    }
    const most = Math.max(rr, gg, bb, aa);
    let u = 0, v = 0, s = 0, t = 0, low = 0, high = 0;
    if (most > 1e-6) {
      if (most === gg) (u = rg), (v = gg), (s = gb), (t = ga);
      else if (most === rr) (u = rr), (v = rg), (s = rb), (t = ra);
      else if (most === bb) (u = rb), (v = gb), (s = bb), (t = ba);
      else (u = ra), (v = ga), (s = ba), (t = aa);
      for (let turn = 0; turn < 4; turn++) {
        const n = 1 / Math.sqrt(u * u + v * v + s * s + t * t);
        (u *= n), (v *= n), (s *= n), (t *= n);
        if (turn === 3) break;
        const u1 = rr * u + rg * v + rb * s + ra * t, v1 = rg * u + gg * v + gb * s + ga * t, s1 = rb * u + gb * v + bb * s + ba * t, t1 = ra * u + ga * v + ba * s + aa * t;
        (u = u1), (v = v1), (s = s1), (t = t1);
      }
      for (let k = 0; k < 16; k++) {
        const d = (R[k] - mr) * u + (G[k] - mg) * v + (B[k] - mb) * s + (A[k] - ma) * t;
        if (d < low) low = d; if (d > high) high = d;
      }
    }
    ends(0, mr + u * low, mg + v * low, mb + s * low, ma + t * low), ends(5, mr + u * high, mg + v * high, mb + s * high, ma + t * high);
    const p0 = end[4], p1 = end[9], r0 = 2 * end[0] + p0, g0 = 2 * end[1] + p0, b0 = 2 * end[2] + p0, a0 = 2 * end[3] + p0, dr = 2 * end[5] + p1 - r0, dg = 2 * end[6] + p1 - g0, db = 2 * end[7] + p1 - b0, da = 2 * end[8] + p1 - a0, far = dr * dr + dg * dg + db * db + da * da, in15 = far ? 15 / far : 0;
    for (let k = 0; k < 16; k++) {
      const d = ((R[k] - r0) * dr + (G[k] - g0) * dg + (B[k] - b0) * db + (A[k] - a0) * da) * in15 + 0.5;
      steps[k] = d < 0 ? 0 : d > 15 ? 15 : d | 0;
    }
    // (the first pixel's step has three bits: the ends change places where it needs the fourth)
    const turned = steps[0] > 7, e = turned ? 5 : 0, f = 5 - e;
    if (turned) for (let k = 0; k < 16; k++) steps[k] = 15 - steps[k];
    out[o] = 0x40 | (end[e] << 7) | (end[f] << 14) | (end[e + 1] << 21) | (end[f + 1] << 28);
    out[o + 1] = (end[f + 1] >> 4) | (end[e + 2] << 3) | (end[f + 2] << 10) | (end[e + 3] << 17) | (end[f + 3] << 24) | (end[e + 4] << 31);
    let first = end[f + 4] | (steps[0] << 1), last = 0;
    for (let k = 1; k < 8; k++) (first |= steps[k] << (4 * k)), (last |= steps[k + 8] << (4 * k));
    (out[o + 2] = first), (out[o + 3] = last | steps[8]);
  }
  return new Uint8Array(out.buffer);
}

export interface Level {
  data: Uint8Array;
  width: number;
  height: number;
}
/** all its sizes down to 4 px across, for a sheet of squares `side` high: each level has them one after the other; `fine`: as BC7 */
export function levels(px: Uint8ClampedArray, w: number, h: number, side = h, fine = false): Level[] {
  const out: Level[] = [];
  for (let p = upsideDown(px, w, h, side), n = h / side; ; p = halved(p, w, h), w >>= 1, h >>= 1) {
    out.push({ data: (fine ? fineBlocks : blocks)(p, w, h), width: w, height: h / n });
    if (w % 8 || (h / n) % 8) return out;
  }
}

/** One texture array from several sheets, in the same layer order at every mip level.
 * Packing each page first keeps the canvas smaller than the 33 layers (16,896 px tall). */
export function joinSheets(sheets: Level[][]): Level[] {
  if (sheets.length === 1) return sheets[0];
  return sheets[0].map(({ width, height }, i) => {
    if (sheets.some((s) => s.length !== sheets[0].length || s[i].width !== width || s[i].height !== height)) {
      throw new Error('the rooms: different surface sizes');
    }
    const data = new Uint8Array(sheets.reduce((n, s) => n + s[i].data.length, 0));
    let at = 0;
    for (const s of sheets) {
      data.set(s[i].data, at);
      at += s[i].data.length;
    }
    return { data, width, height };
  });
}
