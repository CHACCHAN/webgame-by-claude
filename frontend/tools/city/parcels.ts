// The ground round the buildings: whose it is, and what it is covered with. No open data has the parcels' borders, so
// they are drawn as they mostly run: what lies straight before a front, down to the street, belongs to that building,
// the gap between two buildings is halved, and what is far from any is a car park or a yard of its own. Each parcel
// has one surface, chosen by what the building is for; two neighbours with the same one run into each other.
import { Grid, area } from './raster';
import type { RawBuilding, Ring } from './plateau';

/** the surfaces of a parcel, as kinds of ground (`src/game/city/format.ts` `KIND`) */
export const PLOT = { concrete: 3, tarred: 11, tiled: 13, earth: 14 } as const;

export interface Plot {
  ring: Ring;
  /** its surface (`PLOT`) … */
  kind: number;
  /** … and how far from the building it goes (m) */
  reach: number;
}

/** shares of the surfaces: concrete, asphalt, tiles, earth and gravel */
type Shares = readonly [number, number, number, number];
const HOME: Shares = [0.46, 0.1, 0.17, 0.27], FLATS: Shares = [0.36, 0.26, 0.32, 0.06], SHOP: Shares = [0.42, 0.14, 0.42, 0.02], TOWER: Shares = [0.03, 0.12, 0.85, 0], PUBLIC: Shares = [0.18, 0.56, 0.22, 0.04], WORKS: Shares = [0.42, 0.56, 0, 0.02], OTHER: Shares = [0.46, 0.34, 0.06, 0.14];
/** a building's parcel by its use (PLATEAU's list of uses), size and height */
export function plotOf(b: Pick<RawBuilding, 'id' | 'ring' | 'usage' | 'base' | 'top'>): Plot {
  const size = Math.abs(area(b.ring)), tall = b.top - b.base, u = b.usage;
  const big = tall > 30 || size > 1500;
  let s = OTHER;
  if (u === 411) s = HOME;
  else if (u === 412 || u === 414) s = big ? TOWER : FLATS;
  else if (u >= 401 && u <= 404) s = big ? TOWER : SHOP;
  else if (u === 413 || u === 415) s = SHOP;
  else if (u === 421 || u === 422) s = PUBLIC;
  else if (u >= 431 && u <= 453) s = WORKS;
  let r = (parseInt(b.id.slice(0, 8), 16) || 0) / 2 ** 32, k = 0;
  while (k < 3 && r >= s[k]) r -= s[k++];
  return { ring: b.ring, kind: [PLOT.concrete, PLOT.tarred, PLOT.tiled, PLOT.earth][k], reach: big ? 26 : size > 400 ? 13 : 7 };
}

/** how far a parcel may lie before its front (m) */
const FRONT = 14;
/** what lies beyond the buildings' reach is a place of its own only if it goes on for this much (m) */
const DEEP = 9;

/**
 * Covers the cells of kind `lot` of a window: its corner is (x0, z0), its cells `cell` metres wide, its kinds in `g`.
 * `street(kind)`: whether that kind is a street or its pavement. Cells no building claims become `open`.
 */
