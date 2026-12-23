// Areas as numbers on a grid: polygons filled by the share of each cell they cover, distances, smoothing, and the way
// back to outlines. The surveys overlap, leave slits and disagree by decimetres where they meet; on the grid all of
// that is a union, an intersection or a threshold.
import type { Ring } from './plateau';

export class Grid {
  readonly data: Uint8Array;
  constructor(readonly x0: number, readonly z0: number, readonly cell: number, readonly nx: number, readonly nz: number, data?: Uint8Array) {
    this.data = data ?? new Uint8Array(nx * nz);
  }

  like() {
    return new Grid(this.x0, this.z0, this.cell, this.nx, this.nz);
  }

  /** the value at a place (nearest cell centre), 0 outside */
  at(x: number, z: number) {
    const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? 0 : this.data[j * this.nx + i];
  }

  /**
   * Adds a polygon by exact cell coverage (the signed-area accumulation font rasterisers use): 255 = the whole cell.
   * Shares of neighbours that meet inside a cell add up to the whole; overlaps saturate.
   */
  fill(ring: Ring, holes: Ring[] = [], clear = false) {
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (let i = 0; i < ring.length; i += 2) {
      const x = (ring[i] - this.x0) / this.cell, z = (ring[i + 1] - this.z0) / this.cell;
      if (x < a) a = x;
      if (x > b) b = x;
      if (z < c) c = z;
      if (z > d) d = z;
    }
    const i0 = Math.max(0, Math.floor(a)), i1 = Math.min(this.nx - 1, Math.floor(b)), j0 = Math.max(0, Math.floor(c)), j1 = Math.min(this.nz - 1, Math.floor(d));
    if (i1 < i0 || j1 < j0) return;
    const w = i1 - i0 + 3, h = j1 - j0 + 1;
    if (scratch.length < w * h) scratch = new Float32Array(w * h * 2);
    scratch.fill(0, 0, w * h);
    const sign = area(ring) > 0 ? 1 : -1;
    this.edges(ring, sign, i0, j0, w, h);
    for (const r of holes) this.edges(r, area(r) > 0 ? -1 : 1, i0, j0, w, h);
    for (let j = 0; j < h; j++) {
      let acc = 0;
      let o = (j0 + j) * this.nx + i0;
      for (let i = 0; i <= i1 - i0; i++, o++) {
        acc += scratch[j * w + i];
        const v = Math.round(Math.min(1, Math.max(0, acc)) * 255);
        if (!v) continue;
        this.data[o] = clear ? Math.max(0, this.data[o] - v) : Math.min(255, this.data[o] + v);
      }
    }
  }

  private edges(r: Ring, sign: number, i0: number, j0: number, w: number, h: number) {
    const n = r.length / 2;
    for (let k = 0; k < n; k++) {
      const m = (k + 1) % n;
      let ax = (r[2 * k] - this.x0) / this.cell - i0, az = (r[2 * k + 1] - this.z0) / this.cell - j0;
      let bx = (r[2 * m] - this.x0) / this.cell - i0, bz = (r[2 * m + 1] - this.z0) / this.cell - j0;
      if (az === bz) continue;
      // ring area > 0 means the interior is on the side where coverage grows to +x with rising z
      let dir = -sign;
      if (az > bz) [ax, az, bx, bz, dir] = [bx, bz, ax, az, -dir];
      const dxdz = (bx - ax) / (bz - az);
      if (az < 0) (ax -= az * dxdz), (az = 0);
      if (bz > h) (bx -= (bz - h) * dxdz), (bz = h);
      if (az >= bz) continue;
      let x = ax;
      for (let j = Math.floor(az); j < Math.min(h, Math.ceil(bz)); j++) {
        const dz = Math.min(j + 1, bz) - Math.max(j, az), xn = x + dxdz * dz, t = dir * dz;
        let x0 = Math.min(x, xn), x1 = Math.max(x, xn);
        x = xn;
        x0 = Math.min(Math.max(x0, 0), w - 2);
        x1 = Math.min(Math.max(x1, 0), w - 2);
        const c0 = Math.floor(x0), c1 = Math.ceil(x1), row = j * w;
        if (c1 <= c0 + 1) {
          const xm = 0.5 * (x0 + x1) - c0;
          scratch[row + c0] += t * (1 - xm);
          scratch[row + c0 + 1] += t * xm;
        } else {
          const s = 1 / (x1 - x0), f = x0 - c0, a0 = 0.5 * s * (1 - f) * (1 - f), g = x1 - c1 + 1, am = 0.5 * s * g * g;
          scratch[row + c0] += t * a0;
          if (c1 === c0 + 2) scratch[row + c0 + 1] += t * (1 - a0 - am);
          else {
            const a1 = s * (1.5 - f);
            scratch[row + c0 + 1] += t * (a1 - a0);
            for (let i = c0 + 2; i < c1 - 1; i++) scratch[row + i] += t * s;
            const a2 = a1 + (c1 - c0 - 3) * s;
            scratch[row + c1 - 1] += t * (1 - a2 - am);
          }
          scratch[row + c1] += t * am;
        }
      }
    }
  }
}
let scratch = new Float32Array(1 << 16);

