// The ground of one tile as triangles (in a worker; DOM-free). The borders between kinds of ground are kept as edges
// of the triangulation, so a kerb is a line and not a row of steps; between them only as many points of the height
// lattice are used as the shape of the land needs. Raised ground (pavements, lots, islands) gets its own vertices
// along a border and an upright face down to what lies lower. Neighbouring tiles choose the same points on their common
// side, from that side's heights alone, so there is no crack between them.
import Constrainautor from '@kninnug/constrainautor';
import Delaunator from 'delaunator';
import { KIND, LATTICE, POINTS, SHEET, TILE, type Border, type Sheet, type Tile } from './format';
import type { Drops } from './kerbDrops';
import { hash } from './mesh';

const SIDE = TILE * 100, N = TILE / LATTICE, CM = LATTICE * 100;

/** how much a kind of ground stands above the carriageway beside it (m); see `raiseAt` for lots */
export const RAISE: Record<number, number> = {
  [KIND.road]: 0, [KIND.pavement]: 0.15, [KIND.island]: 0.17, [KIND.lot]: 0.1, [KIND.green]: 0.14, [KIND.wood]: 0.14, [KIND.dirt]: 0.08, [KIND.gravel]: 0.1,
  /** (a track's height is that of its rails, which lie on the sleepers a hand over the ballast) */
  [KIND.ballast]: -0.17, [KIND.water]: -0.5, [KIND.void]: 0, [KIND.site]: 0.06, [KIND.air]: 0, [KIND.tarred]: 0.1, [KIND.tiled]: 0.1, [KIND.earth]: 0.1, [KIND.wall]: 0.2,
};
/** a kerb that can be driven over: a lot's edge on a street without pavement */
const LOW = 0.04;
/** … and what is left of one where people cross (cm) */
const FELT = 2;
/** the height a kind has where it meets another */
const raiseAt = (kind: number, other: number) => {
  if (kind === KIND.road || kind === KIND.pavement || kind === KIND.island || kind === KIND.water || kind === KIND.void || kind === KIND.wall || kind === KIND.ballast) return RAISE[kind];
  if (other === KIND.road || other === KIND.void) return LOW;
  if (other === KIND.pavement) return RAISE[KIND.pavement];
  return other === KIND.water ? RAISE[kind] : 0.1;
};

/** heights (cm) over a tile at places given in cm from its corner */
export interface Relief {
  /** lattice point (0 … N) */
  p(i: number, j: number): number;
  at(x: number, z: number): number;
  /** whether its height is known at a lattice point (a bridge's deck reaches only so far); without this it is everywhere */
  has?(i: number, j: number): boolean;
}
/**
 * The way up from a surface at a place, from its slope over 4 m. Beside a wall the lattice jumps: there the side counts
 * that does not.
 */
export function upAt(h: Relief, x: number, z: number): [number, number, number] {
  const y = h.at(x, z), slope = (a: number, b: number) => (Math.abs(a - b) < 45 ? (a + b) / 400 : Math.abs(a) < Math.abs(b) ? a / 200 : b / 200);
  const dx = slope(h.at(x + 200, z) - y, y - h.at(x - 200, z)), dz = slope(h.at(x, z + 200) - y, y - h.at(x, z - 200)), l = Math.hypot(dx, 1, dz);
  return [-dx / l, 1 / l, -dz / l];
}

/** the heights of a sheet read at places of one of its tiles (cm from the tile's corner) */
export class Heights implements Relief {
  private readonly o: number;
  constructor(readonly sheet: Sheet, i: number, j: number) {
    this.o = j * N * POINTS + i * N;
  }
  /** lattice point (0 … N) */
  p(i: number, j: number) {
    return this.sheet.y[this.o + j * POINTS + i];
  }
  /** cm; places a little outside the tile are held at its side where the sheet ends */
  at(x: number, z: number) {
    const u = Math.min(N, Math.max(0, x / CM)), v = Math.min(N, Math.max(0, z / CM)), i = Math.min(N - 1, Math.floor(u)), j = Math.min(N - 1, Math.floor(v)), a = u - i, b = v - j;
    const y = this.sheet.y, k = this.o + j * POINTS + i;
    return (y[k] * (1 - a) + y[k + 1] * a) * (1 - b) + (y[k + POINTS] * (1 - a) + y[k + POINTS + 1] * a) * b;
  }
}
export const tileOf = (sheet: Sheet, k: number): { tile: Tile | null; h: Heights } => ({ tile: sheet.tiles[k], h: new Heights(sheet, k % (SHEET / TILE), Math.floor(k / (SHEET / TILE))) });

