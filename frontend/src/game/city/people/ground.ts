// The ground as people on foot see it: a sheet of the survey and what lies round it, cell by cell, everything that
// stands in the way with its true size, and the edges of the carriageways as unbroken lines. DOM-free, for the
// people's worker; worked out from the sheets alone, so everybody finds the same.
//
// Whatever decides who is where (`trips.ts`) is made of + − × ÷ and Math.sqrt only, here too: these come out the same
// to the last bit in every browser, a sine or `Math.hypot` need not.
import { KIND, LATTICE, LEVEL, PART, PER, POINTS, PROP, ROAD, RUN, SHEET, SIGN, TILE, USE, fill, type Bar, type Building, type Part, type Roads, type Sheet, type Street, type Tile } from '../format';
import { CLOSED } from '../traffic/fleet';
import { oiwakePosts } from '../southeastLot';
import { hasLDeck, lDeckBodies, type Edge as Foot } from '../lDeckPlan';
import { halcBodies, hasHalcWalk } from '../lDeckFrontPlan';
import { gateCorners, gateParts, gyoenRuns } from '../gyoenLot';
import { markerAt, nose, verge, yotsuyaSplit } from '../yotsuyaSplitLot';
import { crowns, refuge, signposts, wall, yotsuyaCurb } from '../yotsuyaCurbLot';
import { displayLot } from '../gyoenDisplayLot';
import { cabinet, crown, east as vergeEast, front as vergeFront, plate, yotsuyaVerge } from '../yotsuyaVergeLot';
import { gyoenIsland, islandRail } from '../gyoenIslandLot';
import { nichome, NICHOME } from '../nichomeLot';
import { yotsuya, yotsuyaDoor } from '../yotsuyaLot';
import { fireDoor, fireMuseum } from '../fireMuseumLot';
import { along, courseOf, sq, type Spot } from '../traffic/paths';
import { STEEP } from '../traffic/parking';
import { roll } from '../traffic/timetable';
import { omeBodies, omePavement, omeProp, omeWalks } from '../omePlan';
import { yanagiAt } from '../yanagiPlan';
import { arcadeOf, columnAt } from '../omoidePlan';
import { stationBodies } from '../stations';
import { narukoDoor } from '../narukoLot';
import { narukoEdges } from '../narukoRoads';
import { RING } from '../signRingPlan';
import { isKeio, KEIO_POST } from '../keioPlan';
import { footway, hasPassage, marker, railings } from '../tsunohazuPassage';

/** the raster's cells (m); tiles round the sheet; the window's side in m and in cells */
export const CELL = 0.5, RIM = 1, SIDE = SHEET + 2 * RIM * TILE, N = SIDE / CELL;
/** a cell of the raster under a building */
export const BUILT = 100;
/** the grid what stands there is filed in (m), and how far off it is still known (m) */
const FILE = 2, REACH = 1.2, F = SIDE / FILE;
/** m²: rays run a metre from each other: what stands between two of them is seen by both as if it were so much bigger */
const BETWEEN = 0.2;

/** what stands in the way: walls of houses, guard pipes, hedges, walls and fences of yards, posts and other small things, the walls of stairs and shelters, parked vehicles, the walls where the ground steps */
export const BODY = { wall: 0, rail: 1, hedge: 2, fence: 3, post: 4, low: 5, car: 6, step: 7 } as const;

export const far = (x: number, z: number) => Math.sqrt(x * x + z * z);
/** sine and cosine of a heading of 1/256 turns, the same in every browser */
const SINES = Array.from({ length: 256 }, (_, a) => {
  // (into the first eighth of a turn, then the series)
  const sine = (k: number): number => {
    k = ((k % 256) + 256) % 256;
    if (k >= 128) return -sine(k - 128);
    if (k > 64) k = 128 - k;
    const x = (k * 3.141592653589793) / 128, q = x * x;
    return x * (1 - (q / 6) * (1 - (q / 20) * (1 - (q / 42) * (1 - (q / 72) * (1 - (q / 110) * (1 - (q / 156) * (1 - q / 210)))))));
  };
  return [sine(a), sine(a + 64)] as const;
});
export const heading = (a: number): readonly [number, number] => SINES[a & 255];

/** the edge of a carriageway, the block on the left of the way it runs: x, z (m from the window's corner), the kind of ground beside each stretch */
export interface Edge {
  x: Float64Array;
  z: Float64Array;
  kind: Uint8Array;
  closed: boolean;
}
export interface Zebra {
  x: number;
  z: number;
  /** the way across the road, half its length (m), how wide it is */
  ux: number;
  uz: number;
  half: number;
  wide: number;
}
/** a light for people: where it stands, the way it looks (across the road), its controller and phase */
export interface Light {
  x: number;
  z: number;
  fx: number;
  fz: number;
  controller: number;
  phase: 0 | 1;
}
/** stairs to the underground: where one steps in, and the way down */
export interface Stairs {
  x: number;
  z: number;
  dx: number;
  dz: number;
}

/** radii of what stands in the streets (`street.ts`), by PROP; the pieces by their number */
const POST: Record<number, number> = { [PROP.signal]: 0.12, [PROP.walkSignal]: 0.07, [PROP.lamp]: 0.12, [PROP.pole]: 0.19, [PROP.tree]: 0.3, [PROP.sign]: 0.05, [PROP.guide]: 0.16, [PROP.gate]: 0.2, [PROP.busStop]: 0.26 };
const PIECE = [0.07, 0.28, 0.05, 0.45, 0.5, 0.25, 0.1, 0.5, 0.3];
/** m: so far into the stairs of the underground one still goes */
export const DOWN = 1.5;
/** half the length of those that are long (rack, bench, planter): across the way they face */
const LONG: Record<number, number> = { 4: 0.7, 5: 0.6, 8: 0.5 };

/** cm: from which height on a step in the ground is a wall to whoever walks (the kerb cars of `parking.ts` do not know of it) */
const STEP = 35;
/** vehicles left at the kerb: the same places as `traffic/parking.ts` `kerbs` finds (a vitest compares), without the yards' */
const KERB = { wide: 6.8, step: 6.5, oneIn: 0.2, cross: 5, stop: 10, pass: 3.6 };

