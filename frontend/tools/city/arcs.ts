// The borders between kinds of ground, each kept once with the kind on its left and on its right: what is built from
// them later on either side meets exactly, with no slit and no overlap. Traced along the cells' edges, smoothed as one
// net (a kerb runs straight on past the places where something else ends at it) and thinned out.

export interface Arc {
  /** kinds left and right of the way it runs (x to the right, z down the page: left of +x is −z) */
  left: number;
  right: number;
  /** x, z in cells; a closed arc repeats no point */
  pts: Float64Array;
  closed: boolean;
}

/** Cells with too few of their own kind around them take the kind most of their neighbours have. */
export function tidy(a: Uint8Array, nx: number, nz: number, rounds = 2) {
  const count = new Uint8Array(256);
  for (let r = 0; r < rounds; r++) {
    const src = a.slice();
    for (let j = 1; j < nz - 1; j++) for (let i = 1, k = j * nx + 1; i < nx - 1; i++, k++) {
      const v = src[k];
      if (src[k - 1] === v && src[k + 1] === v && src[k - nx] === v && src[k + nx] === v) continue;
      let best = v, most = 0;
      for (let b = -nx; b <= nx; b += nx) for (let c = -1; c <= 1; c++) {
        const w = src[k + b + c], n = ++count[w];
        if (n > most || (n === most && w === v)) (most = n), (best = w);
      }
      const own = count[v];
      for (let b = -nx; b <= nx; b += nx) for (let c = -1; c <= 1; c++) count[src[k + b + c]] = 0;
      if (own <= 3) a[k] = best;
    }
  }
}

/** Patches of fewer than `least` cells go to what lies beside them. Returns how many went. */
export function despeckle(a: Uint8Array, nx: number, nz: number, least: number) {
  // runs along the rows, joined with the runs of the row above that touch them
  const start: number[] = [], row = new Int32Array(nz + 1);
  let n = 0;
  for (let j = 0; j < nz; j++) {
    row[j] = n;
    let v = -1;
    for (let i = 0, k = j * nx; i < nx; i++, k++) if (a[k] !== v) (v = a[k]), (start[n++] = i);
  }
  row[nz] = n;
  const up = new Int32Array(n), size = new Int32Array(n);
  const root = (r: number) => {
    while (up[r] !== r) r = up[r] = up[up[r]];
    return r;
  };
  const end = (r: number, j: number) => (r + 1 < row[j + 1] ? start[r + 1] : nx);
  for (let j = 0; j < nz; j++) for (let r = row[j]; r < row[j + 1]; r++) (up[r] = r), (size[r] = end(r, j) - start[r]);
  for (let j = 1; j < nz; j++) {
    let p = row[j - 1];
    for (let r = row[j]; r < row[j + 1]; r++) {
      const s = start[r], e = end(r, j), v = a[j * nx + s];
      while (p > row[j - 1] && start[p] > s) p--;
      while (p < row[j] && start[p] < e) {
        if (end(p, j - 1) > s && a[(j - 1) * nx + start[p]] === v) {
          const x = root(p), y = root(r);
          if (x !== y) (up[y] = x), (size[x] += size[y]);
        }
        p++;
      }
      p = Math.max(row[j - 1], p - 1);
    }
  }
  let gone = 0;
  for (let j = 0; j < nz; j++) for (let r = row[j]; r < row[j + 1]; r++) {
    const o = root(r);
    if (size[o] >= least) continue;
    const s = start[r], e = end(r, j), k = j * nx;
    // (the neighbour on the row that belongs to a patch big enough, else the row above)
    let v = -1;
    if (r > row[j] && size[root(r - 1)] >= least) v = a[k + s - 1];
    else if (r + 1 < row[j + 1] && size[root(r + 1)] >= least) v = a[k + e];
    else if (j > 0) v = a[k - nx + s];
    if (v < 0) continue;
    a.fill(v, k + s, k + e);
    if (up[r] === r) gone++;
  }
  return gone;
}

/**
 * Every border of a raster of kinds. Cells of kind `none` count as one kind like any other; borders that lie on the
 * raster's own edge are not returned. `share`: for a border between two kinds, how much of each cell lies on one side
 * of it (0 … 255), if that is known: the border is then laid where that is one half, to a few centimetres.
 */
