// Least squares over the heights of a whole street network, solved exactly: a sparse Cholesky factor, its unknowns
// ordered by cutting the map in halves (what lies on a cut goes last), so that a street's hundreds of heights cost next
// to nothing and only the cuts fill up. The places of the numbers are worked out once; weights may change between
// solutions, which is how bounds are switched on and off.

/** demands: Σ c · h = b, with weight w; up to four heights each */
export class Rows {
  readonly n: number[] = [];
  readonly c: number[] = [];
  readonly b: number[] = [];
  readonly w: number[] = [];
  put(n: number[], c: number[], b: number, w: number) {
    for (let k = 0; k < 4; k++) this.n.push(n[k] ?? -1), this.c.push(c[k] ?? 0);
    this.b.push(b), this.w.push(w);
  }
}

/** a height nothing asks for stays where it was (this weight) */
const EPS = 1e-6;

export class System {
  private readonly N: number;
  /** old number of each new one, and back */
  private readonly order: Int32Array;
  private readonly place: Int32Array;
  /** the upper half column by column, in the new numbers; where each demand's products go */
  private readonly cp: Int32Array;
  private readonly ci: Int32Array;
  private readonly slot: Int32Array;
  private readonly parent: Int32Array;
  private readonly lp: Int32Array;

  /** `x`, `z`: where each height is on the map */
  constructor(private readonly rows: Rows[], x: ArrayLike<number>, z: ArrayLike<number>) {
    const N = (this.N = x.length);
    // who meets whom
    let pairs = 0;
    const each = (f: (i: number, j: number) => void) => {
      for (const r of rows) for (let q = 0; q < r.b.length; q++) for (let a = 4 * q; a < 4 * q + 4; a++) for (let b = 4 * q; b < 4 * q + 4; b++) if (r.n[a] >= 0 && r.n[b] >= 0 && r.n[a] !== r.n[b]) f(r.n[a], r.n[b]);
    };
    const deg = new Int32Array(N + 1);
    each((i) => (deg[i + 1]++, pairs++));
    for (let i = 0; i < N; i++) deg[i + 1] += deg[i];
    const adj = new Int32Array(pairs), fill = deg.slice(0, N);
    each((i, j) => (adj[fill[i]++] = j));
    // ---- the order
    const list = new Int32Array(N), order = (this.order = new Int32Array(N)), side = new Uint8Array(N), stack: [number, number, number][] = [[0, N, N]];
    for (let i = 0; i < N; i++) list[i] = i;
    while (stack.length) {
      // the heights list[a … b) take the places … end
      const [a, b, end] = stack.pop()!;
      if (b - a <= 48) {
        const part = list.subarray(a, b).slice().sort();
        for (let k = 0; k < part.length; k++) order[end - part.length + k] = part[k];
        continue;
      }
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let k = a; k < b; k++) (x0 = Math.min(x0, x[list[k]])), (x1 = Math.max(x1, x[list[k]])), (z0 = Math.min(z0, z[list[k]])), (z1 = Math.max(z1, z[list[k]]));
      const v = x1 - x0 > z1 - z0 ? x : z, some: number[] = [];
      for (let k = 0; k < 301; k++) some.push(v[list[a + Math.floor(((b - a) * k) / 301)]]);
      const cut = some.sort((p, q) => p - q)[150];
      let m = a, c = 0;
      // left, right, and those on the left that meet someone on the right
      for (let k = a; k < b; k++) side[list[k]] = v[list[k]] < cut ? 1 : 2;
      const left: number[] = [], right: number[] = [], on: number[] = [];
      for (let k = a; k < b; k++) {
        const i = list[k];
        if (side[i] === 2) right.push(i);
        else {
          let meets = false;
          for (let e = deg[i]; e < deg[i + 1] && !meets; e++) meets = side[adj[e]] === 2;
          (meets ? on : left).push(i);
        }
      }
      for (let k = a; k < b; k++) side[list[k]] = 0;
      if (!left.length || !right.length) {
        const part = list.subarray(a, b).slice().sort();
        for (let k = 0; k < part.length; k++) order[end - part.length + k] = part[k];
        continue;
      }
      on.sort((p, q) => p - q);
      for (const i of on) order[end - on.length + c++] = i;
      for (const i of left) list[m++] = i;
      for (const i of right) list[m++] = i;
      stack.push([a, a + left.length, end - on.length - right.length], [a + left.length, m, end - on.length]);
    }
    const place = (this.place = new Int32Array(N));
    for (let k = 0; k < N; k++) place[order[k]] = k;
    // ---- the upper half by columns
    const top = new Int32Array(N + 1);
    each((i, j) => place[i] < place[j] && top[place[j] + 1]++);
    for (let k = 0; k < N; k++) top[k + 1] += top[k] + 1; // (and the diagonal, last)
    const raw = new Int32Array(top[N]), put = top.slice(0, N);
    each((i, j) => place[i] < place[j] && (raw[put[place[j]]++] = place[i]));
    const cp = (this.cp = new Int32Array(N + 1)), ci = new Int32Array(top[N]);
    let n = 0;
    for (let k = 0; k < N; k++) {
      const col = raw.subarray(top[k], put[k]).sort();
      for (let e = 0; e < col.length; e++) if (!e || col[e] !== col[e - 1]) ci[n++] = col[e];
      ci[n++] = k;
      cp[k + 1] = n;
    }
    this.ci = ci.slice(0, n);
    const find = (i: number, j: number) => {
      let a = cp[j], b = cp[j + 1] - 1;
      while (a < b) {
        const m = (a + b) >> 1;
        if (ci[m] < i) a = m + 1;
        else b = m;
      }
      return a;
    };
    const total = rows.reduce((s, r) => s + r.b.length, 0), slot = (this.slot = new Int32Array(16 * total).fill(-1));
    let o = 0;
    for (const r of rows) for (let q = 0; q < r.b.length; q++, o += 16) for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
      const i = r.n[4 * q + a], j = r.n[4 * q + b];
      if (i >= 0 && j >= 0 && place[i] <= place[j]) slot[o + 4 * a + b] = find(place[i], place[j]);
    }
    // ---- the elimination tree, and how long each column of the factor gets
    const parent = (this.parent = new Int32Array(N).fill(-1)), old = new Int32Array(N).fill(-1), flag = new Int32Array(N).fill(-1), len = new Int32Array(N).fill(1);
    for (let k = 0; k < N; k++) for (let e = cp[k]; e < cp[k + 1]; e++) for (let i = ci[e]; i !== -1 && i < k; ) {
      const next = old[i];
      old[i] = k;
      if (next === -1) parent[i] = k;
      i = next;
    }
    for (let k = 0; k < N; k++) {
      flag[k] = k;
      for (let e = cp[k]; e < cp[k + 1]; e++) for (let i = ci[e]; flag[i] !== k; i = parent[i]) (flag[i] = k), len[i]++;
    }
    const lp = (this.lp = new Int32Array(N + 1));
    for (let k = 0; k < N; k++) lp[k + 1] = lp[k] + len[k];
  }

  /** numbers in the factor */
  get size() {
    return this.lp[this.N];
  }

  /** The heights `h` (start and result) with the least Σ weight (h − want)² + Σ w (Σ c h − b)². */
  solve(want: Float64Array, weight: Float64Array, h: Float64Array) {
    const { N, order, place, cp, ci, slot, parent, lp, rows } = this, a = new Float64Array(ci.length), y = new Float64Array(N);
    for (let k = 0; k < N; k++) {
      const i = order[k];
      a[cp[k + 1] - 1] = weight[i] + EPS;
      y[k] = weight[i] * want[i] + EPS * h[i];
    }
    let o = 0;
    for (const r of rows) for (let q = 0; q < r.b.length; q++, o += 16) {
      const w = r.w[q];
      if (!w) continue;
      for (let i = 0; i < 4; i++) {
        const n = r.n[4 * q + i], c = r.c[4 * q + i];
        if (n < 0) continue;
        y[place[n]] += w * c * r.b[q];
        for (let j = 0; j < 4; j++) if (slot[o + 4 * i + j] >= 0) a[slot[o + 4 * i + j]] += w * c * r.c[4 * q + j];
      }
    }
    // ---- row by row from the top
    const li = new Int32Array(lp[N]), lx = new Float64Array(lp[N]), end = lp.slice(0, N), x = new Float64Array(N), flag = new Int32Array(N).fill(-1), s = new Int32Array(N);
    for (let k = 0; k < N; k++) {
      let top = N;
      flag[k] = k;
      for (let e = cp[k]; e < cp[k + 1]; e++) {
        let len = 0, i = ci[e];
        x[i] = a[e];
        for (; flag[i] !== k; i = parent[i]) (s[len++] = i), (flag[i] = k);
        while (len > 0) s[--top] = s[--len];
      }
      let d = x[k];
      x[k] = 0;
      for (; top < N; top++) {
        const i = s[top], v = x[i] / lx[lp[i]];
        x[i] = 0;
        for (let p = lp[i] + 1, q = end[i]; p < q; p++) x[li[p]] -= lx[p] * v;
        d -= v * v;
        const p = end[i]++;
        (li[p] = k), (lx[p] = v);
      }
      if (!(d > 0)) throw new Error(`the heights have no single answer (${d} at ${order[k]})`);
      const p = end[k]++;
      (li[p] = k), (lx[p] = Math.sqrt(d));
    }
    for (let k = 0; k < N; k++) {
      const v = (y[k] /= lx[lp[k]]);
      for (let p = lp[k] + 1; p < lp[k + 1]; p++) y[li[p]] -= lx[p] * v;
    }
    for (let k = N - 1; k >= 0; k--) {
      let v = y[k];
      for (let p = lp[k] + 1; p < lp[k + 1]; p++) v -= lx[p] * y[li[p]];
      y[k] = v / lx[lp[k]];
    }
    for (let k = 0; k < N; k++) h[order[k]] = y[k];
  }
}
