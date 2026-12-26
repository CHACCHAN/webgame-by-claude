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
/**
 * m the four numbers reach: ± to the carriageway's edge (+ on it), to a house, to the middle of a lane; the last is the street's age (0 … 1).
 * On the road the second says instead how plainly one drives one way there (1; 0 where streets of one size cross: no wheel has its track there)
 */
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

const allBoxes = new WeakMap<Roads, Float32Array>();
/** which streets' lines come within `room` of a tile (its corner in m, `room` in dm), in the streets' own order: thousands are asked for every tile */
export function streetsBy(roads: Roads, x: number, z: number, room: number): number[] {
  let q = allBoxes.get(roads);
  if (!q) allBoxes.set(roads, (q = Float32Array.from(roads.streets.flatMap((s) => boxOf(s)))));
  const out: number[] = [], x0 = x * 10 - room, z0 = z * 10 - room, x1 = (x + TILE) * 10 + room, z1 = (z + TILE) * 10 + room;
  for (let i = 0; i < q.length; i += 4) if (q[i + 2] >= x0 && q[i + 3] >= z0 && q[i] <= x1 && q[i + 1] <= z1) out.push(i / 4);
  return out;
}

/** `d` (cm, one per cell) brought down to the distance from the line a → b (cm) within `most` */
function near(d: Float32Array, most: number, ax: number, az: number, bx: number, bz: number) {
  // (a long line slanting through is taken in pieces: each has a small box)
  const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 900));
  for (let k = 0; k < n; k++) {
    const x0 = ax + ((bx - ax) * k) / n, z0 = az + ((bz - az) * k) / n, ex = (bx - ax) / n, ez = (bz - az) / n, l2 = ex * ex + ez * ez || 1;
    const i0 = Math.max(0, Math.ceil((Math.min(x0, x0 + ex) - most) / STEP - 0.5)), i1 = Math.min(NEARNESS - 1, Math.floor((Math.max(x0, x0 + ex) + most) / STEP - 0.5));
    const j0 = Math.max(0, Math.ceil((Math.min(z0, z0 + ez) - most) / STEP - 0.5)), j1 = Math.min(NEARNESS - 1, Math.floor((Math.max(z0, z0 + ez) + most) / STEP - 0.5));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = (i + 0.5) * STEP - x0, pz = (j + 0.5) * STEP - z0, t = Math.min(1, Math.max(0, (px * ex + pz * ez) / l2)), dx = px - ex * t, dz = pz - ez * t, v = Math.sqrt(dx * dx + dz * dz), q = j * NEARNESS + i;
      if (v < d[q]) d[q] = v;
    }
  }
}

/** within a lane (cm); two ways that differ by more than about 25° cross; of a street 1.4 times as broad the tracks go on through the junction */
const LANE = 185, CROSS = 0.42, BROADER = 1.4;
/** What is known of the lanes, per cell: how far the nearest is, which way it runs, how broad its street is, how far the nearest is that crosses it. */
class Lanes {
  readonly far = new Float32Array(NEARNESS * NEARNESS).fill(700);
  readonly crossed = new Float32Array(NEARNESS * NEARNESS).fill(700);
  readonly age = new Float32Array(NEARNESS * NEARNESS).fill(0.5);
  private readonly way = new Float32Array(NEARNESS * NEARNESS * 2);
  private readonly broad = new Uint16Array(NEARNESS * NEARNESS);

