// Which of a town's yards are none. The survey tells the land's heights every few metres and the outlines of what lies on it, but
// not what holds the land where it rises beside a house: there its yards swell like dunes of asphalt. Nobody paves such a place.
// What rises otherwise than the land around it (a street on a hill rises as its land does) is planted: the ground's shader lays
// grass and soil there (`streetFloor.ts` `BANK`), `bankGreen.ts` sets shrubs. Before a door or a shop it stays paved, however
// steep. From the place alone (DOM-free: the city's workers).
import { KIND, LATTICE, PER, POINTS, TILE, type Sheet } from './format';
import type { Spots } from './things/spots';

const N = TILE / LATTICE, M = POINTS - 1;
/** lattice points to either side over which the land around counts */
const WIDE = 4;
/** … and how many beside a sheet's end are no mound, or less of one */
const SIDE = 2;
/** how much steeper (a metre a metre) a place must lie than its land to be a mound: from here on, and wholly */
const FROM = 0.05, WHOLE = 0.09;
/** cm between two neighbours in the lattice from which on they are the two sides of a wall */
const JUMP = 45;
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 0 … 1 how much of a mound a tile's land is at a place (m from its corner) */
export function moundsOf(sheet: Pick<Sheet, 'y'>, k: number): (x: number, z: number) => number {
  const i0 = (k % PER) * N, j0 = Math.floor(k / PER) * N, y = sheet.y, S = N + 5, odd = new Float32Array(S * S);
  const at = (i: number, j: number) => y[Math.min(M, Math.max(0, j)) * POINTS + Math.min(M, Math.max(0, i))];
  // (its slope along one direction, over two cells; beside a wall the side counts that does not jump, as `upAt` has it)
  const slope = (a: number, m: number, b: number) => {
    const p = b - m, q = m - a, own = Math.abs(p - q) < JUMP ? (p + q) / 2 : Math.abs(p) < Math.abs(q) ? p : q;
    return own / (LATTICE * 100);
  };
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    // (two points further than the tile to all sides)
    const u = i0 + i - 2, v = j0 + j - 2;
    if (u < 0 || v < 0 || u > M || v > M) continue;
    const m = at(u, v), l = Math.max(0, u - WIDE), r = Math.min(M, u + WIDE), t = Math.max(0, v - WIDE), d = Math.min(M, v + WIDE);
    // (where the sheet ends the land beyond is not known: there the land on this side of it counts)
    odd[j * S + i] = Math.hypot(
      slope(u ? at(u - 1, v) : 2 * m - at(1, v), m, u < M ? at(u + 1, v) : 2 * m - at(M - 1, v)) - (at(r, v) - at(l, v)) / ((r - l) * LATTICE * 100),
      slope(v ? at(u, v - 1) : 2 * m - at(u, 1), m, v < M ? at(u, v + 1) : 2 * m - at(u, M - 1)) - (at(u, d) - at(u, t)) / ((d - t) * LATTICE * 100),
    );
  }
  // (a mound's top lies level: what has its flank beside it belongs to it; and at a sheet's end the next one must come to the same)
  const all = new Float32Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const q = (j + 2) * S + i + 2;
    all[j * (N + 1) + i] = smooth(0, SIDE, Math.min(i0 + i, j0 + j, M - i0 - i, M - j0 - j)) * smooth(FROM, WHOLE, Math.max(odd[q], odd[q - 1], odd[q + 1], odd[q - S], odd[q + S]));
  }
  return (x, z) => {
    const u = Math.min(N, Math.max(0, x / LATTICE)), v = Math.min(N, Math.max(0, z / LATTICE)), i = Math.min(N - 1, Math.floor(u)), j = Math.min(N - 1, Math.floor(v)), a = u - i, b = v - j, q = j * (N + 1) + i;
    return (all[q] * (1 - a) + all[q + 1] * a) * (1 - b) + (all[q + N + 1] * (1 - a) + all[q + N + 2] * a) * b;
  };
}