export function trace(a: Uint8Array, nx: number, nz: number, share: (left: number, right: number) => Uint8Array | null = () => null): Arc[] {
  const W = nx + 1;
  const cell = (i: number, j: number) => (i < 0 || j < 0 || i >= nx || j >= nz ? 255 : a[j * nx + i]);
  // cracks leaving a corner: 0 right, 1 down, 2 left, 3 up
  const open = (i: number, j: number, d: number) => {
    if (d === 0) return i < nx && cell(i, j - 1) !== cell(i, j);
    if (d === 1) return j < nz && cell(i - 1, j) !== cell(i, j);
    if (d === 2) return i > 0 && cell(i - 1, j - 1) !== cell(i - 1, j);
    return j > 0 && cell(i - 1, j - 1) !== cell(i, j - 1);
  };
  const seen = new Uint8Array(W * (nz + 1)); // bit 0: the crack to the right, bit 1: the one down
  const mark = (i: number, j: number, d: number) => {
    const k = d === 0 ? j * W + i : d === 1 ? j * W + i : d === 2 ? j * W + i - 1 : (j - 1) * W + i, b = d & 1 ? 2 : 1;
    if (seen[k] & b) return false;
    seen[k] |= b;
    return true;
  };
  const was = (i: number, j: number, d: number) => {
    const k = d === 0 || d === 1 ? j * W + i : d === 2 ? j * W + i - 1 : (j - 1) * W + i;
    return (seen[k] & (d & 1 ? 2 : 1)) !== 0;
  };
  const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];
  const sides = (i: number, j: number, d: number): [number, number] =>
    d === 0 ? [cell(i, j - 1), cell(i, j)] : d === 1 ? [cell(i, j), cell(i - 1, j)] : d === 2 ? [cell(i - 1, j), cell(i - 1, j - 1)] : [cell(i - 1, j - 1), cell(i, j - 1)];
  const degree = (i: number, j: number) => (open(i, j, 0) ? 1 : 0) + (open(i, j, 1) ? 1 : 0) + (open(i, j, 2) ? 1 : 0) + (open(i, j, 3) ? 1 : 0);

  interface Raw {
    left: number;
    right: number;
    pts: number[];
    from: number;
    to: number;
  }
  const raws: Raw[] = [];
  const walk = (i: number, j: number, d: number, loop: boolean) => {
    const [left, right] = sides(i, j, d), from = j * W + i, pts: number[] = [];
    if (!loop) pts.push(i, j);
    let x = i, z = j, way = d;
    for (;;) {
      mark(x, z, way);
      pts.push(x + DX[way] / 2, z + DZ[way] / 2);
      x += DX[way];
      z += DZ[way];
      if (loop ? x === i && z === j : degree(x, z) !== 2) break;
      const back = (way + 2) & 3;
      for (let e = 0; e < 4; e++) if (e !== back && open(x, z, e)) {
        way = e;
        break;
      }
    }
    if (!loop) pts.push(x, z);
    raws.push({ left, right, pts, from: loop ? -1 : from, to: loop ? -1 : z * W + x });
  };
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const deg = degree(i, j);
    if (deg < 3) continue;
    for (let d = 0; d < 4; d++) if (open(i, j, d) && !was(i, j, d)) walk(i, j, d, false);
  }
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) for (let d = 0; d < 2; d++) if (open(i, j, d) && !was(i, j, d)) walk(i, j, d, true);

  // ---- one net: points move towards the middle of their neighbours and back (Taubin), a node along the two of its
  // arcs that run on into each other
  const nodes = new Map<number, { arc: number; end: 0 | 1 }[]>();
  raws.forEach((r, n) => {
    if (r.from < 0) return;
    for (const [k, end] of [[r.from, 0], [r.to, 1]] as const) (nodes.get(k) ?? nodes.set(k, []).get(k)!).push({ arc: n, end });
  });
  const arcs: Arc[] = raws.map((r) => ({ left: r.left, right: r.right, pts: Float64Array.from(r.pts), closed: r.from < 0 }));
  const straight: { a: number; ia: number; b: number; ib: number; all: { arc: number; i: number }[] }[] = [];
  for (const list of nodes.values()) {
    const all = list.map(({ arc, end }) => ({ arc, i: end ? arcs[arc].pts.length - 2 : 0 }));
    const dir = list.map(({ arc, end }) => {
      const p = arcs[arc].pts, m = p.length / 2, k = Math.min(m - 1, 7), at = end ? m - 1 - k : k, o = end ? m - 1 : 0;
      const x = p[2 * at] - p[2 * o], z = p[2 * at + 1] - p[2 * o + 1], l = Math.hypot(x, z) || 1;
      return [x / l, z / l];
    });
    let best = -0.55, pair: [number, number] | null = null;
    const edge = list.some(({ arc }) => arcs[arc].left === 255 || arcs[arc].right === 255);
    if (!edge) for (let p = 0; p < list.length; p++) for (let q = p + 1; q < list.length; q++) {
      const c = dir[p][0] * dir[q][0] + dir[p][1] * dir[q][1];
      if (c < best) (best = c), (pair = [p, q]);
    }
    if (!pair) continue;
    const near = (k: number) => {
      const { arc, end } = list[k];
      return { arc, i: end ? arcs[arc].pts.length - 4 : 2 };
    };
    const s = near(pair[0]), t = near(pair[1]);
    straight.push({ a: s.arc, ia: s.i, b: t.arc, ib: t.i, all });
  }
  const old = arcs.map((r) => new Float64Array(r.pts.length));
  const step = (w: number) => {
    arcs.forEach((r, n) => old[n].set(r.pts));
    arcs.forEach((r, n) => {
      const p = r.pts, o = old[n], m = p.length;
      if (r.closed) for (let i = 0; i < m; i += 2) {
        const b = i === 0 ? m - 2 : i - 2, c = i === m - 2 ? 0 : i + 2;
        p[i] = o[i] + w * ((o[b] + o[c]) / 2 - o[i]);
        p[i + 1] = o[i + 1] + w * ((o[b + 1] + o[c + 1]) / 2 - o[i + 1]);
      } else for (let i = 2; i < m - 2; i += 2) {
        p[i] = o[i] + w * ((o[i - 2] + o[i + 2]) / 2 - o[i]);
        p[i + 1] = o[i + 1] + w * ((o[i - 1] + o[i + 3]) / 2 - o[i + 1]);
      }
    });
    for (const s of straight) {
      const A = old[s.a], B = old[s.b], me = old[s.all[0].arc], k = s.all[0].i;
      const x = me[k] + w * ((A[s.ia] + B[s.ib]) / 2 - me[k]), z = me[k + 1] + w * ((A[s.ia + 1] + B[s.ib + 1]) / 2 - me[k + 1]);
      for (const { arc, i } of s.all) (arcs[arc].pts[i] = x), (arcs[arc].pts[i + 1] = z);
    }
  };
  for (let k = 0; k < 34; k++) step(0.62), step(-0.645);
  for (let k = 0; k < 2; k++) step(0.5);
  // ---- onto the place within the cell where the border runs
  const field = arcs.map((r) => (r.left === 255 || r.right === 255 ? null : share(r.left, r.right)));
  const at = (f: Uint8Array, x: number, z: number) => {
    const u = Math.min(nx - 1.001, Math.max(0, x - 0.5)), v = Math.min(nz - 1.001, Math.max(0, z - 0.5)), i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, k = j * nx + i;
    return (f[k] * (1 - s) + f[k + 1] * s) * (1 - t) + (f[k + nx] * (1 - s) + f[k + nx + 1] * s) * t - 127.5;
  };
  /** how far along (ux, uz) from a point the border runs, at most `REACH` cells off */
  const REACH = 0.9, off = (f: Uint8Array, x: number, z: number, ux: number, uz: number) => {
    const v = at(f, x, z);
    for (let d = 0.15; d <= REACH + 1e-6; d += 0.15) for (const q of [d, -d]) {
      const w = at(f, x + ux * q, z + uz * q);
      if (v > 0 === w > 0) continue;
      // (between this step and the one before)
      const back = q - Math.sign(q) * 0.15, u = at(f, x + ux * back, z + uz * back);
      return u === w ? q : back + ((q - back) * u) / (u - w);
    }
    return 0;
  };
  const lay = () => {
    arcs.forEach((r, n) => old[n].set(r.pts));
    arcs.forEach((r, n) => {
      const f = field[n], p = r.pts, o = old[n], m = p.length;
      if (!f) return;
      for (let i = r.closed ? 0 : 2; i < (r.closed ? m : m - 2); i += 2) {
        const b = i === 0 ? m - 2 : i - 2, c = i === m - 2 ? 0 : i + 2, tx = o[c] - o[b], tz = o[c + 1] - o[b + 1], l = Math.hypot(tx, tz);
        if (l < 1e-6) continue;
        const d = off(f, o[i], o[i + 1], -tz / l, tx / l);
        (p[i] = o[i] - (tz / l) * d), (p[i + 1] = o[i + 1] + (tx / l) * d);
      }
    });
    // (a node moves with the line that runs through it)
    for (const s of straight) {
      const f = field[s.a] ?? field[s.b], A = old[s.a], B = old[s.b], me = old[s.all[0].arc], k = s.all[0].i, tx = B[s.ib] - A[s.ia], tz = B[s.ib + 1] - A[s.ia + 1], l = Math.hypot(tx, tz);
      if (!f || l < 1e-6) continue;
      const d = off(f, me[k], me[k + 1], -tz / l, tx / l);
      for (const { arc, i } of s.all) (arcs[arc].pts[i] = me[k] - (tz / l) * d), (arcs[arc].pts[i + 1] = me[k + 1] + (tx / l) * d);
    }
  };
  if (field.some(Boolean)) for (let k = 0; k < 3; k++) lay(), step(0.5), step(0.5), k === 2 && lay();
  return arcs.filter((r) => r.left !== 255 && r.right !== 255);
}