export interface GroundMesh {
  /** m from the tile's corner */
  position: Float32Array;
  normal: Float32Array;
  /** KIND per vertex, the same at all three corners of a triangle; upright faces: KERB, and from 40 cm on FACE */
  kind: Uint8Array;
  /**
   * two numbers per vertex: for pavements the way their blocks are laid (rad) and which kind of blocks (0 … 1); for a
   * wall's face the place along it and the height over its foot (m); for a kerb's the place along it, counted as its top
   * is (`paving.ts` `strip`), and how far down from its edge
   */
  way: Float32Array;
  /** a number of its own per vertex (0 … 1), only where there is one: how a kerb's face is painted (`paving.ts` `KERB_DASHED`) */
  shade?: Uint8Array;
  index: Uint32Array;
  /** so many of the indices are what lies and the kerbs; the walls' faces follow (a body meets those as `stops`) */
  lying: number;
  /** where two looks of a pavement or a forecourt meet, or the way it is laid turns: x0, z0, x1, z1 … (cm) */
  seams: number[];
  /** borders that could not be kept as edges (they cross another by a centimetre or two) */
  lost: number;
}
/** a kerb's upright face, among the kinds, and a wall's: beside a street, over water, beside a railway */
export const KERB = 16, FACE = 18, BANK = 19, CUT = 20;
/** m: from here on an upright face is a wall */
const TALL = 0.4;

/** the triangulation itself, kept for laying paint on it */
export interface Mesh2 {
  /** cm */
  x: Float64Array;
  z: Float64Array;
  /** the land's height there (cm), without what a kind stands above it */
  y: Float64Array;
  tri: Uint32Array;
  /** per triangle */
  kind: Uint8Array;
  /** per point and side: how much the kind of a triangle stands above the land at a corner (cm) */
  raise: (point: number, kind: number) => number;
  /** 1 = the ground steps at this point or near it: its heights are its own, not the lattice's */
  own: Uint8Array;
  /** by an edge's two points (p · points + q): how far along its border they lie (cm) */
  along?: Map<number, [number, number]>;
}

/** the points of a side that its profile needs (indices 0 … N), to 2 cm; of a side known in part each stretch by itself, with its ends */
function profile(y: (k: number) => number, tolerance: number, out: number[], has?: (k: number) => boolean) {
  const go = (a: number, b: number) => {
    let worst = tolerance, at = -1;
    for (let k = a + 1; k < b; k++) {
      const d = Math.abs(y(k) - (y(a) + ((y(b) - y(a)) * (k - a)) / (b - a)));
      if (d > worst) (worst = d), (at = k);
    }
    if (at < 0) return;
    go(a, at);
    out.push(at);
    go(at, b);
  };
  if (!has) return go(0, N);
  for (let a = 0; a <= N; a++) {
    if (!has(a)) continue;
    let b = a;
    while (b < N && has(b + 1)) b++;
    if (a > 0) out.push(a);
    go(a, b);
    if (b < N && b > a) out.push(b);
    a = b;
  }
}

export interface GroundOptions {
  /** how far a triangle may leave the land (cm), on streets and elsewhere */
  fine: number;
  coarse: number;
  /** leave the kerbs flat (far tiles) */
  flat?: boolean;
  /** where the kerbs are let down */
  drops?: Drops | null;
  /** x, z pairs (cm inside this tile): retain these samples even when simplifying the relief. */
  points?: readonly number[];
}
// (wheels follow the lattice itself: with 2.5 cm here they stood up to 4 cm over the drawn street or in it)
export const NEAR: GroundOptions = { fine: 1.2, coarse: 7 };

