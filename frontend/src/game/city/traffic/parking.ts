// Where vehicles stand parked: in bays laid out on the tarred yards and car parks of a sheet, their backs to a wall, a
// fence or the yard's edge and an aisle before them that can be reached from a street, and at the kerb of the few
// streets that are wide enough for it. Worked out from the sheet alone (in the traffic's worker; DOM-free), so
// everybody finds the same ones. Nobody parks before a front that looks on a street: its doors are there; nor on a slope.
import { KIND, LATTICE, LEVEL, PER, POINTS, PROP, ROAD, RUN, SHEET, SIGN, STAIRS, TILE, isLot, type Roads, type Sheet, type Street, type Tile } from '../format';
import { WAITING, onSquare } from '../stations';
import { along, courseOf, lanesOf, sq, type Spot } from './paths';
import { roll } from './timetable';
import { Marks, lay } from './tracks';

/** the raster everything is decided on: cells of half a metre */
const CELL = 0.5, N = SHEET / CELL, T = N / PER, CM = 100 * CELL, SIDE = N;
/** m: a bay's width and depth, the aisle before it, and what a way in needs beside its middle */
export const BAY = { wide: 2.5, deep: 5.2, aisle: 4.5, way: 1.15, stop: 0.97, middle: 2.8 };
/** bays in a row at least; how many of a hundred are taken; vehicles in one yard at most */
const ROW = 2, TAKEN = 0.34, MOST = 7;
/** m kept clear before a front with doors */
const FRONT = 1.8;
/** how steep the ground may be under a vehicle that is left there (along and across), and in the aisle before it (駐車場法施行令 8条: a ramp has 17 % at most) */
export const STEEP = 0.08;
const RAMP = 0.17;
/**
 * At the kerb: how wide a one-way street of one lane must be (m), one in how many places of `STEP` m is taken, how far from a
 * crossing or a stop line and from a bus stop (道路交通法 44条: 5 m and 10 m), and what there must be beside it for the others
 * (45条: 3.5 m)
 */
const KERB = 6.8, STEP = 6.5, ONE_IN = 0.2, CROSS = 5, STOP = 10, PASS = 3.6;

/**
 * Taxis that wait at the kerb in the quarters that live by night (`fleet.ts`, `NIGHT`): how wide such a street is (m: one at
 * either kerb and two that pass between them), from nose to nose, places in a row (the last stays empty), how many of the rows
 * and of the places in them are taken. There are signs against it, and there they stand, a driver in every one.
 */
const RANK = { wide: [8.4, 14], step: 5.9, row: 6, rows: 0.75, taken: 0.85 };
/**
 * Whoever delivers or fetches somebody, on the streets everywhere else that are as wide as that: at the kerb with his hazard lights on, one in so
 * many of the places of `step` m; `off` m from the junctions' mouths, where the lanes begin to swing towards their ways across.
 */
const DROP = { step: 7.4, taken: 0.55, off: 15 };
/**
 * And on the big streets, where a strip is left between the kerb and the first lane: there they stand all day in twos and threes, vans, taxis,
 * somebody who fetches somebody, and nobody has to go round them. `lane`: how far that lane's middle is from the kerb at least (m), `of` places in
 * a group, how many of the groups and of the places in them are taken, how far from the junctions, and from their middle to that of whoever drives past.
 */
