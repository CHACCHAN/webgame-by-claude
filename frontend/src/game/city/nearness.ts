// What a place on the ground is near to, every 50 cm of a tile (in a worker; DOM-free, from the place alone): the kerb, a
// house's foot, the middle of a lane. The ground's material lays by it what depends on that: dirt along the kerb and at the
// walls, the tracks of the wheels and the oil between them, a street older than the next (`streetFloor.ts`; put together
// on the page by `NearnessMap.ts`).
import { KIND, PER, TILE, type Roads, type Sheet, type Street } from './format';
import { straightened } from './kerbLines';
import { agesAlong, piece } from './roadJobs';
import { lanesOf } from './traffic/paths';

/** cells along a tile's side; m a cell */
export const NEARNESS = 256, NEAR_CELL = TILE / NEARNESS;
/** m the four numbers reach: ± to the carriageway's edge (+ on it), to a house, to the middle of a lane; the last is the street's age (0 … 1) */
export const REACH = { edge: 3.2, house: 4, lane: 2.55 };

const STEP = 100 * NEAR_CELL, SIDE = TILE * 100;

/** a street's bounds (dm), made once */
const boxes = new WeakMap<Street, [number, number, number, number]>();
export const boxOf = (s: Street) => {
  let b = boxes.get(s);
  if (!b) {
    b = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < s.line.length; i += 2) (b[0] = Math.min(b[0], s.line[i])), (b[1] = Math.min(b[1], s.line[i + 1])), (b[2] = Math.max(b[2], s.line[i])), (b[3] = Math.max(b[3], s.line[i + 1]));
    boxes.set(s, b);
  }
  return b;
};

/** `d` (cm, one per cell) brought down to the distance from the line a → b (cm) within `most`; `tell`: the cells it is nearest to */
function near(d: Float32Array, most: number, ax: number, az: number, bx: number, bz: number, tell?: (q: number) => void) {
  // (a long line slanting through is taken in pieces: each has a small box)
  const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 900));
  for (let k = 0; k < n; k++) {
    const x0 = ax + ((bx - ax) * k) / n, z0 = az + ((bz - az) * k) / n, ex = (bx - ax) / n, ez = (bz - az) / n, l2 = ex * ex + ez * ez || 1;
    const i0 = Math.max(0, Math.ceil((Math.min(x0, x0 + ex) - most) / STEP - 0.5)), i1 = Math.min(NEARNESS - 1, Math.floor((Math.max(x0, x0 + ex) + most) / STEP - 0.5));
    const j0 = Math.max(0, Math.ceil((Math.min(z0, z0 + ez) - most) / STEP - 0.5)), j1 = Math.min(NEARNESS - 1, Math.floor((Math.max(z0, z0 + ez) + most) / STEP - 0.5));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = (i + 0.5) * STEP - x0, pz = (j + 0.5) * STEP - z0, t = Math.min(1, Math.max(0, (px * ex + pz * ez) / l2)), v = Math.hypot(px - ex * t, pz - ez * t), q = j * NEARNESS + i;
      if (v < d[q]) (d[q] = v), tell?.(q);
    }
  }
}