export function triangulate(tile: Pick<Tile, 'mid' | 'borders'>, h: Relief, o: GroundOptions = NEAR): Mesh2 & { borders: Border[]; lost: number } {
  const xs: number[] = [], zs: number[] = [], ys: number[] = [], of = new Map<number, number>();
  const point = (x: number, z: number) => {
    const k = z * 20000 + x;
    let p = of.get(k);
    if (p === undefined) of.set(k, (p = xs.length)), xs.push(x), zs.push(z), ys.push(h.at(x, z));
    return p;
  };
  // the tile's square
  for (const [x, z] of [[0, 0], [SIDE, 0], [SIDE, SIDE], [0, SIDE]]) point(x, z);
  // (where a wall crosses the side: no lattice point right beside it, the drawn border may lie on its other side)
  const side: number[] = [], walls: number[][] = [[], [], [], []];
  for (const b of tile.borders) if (b.y && !b.closed) for (const k of [0, b.pts.length - 2]) {
    const x = b.pts[k], z = b.pts[k + 1];
    if (z === 0) walls[0].push(x);
    if (z === SIDE) walls[1].push(x);
    if (x === 0) walls[2].push(z);
    if (x === SIDE) walls[3].push(z);
  }
  for (const [q, [f, put, has]] of ([
    [(k: number) => h.p(k, 0), (k: number) => point(k * CM, 0), (k: number) => h.has!(k, 0)], [(k: number) => h.p(k, N), (k: number) => point(k * CM, SIDE), (k: number) => h.has!(k, N)],
    [(k: number) => h.p(0, k), (k: number) => point(0, k * CM), (k: number) => h.has!(0, k)], [(k: number) => h.p(N, k), (k: number) => point(SIDE, k * CM), (k: number) => h.has!(N, k)],
  ] as const).entries()) {
    side.length = 0;
    profile(f, o.fine, side, h.has && has);
    for (const k of side) if (walls[q].every((w) => Math.abs(w - k * CM) > 70)) put(k);
  }
  // the borders, cut finer where the land bends under them; the lattice cells they pass through take no lattice point
  const near = new Uint8Array((N + 1) * (N + 1)), edges: number[] = [], edgeKinds: number[] = [], runs: number[] = [], told = new Map<number, number>();
  const segment = (ax: number, az: number, bx: number, bz: number, kinds: number, depth: number, off = 55, from = 0) => {
    const L = Math.hypot(bx - ax, bz - az);
    if (L > 150 && depth < 7 && off === 55) {
      const ya = h.at(ax, az), yb = h.at(bx, bz);
      let worst = o.fine, cut = 0;
      const n = Math.min(24, Math.ceil(L / 100));
      for (let k = 1; k < n; k++) {
        const t = k / n, d = Math.abs(h.at(ax + (bx - ax) * t, az + (bz - az) * t) - ya - (yb - ya) * t);
        if (d > worst) (worst = d), (cut = t);
      }
      if (cut) {
        const mx = Math.round(ax + (bx - ax) * cut), mz = Math.round(az + (bz - az) * cut);
        if ((mx !== ax || mz !== az) && (mx !== bx || mz !== bz)) {
          segment(ax, az, mx, mz, kinds, depth + 1, off, from);
          segment(mx, mz, bx, bz, kinds, depth + 1, off, from + Math.hypot(mx - ax, mz - az));
          return;
        }
      }
    }
    const p = point(ax, az), q = point(bx, bz);
    if (p === q) return;
    // (one that runs along the tile's own side is no border inside it)
    if ((ax === bx && (ax === 0 || ax === SIDE)) || (az === bz && (az === 0 || az === SIDE))) return;
    edges.push(p, q);
    edgeKinds.push(kinds);
    runs.push(from, from + L);
    for (let k = 0, n = Math.ceil(L / 60); k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n, i = Math.round(x / CM), j = Math.round(z / CM);
      if (Math.abs(x - i * CM) < off && Math.abs(z - j * CM) < off) near[j * (N + 1) + i] = 1;
    }
  };
  const borders = o.drops?.borders ?? tile.borders;
  /** stretches of a border that has no heights of its own: its ends, its two kinds, the points put in between */
  const between: { p: number; q: number; sides: [number, number][]; inner: number[] }[] = [];
  for (const b of borders) {
    const n = b.pts.length / 2, kinds = (b.left << 5) | b.right;
    let run = 0;
    for (let k = 0; k + 1 < n + (b.closed ? 1 : 0); k++) {
      const m = (k + 1) % n;
      const first = edges.length;
      segment(b.pts[2 * k], b.pts[2 * k + 1], b.pts[2 * m], b.pts[2 * m + 1], kinds, 0, b.y ? 75 : 55, run);
      if (!b.y && edges.length > first + 2) between.push({ p: edges[first], q: edges[edges.length - 1], sides: [[b.left, b.right], [b.right, b.left]], inner: edges.slice(first + 2).filter((_, i) => i % 2 === 0) });
      run += Math.hypot(b.pts[2 * m] - b.pts[2 * k], b.pts[2 * m + 1] - b.pts[2 * k + 1]);
    }
    if (b.y) for (let k = 0; k < n; k++) {
      const p = point(b.pts[2 * k], b.pts[2 * k + 1]);
      let l = b.y[2 * k], r = b.y[2 * k + 1];
      // (from afar a low step is none)
      if (o.flat && Math.abs(l - r) < 60) l = r = (l + r) / 2;
      for (const [y, a, c] of [[l, b.left, b.right], [r, b.right, b.left]]) {
        const v = y - ys[p] + (o.flat ? 0 : raiseAt(a, c) * 100), q = p * 32 + a, now = told.get(q);
        told.set(q, now === undefined ? v : Math.max(now, v));
      }
    }
  }
  // (where such a stretch goes from one wall's foot to another's, the land's own height between them is that of the bank over the wall: the points in between stood
  // out of the floor there as a free wedge, metres high)
  for (const { p, q, sides, inner } of between) for (const [a, c] of sides) {
    const tp = told.get(p * 32 + a), tq = told.get(q * 32 + a), L = Math.hypot(xs[q] - xs[p], zs[q] - zs[p]) || 1;
    if (tp === undefined || tq === undefined || L > 1200) continue;
    const land = o.flat ? 0 : raiseAt(a, c) * 100;
    if (Math.max(Math.abs(tp - land), Math.abs(tq - land)) < 100) continue;
    for (const i of inner) {
      const t = Math.hypot(xs[i] - xs[p], zs[i] - zs[p]) / L, v = (ys[p] + tp) * (1 - t) + (ys[q] + tq) * t - ys[i];
      if (!told.has(i * 32 + a) && Math.abs(v - land) > 50) told.set(i * 32 + a, v);
    }
  }
  // the lattice points the land needs: coarse ones everywhere, finer ones where the coarser would miss it
  const streets = tile.borders.length > 0 || tile.mid <= KIND.island;
  const limit = streets ? o.fine * 1.4 : o.coarse;
  for (let step = 8; step >= 1; step >>= 1) {
    const s2 = step * 2;
    for (let j = 0; j <= N; j += step) for (let i = 0; i <= N; i += step) {
      if (i === 0 || j === 0 || i === N || j === N || near[j * (N + 1) + i] || (h.has && !h.has(i, j))) continue;
      const ci = i % s2 !== 0, cj = j % s2 !== 0;
      if (step === 8 ? false : !ci && !cj) continue;
      if (step < 8) {
        const i0 = i - (i % s2), j0 = j - (j % s2), i1 = Math.min(N, i0 + s2), j1 = Math.min(N, j0 + s2), a = (i - i0) / (i1 - i0 || 1), b = (j - j0) / (j1 - j0 || 1);
        const flat = (h.p(i0, j0) * (1 - a) + h.p(i1, j0) * a) * (1 - b) + (h.p(i0, j1) * (1 - a) + h.p(i1, j1) * a) * b;
        if (Math.abs(h.p(i, j) - flat) <= limit * (step === 1 ? 1.5 : 1)) continue;
      }
      point(i * CM, j * CM);
    }
  }
  if (o.drops) for (let k = 0; k < o.drops.points.length; k += 2) point(o.drops.points[k], o.drops.points[k + 1]);
  if (o.points) for (let k = 0; k < o.points.length; k += 2) point(o.points[k], o.points[k + 1]);
  const n = xs.length, c = new Float64Array(2 * n);
  for (let k = 0; k < n; k++) (c[2 * k] = xs[k]), (c[2 * k + 1] = zs[k]);
  const del = new Delaunator(c), con = new Constrainautor(del as never);
  let lost = 0;
  const kept: number[] = [];
  for (let e = 0; e < edgeKinds.length; e++) {
    try {
      con.constrainOne(edges[2 * e], edges[2 * e + 1]);
      kept.push(e);
    } catch {
      lost++;
    }
  }
  try {
    con.delaunify();
  } catch {
    lost++;
  }
  const tri = del.triangles, twin = del.halfedges, T = tri.length / 3;

  // ---- which kind each triangle is: that of its piece of the tile, and a piece is what most of the borders round it say
  // (by their length: where two run into each other a corner's few centimetres may say something else)
  const kind = new Uint8Array(T).fill(255), wall = new Map<number, number>(), along = new Map<number, [number, number]>(), next = (e: number) => (e % 3 === 2 ? e - 2 : e + 1);
  for (const e of kept) {
    const p = edges[2 * e], q = edges[2 * e + 1];
    wall.set(p * n + q, edgeKinds[e]);
    wall.set(q * n + p, ((edgeKinds[e] & 31) << 5) | (edgeKinds[e] >> 5));
    along.set(p * n + q, [runs[2 * e], runs[2 * e + 1]]), along.set(q * n + p, [runs[2 * e + 1], runs[2 * e]]);
  }
  /** the kind a border along a triangle's edge gives it; −1: none runs there */
  const given = (e: number) => {
    const a = tri[e], b = tri[next(e)], w = wall.get(a * n + b);
    if (w === undefined) return -1;
    // (the triangle's third corner: on the left of a → b or on the right)
    const c = tri[e % 3 === 0 ? e + 2 : e - 1];
    return (xs[b] - xs[a]) * (zs[c] - zs[a]) - (zs[b] - zs[a]) * (xs[c] - xs[a]) < 0 ? w >> 5 : w & 31;
  };
  // (a border that could not be kept leaves two pieces in one: there only what lies beside a border is sure of itself)
  const sure: number[] = [], votes = new Float64Array(32);
  if (lost) for (let e = 0; e < tri.length; e++) {
    const k = given(e), t = (e / 3) | 0;
    if (k >= 0 && kind[t] === 255) (kind[t] = k), sure.push(t);
  }
  for (let q = 0; q < sure.length; q++) for (let e = 3 * sure[q]; e < 3 * sure[q] + 3; e++) {
    const o = twin[e] < 0 ? -1 : (twin[e] / 3) | 0;
    if (o >= 0 && kind[o] === 255 && !wall.has(tri[e] * n + tri[next(e)])) (kind[o] = kind[sure[q]]), sure.push(o);
  }
  for (let s = 0; s < T; s++) {
    if (kind[s] !== 255) continue;
    const all = [s];
    votes.fill(0);
    kind[s] = tile.mid;
    for (let q = 0; q < all.length; q++) for (let e = 3 * all[q]; e < 3 * all[q] + 3; e++) {
      const k = given(e);
      if (k >= 0) votes[k] += Math.hypot(xs[tri[next(e)]] - xs[tri[e]], zs[tri[next(e)]] - zs[tri[e]]);
      else if (twin[e] >= 0 && kind[(twin[e] / 3) | 0] === 255) (kind[(twin[e] / 3) | 0] = tile.mid), all.push((twin[e] / 3) | 0);
    }
    const most = Math.max(...votes);
    if (most > 0) for (const t of all) kind[t] = votes.indexOf(most);
  }

  // ---- how much each kind stands above the land at a border's points
  // (first where they meet the street's own parts: two parcels' border ends at a kerb as low as the kerb is there)
  const lift = new Map<number, number>(), street = (k: number) => k <= KIND.island || k === KIND.void || k === KIND.water || k === KIND.wall;
  if (!o.flat) for (const inside of [false, true]) {
    const set = inside ? new Set(lift.keys()) : null;
    for (const e of kept) {
      const l = edgeKinds[e] >> 5, r = edgeKinds[e] & 31;
      if ((!street(l) && !street(r)) !== inside) continue;
      for (const p of [edges[2 * e], edges[2 * e + 1]]) for (const [a, b] of [[l, r], [r, l]]) {
        const v = raiseAt(a, b) * 100, k = p * 32 + a, now = lift.get(k);
        if (!set?.has(k)) lift.set(k, now === undefined ? v : Math.max(now, v));
      }
    }
  }
  const down = o.drops ? Float32Array.from(xs, (x, p) => o.drops!.at(x, zs[p])) : null, stands = (p: number, k: number) => {
    const y = lift.get(p * 32 + k) ?? RAISE[k] * 100;
    return down && down[p] && (k === KIND.pavement || k === KIND.island) ? y + (FELT - y) * down[p] : y;
  };
  const raise = (p: number, k: number) => told.get(p * 32 + k) ?? (o.flat ? (k === KIND.water ? -50 : 0) : stands(p, k)), own = new Uint8Array(xs.length);
  for (const q of told.keys()) own[q >> 5] = 1;
  return { x: Float64Array.from(xs), z: Float64Array.from(zs), y: Float64Array.from(ys), tri, kind, raise, own, along, borders: tile.borders, lost };
}