/** the streets as people see them: which the traffic uses, filed by place (once for the whole city) */
export class Streets {
  /** 1 where vehicles of the town drive (`traffic/paths.ts` `weave`) */
  readonly driven: Uint8Array;
  /** by street: least x and z, most x and z (m) */
  private readonly box: Float64Array;
  private readonly cells = new Map<number, number[]>();
  private static readonly C = 32;
  readonly roads: Roads;
  constructor(roads: Roads) {
    this.roads = narukoEdges(roads);
    const { streets } = this.roads, C = Streets.C;
    (this.driven = new Uint8Array(streets.length)), (this.box = new Float64Array(4 * streets.length));
    streets.forEach((s, i) => {
      this.driven[i] = drives(s) ? 1 : 0;
      const l = s.line, xs = l.filter((_, k) => !(k & 1)), zs = l.filter((_, k) => k & 1);
      this.box.set([Math.min(...xs) / 10, Math.min(...zs) / 10, Math.max(...xs) / 10, Math.max(...zs) / 10], 4 * i);
      for (let k = 2; k < l.length; k += 2) {
        const ax = l[k - 2] / 10, az = l[k - 1] / 10, bx = l[k] / 10, bz = l[k + 1] / 10, r = Math.max(s.l, s.r) / 10 + 3;
        for (let j = Math.floor((Math.min(az, bz) - r) / C); j <= Math.floor((Math.max(az, bz) + r) / C); j++) for (let q = Math.floor((Math.min(ax, bx) - r) / C); q <= Math.floor((Math.max(ax, bx) + r) / C); q++) {
          const key = j * 4096 + q, at = this.cells.get(key);
          if (at) at.push(i, k);
          else this.cells.set(key, [i, k]);
        }
      }
    });
  }
  /** whether a street comes near a window (m, city) */
  reaches(street: number, x: number, z: number, side: number, r: number) {
    const b = this.box, o = 4 * street;
    return b[o] < x + side + r && b[o + 1] < z + side + r && b[o + 2] > x - r && b[o + 3] > z - r;
  }
  /** calls `f` for every stretch of a street near a place: the street, the stretch's ends (m) */
  near(x: number, z: number, f: (street: number, ax: number, az: number, bx: number, bz: number) => void) {
    const at = this.cells.get(Math.floor(z / Streets.C) * 4096 + Math.floor(x / Streets.C));
    if (at) for (let i = 0; i < at.length; i += 2) {
      const l = this.roads.streets[at[i]].line, k = at[i + 1];
      f(at[i], l[k - 2] / 10, l[k - 1] / 10, l[k] / 10, l[k + 1] / 10);
    }
  }
}
/** whether a place (m, city) lies in a quarter no vehicle drives in: people walk on the carriageways there */
export const inClosed = (x: number, z: number) => CLOSED.some((q) => far(x - q.x, z - q.z) < q.r);
function drives(s: Street) {
  if (s.cls < ROAD.street) return false;
  if (s.cls > ROAD.street) return true;
  const c = courseOf(s), m = along(c, c.length / 2);
  return !inClosed(m[0], m[1]) && (s.l + s.r) / 10 >= (s.oneway ? 4.4 : 6);
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

export class Ground {
  /** the window's corner (m, city) */
  readonly x0: number;
  readonly z0: number;
  /** KIND or BUILT, cell by cell; 1 on the carriageways of the town's traffic, 0 on those nobody drives on (and beside them) */
  readonly kinds = new Uint8Array(N * N).fill(KIND.void);
  readonly busy = new Uint8Array(N * N);
  /** what stands there: BODY, its ends (m from the corner; the same twice: round), its radius, the house it belongs to (index into `houses`, −1) and that house's wall */
  readonly type: number[] = [];
  readonly body: number[] = [];
  readonly house: number[] = [];
  readonly wall: number[] = [];
  readonly houses: Building[] = [];
  /** the corner of each house's tile (x, z) */
  private readonly corner: number[] = [];
  readonly edges: Edge[] = [];
  readonly passages: Pick<Edge, 'x' | 'z'>[] = [];
  readonly zebras: Zebra[] = [];
  readonly lights: Light[] = [];
  readonly stairs: Stairs[] = [];
  /** by FILE cell: where its bodies begin in `list` */
  private readonly at = new Int32Array(F * F + 1);
  private list = new Int32Array(0);
  private seen = new Int32Array(0);
  private stamp = 0;

  /** `sheet(i, j)`: the survey's sheets, null where there is none */
  constructor(readonly i: number, readonly j: number, sheet: (i: number, j: number) => Sheet | null, streets: Streets) {
    (this.x0 = i * SHEET - RIM * TILE), (this.z0 = j * SHEET - RIM * TILE);
    const tiles: { t: Tile; route: Tile; X: number; Z: number }[] = [], n = SIDE / TILE;
    for (let q = 0; q < n; q++) for (let p = 0; p < n; p++) {
      const ti = i * PER - RIM + p, tj = j * PER - RIM + q, s = sheet(Math.floor(ti / PER), Math.floor(tj / PER));
      const k = mod(tj, PER) * PER + mod(ti, PER), t = s?.tiles[k];
      if (s && t) {
        // The new paving leads to a separate channel without a controller.
        // Keep sampling the existing route round the garage to the doors.
        const route = omePavement(yotsuyaSplit(t, ti * TILE, tj * TILE), ti * TILE, tj * TILE);
        const civic = yotsuyaCurb(route, ti * TILE, tj * TILE);
        tiles.push({ t: yotsuyaVerge(s, k, civic), route, X: p * TILE, Z: q * TILE });
      }
    }
    for (const { t, X, Z } of tiles) {
      Ground.paint(t, this.kinds, N, X / CELL, Z / CELL);
      const yanagi = yanagiAt(t);
      if (yanagi) for (let i = 1; i < yanagi.bank.length; i++) {
        const [a,b] = yanagi.bank[i-1], [c,d] = yanagi.bank[i];
        this.put(BODY.fence, a + 1024 + X, b - yanagi.z0 + Z, c + 1024 + X, d - yanagi.z0 + Z, 0.09);
      }
      const arcade = arcadeOf(t);
      if (arcade) for (const post of arcade.columns) {
        const [u, v] = columnAt(post), x = u + 1024 + X, z = v - arcade.z0 + Z;
        this.put(BODY.post, x, z, x, z, 0.15);
      }
    }
    // (houses reach over the border of the tile they are filed in, some by a tile's length: those round the window count too)
    for (let q = -1; q <= n; q++) for (let p = -1; p <= n; p++) {
      const ti = i * PER - RIM + p, tj = j * PER - RIM + q, X = p * TILE, Z = q * TILE, out = p < 0 || q < 0 || p === n || q === n;
      for (const b of sheet(Math.floor(ti / PER), Math.floor(tj / PER))?.tiles[mod(tj, PER) * PER + mod(ti, PER)]?.buildings ?? []) {
        if (b.build === 3 || (out && !b.ring.some((v, k) => (k & 1 ? v / 100 + Z > 0 && v / 100 + Z < SIDE : v / 100 + X > 0 && v / 100 + X < SIDE)))) continue;
        fill(b.ring, CELL, N, N, (u, v) => void (this.kinds[v * N + u] = BUILT), 0.01, X, Z);
        this.build(b, X, Z);
      }
    }
    this.trace(tiles);
    const signs: number[] = [], stops: number[] = [], bars: number[] = [];
    for (const { t, X, Z } of tiles) this.stand(t, X, Z, signs, stops, bars);
    stationBodies(heading, (ax, az, bx, bz, r) => {
      if (ax > this.x0 && az > this.z0 && ax < this.x0 + SIDE && az < this.z0 + SIDE) this.put(BODY.low, ax - this.x0, az - this.z0, bx - this.x0, bz - this.z0, r);
    });
    this.park(streets, sheet, signs, stops, bars);
    // (after the vehicles at the kerbs: `traffic/parking.ts`, which finds the same ones, does not ask about columns, and none stands near one)
    for (const { t, X, Z } of tiles) for (const part of t.parts) if (part.t === PART.pier && !(omeProp(this.x0 + X, part) && omeWalks(this.x0 + X, this.z0 + Z, t))) this.column(part, X, Z);
    this.sort();
    this.drive(streets);
  }

  /** Marks the carriageways the traffic uses: all but those of the streets it does not (with their corners). */
  private drive(streets: Streets) {
    const { x0, z0, kinds, busy } = this, QUIET = 2;
    for (const mark of [1, QUIET]) for (const [n, s] of streets.roads.streets.entries()) {
      if (streets.driven[n] !== mark % 2 || s.level !== LEVEL.ground || !streets.reaches(n, x0, z0, SIDE, 30)) continue;
      const l = s.line, more = mark === QUIET ? 2.5 : 0.5, R = Math.max(s.l, s.r) / 10 + more;
      for (let k = 2; k < l.length; k += 2) {
        const ax = l[k - 2] / 10 - x0, az = l[k - 1] / 10 - z0, dx = l[k] / 10 - x0 - ax, dz = l[k + 1] / 10 - z0 - az, L = dx * dx + dz * dz;
        if (!L) continue;
        const i0 = Math.max(0, Math.floor((Math.min(0, dx) + ax - R) / CELL)), i1 = Math.min(N - 1, Math.floor((Math.max(0, dx) + ax + R) / CELL)), j1 = Math.min(N - 1, Math.floor((Math.max(0, dz) + az + R) / CELL));
        const half = dz ? (R * far(dx, dz)) / Math.abs(dz) : 1e9;
        for (let j = Math.max(0, Math.floor((Math.min(0, dz) + az - R) / CELL)); j <= j1; j++) {
          // (only the part of the row that lies beside its line)
          const pz = (j + 0.5) * CELL - az, mid = dz ? ax + (dx * pz) / dz : ax, e = Math.min(i1, Math.floor((mid + half) / CELL));
          for (let i = Math.max(i0, Math.floor((mid - half) / CELL)); i <= e; i++) {
            if (kinds[j * N + i] !== KIND.road || busy[j * N + i]) continue;
            const px = (i + 0.5) * CELL - ax, f = Math.min(1, Math.max(0, (px * dx + pz * dz) / L)), ex = px - dx * f, ez = pz - dz * f, r = (ex * dz - ez * dx > 0 ? s.l : s.r) / 10 + more;
            if (ex * ex + ez * ez < r * r) busy[j * N + i] = mark;
          }
        }
      }
    }
    // (what belongs to no street is a bay of one that is driven on, but in the lanes that are closed to vehicles)
    for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) if (busy[k] !== 1) busy[k] = kinds[k] === KIND.road && !busy[k] && !inClosed(x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL) ? 1 : 0;
  }

  /** the kinds of a tile: along every row from border to border */
  static paint(t: Tile, kinds: Uint8Array, stride: number, ox = 0, oz = 0) {
    const T = TILE / CELL, C = 100 * CELL, rows: number[][] = Array.from({ length: T }, () => []), side: number[] = [];
    for (const { pts: p, closed, left, right } of t.borders) {
      const n = p.length / 2;
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const j = (i + 1) % n, ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * j], bz = p[2 * j + 1];
        // (down the first column, for the rows no border crosses)
        if (Math.min(ax, bx) <= C / 2 && Math.max(ax, bx) > C / 2) side.push(az + ((bz - az) * (C / 2 - ax)) / (bx - ax), bx > ax ? right : left, bx > ax ? left : right, (bz - az) / (bx - ax));
        if (az === bz) continue;
        const down = bz > az, slope = (bx - ax) / (bz - az), z1 = Math.min(T - 1, Math.ceil(Math.max(az, bz) / C - 0.5) - 1);
        for (let r = Math.max(0, Math.ceil(Math.min(az, bz) / C - 0.5)); r <= z1; r++) rows[r].push(ax + ((bx - ax) * ((r + 0.5) * C - az)) / (bz - az), down ? left : right, down ? right : left, slope);
      }
    }
    // At a vertex on the scan line we include edges that go on below
    // it, not those ending here. For a tie in x, therefore, take the
    // order just below it (increasing dx/dz). Likewise just right of
    // the first column. Otherwise file order may paint an entire span
    // with the kind inside a pointed wedge, e.g. south of 大ガード.
    const sorted = (a: number[]) => {
      const order: number[] = [];
      for (let i = 0; i < a.length; i += 4) {
        let k = order.length;
        while (k) {
          const j = order[k - 1];
          if (a[j] < a[i] || (a[j] === a[i] && a[j + 3] <= a[i + 3])) break;
          order[k--] = j;
        }
        order[k] = i;
      }
      return order;
    }, down = sorted(side), any = rows.find((r) => r.length);
    let e = 0, first = down.length ? side[down[0] + 2] : any ? any[sorted(any)[0] + 2] : t.mid;
    for (let r = 0; r < T; r++) {
      while (e < down.length && side[down[e]] <= (r + 0.5) * C) first = side[down[e++] + 1];
      const row = rows[r], o = (oz + r) * stride + ox, order = sorted(row);
      let k = 0, c = 0, kind = order.length ? row[order[0] + 2] : first;
      while (c < T) {
        while (k < order.length && row[order[k]] <= (c + 0.5) * C) kind = row[order[k++] + 1];
        const to = k < order.length ? Math.min(T, Math.max(c + 1, Math.ceil(row[order[k]] / C - 0.5))) : T;
        kinds.fill(kind, o + c, o + to);
        c = to;
      }
    }
  }

  /** Joins the borders of the carriageways from tile to tile: they meet to the centimetre. */
  private trace(tiles: { route: Tile; X: number; Z: number }[]) {
    interface Piece { p: number[]; kind: number; used: boolean }
    const pieces: Piece[] = [], from = new Map<number, Piece[]>(), into = new Map<number, number>(), key = (x: number, z: number) => x * 131072 + z;
    for (const { route, X, Z } of tiles) for (const b of route.borders) {
      // A raised divider occupied by metalwork or planting has no
      // path around its rim. Keep its surface and all the obstacles.
      if (b === nose || b === verge) continue;
      if ((b.left === KIND.road) === (b.right === KIND.road)) continue;
      const n = b.pts.length / 2, p: number[] = [], back = b.left === KIND.road;
      for (let i = 0; i < n; i++) {
        const q = back ? n - 1 - i : i;
        p.push(100 * X + b.pts[2 * q], 100 * Z + b.pts[2 * q + 1]);
      }
      if (b.closed) p.push(p[0], p[1]);
      const piece = { p, kind: back ? b.right : b.left, used: false }, k = key(p[0], p[1]), at = from.get(k), e = key(p[p.length - 2], p[p.length - 1]);
      pieces.push(piece), into.set(e, (into.get(e) ?? 0) + 1);
      if (at) at.push(piece);
      else from.set(k, [piece]);
    }
    const run = (first: Piece) => {
      const x: number[] = [first.p[0] / 100], z: number[] = [first.p[1] / 100], kind: number[] = [];
      let q: Piece | undefined = first;
      while (q) {
        q.used = true;
        for (let i = 2; i < q.p.length; i += 2) x.push(q.p[i] / 100), z.push(q.p[i + 1] / 100), kind.push(q.kind);
        q = from.get(key(q.p[q.p.length - 2], q.p[q.p.length - 1]))?.find((o) => !o.used);
      }
      const n = x.length, closed = n > 3 && x[0] === x[n - 1] && z[0] === z[n - 1];
      this.edges.push({ x: Float64Array.from(x), z: Float64Array.from(z), kind: Uint8Array.from(kind), closed });
    };
    // (first those that come in over the window's rim, then the rings)
    for (const q of pieces) if (!q.used && !into.has(key(q.p[0], q.p[1]))) run(q);
    for (const q of pieces) if (!q.used) run(q);
  }

  private put(type: number, ax: number, az: number, bx: number, bz: number, r: number, house = -1, wall = 0) {
    this.type.push(type), this.body.push(ax, az, bx, bz, r), this.house.push(house), this.wall.push(wall);
  }
  /** a house's walls */
  private build(b: Building, X: number, Z: number) {
    const p = b.ring, n = p.length / 2, h = this.houses.push(b) - 1;
    this.corner.push(X, Z);
    if (isKeio(b)) {
      const pier = KEIO_POST;
      fill(pier, CELL, N, N, (u, v) => void (this.kinds[v * N + u] = BUILT), 0.01, X, Z);
      for (let i = 0; i < pier.length; i += 2) {
        const j = (i + 2) % pier.length;
        this.put(BODY.post, X + pier[i] / 100, Z + pier[i + 1] / 100, X + pier[j] / 100, Z + pier[j + 1] / 100, 0);
      }
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.put(BODY.wall, X + p[2 * i] / 100, Z + p[2 * i + 1] / 100, X + p[2 * j] / 100, Z + p[2 * j + 1] / 100, 0, h, i);
    }
  }
  /** A column of a bridge with its footing, as the page draws it (`pier` in `bridges.ts`): they all stand on the land. */
  private column({ p: [turn, square, w, l, look, base], pts }: Part, X: number, Z: number) {
    const x = X + pts[0] / 100, z = Z + pts[1] / 100, [s, c] = heading(turn);
    if (!square) return this.put(BODY.post, x, z, x, z, w / 20);
    // (the footing's corners are cut off: past one of them a pavement is wide enough or not)
    const W = w / 20 + (base ? 0.5 : 0.22), L = l / 20 + (base ? 0.9 : 0.22), cut = base ? 0.4 : look === 1 ? 0.12 : 0.18, at = (u: number, v: number): [number, number] => [x - c * u + s * v, z + s * u + c * v];
    const corners = [at(W, cut - L), at(W, L - cut), at(W - cut, L), at(cut - W, L), at(-W, L - cut), at(-W, cut - L), at(cut - W, -L), at(W - cut, -L)];
    corners.forEach((p, i) => this.put(BODY.post, ...p, ...corners[(i + 1) % 8], 0));
    // (and what lies between its faces: the broad ones are wider than anybody keeps away from a line)
    if (W < L) this.put(BODY.post, ...at(0, W - L), ...at(0, L - W), W);
    else this.put(BODY.post, ...at(L - W, 0), ...at(W - L, 0), L);
  }
  /** What stands on a tile. */
  private stand(t: Tile, X: number, Z: number, signs: number[], stops: number[], bars: number[]) {
    if (X + this.x0 === -1024 && Z + this.z0 === 768 && X + 2 * TILE <= SIDE && hasPassage(t)) {
      this.passages.push({
        x: Float64Array.from(footway, ([x]) => x - this.x0),
        z: Float64Array.from(footway, ([, z]) => z - this.z0),
      });
    }
    if (X + this.x0 === -896 && Z + this.z0 === 768 && hasPassage(t)) {
      for (const [x,z,u,v] of railings) this.put(BODY.rail, X+x, Z+z, X+u, Z+v, .068);
      const { x, z, half, depth } = marker;
      this.put(BODY.post, X+x, Z+z-half+depth, X+x, Z+z+half-depth, depth+.032);
    }
    const west = hasLDeck(this.x0 + X, this.z0 + Z, t), east = hasHalcWalk(this.x0 + X, this.z0 + Z, t);
    if (west || east) {
      const edge: Foot = (a, b, c, d, _, r = .04) => this.put(BODY.step, X + a, Z + b, X + c, Z + d, r);
      const core: Foot = (a, b, c, d, r) => this.put(BODY.step, X + a, Z + b, X + c, Z + d, r);
      if (west) lDeckBodies(edge, undefined, core);
      halcBodies(east, edge, undefined, core);
    }
    const passage = omeBodies(this.x0 + X, this.z0 + Z, t, (ax, az, bx, bz, r, rail) => {
      this.put(rail ? BODY.rail : BODY.step, ax - this.x0, az - this.z0, bx - this.x0, bz - this.z0, r);
    });
    if (passage) this.passages.push({
      x: Float64Array.from(passage, ([x]) => x - this.x0),
      z: Float64Array.from(passage, ([, z]) => z - this.z0),
    });
    for (const r of gyoenRuns(this.x0 + X, this.z0 + Z, t)) {
      if (r.level !== LEVEL.ground || r.t === RUN.wires) continue;
      const hedge = r.t === RUN.hedge || (r.t === RUN.fence && r.p === 2), wide = r.t === RUN.hedge ? Math.max(0.4, r.p / 10 - 0.1) / 2 + 0.05 : hedge ? 0.3 : r.t === RUN.guard ? 0.06 : 0.09;
      for (let i = 0; i + 3 < r.pts.length; i += 2) this.put(r.t === RUN.guard ? BODY.rail : r.t === RUN.hedge ? BODY.hedge : BODY.fence, X + r.pts[i] / 100, Z + r.pts[i + 1] / 100, X + r.pts[i + 2] / 100, Z + r.pts[i + 3] / 100, wide);
    }
    // (where the ground steps: the wall the page builds there, `walled` in `build.ts`)
    for (const { pts, y, closed } of t.borders) for (let i = 0, n = pts.length / 2; y && i + 1 < n + (closed ? 1 : 0); i++) {
      const j = (i + 1) % n;
      if (Math.max(Math.abs(y[2 * i] - y[2 * i + 1]), Math.abs(y[2 * j] - y[2 * j + 1])) >= STEP) this.put(BODY.step, X + pts[2 * i] / 100, Z + pts[2 * i + 1] / 100, X + pts[2 * j] / 100, Z + pts[2 * j + 1] / 100, 0.06);
    }
    for (const p of t.props) {
      if (p.level !== LEVEL.ground) continue;
      const x = X + p.x / 100, z = Z + p.z / 100, [s, c] = heading(p.a), at = (r: number, f: number): [number, number] => [x + c * r + s * f, z - s * r + c * f];
      if (p.t === PROP.sign && p.p === SIGN.noParking) signs.push(x, z);
      if (p.t === PROP.subway) {
        const W = 2.7 / 2, L = 6.4;
        for (const k of [-W, W]) this.put(BODY.low, ...at(k, 0), ...at(k, L), 0.12);
        this.put(BODY.low, ...at(-W, L), ...at(W, L), 0.12);
        // (and what lies between them from a step or two down on: nobody walks through there)
        this.put(BODY.low, ...at(0, DOWN + W), ...at(0, L - W), W);
        const [ex, ez] = at(0, 0);
        this.stairs.push({ x: ex, z: ez, dx: s, dz: c });
        continue;
      }
      if (p.t === PROP.busStop) {
        stops.push(x, z);
        // (the poster's wall, the posts and the bench of its shelter)
        if (p.p) this.put(BODY.low, ...at(0.85, -0.8), ...at(5.15, -0.8), 0.24);
      }
      if (p.t === PROP.walkSignal) this.lights.push({ x, z, fx: s, fz: c, controller: p.p >> 4, phase: p.p & 8 ? 1 : 0 });
      const long = p.t === PROP.piece ? LONG[p.p] : 0;
      if (long) this.put(BODY.post, ...at(-long, 0), ...at(long, 0), PIECE[p.p] ?? 0.3);
      else this.put(BODY.post, x, z, x, z, p.ring ? RING.foot : p.t === PROP.piece ? (PIECE[p.p] ?? 0.3) : (POST[p.t] ?? 0.2));
    }
    const gate = gateParts(this.x0 + X, this.z0 + Z, t);
    if (gate) for (const part of gate) {
      const p = gateCorners(part);
      for (const [i, [x, z]] of p.entries()) {
        const [bx, bz] = p[(i + 1) % 4];
        this.put(BODY.fence, X + x, Z + z, X + bx, Z + bz, .01);
      }
    }
    const markers = oiwakePosts(this.x0 + X, this.z0 + Z, t);
    if (markers) for (const { x, z, r } of markers) {
      this.put(BODY.post, X + x, Z + z, X + x, Z + z, r);
    }
    const display = displayLot(this.x0 + X, this.z0 + Z, t);
    if (display) {
      for (const [x, z, r] of display.masts) this.put(BODY.post, X + x, Z + z, X + x, Z + z, r);
      if (display.bank) {
        const [ax, az, bx, bz, r] = display.bank;
        this.put(BODY.hedge, X + ax, Z + az, X + bx, Z + bz, r);
      }
    }
    if (t.borders.at(-1) === vergeEast) {
      const [x, z, radius] = cabinet;
      this.put(BODY.post, X + x, Z + z, X + x, Z + z, radius);
      this.put(BODY.post, X + crown.x, Z + crown.z, X + crown.x, Z + crown.z, .25);
    } else if (this.x0 + X === 384 && this.z0 + Z === 1280 && t.borders.includes(vergeFront)) {
      const [x, z, radius] = plate;
      this.put(BODY.post, X + x, Z + z, X + x, Z + z, radius);
    }
    const civic = t.borders.at(-1) === refuge;
    if (civic) {
      for (const [x, z, r] of signposts) this.put(BODY.post, X + x / 100, Z + z / 100, X + x / 100, Z + z / 100, r);
      for (const { x, z } of crowns) this.put(BODY.post, X + x / 100, Z + z / 100, X + x / 100, Z + z / 100, .30);
      for (let i = 2; i < wall.length; i += 2)
        this.put(BODY.hedge, X + wall[i - 2] / 100, Z + wall[i - 1] / 100, X + wall[i] / 100, Z + wall[i + 1] / 100, .40);
    }
    if (t.borders.at(civic ? -2 : -1) === nose) {
      const a = X + markerAt[0] / 100, b = Z + markerAt[1] / 100;
      this.put(BODY.post, a, b, a, b, .192);
    }
    if (gyoenIsland(this.x0 + X, this.z0 + Z, t)) {
      const [[x, z], , [bx, bz]] = islandRail;
      this.put(BODY.rail, X + x, Z + z, X + bx, Z + bz, .14);
    }
    for (const b of t.bars) {
      bars.push(X + b.x / 100, Z + b.z / 100);
      if (b.zebra && b.level === LEVEL.ground) this.zebras.push(zebra(b, X, Z));
    }
  }

  /** The vehicles left at the kerbs of one-way streets (`traffic/parking.ts`, which looks at one sheet at a time: here too what lies on another does not count). */
  private park({ roads }: Streets, sheet: (i: number, j: number) => Sheet | null, signs: number[], stops: number[], bars: number[]) {
    const { x0, z0 } = this, p: Spot = [0, 0, 0, 1], shut = this.shut(), on = (x: number, z: number) => Math.floor((z + z0) / SHEET) * 4096 + Math.floor((x + x0) / SHEET);
    const clear = (list: number[], x: number, z: number, r: number, own: number) => {
      for (let i = 0; i < list.length; i += 2) if (sq(list[i] - x) + sq(list[i + 1] - z) < r * r && on(list[i], list[i + 1]) === own) return false;
      return true;
    };
    for (const [n, s] of roads.streets.entries()) {
      const wide = (s.l + s.r) / 10;
      if (!s.oneway || s.level || s.link || s.cls !== ROAD.street || s.fwd > 1 || wide < KERB.wide) continue;
      if (s.line.every((v, i) => (i % 2 ? v < 10 * z0 || v > 10 * (z0 + SIDE) : v < 10 * x0 || v > 10 * (x0 + SIDE)))) continue;
      const c = courseOf(s), end = c.length - s.mb / 10 - 9, free = new Map<number, boolean>();
      const open = (own: number) => {
        for (let m = 0; m < c.length; m += 4) if ((along(c, m, p), !clear(signs, p[0] - x0, p[1] - z0, wide / 2 + 3, own))) return false;
        return true;
      };
      for (let m = s.ma / 10 + 9, k = 0; m < end; m += KERB.step, k++) {
        if (roll(n, k, 0x5e1) >= KERB.oneIn) continue;
        along(c, m, p);
        const [, , dx, dz] = p, o = s.l / 10 - 0.25 - 0.92, x = p[0] + dz * o - x0, z = p[1] - dx * o - z0, own = on(x, z);
        if (x < 3 || z < 3 || x >= SIDE - 3 || z >= SIDE - 3 || !clear(bars, x, z, KERB.cross + 4, own) || !clear(stops, x, z, KERB.stop + 4, own) || inClosed(x + x0, z + z0)) continue;
        if (!free.has(own)) free.set(own, open(own));
        if (!free.get(own)) continue;
        let ok = true;
        const at = (a: number, b: number) => (on(x + dx * a - dz * b, z + dz * a + dx * b) === own ? this.kindAt(x + dx * a - dz * b, z + dz * a + dx * b) : -1);
        for (let a = -2.8; a <= 2.8 && ok; a += 0.4) {
          for (let b = -0.7; b < 0.92 + KERB.pass && ok; b += 0.45) ok = at(a, b) === KIND.road && !shut(x + dx * a - dz * b, z + dz * a + dx * b);
          for (let b = -1.6; b > -3.2 && ok; b -= 0.5) ok = at(a, b) !== KIND.tarred;
        }
        if (!ok || !level(sheet, x + x0, z + z0, dx, dz)) continue;
        // (4.7 × 1.9 m: the widest that park there)
        const q = [[2.35, 0.95], [2.35, -0.95], [-2.35, -0.95], [-2.35, 0.95]].map(([a, b]) => [x + dx * a - dz * b, z + dz * a + dx * b]);
        for (let i = 0; i < 4; i++) this.put(BODY.car, q[i][0], q[i][1], q[(i + 1) % 4][0], q[(i + 1) % 4][1], 0.03);
      }
    }
  }
  /** whether a post stands within 45 cm of a cell's middle, or a run within 28: `groundOf` calls such a cell shut */
  private shut() {
    const posts: number[] = [], C = 8, cells = new Map<number, number[]>();
    this.type.forEach((t, k) => {
      if (t !== BODY.post && t !== BODY.rail && t !== BODY.hedge && t !== BODY.fence) return;
      const b = this.body, ax = b[5 * k], az = b[5 * k + 1], bx = b[5 * k + 2], bz = b[5 * k + 3];
      posts.push(k);
      for (let j = Math.floor((Math.min(az, bz) - 1) / C); j <= Math.floor((Math.max(az, bz) + 1) / C); j++) for (let i = Math.floor((Math.min(ax, bx) - 1) / C); i <= Math.floor((Math.max(ax, bx) + 1) / C); i++) {
        const key = j * 1024 + i, at = cells.get(key);
        if (at) at.push(k);
        else cells.set(key, [k]);
      }
    });
    return (x: number, z: number) => {
      const u = (Math.floor(x / CELL) + 0.5) * CELL, v = (Math.floor(z / CELL) + 0.5) * CELL;
      for (const k of cells.get(Math.floor(v / C) * 1024 + Math.floor(u / C)) ?? []) if (this.gap(k, u, v) + this.body[5 * k + 4] < (this.type[k] === BODY.post ? 0.45 : 0.28)) return true;
      return false;
    };
  }

  private sort() {
    const { body: b, at } = this, n = this.type.length;
    this.seen = new Int32Array(n);
    const each = (f: (cell: number, k: number) => void) => {
      for (let k = 0; k < n; k++) {
        const ax = b[5 * k], az = b[5 * k + 1], bx = b[5 * k + 2], bz = b[5 * k + 3], r = b[5 * k + 4] + REACH, reach = r + FILE * 0.7072;
        const i1 = Math.min(F - 1, Math.floor((Math.max(ax, bx) + r) / FILE)), j1 = Math.min(F - 1, Math.floor((Math.max(az, bz) + r) / FILE));
        for (let j = Math.max(0, Math.floor((Math.min(az, bz) - r) / FILE)); j <= j1; j++) for (let i = Math.max(0, Math.floor((Math.min(ax, bx) - r) / FILE)); i <= i1; i++)
          if (this.gap(k, (i + 0.5) * FILE, (j + 0.5) * FILE) + b[5 * k + 4] < reach) f(j * F + i, k);
      }
    };
    each((c) => void at[c + 1]++);
    for (let c = 0; c < F * F; c++) at[c + 1] += at[c];
    const fillAt = at.slice(0, F * F);
    this.list = new Int32Array(at[F * F]);
    each((c, k) => void (this.list[fillAt[c]++] = k));
  }

  /** from a place to a body's surface (m; < 0 inside it) */
  private gap(k: number, x: number, z: number) {
    const b = this.body, o = 5 * k, ax = b[o], az = b[o + 1], dx = b[o + 2] - ax, dz = b[o + 3] - az, px = x - ax, pz = z - az, L = dx * dx + dz * dz, f = L > 0 ? Math.min(1, Math.max(0, (px * dx + pz * dz) / L)) : 0;
    return far(px - dx * f, pz - dz * f) - b[o + 4];
  }
  /** Lets go of what is only needed to find the ways and the doors (with it the sheets it came from). */
  forget() {
    for (const a of [this.houses, this.house, this.wall, this.corner, this.edges, this.passages, this.zebras, this.lights, this.stairs]) a.length = 0;
  }
  /** the middle of a house (m from the window's corner) */
  middle(house: number): [number, number] {
    const p = this.houses[house].ring, n = p.length / 2;
    let x = 0, z = 0;
    for (let i = 0; i < n; i++) (x += p[2 * i]), (z += p[2 * i + 1]);
    return [x / (100 * n) + this.corner[2 * house], z / (100 * n) + this.corner[2 * house + 1]];
  }
  /** Where the cut-out doorway actually stands on a modelled front. */
  threshold(k: number, x: number, z: number) {
    const h = this.house[k], b = this.houses[h];
    if (b.town !== 49 && b.town !== 32 && b.town !== 84 && b.town !== 60) return;
    const ox = this.corner[2 * h], oz = this.corner[2 * h + 1], corner = [this.x0 + ox, this.z0 + oz];
    if (b.town === 84) return narukoDoor(corner, b, this.wall[k], x, z, ox, oz);
    if (yotsuya(corner, b)) return yotsuyaDoor(this.wall[k], x, z, ox, oz);
    if (fireMuseum(corner, b)) return fireDoor(this.wall[k], x, z, ox, oz);
    const kind = nichome(corner, b);
    if (!kind) return;
    const i = 5 * k, bx = this.body[i + 2], bz = this.body[i + 3];
    const dx = this.body[i] - bx, dz = this.body[i + 1] - bz, length = far(dx, dz);
    const u = ((x - bx) * dx + (z - bz) * dz) / length;
    let best = Infinity, at;
    for (const door of Object.values(NICHOME)) {
      if (door.house !== kind || door.wall !== this.wall[k] || Math.abs(u - door.u) >= best) continue;
      best = Math.abs(u - door.u);
      const ux = -dz / length, uz = dx / length;
      at = { x: bx + uz * door.u - ux * door.depth, z: bz - ux * door.u - uz * door.depth, ux, uz, depth: door.depth };
    }
    return at;
  }
  /** KIND or BUILT at a place (m from the window's corner), −1 outside */
  kindAt(x: number, z: number) {
    return x < 0 || z < 0 || x >= SIDE || z >= SIDE ? -1 : this.kinds[Math.floor(z / CELL) * N + Math.floor(x / CELL)];
  }
  /** whether the town's traffic drives there */
  inUse(x: number, z: number) {
    return x >= 0 && z >= 0 && x < SIDE && z < SIDE && this.busy[Math.floor(z / CELL) * N + Math.floor(x / CELL)] === 1;
  }
  /** How far it is to whatever stands nearest (m, at most `REACH`; less than 0 inside something). `but`: a BODY that does not count. */
  clear(x: number, z: number, but = -1) {
    if (x < 0 || z < 0 || x >= SIDE || z >= SIDE) return 0;
    const c = Math.floor(z / FILE) * F + Math.floor(x / FILE);
    let d = REACH;
    for (let q = this.at[c]; q < this.at[c + 1]; q++) if (this.type[this.list[q]] !== but) d = Math.min(d, this.gap(this.list[q], x, z));
    return this.kinds[Math.floor(z / CELL) * N + Math.floor(x / CELL)] === BUILT && d > 0 ? -d : d;
  }
  /** The way out of whatever is nearer than `r` (of a house: through its wall): adds to `out` (x, z) how far to go; returns how near it was. */
  leave(x: number, z: number, r: number, out: number[]) {
    if (x < 0 || z < 0 || x >= SIDE || z >= SIDE) return REACH;
    const c = Math.floor(z / FILE) * F + Math.floor(x / FILE), b = this.body;
    let near = REACH;
    for (let q = this.at[c]; q < this.at[c + 1]; q++) {
      const k = this.list[q], o = 5 * k, ax = b[o], az = b[o + 1], dx = b[o + 2] - ax, dz = b[o + 3] - az, px = x - ax, pz = z - az, L = dx * dx + dz * dz, f = L > 0 ? Math.min(1, Math.max(0, (px * dx + pz * dz) / L)) : 0, ex = px - dx * f, ez = pz - dz * f, m = far(ex, ez);
      let d = m - b[o + 4], to = 1;
      if (d >= r) continue;
      if (this.type[k] === BODY.wall && f > 0 && f < 1 && ex * dz < ez * dx && this.within(k, x, z)) (d = -m), (to = -1);
      near = Math.min(near, d);
      if (m > 1e-6) (out[0] += (ex / m) * (r - d) * to), (out[1] += (ez / m) * (r - d) * to);
    }
    return near;
  }
  /** whether a place lies inside the house wall `k` belongs to (its walls follow each other in `body`) */
  private within(k: number, x: number, z: number) {
    const { type, body: b } = this, on = (q: number) => q > 0 && q < type.length && type[q] === BODY.wall && type[q - 1] === BODY.wall && b[5 * q] === b[5 * q - 3] && b[5 * q + 1] === b[5 * q - 2];
    let q = k, odd = false;
    while (on(q)) q--;
    do {
      const o = 5 * q, az = b[o + 1], bz = b[o + 3];
      if (az > z !== bz > z && x < b[o] + ((b[o + 2] - b[o]) * (z - az)) / (bz - az)) odd = !odd;
    } while (on(++q));
    return odd;
  }
  /**
   * The first house a ray meets, at most `t1` m on: how far, −1 = none, or something else stands before it (a rail, a
   * hedge, a fence, stairs); `hit` says which body it was.
   */
  front(px: number, pz: number, nx: number, nz: number, t0: number, t1: number) {
    const s = ++this.stamp, { at, list, seen, body: b, type } = this;
    let best = t1, wall = -1;
    for (let t = t0; ; t = Math.min(best, t + FILE * 0.7)) {
      const x = px + nx * t, z = pz + nz * t;
      if (x >= 0 && z >= 0 && x < SIDE && z < SIDE) {
        const c = Math.floor(z / FILE) * F + Math.floor(x / FILE);
        for (let q = at[c]; q < at[c + 1]; q++) {
          const k = list[q];
          if (seen[k] === s) continue;
          seen[k] = s;
          if (type[k] === BODY.post || type[k] === BODY.car) continue;
          const o = 5 * k, ax = b[o] - px, az = b[o + 1] - pz, dx = b[o + 2] - b[o], dz = b[o + 3] - b[o + 1], e0 = ax * nz - az * nx, e1 = e0 + dx * nz - dz * nx;
          // (its two ends lie on either side of the ray)
          if (e0 < 0 === e1 < 0) continue;
          const f = e0 / (e0 - e1), m = (ax + dx * f) * nx + (az + dz * f) * nz;
          if (m > t0 && m < best) (best = m), (wall = k);
        }
      }
      if (t >= best) break;
    }
    this.hit = wall;
    return wall >= 0 && type[wall] === BODY.wall ? best : -1;
  }
  hit = -1;
  /**
   * How deep (m) the front yard is of the home a ray meets first between `t0` and `t1`; 0: nothing meets it, or no home
   * does, or it stands at the street. (The page puts a wall with a gate round such a yard: `planHome` in `homes.ts`.)
   */
  yard(px: number, pz: number, nx: number, nz: number, t0: number, t1: number) {
    const m = this.front(px, pz, nx, nz, t0, t1), h = m < 0 ? null : this.houses[this.house[this.hit]];
    if (!h || (h.use !== USE.house && h.use !== USE.flats) || h.storeys > 4 || h.build === 3) return 0;
    let d = 0;
    for (let t = m - CELL / 2; t > t0 - 2 && d < 8; t -= CELL, d += CELL) {
      const k = this.kindAt(px + nx * t, pz + nz * t);
      if (k === KIND.road || k === KIND.pavement) break;
    }
    return d;
  }
  /**
   * Which stretches of a ray are closed to somebody whose middle must stay `room[k]` m from what stands there and
   * `front[k]` from a house's wall: from, to (m along the ray) for k = 0 and for k = 1 (wider), added to `out`. The ray
   * runs from t0 to t1 along n from P.
   */
  closed(px: number, pz: number, nx: number, nz: number, t0: number, t1: number, room: readonly [number, number], front: readonly [number, number], out: number[]) {
    const s = ++this.stamp, { at, list, seen, body: b, type } = this;
    for (let t = t0; ; t = Math.min(t1, t + FILE * 0.7)) {
      const x = px + nx * t, z = pz + nz * t;
      if (x >= 0 && z >= 0 && x < SIDE && z < SIDE) {
        const c = Math.floor(z / FILE) * F + Math.floor(x / FILE);
        for (let q = at[c]; q < at[c + 1]; q++) {
          const k = list[q];
          if (seen[k] === s) continue;
          seen[k] = s;
          const o = 5 * k, wall = type[k] === BODY.wall, ax = b[o] - px, az = b[o + 1] - pz, dx = b[o + 2] - b[o], dz = b[o + 3] - b[o + 1], L = far(dx, dz), m0 = ax * nx + az * nz, e0 = ax * nz - az * nx, m1 = m0 + dx * nx + dz * nz, e1 = e0 + dx * nz - dz * nx;
          const ux = L > 0 ? dx / L : 0, uz = L > 0 ? dz / L : 0, a0 = -(ax * ux + az * uz), a1 = nx * ux + nz * uz, c0 = az * ux - ax * uz, c1 = nx * uz - nz * ux;
          for (let w = 1; w >= 0; w--) {
            const R = b[o + 4] + (wall ? front[w] : room[w]), R2 = R * R + (wall ? 0 : BETWEEN), h0 = R2 - e0 * e0, h1 = R2 - e1 * e1;
            let lo = Infinity, hi = -Infinity;
            if (h0 > 0) (lo = m0 - Math.sqrt(h0)), (hi = m0 + Math.sqrt(h0));
            if (L > 0) {
              if (h1 > 0) (lo = Math.min(lo, m1 - Math.sqrt(h1))), (hi = Math.max(hi, m1 + Math.sqrt(h1)));
              // (the band along it: between its ends, and within R of its line)
              let u = -Infinity, v = Infinity;
              if (a1 > 1e-9 || a1 < -1e-9) (u = Math.min(-a0 / a1, (L - a0) / a1)), (v = Math.max(-a0 / a1, (L - a0) / a1));
              else if (a0 < 0 || a0 > L) v = -Infinity;
              if (c1 > 1e-9 || c1 < -1e-9) (u = Math.max(u, Math.min((-R - c0) / c1, (R - c0) / c1))), (v = Math.min(v, Math.max((-R - c0) / c1, (R - c0) / c1)));
              else if (c0 > R || c0 < -R) v = -Infinity;
              if (v > u) (lo = Math.min(lo, u)), (hi = Math.max(hi, v));
            }
            // (nothing within the wider reach: nothing within the narrower one)
            if (hi <= lo || hi <= t0 || lo >= t1) break;
            out.push(w, lo, hi);
          }
        }
      }
      if (t >= t1) break;
    }
  }
}

