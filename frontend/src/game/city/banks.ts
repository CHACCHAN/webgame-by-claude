// What keeps a vehicle out of the rivers: 神田川 and 妙正寺川 run in channels of concrete some five metres under the streets
// beside them, and along the top of those walls stands a low kerb with railings on it (DOM-free: the city's workers).
// The ponds of the parks lie half a metre under their banks and have none. The same stands where a street runs along the
// top of a wall over a yard or a railway's cutting, unless a house stands right there.
import { railings } from './bridges';
import type { Floors } from './floors';
import { KIND, TILE, fill, type Building } from './format';
import type { Mesh2 } from './ground';
import { STUFF, paint, type Solids } from './mesh';
import { mitred, rims, runs, sweep, type Rim, type Section } from './rims';

/** a bank with less than this under it is none (m) */
const DROP = 1.4;
/** the kerb on the wall's top: how high, how broad; the railings' upper bar over the ground (m) */
const KERB = 0.32, BROAD = 0.3, HIGH = 1.25;
/** a bridge or an abutment so near to the bank's height stands where the railings would (m under it, m over it), and how far beside it they end */
const UNDER = 1.2, OVER = 2.2, BESIDE = 0.35;

/** a bank is looked at every so often (m); the railings then follow its points but for so much (m) */
const EVERY = 0.75, EVEN = 0.04;

const CONCRETE = paint('#a3a096', STUFF.concrete), RAIL = paint('#6d7f74', STUFF.paint);

export interface BankOut {
  solids: Solids;
  /** what only matters close by */
  low: Solids;
  /** x0, z0, x1, z1, y0, y1 per wall a vehicle can run into (`NearTile.stops`) */
  stops: number[];
}

/** what a bank may be of: all that is ground and not a railway's bed (that has its own fence) */
const none = new Set<number>([KIND.water, KIND.void, KIND.air, KIND.ballast]);
/** a street's ground, and what it may have to be fenced off from: no other street, nor what is open to another floor (the top of a wall between two streets is one of those) */
const street = (k: number) => k <= KIND.island, below = (k: number) => !street(k) && k !== KIND.water && k !== KIND.void && k !== KIND.air && k !== KIND.wall;
/** no railings where a house stands so near beyond the edge (m); cells of that along a tile's side (m each) */
const HOUSE = 1.1, CELL = 0.5, CELLS = TILE / CELL;
/** railings shorter than this are none (m): over a river; along a street, where a front that stands a metre off let them through only here and there */
const LEAST = 0.6, STUB = 2.6;

/** the railings along the banks of a tile's rivers and along its streets over walls; `floors`: what passes over them */
export function addBanks(o: BankOut, m: Mesh2, floors: Floors, houses: readonly Pick<Building, 'ring' | 'build'>[] = []) {
  let taken: Uint8Array | null = null;
  const built = (x: number, z: number) => {
    if (!taken) {
      taken = new Uint8Array(CELLS * CELLS);
      for (const b of houses) if (b.build !== 3) fill(b.ring, CELL, CELLS, CELLS, (i, j) => (taken![j * CELLS + i] = 1), 0.01);
    }
    return taken[Math.min(CELLS - 1, Math.max(0, Math.floor(z / CELL))) * CELLS + Math.min(CELLS - 1, Math.max(0, Math.floor(x / CELL)))] === 1;
  };
  if (m.kind.includes(KIND.water)) along(o, rims(m, (k) => !none.has(k), (k) => k === KIND.water), floors, () => false, LEAST);
  // (half a metre and a metre behind the edge: a wall that stands on the lower ground holds whoever comes)
  along(o, rims(m, street, below), floors, (x, z, nx, nz) => built(x + nx * HOUSE * 0.5, z + nz * HOUSE * 0.5) || built(x + nx * HOUSE, z + nz * HOUSE), STUB);
}