/** what is laid in one piece, and so in one direction: pavements, a forecourt's slabs, a concrete yard */
const BED: Record<number, number> = { [KIND.pavement]: 1, [KIND.island]: 1, [KIND.tiled]: 2, [KIND.lot]: 3 };
/**
 * Which way the blocks of each pavement triangle are laid: along the nearest long kerb, handed on from triangle to
 * triangle, so that one stretch of pavement has one direction (−1: no kerb near). In 64 steps of a quarter turn.
 */
function laid(m: Mesh2, flat: boolean, corner: [number, number], looks?: (x: number, z: number) => number): { way: Int16Array; look: Int8Array } {
  const T = m.kind.length, way = new Int16Array(T).fill(-1), size = new Float32Array(T), look = new Int8Array(T).fill(-1);
  if (flat) return { way, look };
  let front: number[] = [];
  for (let t = 0; t < T; t++) {
    const bed = BED[m.kind[t]];
    if (!bed) continue;
    for (let e = 0; e < 3; e++) {
      const o = beside(m, t, e);
      if (o < 0 || BED[m.kind[o]] === bed) continue;
      // (a parcel's by its side to the street, not by its neighbours')
      const p = m.tri[3 * t + e], q = m.tri[3 * t + ((e + 1) % 3)], dx = m.x[q] - m.x[p], dz = m.z[q] - m.z[p], L = Math.hypot(dx, dz) * (m.kind[o] === KIND.road || (bed > 1 && m.kind[o] === KIND.pavement) ? 1.5 : bed > 1 ? 0.5 : 1);
      if (L < 300 || L <= size[t]) continue;
      size[t] = L;
      const a = (Math.atan2(dz, dx) + 4 * Math.PI) % (Math.PI / 2);
      way[t] = Math.round((a / (Math.PI / 2)) * 64) % 64;
      // (what it is laid with its street says, and its street is the one at its kerb)
      if (looks && bed === 1 && m.kind[o] === KIND.road) look[t] = looks((m.x[p] + m.x[q]) / 2, (m.z[p] + m.z[q]) / 2);
    }
    if (way[t] >= 0) front.push(t);
  }
  // (a forecourt or a yard is laid in one direction throughout: the one most of its sides have)
  const seen = new Uint8Array(T), votes = new Float64Array(64);
  for (let s = 0; s < T; s++) {
    const bed = BED[m.kind[s]];
    if (seen[s] || !bed || bed < 2) continue;
    const all = [s];
    seen[s] = 1;
    votes.fill(0);
    for (let q = 0; q < all.length; q++) {
      const t = all[q];
      if (way[t] >= 0) for (const d of [-1, 0, 1]) votes[(way[t] + d + 64) % 64] += size[t] * (d ? 0.5 : 1);
      for (let e = 0; e < 3; e++) {
        const o = beside(m, t, e);
        if (o >= 0 && !seen[o] && BED[m.kind[o]] === bed) (seen[o] = 1), all.push(o);
      }
    }
    const best = votes.indexOf(Math.max(...votes)), one = bed === 2 ? COURT[Math.floor(seat(m, all, corner, 11) * COURT.length)] : 0;
    for (const t of all) (way[t] = best), (look[t] = one);
  }
  // (the longest kerbs first: a corner's triangles take the street's direction, not a splinter's)
  front = front.filter((t) => BED[m.kind[t]] === 1).sort((a, b) => size[b] - size[a]);
  const handOn = (from: number[], what: Int16Array | Int8Array) => {
    while (from.length) {
      const next: number[] = [];
      for (const t of from) for (let e = 0; e < 3; e++) {
        const o = beside(m, t, e);
        if (o < 0 || what[o] >= 0 || BED[m.kind[o]] !== BED[m.kind[t]]) continue;
        what[o] = what[t];
        next.push(o);
      }
      from = next;
    }
  };
  handOn(front, way), handOn(front.filter((t) => look[t] >= 0), look);
  // (a pavement on no street's edge: all of it alike)
  for (let s = 0; s < T; s++) {
    if (seen[s] || BED[m.kind[s]] !== 1) continue;
    const all = [s];
    seen[s] = 1;
    for (let q = 0; q < all.length; q++) for (let e = 0; e < 3; e++) {
      const o = beside(m, all[q], e);
      if (o >= 0 && !seen[o] && BED[m.kind[o]] === 1) (seen[o] = 1), all.push(o);
    }
    if (all.every((t) => look[t] >= 0)) continue;
    const one = LAID[Math.floor(seat(m, all, corner, 7) * LAID.length)];
    for (const t of all) if (look[t] < 0) look[t] = one;
  }
  return { way, look };
}