/** Douglas–Peucker with fixed ends (a closed arc keeps the two points farthest apart). */
export function thin(r: Arc, tolerance: number): Arc {
  const p = r.pts, n = p.length / 2;
  if (n < 3) return r;
  const on = new Uint8Array(n + 1), stack: [number, number][] = [];
  const at = (i: number) => (i === n ? 0 : i);
  if (r.closed) {
    let far = 0, b = -1;
    for (let i = 0; i < n; i++) {
      const d = (p[2 * i] - p[0]) ** 2 + (p[2 * i + 1] - p[1]) ** 2;
      if (d > b) (b = d), (far = i);
    }
    on[0] = on[far] = 1;
    stack.push([0, far], [far, n]);
  } else {
    on[0] = on[n - 1] = 1;
    stack.push([0, n - 1]);
  }
  const t2 = tolerance * tolerance;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    if (b - a < 2) continue;
    const ax = p[2 * a], az = p[2 * a + 1], dx = p[2 * at(b)] - ax, dz = p[2 * at(b) + 1] - az, l2 = dx * dx + dz * dz;
    let worst = t2, m = -1;
    for (let i = a + 1; i < b; i++) {
      const px = p[2 * i] - ax, pz = p[2 * i + 1] - az, t = l2 > 0 ? Math.min(1, Math.max(0, (px * dx + pz * dz) / l2)) : 0;
      const d = (px - t * dx) ** 2 + (pz - t * dz) ** 2;
      if (d > worst) (worst = d), (m = i);
    }
    if (m >= 0) (on[m] = 1), stack.push([a, m], [m, b]);
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (on[i]) out.push(p[2 * i], p[2 * i + 1]);
  return { ...r, pts: Float64Array.from(out) };
}