const WAYSIDE = { lane: 3.75, step: 7.2, of: 4, groups: 0.75, taken: 0.65, off: 20, pass: 2.55 };
/** a street with such places at its kerbs: who drives there keeps off them (`tracks.ts`); `strip`: with a strip beside its lanes, along the left and the right kerb */
export type Ranked = Street & { ranks?: boolean; drops?: boolean; strip?: [boolean, boolean] };
export function rank(roads: Roads, quarters: readonly { x: number; z: number; r: number }[]) {
  for (const s of roads.streets as Ranked[]) {
    const n = s.line.length, x = (s.line[0] + s.line[n - 2]) / 20, z = (s.line[1] + s.line[n - 1]) / 20, wide = (s.l + s.r) / 10;
    if (s.cls >= ROAD.tertiary && s.cls <= ROAD.trunk && !s.level && !s.link && s.fwd + s.back > 0) {
      const [there, back] = lanesOf(s), strip: [boolean, boolean] = [s.fwd > 0 && Math.min(...there) + s.l / 10 >= WAYSIDE.lane, s.back > 0 && s.r / 10 - Math.max(...back) >= WAYSIDE.lane];
      if (strip[0] || strip[1]) s.strip = strip;
    }
    if (s.cls < ROAD.tertiary || s.cls > ROAD.primary || s.level || s.link || s.fwd !== 1 || s.back !== 1 || wide < RANK.wide[0] || wide >= RANK.wide[1]) continue;
    if (s.cls === ROAD.tertiary && quarters.some((q) => sq(q.x - x) + sq(q.z - z) < q.r * q.r)) s.ranks = true;
    // (a centre line far off the middle leaves no room on one side)
    else s.drops = Math.min(s.l, s.r) >= 42;
  }
}

/** how one stands, before its dice's point: 0 backed into a bay; a taxi that waits; stopped at the kerb for a moment, its hazard lights on; parked at the kerb; head first in a bay; from `BUS` on a bus at its terminal */
export const HOW = { waits: 1, stops: 2, kerb: 3, ahead: 4 };
/** numbers a vehicle: x, z (m), heading, dice (`HOW` + 0 … 1: which vehicle it is); numbers a line painted between two bays: x, z of both ends */
export const STAND = 4, STRIPE = 4, BUS = 5;
export interface Parked {
  stands: Float32Array;
  stripes: Float32Array;
}

/** ground nobody parks on though it looks as if he could: under a bridge, on a railway's land (m, r beside the line) */
export interface Strip {
  pts: ArrayLike<number>;
  r: number;
}
/** bridges, railways and the quarters nobody drives through as strips, in the city's metres */
export function strips(roads: Roads, tracks: readonly (readonly number[])[], closed: readonly { x: number; z: number; r: number }[] = []): Strip[] {
  const out: Strip[] = roads.streets.filter((s) => s.level !== 0).map((s) => ({ pts: s.line.map((v) => v / 10), r: Math.max(s.l, s.r) / 10 + 3 }));
  for (const c of closed) out.push({ pts: [c.x, c.z, c.x, c.z], r: c.r });
  for (const t of tracks) {
    const pts: number[] = [];
    for (let i = 0; i < t.length; i += 3) pts.push(t[i], t[i + 1]);
    out.push({ pts, r: 5 });
  }
  return out;
}

const BUILT = 100, SHUT = 101;

