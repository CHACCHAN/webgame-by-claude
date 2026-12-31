// Where a lane really lies: `paths.ts` knows a street by its middle and its width, which is right for who drives where
// and when; on the ground the lanes are where lines are painted and kerbs stand, now and then two metres beside it (a
// street that widens before a crossing, an island). Here the lanes are laid between the painted lines and their corners
// rounded, and the ways across the junctions bent to meet them. Nothing here changes what a vehicle does
// (`timetable.ts` counts metres along the lane), only where it is seen.
import { KIND, PER, PROP, SHEET, TILE, type Roads, type Sheet, type Street } from '../format';
import { alignYamate, PaintedJoins, throughJoin } from './paintedJoins';
import type { Ranked } from './parking';
import { courseOf, lanesOf, placeOn, type Course, type Spot, type Web } from './paths';

/** m between the places at which a lane is laid */
const STEP = 4;
/** m: how wide a lane between its lines may be, and how far beside the middle the network has for it */
const NARROW = 2.1, BROAD = 5, REACH = 3.2;

/** what stands in the streets on a foot of its own (some of it on the road itself, as the poles at an island's tip) */
const POSTS = new Set<number>([PROP.signal, PROP.walkSignal, PROP.lamp, PROP.pole, PROP.sign, PROP.piece, PROP.guide, PROP.busStop]);

/** The painted lines along the roads and the kerbs of the sheets round the eye. */
export class Marks {
  /** per tile, five numbers a piece: x, z, x, z, and 0 = paint, 1 = kerb with the road on the right of the way from the first to the second end, 2 = on the left; a post: x, z, 0, 0, 3 */
  private readonly tiles = new Map<string, Float32Array>();
  private readonly sheets = new Set<string>();

  has(name: string) {
    return this.sheets.has(name);
  }
  get names() {
    return this.sheets;
  }
  add(name: string, sheet: Sheet) {
    const [si, sj] = name.split('_').map(Number);
    this.sheets.add(name);
    sheet.tiles.forEach((t, k) => {
      if (!t) return;
      const i = si * PER + (k % PER), j = sj * PER + Math.floor(k / PER), ox = i * TILE, oz = j * TILE, out: number[] = [];
      const walk = (pts: number[], closed: boolean, what: number) => {
        const n = pts.length / 2;
        for (let u = closed ? 0 : 1; u < n; u++) {
          const a = 2 * ((u + n - 1) % n), b = 2 * u;
          out.push(ox + pts[a] / 100, oz + pts[a + 1] / 100, ox + pts[b] / 100, oz + pts[b + 1] / 100, what);
        }
      };
      for (const l of t.lines) if (l.level === 0) walk(l.pts, false, 0);
      for (const p of t.props) if (p.level === 0 && POSTS.has(p.t)) out.push(ox + p.x / 100, oz + p.z / 100, 0, 0, 3);
      for (const b of t.borders) if ((b.left === KIND.road) !== (b.right === KIND.road)) walk(b.pts, b.closed, b.right === KIND.road ? 1 : 2);
      this.tiles.set(`${i}_${j}`, Float32Array.from(out));
    });
  }
  drop(name: string) {
    const [si, sj] = name.split('_').map(Number);
    this.sheets.delete(name);
    for (let j = 0; j < PER; j++) for (let i = 0; i < PER; i++) this.tiles.delete(`${si * PER + i}_${sj * PER + j}`);
  }

  /**
   * What runs along a road (direction dx, dz) and is met on the way across it at x, z, up to `reach` m to either side:
   * [m to the right of the place, 0 paint / 1 a kerb with the road on its right / 2 with the road on its left] by turns, from the left;
   * with `posts` also what stands there up to so many metres before and behind the place (3).
   */
  across(x: number, z: number, dx: number, dz: number, reach: number, posts = 0): [number, number][] {
    const out: [number, number][] = [], nx = -dz, nz = dx;
    const i0 = Math.floor((x - reach) / TILE), i1 = Math.floor((x + reach) / TILE), j0 = Math.floor((z - reach) / TILE), j1 = Math.floor((z + reach) / TILE);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const t = this.tiles.get(`${i}_${j}`);
      if (!t) continue;
      for (let k = 0; k < t.length; k += 5) {
        const ax = t[k] - x, az = t[k + 1] - z;
        if (t[k + 4] === 3) {
          if (Math.abs(ax * dx + az * dz) < posts && Math.abs(ax * nx + az * nz) < reach) out.push([ax * nx + az * nz, 3]);
          continue;
        }
        const bx = t[k + 2] - x, bz = t[k + 3] - z, a = ax * dx + az * dz, b = bx * dx + bz * dz;
        // (from one side of the cross-section to the other)
        if (a < 0 === b < 0) continue;
        const f = a / (a - b), o = (ax + (bx - ax) * f) * nx + (az + (bz - az) * f) * nz;
        if (o < -reach || o > reach) continue;
        const ux = bx - ax, uz = bz - az, along = Math.abs(b - a), long = Math.sqrt(ux * ux + uz * uz);
        // (paint: only what runs along with the road)
        const what = t[k + 4];
        if (along < (what ? 0.5 : 0.93) * long) continue;
        out.push([o, what === 0 ? 0 : (what === 1) === b > a ? 1 : 2]);
      }
    }
    return out.sort((p, q) => p[0] - q[0]);
  }
}

