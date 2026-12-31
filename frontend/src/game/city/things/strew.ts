// Sets the loose things of a tile down: from what its houses told (`spots.ts`), its kerbs, poles, building sites and
// traffic islands, by dice that belong to the place. A function of the survey alone, so the town is the same for
// everybody; the time of day and the weather only switch groups on and off (`WHEN`), a lower quality shows fewer of
// them (`share`), never others. DOM-free (the city's workers).
//
// What a street in Shinjuku shows, and what is held to here:
//   - A thing stands on private ground or within `FRONT` (0.9 m) of a wall; on a pavement else only in the strip along
//     the kerb where the poles are (`KERB`). In a lane without a pavement they stand up to `LANE` out on the road, as
//     they do. The strip between belongs to those who walk (`../people/told.ts`).
//   - Never on tactile paving, a crossing or the pavement before it, before a door, a gate, a garage, a stair or a
//     machine, never on ground steeper than `STEEP`, never through a wall, a pole, a fence or another thing (`Room`).
//   - How much stands there goes by the quarter (`towns.ts`) and the house: lanes of bars and old wooden houses are
//     full, the office towers of the west side have nothing but a pair of plants by the door.
import { KIND, LEVEL, PROP, RUN, STAIRS, TILE, USE, isLot, type Tile } from '../format';
import { FRONT as FACE } from '../fronts';
import type { Mesh2 } from '../ground';
import { Dice } from '../mesh';
import { narukoMouth } from '../narukoVerge';
import { MARK, type Layer } from '../paving';
import type { Plane } from '../shops';
import { SHOP } from '../signs';
import { hoarded } from '../squares';
import { AT, BAR_UP, KINDS, PUT, THING, WHEN } from './kinds';
import type { HouseSpot, ShopSpot, Spots } from './spots';

/** m: how far from a wall a thing may reach on a pavement; the strip behind the kerb (over 1.2 m only where three metres and more are paved: behind a
 * guard rail); how far out on a lane's road */
export const FRONT = 0.9, KERB = 1.5, LANE = 0.62;
/** m: … and where a planting strip or a guard rail stands at the kerb and the pavement is broad: right behind it, as far as this from it */
export const BEHIND = 1.35;
/** m a metre: the steepest ground a thing is left on */
export const STEEP = 0.13;
/** m: what is left free between the things at the walls and the kerb, where a pavement is narrow */
const WALK = 1.05;
/** m: nothing nearer than this to the tile's side: what stands beyond it is the next tile's, and unknown here */
const SIDE = 0.8;
/** most a tile holds */
export const MOST = 1400;

/** a refuse bag gives way to the next: what it takes of the ground; how it sits, one side or another to the wall */
const SACK = [0.48, 0.44] as const, slack = (d: Dice) => (d.int(4) * Math.PI) / 2 + d.range(-0.22, 0.22);

const bit = (...k: number[]) => k.reduce((s, v) => s | (1 << v), 0);
const OWN = bit(KIND.lot, KIND.tiled, KIND.earth, KIND.tarred), PAVED = bit(KIND.pavement), ROAD = bit(KIND.road), FOOT = OWN | PAVED | ROAD;

/** the ground as it is drawn: its kind and height at a place (m from the tile's corner), from its own triangles */
export class Ground {
  private static readonly N = 32;
  private readonly from = new Uint32Array(Ground.N * Ground.N + 1);
  private readonly list: Uint32Array;
  constructor(private readonly m: Mesh2) {
    const { N } = Ground, { x, z, tri } = m, { from } = this, n = m.kind.length, step = (TILE * 100) / N, box = new Uint8Array(4 * n);
    const cell = (v: number) => (v < step ? 0 : Math.min(N - 1, (v / step) | 0));
    for (let t = 0, p = 0; t < n; t++, p += 3) {
      const a = tri[p], b = tri[p + 1], c = tri[p + 2], xa = x[a], xb = x[b], xc = x[c], za = z[a], zb = z[b], zc = z[c], o = 4 * t;
      const i0 = (box[o] = cell(xa < xb ? (xa < xc ? xa : xc) : xb < xc ? xb : xc)), i1 = (box[o + 1] = cell(xa > xb ? (xa > xc ? xa : xc) : xb > xc ? xb : xc));
      const j0 = (box[o + 2] = cell(za < zb ? (za < zc ? za : zc) : zb < zc ? zb : zc)), j1 = (box[o + 3] = cell(za > zb ? (za > zc ? za : zc) : zb > zc ? zb : zc));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) from[j * N + i + 1]++;
    }
    for (let i = 0; i < N * N; i++) from[i + 1] += from[i];
    const list = (this.list = new Uint32Array(from[N * N])), at = from.slice(0, N * N);
    for (let t = 0, o = 0; t < n; t++, o += 4) for (let j = box[o + 2], i0 = box[o], i1 = box[o + 1], j1 = box[o + 3]; j <= j1; j++) for (let i = i0; i <= i1; i++) list[at[j * N + i]++] = t;
  }
  /** the triangle found last, and where in it */
  private last = 0;
  private u = 0;
  private v = 0;
  /** the triangle whose corners' heights (cm) these are */
  private known = -1;
  private ya = 0;
  private yb = 0;
  private yc = 0;
  /** the kind of ground at a place, −1 outside of the tile */
  kind(X: number, Z: number): number {
    if (X < 0 || Z < 0 || X >= TILE || Z >= TILE) return -1;
    const px = X * 100, pz = Z * 100;
    // (one asks step by step: most often it is the same triangle again)
    if (this.within(this.last, px, pz)) return this.m.kind[this.last];
    const q = Math.floor((Z / TILE) * Ground.N) * Ground.N + Math.floor((X / TILE) * Ground.N);
    for (let i = this.from[q]; i < this.from[q + 1]; i++) if (this.within(this.list[i], px, pz)) return this.m.kind[(this.last = this.list[i])];
    return -1;
  }
  /** the height (m) of the place asked for last */
  get y(): number {
    if (this.known !== this.last) {
      const { m, last } = this, { y, tri } = m, k = m.kind[last], a = tri[3 * last], b = tri[3 * last + 1], c = tri[3 * last + 2];
      (this.known = last), (this.ya = y[a] + m.raise(a, k)), (this.yb = y[b] + m.raise(b, k)), (this.yc = y[c] + m.raise(c, k));
    }
    return (this.ya + (this.yb - this.ya) * this.u + (this.yc - this.ya) * this.v) / 100;
  }
  private within(t: number, px: number, pz: number): boolean {
    const { x, z, tri } = this.m, a = tri[3 * t], b = tri[3 * t + 1], c = tri[3 * t + 2], ax = x[a], az = z[a], ex = x[b] - ax, ez = z[b] - az, fx = x[c] - ax, fz = z[c] - az, D = ex * fz - ez * fx;
    if (!D) return false;
    const u = ((px - ax) * fz - (pz - az) * fx) / D, v = (ex * (pz - az) - ez * (px - ax)) / D;
    if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) return false;
    (this.u = u), (this.v = v);
    return true;
  }
}

/** a rectangle on the ground: its middle, sine and cosine of its heading, half its width (across) and its length (ahead); when it is taken */
interface Rect { x: number; z: number; s: number; c: number; w: number; l: number; when: number; firm?: boolean }
const rect = (x: number, z: number, turn: number, w: number, l: number, when: number = WHEN.always): Rect => ({ x, z, s: Math.sin(turn), c: Math.cos(turn), w: w / 2, l: l / 2, when });
/** the same round a stretch from a to b, `w` wide and `more` longer than it */
const along = (ax: number, az: number, dx: number, dz: number, L: number, w: number, more: number): Rect => ({ x: ax + dx / 2, z: az + dz / 2, s: dx / L, c: dz / L, w: w / 2, l: (L + more) / 2, when: WHEN.always });
/** whether two of them lie apart, by the sides of the one */
const apart = (a: Rect, b: Rect) => {
  const dx = b.x - a.x, dz = b.z - a.z, r = dx * a.c - dz * a.s, f = dx * a.s + dz * a.c, c = Math.abs(a.c * b.c + a.s * b.s), s = Math.abs(a.s * b.c - a.c * b.s);
  return Math.abs(r) >= a.w + b.w * c + b.l * s || Math.abs(f) >= a.l + b.w * s + b.l * c;
};
export const overlap = (a: Rect, b: Rect) => !apart(a, b) && !apart(b, a);