/** what lies on a sheet, cell by cell: KIND, or something that stands there */
export function groundOf(sheet: Sheet): Uint8Array {
  const g = new Uint8Array(N * N).fill(KIND.void);
  sheet.tiles.forEach((t, k) => t && kinds(t, g, (k % PER) * T, Math.floor(k / PER) * T));
  sheet.tiles.forEach((t, k) => t && things(t, g, (k % PER) * T, Math.floor(k / PER) * T));
  return g;
}
/** … and on one tile alone, `T` × `T` cells of `CM` */
export function groundOfTile(tile: Tile): { g: Uint8Array; n: number; cell: number } {
  const g = new Uint8Array(T * T).fill(KIND.void);
  kinds(tile, g, 0, 0, T), things(tile, g, 0, 0, T);
  return { g, n: T, cell: CM };
}
/** The kinds of a tile: along every row from border to border (a border says what lies on either side of it). */
function kinds(tile: Tile, g: Uint8Array, ox: number, oz: number, N = SIDE) {
  const rows: number[][] = Array.from({ length: T }, () => []), side: number[] = [];
  for (const { pts: p, closed, left, right } of tile.borders) {
    const n = p.length / 2;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const j = (i + 1) % n, ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * j], bz = p[2 * j + 1];
      // (down the first column, for the rows no border crosses)
      if (Math.min(ax, bx) <= CM / 2 && Math.max(ax, bx) > CM / 2) side.push(az + ((bz - az) * (CM / 2 - ax)) / (bx - ax), bx > ax ? right : left, bx > ax ? left : right);
      if (az === bz) continue;
      const down = bz > az, z1 = Math.min(T - 1, Math.ceil(Math.max(az, bz) / CM - 0.5) - 1);
      for (let r = Math.max(0, Math.ceil(Math.min(az, bz) / CM - 0.5)); r <= z1; r++) rows[r].push(ax + ((bx - ax) * ((r + 0.5) * CM - az)) / (bz - az), down ? left : right, down ? right : left);
    }
  }
  const sorted = (a: number[]) => Array.from({ length: a.length / 3 }, (_, i) => 3 * i).sort((i, j) => a[i] - a[j]), down = sorted(side), any = rows.find((r) => r.length);
  let e = 0, first = down.length ? side[down[0] + 2] : any ? any[sorted(any)[0] + 2] : tile.mid;
  rows.forEach((row, r) => {
    while (e < down.length && side[down[e]] <= (r + 0.5) * CM) first = side[down[e++] + 1];
    const o = (oz + r) * N + ox, order = sorted(row);
    let k = 0, kind = order.length ? row[order[0] + 2] : first;
    for (let c = 0; c < T; c++) {
      while (k < order.length && row[order[k]] <= (c + 0.5) * CM) kind = row[order[k++] + 1];
      g[o + c] = kind;
    }
  });
}
/** What stands on it: buildings, posts, fences. */
function things(tile: Tile, g: Uint8Array, ox: number, oz: number, N = SIDE) {
  const X = ox * CM, Z = oz * CM, put = (x: number, z: number, v: number) => {
    if (x >= 0 && z >= 0 && x < N && z < N) g[z * N + x] = v;
  };
  /** cells whose middle is within `r` cm of a stretch */
  const line = (ax: number, az: number, bx: number, bz: number, r: number, v: number, over = (_: number) => true) => {
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
    for (let j = Math.floor((Math.min(az, bz) - r) / CM); j <= Math.floor((Math.max(az, bz) + r) / CM); j++) for (let i = Math.floor((Math.min(ax, bx) - r) / CM); i <= Math.floor((Math.max(ax, bx) + r) / CM); i++) {
      const x = (i + 0.5) * CM - ax, z = (j + 0.5) * CM - az, f = Math.min(1, Math.max(0, (x * dx + z * dz) / L2)), ex = x - dx * f, ez = z - dz * f;
      if (ex * ex + ez * ez <= r * r && i >= 0 && j >= 0 && i < N && j < N && over(g[j * N + i])) put(i, j, v);
    }
  };
  for (const b of tile.buildings) {
    const p = b.ring, n = p.length / 2;
    let z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i++) (z0 = Math.min(z0, p[2 * i + 1] + Z)), (z1 = Math.max(z1, p[2 * i + 1] + Z));
    const cut: number[] = [];
    for (let r = Math.max(0, Math.floor(z0 / CM)); r <= Math.min(N - 1, Math.floor(z1 / CM)); r++) {
      const z = (r + 0.5) * CM;
      cut.length = 0;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, az = p[2 * i + 1] + Z, bz = p[2 * j + 1] + Z;
        if (az <= z !== bz <= z) cut.push(X + p[2 * i] + ((p[2 * j] - p[2 * i]) * (z - az)) / (bz - az));
      }
      cut.sort((a, c) => a - c);
      for (let i = 0; i + 1 < cut.length; i += 2) for (let c = Math.max(0, Math.ceil(cut[i] / CM - 0.5)); c <= Math.min(N - 1, Math.floor(cut[i + 1] / CM - 0.5)); c++) g[r * N + c] = BUILT;
    }
  }
  for (const p of tile.props) {
    if (p.level !== LEVEL.ground) continue;
    const r = p.t === PROP.subway ? 230 : p.t === PROP.busStop ? 250 : p.t === PROP.tree ? 60 : 45, far = p.t === PROP.subway ? STAIRS.long * 100 : 0, a = (p.a / 128) * Math.PI;
    line(X + p.x, Z + p.z, X + p.x + Math.sin(a) * far, Z + p.z + Math.cos(a) * far, r, SHUT);
  }
  for (const r of tile.runs) if (r.level === LEVEL.ground && r.t !== RUN.wires) for (let i = 0; i + 3 < r.pts.length; i += 2) line(X + r.pts[i], Z + r.pts[i + 1], X + r.pts[i + 2], Z + r.pts[i + 3], 28, SHUT, (k) => k < BUILT);
}