/**
 * Gives each lane of a cross-section (its middle as the network has it, from the left, `side` = 0 with the first
 * direction, 1 with the other) the gap between two lines that is nearest to it, all in their order. Returns the gaps'
 * middles, NaN where a lane has none.
 */
export function lay(lanes: number[], marks: [number, number][], left: number, right: number): number[] {
  const n = lanes.length, gaps: number[] = [];
  // a road's surface lies between a kerb with the road on its right and the next one with the road on its left
  let open = marks.length && marks[0][1] === 2 ? -1e9 : NaN, last = NaN;
  if (Number.isNaN(open) && !marks.some((m) => m[1])) open = -1e9;
  const gap = (a: number, b: number) => {
    const w = b - a;
    if (w < NARROW || (a + b) / 2 < left - 1 || (a + b) / 2 > right + 1) return;
    if (w <= BROAD) gaps.push((a + b) / 2);
    // (a line that is missing between two)
    else if (w <= 2 * BROAD - 2) gaps.push(a + w / 4, a + (3 * w) / 4);
  };
  for (const [o, what] of marks) {
    if (what === 1) (open = o), (last = o);
    else if (Number.isNaN(open)) continue;
    else {
      if (!Number.isNaN(last)) gap(last, o);
      last = o;
      if (what === 2) (open = NaN), (last = NaN);
    }
  }
  const m = gaps.length;
  if (!m) return new Array<number>(n).fill(NaN);
  // (nobody drives beyond a kerb: a lane the network has there does not go without a gap where there is one)
  const road = beds(marks), alone = lanes.map((o) => (road.some(([a, b]) => o > a && o < b) ? 1 : 3) * REACH);
  for (;;) {
    // the cheapest way to go through lanes and gaps side by side: take the pair, leave the lane out, leave the gap out
    const out = new Array<number>(n).fill(NaN), cost: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0)), pick: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
    for (let i = 1; i <= n; i++) (cost[i][0] = cost[i - 1][0] + alone[i - 1]), (pick[i][0] = 1);
    for (let j = 1; j <= m; j++) pick[0][j] = 2;
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
      const d = Math.abs(lanes[i - 1] - gaps[j - 1]), a = d < REACH ? cost[i - 1][j - 1] + d : 1e9, b = cost[i - 1][j] + alone[i - 1], c = cost[i][j - 1];
      cost[i][j] = Math.min(a, b, c);
      pick[i][j] = a <= b && a <= c ? 0 : c <= b ? 2 : 1;
    }
    for (let i = n, j = m; i > 0 || j > 0; ) {
      const p = pick[i][j];
      if (p === 0) (out[i - 1] = gaps[j - 1]), i--, j--;
      else if (p === 1) i--;
      else j--;
    }
    // (nor is there one without a gap between two that have theirs side by side)
    const k = out.findIndex((v, i) => Number.isNaN(v) && out[i + 1] - out[i - 1] < 2 * NARROW && alone[i] === REACH);
    if (k < 0) return out;
    alone[k] = 3 * REACH;
  }
}

/** Moves the lanes of a cross-section apart that lie closer than `gap` (m), those that have a painted gap of their own the least. */
export function spread(at: number[], sure: boolean[], gap: number) {
  // (the nearest places in the same order with so much between them: neighbours too close are moved as one)
  const pools: [number, number, number][] = [];
  at.forEach((a, k) => {
    const w = sure[k] ? 8 : 1;
    let p: [number, number, number] = [(a - gap * k) * w, w, 1];
    for (let q = pools[pools.length - 1]; q && q[0] / q[1] > p[0] / p[1]; q = pools[pools.length - 1]) (p = [p[0] + q[0], p[1] + q[1], p[2] + q[2]]), pools.pop();
    pools.push(p);
  });
  let k = 0;
  for (const [sum, w, n] of pools) for (let i = 0; i < n; i++, k++) at[k] = sum / w + gap * k;
}

const cell = (a: number, b: number) => (a + 4096) * 8192 + b + 4096;