/** twice nothing: the signed area (m²) of a ring; > 0 = counter-clockwise seen with x to the right and z down the page flipped */
export function area(r: Ring) {
  let s = 0;
  for (let i = 0, n = r.length; i < n; i += 2) {
    const j = (i + 2) % n;
    s += r[i] * r[j + 1] - r[j] * r[i + 1];
  }
  return s / 2;
}

/**
 * How far every cell is from the nearest one that is on (≥ 128), in fifths of a cell and to some 2 %, no further than
 * `most` cells: two sweeps with a knight's move among the steps, a tenth of the work of `distance`.
 */
export function roughly(src: Uint8Array, nx: number, nz: number, most: number): Uint16Array {
  const d = new Uint16Array(nx * nz), top = most * 5;
  for (let k = 0; k < d.length; k++) d[k] = src[k] >= 128 ? 0 : top;
  const sweep = (from: number, to: number, by: number) => {
    for (let j = from; j !== to; j += by) {
      const row = j * nx, up = j - by >= 0 && j - by < nz ? row - by * nx : -1, up2 = j - 2 * by >= 0 && j - 2 * by < nz ? row - 2 * by * nx : -1;
      for (let i = by > 0 ? 0 : nx - 1; i >= 0 && i < nx; i += by) {
        let v = d[row + i];
        if (!v) continue;
        const l = i - by, r = i + by, L = l >= 0 && l < nx, R = r >= 0 && r < nx;
        if (L) v = Math.min(v, d[row + l] + 5);
        if (up >= 0) {
          v = Math.min(v, d[up + i] + 5);
          if (L) v = Math.min(v, d[up + l] + 7);
          if (R) v = Math.min(v, d[up + r] + 7);
          if (l - by >= 0 && l - by < nx) v = Math.min(v, d[up + l - by] + 11);
          if (r + by >= 0 && r + by < nx) v = Math.min(v, d[up + r + by] + 11);
        }
        if (up2 >= 0) {
          if (L) v = Math.min(v, d[up2 + l] + 11);
          if (R) v = Math.min(v, d[up2 + r] + 11);
        }
        d[row + i] = v;
      }
    }
  };
  sweep(0, nz, 1), sweep(nz - 1, -1, -1);
  return d;
}

const FAR = 1e12;
/**
 * Distance (m) from every cell of a window to the nearest cell where `on(value)` holds, exact between cell centres
 * (Felzenszwalb and Huttenlocher), with the covered share of that cell taking the edge to a tenth of a cell.
 */
