// The islands the expressway's columns stand on. Where the survey knows a street by its outline only (LOD1) its two
// carriageways are one plane of asphalt, though the viaduct over them needs a place for its columns: between two ways that
// run opposite, on either side of the expressway's line, what their lanes leave free is a kerbed median, broken off before
// every street that crosses there. `ground.ts` asks for it at its end.
import { AREA } from './area';
import { samples, type Edge } from './network';
import { Grid } from './raster';

const CELL = 0.5;
/** a lane's width in such a street, what lies between the outermost and the median's kerb (m) */
const LANE = 3.1, BESIDE = 0.65;
/** a median is at least and at most this wide, and as long at least (m); its sides swing out no faster than one in this */
const NARROW = 1.3, BROAD = 9, SHORT = 16, SWING = 9;
/** what it keeps from the edge of a street that crosses (m) */
const CLEAR = 7;

interface Spot { x: number; z: number; dx: number; dz: number; e: Edge }

/** the expressway's ways above the ground, each run on into the next, as places every metre */
function rows(edges: readonly Edge[]): Spot[][] {
  const list = edges.filter((e) => e.cls === 'motorway' && !e.link && e.level > 0), from = new Map<number, Edge[]>(), next = new Map<Edge, Edge>(), prev = new Set<Edge>();
  for (const e of list) (from.get(e.a) ?? from.set(e.a, []).get(e.a)!).push(e);
  const way = (e: Edge, end: boolean) => {
    const l = e.line, i = end ? l.length - 4 : 0, x = l[i + 2] - l[i], z = l[i + 3] - l[i + 1], n = Math.hypot(x, z) || 1;
    return [x / n, z / n];
  };
  for (const e of list) {
    const [x, z] = way(e, true), on = (from.get(e.b) ?? []).map((o) => ({ o, d: way(o, false)[0] * x + way(o, false)[1] * z })).filter((o) => o.d > 0.8 && !prev.has(o.o)).sort((p, q) => q.d - p.d || p.o.id - q.o.id)[0];
    if (on) next.set(e, on.o), prev.add(on.o);
  }
  const done = new Set<Edge>(), out: Spot[][] = [];
  for (const first of [...list.filter((e) => !prev.has(e)), ...list]) {
    const row: Spot[] = [];
    for (let e: Edge | undefined = first; e && !done.has(e); e = next.get(e)) done.add(e), row.push(...samples(e.line, 1).slice(row.length ? 1 : 0).map((p) => ({ ...p, e: e! })));
    if (row.length) out.push(row);
  }
  return out;
}