/** from which kerb to which the road's surface goes round the middle of a cross-section (m to the right), null = no kerbs there */
function bed(marks: [number, number][]): [number, number] | null {
  let l = NaN, best: [number, number] | null = null, d = 2;
  for (const [o, what] of marks) {
    if (what === 1) l = o;
    if (what !== 2 || Number.isNaN(l)) continue;
    const off = Math.max(0, l, -o);
    if (o - l > 3 && o - l < 16 && off < d) (d = off), (best = [l, o]);
    l = NaN;
  }
  return best;
}

/** m: a vehicle's middle stays this far from a kerb where there is room, and looks this far for one */
const CLEAR = 1.15, LOOK = 2.8;
/** The road's surface across a cross-section, from the left: from a kerb with the road on its right to the next one with the road on its left (or a post on the road; no kerb: to the end of the world). */
function beds(marks: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  let from = -1e9, open = true;
  for (const [o, what] of marks) {
    // (a post on the road: past it on either side)
    if (what === 3 && open) out.push([from, o - 0.1]), (from = o + 0.1);
    else if (what === 1) (from = o), (open = true);
    else if (what === 2 && open) out.push([from, o]), (open = false);
  }
  if (open) out.push([from, 1e9]);
  return out;
}
/** How far to the right a vehicle has to go to be clear of the kerbs beside it (0: it is). */
function away(marks: [number, number][]): number {
  if (!marks.some(([, what]) => what)) return 0;
  let best = 1e9;
  for (const [a, b] of beds(marks)) {
    const to = b - a < 2 * CLEAR ? (a + b) / 2 : Math.min(b - CLEAR, Math.max(a + CLEAR, 0));
    if (b - a > 1.9 && Math.abs(to) < Math.abs(best)) best = to;
  }
  return Math.abs(best) < LOOK ? best : 0;
}
/** Lanes that have come too close to each other (`at`: their middles, from the left; moved in place) lie side by side again, on the road between its kerbs. False: they were not too close. */
export function abreast(at: number[], marks: [number, number][]) {
  if (!at.some((a, k) => k > 0 && a - at[k - 1] < ABREAST - 0.1)) return false;
  const road = beds(marks).filter(([a, b]) => b - a > 1.9), off = ([a, b]: [number, number], o: number) => Math.max(0, a - o, o - b);
  // (each on the road it is on, or close to; else where it is there are no kerbs to go by)
  const free: [number, number] = [-1e9, 1e9], on = at.map((o) => road.reduce((p, q) => (off(q, o) < (p === free ? LOOK - CLEAR : off(p, o)) ? q : p), free));
  for (let k = 0, n = 0; k < at.length; k = n) {
    while (n < at.length && on[n] === on[k]) n++;
    const [a, b] = on[k], m = n - k, from = Math.min(a + CLEAR, (a + b) / 2), to = Math.max(b - CLEAR, (a + b) / 2), gap = Math.min(ABREAST, (to - from) / Math.max(1, m - 1)), places = at.slice(k, n);
    spread(places, places.map(() => false), gap);
    for (let u = 0; u < m; u++) at[k + u] = Math.min(to - gap * (m - 1 - u), Math.max(from + gap * u, places[u]));
  }
  return true;
}
/** … along a way: it goes aside in time, and comes back gently */
function round(need: Float64Array, r: number) {
  const n = need.length, held = new Float64Array(n);
  for (let i = 0; i < n; i++) for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) if (Math.abs(need[k]) > Math.abs(held[i])) held[i] = need[k];
  return smooth(held, r);
}

/** a running mean over ±r places, the ends held */
function smooth(a: Float64Array, r: number) {
  const n = a.length, out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += a[Math.min(n - 1, Math.max(0, i + k))];
    out[i] = s / (2 * r + 1);
  }
  return out;
}

interface Laid {
  /** m between two places of it */
  step: number;
  /** the street's line with its corners rounded: x, z, and the direction there */
  x: Float64Array;
  z: Float64Array;
  dx: Float64Array;
  dz: Float64Array;
  /** per lane: m to the right of that line */
  o: Float64Array[];
}

const NOTHING = new Float64Array(2);
/** m: vehicles beside each other stay this far apart, middle to middle; the cells in which the streets are found */
const ABREAST = 2.4, CELL = 32;
/** m a lane lies further from the kerb where taxis wait at it, or somebody has stopped */
const ASIDE = 0.6;

export class Tracks {
  private readonly courses: (Course | undefined)[] = [];
  /** per cell the driven streets on the ground with a piece of their line there: street, piece by turns */
  private readonly round = new Map<number, number[]>();
  private readonly laid = new Map<number, Laid>();
  /** per way across a junction: m it keeps to the right of its curve because of the kerbs, a place every 1.6 m or so */
  private readonly bent = new Map<number, Float64Array>();