const CELL = 4, ACROSS = TILE / CELL;
const cell = (v: number) => Math.min(ACROSS - 1, Math.max(0, Math.floor(v / CELL)));
/** numbers by cells of 4 m, a chain to each */
class Chains {
  readonly head = new Int32Array(ACROSS * ACROSS).fill(-1);
  readonly next: number[] = [];
  readonly item: number[] = [];
  add(n: number, x0: number, z0: number, x1: number, z1: number) {
    for (let j = cell(z0), j1 = cell(z1), i0 = cell(x0), i1 = cell(x1); j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const q = j * ACROSS + i;
      this.next.push(this.head[q]), this.item.push(n);
      this.head[q] = this.next.length - 1;
    }
  }
}
/** what is taken already (a rectangle by day or by night only, it may be): rectangles nothing may stand in, walls, posts, and what lies on the ground that must stay clear */
class Room {
  private readonly rects: Rect[] = [];
  private readonly walls: number[] = [];
  private readonly posts: number[] = [];
  /** the triangles of tactile paving and crossings: their corners (x, z), run round the same way */
  private readonly laid: number[] = [];
  private readonly rectsAt = new Chains();
  private readonly wallsAt = new Chains();
  private readonly postsAt = new Chains();
  private readonly laidAt = new Chains();
  take(r: Rect) {
    const w = Math.abs(r.c) * r.w + Math.abs(r.s) * r.l, l = Math.abs(r.s) * r.w + Math.abs(r.c) * r.l;
    this.rectsAt.add(this.rects.push(r) - 1, r.x - w, r.z - l, r.x + w, r.z + l);
  }
  wall(ax: number, az: number, bx: number, bz: number) {
    const n = this.walls.length, j0 = cell(Math.min(az, bz)), j1 = cell(Math.max(az, bz));
    this.walls.push(ax, az, bx, bz);
    if (j0 === j1) return this.wallsAt.add(n, Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz));
    // (row by row: a long wall aslant is in the cells it runs through)
    const part = (z: number) => ax + (bx - ax) * Math.min(1, Math.max(0, (z - az) / (bz - az)));
    for (let j = j0; j <= j1; j++) {
      const p = part(j * CELL), q = part((j + 1) * CELL), z = (j + 0.5) * CELL;
      this.wallsAt.add(n, Math.min(p, q), z, Math.max(p, q), z);
    }
  }
  post(x: number, z: number, r: number) {
    const n = this.posts.length, o = r + POST;
    this.posts.push(x, z, o);
    this.postsAt.add(n, x - o, z - o, x + o, z + o);
  }
  /** what the ground's layer shows there: the yellow blocks and the crossings' stripes */
  lay(l: Layer) {
    const { index, area, pos } = l, { laid } = this;
    for (let t = 0; t < index.length; t += 3) {
      const i = index[t], mark = area[4 * i + 1];
      if (mark !== MARK.guide && mark !== MARK.warn && mark !== MARK.zebra && mark !== MARK.stripe) continue;
      const j = index[t + 1], k = index[t + 2], ax = pos[3 * i], az = pos[3 * i + 2], bx = pos[3 * j], bz = pos[3 * j + 2], cx = pos[3 * k], cz = pos[3 * k + 2], n = laid.length;
      if ((bx - ax) * (cz - az) - (bz - az) * (cx - ax) > 0) laid.push(ax, az, bx, bz, cx, cz);
      else laid.push(ax, az, cx, cz, bx, bz);
      this.laidAt.add(n, Math.min(ax, bx, cx) - CLEAR, Math.min(az, bz, cz) - CLEAR, Math.max(ax, bx, cx) + CLEAR, Math.max(az, bz, cz) + CLEAR);
    }
  }
  /** neither tactile paving nor a crossing there, nor a hand's breadth away */
  clear(x: number, z: number) {
    const { laid } = this, { head, next, item } = this.laidAt;
    for (let e = head[cell(z) * ACROSS + cell(x)]; e >= 0; e = next[e]) {
      const n = item[e], ax = laid[n], az = laid[n + 1], bx = laid[n + 2], bz = laid[n + 3], cx = laid[n + 4], cz = laid[n + 5];
      if (inside(ax, az, bx, bz, x, z) && inside(bx, bz, cx, cz, x, z) && inside(cx, cz, ax, az, x, z)) return false;
    }
    return true;
  }
  /** nothing taken, no wall and no post in it */
  free(r: Rect): boolean {
    const { rects, walls, posts, rectsAt, wallsAt, postsAt } = this, w = Math.abs(r.c) * r.w + Math.abs(r.s) * r.l, l = Math.abs(r.s) * r.w + Math.abs(r.c) * r.l;
    for (let j = cell(r.z - l), j1 = cell(r.z + l), i0 = cell(r.x - w), i1 = cell(r.x + w); j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const q = j * ACROSS + i;
      for (let e = rectsAt.head[q]; e >= 0; e = rectsAt.next[e]) if (rects[rectsAt.item[e]].when & r.when && overlap(rects[rectsAt.item[e]], r)) return false;
      for (let e = wallsAt.head[q]; e >= 0; e = wallsAt.next[e]) {
        const n = wallsAt.item[e];
        if (crosses(r, walls[n], walls[n + 1], walls[n + 2], walls[n + 3])) return false;
      }
      for (let e = postsAt.head[q]; e >= 0; e = postsAt.next[e]) {
        const n = postsAt.item[e], dx = posts[n] - r.x, dz = posts[n + 1] - r.z, a = Math.max(0, Math.abs(dx * r.c - dz * r.s) - r.w), b = Math.max(0, Math.abs(dx * r.s + dz * r.c) - r.l);
        if (a * a + b * b < posts[n + 2] * posts[n + 2]) return false;
      }
    }
    return true;
  }
  /** no wall and no post in it, nor a way that is kept free, whatever else stands there */
  bare(r: Rect): boolean {
    let ok = true;
    this.near(r.x, r.z, Math.max(r.w, r.l), (ax, az, bx, bz) => void (ok &&= !crosses(r, ax, az, bx, bz)));
    const { rects, rectsAt } = this;
    for (let j = cell(r.z - r.l), j1 = cell(r.z + r.l), i0 = cell(r.x - r.l), i1 = cell(r.x + r.l); ok && j <= j1; j++) for (let i = i0; i <= i1; i++) {
      for (let e = rectsAt.head[j * ACROSS + i]; e >= 0; e = rectsAt.next[e]) if (rects[rectsAt.item[e]].firm && overlap(rects[rectsAt.item[e]], r)) return false;
      for (let e = this.postsAt.head[j * ACROSS + i]; e >= 0; e = this.postsAt.next[e]) {
        const { posts } = this, n = this.postsAt.item[e], dx = posts[n] - r.x, dz = posts[n + 1] - r.z, a = Math.max(0, Math.abs(dx * r.c - dz * r.s) - r.w), b = Math.max(0, Math.abs(dx * r.s + dz * r.c) - r.l);
        if (a * a + b * b < posts[n + 2] * posts[n + 2]) return false;
      }
    }
    return ok;
  }
  /** the walls within `r` m of a place (their first number in `stops`' order: x0, z0, x1, z1) */
  near(x: number, z: number, r: number, each: (ax: number, az: number, bx: number, bz: number) => void) {
    const { walls, wallsAt } = this;
    for (let j = cell(z - r), j1 = cell(z + r), i0 = cell(x - r), i1 = cell(x + r); j <= j1; j++) for (let i = i0; i <= i1; i++) for (let e = wallsAt.head[j * ACROSS + i]; e >= 0; e = wallsAt.next[e]) {
      const n = wallsAt.item[e];
      each(walls[n], walls[n + 1], walls[n + 2], walls[n + 3]);
    }
  }
}
/** m: kept from a post, and from the yellow blocks and the stripes of a crossing */
const POST = 0.06, CLEAR = 0.12;
/** is a place inside of the edge from a to b, or `CLEAR` outside of it at most? (squared: no root for each) */
function inside(ax: number, az: number, bx: number, bz: number, x: number, z: number) {
  const ex = bx - ax, ez = bz - az, o = ex * (z - az) - ez * (x - ax);
  return o >= 0 || o * o <= CLEAR * CLEAR * (ex * ex + ez * ez);
}
/** does a wall run through the rectangle? */
function crosses(r: Rect, ax: number, az: number, bx: number, bz: number) {
  // (its ends across and ahead of the rectangle's middle; most lie wholly on one side of it)
  const pa = (ax - r.x) * r.c - (az - r.z) * r.s, pb = (bx - r.x) * r.c - (bz - r.z) * r.s;
  if ((pa >= r.w && pb >= r.w) || (pa <= -r.w && pb <= -r.w)) return false;
  const qa = (ax - r.x) * r.s + (az - r.z) * r.c, qb = (bx - r.x) * r.s + (bz - r.z) * r.c;
  if ((qa >= r.l && qb >= r.l) || (qa <= -r.l && qb <= -r.l)) return false;
  let t0 = 0, t1 = 1;
  const d = pb - pa, e = qb - qa;
  if (Math.abs(d) >= 1e-9) {
    const p = (-r.w - pa) / d, q = (r.w - pa) / d;
    (t0 = Math.max(t0, Math.min(p, q))), (t1 = Math.min(t1, Math.max(p, q)));
  }
  if (Math.abs(e) >= 1e-9) {
    const p = (-r.l - qa) / e, q = (r.l - qa) / e;
    (t0 = Math.max(t0, Math.min(p, q))), (t1 = Math.min(t1, Math.max(p, q)));
  }
  return t0 < t1;
}

/** the boards of taverns and bars: chalk on black */
const TAVERN = [2, 16, 3, 17];
/** how often a trade puts these out: a board or a poster by its door */
const BOARD: Partial<Record<number, number>> = { [SHOP.ramen]: 0.7, [SHOP.izakaya]: 0.8, [SHOP.cafe]: 0.95, [SHOP.clothes]: 0.55, [SHOP.books]: 0.55, [SHOP.salon]: 0.85, [SHOP.flowers]: 0.7, [SHOP.bakery]: 0.85 };
/** banners: how often, which cloth, up to how many */
const FLAG: Partial<Record<number, readonly [number, number, number]>> = { [SHOP.ramen]: [0.55, 0, 3], [SHOP.drugs]: [0.65, 1, 4], [SHOP.izakaya]: [0.28, 2, 2], [SHOP.electronics]: [0.75, 3, 4], [SHOP.parlour]: [0.95, 4, 7], [SHOP.arcade]: [0.5, 5, 3], [SHOP.store]: [0.4, 6, 3] };
/** plants */
const PLANT: Partial<Record<number, number>> = { [SHOP.cafe]: 0.8, [SHOP.salon]: 0.75, [SHOP.clothes]: 0.45, [SHOP.bakery]: 0.55, [SHOP.reception]: 0.75, [SHOP.flowers]: 1, [SHOP.izakaya]: 0.3, [SHOP.ramen]: 0.15, [SHOP.books]: 0.2 };
/** crates and barrels */
const POUR: Partial<Record<number, number>> = { [SHOP.izakaya]: 0.8, [SHOP.ramen]: 0.5, [SHOP.reception]: 0.2 };
/** bicycles */
const RIDE: Partial<Record<number, number>> = { [SHOP.store]: 0.6, [SHOP.drugs]: 0.6, [SHOP.books]: 0.5, [SHOP.bakery]: 0.5, [SHOP.cafe]: 0.3, [SHOP.ramen]: 0.4, [SHOP.izakaya]: 0.35, [SHOP.salon]: 0.25, [SHOP.bank]: 0.35, [SHOP.flowers]: 0.4, [SHOP.arcade]: 0.4, [SHOP.parlour]: 0.45 };
/** when it rains, a stand for umbrellas */
const WET: Partial<Record<number, number>> = { [SHOP.store]: 0.9, [SHOP.drugs]: 0.8, [SHOP.ramen]: 0.7, [SHOP.izakaya]: 0.75, [SHOP.cafe]: 0.8, [SHOP.books]: 0.8, [SHOP.salon]: 0.6, [SHOP.bank]: 0.8, [SHOP.clothes]: 0.5, [SHOP.bakery]: 0.5, [SHOP.arcade]: 0.5, [SHOP.parlour]: 0.7, [SHOP.reception]: 0.6, [SHOP.electronics]: 0.5 };
/** m to the next house, at least (`Wall.gap`) */
const GAP = [0, 0.35, 0.8, 1.6, 3, 6, 12, 24];

/** what `buildNear` hands over: m from the tile's corner */
interface Target { x: number; z: number; turn?: number; support?: { y: number; dx: number; dz: number } }

/** A measured storefront replacing the proxy that drew the original
 * things. Keep every draw, check each new position on the final tile. */
export interface Rearrange {
  replaced(f: Plane, u: number): boolean;
  move(name: Name, x: number, z: number): Target | undefined;
}

export interface Around {
  rearrange?: Rearrange;
  tile: Tile;
  seed: number;
  m: Mesh2;
  layer: Layer;
  /** walls: x0, z0, x1, z1, y0, y1; posts: x, z, radius, height */
  stops: readonly number[];
  posts: readonly number[];
  /** 0 … 1 how lively this place is by night, for what belongs to no house */
  alive: number;
  /** is there room over the ground (no deck in the way)? */
  open: (x: number, z: number, y: number) => boolean;
}

type Name = keyof typeof THING;
interface Ask {
  /** the kinds of ground it may stand on (bits) */
  on?: number;
  when?: number;
  look?: number;
  scale?: number;
  /** m over the ground: on top of another */
  lift?: number;
  /** what it takes of the ground, if not its own size: width, length (m) */
  room?: readonly [number, number];
  /** `room` is less than its size: what is firm must not be in the rest of it */
  tight?: boolean;
  /** things standing on each other are shown together */
  share?: number;
}

export function strew(spots: Spots, a: Around): Float32Array {
  return new Strewer(spots, a).all();
}

class Strewer {
  /** the boards by the doors: which, x, z */
  private readonly said: number[] = [];
  private readonly out: number[] = [];
  private changes?: { clear: Rect[]; moves: { name: Name; index: number; to: Target; rack?: Ask }[] };
  /** the heights under what is being set down */
  private readonly high: number[] = [];
  private readonly ground: Ground;
  private readonly room = new Room();
  /** kerbs between road and pavement: ax, az, along (x, z), to the pavement (x, z), length (m) */
  private readonly kerbs: number[][] = [];
  /** the strips and rails that stand along the kerbs */
  private readonly fences: Rect[] = [];
  /** m from a wall to the next house, at least: that one may be another tile's, whose walls nobody here knows */
  private readonly gaps = new Map<Plane, number>();