/** the outlines of the medians: closed rings of x, z (m) */
export function medians(edges: readonly Edge[], isRoad: (x: number, z: number) => boolean): number[][] {
  const S = 32, cells = new Map<number, Spot[]>(), fast = new Map<number, Spot[]>(), key = (x: number, z: number) => Math.floor(z / S) * 4096 + Math.floor(x / S);
  const put = (m: Map<number, Spot[]>, s: Spot) => (m.get(key(s.x, s.z)) ?? m.set(key(s.x, s.z), []).get(key(s.x, s.z))!).push(s);
  for (const e of edges) if (e.level === 0 && e.cls !== 'walk' && e.cls !== 'motorway') for (const p of samples(e.line, 3)) put(cells, { ...p, e });
  for (const e of edges) if (e.cls === 'motorway' && !e.link && e.level > 0) for (const p of samples(e.line, 3)) put(fast, { ...p, e });
  const round = function* (m: Map<number, Spot[]>, x: number, z: number) {
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) yield* m.get(key(x + a * S, z + b * S)) ?? [];
  };
  const out: number[][] = [], half = (e: Edge) => (Math.max(1, e.fwd + e.back) * LANE) / 2 + BESIDE;
  for (const row of rows(edges)) {
    // ---- the room between the two carriageways at each metre: off to the right of the expressway's line
    const free = row.map((p): [number, number] | null => {
      let L: { off: number; q: Spot } | null = null, R: { off: number; q: Spot } | null = null, mid = 0, far = 14;
      const across: { al: number; off: number; w: number }[] = [];
      for (const q of round(cells, p.x, p.z)) {
        const rx = q.x - p.x, rz = q.z - p.z, al = rx * p.dx + rz * p.dz, off = rx * -p.dz + rz * p.dx, c = q.dx * p.dx + q.dz * p.dz;
        if (Math.abs(c) < 0.9) {
          if (Math.abs(al) < 24 && Math.abs(off) < 22) across.push({ al, off, w: half(q.e) });
          continue;
        }
        if (Math.abs(al) > 2.2 || Math.abs(off) > 24) continue;
        if (off > 0 ? !R || off < R.off : !L || off > L.off) off > 0 ? (R = { off, q }) : (L = { off, q });
      }
      if (!L || !R) return null;
      const l = L as { off: number; q: Spot }, r = R as { off: number; q: Spot }, way = (q: Spot) => Math.sign(q.dx * p.dx + q.dz * p.dz);
      if (!l.q.e.oneway || !r.q.e.oneway || way(l.q) === way(r.q)) return null;
      for (const q of round(fast, p.x, p.z)) {
        const rx = q.x - p.x, rz = q.z - p.z, off = rx * -p.dz + rz * p.dx;
        if (Math.abs(rx * p.dx + rz * p.dz) < 2.2 && q.dx * p.dx + q.dz * p.dz < -0.9 && Math.abs(off) < far) (far = Math.abs(off)), (mid = off / 2);
      }
      const a = l.off + half(l.q.e), b = r.off - half(r.q.e), m = Math.min(b, Math.max(a, mid));
      if (b - a < NARROW || across.some((q) => Math.abs(q.al) < q.w + CLEAR && q.off > a - 2 && q.off < b + 2)) return null;
      // (where the survey shows something else than asphalt between them it knows better)
      let road = 0, all = 0;
      for (let o = a; o <= b; o += 0.5) all++, (road += isRoad(p.x - p.dz * o, p.z + p.dx * o) ? 1 : 0);
      return road < 0.7 * all ? null : [Math.max(a, m - BROAD / 2 - Math.max(0, m + BROAD / 2 - b)), Math.min(b, m + BROAD / 2 + Math.max(0, a - m + BROAD / 2))];
    });
    // ---- runs of it, their sides without jumps, round at both ends
    for (let i = 0; i < row.length; i++) {
      if (!free[i]) continue;
      let e = i;
      while (e + 1 < row.length && free[e + 1]) e++;
      const n = e - i + 1, a = free.slice(i, e + 1).map((f) => f![0]), b = free.slice(i, e + 1).map((f) => f![1]);
      for (let k = 1; k < n; k++) (a[k] = Math.max(a[k], a[k - 1] - 1 / SWING)), (b[k] = Math.min(b[k], b[k - 1] + 1 / SWING));
      for (let k = n - 2; k >= 0; k--) (a[k] = Math.max(a[k], a[k + 1] - 1 / SWING)), (b[k] = Math.min(b[k], b[k + 1] + 1 / SWING));
      let k0 = 0;
      const flush = (k1: number) => {
        if (k1 - k0 >= SHORT) {
          const left: number[] = [], right: number[] = [], at = (k: number, t: number) => {
            const p = row[i + k], m = (a[k] + b[k]) / 2, h = ((b[k] - a[k]) / 2) * t;
            left.push(p.x - p.dz * (m - h), p.z + p.dx * (m - h)), right.push(p.x - p.dz * (m + h), p.z + p.dx * (m + h));
          };
          for (let k = k0; k <= k1; k++) {
            const w = Math.max(1, (b[k] - a[k]) / 2), d = Math.min(k - k0, k1 - k);
            at(k, d >= w ? 1 : Math.sqrt(1 - (1 - (d + 0.15) / (w + 0.15)) ** 2));
          }
          for (let k = right.length - 2; k >= 0; k -= 2) left.push(right[k], right[k + 1]);
          out.push(left);
        }
      };
      for (let k = 0; k <= n; k++) if (k === n || b[k] - a[k] < NARROW) flush(k - 1), (k0 = k + 1);
      i = e;
    }
  }
  return out;
}

/** lays them on the labels: `island` over `road`; `share` = how much of a cell is carriageway (0 … 255) */
export function layMedians(rings: readonly number[][], label: Uint8Array, share: Uint8Array, { road, island }: { road: number; island: number }): number {
  const nx = (AREA.x1 - AREA.x0) / CELL, nz = (AREA.z1 - AREA.z0) / CELL;
  let cells = 0;
  for (const ring of rings) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < ring.length; i += 2) (x0 = Math.min(x0, ring[i])), (x1 = Math.max(x1, ring[i])), (z0 = Math.min(z0, ring[i + 1])), (z1 = Math.max(z1, ring[i + 1]));
    const i0 = Math.max(0, Math.floor((x0 - AREA.x0) / CELL)), j0 = Math.max(0, Math.floor((z0 - AREA.z0) / CELL)), i1 = Math.min(nx - 1, Math.floor((x1 - AREA.x0) / CELL)), j1 = Math.min(nz - 1, Math.floor((z1 - AREA.z0) / CELL));
    if (i1 < i0 || j1 < j0) continue;
    const g = new Grid(AREA.x0 + i0 * CELL, AREA.z0 + j0 * CELL, CELL, i1 - i0 + 1, j1 - j0 + 1);
    g.fill(ring);
    for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
      const v = g.data[j * g.nx + i], k = (j0 + j) * nx + i0 + i;
      if (!v || label[k] !== road) continue;
      if (v >= 128) (label[k] = island), (share[k] = Math.min(127, 255 - v)), cells++;
      else share[k] = Math.max(128, 255 - v);
    }
  }
  return cells;
}