export function distance(src: Uint8Array, nx: number, nz: number, cell: number, invert = false): Float32Array {
  const f = new Float64Array(nx * nz), near = new Int32Array(nx * nz);
  for (let i = 0; i < nx * nz; i++) f[i] = (invert ? 255 - src[i] : src[i]) >= 128 ? 0 : FAR;
  const n = Math.max(nx, nz), v = new Int32Array(n), z = new Float64Array(n + 1), g = new Float64Array(n), idx = new Int32Array(n);
  const line = (len: number) => {
    let k = 0;
    v[0] = 0;
    z[0] = -FAR;
    z[1] = FAR;
    for (let q = 1; q < len; q++) {
      let s: number;
      do {
        const p = v[k];
        s = (g[q] + q * q - (g[p] + p * p)) / (2 * q - 2 * p);
      } while (s <= z[k] && --k >= 0);
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = FAR;
    }
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      idx[q] = v[k];
    }
  };
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) g[j] = f[j * nx + i];
    line(nz);
    for (let j = 0; j < nz; j++) {
      const p = idx[j];
      f[j * nx + i] = (j - p) ** 2 + g[p];
      near[j * nx + i] = p * nx + i;
    }
  }
  const row = new Int32Array(nx);
  const out = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) (g[i] = f[j * nx + i]), (row[i] = near[j * nx + i]);
    line(nx);
    for (let i = 0; i < nx; i++) {
      const p = idx[i], d2 = (i - p) ** 2 + g[p], q = row[p];
      if (d2 >= FAR / 2) out[j * nx + i] = 1e6;
      else {
        const c = (invert ? 255 - src[q] : src[q]) / 255;
        out[j * nx + i] = Math.max(0, Math.sqrt(d2) - (d2 > 0 ? c - 0.5 : 0)) * cell;
      }
    }
  }
  return out;
}

/** Gaussian-like smoothing: three box passes of radius `r` cells. */
export function blur(src: Float32Array, nx: number, nz: number, r: number, passes = 3): Float32Array {
  let a = src, b = new Float32Array(src.length);
  const w = 2 * r + 1;
  for (let p = 0; p < passes; p++) {
    const c = new Float32Array(src.length);
    for (let j = 0; j < nz; j++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += a[j * nx + Math.min(nx - 1, Math.max(0, i))];
      for (let i = 0; i < nx; i++) {
        b[j * nx + i] = s / w;
        s += a[j * nx + Math.min(nx - 1, i + r + 1)] - a[j * nx + Math.max(0, i - r)];
      }
    }
    for (let i = 0; i < nx; i++) {
      let s = 0;
      for (let j = -r; j <= r; j++) s += b[Math.min(nz - 1, Math.max(0, j)) * nx + i];
      for (let j = 0; j < nz; j++) {
        c[j * nx + i] = s / w;
        s += b[Math.min(nz - 1, j + r + 1) * nx + i] - b[Math.max(0, j - r) * nx + i];
      }
    }
    a = c;
  }
  return a;
}

/**
 * The outlines where a field sampled at the corners of a `nx` × `nz` lattice passes `level` (marching squares, corners
 * outside the lattice count as below): closed rings in lattice units, the region on the left hand side seen with
 * z down; holes run the other way round.
 */
