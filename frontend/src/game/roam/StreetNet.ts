import { ROAD, type Roads, type Street } from '../city/format';
import type { Spot } from './roamHud';

/**
 * The city's streets as something to find one's way in (`City.files.roads`): which street a place lies on, what it is
 * called, how to get from here to there. Metres and radians as everywhere in the game (0 = +z, x = sin, z = cos; right
 * of a heading is (−cos, sin)). No scene, no DOM (`streetNet.test.ts`).
 */

/** a place on a street's line */
export interface OnStreet {
  /** index into `Roads.streets` */
  street: number;
  /** metres along its line */
  s: number;
  x: number;
  z: number;
  /** the way the line runs there */
  heading: number;
  /** metres to the side of the line (+ = right of it) */
  side: number;
  /** metres from it */
  off: number;
}

/** a way through the streets */
export interface Way {
  /** [x, z] from its beginning to its end */
  points: [number, number][];
  length: number;
  /** the streets in their order: with the line (`dir` 0) or against it, from `s` metres along the way on */
  legs: { street: number; dir: 0 | 1; s: number }[];
}

export interface WayOptions {
  /** the way the vehicle looks: starting against it costs a detour's worth */
  heading?: number;
  /** motorways too (they are left out unless one is on one: their ramps are far apart) */
  motorway?: boolean;
  /** streets narrower than this (m) are left out, but for the first and the last */
  minWidth?: number;
}

/**
 * What a metre of a kind of street counts for when a way is chosen: the bigger streets are the quicker ones, an alley is
 * taken only where it saves a lot. (A street for walking is no street to drive on.)
 */
const WEIGHT: Record<number, number> = {
  [ROAD.lane]: 2, [ROAD.street]: 1.4, [ROAD.tertiary]: 1.08, [ROAD.secondary]: 0.95, [ROAD.primary]: 0.88, [ROAD.trunk]: 0.88, [ROAD.motorway]: 0.6, [ROAD.walk]: Infinity,
};
const LEAST = 0.6, LEAST_CITY = 0.88;
/** m a turn costs: none for a bend, a corner's worth for a right angle, a lot for turning nearly back */
const turnCost = (a: number) => (a < 0.45 ? 0 : a < 2.3 ? 10 + 22 * a : 150);
/** m it costs to set off against the way the vehicle looks */
const AGAINST = 120;
/** m between a kerb and the side of a vehicle that is put down in a lane */
const OFF_KERB = 0.2;
/** m by which a street has to be wider than the vehicle that is put down in it, or sent along it */
export const ROOM = 0.3;
const CELL = 64;

export const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

export class StreetNet {
  readonly streets: readonly Street[];
  /** each street's length (m) */
  readonly length: Float32Array;
  private readonly cells = new Map<number, number[]>();
  /** the directed streets (street × 2 + dir) that leave each node: `out[first[n]]` … `out[first[n + 1]]` */
  private readonly first: Int32Array;
  private readonly out: Int32Array;
  /** heading (rad) at which each directed street leaves its node and comes to the next */
  private readonly leaves: Float32Array;
  private readonly comes: Float32Array;
  // the search's own: cost so far, where from, and which search wrote it
  private readonly cost: Float64Array;
  private readonly from: Int32Array;
  private readonly seen: Int32Array;
  private readonly done: Int32Array;
  private round = 0;
  /** whether a street may be led along: 0 not asked yet, 1 yes, 2 no */
  private readonly open: Uint8Array;