  /** a lane from a to b (cm) of a street `broad` dm across, the broad ones first */
  lay(ax: number, az: number, bx: number, bz: number, broad: number, age: number) {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 900)), ux = (bx - ax) / L, uz = (bz - az) / L, l = L / n, { far, crossed, way } = this;
    for (let k = 0; k < n; k++) {
      const x0 = ax + ux * l * k, z0 = az + uz * l * k, x1 = x0 + ux * l, z1 = z0 + uz * l;
      const i0 = Math.max(0, Math.ceil((Math.min(x0, x1) - 700) / STEP - 0.5)), i1 = Math.min(NEARNESS - 1, Math.floor((Math.max(x0, x1) + 700) / STEP - 0.5));
      const j0 = Math.max(0, Math.ceil((Math.min(z0, z1) - 700) / STEP - 0.5)), j1 = Math.min(NEARNESS - 1, Math.floor((Math.max(z0, z1) + 700) / STEP - 0.5));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = (i + 0.5) * STEP - x0, pz = (j + 0.5) * STEP - z0, t = Math.min(l, Math.max(0, px * ux + pz * uz)), dx = px - ux * t, dz = pz - uz * t, v = Math.sqrt(dx * dx + dz * dz);
        if (v >= 700) continue;
        const q = j * NEARNESS + i, d = far[q];
        if (d < 700 && Math.abs(way[2 * q] * uz - way[2 * q + 1] * ux) > CROSS) {
          // (the broad street goes on; its lane's rim fades into the mouth of the small one)
          if (d < LANE && this.broad[q] > broad * BROADER) {
            crossed[q] = Math.min(crossed[q], 345 - d);
            continue;
          }
          crossed[q] = Math.min(crossed[q], Math.max(d, v));
        }
        if (v < d) (far[q] = v), (way[2 * q] = ux), (way[2 * q + 1] = uz), (this.broad[q] = broad), (this.age[q] = age);
      }
    }
  }
}

/** `kinds`: the ground's kinds per cell (`build.ts`: the same 50 cm); `roads` null: nobody knows the lanes */
export function nearness(sheet: Sheet, k: number, kinds: Uint8Array, roads: Roads | null): Uint8Array {
  const n = NEARNESS * NEARNESS, ci = k % PER, cj = Math.floor(k / PER);
  const edge = new Float32Array(n).fill(REACH.edge * 100), house = new Float32Array(n).fill(REACH.house * 100), lanes = new Lanes();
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
    const x0 = (sheet.i * 512 + ci * TILE) * 100, z0 = (sheet.j * 512 + cj * TILE) * 100, here = streetsBy(roads, x0 / 100, z0 / 100, 220).filter((i) => roads.streets[i].level === 0);
    const broad = (i: number) => roads.streets[i].l + roads.streets[i].r;
    for (const i of here.sort((a, b) => broad(b) - broad(a) || a - b)) {
      const s = roads.streets[i], offs = lanesOf(s).flat();
      for (const part of agesAlong(roads, i)) {
        const line = piece(s, part.from, part.to);
        for (const off of offs) {
          for (let p = 2; p < line.length; p += 2) {
            const ax = line[p - 2] * 10 - x0, az = line[p - 1] * 10 - z0, bx = line[p] * 10 - x0, bz = line[p + 1] * 10 - z0, L = Math.hypot(bx - ax, bz - az);
            if (L < 1) continue;
            // (right of a way that runs (tx, tz) is (−tz, tx): the map's x to the east, z to the south)
            const nx = (-(bz - az) / L) * off * 100, nz = ((bx - ax) / L) * off * 100;
            lanes.lay(ax + nx, az + nz, bx + nx, bz + nz, broad(i), part.at(off));
          }
        }
      }
    }
  }
  const out = new Uint8Array(n * 4), byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let q = 0; q < n; q++) {
    const road = (kinds[q] & 127) === KIND.road;
    out[4 * q] = byte(0.5 + ((road ? 1 : -1) * edge[q]) / (200 * REACH.edge));
    // (along the kerb the road says what the pavement beside it reads as "no house here")
    out[4 * q + 1] = byte(!road ? house[q] / (100 * REACH.house) : edge[q] < 60 ? 1 : (lanes.crossed[q] - 160) / 100);
    out[4 * q + 2] = byte(lanes.far[q] / (100 * REACH.lane));
    out[4 * q + 3] = byte(lanes.age[q]);
  }
  return out;
}
const atSheetsEdge = (x: number, z: number, ci: number, cj: number) => (ci === 0 && x <= 2) || (cj === 0 && z <= 2) || (ci === PER - 1 && x >= SIDE - 2) || (cj === PER - 1 && z >= SIDE - 2);