/** `kinds`: the ground's kinds per cell (`build.ts`: the same 50 cm); `roads` null: nobody knows the lanes */
export function nearness(sheet: Sheet, k: number, kinds: Uint8Array, roads: Roads | null): Uint8Array {
  const n = NEARNESS * NEARNESS, ci = k % PER, cj = Math.floor(k / PER);
  const edge = new Float32Array(n).fill(REACH.edge * 100), house = new Float32Array(n).fill(REACH.house * 100), lane = new Float32Array(n).fill(700), age = new Float32Array(n).fill(0.5);
  // (what lies beside the tile reaches into it too; beyond the sheet nobody knows, there the last line goes on)
  for (let j = Math.max(0, cj - 1); j <= Math.min(PER - 1, cj + 1); j++) for (let i = Math.max(0, ci - 1); i <= Math.min(PER - 1, ci + 1); i++) {
    const t = sheet.tiles[j * PER + i], ox = (i - ci) * SIDE, oz = (j - cj) * SIDE;
    if (!t) continue;
    const own = i === ci && j === cj, reach = REACH.edge * 100, out = (x: number, z: number, x1: number, z1: number, r: number) => Math.max(x, x1) < -r || Math.max(z, z1) < -r || Math.min(x, x1) > SIDE + r || Math.min(z, z1) > SIDE + r;
    // (its own borders as they are drawn)
    for (const b of own ? straightened(t.borders) : t.borders) {
      if ((b.left === KIND.road) === (b.right === KIND.road)) continue;
      const p = b.pts, m = p.length / 2;
      for (let s = 0; s + 1 < m + (b.closed ? 1 : 0); s++) {
        const e = (s + 1) % m;
        let ax = p[2 * s] + ox, az = p[2 * s + 1] + oz, bx = p[2 * e] + ox, bz = p[2 * e + 1] + oz;
        if (!own && out(ax, az, bx, bz, reach)) continue;
        const L = Math.hypot(bx - ax, bz - az) || 1, gx = ((bx - ax) / L) * reach, gz = ((bz - az) / L) * reach;
        if (own && !b.closed && s === 0 && atSheetsEdge(ax, az, ci, cj)) (ax -= gx), (az -= gz);
        if (own && !b.closed && s === m - 2 && atSheetsEdge(bx, bz, ci, cj)) (bx += gx), (bz += gz);
        near(edge, reach, ax, az, bx, bz);
      }
    }
    for (const b of t.buildings) {
      // (one that stands over a street is open below)
      if (b.build === 3) continue;
      const r = b.ring, m = r.length;
      for (let s = 0; s < m; s += 2) {
        const e = (s + 2) % m, ax = r[s] + ox, az = r[s + 1] + oz, bx = r[e] + ox, bz = r[e + 1] + oz;
        if (own || !out(ax, az, bx, bz, REACH.house * 100)) near(house, REACH.house * 100, ax, az, bx, bz);
      }
    }
  }
  if (roads) {
    const x0 = (sheet.i * 512 + ci * TILE) * 100, z0 = (sheet.j * 512 + cj * TILE) * 100, most = 700, room = (most + 1500) / 10;
    for (const [i, s] of roads.streets.entries()) {
      if (s.level !== 0) continue;
      const b = boxOf(s);
      if (b[2] * 10 < x0 - room * 10 || b[3] * 10 < z0 - room * 10 || b[0] * 10 > x0 + SIDE + room * 10 || b[1] * 10 > z0 + SIDE + room * 10) continue;
      const lanes = lanesOf(s).flat();
      for (const part of agesAlong(roads, i)) {
        const line = piece(s, part.from, part.to);
        for (const off of lanes) {
          const by = part.at(off), here = (q: number) => void (age[q] = by);
          for (let p = 2; p < line.length; p += 2) {
            const ax = line[p - 2] * 10 - x0, az = line[p - 1] * 10 - z0, bx = line[p] * 10 - x0, bz = line[p + 1] * 10 - z0, L = Math.hypot(bx - ax, bz - az);
            if (L < 1) continue;
            // (right of a way that runs (tx, tz) is (−tz, tx): the map's x to the east, z to the south)
            const nx = (-(bz - az) / L) * off * 100, nz = ((bx - ax) / L) * off * 100;
            near(lane, most, ax + nx, az + nz, bx + nx, bz + nz, here);
          }
        }
      }
    }
  }
  const out = new Uint8Array(n * 4), byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let q = 0; q < n; q++) {
    out[4 * q] = byte(0.5 + (((kinds[q] & 127) === KIND.road ? 1 : -1) * edge[q]) / (200 * REACH.edge));
    out[4 * q + 1] = byte(house[q] / (100 * REACH.house));
    out[4 * q + 2] = byte(lane[q] / (100 * REACH.lane));
    out[4 * q + 3] = byte(age[q]);
  }
  return out;
}
const atSheetsEdge = (x: number, z: number, ci: number, cj: number) => (ci === 0 && x <= 2) || (cj === 0 && z <= 2) || (ci === PER - 1 && x >= SIDE - 2) || (cj === PER - 1 && z >= SIDE - 2);