export function plots(g: Uint8Array, w: number, h: number, x0: number, z0: number, cell: number, list: Plot[], lot: number, street: (kind: number) => boolean, open: number) {
  const N = w * h, own = new Int32Array(N).fill(-1), built = new Uint8Array(N);
  list.forEach((p, n) => {
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (let i = 0; i < p.ring.length; i += 2) (a = Math.min(a, p.ring[i])), (b = Math.max(b, p.ring[i])), (c = Math.min(c, p.ring[i + 1])), (d = Math.max(d, p.ring[i + 1]));
    const i0 = Math.max(0, Math.floor((a - x0) / cell)), i1 = Math.min(w - 1, Math.floor((b - x0) / cell)), j0 = Math.max(0, Math.floor((c - z0) / cell)), j1 = Math.min(h - 1, Math.floor((d - z0) / cell));
    if (i1 < i0 || j1 < j0) return;
    const q = new Grid(x0 + i0 * cell, z0 + j0 * cell, cell, i1 - i0 + 1, j1 - j0 + 1);
    q.fill(p.ring);
    for (let j = 0; j < q.nz; j++) for (let i = 0; i < q.nx; i++) if (q.data[j * q.nx + i] >= 128) {
      const k = (j0 + j) * w + i0 + i;
      if (g[k] === lot) (own[k] = n), (built[k] = 1);
    }
  });
  // ---- straight out from every front that has a street before it
  const far = new Float32Array(N).fill(Infinity), way: number[] = [];
  list.forEach((p, n) => {
    const r = p.ring, m = r.length / 2, s = area(r) > 0 ? 1 : -1;
    for (let k = 0; k < m; k++) {
      const q = (k + 1) % m, ax = r[2 * k], az = r[2 * k + 1], ex = r[2 * q] - ax, ez = r[2 * q + 1] - az, L = Math.hypot(ex, ez);
      if (L < 1.5) continue;
      const nx = (ez / L) * s, nz = (-ex / L) * s, count = Math.ceil(L / (cell * 0.6));
      for (let i = 0; i < count; i++) {
        const px = ax + (ex * (i + 0.5)) / count, pz = az + (ez * (i + 0.5)) / count;
        way.length = 0;
        let met = false;
        for (let t = cell * 0.6; t < FRONT; t += cell * 0.6) {
          const u = Math.floor((px + nx * t - x0) / cell), v = Math.floor((pz + nz * t - z0) / cell);
          if (u < 0 || v < 0 || u >= w || v >= h) break;
          const c = v * w + u;
          if (g[c] !== lot) {
            met = street(g[c]);
            break;
          }
          if (built[c]) {
            // (its own wall, met by a cell's width at the start)
            if (own[c] === n && t < cell * 2) continue;
            break;
          }
          way.push(c, t);
        }
        if (met) for (let j = 0; j < way.length; j += 2) if (way[j + 1] < far[way[j]]) (far[way[j]] = way[j + 1]), (own[way[j]] = n);
      }
    }
  });
  // ---- the rest from the nearest parcel, over open ground only (distances in fifths of a cell: 5 across, 7 aslant)
  const dist = new Uint16Array(N).fill(65535), ring: number[][] = Array.from({ length: 8 }, () => []);
  for (let k = 0; k < N; k++) if (own[k] >= 0) (dist[k] = 0), ring[0].push(k);
  const most = (list.reduce((a, p) => Math.max(a, p.reach), 0) + DEEP) * (5 / cell);
  for (let d = 0, idle = 0; idle < 8 && d <= most; d++) {
    const now = ring[d & 7];
    if (!now.length) {
      idle++;
      continue;
    }
    idle = 0;
    ring[d & 7] = [];
    for (const k of now) {
      if (dist[k] !== d) continue;
      const i = k % w, j = (k - i) / w;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        if ((!a && !b) || i + a < 0 || j + b < 0 || i + a >= w || j + b >= h) continue;
        const o = k + b * w + a, e = d + (a && b ? 7 : 5);
        if (g[o] !== lot || dist[o] <= e) continue;
        (dist[o] = e), (own[o] = own[k]), ring[e & 7].push(o);
      }
    }
  }
  // ---- beyond the buildings' reach: a car park, unless it is only the strip left between two of them
  const past = (k: number) => (own[k] < 0 ? Infinity : dist[k] * (cell / 5) - list[own[k]].reach), seen = new Uint8Array(N), patch: number[] = [];
  for (let s = 0; s < N; s++) {
    if (g[s] !== lot || seen[s] || past(s) <= 0) continue;
    let deep = 0;
    patch.length = 0;
    patch.push(s);
    seen[s] = 1;
    for (let q = 0; q < patch.length; q++) {
      const k = patch[q], i = k % w;
      deep = Math.max(deep, past(k));
      for (const o of [i > 0 ? k - 1 : -1, i + 1 < w ? k + 1 : -1, k - w, k + w]) {
        if (o < 0 || o >= N || seen[o] || g[o] !== lot || past(o) <= 0) continue;
        seen[o] = 1;
        patch.push(o);
      }
    }
    if (deep > DEEP) for (const k of patch) own[k] = -1;
  }
  for (let k = 0; k < N; k++) if (g[k] === lot) g[k] = own[k] < 0 ? open : list[own[k]].kind;
}