  constructor(private readonly spots: Spots, private readonly a: Around) {
    const { tile, m, layer, stops, posts } = a, { room } = this;
    if (a.rearrange) this.changes = { clear: [], moves: [] };
    this.ground = new Ground(m);
    room.lay(layer);
    for (let i = 0; i < stops.length; i += 6) room.wall(stops[i], stops[i + 1], stops[i + 2], stops[i + 3]);
    for (let i = 0; i < posts.length; i += 4) room.post(posts[i], posts[i + 1], posts[i + 2]);
    for (const { b, planes } of spots.houses) for (let i = 0; i < planes.length; i++) if (b.walls[i].gap) this.gaps.set(planes[i], GAP[b.walls[i].gap]);
    for (const k of spots.kept) this.keep(k.f, k.u0, k.u1, k.o0, k.o);
    if (spots.displays) for (const f of spots.displays) this.keep(f, 0, f.L, 0, 1.2);
    // (one goes in at a shop's door and looks through its panes: the way to the door is free)
    for (const s of spots.shops) if (!s.shut) {
      const r = this.keep(s.f, s.door - 0.8, s.door + 0.8, 0, s.hall ? 3 : 1.6);
      if (r && a.rearrange?.replaced(s.f, s.door)) this.changes!.clear.push(r);
    }
    for (const y of spots.yards.values()) if (y.car) this.keep(y.f, y.car[0], y.car[1], y.deep - 0.2, y.deep + 5);
    const mouth = narukoMouth(tile);
    if (mouth) room.take(rect(mouth.x / 100, mouth.z / 100, Math.atan2(mouth.cx, mouth.cz), mouth.half / 50, mouth.far / 50));
    for (const b of tile.bars) if (b.zebra && b.level === LEVEL.ground) {
      // where one waits before a crossing, and the kerb is lowered
      const t = (b.a / 128) * Math.PI, rx = -Math.cos(t), rz = Math.sin(t);
      for (const s of [1, -1]) room.take(rect((b.x + rx * s * (b.w / 2 + 130)) / 100, (b.z + rz * s * (b.w / 2 + 130)) / 100, t, 4.4, b.l / 100 + 0.8));
    }
    for (const p of tile.props) {
      if (p.level !== LEVEL.ground) continue;
      const t = (p.a / 128) * Math.PI, x = p.x / 100, z = p.z / 100;
      if (p.t === PROP.subway) room.take(rect(x + Math.sin(t) * (STAIRS.long / 2 - 1.2), z + Math.cos(t) * (STAIRS.long / 2 - 1.2), t, STAIRS.wide + 0.9, STAIRS.long + 3.6));
      if (p.t === PROP.busStop) room.take(rect(x + Math.cos(t) * 2.5, z - Math.sin(t) * 2.5, t, 9, 5));
      if (p.t === PROP.piece && p.p === 5) room.take(rect(x, z, t, 2.4, 2));
    }
    for (const r of tile.runs) {
      if (r.level !== LEVEL.ground || r.t === RUN.wires) continue;
      const half = r.t === RUN.hedge ? Math.max(0.3, r.p / 20) : 0.05;
      for (let i = 2; i < r.pts.length; i += 2) {
        const ax = r.pts[i - 2] / 100, az = r.pts[i - 1] / 100, dx = r.pts[i] / 100 - ax, dz = r.pts[i + 1] / 100 - az, L = Math.sqrt(dx * dx + dz * dz);
        if (L > 0.05) room.take(along(ax, az, dx, dz, L, 2 * half + 0.06, 0.1)), this.fences.push(along(ax, az, dx, dz, L, 2 * half + 0.06, 0.4));
      }
    }
    for (const b of tile.borders) {
      if ((b.left === KIND.road) === (b.right === KIND.road) || (b.left !== KIND.pavement && b.right !== KIND.pavement)) continue;
      const s = b.left === KIND.pavement ? 1 : -1, n = b.pts.length / 2;
      for (let i = 0; i + 1 < n + (b.closed ? 1 : 0); i++) {
        const j = (i + 1) % n, ax = b.pts[2 * i] / 100, az = b.pts[2 * i + 1] / 100, dx = b.pts[2 * j] / 100 - ax, dz = b.pts[2 * j + 1] / 100 - az, L = Math.hypot(dx, dz);
        if (L > 0.8) this.kerbs.push([ax, az, dx / L, dz / L, (dz / L) * s, (-dx / L) * s, L]);
      }
    }
  }

  all(): Float32Array {
    const { spots } = this;
    for (const s of spots.lit) this.lit(s.f, s.u, s.o, s.sign);
    for (const s of spots.shops) this.shop(s);
    for (const m of spots.machines) this.bins(m.f, m.u);
    for (const h of spots.houses) this.house(h);
    this.pots();
    this.racks();
    this.sites();
    this.islands();
    this.kerbside();
    // (12-26: a street of shops had ten things on a hundred metres, where one has sixty to a hundred. What follows throws dice of
    // its own and takes the room that is left: what stood there before stands where it stood)
    for (const s of spots.shops) if (!s.hall) this.before2(s);
    for (const h of spots.houses) this.around(h);
    this.strip();
    if (this.changes?.moves.length) this.reposition();
    return Float32Array.from(this.out.slice(0, MOST * PUT));
  }

  // Move a group together, after the very last draw. Stage the new
  // records with the same clearance, paving and slope checks as put().
  // If any one fails, discard them all. Room is local to this pass.
  private reposition() {
    const { clear, moves } = this.changes!, a = this.out, before = a.length;
    this.changes = undefined;
    for (const r of clear) r.when = 0;
    for (const { name, index: i, to, rack } of moves) {
      const n = this.put(name, to.x, to.z, to.turn ?? a[i + AT.turn], this.dice(to.x, to.z), {
        // Keep the wheel clearance of an angled rack. The full size
        // still has to clear the kerb, posts and reserved paths.
        ...rack, look: a[i + AT.look], scale: a[i + AT.scale], share: a[i + AT.share],
        lift: a[i + AT.lift], when: a[i + AT.when],
      });
      if (n < 0) { a.length = before; return; }
      // A raised stone threshold can slope across the underlying footway.
      // Rotate the local grade into the prop axes, including stacked crates.
      const k = n * PUT, p = to.support;
      if (p && p.y + a[i + AT.lift] > a[k + AT.y]) {
        const t = a[k + AT.turn], s = Math.sin(t), c = Math.cos(t);
        a[k + AT.y] = p.y + a[i + AT.lift];
        a[k + AT.pitch] = p.dx * s + p.dz * c;
        a[k + AT.roll] = p.dx * c - p.dz * s;
      }
    }
    for (let k = 0, j = before; k < moves.length; k++, j += PUT)
      a.copyWithin(moves[k].index, j, j + PUT);
    a.length = before;
  }

  // ---- what may stand where