function along(o: BankOut, edges: readonly Rim[], floors: Floors, closed: (x: number, z: number, nx: number, nz: number) => boolean, least: number) {
  const inner = (v: number) => v > 0.02 && v < TILE - 0.02;
  for (const rim of edges) {
    if (!rim.low!.some((v, i) => rim.y[i] - v >= DROP)) continue;
    const r = dense(rim), n = r.x.length, low = r.low!;
    const free = (i: number) => {
      const j = (i + 1) % n;
      if (Math.max(r.y[i] - low[i], r.y[j] - low[j]) < DROP) return false;
      const dx = r.x[j] - r.x[i], dz = r.z[j] - r.z[i], L = Math.hypot(dx, dz) || 1, x = (r.x[i] + r.x[j]) / 2, z = (r.z[i] + r.z[j]) / 2, y = (r.y[i] + r.y[j]) / 2;
      if (closed(x, z, -dz / L, dx / L)) return false;
      for (const s of [-BESIDE, BESIDE]) for (const v of floors.at(x + (dz / L) * s, z - (dx / L) * s)) if (v > y - UNDER && v < y + OVER) return false;
      return true;
    };
    for (const { what, from, to } of runs(r, free)) if (what) {
      const line = thinned(r, from, to);
      // (at the tile's side they go on in the next one)
      const end = line.x.length - 1, short = [0, end].every((i) => inner(line.x[i]) && inner(line.z[i])) ? least : LEAST;
      if (Math.hypot(line.x[end] - line.x[0], line.z[end] - line.z[0]) > short || line.x.length > 4 + 4 * +(short > LEAST)) bank(o, line);
    }
  }
}

/** a rim with a point at least every so often: what passes over a long edge of it is met where it does */
function dense(r: Rim): Rim {
  const n = r.x.length, out: Rim = { closed: r.closed, x: [], z: [], y: [], nx: [], nz: [], low: [] };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, k = i + 1 < n || r.closed ? Math.max(1, Math.ceil(Math.hypot(r.x[j] - r.x[i], r.z[j] - r.z[i]) / EVERY)) : 1;
    for (let q = 0; q < k; q++) for (const of of ['x', 'z', 'y', 'nx', 'nz', 'low'] as const) out[of]!.push(r[of]![i] + ((r[of]![j] - r[of]![i]) * q) / k);
  }
  return out;
}

/** the edges `from` … `to` of a rim as a line of its own, without the points that lie on the way between others */
function thinned(r: Rim, from: number, to: number): Rim {
  const n = r.x.length, q = Array.from({ length: to - from + 2 }, (_, k) => (from + k) % n), keep = new Uint8Array(q.length), jobs = [[0, q.length - 1]];
  keep[0] = keep[q.length - 1] = 1;
  for (let job = jobs.pop(); job; job = jobs.pop()) {
    const [a, b] = job, A = q[a], B = q[b], dx = r.x[B] - r.x[A], dy = r.y[B] - r.y[A], dz = r.z[B] - r.z[A], L = dx * dx + dz * dz;
    let worst = EVEN, at = -1;
    for (let k = a + 1; k < b; k++) {
      const P = q[k], t = L ? Math.min(1, Math.max(0, ((r.x[P] - r.x[A]) * dx + (r.z[P] - r.z[A]) * dz) / L)) : 0, off = Math.max(Math.hypot(r.x[P] - r.x[A] - dx * t, r.z[P] - r.z[A] - dz * t), Math.abs(r.y[P] - r.y[A] - dy * t));
      if (off > worst) (worst = off), (at = k);
    }
    if (at >= 0) (keep[at] = 1), jobs.push([a, at], [at, b]);
  }
  const of = q.filter((_, k) => keep[k]);
  return mitred({ closed: false, x: of.map((k) => r.x[k]), z: of.map((k) => r.z[k]), y: of.map((k) => r.y[k]), nx: [], nz: [] });
}

function bank(o: BankOut, r: Rim) {
  const last = r.x.length - 2;
  // the kerb stands on the wall's top, flush with the wall over the water
  sweep(o.solids, r, 0, last, (i): Section => [[0.02, r.y[i] - 0.12], [0.02, r.y[i] + KERB], [-BROAD, r.y[i] + KERB], [-BROAD, r.y[i] - 0.12]], CONCRETE, true);
  railings(o.low, r, 0, last, HIGH, RAIL);
  for (let i = 0; i <= last; i++) o.stops.push(r.x[i] - r.nx[i] * BROAD, r.z[i] - r.nz[i] * BROAD, r.x[i + 1] - r.nx[i + 1] * BROAD, r.z[i + 1] - r.nz[i + 1] * BROAD, Math.min(r.y[i], r.y[i + 1]) - 0.4, Math.max(r.y[i], r.y[i + 1]) + HIGH);
}