/**
 * 0 … 1 for a piece of ground, `all` its triangles, the same in every tile it reaches into: by the middle of the longest stretch
 * where it goes on over the tile's side, which the tile there sees too; else by its first corner.
 */
function seat(m: Mesh2, all: readonly number[], corner: [number, number], salt: number): number {
  const parts: [number, number, number][] = [];
  for (const t of all) for (let e = 0; e < 3; e++) {
    if (beside(m, t, e) >= 0) continue;
    const p = m.tri[3 * t + e], q = m.tri[3 * t + ((e + 1) % 3)], x = Math.abs(m.x[p] - m.x[q]) < 1, side = x ? (m.x[p] < SIDE / 2 ? 0 : 1) : m.z[p] < SIDE / 2 ? 2 : 3;
    if (x || Math.abs(m.z[p] - m.z[q]) < 1) parts.push([side, Math.min(x ? m.z[p] : m.x[p], x ? m.z[q] : m.x[q]), Math.max(x ? m.z[p] : m.x[p], x ? m.z[q] : m.x[q])]);
  }
  parts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let best = [-1, 0, 0], long = 100;
  for (let i = 0; i < parts.length; ) {
    const [side, from] = parts[i];
    let to = parts[i][2];
    for (i++; i < parts.length && parts[i][0] === side && parts[i][1] < to + 2; i++) to = Math.max(to, parts[i][2]);
    if (to - from > long) (long = to - from), (best = [side, from, to]);
  }
  const mid = (best[1] + best[2]) / 200, [cx, cz] = corner, first = m.tri[3 * all[0]];
  const x = best[0] < 0 ? cx + m.x[first] / 100 : best[0] < 2 ? cx + best[0] * TILE : cx + mid, z = best[0] < 0 ? cz + m.z[first] / 100 : best[0] < 2 ? cz + mid : cz + (best[0] - 2) * TILE;
  return hash(Math.floor(x / 3 + 0.5), Math.floor(z / 3 + 0.5), salt);
}