/** the land's height at a place of a sheet (m from its corner; `latticeAt` in `build.ts` would bring the tiles' whole builder into this worker) */
function landAt(y: Int16Array, x: number, z: number) {
  const n = POINTS - 1, u = Math.min(n, Math.max(0, x / LATTICE)), v = Math.min(n, Math.max(0, z / LATTICE)), i = Math.min(n - 1, Math.floor(u)), j = Math.min(n - 1, Math.floor(v)), a = u - i, b = v - j, k = j * POINTS + i;
  return ((y[k] * (1 - a) + y[k + 1] * a) * (1 - b) + (y[k + POINTS] * (1 - a) + y[k + POINTS + 1] * a) * b) / 100;
}
/** Whether the ground is nowhere steeper than `most`, along and across: from x, z (m from the sheet's corner) `wide` m along u and d0 … d1 m to the right of it. */
function level(y: Int16Array, x: number, z: number, ux: number, uz: number, wide: number, d0: number, d1: number, most: number) {
  const m = Math.max(1, Math.round(wide / 1.2)), n = Math.max(1, Math.round((d1 - d0) / 1.2)), da = wide / m, dd = (d1 - d0) / n;
  const h = (k: number, i: number) => landAt(y, x + ux * da * k - uz * (d0 + dd * i), z + uz * da * k + ux * (d0 + dd * i));
  for (let i = 0; i <= n; i++) for (let k = 0; k <= m; k++) {
    const a = h(k, i);
    if ((i && Math.abs(a - h(k, i - 1)) > most * dd) || (k && Math.abs(a - h(k - 1, i)) > most * da)) return false;
  }
  return true;
}

/** whether a vehicle may drive over a kind of ground on its way to a bay */
const open = (kind: number) => kind === KIND.road || kind === KIND.pavement || isLot(kind);

/** Cells the middle of a vehicle can come to from a street. */
function reached(g: Uint8Array): Uint8Array {
  // (how far it is to something in the way, in cells, up to three)
  const near = new Uint8Array(N * N).fill(9), out = new Uint8Array(N * N), r = Math.ceil(BAY.way / CELL);
  for (let k = 0; k < N * N; k++) if (!open(g[k])) near[k] = 0;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const k = z * N + x;
    if (x) near[k] = Math.min(near[k], near[k - 1] + 1);
    if (z) near[k] = Math.min(near[k], near[k - N] + 1);
  }
  for (let z = N - 1; z >= 0; z--) for (let x = N - 1; x >= 0; x--) {
    const k = z * N + x;
    if (x < N - 1) near[k] = Math.min(near[k], near[k + 1] + 1);
    if (z < N - 1) near[k] = Math.min(near[k], near[k + N] + 1);
  }
  const list: number[] = [];
  for (let k = 0; k < N * N; k++) if (g[k] === KIND.road && near[k] >= r) (out[k] = 1), list.push(k);
  while (list.length) {
    const k = list.pop()!, x = k % N;
    for (const q of [x ? k - 1 : -1, x < N - 1 ? k + 1 : -1, k - N, k + N]) if (q >= 0 && q < N * N && !out[q] && near[q] >= r) (out[q] = 1), list.push(q);
  }
  return out;
}