export function contours(f: Float32Array, nx: number, nz: number, level: number): Ring[] {
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= nx || j >= nz ? -1e3 : f[j * nx + i] - level);
  // an edge's key: horizontal (i,j)-(i+1,j) = 2·k, vertical (i,j)-(i,j+1) = 2·k+1, on a lattice padded by one
  const W = nx + 3, key = (i: number, j: number, v: number) => 2 * ((j + 1) * W + i + 1) + v;
  const next = new Map<number, number>();
  const point = (k: number): [number, number] => {
    const v = k & 1, q = k >> 1, i = (q % W) - 1, j = Math.floor(q / W) - 1;
    const a = at(i, j), b = v ? at(i, j + 1) : at(i + 1, j);
    // (against the padding the ring runs along the lattice's own edge)
    const t = a < -900 ? 1 : b < -900 ? 0 : a / (a - b);
    return v ? [i, j + t] : [i + t, j];
  };
  for (let j = -1; j < nz; j++) for (let i = -1; i < nx; i++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
    const m = (a >= 0 ? 1 : 0) | (b >= 0 ? 2 : 0) | (c >= 0 ? 4 : 0) | (d >= 0 ? 8 : 0);
    if (!m || m === 15) continue;
    const T = key(i, j, 0), R = key(i + 1, j, 1), B = key(i, j + 1, 0), L = key(i, j, 1);
    switch (m) {
      case 1: next.set(L, T); break;
      case 2: next.set(T, R); break;
      case 3: next.set(L, R); break;
      case 4: next.set(R, B); break;
      case 6: next.set(T, B); break;
      case 7: next.set(L, B); break;
      case 8: next.set(B, L); break;
      case 9: next.set(B, T); break;
      case 11: next.set(B, R); break;
      case 12: next.set(R, L); break;
      case 13: next.set(R, T); break;
      case 14: next.set(T, L); break;
      case 5:
        if (a + b + c + d >= 0) next.set(L, B), next.set(R, T);
        else next.set(L, T), next.set(R, B);
        break;
      case 10:
        if (a + b + c + d >= 0) next.set(T, L), next.set(B, R);
        else next.set(T, R), next.set(B, L);
    }
  }
  const out: Ring[] = [];
  for (const start of [...next.keys()]) {
    if (!next.has(start)) continue;
    const r: Ring = [];
    let k = start;
    while (next.has(k)) {
      const p = point(k), n = next.get(k)!;
      next.delete(k);
      if (!r.length || Math.abs(r[r.length - 2] - p[0]) > 1e-6 || Math.abs(r[r.length - 1] - p[1]) > 1e-6) r.push(p[0], p[1]);
      k = n;
    }
    if (r.length >= 6) out.push(r);
  }
  return out;
}

/** Douglas–Peucker on a closed ring; `keep(i)` pins a point (a tile's border). */
export function simplify(r: Ring, tolerance: number, keep: (x: number, z: number) => boolean = () => false): Ring {
  const n = r.length / 2;
  if (n < 4) return r;
  const pin = new Uint8Array(n);
  let pins = 0;
  for (let i = 0; i < n; i++) if (keep(r[2 * i], r[2 * i + 1])) (pin[i] = 1), pins++;
  if (pins < 2) {
    // no fixed ends: the point farthest from the first, and the one farthest from that
    const far = (o: number) => {
      let b = 0, k = o;
      for (let i = 0; i < n; i++) {
        const d = (r[2 * i] - r[2 * o]) ** 2 + (r[2 * i + 1] - r[2 * o + 1]) ** 2;
        if (d > b) (b = d), (k = i);
      }
      return k;
    };
    const a = far(0);
    pin[a] = 1;
    pin[far(a)] = 1;
  }
  const from: number[] = [];
  for (let i = 0; i < n; i++) if (pin[i]) from.push(i);
  const on = pin.slice();
  const stack: [number, number][] = from.map((a, k) => [a, k + 1 < from.length ? from[k + 1] : from[0] + n]);
  const t2 = tolerance * tolerance;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    if (b - a < 2) continue;
    const ax = r[2 * (a % n)], az = r[2 * (a % n) + 1], bx = r[2 * (b % n)], bz = r[2 * (b % n) + 1];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    let worst = t2, at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = r[2 * (i % n)] - ax, pz = r[2 * (i % n) + 1] - az;
      const t = l2 > 0 ? Math.min(1, Math.max(0, (px * dx + pz * dz) / l2)) : 0;
      const d = (px - t * dx) ** 2 + (pz - t * dz) ** 2;
      if (d > worst) (worst = d), (at = i);
    }
    if (at >= 0) {
      on[at % n] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  const out: Ring = [];
  for (let i = 0; i < n; i++) if (on[i]) out.push(r[2 * i], r[2 * i + 1]);
  return out;
}