/** the looks of a pavement, two of each kind (`streetFloor.ts` `LAID`; the plain way halves them): 0, 1 square slabs, 2, 3 small blocks, 4, 5 long slabs, 6, 7 asphalt */
const LAID = [2, 0, 4, 1, 3, 2, 5, 0, 2, 4, 3, 6, 1, 2, 4, 7];
/** … and of a forecourt: 0, 1 granite, 2, 3 pale tiles, 4, 5 dark slabs, 6, 7 bricks and small stones */
const COURT = [0, 2, 6, 1, 3, 4, 7, 0, 2, 1, 6, 5];
/** `corner`: the tile's corner in the city (m), for what is laid out over tiles; `paint`: what is painted on a kerb at a place (cm); `looks`: which paving lies along a kerb (`bands.ts` `looksBy`) */
export function groundMesh(m: Mesh2 & { lost: number }, h: Relief, flat = false, corner: [number, number] = [0, 0], paint?: (x: number, z: number) => number, looks?: (x: number, z: number) => number): GroundMesh {
  const n = m.x.length, T = m.kind.length, of = new Map<number, number>(), { way, look } = laid(m, flat, corner, looks), seams: number[] = [];
  const pos: number[] = [], nor: number[] = [], kinds: number[] = [], index: number[] = [], ways: number[] = [];
  const vertex = (p: number, k: number, w = 0, s = 0) => {
    const key = ((p * 32 + k) * 64 + w) * 8 + s;
    let v = of.get(key);
    if (v !== undefined) return v;
    of.set(key, (v = kinds.length));
    const x = m.x[p], z = m.z[p];
    pos.push(x / 100, (m.y[p] + m.raise(p, k)) / 100, z / 100);
    // the land's own slope (over 4 m): the triangles' would show their edges; at a step what its triangles say (below)
    if (k === KIND.water) nor.push(0, 1, 0);
    else if (m.own[p]) nor.push(0, 0, 0);
    else nor.push(...upAt(h, x, z));
    kinds.push(k);
    ways.push((w / 64) * (Math.PI / 2), (s + 0.5) / 8);
    return v;
  };
  // (the triangulation's own way round, checked on the first triangle: up must be the front)
  let turn = false;
  for (let t = 0; t < T; t++) {
    const a = m.tri[3 * t], b = m.tri[3 * t + 1], c = m.tri[3 * t + 2], s = (m.x[b] - m.x[a]) * (m.z[c] - m.z[a]) - (m.z[b] - m.z[a]) * (m.x[c] - m.x[a]);
    if (s === 0) continue;
    turn = s > 0;
    break;
  }
  for (let t = 0; t < T; t++) {
    const k = m.kind[t];
    if (k === KIND.void || k === KIND.air) continue;
    const w = Math.max(0, way[t]), s = Math.max(0, look[t]);
    // (where the blocks are others beside it, or lie another way)
    if (s < 6 && (k === KIND.pavement || k === KIND.tiled)) for (let e = 0; e < 3; e++) {
      const o = beside(m, t, e), turn = Math.abs(way[t] - way[o]);
      if (o > t && m.kind[o] === k && (look[o] !== look[t] || Math.min(turn, 64 - turn) > 2)) for (const p of [m.tri[3 * t + e], m.tri[3 * t + ((e + 1) % 3)]]) seams.push(m.x[p], m.z[p]);
    }
    const a = vertex(m.tri[3 * t], k, w, s), b = vertex(m.tri[3 * t + 1], k, w, s), c = vertex(m.tri[3 * t + 2], k, w, s);
    if (turn) index.push(a, c, b);
    else index.push(a, b, c);
    if (k === KIND.water || !(m.own[m.tri[3 * t]] | m.own[m.tri[3 * t + 1]] | m.own[m.tri[3 * t + 2]])) continue;
    const w1 = tilt(m, t);
    for (const [v, p] of [[a, m.tri[3 * t]], [b, m.tri[3 * t + 1]], [c, m.tri[3 * t + 2]]]) if (m.own[p]) (nor[3 * v] += w1[0]), (nor[3 * v + 1] += w1[1]), (nor[3 * v + 2] += w1[2]);
  }
  for (let v = 0; v < nor.length; v += 3) {
    const l = Math.hypot(nor[v], nor[v + 1], nor[v + 2]);
    if (l > 1e-6) (nor[v] /= l), (nor[v + 1] /= l), (nor[v + 2] /= l);
    else nor[v + 1] = 1;
  }
  // upright faces: every edge between two kinds of which one stands higher
  const faces: number[] = [], painted: number[] = [];
  for (let t = 0; t < T; t++) for (let e = 0; e < 3; e++) {
    const p = m.tri[3 * t + e], q = m.tri[3 * t + ((e + 1) % 3)], k = m.kind[t];
    if (k === KIND.void || k === KIND.air) continue;
    const other = beside(m, t, e);
    if (other < 0 || m.kind[other] === k) continue;
    const o = m.kind[other];
    if (o === KIND.void || o === KIND.air) continue;
    const a1 = m.raise(p, k), b1 = m.raise(q, k), a0 = m.raise(p, o), b0 = m.raise(q, o);
    if (a1 - a0 < 1 && b1 - b0 < 1) continue;
    const v = kinds.length;
    let x0 = m.x[p] / 100, z0 = m.z[p] / 100, x1 = m.x[q] / 100, z1 = m.z[q] / 100, y0 = m.y[p] + a1, y1 = m.y[q] + b1, h0 = a1 - a0, h1 = b1 - b0;
    // outwards, away from triangle t
    const c = m.tri[3 * t + ((e + 2) % 3)], l = Math.hypot(x1 - x0, z1 - z0) || 1, dx = (x1 - x0) / l, dz = (z1 - z0) / l;
    let ox = dz, oz = -dx;
    if ((m.x[c] / 100 - x0) * ox + (m.z[c] / 100 - z0) * oz > 0) (ox = -ox), (oz = -oz);
    // Where the step turns over on the way (this side the higher one at one end, the other at the other), this side's
    // face ends where the two meet. As one crossed face each, the two sides' lay over one another, one of them lit
    // from behind, and stood up over the ground between.
    if (h0 < 0 || h1 < 0) {
      const s = h0 / (h0 - h1), x = x0 + (x1 - x0) * s, z = z0 + (z1 - z0) * s, y = y0 + (y1 - y0) * s;
      if (h0 < 0) (x0 = x), (z0 = z), (y0 = y), (h0 = 0);
      else (x1 = x), (z1 = z), (y1 = y), (h1 = 0);
    }
    pos.push(x0, y0 / 100, z0, x1, y1 / 100, z1, x1, (y1 - h1) / 100 - 0.02, z1, x0, (y0 - h0) / 100 - 0.02, z0);
    const high = Math.max(h0, h1) / 100, u0 = x0 * dx + z0 * dz, u1 = x1 * dx + z1 * dz;
    const face = high <= TALL ? KERB : o === KIND.water ? BANK : o === KIND.ballast || k === KIND.ballast ? CUT : FACE, to = high > TALL ? faces : index;
    for (let i = 0; i < 4; i++) nor.push(ox, 0, oz), kinds.push(face);
    if (paint && face === KERB && o === KIND.road && (k === KIND.pavement || k === KIND.island)) {
      const code = paint((m.x[p] + m.x[q]) / 2, (m.z[p] + m.z[q]) / 2);
      if (code) painted.push(v, code);
    }
    if (high > TALL) ways.push(u0, h0 / 100, u1, h1 / 100, u1, 0, u0, 0);
    else {
      const [r0, r1] = m.along?.get(p * n + q) ?? [u0 * 100, u1 * 100];
      ways.push(r0 / 100, 0, r1 / 100, 0, r1 / 100, h1 / 100 + 0.02, r0 / 100, h0 / 100 + 0.02);
    }
    // (front face outwards: (x1 − x0) × down · out > 0?)
    const front = dz * ox - dx * oz > 0;
    if (front) to.push(v, v + 1, v + 2, v, v + 2, v + 3);
    else to.push(v, v + 2, v + 1, v, v + 3, v + 2);
  }
  const lying = index.length;
  for (const v of faces) index.push(v);
  let shade: Uint8Array | undefined;
  if (painted.length) {
    shade = new Uint8Array(kinds.length);
    for (let i = 0; i < painted.length; i += 2) shade.fill(Math.round(painted[i + 1] * 255), painted[i], painted[i] + 4);
  }
  return { position: Float32Array.from(pos), normal: Float32Array.from(nor), kind: Uint8Array.from(kinds), way: Float32Array.from(ways), shade, index: Uint32Array.from(index), lying, seams, lost: m.lost };
}