/** m: how far a door's way goes out, and what stays free beside it; a shop's whole front stays paved */
const OUT = 6, ASIDE = 0.5;
export const entered = (spots: Pick<Spots, 'kept' | 'shops'> | undefined, whole = true, out = OUT, aside = ASIDE) => (x: number, z: number) => {
  if (!spots) return false;
  const at = (f: Spots['kept'][number]['f'], u0: number, u1: number) => {
    const dx = x - f.bx, dz = z - f.bz, u = dx * f.rx + dz * f.rz, d = dx * f.nx + dz * f.nz;
    return d > -0.5 && d < out && u > u0 - aside && u < u1 + aside;
  };
  return spots.kept.some((k) => at(k.f, k.u0, k.u1)) || spots.shops.some((s) => (whole ? at(s.f, s.u0, s.u1) : at(s.f, s.door - 0.6, s.door + 0.6)));
};

/** what `area.z` says of a yard: from 0 (paved however steep) over this (as steep as `BANK` allows) to twice this (a mound) */
export const YARD_LEVEL = 0.4;
/** … and of a way laid through a park: it climbs a mound as a way, and is no bank however steep */
export const WAY_LEVEL = 0.875;
/** … and of a wood's or a lawn's points: this on the line where the one ends and the other begins, else 0. Between a point there and the next the ground passes over in patches */
export const SEAM_LEVEL = 0.5;
const YARDS = (1 << KIND.lot) | (1 << KIND.tarred) | (1 << KIND.tiled) | (1 << KIND.site) | (1 << KIND.earth) | (1 << KIND.dirt) | (1 << KIND.gravel) | (1 << KIND.ballast) | (1 << KIND.void);

/** how steep (a metre a metre) a triangle of a yard must lie to be a mound whatever the smooth land says: from here on, and wholly; and how big it is (m²) */
const FACE = [0.22, 0.3, 0.3] as const;

/** writes it into the first `n` points of a tile's ground (`area`: four bytes a point, its kind first; `position` in m; `index`: its triangles) */
export function tellYards(area: ArrayLike<number> & { [i: number]: number }, position: ArrayLike<number>, index: ArrayLike<number>, n: number, mound: (x: number, z: number) => number, spots?: Pick<Spots, 'kept' | 'shops'>) {
  const door = entered(spots), yard = (i: number) => area[4 * i] <= 31 && ((YARDS >> area[4 * i]) & 1) === 1;
  // (between the points the land's slope is told from, a triangle can stand far steeper than it)
  const steep = new Float32Array(n), p = position;
  for (let q = 0; q + 2 < index.length; q += 3) {
    const a = index[q], b = index[q + 1], c = index[q + 2];
    if (a >= n || b >= n || c >= n || area[4 * a + 1] || !yard(a) || !yard(b) || !yard(c)) continue;
    const ux = p[3 * b] - p[3 * a], uy = p[3 * b + 1] - p[3 * a + 1], uz = p[3 * b + 2] - p[3 * a + 2], vx = p[3 * c] - p[3 * a], vy = p[3 * c + 1] - p[3 * a + 1], vz = p[3 * c + 2] - p[3 * a + 2];
    const wide = Math.abs(uz * vx - ux * vz);
    if (wide / 2 < FACE[2]) continue;
    const s = smooth(FACE[0], FACE[1], Math.hypot(uy * vz - uz * vy, ux * vy - uy * vx) / wide);
    if (s) for (const i of [a, b, c]) steep[i] = Math.max(steep[i], s);
  }
  for (let i = 0; i < n; i++) {
    if (!yard(i)) continue;
    const x = p[3 * i], z = p[3 * i + 2];
    area[4 * i + 2] = Math.round(255 * YARD_LEVEL * (door(x, z) ? 0 : 1 + Math.max(steep[i], mound(x, z))));
  }
}

/** writes `SEAM_LEVEL` to the points in which a wood and a lawn meet (as `tellYards`): the survey's line between them was a ruled edge of green on brown, 70 m off still */
export function tellSeams(area: ArrayLike<number> & { [i: number]: number }, position: ArrayLike<number>, n: number) {
  const key = (i: number) => Math.round(position[3 * i] * 50) * 65536 + Math.round(position[3 * i + 2] * 50), green = (i: number) => !area[4 * i + 1] && (area[4 * i] === KIND.green || area[4 * i] === KIND.wood);
  const met = new Map<number, number>();
  for (let i = 0; i < n; i++) if (green(i)) met.set(key(i), (met.get(key(i)) ?? 0) | (area[4 * i] === KIND.wood ? 1 : 2));
  for (let i = 0; i < n; i++) if (green(i) && met.get(key(i)) === 3) area[4 * i + 2] = Math.round(255 * SEAM_LEVEL);
}