/** Cuts a polyline (x, z in metres) at every line x = k·side and z = k·side: pieces with the square they lie in. */
export function cut(pts: ArrayLike<number>, side: number, x0: number, z0: number, closed = false) {
  const out: { i: number; j: number; pts: number[] }[] = [];
  const n = pts.length / 2, last = closed ? n : n - 1;
  let piece: number[] = [], pi = NaN, pj = NaN;
  const flush = () => {
    if (piece.length >= 4) out.push({ i: pi, j: pj, pts: piece });
    piece = [];
  };
  for (let k = 0; k < last; k++) {
    const m = (k + 1) % n, ax = pts[2 * k], az = pts[2 * k + 1], bx = pts[2 * m], bz = pts[2 * m + 1];
    // the shares of the way at which the segment meets a line
    const ts = [0, 1];
    for (const [a, b, o] of [[ax, bx, x0], [az, bz, z0]]) {
      if (a === b) continue;
      const lo = Math.min(a, b), hi = Math.max(a, b);
      for (let q = Math.floor((lo - o) / side) + 1; o + q * side < hi; q++) {
        const t = (o + q * side - a) / (b - a);
        if (t > 1e-9 && t < 1 - 1e-9) ts.push(t);
      }
    }
    ts.sort((a, b) => a - b);
    for (let q = 0; q + 1 < ts.length; q++) {
      const s = ts[q], t = ts[q + 1];
      if (t - s < 1e-9) continue;
      const sx = ax + (bx - ax) * s, sz = az + (bz - az) * s, tx = ax + (bx - ax) * t, tz = az + (bz - az) * t;
      const i = Math.floor(((sx + tx) / 2 - x0) / side), j = Math.floor(((sz + tz) / 2 - z0) / side);
      if (i !== pi || j !== pj) flush(), (pi = i), (pj = j), piece.push(sx, sz);
      piece.push(tx, tz);
    }
  }
  flush();
  // (a closed arc that begins inside a square: its last piece runs on into its first)
  if (closed && out.length > 1) {
    const a = out[0], b = out[out.length - 1];
    if (a.i === b.i && a.j === b.j) (a.pts = [...b.pts, ...a.pts.slice(2)]), out.pop();
  }
  return out;
}