/** Calls `put` for every cell of a raster (`n` × `n` over the tile) whose middle lies in triangle `t`: cell, place (cm), weights of the second and third corner. */
export function overCells(m: Mesh2, t: number, n: number, put: (q: number, x: number, z: number, u: number, v: number) => void) {
  const step = SIDE / n, a = m.tri[3 * t], b = m.tri[3 * t + 1], c = m.tri[3 * t + 2];
  const ax = m.x[a], az = m.z[a], bx = m.x[b], bz = m.z[b], cx = m.x[c], cz = m.z[c], D = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  if (!D) return;
  for (let j = Math.max(0, Math.ceil(Math.min(az, bz, cz) / step - 0.5)); j <= Math.min(n - 1, Math.floor(Math.max(az, bz, cz) / step - 0.5)); j++) {
    const z = (j + 0.5) * step;
    // the stretch of this row inside the triangle
    let x0 = Infinity, x1 = -Infinity;
    for (const [px, pz, qx, qz] of [[ax, az, bx, bz], [bx, bz, cx, cz], [cx, cz, ax, az]]) {
      if (pz === qz || z < Math.min(pz, qz) || z > Math.max(pz, qz)) continue;
      const x = px + ((qx - px) * (z - pz)) / (qz - pz);
      (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x));
    }
    for (let i = Math.max(0, Math.ceil(x0 / step - 0.5)); i <= Math.min(n - 1, Math.floor(x1 / step - 0.5)); i++) {
      const x = (i + 0.5) * step;
      put(j * n + i, x, z, ((x - ax) * (cz - az) - (z - az) * (cx - ax)) / D, ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / D);
    }
  }
}
/** the lattice may bend this much under a face before the face's own height counts (cm) */
const BENT = 5;
/**
 * How a triangle's surface lies over the lattice (cm): `up` as its kind of ground stands above it, `off` how far the
 * face itself lies off it. That counts beside a step (`own`), and wherever a corner of the lattice under it is another
 * street's: the lattice bends there, the face does not.
 */