  private keep(f: Plane, u0: number, u1: number, o0: number, o1: number) {
    const u = (u0 + u1) / 2, o = (o0 + o1) / 2;
    if (u1 <= u0 || o1 <= o0) return;
    const r = { ...rect(f.x(u, o), f.z(u, o), Math.atan2(f.nx, f.nz), u1 - u0, o1 - o0), firm: true };
    this.room.take(r);
    return r;
  }
  private dice(x: number, z: number, more = 0) {
    return new Dice(Math.imul(Math.round(x * 100) + 73 * Math.round(z * 100), 0x9e3779b1) ^ this.a.seed ^ Math.imul(more, 0x2545f491));
  }
  /** Sets one down, if there is room: its middle, the way it faces. Says where in the list it is, −1 where it could not stand. */
  private put(name: keyof typeof THING, x: number, z: number, turn: number, d: Dice, q: Ask = {}): number {
    const kind = THING[name], K = KINDS[kind], scale = q.scale ?? 1, on = q.on ?? OWN | PAVED, w = q.room ? q.room[0] : K.size[0] * scale, l = q.room ? q.room[1] : K.size[2] * scale, share = q.share ?? d.next(), look = q.look ?? 0;
    if (this.out.length >= MOST * PUT || Math.min(x, z, TILE - x, TILE - z) < SIDE) return -1;
    const s = Math.sin(turn), c = Math.cos(turn), g = this.ground, up = q.lift ?? 0, when = q.when ?? WHEN.always, r: Rect = { x, z, s, c, w: w / 2, l: l / 2, when }, { high } = this;
    if (!up && !this.room.free(r)) return -1;
    // (they may stand wheel by wheel, handlebar over handlebar; but in no post, and over no kerb)
    if (q.tight) {
      const W = (K.size[0] * scale) / 2, L = (K.size[2] * scale) / 2;
      if (!this.room.bare({ ...r, w: W, l: L })) return -1;
      for (const a of [-W, W]) for (const b of [-L, 0, L]) if (!((on >> Math.max(0, g.kind(x + c * a + s * b, z - s * a + c * b))) & 1)) return -1;
    }
    // the ground under it: at its corners and between them, one plane, nowhere what it must not stand on
    const n = Math.max(2, Math.ceil(w / 0.4)), m = Math.max(2, Math.ceil(l / 0.4));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
      const a = w * (i / n - 0.5), b = l * (j / m - 0.5), px = x + c * a + s * b, pz = z - s * a + c * b, k = g.kind(px, pz);
      if (k < 0 || !((on >> k) & 1) || (!up && !this.room.clear(px, pz))) return -1;
      high[i * (m + 1) + j] = g.y;
    }
    const y = (i: number, j: number) => high[i * (m + 1) + j], foot = (y(0, 0) + y(0, m) + y(n, 0) + y(n, m)) / 4;
    const pitch = (y(0, m) + y(n, m) - y(0, 0) - y(n, 0)) / (2 * l), roll = (y(n, 0) + y(n, m) - y(0, 0) - y(0, m)) / (2 * w);
    if (Math.abs(pitch) > STEEP || Math.abs(roll) > STEEP * (K.rolls ? 0.7 : 1)) return -1;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) if (Math.abs(y(i, j) - foot - pitch * l * (j / m - 0.5) - roll * w * (i / n - 0.5)) > 0.03) return -1;
    if (!this.a.open(x, z, foot)) return -1;
    if (!up) this.room.take(r);
    if (this.changes) {
      const to = this.a.rearrange!.move(name, x, z);
      if (to) {
        if (!up) this.changes.clear.push(r);
        this.changes.moves.push({ name, index: this.out.length, to, rack: q.tight ? q : undefined });
      }
    }
    this.out.push(kind, look, x, foot + up, z, turn, pitch, roll, when, share, scale, up);
    return this.out.length / PUT - 1;
  }

  /** before a wall: `u` along it, `o` out of it (its middle), `turn` against the way the wall faces */
  private before(f: Plane, name: keyof typeof THING, u: number, o: number, turn: number, d: Dice, q: Ask = {}): number {
    const K = KINDS[THING[name]], scale = q.scale ?? 1, on = q.on ?? FOOT, deep = (Math.abs(Math.cos(turn)) * K.size[2] + Math.abs(Math.sin(turn)) * K.size[0]) * scale, out = o + deep / 2;
    if (out + 0.1 > (this.gaps.get(f) ?? 0) || !this.near(f, u, out, on)) return -1;
    return this.put(name, f.x(u, o), f.z(u, o), Math.atan2(f.nx, f.nz) + turn, d, q.on ? q : { ...q, on });
  }
  /** may something reach `out` m from this wall? On a pavement only as far as `FRONT`, and the way past it stays free; in a lane `LANE` out on the road */
  private near(f: Plane, u: number, out: number, on: number): boolean {
    const g = this.ground;
    if (out <= 0.35) return true;
    let own = true, road = 0;
    for (let o = 0.15; o <= out + WALK + 0.3; o += 0.25) {
      const k = g.kind(f.x(u, o), f.z(u, o));
      if (k === KIND.pavement) own = false;
      else if (k === KIND.road) {
        road = o;
        break;
      } else if (!isLot(k)) return o > out + 0.2;
    }
    if (road && road < out) return (on & ROAD) !== 0 && out <= FRONT && out - road <= LANE && this.lane(f, u, road);
    if (own) return true;
    return out <= FRONT && (!road || road - out >= WALK);
  }
  /** is the road before this wall wide enough for a car to pass what stands on its edge? */
  private lane(f: Plane, u: number, from: number) {
    let o = from;
    while (o < from + 4.6 && this.ground.kind(f.x(u, o), f.z(u, o)) === KIND.road) o += 0.4;
    return o >= from + 4.2;
  }
  /** m of private ground before a wall (up to `most`) */
  private lot(f: Plane, u: number, most = 4) {
    let o = 0.1;
    while (o < most && isLot(this.ground.kind(f.x(u, o), f.z(u, o)))) o += 0.2;
    return o;
  }

  // ---- shops

  private lit(f: Plane, u: number, o: number, sign: number) {
    const d = this.dice(f.x(u), f.z(u), 1);
    // (its faces look up and down the street)
    for (const at of [o, 0.34]) if (this.before(f, 'lit', u, at, Math.PI / 2, d, { look: sign, share: 0 }) >= 0) return;
  }

  /** of these boards one that stands nowhere near yet, −1: every one does (the same words twice in one view are a copy) */
  private fresh(of: readonly number[], x: number, z: number): number {
    let best = -1, far = 13;
    for (const look of of) {
      let d = 40;
      for (let i = 0; i < this.said.length; i += 3) if (this.said[i] === look) d = Math.min(d, Math.hypot(this.said[i + 1] - x, this.said[i + 2] - z));
      if (d > far) (best = look), (far = d);
    }
    if (best >= 0) this.said.push(best, x, z);
    return best;
  }
  private shop(s: ShopSpot) {
    const { f, u0, u1, door, life } = s, kind = s.cell >> 1, d = this.dice(f.x(u0), f.z(u0), 2), w = u1 - u0, side = d.chance(0.5) ? 1 : -1;
    if (s.hall) return this.hall(s, d);
    if (s.shut) {
      // before a shutter: a bicycle left there; or cones and a bar, so that none is; in the morning bags
      const r = d.next();
      if (r < 0.3) this.cycles(f, u0 + 0.95, u1 - 0.95, 1 + d.int(2), d);
      else if (r < 0.3 + 0.22 * life) this.barred(f, u0 + 0.35, u1 - 0.35, d);
      if (life > 0.6 && d.chance(0.35)) this.bags(f, d.range(u0 + 0.3, u1 - 0.6), 2 + d.int(4), d, WHEN.dawn);
      return;
    }
    const beside = (k: number, m: number) => door + k * m, inside = (u: number, half: number) => u - half > u0 - 0.1 && u + half < u1 + 0.1;
    const first = (name: keyof typeof THING, o: number, half: number, turn: () => number, q: Ask) => {
      for (const k of [side, -side]) for (const m of [1.15, 1.5, 1.9]) {
        const u = beside(k, m);
        if (inside(u, half) && this.before(f, name, u, o, turn(), d, q) >= 0) return true;
      }
      return false;
    };
    const askew = (a: number) => () => Math.PI / 2 + d.range(-a, a);
    // ---- a board by the door: chalk on black, or a frame with a poster
    const p = BOARD[kind] ?? 0, morning = kind === SHOP.cafe || kind === SHOP.bakery || kind === SHOP.flowers;
    if (d.chance(p * (0.75 + 0.35 * life))) {
      const own = s.cell - (s.cell >= 18 ? 6 : 4), poster = kind === SHOP.ramen || kind === SHOP.salon || kind === SHOP.clothes, look = this.fresh(kind === SHOP.izakaya ? TAVERN : [own, own ^ 1], f.x(door), f.z(door));
      if (look >= 0) first(poster ? 'poster' : 'board', 0.36, 0.3, askew(0.35), { look, when: WHEN.night | (morning || d.chance(0.4) ? WHEN.dawn : 0) | (d.chance(0.35) ? WHEN.rain : 0) });
    }
    // ---- banners
    const flag = FLAG[kind];
    if (flag && d.chance(flag[0])) {
      const n = 1 + d.int(flag[2]), when = WHEN.dry | (d.chance(0.3) ? WHEN.rain : 0), share = d.next();
      for (let i = 0, u = side > 0 ? u1 - 0.7 : u0 + 0.3; i < n && u > u0 && u < u1; i++, u -= side * d.range(1.15, 1.3)) this.flag(f, u, d.range(-0.12, 0.12), d, { look: flag[1], when, share: share * 0.5 + 0.5 * d.next() });
    }
    // ---- plants
    if (d.chance(PLANT[kind] ?? 0)) {
      if (kind === SHOP.flowers) for (const o of [0.24, 0.62]) this.row(f, u0 + 0.1, u1 - 0.1, o, 40, d);
      else if (d.chance(0.5)) for (const k of d.chance(0.5) ? [1, -1] : [side]) this.before(f, 'tall', beside(k, 1.08), 0.3, d.next() * 6.28, d, { look: d.int(3), scale: d.range(0.85, 1.1) });
      else for (let i = 0, u = side > 0 ? u0 + 0.4 : u1 - 0.4, n = 1 + d.int(3); i < n; i++, u += side * 0.72) this.before(f, 'planter', u, 0.2, d.range(-0.04, 0.04), d, { look: d.int(4) });
    }
    // ---- what bars and kitchens put out: crates, barrels, a tub, boxes
    if (d.chance((POUR[kind] ?? 0) * (0.35 + 0.65 * life))) this.crates(f, side > 0 ? u0 + 0.28 : u1 - 0.28, side, 1 + d.int(3), d, kind === SHOP.izakaya);
    if (life > 0.6 && d.chance(((POUR[kind] ?? 0) + 0.1) * life)) this.bags(f, side > 0 ? u1 - 1.2 : u0 + 0.4, 2 + d.int(5), d, WHEN.dawn);
    // ---- bicycles of who has come, or works there
    if (d.chance((RIDE[kind] ?? 0.12) * (life > 0.95 ? 0.7 : 1.15))) for (const k of [side, -side]) if (this.cycles(f, k > 0 ? door + 1.72 : u0 + 0.75, k > 0 ? u1 - 0.75 : door - 1.72, 1 + d.int(3), d)) break;
    // ---- when it rains, a stand for the umbrellas right by the door
    if (w > 2.2 && d.chance(WET[kind] ?? 0.3)) for (const k of [side, -side]) if (inside(beside(k, 1.08), 0.27) && this.before(f, 'umbrellas', beside(k, 1.08), 0.23, 0, d, { look: d.int(3), when: WHEN.rain }) >= 0) break;
  }

  /** a banner: its foot, and the room its cloth takes, which hangs to the right of the pole for whoever reads it */
  private flag(f: Plane, u: number, turn: number, d: Dice, q: Ask) {
    const t = Math.atan2(f.nx, f.nz) + turn, cloth = rect(f.x(u, 0.36) + 0.43 * Math.cos(t), f.z(u, 0.36) - 0.43 * Math.sin(t), t, 0.46, 0.1, q.when);
    if (this.room.free(cloth) && this.before(f, 'flag', u, 0.36, turn, d, q) >= 0) this.room.take(cloth);
  }

  /** cones along a wall with bars between them: nobody is to leave his bicycle there */
  private barred(f: Plane, u0: number, u1: number, d: Dice) {
    const n = Math.min(4, Math.floor((u1 - u0) / 2)), share = d.next(), look = d.chance(0.6) ? 0 : 1 + d.int(2);
    if (n < 1) return;
    let last = false;
    for (let i = 0, u = (u0 + u1) / 2 - n; i <= n; i++, u += 2) {
      const there = this.before(f, 'cone', u, 0.42, d.range(-0.3, 0.3), d, { look, share, on: OWN | PAVED }) >= 0;
      if (there && last) this.before(f, 'bar', u - 1, 0.42, 0, d, { share, on: OWN | PAVED, lift: BAR_UP });
      last = there;
    }
  }

  /** an office's hall: a pair of plants by the door, or nothing */
  private hall(s: ShopSpot, d: Dice) {
    if (!d.chance(s.life > 0.3 && s.life < 0.8 ? 0.4 : 0.2)) return;
    const look = d.int(3), scale = d.range(0.95, 1.12), share = d.next();
    for (const k of [1, -1]) this.before(s.f, 'tall', s.door + k * 1.35, 0.36, 0, d, { look, scale, share });
  }

  /** a stack of beer crates against the wall, barrels beside it */
  private crates(f: Plane, u: number, way: number, n: number, d: Dice, kegs: boolean) {
    const on = FOOT, look = d.int(5), share = d.next();
    for (let i = 0; i < n; i++, u += way * 0.47) {
      const high = 1 + d.int(i ? 2 : 4), turn = d.range(-0.05, 0.05);
      let y = 0;
      for (let k = 0; k < high; k++, y += 0.3) if (this.before(f, 'crate', u, 0.22, turn + d.range(-0.05, 0.05), d, { on, look: d.chance(0.75) ? look : d.int(5), share, lift: y }) < 0) break;
    }
    if (kegs && d.chance(0.6)) for (let i = 0, m = 1 + d.int(3); i < m; i++, u += way * 0.27) this.before(f, 'keg', u, 0.16, d.next() * 6.28, d, { on, share });
    if (d.chance(0.45)) this.before(f, 'bucket', u + way * 0.12, 0.3, d.next() * 6.28, d, { on, look: d.int(3), share: Math.max(share, d.next()) });
    if (d.chance(0.35)) for (let k = 0, m = 1 + d.int(3), q = d.next(); k < m; k++) if (this.before(f, 'box', u + way * 0.62, 0.21, d.range(-0.08, 0.08), d, { on, share: q, lift: k * 0.195, when: WHEN.dry | (d.chance(0.5) ? WHEN.rain : 0) }) < 0) break;
  }

  /** the machine's bin: at one side of it */
  private bins(f: Plane, u: number) {
    const d = this.dice(f.x(u), f.z(u), 3);
    for (const k of d.chance(0.5) ? [1, -1] : [-1, 1]) if (this.before(f, 'bin', u + k * 0.76, 0.24, d.range(-0.04, 0.04), d, { look: d.int(2), share: 0 }) >= 0) return;
  }

  /** one pot of a row, `u` its near side (`look`: which plant); says where the next one's begins */
  private pot(f: Plane, u: number, o: number, d: Dice): number {
    const r = d.next(), on = FOOT, name = r < 0.12 ? 'tall' : r < 0.24 ? 'planter' : 'pot', scale = name === 'tall' ? d.range(0.7, 0.95) : name === 'pot' ? d.range(0.68, 1.12) : 1, w = KINDS[THING[name]].size[0] * scale;
    this.before(f, name, u + w / 2, Math.max(o, name === 'tall' ? 0.24 : 0.16), name === 'planter' ? d.range(-0.06, 0.06) : d.next() * 6.28, d, { on, look: d.int(name === 'tall' ? 3 : name === 'planter' ? 4 : 8), scale });
    return u + w;
  }
  /** pots side by side along a wall, `n` at most, here and there a hand between them */
  private row(f: Plane, u0: number, u1: number, o: number, n: number, d: Dice) {
    for (let u = u0, i = 0; i < n && u < u1 - 0.3; i++, u += d.chance(0.2) ? d.range(0.15, 0.4) : d.range(0.01, 0.07)) u = this.pot(f, u, o + d.range(-0.02, 0.04), d);
  }
  /** the pots before the houses: where each house has them, but none in another; often a few more than it said */
  private pots() {
    const { pots } = this.spots;
    for (let i = 0; i < pots.length; ) {
      const { f } = pots[i], us: number[] = [], o = pots[i].o;
      for (; i < pots.length && pots[i].f === f; i++) us.push(pots[i].u);
      us.sort((a, b) => a - b);
      const d = this.dice(f.x(us[0]), f.z(us[0]), 4);
      let at = 0.1;
      for (const u of us) for (let k = 0, n = d.chance(0.35) ? 2 : 1; k < n && at < f.L - 0.3; k++) at = this.pot(f, Math.max(at, k ? 0 : u - 0.18), o, d) + 0.03;
    }
  }

  // ---- bicycles

  /**
   * Up to `n` bicycles between two places along a wall: where there is room before it side by side, their front wheels to
   * the wall, else one behind the other along it.
   */
  private cycles(f: Plane, u0: number, u1: number, n: number, d: Dice, q: Ask = {}) {
    // (between a door and the end of a shop's panes there is often a hand too little: then it stands before the pillar, too)
    if (u1 < u0 - 0.6) return 0;
    if (u1 < u0) u0 = u1 = (u0 + u1) / 2;
    const mid = (u0 + u1) / 2, deep = Math.min(this.lot(f, mid), this.gaps.get(f) ?? 0), kind = () => (d.chance(0.2) ? 'mama' : 'bicycle') as 'mama' | 'bicycle';
    let set = 0;
    if (deep > 2.05) {
      const lean = d.range(-0.3, 0.3);
      for (let u = u0 - 0.6 + d.range(0, Math.max(0, u1 - u0 - 0.6 * n)), i = 0; i < n && u < u1 + 0.7; i++, u += d.range(0.6, 0.78)) if (this.before(f, kind(), u, 1.02 + d.range(-0.05, 0.05), Math.PI + lean + d.range(-0.07, 0.07), d, { look: d.int(8), on: OWN, room: [0.6, 1.84], ...q }) >= 0) set++;
      return set;
    }
    const way = d.chance(0.5) ? 1 : -1;
    for (let u = u0 + (u1 - u0 > 2 ? d.range(0, 0.5) : (u1 - u0) / 2), i = 0; i < n && u <= u1 + 0.01; i++, u += d.range(1.92, 2.3)) if (this.before(f, kind(), u, 0.34, (way * Math.PI) / 2 + d.range(-0.05, 0.05), d, { look: d.int(8), ...q }) >= 0) set++;
    return set;
  }

  /** the racks the survey's streets have (`street.ts` piece 4): five hoops 60 cm apart */
  private racks() {
    for (const p of this.a.tile.props) {
      if (p.t !== PROP.piece || p.p !== 4 || p.level !== LEVEL.ground) continue;
      const a = (p.a / 128) * Math.PI, s = Math.sin(a), c = Math.cos(a), x = p.x / 100, z = p.z / 100, d = this.dice(x, z, 5), kind = () => (d.chance(0.18) ? 'mama' : 'bicycle') as 'mama' | 'bicycle';
      // across the hoops where the pavement has the room, else aslant, their tails to the kerb: every second place
      let set = 0;
      for (const [turn, step, f] of [[Math.PI, 0.6, -0.1], [Math.PI - 1.12, 1.2, -0.42]] as const) {
        for (let r = -1.5 * 0.6 - 0.6; r <= 1.5; r += step) {
          if (!d.chance(0.72)) continue;
          const t = a + turn + d.range(-0.04, 0.04);
          if (this.put(kind(), x + c * r + s * f, z - s * r + c * f, t, d, { look: d.int(8), on: PAVED | OWN, room: [0.5, 1.8] }) >= 0) set++;
        }
        if (set) break;
      }
    }
  }

  // ---- houses

  private house(h: HouseSpot) {
    const { b, l, planes, plan } = h, d = this.dice(b.ring[0] / 100, b.ring[1] / 100, 6), flats = b.use === USE.flats, home = plan !== null;
    const yard = home ? this.spots.yards.get(planes[plan.wall]) : undefined;
    if (home) {
      const f = planes[plan.wall];
      if (yard?.car && d.chance(0.6)) {
        // beside where the car would stand, their front wheels to the house
        const [u0, u1] = yard.car, left = u0 > 0;
        for (let i = 0, u = left ? u0 + 0.35 : u1 - 0.35, n = 1 + d.int(2); i < n; i++, u += left ? 0.66 : -0.66) this.before(f, d.chance(0.35) ? 'mama' : 'bicycle', u, 1.05, Math.PI + d.range(-0.08, 0.08), d, { look: d.int(8), on: OWN, room: [0.6, 1.84] });
      } else if (d.chance(flats ? 0.85 : 0.6)) {
        const n = flats ? 2 + d.int(4) : 1 + d.int(2), left = plan.u < f.L / 2;
        // (an apartment house keeps them between the doors under its gallery, or in a row before it)
        if (!this.cycles(f, left ? plan.u + 1.9 : 0.95, left ? f.L - 0.95 : plan.u - 1.9, n, d)) this.cycles(f, left ? 0.95 : plan.u + 1.9, left ? plan.u - 1.9 : f.L - 0.95, n, d);
      }
    }
    // ---- a cone before the place for the car: nobody else is to stand there
    if (yard?.car && d.chance(0.14)) this.before(planes[plan!.wall], 'cone', (yard.car[0] + yard.car[1]) / 2, Math.max(0.3, yard.deep - 0.75), d.next() * 6.28, d, { on: OWN, look: d.int(3) });
    // ---- the walls without a shop or a door
    for (const [i, f] of planes.entries()) {
      const w = b.walls[i];
      if (h.shops[i] || (home && i === plan.wall) || f.L < 1.6 || w.gap < 2 || b.build === 3) continue;
      const e = this.dice(f.x(0), f.z(0), 7);
      if (w.street >= 1 && w.set <= 1 && w.street <= 2 && l.life > 0.55 && (b.use === USE.shop || b.use === USE.mixed || b.use === USE.office) && l.storeys <= 9) {
        // a kitchen's back wall on a lane
        if (e.chance(0.7 * l.life)) this.crates(f, e.range(0.4, Math.max(0.5, f.L - 1.5)), 1, 1 + e.int(3), e, e.chance(0.5));
        else if (e.chance(0.4 * l.life)) this.barred(f, 0.5, f.L - 0.5, e);
        if (e.chance(0.5 * l.life)) this.bags(f, e.range(0.5, Math.max(0.6, f.L - 0.6)), 2 + e.int(4), e, l.life > 0.8 ? WHEN.dawn | WHEN.dark : WHEN.dawn);
      } else if (w.street >= 1 && w.set <= 2 && flats && e.chance(0.6)) this.cycles(f, 0.95, f.L - 0.95, 2 + e.int(5), e);
      else if (home && w.gap >= 2 && w.gap <= 4 && e.chance(0.3)) this.cycles(f, 0.95, f.L - 0.95, 1, e);
      // old wooden houses have their rows of pots round the corner too
      if (home && w.street >= 1 && w.set <= 1 && e.chance(l.front === FACE.mortar ? 0.65 : 0.3)) {
        const u = e.range(0.2, Math.max(0.3, f.L - 2.5));
        this.row(f, u, f.L - 0.1, 0.24, 2 + e.int(6), e);
      }
    }
    // ---- an old shopfront's pots, though nobody sells there any more
    if (!home && l.storeys <= 3 && l.life < 0.75 && b.use !== USE.office) for (const [i, f] of planes.entries()) {
      if (h.shops[i] && d.chance(0.45)) this.row(f, d.chance(0.5) ? 0.1 : Math.max(0.1, f.L - 2.2), f.L - 0.1, 0.24, 2 + d.int(5), d);
    }
  }

  /** of a heap only one bag found its place: it is taken away again. One alone on a pavement is a stone to whoever drives by */
  private heap(from: number) {
    if (this.out.length === from + PUT) this.out.length = from;
  }
  /** a heap of refuse bags against a wall, without a net */
  private bags(f: Plane, u: number, n: number, d: Dice, when: number) {
    const share = d.next(), from = this.out.length;
    for (let i = 0; i < n; i++) this.before(f, 'sack', u + (i >> 1) * 0.5 + (i & 1) * 0.2, i & 1 ? 0.67 : 0.29, slack(d), d, { on: FOOT, look: d.int(4), when, share, scale: d.range(0.8, 1.05), room: SACK });
    this.heap(from);
  }

  // ---- along the kerb

  /**
   * A collection point: bags in two rows under the ward's net, tied cardboard beside them. (x, z): its middle, `t` along
   * the street, `n` away from the road.
   */
  private refuse(x: number, z: number, tx: number, tz: number, d: Dice, on: number) {
    if (this.out.length > (MOST - HEAP.length - 4) * PUT) return false;
    const turn = Math.atan2(-tz, tx), net = this.put('net', x, z, turn, d, { when: WHEN.dawn, on, look: d.int(2), share: 0 });
    if (net < 0) return false;
    // (under the net, where its bumps are: `tools/blender/things/yard.py` drapes it over these)
    const g = this.ground, s = Math.sin(turn), c = Math.cos(turn), pitch = this.out[net * PUT + AT.pitch], roll = this.out[net * PUT + AT.roll];
    for (const [k, [r, f, scale]] of HEAP.entries()) {
      const px = x + c * r + s * f, pz = z - s * r + c * f, a = k * 1.7, look = (k * 3 + d.int(4)) % 4;
      if (g.kind(px, pz) >= 0) this.out.push(THING.sack, look, px, g.y, pz, turn + a, pitch * Math.cos(a) + roll * Math.sin(a), roll * Math.cos(a) - pitch * Math.sin(a), WHEN.dawn, 0, scale, 0);
    }
    const a = turn, side = d.chance(0.5) ? 1.42 : -1.42;
    if (d.chance(0.6)) for (let k = 0, m = 1 + d.int(3), q = d.next(); k < m; k++) if (this.put('carton', x + c * side, z - s * side, a + d.range(-0.1, 0.1), d, { when: WHEN.dawn, on, share: q, lift: k * 0.2, look: d.int(2) }) < 0) break;
    return true;
  }

  private kerbside() {
    const { tile, alive } = this.a, points: number[][] = [], bare = alive < 0.12;
    const poles = tile.props.filter((p) => (p.t === PROP.pole || p.t === PROP.lamp) && p.level === LEVEL.ground);
    if (bare) return;
    const want = Math.min(6, Math.round(tile.buildings.filter((b) => b.build !== 3).length / 16));
    // ---- the morning's refuse: at a pole, 40 m from the next
    const order = poles.map((p) => ({ p, q: this.dice(p.x / 100, p.z / 100, 8).next() })).sort((a, b) => a.q - b.q);
    for (const { p } of order) {
      if (points.length >= want) break;
      const x = p.x / 100, z = p.z / 100, d = this.dice(x, z, 9);
      if (points.some(([a, b]) => Math.hypot(a - x, b - z) < 40)) continue;
      const k = this.kerbAt(x, z);
      if (k) {
        // on the pavement, in the poles' strip
        const [ax, az, tx, tz, nx, nz] = k, s = (x - ax) * tx + (z - az) * tz;
        for (const m of d.chance(0.5) ? [1.55, -1.55] : [-1.55, 1.55]) if (this.refuse(ax + tx * (s + m) + nx * 0.68, az + tz * (s + m) + nz * 0.68, tx, tz, d, PAVED)) {
          points.push([x, z]);
          break;
        }
      } else {
        const w = this.wallAt(x, z);
        if (!w) continue;
        for (const m of [1.6, -1.6, 2.4, -2.4, 3.4, -3.4]) if (this.lane2(w, m) && this.refuse(w.x + w.tx * m + w.nx * 0.58, w.z + w.tz * m + w.nz * 0.58, w.tx, w.tz, d, FOOT)) {
          points.push([x, z]);
          break;
        }
      }
    }
    // ---- by night in the quarters of bars: heaps of bags at the poles' feet, waiting for the lorry
    if (alive > 0.8) for (const p of poles) {
      const x = p.x / 100, z = p.z / 100, d = this.dice(x, z, 10), k = this.kerbAt(x, z);
      if (!k || !d.chance(0.45)) continue;
      const [ax, az, tx, tz, nx, nz] = k, s = (x - ax) * tx + (z - az) * tz, way = d.chance(0.5) ? 1 : -1, share = d.next(), from = this.out.length;
      for (let i = 0, n = 2 + d.int(5); i < n; i++) {
        const along = s + way * (0.5 + (i >> 1) * 0.5 + (i & 1) * 0.2), out = i & 1 ? 0.92 : 0.5;
        this.put('sack', ax + tx * along + nx * out, az + tz * along + nz * out, Math.atan2(nx, nz) + slack(d), d, { on: PAVED, look: d.int(4), when: WHEN.dark | WHEN.dawn, share, scale: d.range(0.8, 1.05), room: SACK });
      }
      this.heap(from);
    }
    // ---- cones at the kerb of a shopping street: nobody is to stop there, or leave his bicycle
    if (alive > 0.6) for (const p of poles) {
      const x = p.x / 100, z = p.z / 100, d = this.dice(x, z, 14), k = this.kerbAt(x, z);
      if (!k || !d.chance(0.13)) continue;
      const [ax, az, tx, tz, nx, nz] = k, way = d.chance(0.5) ? 1 : -1, look = d.chance(0.75) ? 0 : 1 + d.int(2), share = d.next();
      for (let i = 0, n = 2 + d.int(3), s = (x - ax) * tx + (z - az) * tz + way * d.range(0.8, 1.4); i < n; i++, s += way * d.range(1.3, 2.4)) {
        const out = d.range(0.34, 0.5);
        this.put('cone', ax + tx * s + nx * out, az + tz * s + nz * out, d.next() * 6.28, d, { on: PAVED, look, share });
      }
    }
    // ---- bicycles left along the guard pipes, where many go out and few look
    if (alive > 0.45) for (const [i, r] of tile.runs.entries()) {
      if (r.t !== RUN.guard || r.level !== LEVEL.ground) continue;
      for (let j = 2; j < r.pts.length; j += 2) {
        const ax = r.pts[j - 2] / 100, az = r.pts[j - 1] / 100, dx = r.pts[j] / 100 - ax, dz = r.pts[j + 1] / 100 - az, L = Math.hypot(dx, dz);
        if (L < 4) continue;
        const d = this.dice(ax, az, 11 + i), k = this.kerbAt(ax + dx / 2, az + dz / 2);
        if (!k || !d.chance(Math.min(0.75, L * 0.03) * (alive > 0.95 ? 0.7 : 1))) continue;
        const [, , , , nx, nz] = k, n = 1 + d.int(5), way = d.chance(0.5) ? 0 : Math.PI;
        for (let q = 0, s = d.range(1.2, Math.max(1.3, L - 1.9 * n)); q < n && s < L - 1; q++, s += d.range(1.9, 2.15)) this.put(d.chance(0.15) ? 'mama' : 'bicycle', ax + (dx / L) * s + nx * 0.36, az + (dz / L) * s + nz * 0.36, Math.atan2(dx, dz) + way + d.range(-0.05, 0.05), d, { on: PAVED, look: d.int(8), room: [0.5, 1.84], when: WHEN.dry | (d.chance(0.6) ? WHEN.rain : 0) });
      }
    }
  }
  /** the kerb a post stands behind, at most 1.3 m */
  private kerbAt(x: number, z: number): number[] | null {
    let best: number[] | null = null, least = 1.3;
    for (const k of this.kerbs) {
      const dx = x - k[0], dz = z - k[1], s = dx * k[2] + dz * k[3], o = dx * k[4] + dz * k[5];
      if (o > 0 && o < least && s > 0 && s < k[6]) (least = o), (best = k);
    }
    return best;
  }
  /** the wall a pole in a lane stands before, at most 1.2 m: a place on it, along it and out of it */
  private wallAt(x: number, z: number) {
    let best = 1.2, out: { x: number; z: number; tx: number; tz: number; nx: number; nz: number; from: number; to: number } | null = null;
    this.room.near(x, z, best, (ax, az, bx, bz) => {
      const L = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / L, tz = (bz - az) / L, s = (x - ax) * tx + (z - az) * tz, o = (x - ax) * tz - (z - az) * tx;
      if (L < 3 || s < 0 || s > L || o < 0 || o >= best) return;
      (best = o), (out = { x: ax + tx * s, z: az + tz * s, tx, tz, nx: tz, nz: -tx, from: -s, to: L - s });
    });
    return out as { x: number; z: number; tx: number; tz: number; nx: number; nz: number; from: number; to: number } | null;
  }
  /** is there wall enough behind a heap, and road enough before it? */
  private lane2(w: { x: number; z: number; tx: number; tz: number; nx: number; nz: number; from: number; to: number }, m: number) {
    if (m - 1.1 < w.from || m + 1.1 > w.to) return false;
    let road = 0;
    for (let o = 0.2; o < 6; o += 0.4) {
      const k = this.ground.kind(w.x + w.tx * m + w.nx * o, w.z + w.tz * m + w.nz * o);
      if (k === KIND.road && o > 1.1) road += 0.4;
      if (k === KIND.pavement) return false;
    }
    return road >= 2.8;
  }

  // ---- groups, as people leave them

  /** one on the other, `n` of them, each `step` m high; did the lowest find its place? */
  private pile(f: Plane, name: Name, u: number, o: number, n: number, step: number, d: Dice, q: Ask, look: (k: number) => number = () => 0): boolean {
    for (let k = 0; k < n; k++) if (this.before(f, name, u + (k ? d.range(-0.02, 0.02) : 0), o, d.range(-0.06, 0.06), d, { ...q, look: look(k), lift: k * step }) < 0) return k > 0;
    return true;
  }
  /** On top of the `i`th of the list: `r` m to its left, `f` ahead, `up` over its foot. */
  private onto(i: number, name: Name, r: number, f: number, up: number, turn: number, look: number) {
    const { out } = this, a = i * PUT, t = out[a + AT.turn], s = Math.sin(t), c = Math.cos(t), pitch = out[a + AT.pitch], roll = out[a + AT.roll], q = Math.sin(turn), p = Math.cos(turn);
    if (out.length < MOST * PUT) out.push(THING[name], look, out[a + AT.x] + c * r + s * f, out[a + AT.y] + up + pitch * f + roll * r, out[a + AT.z] - s * r + c * f, t + turn, pitch * p + roll * q, roll * p - pitch * q, out[a + AT.when], out[a + AT.share], 1, up);
  }
  /** a hand trolley as it was left, with what is still on it */
  private laden(i: number, d: Dice) {
    if (i < 0) return false;
    for (const f of [0.2, -0.14]) for (let k = 0, n = d.int(4); k < n; k++) this.onto(i, 'case', d.range(-0.03, 0.03), f, 0.172 + 0.3 * k, d.range(-0.08, 0.08), d.int(4));
    return true;
  }
  /** What a lorry has just left at a kitchen's or a shop's side: piles of folding crates and of boxes, polystyrene for the fish; a trolley beside them. */
  private delivered(f: Plane, u: number, way: number, n: number, d: Dice, when: number, fish: boolean): boolean {
    const share = d.next(), q = { on: FOOT, when, share }, tone = d.int(4), greens = fish && d.chance(0.6);
    let any = false;
    for (let i = 0; i < n; i++) {
      const r = d.next(), name: Name = r < 0.45 ? 'tray' : fish && r > 0.8 ? 'box' : 'case', wide = KINDS[THING[name]].size[0], high = 1 + d.int(name === 'case' ? 4 : 5);
      const set = this.pile(f, name, u + (way * wide) / 2, 0.23, high, name === 'box' ? 0.195 : name === 'tray' ? 0.302 : 0.3, d, q, name === 'tray' ? (k) => (greens && k === high - 1 ? 4 + d.int(3) : tone) : name === 'case' ? () => d.int(4) : undefined);
      (any ||= set), (u += way * (wide + d.range(0.03, 0.14)));
    }
    if (any && d.chance(0.35)) this.laden(this.before(f, 'dolly', u + way * 0.5, 0.3, d.chance(0.5) ? Math.PI / 2 : -Math.PI / 2, d, { ...q, look: d.int(3) }), d);
    return any;
  }
  /** where one cleans up: mop and broom at the wall, a pail or two, the hose */
  private cleaning(f: Plane, u: number, way: number, d: Dice, when: number): boolean {
    const share = d.next(), q = { on: FOOT, when, share };
    if (this.before(f, 'mop', u, 0.22, 0, d, { ...q, look: d.int(3) }) < 0) return false;
    for (let i = 0, n = 1 + d.int(2), x = u + way * 0.52; i < n; i++, x += way * d.range(0.3, 0.36)) this.before(f, 'pail', x, d.range(0.18, 0.3), d.next() * 6.28, d, { ...q, look: d.int(4), scale: d.range(0.92, 1.1) });
    if (d.chance(0.5)) this.before(f, 'hose', u - way * 0.72, 0.34, d.range(-0.2, 0.2), d, { ...q, look: d.int(2) });
    return true;
  }
  /** a table with stools at its sides, along the wall */
  private seats(f: Plane, u: number, d: Dice, when: number, look: number): boolean {
    const share = d.next(), q = { on: FOOT, when, share }, tone = d.int(4);
    if (this.before(f, 'table', u, 0.36, d.next() * 6.28, d, { ...q, look }) < 0) return false;
    for (const k of [1, -1]) this.before(f, 'stool', u + k * d.range(0.5, 0.6), d.range(0.26, 0.42), d.next() * 6.28, d, { ...q, look: tone });
    return true;
  }
  /** one and the same side by side along a wall, `step` m apart; how many found their place */
  private line(f: Plane, name: Name, u: number, way: number, o: number, n: number, step: () => number, d: Dice, q: Ask, look: (i: number) => number, turn = 0.03): number {
    let set = 0;
    for (let i = 0; i < n; i++, u += way * step()) if (this.before(f, name, u, o, d.range(-turn, turn), d, { on: FOOT, ...q, look: look(i) }) >= 0) set++;
      else if (set) break;
    return set;
  }
  /** scooters: side by side with their front wheels to the wall where the ground before it is the house's, else along it */
  private scooters(f: Plane, u: number, way: number, n: number, d: Dice, q: Ask, firm = -1): number {
    const deep = Math.min(this.lot(f, u), this.gaps.get(f) ?? 0), look = () => (firm < 0 ? d.int(6) : firm), lean = d.range(-0.2, 0.2), along = (d.chance(0.5) ? Math.PI : -Math.PI) / 2;
    let set = 0;
    for (let i = 0; i < n; i++, u += way * (deep > 2.05 ? d.range(0.76, 0.9) : 2.02)) {
      if (deep > 2.05 ? this.before(f, 'scooter', u, 1.02, Math.PI + lean + d.range(-0.06, 0.06), d, { on: OWN, ...q, look: look() }) < 0 : this.before(f, 'scooter', u + way * 0.6, 0.42, along + d.range(-0.05, 0.05), d, { on: FOOT, ...q, look: look() }) < 0) break;
      set++;
    }
    return set;
  }

  /** place after place along a shop's front, from its ends towards the door or away from it, until one is free; `half` m: half of what is set down */
  private seek(s: ShopSpot, side: number, half: number, set: (u: number, way: number) => unknown, from: 'end' | 'door' = 'end'): boolean {
    for (const k of [side, -side]) {
      const end = k > 0 ? s.u1 - half - 0.05 : s.u0 + half + 0.05, door = s.shut ? (s.u0 + s.u1) / 2 : s.door + k * (0.88 + half), n = Math.floor(((end - door) * k) / 0.42);
      for (let i = 0; i <= n; i++) if (set(from === 'end' ? end - k * i * 0.42 : door + k * i * 0.42, from === 'end' ? -k : k)) return true;
    }
    return false;
  }
  /** what else a shop has before it, open or shut */
  private before2(s: ShopSpot) {
    const { f, u0, u1, life } = s, kind = s.cell >> 1, d = this.dice(f.x(u0), f.z(u0), 21), side = d.chance(0.5) ? 1 : -1, w = u1 - u0, { dawn, night, dry, dark, always } = WHEN, much = 0.45 + 0.55 * life, yes = (p: number) => d.chance(p * much);
    const eats = kind === SHOP.izakaya || kind === SHOP.ramen, by = (name: Name, half: number, o: number, turn: number, q: Ask, from: 'end' | 'door' = 'end') => this.seek(s, side, half, (u) => this.before(f, name, u, o, turn, d, { on: FOOT, ...q }) >= 0, from);
    if (s.shut) {
      if (yes(0.42)) this.seek(s, side, 0.27, (u, way) => this.delivered(f, u, way, 1 + d.int(3), d, dawn | (d.chance(0.25) ? night : 0), d.chance(0.5)));
      if (yes(0.3)) this.crates(f, side > 0 ? u0 + 0.3 : u1 - 0.3, side, 1 + d.int(3), d, d.chance(0.5));
      if (yes(0.22)) this.scooters(f, u0 + 0.6, 1, 1 + d.int(2), d, { when: always, share: d.next() }, d.chance(0.25) ? 6 + d.int(2) : -1);
      else if (yes(0.45)) this.cycles(f, u0 + 0.9, u1 - 0.9, 1 + d.int(4), d);
      if (yes(0.3)) this.bags(f, d.range(u0 + 0.3, u1 - 0.6), 2 + d.int(5), d, dark | (d.chance(0.6) ? dawn : 0));
      if (yes(0.15)) this.seek(s, -side, 0.35, (u, way) => this.cleaning(f, u, way, d, always));
      return;
    }
    // ---- by the door: a menu under a lamp
    if (yes(eats ? 0.65 : kind === SHOP.cafe ? 0.5 : kind === SHOP.bakery || kind === SHOP.salon ? 0.2 : 0)) by('menu', 0.23, 0.26, d.range(-0.25, 0.25), { look: kind === SHOP.cafe || kind === SHOP.bakery ? 1 : 0, when: night | (d.chance(0.55) ? dawn : 0) | (d.chance(0.6) ? WHEN.rain : 0) }, 'door');
    if (eats) {
      // who waits for a bowl of noodles sits; before a bar one stands at a table
      if (yes(kind === SHOP.ramen ? 0.55 : 0.18)) this.seek(s, side, 0.16, (u, way) => this.line(f, 'stool', u, way, 0.22, 3 + d.int(4), () => d.range(0.36, 0.46), d, { when: dry, share: d.next() }, ((t) => () => t)(d.int(4)), 3), 'door');
      if (yes(kind === SHOP.izakaya ? 0.4 : 0.1)) this.seek(s, -side, 0.8, (u) => this.seats(f, u, d, night | (d.chance(0.3) ? dawn : 0), d.int(3)), 'door');
      if (yes(0.55)) this.seek(s, side, 0.27, (u, way) => this.delivered(f, u, way, 1 + d.int(3), d, dawn | (d.chance(0.35) ? night : 0), true));
      if (yes(0.45)) this.crates(f, side > 0 ? u1 - 0.3 : u0 + 0.3, -side, 1 + d.int(3), d, d.chance(0.5));
      if (yes(0.35)) by('bucket', 0.26, 0.28, 0, { look: d.int(3), when: dark | (d.chance(0.5) ? dawn : 0) });
      if (yes(0.32)) this.seek(s, -side, 0.35, (u, way) => this.cleaning(f, u, way, d, d.chance(0.5) ? dawn : always));
      if (yes(0.4)) this.bags(f, side > 0 ? u0 + 0.3 : u1 - 1.3, 2 + d.int(6), d, dark | (d.chance(0.5) ? dawn : 0));
      if (yes(0.25)) this.scooters(f, side > 0 ? u1 - 0.4 : u0 + 0.4, -side, 1 + d.int(2), d, { when: always, share: d.next() }, d.chance(0.6) ? 6 + d.int(2) : -1);
      if (yes(0.4)) this.banners(s, -side, 1 + d.int(3), d, kind === SHOP.ramen ? (d.chance(0.5) ? 0 : 8) : 7);
    }
    // ---- what is sold outside
    const table = kind === SHOP.drugs ? [0.85, 4, d.chance(0.6) ? 0 : 4] : kind === SHOP.books ? [0.85, 2, 3] : kind === SHOP.electronics ? [0.45, 2, 0] : kind === SHOP.bakery ? [0.35, 1, 1] : kind === SHOP.store ? [0.25, 1, 2] : kind === SHOP.flowers ? [0.3, 1, 2] : kind === SHOP.clothes ? [0.15, 1, 4] : null;
    if (table && d.chance(table[0])) this.seek(s, side, 0.47, (u, way) => this.line(f, 'wagon', u, way, 0.36, 1 + d.int(table[1]), () => d.range(0.95, 1.08), d, { when: dry, share: d.next() * 0.8 }, () => table[2]));
    if (kind === SHOP.clothes && d.chance(0.8)) this.seek(s, side, 0.62, (u, way) => this.line(f, 'rail', u, way, 0.32, 1 + d.int(3), () => d.range(1.28, 1.4), d, { when: dry, share: d.next() * 0.8 }, () => 0, 0.06));
    const capsules = kind === SHOP.arcade ? [0.9, 7] : kind === SHOP.electronics ? [0.5, 6] : kind === SHOP.books || kind === SHOP.parlour ? [0.35, 4] : kind === SHOP.store || kind === SHOP.drugs ? [0.2, 3] : null;
    if (capsules && d.chance(capsules[0])) this.seek(s, -side, 0.16, (u, way) => this.line(f, 'gacha', u, way, 0.24, 2 + d.int(capsules[1]), () => 0.315, d, { when: always, share: d.next() * 0.8 }, () => d.int(3), 0.01));
    if (kind === SHOP.flowers) this.seek(s, side, 0.16, (u, way) => this.line(f, 'pail', u, way, 0.75, 3 + d.int(4), () => d.range(0.33, 0.45), d, { when: dry, share: d.next() }, () => d.int(4), 3));
    // ---- what comes in the morning, what goes at night
    if (kind === SHOP.store || kind === SHOP.drugs || kind === SHOP.bakery || kind === SHOP.electronics || kind === SHOP.clothes) {
      if (yes(0.35) && w > 3) by('cage', 0.57, 0.46, Math.PI / 2, { when: dawn, look: d.chance(0.75) ? 0 : 1 });
      if (yes(0.5)) this.seek(s, -side, 0.27, (u, way) => this.delivered(f, u, way, 2 + d.int(3), d, dawn | (d.chance(0.3) ? night : 0), false));
    }
    // ---- cloth on poles
    const cloth = kind === SHOP.drugs ? 1 : kind === SHOP.bakery || kind === SHOP.store ? 9 : kind === SHOP.parlour ? 4 + d.int(2) : kind === SHOP.electronics ? 3 : kind === SHOP.arcade ? 5 : -1;
    if (cloth >= 0 && yes(kind === SHOP.parlour ? 0.95 : 0.5)) this.banners(s, -side, kind === SHOP.parlour ? 4 + d.int(4) : 2 + d.int(3), d, cloth);
    if (kind === SHOP.cafe && yes(0.55)) this.seek(s, side, 0.8, (u) => this.seats(f, u, d, dry, d.int(3)), 'door');
    if ((kind === SHOP.salon || kind === SHOP.cafe) && yes(0.45)) this.row(f, side > 0 ? s.door + 1 : u0 + 0.1, side > 0 ? u1 - 0.1 : s.door - 1, 0.22, 2 + d.int(4), d);
    // ---- who is inside came by bicycle
    if (yes((RIDE[kind] ?? 0.12) * 1.1)) for (const k of [-side, side]) if (this.cycles(f, k > 0 ? s.door + 1.5 : u0 + 0.6, k > 0 ? u1 - 0.6 : s.door - 1.5, 2 + d.int(5), d)) break;
    if (!eats && yes(0.12)) this.scooters(f, side > 0 ? u1 - 0.4 : u0 + 0.4, -side, 1 + d.int(2), d, { when: always, share: d.next() });
    if (yes(eats || kind === SHOP.store || kind === SHOP.parlour || kind === SHOP.arcade ? 0.3 : 0.05)) by('ash', 0.13, 0.2, 0, { when: always });
    if (yes(0.16)) by('litter', 0.36, 0.45, d.chance(0.5) ? 0 : Math.PI, { when: dry, look: d.int(2) });
  }
  /** banners from one side of a front on */
  private banners(s: ShopSpot, side: number, n: number, d: Dice, look: number) {
    const when = WHEN.dry | (d.chance(0.3) ? WHEN.rain : 0), share = d.next();
    for (let i = 0, u = side > 0 ? s.u1 - 0.7 : s.u0 + 0.3; i < n && u > s.u0 && u < s.u1; i++, u -= side * d.range(0.95, 1.2)) this.flag(s.f, u, d.range(-0.12, 0.12), d, { look, when, share: share * 0.5 + 0.5 * d.next() });
  }

  /** round a house, where nobody sells anything: what is kept at a wall because there is no room for it elsewhere */
  private around(h: HouseSpot) {
    const { b, l, planes, plan } = h, flats = b.use === USE.flats, home = plan !== null, trade = b.use === USE.shop || b.use === USE.mixed, old = l.front === FACE.mortar, { dawn, dark, always } = WHEN;
    if (b.build === 3) return;
    for (const [i, f] of planes.entries()) {
      const wall = b.walls[i];
      if (h.shops[i] || f.L < 1.8 || wall.gap < 2 || wall.street < 1 || wall.set > 2 || l.storeys > 12 || (b.use === USE.office && l.life < 0.5)) continue;
      const d = this.dice(f.x(0), f.z(0), 22), busy = l.life * (trade ? 1 : 0.55);
      for (let u = d.range(0.2, 1.4), way = 1; u < f.L - 0.5; ) {
        const r = d.next(), share = d.next(), left = f.L - u;
        if (r < 0.1 + 0.16 * (old || home ? 1 : 0.2)) {
          const n = 2 + d.int(5);
          this.row(f, u, f.L - 0.1, 0.22, n, d), (u += n * 0.36);
        } else if (r < 0.42 && left > 1.9) {
          const n = 1 + d.int(flats ? 7 : 3);
          this.cycles(f, u + 0.9, Math.min(f.L - 0.9, u + 0.9 + 2 * n), n, d), (u += this.lot(f, u + 0.5) > 2.05 ? 0.7 * n + 0.4 : 2 * n);
        } else if (r < 0.52 && left > 1.8) {
          const n = 1 + d.int(flats ? 3 : 2);
          this.scooters(f, u + 0.3, way, n, d, { when: always, share }, trade && d.chance(0.3) ? 6 + d.int(2) : -1), (u += 2 * n);
        } else if (r < 0.52 + 0.1 * (l.storeys <= 5 && (old || trade) ? 1 : 0.2)) {
          const n = 2 + 2 * d.int(2);
          this.line(f, 'gas', u + 0.2, way, 0.2, n, () => 0.4, d, { when: always, share: share * 0.6 }, () => 0, 3), (u += 0.42 * n);
        } else if (r < 0.62 + 0.2 * busy) {
          if (busy < 0.35) u += 0.6;
          else if (d.chance(0.5)) this.delivered(f, u, way, 1 + d.int(3), d, d.chance(0.4) ? always : dawn, d.chance(0.5)), (u += 1.6);
          else this.crates(f, u + 0.2, way, 1 + d.int(3), d, d.chance(0.5)), (u += 1.7);
        } else if (r < 0.62 + 0.3 * busy) this.bags(f, u + 0.2, 2 + d.int(6), d, dark | (d.chance(0.6) ? dawn : 0)), (u += 1.8);
        else if (r < 0.95 && r > 0.91) this.cleaning(f, u + 0.35, way, d, always), (u += 1.3);
        else if (r > 0.97 && left > 2.5) this.barred(f, u, Math.min(f.L, u + 4.6), d), (u += 4.6);
        u += d.range(0.5, 1 + 5.5 * (1 - 0.75 * busy) * (old || home ? 0.7 : 1));
      }
      // rooms to let: a banner says so
      if ((flats || b.use === USE.mixed) && d.chance(0.05)) this.flag(f, d.range(0.4, Math.max(0.5, f.L - 0.8)), 0, d, { look: 10, when: WHEN.dry });
    }
  }

  /** The strip along the kerb of a street with shops, metre after metre: bicycles most of all; what lorries have set down; refuse; boards. */
  private strip() {
    const { alive } = this.a, g = this.ground, { dawn, dry, dark, always } = WHEN;
    if (alive < 0.3) return;
    for (const [ax, az, tx, tz, nx, nz, L] of this.kerbs) {
      if (L < 3) continue;
      const d = this.dice(ax, az, 23), street = Math.atan2(tx, tz), inward = Math.atan2(nx, nz), x = (s: number, o: number) => ax + tx * s + nx * o, z = (s: number, o: number) => az + tz * s + nz * o;
      /** is there pavement as far as this from the kerb? */
      const wide = (s: number, o: number) => {
        for (let q = 0.3; q <= o; q += 0.4) if (!((PAVED | OWN) >> Math.max(0, g.kind(x(s, q), z(s, q))) & 1)) return false;
        return true;
      };
      /** (on a wide pavement also behind the guard rail that stands at the kerb) */
      let behind = 0;
      const fences = this.fences.filter((r) => Math.abs((r.x - ax) * nx + (r.z - az) * nz) < 2.4 + r.l && Math.abs((r.x - ax - (tx * L) / 2) * tx + (r.z - az - (tz * L) / 2) * tz) < L / 2 + r.l);
      /** how far from the kerb the back of what stands along it is, here: there the row stands (0: nothing does) */
      const back = (s: number) => {
        let o = 0;
        for (const r of fences) for (let q = 0.15; q < 1.75; q += 0.1) {
          const dx = x(s, q) - r.x, dz = z(s, q) - r.z;
          if (q > o && Math.abs(dx * r.c - dz * r.s) < r.w && Math.abs(dx * r.s + dz * r.c) < r.l) o = q;
        }
        return o && o + 0.12;
      };
      const at = (name: Name, s: number, turn: number, q: Ask, outs: readonly number[]) => {
        const past = back(s);
        if (past && wide(s, past + BEHIND + 1.9)) outs = outs.map((o) => past + o).filter((o) => o < past + BEHIND - 0.5).concat(past + 0.4);
        for (const o of behind && !past ? [...outs, outs[outs.length - 1] + behind] : outs) {
          const i = this.put(name, x(s, o), z(s, o), turn, d, { on: PAVED, ...q });
          if (i >= 0) return i;
        }
        return -1;
      };
      const cycle = (): Name => (d.chance(0.16) ? 'mama' : 'bicycle');
      for (let s = d.range(0.4, 2.5); s < L - 0.8; ) {
        let r = d.next();
        const share = d.next(), left = L - s, broad = wide(s, 3.2);
        behind = 0;
        if (!wide(s, 2.2)) {
          s += 1.5;
          continue;
        }
        // (nobody sets anything down in the middle of an open place: only bicycles stand there)
        let home = false;
        this.room.near(x(s, 4), z(s, 4), 5, () => (home = true));
        if (!home && r > 0.5) r = 0.5 * d.next();
        if (r < (broad ? 0.24 : 0.12) && left > 4 && wide(s, 3) && wide(s + 2, 3)) {
          // a row aslant, wheel by wheel, all of them leaning one way
          behind = broad ? 0.22 : 0;
          // (among the office towers they are carted off: a few at a time)
          const n = Math.min(alive < 0.45 ? 2 + d.int(4) : 4 + d.int(broad ? 22 : 12), Math.floor((left - 1) / 0.72)), a = (d.chance(0.5) ? 1 : -1) * 0.41, flip = d.chance(0.5) ? 0 : Math.PI;
          for (let i = 0, miss = 0; i < n && miss < 3; i++, s += d.range(0.62, 0.8)) if (!d.chance(0.9) || at(cycle(), s + 0.8, street + flip + a + d.range(-0.05, 0.05), { look: d.int(8), room: [0.24, 1.7], tight: true, share: d.next(), when: d.chance(0.75) ? always : dry }, [0.65]) < 0) miss++;
          s += 1.2;
        } else if (r < 0.5 && left > 2.2) {
          // along the kerb, one behind the other, here and there two abreast
          behind = broad ? 0.24 : 0;
          for (let i = 0, n = 1 + d.int(5); i < n && s < L - 1; i++, s += d.range(1.5, 2)) at(cycle(), s + 0.9, street + (d.chance(0.7) ? 0 : Math.PI) + d.range(-0.09, 0.09), { look: d.int(8), room: [0.42, 1.7], tight: true, share: d.next(), when: d.chance(0.65) ? always : dry }, [0.4, 0.66, 0.9]);
        } else if (r < 0.58 && left > 2.2) {
          behind = broad ? 0.3 : 0;
          for (let i = 0, n = 1 + d.int(3), firm = d.chance(0.25) ? 6 + d.int(2) : -1; i < n && s < L - 1.2; i++, s += d.range(1.95, 2.2)) at('scooter', s + 0.95, street + d.range(-0.06, 0.06) + (d.chance(0.8) ? 0 : Math.PI), { look: firm < 0 ? d.int(6) : firm, share, when: always }, [0.46, 0.74]);
        } else if (r < 0.58 + 0.13 * alive) {
          // bags for the lorry, by night, some of them still there in the morning; tied cardboard, a crate or two beside them
          behind = broad ? 0.26 : 0;
          const n = 2 + d.int(7), when = dark | (d.chance(0.6) ? dawn : 0), from = this.out.length;
          for (let i = 0; i < n; i++) at('sack', s + 0.3 + (i >> 1) * 0.42 + (i & 1) * 0.18, inward + slack(d), { look: d.int(4), when, share, scale: d.range(0.8, 1.08), room: [0.42, 0.4] }, i & 1 ? [0.95] : [0.5]);
          this.heap(from);
          s += 0.7 + (n >> 1) * 0.42;
          if (d.chance(0.45)) for (let k = 0, m = 1 + d.int(3); k < m; k++) if (at('carton', s + 0.2, inward + d.range(-0.1, 0.1), { when, share, lift: k * 0.2 }, [0.6]) < 0) break;
          s += 0.7;
        } else if (r < 0.79 && r > 0.72 && left > 2) {
          // set down from a lorry: a cage, a trolley, piles
          behind = broad ? 0.3 : 0;
          if (d.chance(0.4)) for (let i = 0, n = 1 + d.int(2); i < n; i++, s += 1.25) at('cage', s + 0.6, street + d.range(-0.05, 0.05), { when: dawn, share, look: d.chance(0.8) ? 0 : 1 }, [0.55, 0.78]);
          else {
            this.laden(at('dolly', s + 0.45, street + d.range(-0.2, 0.2), { when: dawn, share, look: d.int(3) }, [0.4, 0.7]), d), (s += 1.05);
            for (let i = 0, n = 1 + d.int(3); i < n; i++, s += 0.58) {
              const tray = d.chance(0.5), look = d.int(4), o = d.range(0.36, 0.42);
              for (let k = 0, m = 1 + d.int(4); k < m; k++) if (at(tray ? 'tray' : 'case', s + 0.27, inward + d.range(-0.05, 0.05), { when: dawn, share, look: tray ? look : d.int(4), lift: k * 0.301 }, [o]) < 0) break;
            }
          }
        } else if (r < 0.87 && r > 0.79) {
          // a board that is to be seen by whoever walks past; before bars a lit one
          behind = broad ? 0.3 : 0;
          const face = street + (d.chance(0.5) ? 0 : Math.PI) + d.range(-0.2, 0.2);
          if (alive > 0.7 && d.chance(0.5)) at('lit', s + 0.3, face, { look: d.int(27), share: share * 0.5, when: always }, [0.42, 0.72]);
          else at(d.chance(0.5) ? 'poster' : 'board', s + 0.3, face, { look: d.int(16), when: dry, share }, [0.45, 0.75]);
          s += 0.8;
        } else if (r < 0.91 && r > 0.87) {
          for (let i = 0, n = 1 + d.int(3); i < n; i++, s += 0.76) at('planter', s + 0.35, inward, { look: d.int(4), share, when: always }, [0.34, 0.6]);
        } else if (r < 0.94 && r > 0.91) {
          const look = d.chance(0.8) ? 0 : 1 + d.int(2);
          if (d.chance(0.2)) at('horse', s + 0.7, inward + d.range(-0.1, 0.1), { share, when: always }, [0.45]), (s += 1.4);
          else for (let i = 0, n = 2 + d.int(3); i < n && s < L - 0.5; i++, s += d.range(1.2, 2)) at('cone', s, d.next() * 6.28, { look, share, when: always }, [0.36, 0.6]);
        }
        if (alive > 0.55 && d.chance(0.16 * alive)) at('litter', s + 0.3, street + Math.PI / 2 + d.range(-0.2, 0.2), { look: d.int(2), when: dry }, [0.36, 0.8]);
        // (between the office towers long stretches of a kerb are bare)
        s += d.range(0.5, 5.4 - 3.9 * alive) + (alive < 0.45 ? d.range(0, 26) : 0);
      }
    }
  }

  // ---- building sites, islands

  /** cones with bars between them along the edge of a building site, a gap left for its gate */
  private sites() {
    for (const b of this.a.tile.borders) {
      const left = b.left === KIND.site, other = left ? b.right : b.left;
      // (a longer edge has its hoarding: `squares.ts`)
      if (left === (b.right === KIND.site) || (other !== KIND.road && other !== KIND.pavement) || hoarded(b)) continue;
      const s = left ? 1 : -1, n = b.pts.length / 2;
      for (let i = 0; i + 1 < n + (b.closed ? 1 : 0); i++) {
        const j = (i + 1) % n, ax = b.pts[2 * i] / 100, az = b.pts[2 * i + 1] / 100, dx = b.pts[2 * j] / 100 - ax, dz = b.pts[2 * j + 1] / 100 - az, L = Math.hypot(dx, dz);
        if (L < 2.6) continue;
        const tx = dx / L, tz = dz / L, nx = tz * s, nz = -tx * s, d = this.dice(ax, az, 12), gate = L > 9 ? d.range(2, L - 6) : -9, m = Math.min(14, Math.floor((L - 0.6) / 2));
        const at = (u: number) => [ax + tx * u + nx * 0.42, az + tz * u + nz * 0.42] as const, look = d.int(2);
        let last = false;
        for (let k = 0; k <= m; k++) {
          const u = 0.3 + 2 * k, there = !(u > gate && u < gate + 4) && this.put('cone', ...at(u), d.next() * 6.28, d, { on: bit(KIND.site), look: 0, share: 0 }) >= 0;
          if (there && last) {
            const [x, z] = at(u - 1);
            this.put('bar', x, z, Math.atan2(-tz, tx), d, { on: bit(KIND.site), look, share: 0, lift: BAR_UP });
          }
          last = there;
        }
      }
    }
  }

  /** rubber poles on the nose of a traffic island, where the carriageways part */
  private islands() {
    for (const b of this.a.tile.borders) {
      const left = b.left === KIND.island, other = left ? b.right : b.left, n = b.pts.length / 2;
      if (left === (b.right === KIND.island) || other !== KIND.road || !b.closed || n < 4) continue;
      // (its longest way across: from nose to nose)
      let far = 0, p = 0, q = 0;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const D = Math.hypot(b.pts[2 * i] - b.pts[2 * j], b.pts[2 * i + 1] - b.pts[2 * j + 1]);
        if (D > far) (far = D), (p = i), (q = j);
      }
      let area = 0;
      for (let i = 0; i < n; i++) area += b.pts[2 * i] * b.pts[2 * ((i + 1) % n) + 1] - b.pts[2 * ((i + 1) % n)] * b.pts[2 * i + 1];
      const wide = Math.abs(area) / 2 / far;
      if (far < 600 || wide > 450) continue;
      for (const [a, e] of [[p, q], [q, p]]) {
        const x = b.pts[2 * a] / 100, z = b.pts[2 * a + 1] / 100, tx = (b.pts[2 * e] / 100 - x) / (far / 100), tz = (b.pts[2 * e + 1] / 100 - z) / (far / 100), d = this.dice(x, z, 13);
        for (let k = 0, u = 0.55; k < 3; k++, u += 1.5) this.put('post', x + tx * u, z + tz * u, Math.atan2(tx, tz), d, { on: bit(KIND.island), share: 0 });
      }
    }
  }
}

/** the bags under a net: m to its left (+x), ahead, their size (the net's model is draped over these) */
export const HEAP: readonly (readonly [number, number, number])[] = [[-0.68, 0.16, 1], [-0.22, 0.2, 1.08], [0.26, 0.17, 0.98], [0.7, 0.14, 1.04], [-0.45, -0.22, 0.94], [0.03, -0.24, 1], [0.5, -0.22, 0.96]];