/** whether the ground under a vehicle is level enough for it to be left there */
function level(sheet: (i: number, j: number) => Sheet | null, x: number, z: number, dx: number, dz: number) {
  const i = Math.floor(x / SHEET), j = Math.floor(z / SHEET), y = sheet(i, j)?.y;
  if (!y) return false;
  const h: number[] = [], n = POINTS - 1, land = (x: number, z: number) => {
    const u = Math.min(n, Math.max(0, x / LATTICE)), v = Math.min(n, Math.max(0, z / LATTICE)), i = Math.min(n - 1, Math.floor(u)), j = Math.min(n - 1, Math.floor(v)), a = u - i, b = v - j, k = j * POINTS + i;
    return ((y[k] * (1 - a) + y[k + 1] * a) * (1 - b) + (y[k + POINTS] * (1 - a) + y[k + POINTS + 1] * a) * b) / 100;
  };
  for (let a = 0; a < 5; a++) for (let b = 0; b < 3; b++) {
    // (rows of three across it, 1.2 m from each other, and 0.9)
    const u = -2.4 + 1.2 * a, v = 0.9 - 0.9 * b;
    h.push(land(x - i * SHEET + dx * u + dz * v, z - j * SHEET + dz * u - dx * v));
    if ((a && far(h[3 * a + b] - h[3 * a + b - 3], 0) > STEEP * 1.2) || (b && far(h[3 * a + b] - h[3 * a + b - 1], 0) > STEEP * 0.9)) return false;
  }
  return true;
}

function zebra(b: Bar, X: number, Z: number): Zebra {
  const [s, c] = heading(b.a);
  return { x: X + b.x / 100, z: Z + b.z / 100, ux: c, uz: -s, half: b.w / 200, wide: b.l / 100 };
}