export function standing(m: Mesh2, h: Relief, t: number) {
  const k = m.kind[t], [a, b, c] = [m.tri[3 * t], m.tri[3 * t + 1], m.tri[3 * t + 2]], own = !!(m.own[a] | m.own[b] | m.own[c]);
  const ra = m.raise(a, k), rb = m.raise(b, k), rc = m.raise(c, k), ya = m.y[a], yb = m.y[b], yc = m.y[c];
  return {
    own,
    up: (u: number, v: number) => ra + (rb - ra) * u + (rc - ra) * v,
    off: (x: number, z: number, u: number, v: number) => {
      const d = ya + (yb - ya) * u + (yc - ya) * v - h.at(x, z);
      return own || Math.abs(d) > BENT ? d : 0;
    },
  };
}

/** the way up from one triangle as it lies, as long as it is wide (cm²) */
export function tilt(m: Mesh2, t: number): [number, number, number] {
  const k = m.kind[t], [a, b, c] = [m.tri[3 * t], m.tri[3 * t + 1], m.tri[3 * t + 2]], y = (p: number) => m.y[p] + m.raise(p, k);
  const ux = m.x[b] - m.x[a], uy = y(b) - y(a), uz = m.z[b] - m.z[a], vx = m.x[c] - m.x[a], vy = y(c) - y(a), vz = m.z[c] - m.z[a];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  return ny < 0 ? [-nx, -ny, -nz] : [nx, ny, nz];
}

const twins = new WeakMap<object, Int32Array>();
/** the triangle on the other side of edge `e` of triangle `t`, −1 at the tile's side */
export function beside(m: Mesh2, t: number, e: number) {
  let w = twins.get(m);
  if (!w) {
    const n = m.x.length, seen = new Map<number, number>();
    w = new Int32Array(m.tri.length).fill(-1);
    for (let k = 0; k < m.tri.length; k++) {
      const a = m.tri[k], b = m.tri[k % 3 === 2 ? k - 2 : k + 1], o = seen.get(b * n + a);
      if (o === undefined) seen.set(a * n + b, k);
      else (w[k] = (o / 3) | 0), (w[o] = (k / 3) | 0);
    }
    twins.set(m, w);
  }
  return w[3 * t + e];
}