/** what `park` has found out about a sheet, cell by cell (`CELL` m, `SHEET / CELL` to a row): what lies there, where the middle of a vehicle can come to, what is taken (2 a bay, 1 an aisle or the ground before a front) */
export interface Yards {
  /** per row of bays: the end of its back edge (m, city), the way along it (its bays are on the right), how many */
  rows: [number, number, number, number, number][];
  ground: Uint8Array;
  way: Uint8Array;
  taken: Uint8Array;
}
/** The bays of a sheet and who stands in them, and those at the kerbs of its streets. `yards`: for who wants to know more (`tools/city/car-parks.ts`). */
export function park(sheet: Sheet, roads: Roads | null = null, shut: readonly Strip[] = [], yards?: (y: Yards) => void): Parked {
  const g = groundOf(sheet), x0 = sheet.i * SHEET, z0 = sheet.j * SHEET;
  for (const { pts: p, r } of shut) for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i] - x0, az = p[i + 1] - z0, bx = p[i + 2] - x0, bz = p[i + 3] - z0, dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r) / CELL)), i1 = Math.min(N - 1, Math.floor((Math.max(ax, bx) + r) / CELL)), j0 = Math.max(0, Math.floor((Math.min(az, bz) - r) / CELL)), j1 = Math.min(N - 1, Math.floor((Math.max(az, bz) + r) / CELL));
    for (let v = j0; v <= j1; v++) for (let u = i0; u <= i1; u++) {
      const x = (u + 0.5) * CELL - ax, z = (v + 0.5) * CELL - az, f = Math.min(1, Math.max(0, (x * dx + z * dz) / L2)), ex = x - dx * f, ez = z - dz * f;
      if (ex * ex + ez * ez < r * r && isLot(g[v * N + u])) g[v * N + u] = SHUT;
    }
  }
  const way = reached(g);
  // ---- the edges a row can have its back to: borders of tarred ground, and walls that look on no street
  const edges: number[][] = [];
  const edge = (ax: number, az: number, bx: number, bz: number) => {
    const L = Math.sqrt(sq(bx - ax) + sq(bz - az));
    if (L >= ROW * BAY.wide + 0.4) edges.push([ax, az, (bx - ax) / L, (bz - az) / L, L]);
  };
  const taken = new Uint8Array(N * N);
  sheet.tiles.forEach((t, k) => {
    if (!t) return;
    const X = (k % PER) * TILE, Z = Math.floor(k / PER) * TILE;
    /** a polyline's straight stretches; `turn`: the bays are on its other side */
    const straight = (p: number[], closed: boolean, turn: boolean, use = (_: number) => true) => {
      const n = p.length / 2, m = closed ? n : n - 1;
      for (let i = 0; i < m; ) {
        if (!use(i)) {
          i++;
          continue;
        }
        const ax = p[2 * i], az = p[2 * i + 1];
        let e = i + 1;
        // (on, as long as it bends by no more than 20 cm)
        for (; e < m && use(e); e++) {
          const q = (e + 1) % n, bx = p[2 * q] - ax, bz = p[2 * q + 1] - az, l = Math.sqrt(bx * bx + bz * bz) || 1;
          let ok = true;
          for (let j = i + 1; j <= e && ok; j++) ok = Math.abs((p[2 * (j % n)] - ax) * bz - (p[2 * (j % n) + 1] - az) * bx) / l < 20;
          if (!ok) break;
        }
        const q = e % n, bx = p[2 * q], bz = p[2 * q + 1];
        if (turn) edge(X + bx / 100, Z + bz / 100, X + ax / 100, Z + az / 100);
        else edge(X + ax / 100, Z + az / 100, X + bx / 100, Z + bz / 100);
        i = e;
      }
    };
    for (const b of t.borders) {
      if (b.left === KIND.tarred && b.right !== KIND.road) straight(b.pts, b.closed, true);
      if (b.right === KIND.tarred && b.left !== KIND.road) straight(b.pts, b.closed, false);
    }
    // (outside is on the left of a building's outline)
    for (const b of t.buildings) straight(b.ring, true, true, (i) => b.walls[i]?.street === 0);
    // the ground before a front stays free
    for (const b of t.buildings) b.walls.forEach((w, i) => {
      if (!w.street) return;
      const n = b.ring.length / 2, j = (i + 1) % n, ax = X + b.ring[2 * i] / 100, az = Z + b.ring[2 * i + 1] / 100, bx = X + b.ring[2 * j] / 100, bz = Z + b.ring[2 * j + 1] / 100, L = Math.sqrt(sq(bx - ax) + sq(bz - az)) || 1, ux = (bx - ax) / L, uz = (bz - az) / L;
      for (let s = 0.2; s < L; s += 0.4) for (let d = 0.2; d < FRONT; d += 0.4) {
        const x = Math.floor((ax + ux * s + uz * d) / CELL), z = Math.floor((az + uz * s - ux * d) / CELL);
        if (x >= 0 && z >= 0 && x < N && z < N) taken[z * N + x] = 1;
      }
    });
  });
  // the longest first; the bays are on the right of an edge
  edges.sort((a, b) => b[4] - a[4] || a[0] - b[0] || a[1] - b[1]);
  const stands: number[] = [], stripes: number[] = [], rows: Yards['rows'] = [];
  const cell = (x: number, z: number) => (x < 0 || z < 0 || x >= SHEET || z >= SHEET ? -1 : Math.floor(z / CELL) * N + Math.floor(x / CELL));
  for (const [ax, az, ux, uz, L] of edges) {
    const nx = -uz, nz = ux, fits = (s: number) => {
      // a vehicle can come to it; the bay itself is tarred and empty, and so is the aisle before it
      const m = cell(ax + ux * (s + BAY.wide / 2) + nx * (BAY.deep + 2), az + uz * (s + BAY.wide / 2) + nz * (BAY.deep + 2)), b = cell(ax + ux * (s + BAY.wide / 2) + nx * 2.7, az + uz * (s + BAY.wide / 2) + nz * 2.7);
      if (m < 0 || b < 0 || !way[m] || g[b] !== KIND.tarred || onSquare(x0 + ax + ux * s, z0 + az + uz * s)) return false;
      for (let a = 0.2; a < BAY.wide; a += 0.35) {
        for (let d = 0.45; d < BAY.deep; d += 0.35) {
          const c = cell(ax + ux * (s + a) + nx * d, az + uz * (s + a) + nz * d);
          if (c < 0 || g[c] !== KIND.tarred || taken[c]) return false;
        }
        for (let d = BAY.deep + 0.25; d < BAY.deep + BAY.aisle; d += 0.5) {
          const c = cell(ax + ux * (s + a) + nx * d, az + uz * (s + a) + nz * d);
          if (c < 0 || !open(g[c]) || taken[c] === 2) return false;
        }
      }
      const x = ax + ux * s, z = az + uz * s;
      return level(sheet.y, x, z, ux, uz, BAY.wide, 0.2, BAY.deep, STEEP) && level(sheet.y, x, z, ux, uz, BAY.wide, BAY.deep, BAY.deep + BAY.aisle, RAMP);
    };
    for (let s = 0.2; s + ROW * BAY.wide <= L; ) {
      let n = 0;
      while (s + (n + 1) * BAY.wide <= L && fits(s + n * BAY.wide)) n++;
      if (n < ROW) {
        s += 0.5;
        continue;
      }
      // ---- a row
      rows.push([x0 + ax + ux * s, z0 + az + uz * s, ux, uz, n]);
      for (let a = 0.25; a < n * BAY.wide; a += 0.4) for (let d = 0.1; d < BAY.deep + BAY.aisle; d += 0.4) {
        const c = cell(ax + ux * (s + a) + nx * d, az + uz * (s + a) + nz * d);
        // (2: a bay, 3: an aisle: no bay in it, but another row may use it)
        if (c >= 0) taken[c] = d < BAY.deep ? 2 : Math.max(taken[c], 1);
      }
      for (let k = 0; k <= n; k++) {
        const x = x0 + ax + ux * (s + k * BAY.wide), z = z0 + az + uz * (s + k * BAY.wide);
        stripes.push(x + nx * 0.25, z + nz * 0.25, x + nx * BAY.deep, z + nz * BAY.deep);
      }
      let there = 0;
      for (let k = 0; k < n && there < MOST; k++) {
        const x = x0 + ax + ux * (s + (k + 0.5) * BAY.wide), z = z0 + az + uz * (s + (k + 0.5) * BAY.wide), a = Math.round(10 * x), b = Math.round(10 * z);
        if (roll(a, b, 0x9a7) >= TAKEN) continue;
        there++;
        // backed in, most of them; nobody stands quite straight
        const back = roll(a, b, 0x51) < 0.82, off = (roll(a, b, 0x77) - 0.5) * 0.24, d = BAY.middle;
        stands.push(x + nx * d + ux * off, z + nz * d + uz * off, Math.atan2(back ? nx : -nx, back ? nz : -nz) + (roll(a, b, 0xc1) - 0.5) * 0.05, (back ? 0 : HOW.ahead) + roll(a, b, 0x15));
      }
      s += n * BAY.wide + 0.5;
    }
  }
  yards?.({ rows, ground: g, way, taken });
  if (roads) kerbs(sheet, g, roads, shut, stands);
  return { stands: Float32Array.from(stands), stripes: Float32Array.from(stripes) };
}