  /** `inside`: whether a place may be led through (the town as `Ward.open` has it) */
  constructor(readonly roads: Roads, private readonly inside: (x: number, z: number) => boolean = () => true) {
    const { streets, nodes } = roads, n = streets.length;
    this.streets = streets;
    this.length = new Float32Array(n);
    this.leaves = new Float32Array(2 * n);
    this.comes = new Float32Array(2 * n);
    const count = new Int32Array(nodes.length + 1);
    streets.forEach((s, k) => {
      const p = s.line, m = p.length;
      let len = 0;
      for (let i = 2; i < m; i += 2) {
        len += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]) / 10;
        this.file(k, p[i - 2] / 10, p[i - 1] / 10, p[i] / 10, p[i + 1] / 10);
      }
      this.length[k] = len;
      // (the way it goes over its first and last 8 m: the very last piece of a line can point anywhere)
      const a = this.along(k, Math.min(8, len)), b = this.along(k, Math.max(0, len - 8));
      const out = Math.atan2(a.x - p[0] / 10, a.z - p[1] / 10), into = Math.atan2(p[m - 2] / 10 - b.x, p[m - 1] / 10 - b.z);
      this.leaves[2 * k] = out;
      this.comes[2 * k] = into;
      this.leaves[2 * k + 1] = into + Math.PI;
      this.comes[2 * k + 1] = out + Math.PI;
      count[s.a]++;
      if (!s.oneway) count[s.b]++;
    });
    this.first = new Int32Array(nodes.length + 1);
    for (let i = 0, at = 0; i <= nodes.length; i++) (this.first[i] = at), (at += count[i]);
    this.out = new Int32Array(this.first[nodes.length]);
    const at = this.first.slice();
    streets.forEach((s, k) => {
      this.out[at[s.a]++] = 2 * k;
      if (!s.oneway) this.out[at[s.b]++] = 2 * k + 1;
    });
    this.cost = new Float64Array(2 * n);
    this.from = new Int32Array(2 * n);
    this.seen = new Int32Array(2 * n);
    this.done = new Int32Array(2 * n);
    this.open = new Uint8Array(n);
  }

  /** whether a street stays in the town from one end to the other */
  private passes(k: number) {
    return (this.open[k] ||= this.within(k) ? 1 : 2) === 1;
  }
  private within(k: number) {
    const p = this.streets[k].line;
    for (let i = 0; i < p.length; i += 2) {
      if (!this.inside(p[i] / 10, p[i + 1] / 10)) return false;
      // (a long straight piece: on its way too)
      const parts = i ? Math.floor(Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]) / 400) : 0;
      for (let j = 1; j <= parts; j++) {
        const u = j / (parts + 1);
        if (!this.inside((p[i - 2] + (p[i] - p[i - 2]) * u) / 10, (p[i - 1] + (p[i + 1] - p[i - 1]) * u) / 10)) return false;
      }
    }
    return true;
  }

  private key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;
  private file(k: number, ax: number, az: number, bx: number, bz: number) {
    const i0 = Math.floor(Math.min(ax, bx) / CELL), i1 = Math.floor(Math.max(ax, bx) / CELL), j0 = Math.floor(Math.min(az, bz) / CELL), j1 = Math.floor(Math.max(az, bz) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const key = this.key(i, j), list = this.cells.get(key);
      if (!list) this.cells.set(key, [k]);
      else if (list[list.length - 1] !== k) list.push(k);
    }
  }

  name(street: number) {
    return this.roads.names[this.streets[street].name] ?? '';
  }

  /** the carriageway's width (m), and its middle's distance to the right of the line */
  width(street: number) {
    const s = this.streets[street];
    return (s.l + s.r) / 10;
  }
  middle(street: number) {
    const s = this.streets[street];
    return (s.r - s.l) / 20;
  }

  /** a place `s` metres along a street's line */
  along(street: number, s: number): OnStreet {
    const p = this.streets[street].line;
    let left = Math.max(0, s), i = 2;
    for (; i < p.length - 2; i += 2) {
      const len = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]) / 10;
      if (left <= len) break;
      left -= len;
    }
    const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], len = Math.hypot(dx, dz) / 10 || 1, u = Math.min(1, left / len);
    return { street, s, x: (p[i - 2] + dx * u) / 10, z: (p[i - 1] + dz * u) / 10, heading: Math.atan2(dx, dz), side: 0, off: 0 };
  }

  /** the nearest place on one street's line */
  project(street: number, x: number, z: number): OnStreet {
    const p = this.streets[street].line;
    const best: OnStreet = { street, s: 0, x: 0, z: 0, heading: 0, side: 0, off: Infinity };
    let at = 0;
    for (let i = 2; i < p.length; i += 2) {
      const ax = p[i - 2] / 10, az = p[i - 1] / 10, dx = p[i] / 10 - ax, dz = p[i + 1] / 10 - az, len = Math.hypot(dx, dz);
      if (!len) continue;
      const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (len * len))), px = ax + dx * u, pz = az + dz * u, off = Math.hypot(x - px, z - pz);
      if (off < best.off) {
        best.off = off;
        best.s = at + u * len;
        best.x = px;
        best.z = pz;
        best.heading = Math.atan2(dx, dz);
        best.side = (-(x - px) * dz + (z - pz) * dx) / len;
      }
      at += len;
    }
    return best;
  }

  /**
   * The street nearest to a place, no further than `max` m from it (null: none). `heading`: of two about as near the
   * one that runs that way (at a crossing, or beside a ramp). `only`: which streets count (left out: those one can
   * drive on, motorways among them).
   */
  nearest(x: number, z: number, { max = 120, heading, only = (s: Street) => s.cls !== ROAD.walk }: { max?: number; heading?: number; only?: (s: Street, street: number) => boolean } = {}): OnStreet | null {
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL), rings = Math.ceil(max / CELL);
    let best: OnStreet | null = null, least = Infinity;
    for (let r = 0; r <= rings; r++) {
      for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r) continue;
        for (const k of this.cells.get(this.key(i, j)) ?? []) {
          const s = this.streets[k];
          if (!only(s, k)) continue;
          const on = this.project(k, x, z);
          if (on.off > max) continue;
          // (beside a wide street is nearer to it than beside a narrow one)
          let d = Math.max(0, Math.abs(on.side - this.middle(k)) - this.width(k) / 2) + on.off * 0.25;
          if (heading !== undefined) {
            const c = Math.cos(on.heading - heading);
            d += 8 * (1 - (s.oneway ? c : Math.abs(c)));
          }
          if (d < least) (least = d), (best = on);
        }
      }
      // (what lies further out than r cells is at least that far away: d is no less than a quarter of it)
      if (best && least <= r * CELL * 0.25) break;
    }
    return best;
  }

  /** the streets with a part of their line in the cells within `r` m of a place (some of them a little further off) */
  about(x: number, z: number, r: number): number[] {
    const out = new Set<number>();
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
      for (const k of this.cells.get(this.key(i, j)) ?? []) out.add(k);
    }
    return [...out];
  }

  /** A place on a street, and the same place on its other carriageway when each way has its own: whoever comes from either side is there. */
  sides(on: OnStreet): OnStreet[] {
    const s = this.streets[on.street];
    if (!s.oneway) return [on];
    const other = this.nearest(on.x, on.z, { max: 60, only: (t, k) => k !== on.street && t.oneway && t.cls === s.cls && t.level === s.level && t.name === s.name && Math.cos(this.project(k, on.x, on.z).heading - on.heading) < -0.8 });
    return other ? [on, other] : [on];
  }

  /** the road's height at a place of a street that does not lie on the land (a bridge, a tunnel, a cut, the ramps into them); null: it does (m) */
  height(on: OnStreet): number | null {
    const { y } = this.streets[on.street];
    if (y.length < 2) return null;
    const f = Math.max(0, Math.min(1, on.s / (this.length[on.street] || 1))) * (y.length - 1), i = Math.min(y.length - 2, Math.floor(f));
    return (y[i] + (y[i + 1] - y[i]) * (f - i)) / 100;
  }

  /**
   * Where a vehicle stands on a street that it follows in a direction: in the middle of a lane, the left one of two and
   * of a wide street's one in the middle; on a street without lines a quarter of the way in from its left edge. One of
   * this `width` (m) keeps its sides off the kerbs, and stands in the middle where there is no room for that. `y`: how
   * high its body is on a street with a height of its own (`Spot`).
   */
  lane(on: OnStreet, dir: 0 | 1, width = 0): Spot {
    const s = this.streets[on.street], h = on.heading + (dir ? Math.PI : 0), lanes = s.fwd + s.back, own = dir ? s.back : s.fwd;
    // (to the right of the line; left of the way it goes is, with the line, the side `l`)
    let side: number;
    if (own > 0) {
      const w = (s.l + s.r) / 10 / lanes, k = (own - 1) >> 1;
      side = dir ? s.r / 10 - (k + 0.5) * w : (k + 0.5) * w - s.l / 10;
    } else side = s.oneway ? (s.r - s.l) / 20 : dir ? s.r / 20 : -s.l / 20;
    if (width) {
      const middle = this.middle(on.street), room = Math.max(0, (this.width(on.street) - width) / 2 - OFF_KERB);
      side = middle + Math.max(-room, Math.min(room, side - middle));
    }
    const at = { x: on.x - Math.cos(on.heading) * side, z: on.z + Math.sin(on.heading) * side, heading: wrap(h) }, y = this.height(on);
    return y === null ? at : { ...at, y: y + 0.5 };
  }

  // ------------------------------------------------------------------ ways

  /** the shortest way (by `WEIGHT`) from one place on a street to another, or to the nearer of some; null: there is none */
  way(from: OnStreet, to: OnStreet | readonly OnStreet[], opts: WayOptions = {}): Way | null {
    const goals = Array.isArray(to) ? (to as readonly OnStreet[]) : [to as OnStreet];
    const end = this.search(from, goals, Infinity, opts);
    return end === null ? null : this.trace(from, end.goal, end.state);
  }

  /**
   * The ways from one place to everywhere within `limit` weighted metres: what comes back finds the way to a place
   * (null: too far, or none). Good until the next search.
   */
  waysFrom(from: OnStreet, limit: number, opts: WayOptions = {}): (to: OnStreet) => Way | null {
    this.search(from, [], limit, opts);
    const round = this.round;
    return (to) => {
      if (round !== this.round) throw new Error('another search has been made since');
      const end = this.arrive(from, to, opts);
      return end === null ? null : this.trace(from, to, end.state);
    };
  }

  /** … and only how long they are (m): the shape of the way to each of some dozens of places takes as long as the search */
  lengthsFrom(from: OnStreet, limit: number, opts: WayOptions = {}): (to: OnStreet) => number | null {
    this.search(from, [], limit, opts);
    const round = this.round;
    return (to) => {
      if (round !== this.round) throw new Error('another search has been made since');
      const end = this.arrive(from, to, opts);
      return end === null ? null : this.measure(from, to, end.state);
    };
  }

  /** what a metre of a street costs, Infinity where this search does not go */
  private weigh(k: number, opts: WayOptions) {
    const s = this.streets[k];
    if (s.cls === ROAD.motorway && !opts.motorway) return Infinity;
    if (opts.minWidth && this.width(k) < opts.minWidth) return Infinity;
    return WEIGHT[s.cls] ?? Infinity;
  }
  /** whether a way may go along a street from end to end */
  private leads(k: number, opts: WayOptions) {
    return this.weigh(k, opts) < Infinity && this.passes(k);
  }
  /** whether nothing goes on where a directed street comes out: one turns round there (a footpath is no way on) */
  private ends(state: number, opts: WayOptions) {
    const n = this.end(state);
    for (let i = this.first[n]; i < this.first[n + 1]; i++) if (this.out[i] >> 1 !== state >> 1 && this.leads(this.out[i] >> 1, opts)) return false;
    return true;
  }

  private whole: Uint8Array | null = null;
  /**
   * Whether a street belongs to the town's one big whole: between any two of these there is a way, there and back. What
   * does not: a lane that only a footpath comes to, a one-way street that is entered beyond the border.
   */
  joined(street: number): boolean {
    return (this.whole ??= this.findWhole())[street] === 1;
  }

  /** the largest set of streets of which each leads to every other (Tarjan's strongly connected components over the directed streets, joined as the search goes) */
  private findWhole(): Uint8Array {
    const n = 2 * this.streets.length, found = new Int32Array(n), low = new Int32Array(n), at = new Int32Array(n), open = new Uint8Array(n), dead = new Uint8Array(n), any = {};
    const stack: number[] = [], path: number[] = [];
    let count = 0, best: number[] = [];
    for (let root = 0; root < n; root++) {
      if (found[root] || (root & 1 && this.streets[root >> 1].oneway) || !this.leads(root >> 1, any)) continue;
      path.push(root);
      while (path.length) {
        const v = path[path.length - 1], end = this.end(v);
        if (!found[v]) {
          found[v] = low[v] = ++count;
          open[v] = 1;
          stack.push(v);
          at[v] = this.first[end];
          dead[v] = this.ends(v, any) ? 1 : 0;
        }
        let into = -1;
        while (into < 0 && at[v] < this.first[end + 1]) {
          const w = this.out[at[v]++];
          if ((w >> 1 === v >> 1 && !dead[v]) || !this.leads(w >> 1, any)) continue;
          if (!found[w]) into = w;
          else if (open[w]) low[v] = Math.min(low[v], found[w]);
        }
        if (into >= 0) {
          path.push(into);
          continue;
        }
        path.pop();
        if (path.length) low[path[path.length - 1]] = Math.min(low[path[path.length - 1]], low[v]);
        if (low[v] !== found[v]) continue;
        const part: number[] = [];
        for (let w = -1; w !== v; ) (w = stack.pop()!), (open[w] = 0), part.push(w);
        if (part.length > best.length) best = part;
      }
    }
    const out = new Uint8Array(this.streets.length);
    for (const v of best) out[v >> 1] = 1;
    return out;
  }

  /** … on the street where the way begins or ends, whatever it is */
  private plain(k: number) {
    const w = WEIGHT[this.streets[k].cls];
    return w === Infinity ? 3 : w;
  }

  /** the first piece: from the start to the end of its street, in either direction (−1: not that way) */
  private setOff(from: OnStreet, dir: 0 | 1, opts: WayOptions) {
    const s = this.streets[from.street];
    if (dir && s.oneway) return Infinity;
    const run = dir ? from.s : this.length[from.street] - from.s;
    const back = opts.heading === undefined ? 0 : Math.max(0, -Math.cos(from.heading + (dir ? Math.PI : 0) - opts.heading)) * AGAINST;
    return run * this.plain(from.street) + back;
  }

  /** A* over the directed streets to the first of `goals` (none: everywhere); which one, and the state it arrives from (−1: on the first street). */
  private search(from: OnStreet, goals: readonly OnStreet[], limit: number, opts: WayOptions): { goal: OnStreet; state: number } | null {
    this.round++;
    const round = this.round, { nodes } = this.roads, least = opts.motorway ? LEAST : LEAST_CITY;
    const heap = new Heap();
    const rest = (n: number) => {
      let d = goals.length ? Infinity : 0;
      for (const g of goals) d = Math.min(d, Math.hypot(nodes[n].x / 10 - g.x, nodes[n].z / 10 - g.z));
      return d * least;
    };
    const open = (state: number, cost: number, prev: number) => {
      if (cost > limit || (this.seen[state] === round && this.cost[state] <= cost)) return;
      this.seen[state] = round;
      this.cost[state] = cost;
      this.from[state] = prev;
      heap.push(cost + rest(this.end(state)), state);
    };
    for (const dir of [0, 1] as const) {
      const c = this.setOff(from, dir, opts);
      if (c < Infinity) open(2 * from.street + dir, c, -1);
    }
    let best = Infinity, end: { goal: OnStreet; state: number } | null = null;
    for (const goal of goals) {
      const direct = this.straight(from, goal, opts);
      if (direct !== null && direct < best) (best = direct), (end = { goal, state: -1 });
    }
    while (heap.size) {
      const { key, value: state } = heap.pop()!;
      if (this.done[state] === round) continue;
      this.done[state] = round;
      if (key >= best) break;
      const n = this.end(state), base = this.cost[state], came = this.comes[state], dead = this.ends(state, opts);
      for (let i = this.first[n]; i < this.first[n + 1]; i++) {
        const next = this.out[i], k = next >> 1;
        // (round and back into the street one has come out of: only where it ends)
        if (k === state >> 1 && !dead) continue;
        const turn = turnCost(Math.abs(wrap(this.leaves[next] - came)));
        for (const goal of goals) {
          if (k !== goal.street) continue;
          const c = base + turn + (next & 1 ? this.length[k] - goal.s : goal.s) * this.plain(k);
          if (c < best) (best = c), (end = { goal, state });
        }
        if (this.leads(k, opts)) open(next, base + turn + this.length[k] * this.weigh(k, opts), state);
      }
    }
    return end;
  }

  /** both places on one street, the second one ahead: its cost, else null */
  private straight(from: OnStreet, to: OnStreet, opts: WayOptions): number | null {
    if (from.street !== to.street) return null;
    const s = this.streets[from.street], ahead = to.s - from.s;
    if (ahead < 0 && s.oneway) return null;
    const w = this.plain(from.street);
    const back = opts.heading === undefined ? 0 : Math.max(0, -Math.cos(from.heading + (ahead < 0 ? Math.PI : 0) - opts.heading)) * AGAINST;
    return Math.abs(ahead) * w + back;
  }

  /** after a search to everywhere: the state a place is best come to from */
  private arrive(from: OnStreet, to: OnStreet, opts: WayOptions): { state: number; cost: number } | null {
    const direct = this.straight(from, to, opts);
    let best = direct ?? Infinity, state = direct === null ? null : -1;
    const s = this.streets[to.street], w = this.plain(to.street);
    for (const dir of [0, 1] as const) {
      if (dir && s.oneway) continue;
      const n = dir ? s.b : s.a, run = (dir ? this.length[to.street] - to.s : to.s) * w;
      for (const last of this.into(n)) {
        if (this.seen[last] !== this.round || last >> 1 === to.street) continue;
        const c = this.cost[last] + turnCost(Math.abs(wrap(this.leaves[2 * to.street + dir] - this.comes[last]))) + run;
        if (c < best) (best = c), (state = last);
      }
    }
    return state === null ? null : { state, cost: best };
  }

  /** the directed streets that come to a node */
  private into(n: number): number[] {
    const out: number[] = [];
    for (const k of this.at(n)) {
      const s = this.streets[k];
      if (s.b === n) out.push(2 * k);
      if (s.a === n && !s.oneway) out.push(2 * k + 1);
    }
    return out;
  }
  private touching: number[][] | null = null;
  /** the streets that touch a node, whichever way they run */
  at(n: number): readonly number[] {
    if (!this.touching) {
      this.touching = this.roads.nodes.map(() => []);
      this.streets.forEach((s, k) => {
        this.touching![s.a].push(k);
        if (s.b !== s.a) this.touching![s.b].push(k);
      });
    }
    return this.touching[n];
  }

  private end(state: number) {
    const s = this.streets[state >> 1];
    return state & 1 ? s.a : s.b;
  }

  /** the length of what `trace` lays out */
  private measure(from: OnStreet, to: OnStreet, end: number): number {
    if (end < 0) return Math.abs(to.s - from.s);
    let sum = this.fromItsStart(to, this.end(end)) ? to.s : this.length[to.street] - to.s;
    for (let e = end; e >= 0; e = this.from[e]) sum += this.from[e] >= 0 ? this.length[e >> 1] : e & 1 ? from.s : this.length[e >> 1] - from.s;
    return sum;
  }

  /** whether a place's street is entered at its line's beginning, coming from a node (one that begins and ends there is a loop: the shorter way round) */
  private fromItsStart(to: OnStreet, node: number) {
    const s = this.streets[to.street];
    return s.a === node && (s.b !== node || s.oneway || to.s <= this.length[to.street] / 2);
  }

  private trace(from: OnStreet, to: OnStreet, end: number): Way {
    const states: number[] = [];
    for (let e = end; e >= 0; e = this.from[e]) states.push(e);
    states.reverse();
    const points: [number, number][] = [], legs: Way['legs'] = [];
    let length = 0;
    const add = (x: number, z: number) => {
      const p = points[points.length - 1];
      if (p) {
        const d = Math.hypot(x - p[0], z - p[1]);
        if (d < 0.05) return;
        length += d;
      }
      points.push([x, z]);
    };
    /** a street's line from `a` to `b` metres along it, with it (0) or against it */
    const piece = (k: number, dir: 0 | 1, a: number, b: number) => {
      const line = this.streets[k].line, lo = Math.min(a, b), hi = Math.max(a, b);
      legs.push({ street: k, dir, s: length });
      const mid: [number, number][] = [];
      for (let i = 0, s = 0; i < line.length; i += 2) {
        if (i) s += Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]) / 10;
        if (s > lo && s < hi) mid.push([line[i] / 10, line[i + 1] / 10]);
      }
      const p = this.along(k, a), q = this.along(k, b);
      add(p.x, p.z);
      for (const m of dir ? mid.reverse() : mid) add(m[0], m[1]);
      add(q.x, q.z);
    };
    if (!states.length) {
      piece(from.street, to.s >= from.s ? 0 : 1, from.s, to.s);
    } else {
      const last = states[states.length - 1];
      states.forEach((e, i) => {
        const k = e >> 1, len = this.length[k];
        piece(k, (e & 1) as 0 | 1, i ? (e & 1 ? len : 0) : from.s, e & 1 ? 0 : len);
      });
      const fromA = this.fromItsStart(to, this.end(last)), len = this.length[to.street];
      piece(to.street, fromA ? 0 : 1, fromA ? 0 : len, to.s);
    }
    return { points, length, legs };
  }
}

/** A binary heap of numbers with a value each, the least first. */
class Heap {
  private keys: number[] = [];
  private values: number[] = [];
  get size() {
    return this.keys.length;
  }
  push(key: number, value: number) {
    const { keys, values } = this;
    let i = keys.length;
    keys.push(key);
    values.push(value);
    while (i) {
      const p = (i - 1) >> 1;
      if (keys[p] <= key) break;
      keys[i] = keys[p];
      values[i] = values[p];
      i = p;
    }
    keys[i] = key;
    values[i] = value;
  }
  pop(): { key: number; value: number } | undefined {
    const { keys, values } = this;
    if (!keys.length) return undefined;
    const top = { key: keys[0], value: values[0] }, key = keys.pop()!, value = values.pop()!, n = keys.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && keys[c + 1] < keys[c]) c++;
        if (keys[c] >= key) break;
        keys[i] = keys[c];
        values[i] = values[c];
        i = c;
      }
      keys[i] = key;
      values[i] = value;
    }
    return top;
  }
}