  private readonly joins: PaintedJoins;
  private readonly bridgeEnd = new Set<number>();
  private readonly levelAt = { street: -1, deck: NaN, under: 0 };

  // At the westbound mouth of the underpass the kerb starts only two
  // metres past the joint. The normal sideways move after the join would
  // put the left wheels on the pavement. Bring both lanes over together
  // inside the tunnel and keep their timetable and rights of way.
  private readonly mouth = new Map<number, number>();
  private into = -1;
  private past = -1;

  constructor(private readonly web: Web, private readonly roads: Roads, private readonly marks: Marks) {
    this.joins = new PaintedJoins(web);
    for (let e = web.lanes; e < web.n; e++) {
      // Shin-Mejiro-dori. The last 11 m over the river are classified
      // as a junction. The kerbs on the bank are a floor below the car.
      if (web.length[e] > 10 && web.length[e] < 11.1) {
        const a = web.from[e], b = web.to[e], r = web.runs[web.runOf[a]], t = web.runs[web.runOf[b]];
        const p = r.pieces.at(-1)!, q = t.pieces[0];
        if (p.street === 4950 && q.street === 4947 && !p.back && !q.back && r.lanes === 2 && t.lanes === 2 &&
            web.slotOf[a] === web.slotOf[b] && Math.hypot(t.from[0] - 99.9, t.from[1] + 1613) < .2) {
          const s = roads.streets[p.street];
          if (s.level === 1 && s.mb === 110 && s.y.length > 1 && !roads.streets[q.street].level) this.bridgeEnd.add(e);
        }
      }
      if (web.length[e] > .3) continue;
      const a = web.from[e], b = web.to[e], r = web.runs[web.runOf[a]], t = web.runs[web.runOf[b]];
      const p = r.pieces.at(-1)!, q = t.pieces[0];
      if (p.street !== 14136 || q.street !== 14118 || p.back || q.back || r.lanes !== 2 || t.lanes !== 2 ||
          web.slotOf[a] !== web.slotOf[b] || Math.hypot(t.from[0] + 1390.7, t.from[1] - 1012.9) > .5) continue;
      this.mouth.set(b, e);
    }
    if (this.mouth.size === 2) {
      const [b, e] = this.mouth.entries().next().value!;
      this.into = web.runOf[web.from[e]];
      this.past = web.runOf[b];
    } else this.mouth.clear();
    const driven = new Set<number>();
    for (const r of web.runs) for (const p of r.pieces) if (roads.streets[p.street].level === 0) driven.add(p.street);
    for (const i of driven) {
      const c = this.course(i);
      for (let k = 1; k < c.x.length; k++) {
        const x0 = Math.floor(Math.min(c.x[k - 1], c.x[k]) / CELL), x1 = Math.floor(Math.max(c.x[k - 1], c.x[k]) / CELL), z0 = Math.floor(Math.min(c.z[k - 1], c.z[k]) / CELL), z1 = Math.floor(Math.max(c.z[k - 1], c.z[k]) / CELL);
        for (let b = z0; b <= z1; b++) for (let a = x0; a <= x1; a++) {
          const at = cell(a, b), l = this.round.get(at);
          if (l) l.push(i, k);
          else this.round.set(at, [i, k]);
        }
      }
    }
  }