/** Vehicles left at the kerb: in one-way streets that have the room for it and no sign against it; and the taxis that wait. */
function kerbs(sheet: Sheet, g: Uint8Array, roads: Roads, shut: readonly Strip[], out: number[]) {
  const x0 = sheet.i * SHEET, z0 = sheet.j * SHEET, signs: number[] = [], stops: number[] = [], bars: number[] = [], p: Spot = [0, 0, 0, 1];
  let marks: Marks | undefined;
  sheet.tiles.forEach((t, k) => {
    if (!t) return;
    const X = x0 + (k % PER) * TILE, Z = z0 + Math.floor(k / PER) * TILE;
    for (const q of t.props) if (q.t === PROP.sign && q.p === SIGN.noParking) signs.push(X + q.x / 100, Z + q.z / 100);
    else if (q.t === PROP.busStop) stops.push(X + q.x / 100, Z + q.z / 100);
    for (const b of t.bars) bars.push(X + b.x / 100, Z + b.z / 100);
  });
  const clear = (list: number[], by: number, x: number, z: number, r: number) => {
    for (let i = 0; i < list.length; i += by) if (sq(list[i] - x) + sq(list[i + 1] - z) < r * r) return false;
    return true;
  };
  /** whether one can stand there, its nose along dx, dz and the kerb on its left */
  const room = (x: number, z: number, dx: number, dz: number) => {
    if (x < x0 || z < z0 || x >= x0 + SHEET || z >= z0 + SHEET || !clear(bars, 2, x, z, CROSS + 4) || !clear(stops, 2, x, z, STOP + 4)) return false;
    const at = (a: number, b: number) => {
      const u = Math.floor((x - x0 + dx * a - dz * b) / CELL), v = Math.floor((z - z0 + dz * a + dx * b) / CELL);
      return u < 0 || v < 0 || u >= N || v >= N ? SHUT : g[v * N + u];
    };
    for (let a = -2.8; a <= 2.8; a += 0.4) {
      // the road under it and beside it; and it does not stand before a way into a yard
      for (let b = -0.7; b < 0.92 + PASS; b += 0.45) if (at(a, b) !== KIND.road) return false;
      for (let b = -1.6; b > -3.2; b -= 0.5) if (at(a, b) === KIND.tarred) return false;
    }
    return level(sheet.y, x - x0 - dx * 2.4 + dz * 0.9, z - z0 - dz * 2.4 - dx * 0.9, dx, dz, 4.8, 0, 1.8, STEEP);
  };
  // (where nobody waits at any kerb, nobody waits before a station either)
  if ((roads.streets as Ranked[]).some((s) => s.ranks)) for (const [x, z, a, bus] of WAITING) if (x >= x0 && z >= z0 && x < x0 + SHEET && z < z0 + SHEET) out.push(x, z, a, (bus ? BUS : 1) + roll(Math.round(10 * x), Math.round(10 * z), 0x15));
  for (const [n, s] of (roads.streets as Ranked[]).entries()) {
    const wide = (s.l + s.r) / 10, alone = s.oneway && !s.level && !s.link && s.cls === ROAD.street && s.fwd <= 1 && wide >= KERB;
    if (!alone && !s.ranks && !s.drops && !s.strip) continue;
    if (s.line.every((v, i) => (i % 2 ? v < 10 * z0 || v > 10 * (z0 + SHEET) : v < 10 * x0 || v > 10 * (x0 + SHEET)))) continue;
    const c = courseOf(s), end = c.length - s.mb / 10 - 9;
    if (s.ranks) {
      // either way's left kerb
      for (const way of [1, -1]) for (let m = s.ma / 10 + 9, k = 0; m < end; m += RANK.step, k++) {
        const own = 2 * k + (way > 0 ? 0 : 1);
        if (k % RANK.row === RANK.row - 1 || roll(n, way + 8 * Math.floor(k / RANK.row), 0x7c5) >= RANK.rows || roll(n, own, 0x2e9) >= RANK.taken) continue;
        along(c, m, p);
        const dx = way * p[2], dz = way * p[3], o = (way > 0 ? s.l : s.r) / 10 - 0.25 - 0.85, x = p[0] + dz * o, z = p[1] - dx * o;
        if (room(x, z, dx, dz)) out.push(x, z, Math.atan2(dx, dz), 1 + roll(n, own, 0x15));
      }
      continue;
    }
    if (s.drops) {
      for (const way of [1, -1]) for (let m = s.ma / 10 + DROP.off, k = 0; m < c.length - s.mb / 10 - DROP.off; m += DROP.step, k++) {
        const own = 2 * k + (way > 0 ? 0 : 1);
        if (roll(n, own, 0x3d7) >= DROP.taken) continue;
        along(c, m, p);
        const dx = way * p[2], dz = way * p[3], o = (way > 0 ? s.l : s.r) / 10 - 0.25 - 0.9, x = p[0] + dz * o, z = p[1] - dx * o;
        if (room(x, z, dx, dz)) out.push(x, z, Math.atan2(dx, dz), 2 + roll(n, own, 0x15));
      }
      continue;
    }
    if (s.strip) {
      const both = lanesOf(s);
      marks ??= new Marks();
      if (!marks.names.size) marks.add(`${sheet.i}_${sheet.j}`, sheet);
      for (const way of [1, -1]) if (s.strip[way > 0 ? 0 : 1]) for (let m = s.ma / 10 + WAYSIDE.off, k = 0; m < c.length - s.mb / 10 - WAYSIDE.off; m += WAYSIDE.step, k++) {
        const own = 2 * k + (way > 0 ? 0 : 1);
        if (roll(n, way + 8 * Math.floor(k / WAYSIDE.of), 0x6b3) >= WAYSIDE.groups || roll(n, own, 0x1c9) >= WAYSIDE.taken) continue;
        along(c, m, p);
        const dx = way * p[2], dz = way * p[3], l = (way > 0 ? s.l : s.r) / 10, r = (way > 0 ? s.r : s.l) / 10, o = l - 0.25 - 0.9, x = p[0] + dz * o, z = p[1] - dx * o;
        if (!room(x, z, dx, dz)) continue;
        // (the lanes are where their lines are painted, as `Tracks` lays them: also a little before and after)
        const mine = both[way > 0 ? 0 : 1], lanes = [...mine, ...both[way > 0 ? 1 : 0]].map((v) => v * way).sort((a, b) => a - b), first = Math.min(...mine.map((v) => v * way));
        const free = [-15, -10, -5, 0, 5, 10, 15].every((d) => {
          along(c, Math.min(c.length, Math.max(0, m + d)), p);
          const at = lay(lanes, marks!.across(p[0], p[1], way * p[2], way * p[3], Math.max(l, r) + 3), -l, r)[lanes.indexOf(first)];
          return (Number.isNaN(at) ? first : Math.min(at, first + 1)) + o >= WAYSIDE.pass;
        });
        if (free) out.push(x, z, Math.atan2(dx, dz), HOW.stops + roll(n, own, 0x15));
      }
      continue;
    }
    let free = true;
    for (let m = 0; m < c.length && free; m += 4) along(c, m, p), (free = clear(signs, 2, p[0], p[1], wide / 2 + 3));
    if (!free) continue;
    for (let m = s.ma / 10 + 9, k = 0; m < end; m += STEP, k++) {
      if (roll(n, k, 0x5e1) >= ONE_IN) continue;
      along(c, m, p);
      // 25 cm off the left kerb
      const [, , dx, dz] = p, o = s.l / 10 - 0.25 - 0.92, x = p[0] + dz * o, z = p[1] - dx * o;
      // (not in a quarter for people on foot)
      if (shut.some((q) => q.pts.length === 4 && sq(q.pts[0] - x) + sq(q.pts[1] - z) < q.r * q.r && q.pts[0] === q.pts[2])) continue;
      if (room(x, z, dx, dz)) out.push(x, z, Math.atan2(dx, dz), HOW.kerb + roll(n, k, 0x15));
    }
  }
}
