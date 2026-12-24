// A street's edges as they are built: straight runs with a step where a lot is set back, not every bump of the survey's
// outline (a kerb drawn along those bumps weaves as no kerb does). The measured points of one side of a street are cut
// into the fewest runs that explain them, each a straight line in the plane.
import type { Edge } from './network';

/** a straight line in the plane: nx·x + nz·z = c, for the points `from` … `to` (both in it) */
export interface Run {
  from: number;
  to: number;
  nx: number;
  nz: number;
  c: number;
}

/**
 * The fewest straight runs along measured points: every point costs (distance / `tight`)² for its run, every run `price`.
 * `w` = 0: a point that says nothing (a side street's mouth). A run has at least `least` points.
 */
export function runs(x: ArrayLike<number>, z: ArrayLike<number>, w: ArrayLike<number>, tight: ArrayLike<number>, price: number, least = 4, most = 160): Run[] {
  const n = x.length, ox = x[0], oz = z[0];
  const S = [0, 1, 2, 3, 4, 5].map(() => new Float64Array(n + 1)), [N, X, Z, XX, XZ, ZZ] = S;
  for (let i = 0; i < n; i++) {
    const a = x[i] - ox, b = z[i] - oz, k = w[i] / tight[i] ** 2;
    (N[i + 1] = N[i] + k), (X[i + 1] = X[i] + k * a), (Z[i + 1] = Z[i] + k * b), (XX[i + 1] = XX[i] + k * a * a), (XZ[i + 1] = XZ[i] + k * a * b), (ZZ[i + 1] = ZZ[i] + k * b * b);
  }
  const fit = (i: number, j: number): [number, number, number, number, number] | null => {
    const k = N[j] - N[i];
    if (k <= 1e-9) return null;
    const mx = (X[j] - X[i]) / k, mz = (Z[j] - Z[i]) / k, a = XX[j] - XX[i] - k * mx * mx, b = XZ[j] - XZ[i] - k * mx * mz, c = ZZ[j] - ZZ[i] - k * mz * mz;
    const h = (a + c) / 2, r = Math.hypot((a - c) / 2, b);
    return [Math.max(0, h - r), mx, mz, a - (h - r), b];
  };
  const best = new Float64Array(n + 1).fill(Infinity), back = new Int32Array(n + 1);
  best[0] = 0;
  for (let j = 1; j <= n; j++) for (let i = Math.max(0, j - most); i <= j - Math.min(least, n); i++) {
    if (best[i] === Infinity) continue;
    const f = fit(i, j), v = best[i] + price + (f ? f[0] : 0);
    if (v < best[j]) (best[j] = v), (back[j] = i);
  }
  const out: Run[] = [];
  for (let j = n; j > 0; j = back[j]) {
    const i = back[j], f = fit(i, j);
    // the way it runs: the larger axis of the points' spread (a single point: as the street runs)
    let ux = x[j - 1] - x[i], uz = z[j - 1] - z[i], mx = (x[i] + x[j - 1]) / 2 - ox, mz = (z[i] + z[j - 1]) / 2 - oz;
    if (f) {
      (mx = f[1]), (mz = f[2]);
      // (an eigenvector of [[a, b], [b, c]] for the larger value: (a − small, b), or straight along z when that is nothing)
      if (Math.hypot(f[3], f[4]) > 1e-6) (ux = f[3]), (uz = f[4]);
      else if (N[j] - N[i] > 0) {
        const c = ZZ[j] - ZZ[i] - (N[j] - N[i]) * mz * mz;
        if (c > 1e-6) (ux = 0), (uz = 1);
      }
    }
    const l = Math.hypot(ux, uz) || 1, nx = -uz / l, nz = ux / l;
    out.push({ from: i, to: j - 1, nx, nz, c: nx * (mx + ox) + nz * (mz + oz) });
  }
  return out.reverse();
}

/** one stretch of a street: an edge, run against its own direction or not */
export interface Link {
  e: Edge;
  back: boolean;
}
/** Streets that run straight on through their junctions, as one: a kerb does not know where the map cuts its lines. */
export function chains(edges: Edge[]): Link[][] {
  const at = new Map<number, { e: Edge; end: 0 | 1; dx: number; dz: number }[]>();
  const away = (e: Edge, end: 0 | 1): [number, number] => {
    // (the way it leaves the junction, over its first eight metres)
    const p = e.line, n = p.length / 2;
    let i = end ? n - 1 : 0, run = 0;
    const x = p[2 * i], z = p[2 * i + 1];
    while (run < 8 && (end ? i > 0 : i < n - 1)) {
      const k = end ? i - 1 : i + 1;
      (run += Math.hypot(p[2 * k] - p[2 * i], p[2 * k + 1] - p[2 * i + 1])), (i = k);
    }
    const dx = p[2 * i] - x, dz = p[2 * i + 1] - z, l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  };
  for (const e of edges) for (const end of [0, 1] as const) {
    const [dx, dz] = away(e, end), k = end ? e.b : e.a;
    (at.get(k) ?? at.set(k, []).get(k)!).push({ e, end, dx, dz });
  }
  const next = new Map<string, { e: Edge; end: 0 | 1 }>(), key = (e: Edge, end: 0 | 1) => `${e.id}/${end}`;
  for (const l of at.values()) {
    const pairs: { a: number; b: number; v: number }[] = [];
    for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) {
      const cos = l[a].dx * l[b].dx + l[a].dz * l[b].dz;
      if (cos > -0.9 || l[a].e === l[b].e || (l[a].e.cls === 'walk') !== (l[b].e.cls === 'walk')) continue;
      pairs.push({ a, b, v: cos - (l[a].e.name && l[a].e.name === l[b].e.name ? 0.3 : 0) - (l[a].e.cls === l[b].e.cls ? 0.1 : 0) });
    }
    const used = new Set<number>();
    for (const { a, b } of pairs.sort((p, q) => p.v - q.v)) {
      if (used.has(a) || used.has(b)) continue;
      used.add(a), used.add(b), next.set(key(l[a].e, l[a].end), l[b]), next.set(key(l[b].e, l[b].end), l[a]);
    }
  }
  const seen = new Set<number>(), out: Link[][] = [];
  for (const e of edges) {
    if (seen.has(e.id)) continue;
    // back to where it begins, then on to its end
    let first: Link = { e, back: false };
    for (const been = new Set([e.id]); ; ) {
      const p = next.get(key(first.e, first.back ? 1 : 0));
      if (!p || been.has(p.e.id) || seen.has(p.e.id)) break;
      been.add(p.e.id), (first = { e: p.e, back: p.end === 0 });
    }
    const list: Link[] = [];
    for (let l: Link | null = first; l; ) {
      list.push(l), seen.add(l.e.id);
      const q = next.get(key(l.e, l.back ? 0 : 1));
      l = q && !seen.has(q.e.id) ? { e: q.e, back: q.end === 1 } : null;
    }
    out.push(list);
  }
  return out;
}