  /**
   * The other streets that run along beside a place of a street whose surface goes from `left` to `right` of it (m):
   * those whose own surface touches it. How far to the right their line lies, 1 = it goes the same way, and which.
   */
  private beside(at: Spot, left: number, right: number, not: Set<number>): [number, number, Street][] {
    const [x, z, dx, dz] = at, out: [number, number, Street][] = [], seen = new Set<number>(), i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) {
      const l = this.round.get(cell(a, b));
      if (l) for (let u = 0; u < l.length; u += 2) {
        if (not.has(l[u]) || seen.has(l[u])) continue;
        const c = this.course(l[u]), k = l[u + 1], ax = c.x[k - 1] - x, az = c.z[k - 1] - z, bx = c.x[k] - x, bz = c.z[k] - z, p = ax * dx + az * dz, q = bx * dx + bz * dz;
        if (p < 0 === q < 0 || Math.abs(q - p) < 0.9 * (c.s[k] - c.s[k - 1])) continue;
        const f = p / (p - q), o = (az + (bz - az) * f) * dx - (ax + (bx - ax) * f) * dz, st = this.roads.streets[l[u]], same = q > p, w0 = (same ? st.l : st.r) / 10, w1 = (same ? st.r : st.l) / 10;
        if (o - w0 > right + 1 || o + w1 < left - 1) continue;
        seen.add(l[u]), out.push([o, same ? 1 : -1, st]);
      }
    }
    return out;
  }

  /** the sheets a run lies on */
  sheetsOf(run: number): string[] {
    const r = this.web.runs[run], b = [1e9, 1e9, -1e9, -1e9], out: string[] = [];
    for (const p of r.pieces) {
      const c = this.course(p.street);
      for (let i = 0; i < c.x.length; i++) (b[0] = Math.min(b[0], c.x[i])), (b[1] = Math.min(b[1], c.z[i])), (b[2] = Math.max(b[2], c.x[i])), (b[3] = Math.max(b[3], c.z[i]));
    }
    for (let j = Math.floor(b[1] / SHEET); j <= Math.floor(b[3] / SHEET); j++) for (let i = Math.floor(b[0] / SHEET); i <= Math.floor(b[2] / SHEET); i++) out.push(`${i}_${j}`);
    return out;
  }
  /** forgets the lanes (their sheets have gone, or others have come) */
  forget(run: number) {
    this.laid.delete(run);
    for (const e of this.bent.keys()) if (this.web.runOf[this.web.from[e]] === run || this.web.runOf[this.web.to[e]] === run) this.bent.delete(e);
  }
  get known() {
    return this.laid.keys();
  }

  private course(street: number) {
    return (this.courses[street] ??= courseOf(this.roads.streets[street]));
  }

  private lane(run: number): Laid {
    let l = this.laid.get(run);
    if (l) return l;
    const { web, roads } = this, r = web.runs[run], n = Math.max(2, Math.ceil(r.length / STEP) + 1), step = r.length / (n - 1), at: Spot = [0, 0, 0, 1];
    const px = new Float64Array(n), pz = new Float64Array(n), ox = new Float64Array(n), oz = new Float64Array(n), o = Array.from({ length: r.lanes }, () => new Float64Array(n)), found = o.map((a) => a.slice().fill(NaN)), apart = o.map((a) => a.slice().fill(NaN)), deck = new Uint8Array(n), ranks = new Float64Array(n), own = new Set(r.pieces.map((p) => p.street));
    for (let i = 0, k = 0; i < n; i++) {
      const s = step * i;
      while (k < r.pieces.length - 1 && r.pieces[k + 1].at <= s) k++;
      const p = r.pieces[k], st = roads.streets[p.street], both = lanesOf(st), sign = p.back ? -1 : 1;
      placeOn(this.course(p.street), p, Math.min(p.length, s - p.at), at);
      (px[i] = at[0]), (pz[i] = at[1]), (ox[i] = at[2]), (oz[i] = at[3]);
      const mine = both[p.back ? 1 : 0], other = both[p.back ? 0 : 1];
      if ((st as Ranked).ranks || (st as Ranked).drops) ranks[i] = ASIDE;
      for (let u = 0; u < r.lanes; u++) o[u][i] = mine[u] * sign;
      if (st.level !== 0) {
        deck[i] = 1;
        continue;
      }
      const half = Math.max(st.l, st.r) / 10 + 3, l0 = p.back ? st.r / 10 : st.l / 10, r0 = p.back ? st.l / 10 : st.r / 10;
      const beside = this.beside(at, -l0, r0, own);
      if (!st.fwd && !st.back && !beside.length) {
        // no lanes: in the middle between the kerbs, or each way on its own half
        const b = bed(this.marks.across(at[0], at[1], at[2], at[3], half + 2));
        if (b && r.lanes === 1) found[0][i] = (b[0] + b[1]) / 2 - (other.length ? Math.max((b[1] - b[0]) / 4, 1.1) : 0) - o[0][i];
        continue;
      }
      // left and right as this run is driven: its own lanes, those that come towards it, and those of the streets beside
      // it on the same ground, so that no two are laid between the same lines
      const list: [number, number][] = [...mine.map((q, u): [number, number] => [q * sign, u]), ...other.map((q): [number, number] => [q * sign, -1])];
      let from = -l0, to = r0;
      for (const [b, way, q] of beside) {
        for (const ways of lanesOf(q)) for (const v of ways) list.push([b + v * way, -1]);
        (from = Math.min(from, b - (way > 0 ? q.l : q.r) / 10)), (to = Math.max(to, b + (way > 0 ? q.r : q.l) / 10));
      }
      list.sort((a, b) => a[0] - b[0]);
      const net = list.map((q) => q[0]), got = lay(net, this.marks.across(at[0], at[1], at[2], at[3], Math.max(half, -from + 1, to + 1)), from, to), places = got.map((g, k) => (Number.isNaN(g) ? net[k] : g)), before = places.slice();
      spread(places, got.map((g) => !Number.isNaN(g)), ABREAST);
      list.forEach(([, u], k) => {
        if (u >= 0 && !Number.isNaN(got[k])) found[u][i] = places[k] - net[k];
        else if (u >= 0 && Math.abs(places[k] - before[k]) > 0.05) apart[u][i] = places[k] - net[k];
      });
    }
    // the corners of the line rounded, its two ends where they are
    const sx = px.slice(), sz = pz.slice(), dx = new Float64Array(n), dz = new Float64Array(n);
    for (let i = 1; i < n - 1; i++) (sx[i] = (px[i - 1] + 2 * px[i] + px[i + 1]) / 4), (sz[i] = (pz[i - 1] + 2 * pz[i] + pz[i + 1]) / 4);
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      let x = sx[b] - sx[a], z = sz[b] - sz[a];
      if (i === 0 || i === n - 1) (x = ox[i]), (z = oz[i]);
      const m = Math.sqrt(x * x + z * z) || 1;
      (dx[i] = x / m), (dz[i] = z / m);
    }
    const wide = Math.round(16 / step);
    for (let u = 0; u < r.lanes; u++) {
      const f = found[u], lines = f.slice();
      // (what the lines say goes on for a while where there are none; only then does it matter who else is there)
      for (let i = 0; i < n; i++) if (!Number.isNaN(apart[u][i]) && lines.subarray(Math.max(0, i - wide), i + wide + 1).every(Number.isNaN)) f[i] = apart[u][i];
      // a place without lines takes what its neighbours have; one that differs from both sides is a slip
      const known: number[] = [];
      for (let i = 0; i < n; i++) if (!Number.isNaN(f[i])) known.push(i);
      const off = new Float64Array(n);
      if (known.length) {
        // (at an end both its neighbours are on the one side)
        const m = known.length - 1, v = known.map((i, k) => {
          if (m < 2) return f[i];
          const from = k === 0 ? 0 : k === m ? m - 2 : k - 2, w = Array.from({ length: k === 0 || k === m ? 3 : 5 }, (_, j) => f[known[Math.min(m, Math.max(0, from + j))]]).sort((a, b) => a - b);
          return w[w.length >> 1];
        });
        for (let i = 0, k = 0; i < n; i++) {
          while (k < known.length - 1 && known[k + 1] <= i) k++;
          const a = known[k], b = known[Math.min(known.length - 1, k + 1)];
          off[i] = i <= a || a === b ? v[k] : v[k] + ((v[k + 1] - v[k]) * (i - a)) / (b - a);
        }
      }
      const w = Math.max(1, Math.round(9 / step)), q = smooth(smooth(off, w), w), base = r.pieces.length > 1 ? smooth(o[u], Math.max(1, Math.round(7 / step))) : o[u];
      for (let i = 0; i < n; i++) o[u][i] = base[i] + q[i];
      // off the kerbs
      const need = new Float64Array(n);
      let any = false;
      for (let i = 0; i < n; i++) if (!deck[i]) any = !!(need[i] = away(this.marks.across(sx[i] - dz[i] * o[u][i], sz[i] + dx[i] * o[u][i], dx[i], dz[i], LOOK, step / 2 + 0.6))) || any;
      if (any) {
        const by = round(need, Math.max(1, Math.round(5 / step)));
        for (let i = 0; i < n; i++) o[u][i] += by[i];
      }
    }
    // … and off each other, where the kerbs or lines that end have brought two together
    const more = o.map(() => new Float64Array(n));
    let close = false;
    for (let i = 0; i < n && r.lanes > 1; i++) {
      const at = o.map((a) => a[i]);
      if (abreast(at, deck[i] ? [] : this.marks.across(sx[i], sz[i], dx[i], dz[i], LOOK + 4 + Math.abs(o[0][i]) + Math.abs(o[r.lanes - 1][i]), step / 2 + 0.6))) (close = true), at.forEach((p, u) => (more[u][i] = p - o[u][i]));
    }
    if (close) more.forEach((m, u) => round(m, Math.max(1, Math.round(5 / step))).forEach((by, i) => (o[u][i] += by)));
    // off the taxis that wait at its kerb (all along it: nobody weaves in and out between them)
    if (ranks.some((v) => v)) smooth(ranks, 2).forEach((by, i) => o.forEach((q) => (q[i] += by)));
    this.joins.align(run, r.length, step, o);
    alignYamate(r, step, o);
    if (run === this.into || run === this.past) {
      // Relative to the surveyed centre at the mouth: kerb at −1.31 m,
      // divider at +3.84 m, two tracks 2.50 m apart. Ease into this gap
      // over the last 28 m and return to the paint 16 m beyond it.
      for (let i = 0; i < n; i++) {
        const d = run === this.into ? r.length - i * step : i * step;
        const q = Math.min(1, Math.max(0, (d - 4) / (run === this.into ? 24 : 12)));
        if (q === 1) continue;
        const w = q * q * (3 - 2 * q);
        for (let k = 0; k < 2; k++) o[k][i] = o[k][i] * w + (k ? 2.47 : -.03) * (1 - w);
      }
    }
    this.laid.set(run, (l = { step, x: sx, z: sz, dx, dz, o }));
    return l;
  }

  /** Shift onto the lane after this specific join, from its actual entry point. */
  entry(e: number, by: number) {
    if (by !== this.web.aside[e]) return by;
    return this.mouth.get(this.web.to[e]) === e ? 0 : this.joins.shifts.get(e) ?? by;
  }

  /** Street and surveyed bridge/underpass height. The result is reused
   * on the next call. A turn usually takes its destination's surface. */
  deckAt(e: number, s: number) {
    const { web, roads, levelAt: out } = this, lane = e < web.lanes, tail = !lane && this.bridgeEnd.has(e);
    const r = web.runs[web.runOf[lane ? e : tail ? web.from[e] : web.to[e]]];
    const at = lane ? Math.min(r.length, Math.max(0, s)) : tail ? r.length : 0;
    let p = r.pieces[0];
    for (const q of r.pieces) if (q.at <= at) p = q;
    const { y, level } = roads.streets[p.street];
    out.street = p.street;
    out.under = y.length > 1 && level < 1 ? 1 : 0;
    out.deck = NaN;
    if (y.length < 2) return out;
    const L = this.long(p.street), start = p.skip + at - p.at;
    const d = tail ? start + (L - start) * Math.min(1, Math.max(0, s / web.length[e])) : start;
    const q = Math.min(1, Math.max(0, (p.back ? L - d : d) / L)) * (y.length - 1), i = Math.min(y.length - 2, Math.floor(q));
    out.deck = (y[i] + (y[i + 1] - y[i]) * (q - i)) / 100;
    return out;
  }

  private readonly longs = new Map<number, number>();
  /** m of a street's line */
  private long(street: number) {
    let l = this.longs.get(street);
    if (l === undefined) {
      const { line } = this.roads.streets[street];
      l = 0;
      for (let i = 2; i < line.length; i += 2) l += Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]) / 10;
      this.longs.set(street, (l = Math.max(1, l)));
    }
    return l;
  }

  /** The middle of a lane or way, `s` m along it (`shift` m to the right of it), and the direction there. */
  pose(e: number, s: number, shift: number, out: Spot): Spot {
    const { web } = this;
    if (e < web.lanes) return this.onLane(e, s, shift, out);
    if (this.mouth.get(web.to[e]) === e) {
      const a = web.from[e], p = this.onLane(a, web.length[a], shift, out);
      const q = this.onLane(web.to[e], 0, shift, [0, 0, 0, 1]);
      const w = Math.max(0, Math.min(1, s / (web.length[e] || 1)));
      for (let k = 0; k < 4; k++) p[k] += (q[k] - p[k]) * w;
      const len = Math.hypot(p[2], p[3]);
      p[2] /= len;
      p[3] /= len;
      return p;
    }
    const { way } = web, a = way.at[e], b = way.at[e + 1], L = web.length[e], A = this.end(web.from[e], 1), B = this.end(web.to[e], 0);
    const by = this.joins.shifts.get(e);
    if (by !== undefined) {
      const d = by - web.aside[e], r = web.runs[web.runOf[web.to[e]]].from;
      B[0] -= r[3] * d;
      B[1] += r[2] * d;
    }
    const at = (q: number): [number, number] => {
      const t = Math.min(L, Math.max(0, q));
      let i = a;
      while (i < b - 2 && way.s[i + 1] < t) i++;
      const f = b - a < 2 ? 0 : (t - way.s[i]) / (way.s[i + 1] - way.s[i] || 1), g = L > 0 ? t / L : 1, w = g * g * (3 - 2 * g);
      return [way.x[i] + ((way.x[i + 1] ?? way.x[i]) - way.x[i]) * f + A[0] * (1 - w) + B[0] * w, way.z[i] + ((way.z[i + 1] ?? way.z[i]) - way.z[i]) * f + A[1] * (1 - w) + B[1] * w];
    };
    const curve = (q: number): Spot => {
      const p = at(q), u = at(q - 0.7), v = at(q + 0.7);
      let dx = v[0] - u[0], dz = v[1] - u[1];
      const m = Math.sqrt(dx * dx + dz * dz);
      // (hardly any way: straight on)
      if (m < 0.2 || throughJoin(web, e)) {
        const r = web.runs[web.runOf[web.to[e]]];
        (dx = r.from[2]), (dz = r.from[3]);
      } else (dx /= m), (dz /= m);
      return [p[0], p[1], dx, dz];
    };
    let bend = this.bent.get(e);
    if (!bend) this.bent.set(e, (bend = this.bend(e, L, curve)));
    const p = curve(s), q = (Math.min(L, Math.max(0, s)) / L) * (bend.length - 1);
    if (bend.length > 2 && L > 0) {
      const i = Math.min(bend.length - 2, Math.floor(q)), f = q - i, g = f * f * (3 - 2 * f), by = bend[i] + (bend[i + 1] - bend[i]) * g, slope = ((bend[i + 1] - bend[i]) * 6 * f * (1 - f) * (bend.length - 1)) / L, x = p[2] - p[3] * slope, z = p[3] + p[2] * slope, m = Math.sqrt(x * x + z * z);
      (p[0] -= p[3] * by), (p[1] += p[2] * by), (p[2] = x / m), (p[3] = z / m);
    }
    (out[0] = p[0] - p[3] * shift), (out[1] = p[1] + p[2] * shift), (out[2] = p[2]), (out[3] = p[3]);
    return out;
  }
  /** what a way across a junction must keep to the right of its curve so that no wheel climbs a kerb; nothing at its ends, where the lanes are clear */
  private bend(e: number, L: number, curve: (s: number) => Spot) {
    const { web } = this, up = (lane: number) => web.runs[web.runOf[lane]].pieces.some((p) => this.roads.streets[p.street].level !== 0);
    if (L < 4 || this.bridgeEnd.has(e) || (up(web.from[e]) && up(web.to[e]))) return NOTHING;
    const n = Math.ceil(L / 1.6) + 1, need = new Float64Array(n);
    let any = false;
    for (let i = 1; i < n - 1; i++) {
      const p = curve((L * i) / (n - 1));
      any = !!(need[i] = away(this.marks.across(p[0], p[1], p[2], p[3], LOOK, 1.4))) || any;
    }
    if (!any) return NOTHING;
    const by = round(need, 2);
    for (let i = 0; i < n; i++) {
      const g = Math.min(1, (Math.min(i, n - 1 - i) * L) / (n - 1) / 4);
      by[i] *= g * g * (3 - 2 * g);
    }
    return by;
  }
  private onLane(e: number, s: number, shift: number, out: Spot) {
    const { web } = this, l = this.lane(web.runOf[e]), o = l.o[web.slotOf[e]], n = l.x.length, q = Math.min(n - 1, Math.max(0, s / l.step)), i = Math.min(n - 2, Math.floor(q)), f = q - i;
    let dx = l.dx[i] + (l.dx[i + 1] - l.dx[i]) * f, dz = l.dz[i] + (l.dz[i + 1] - l.dz[i]) * f;
    const m = Math.sqrt(dx * dx + dz * dz) || 1;
    (dx /= m), (dz /= m);
    // (between two places a curve through both: the corners of a chain of straight pieces would be seen in the steering)
    const h = l.step, f2 = f * f, f3 = f2 * f, h0 = 2 * f3 - 3 * f2 + 1, h1 = f3 - 2 * f2 + f, h2 = 3 * f2 - 2 * f3, h3 = f3 - f2, on = o[i] + (o[i + 1] - o[i]) * f + shift;
    (out[0] = h0 * l.x[i] + h1 * h * l.dx[i] + h2 * l.x[i + 1] + h3 * h * l.dx[i + 1] - dz * on), (out[1] = h0 * l.z[i] + h1 * h * l.dz[i] + h2 * l.z[i + 1] + h3 * h * l.dz[i + 1] + dx * on);
    // (moving across, it points a little aside)
    const slope = (o[i + 1] - o[i]) / l.step;
    (out[2] = dx - dz * slope), (out[3] = dz + dx * slope);
    const w = Math.sqrt(out[2] * out[2] + out[3] * out[3]);
    (out[2] /= w), (out[3] /= w);
    return out;
  }
  /** how far a lane's beginning (0) or end (1) lies from where the network has it (x, z) */
  private end(lane: number, end: 0 | 1): [number, number] {
    const { web } = this, r = web.runs[web.runOf[lane]], k = web.slotOf[lane], g = end ? r.to : r.from, o = (end ? r.o1 : r.o0)[k], p = this.onLane(lane, end ? r.length : 0, 0, [0, 0, 0, 1]);
    return [p[0] - (g[0] - g[3] * o), p[1] - (g[1] + g[2] * o)];
  }
}
