// The town's traffic as a pure function of (seed, clock): where every vehicle of the ward is at a whole second. No
// message about it ever travels: everybody in a world has the same clock, works the same thing out and sees the same car
// at the same place.
//
// The clock is cut into epochs of twenty minutes. An epoch's traffic is put on the streets at rest (`WARM` seconds
// before the epoch, by dice that only know the seed and the epoch's number) and then driven second by second: whoever
// comes in the middle of an epoch drives it from its beginning, which is what makes it the same for all. That takes a
// worker a second or two at most for a ward of 3500 vehicles (`traffic.worker.ts`).
//
// Each second every vehicle looks at how things stand and chooses its speed at the end of that second, all at once: the
// lane's speed, the one ahead (it keeps the distance from which it can still stop, Gipps' rule), the light at the stop
// line, and at a junction whether its way across is free: a way is *granted* to a vehicle only while nobody else is
// under way across it, there is room to stand behind the junction, and nobody comes to whom it must give way. So
// nothing overlaps, and no two vehicles are ever in the same piece of a junction.
//
// Only + − × ÷ √ and whole numbers are used (see `paths.ts`): they give the same bits in every browser.
import { ALL_RED, YELLOW } from '../signals';
import { HOLD, type Controller } from '../format';
import type { LevelCrossings } from './crossings';
import { GIVE, KEEP, RAILS, SLOTS, STRIPES, TURNS, like, type Web } from './paths';

/** s: how long one state of the town's traffic is driven on, and how long before that it is set going */
export const EPOCH = 1200, WARM = 150;
/** moves a vehicle knows ahead */
const PLAN = 8, KNOWN = 5;
/** places (elements) a vehicle's way behind it is kept in */
export const TRAIL = 8;
/** m/s²: what a driver brakes with, and counts on from the one ahead; what he brakes with at most for a yellow light */
const BRAKE = 2.6, YIELD = 3;
/** m between two that stand behind each other, and between the first one and the stop line (the temper adds to it) */
const GAP = 1.7, LINE = 0.8, SPACE = GAP + 0.9;
/** m before a stop line in which no one changes lanes (the lines are solid there); m a street is long at least on which a truck finds its way into the lane beside */
const SOLID = 30, OVER = 200;
/** s before a level crossing's bell from which on nobody sets out over it: an arm would come down on a long one */
const HURRY = 6;
/** of a green, how much at most one who turns waits for the people that crowd over the street he turns into; m before the stripes he does; m of a lane within which they begin */
const PATIENT = 0.45, TOES = 1, REACH = 9;
/** m/s²: what a bus brakes with for a stop, and what it would have to for one it lets pass; s more that it stands there at most */
const SOFT = 1.3, HARD = 2.2, MORE = 7;
/**
 * vehicles a kilometre of lane, by ROAD (`like`: a wide street of the third class is as full as one of the next). A count at the big crossings by day
 * finds one every fifty metres of a lane, those at the lights included, and some 15 km/h on average, day and evening alike; half as many (until
 * 12-26) left the avenues empty between two greens.
 */
const CROWD = [0, 0, 1.6, 6.5, 13, 18, 19, 13];

/** what a truck or a bus keeps to */
export interface Heavy {
  /** the classes of street (ROAD) it drives on: from, to */
  streets: [number, number];
  /** m: the tightest bend it takes (the radius its middle goes round with) */
  bend: number;
  /** how quickly it gathers speed, of a car's 1 */
  pull: number;
  /** it calls at the stops beside its lane, for so long at least (s) */
  calls?: number;
}
/** what drives: lengths (m), how many of a hundred, and what the big ones keep to */
export interface Fleet {
  length: number[];
  share: number[];
  heavy?: (Heavy | undefined)[];
}

const THERE = (way: number) => way >= 0;

/** a throw of dice that depends on three whole numbers only: 0 … 1 */
export function roll(a: number, b: number, c: number) {
  let h = Math.imul(a ^ Math.imul(b, 0x9e3779b1), 0x85ebca6b) ^ Math.imul(c + 0x7f4a7c15, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/**
 * Where a truck or a bus drives: the ways that are wide enough for it (1) and lead to a lane from which there is such a way
 * again, for ever; and those lanes (2; 1 = only once it has gone over into the lane beside, for which there is time there).
 */
export function routes(web: Web, { streets: [least, most], bend }: Heavy) {
  const { runs, lanes, n, tight, from, to, outlet, moves, moveOf, slotOf } = web, on = new Uint8Array(n);
  for (const r of runs) if (r.cls >= least && r.cls <= most && tight[r.first] >= bend) on.fill(2, r.first, r.first + r.lanes);
  // (a lane's second way to the same run is never driven: `moves.way` holds one)
  for (let w = lanes; w < n; w++) on[w] = tight[w] >= bend && on[from[w]] && moves.way[moveOf[w] * SLOTS + slotOf[from[w]]] === w ? 1 : 0;
  const leads = new Uint8Array(lanes);
  for (let again = true; again; ) {
    again = false;
    leads.fill(0);
    for (let w = lanes; w < n; w++) if (on[w]) on[to[w]] ? (leads[from[w]] = 1) : ((on[w] = 0), (again = true));
    for (const r of runs) {
      const beside = r.length >= OVER && leads.subarray(r.first, r.first + r.lanes).includes(1);
      for (let l = r.first; l < r.first + r.lanes; l++) if (on[l]) {
        const now = leads[l] || outlet[r.id] ? 2 : beside ? 1 : 0;
        if (now !== on[l]) (on[l] = now), (again ||= now === 0);
      }
    }
  }
  return on;
}
/** … and for every run how many junctions it is from there back to such lanes, for one that did not get into the right lane in time. */
function astray(web: Web, on: Uint8Array) {
  const { runs, moveAt, moves } = web, far = new Uint8Array(runs.length).fill(255);
  for (const r of runs) for (let l = r.first; l < r.first + r.lanes; l++) if (on[l]) far[r.id] = 0;
  for (let d = 0, again = true; again && d < 200; d++) {
    again = false;
    for (const r of runs) if (far[r.id] === 255) for (let m = moveAt[r.id]; m < moveAt[r.id + 1]; m++) if (far[moves.to[m]] === d) (far[r.id] = d + 1), (again = true);
  }
  return far;
}

export class Timetable {
  /** vehicles there are */
  readonly n: number;
  /** the second this state is of */
  t: number;
  /** what each is (index into the fleet), how long (m), and how it drives (0 … 1) */
  readonly type: Uint8Array;
  readonly len: Float64Array;
  readonly temper: Float64Array;
  /** the lane or way its front is on (−1 = it is not on the road), how far along (m), its speed (m/s), the way run (m) */
  readonly el: Int32Array;
  readonly s: Float64Array;
  readonly v: Float64Array;
  readonly odo: Float64Array;
  /** the lanes and ways it has come by: `TRAIL` a vehicle, the newest at `trail[c] % TRAIL`; the odometer where it came onto each, and the place there */
  readonly trail: Int32Array;
  readonly trailEl: Int32Array;
  readonly trailOdo: Float64Array;
  readonly trailS: Float64Array;
  /** it moves over into its lane: from which odometer reading on, over how many metres, from how far to the right (m) */
  readonly shiftAt: Float64Array;
  readonly shiftLen: Float64Array;
  readonly shiftBy: Float64Array;
  /** why it stands or slows: 0 nothing, 1 a light or a stop line, 2 it gives way or finds no room */
  readonly held: Uint8Array;

  // the ones ahead and behind on the same element, an element's first and last
  private readonly fore: Int32Array;
  private readonly hind: Int32Array;
  private readonly first: Int32Array;
  private readonly last: Int32Array;
  // who left a lane or way last, and the odometer at its beginning
  private readonly gone: Int32Array;
  private readonly goneOdo: Float64Array;
  /** m of a lane that are taken once everybody stands who is on it or has a way granted that leads there; and what there is */
  private readonly load: Float64Array;
  private readonly holds: Float64Array;
  // who moves out of a lane and is still half in it
  private readonly guest: Int32Array;
  private readonly guestNext: Int32Array;
  private readonly guestOf: Int32Array;
  // the moves to come: PLAN a vehicle, the next at `turned[c] % PLAN`
  private readonly plan: Int32Array;
  private readonly turned: Int32Array;
  /** how many of the ways ahead are granted, and whether the one it is on is */
  private readonly granted: Uint8Array;
  private readonly clear: Uint8Array;
  /** the way for whose sake it hangs back, and when */
  private readonly lets: Int32Array;
  private readonly letsAt: Int32Array;
  /** lanes that end where their run ends (the traffic goes over into the one beside) */
  private readonly ends: Uint8Array;
  /** it has halted at the stop line before it */
  private readonly halted: Uint8Array;
  /** the bus stop it has called at last (−1 = none), and s it has stood at the one it is at */
  private readonly called: Int32Array;
  private readonly boards: Int32Array;
  /** s each kind calls for at least (0 = it does not) */
  private readonly calls: number[];
  /** s it has stood without a red light */
  private readonly still: Int32Array;
  private readonly wake: Int32Array;
  /** the speed chosen for the second that has just passed (m/s) */
  readonly next: Float64Array;
  /** where a light or stop line holds it (m ahead) */
  private readonly halt: Float64Array;
  // who comes near which way in this second
  private readonly near: Int32Array;
  private readonly nearAt: Int32Array;
  private nearNext: Int32Array;
  private nearCar: Int32Array;
  private nearD: Float64Array;
  // the lights: by signal · 2 + phase
  private readonly lamp: Uint8Array;
  private readonly till: Float64Array;
  /** … how long each phase has had green (s; far more while it has not), and for how much of it people crowd over the street a way turns into */
  private readonly since: Float64Array;
  private readonly crowd: Float64Array;
  private readonly walkers: boolean;
  /** the level crossings: 0 open, 1 their bell is about to begin, 2 shut */
  private readonly bars: Uint8Array;
  private readonly seed: number;
  /** of each kind where it may drive (`routes`; null = everywhere) and how far that is (`astray`), of each vehicle its pull */
  private readonly routes: (Uint8Array | null)[];
  private readonly astray: (Uint8Array | null)[];
  private readonly pull: Float64Array;
  private readonly system: Uint8Array;
  private readonly inletSum: number[][];

  constructor(readonly web: Web, private readonly controllers: Controller[], fleet: Fleet, seed: number, readonly epoch: number, crowd = 1, private readonly crossings: LevelCrossings | null = null) {
    const n = web.n, S = (this.seed = Math.imul(seed ^ 0x5bd1e995, 0x2545f491) ^ Math.imul(epoch, 0x9e3779b1));
    this.t = epoch * EPOCH - WARM;
    this.bars = new Uint8Array(crossings?.list.length ?? 0);
    // ---- who is there, and where he stands at first
    const at: [number, number][] = [];
    for (const r of web.runs) for (let k = 0; k < r.lanes; k++) {
      const lane = r.first + k, want = (r.length / 1000) * like(r, CROWD) * crowd * (0.6 + 0.8 * roll(S, lane, 1)), m = Math.min(Math.floor(r.length / 12), Math.floor(want + roll(S, lane, 2)));
      // (from the front backwards)
      for (let i = m - 1; i >= 0; i--) at.push([lane, ((i + 0.55 + 0.3 * roll(S, lane, 3 + i)) * r.length) / m]);
    }
    const N = (this.n = at.length), f64 = () => new Float64Array(N), i32 = () => new Int32Array(N).fill(-1);
    (this.type = new Uint8Array(N)), (this.len = f64()), (this.temper = f64()), (this.el = i32()), (this.s = f64()), (this.v = f64()), (this.odo = f64());
    (this.trail = new Int32Array(N)), (this.trailEl = new Int32Array(N * TRAIL).fill(-1)), (this.trailOdo = new Float64Array(N * TRAIL)), (this.trailS = new Float64Array(N * TRAIL));
    (this.shiftAt = f64()), (this.shiftLen = f64().fill(1)), (this.shiftBy = f64()), (this.held = new Uint8Array(N));
    (this.fore = i32()), (this.hind = i32()), (this.first = new Int32Array(n).fill(-1)), (this.last = new Int32Array(n).fill(-1));
    (this.gone = new Int32Array(n).fill(-1)), (this.goneOdo = new Float64Array(n)), (this.load = new Float64Array(n)), (this.holds = new Float64Array(n));
    for (const r of web.runs) for (let k = 0; k < r.lanes; k++) this.holds[r.first + k] = r.length - r.line - 0.5;
    (this.guest = new Int32Array(web.lanes).fill(-1)), (this.guestNext = i32()), (this.guestOf = i32());
    (this.plan = new Int32Array(N * PLAN).fill(-1)), (this.turned = new Int32Array(N)), (this.granted = new Uint8Array(N)), (this.clear = new Uint8Array(N)), (this.halted = new Uint8Array(N)), (this.lets = i32()), (this.letsAt = i32());
    this.ends = new Uint8Array(web.lanes);
    for (let w = web.lanes; w < n; w++) for (let k = web.crossAt[w]; k < web.crossAt[w + 1]; k++) {
      const f = web.cross.way[k];
      if (web.cross.joins[k] && web.cross.give[k] === GIVE.always && web.runOf[web.from[f]] === web.runOf[web.from[w]]) this.ends[web.from[w]] = 1;
    }
    (this.called = i32()), (this.boards = new Int32Array(N)), (this.calls = fleet.share.map((_, k) => fleet.heavy?.[k]?.calls ?? 0));
    (this.still = new Int32Array(N)), (this.wake = new Int32Array(N)), (this.next = f64()), (this.halt = f64()), (this.system = new Uint8Array(N));
    (this.near = new Int32Array(n)), (this.nearAt = new Int32Array(n).fill(-1)), (this.nearNext = new Int32Array(4 * N + 64)), (this.nearCar = new Int32Array(4 * N + 64)), (this.nearD = new Float64Array(4 * N + 64));
    (this.lamp = new Uint8Array(2 * controllers.length + 2)), (this.till = new Float64Array(2 * controllers.length + 2)), (this.since = new Float64Array(2 * controllers.length + 2).fill(1e9));
    this.crowd = web.crowd.map((s, w) => {
      const l = web.over[w], c = controllers[l >> 1];
      return s && c ? Math.min(s, PATIENT * (c.cycle * (l & 1 ? 1 - c.split : c.split) - YELLOW - ALL_RED)) : 0;
    });
    this.walkers = this.crowd.some((s) => s > 0);
    const sum = fleet.share.reduce((a, b) => a + b, 0), small = Math.max(0, fleet.share.findIndex((_, k) => !fleet.heavy?.[k]));
    this.routes = fleet.share.map((_, k) => {
      const h = fleet.heavy?.[k];
      return h ? routes(web, h) : null;
    });
    (this.astray = this.routes.map((on) => on && astray(web, on))), (this.pull = f64().fill(1));
    for (let c = 0; c < N; c++) {
      const [lane, s] = at[c], cls = web.runs[web.runOf[lane]].cls;
      // (a truck or a bus only where it can go on from, and where there is room for its length)
      const fits = (k: number) => !this.routes[k] || (this.routes[k][lane] > (web.length[lane] - s < OVER ? 1 : 0) && s > fleet.length[k] + 1 && !(at[c + 1]?.[0] === lane && s - at[c + 1][1] < fleet.length[k] + SPACE));
      let k = 0;
      for (let n = 0; n < 4; n++) {
        let d = roll(S, c, 11 + 32 * n) * sum;
        for (k = 0; k < fleet.share.length - 1 && (d -= fleet.share[k]) >= 0; ) k++;
        if (fits(k)) break;
      }
      if (!fits(k)) k = small;
      this.pull[c] = fleet.heavy?.[k]?.pull ?? 1;
      (this.type[c] = k), (this.len[c] = fleet.length[k]), (this.temper[c] = roll(S, c, 12));
      this.system[c] = cls === 7 ? 1 : 0;
      this.odo[c] = 100;
      this.load[lane] += this.len[c] + SPACE;
      this.enter(c, lane, s);
      this.extend(c);
    }
    // (how much comes in at each end of the map)
    this.inletSum = web.inlets.map((list) => {
      let a = 0;
      return Array.from(list, (r) => (a += web.runs[r].lanes * like(web.runs[r], CROWD)));
    });
  }

  /** how many were taken out because nothing moved there any more */
  taken = 0;

  /** the move it is going to make next (−1 = none) */
  move(c: number) {
    return this.plan[c * PLAN + (this.turned[c] % PLAN)];
  }

  /** The state one second on. */
  step() {
    this.lights();
    this.look();
    this.choose();
    this.go();
    this.change();
    this.t++;
  }

  // ---- lists
  private enter(c: number, e: number, s: number) {
    const { fore, hind, first, last } = this;
    let a = last[e], b = -1;
    // (from the back forwards to the one it stands behind)
    while (a >= 0 && this.s[a] < s) (b = a), (a = fore[a]);
    (fore[c] = a), (hind[c] = b);
    if (a >= 0) hind[a] = c;
    else first[e] = c;
    if (b >= 0) fore[b] = c;
    else last[e] = c;
    (this.el[c] = e), (this.s[c] = s);
    const k = ++this.trail[c], i = c * TRAIL + (k % TRAIL);
    (this.trailEl[i] = e), (this.trailOdo[i] = this.odo[c]), (this.trailS[i] = s);
  }
  private leave(c: number) {
    const e = this.el[c], a = this.fore[c], b = this.hind[c];
    if (a >= 0) this.hind[a] = b;
    else this.first[e] = b;
    if (b >= 0) this.fore[b] = a;
    else this.last[e] = a;
  }
  private away(c: number) {
    // it is over in its new lane
    const g = this.guestOf[c];
    if (g < 0) return;
    let p = this.guest[g];
    if (p === c) this.guest[g] = this.guestNext[c];
    else {
      while (this.guestNext[p] !== c) p = this.guestNext[p];
      this.guestNext[p] = this.guestNext[c];
    }
    (this.guestOf[c] = -1), (this.guestNext[c] = -1);
  }
  private visit(c: number, lane: number) {
    this.away(c);
    (this.guestNext[c] = this.guest[lane]), (this.guest[lane] = c), (this.guestOf[c] = lane);
  }

  // ---- the way ahead
  private draw(c: number, run: number, k: number, slot = -1) {
    const { moveAt, moves } = this.web, a = moveAt[run], b = moveAt[run + 1], on = this.routes[this.type[c]];
    // (a truck where there is no way for it from there: like the others it has to go on, back to its streets if it can)
    const only = on !== null && this.wide(on, a, b, slot), can = (m: number) => (only ? this.wide(on!, m, m + 1, slot) : slot < 0 || moves.way[m * SLOTS + slot] >= 0);
    const weight = (m: number) => {
      if (on === null || only) return moves.weight[m];
      const f = 1 + this.astray[this.type[c]]![moves.to[m]];
      return moves.weight[m] / (f * f * f * f);
    };
    let sum = 0;
    for (let m = a; m < b; m++) if (can(m)) sum += weight(m);
    if (!sum) return -1;
    let d = roll(this.seed ^ 0x1f123bb5, c, k) * sum, best = -1;
    for (let m = a; m < b; m++) if (can(m)) {
      best = m;
      if ((d -= weight(m)) < 0) break;
    }
    return best;
  }
  /** Which of a move's ways a vehicle takes: any there is, a big one those that are wide enough, if there are such. */
  private ways(on: Uint8Array | null, m: number) {
    return on && m >= 0 && this.wide(on, m, m + 1) ? (w: number) => w >= 0 && on[w] === 1 : THERE;
  }
  /** Whether one of the moves a … b has a way a big one can take (from a certain lane). */
  private wide(on: Uint8Array, a: number, b: number, slot = -1) {
    const { way } = this.web.moves;
    for (let m = a; m < b; m++) for (let k = slot < 0 ? 0 : slot; k < (slot < 0 ? SLOTS : slot + 1); k++) if (way[m * SLOTS + k] >= 0 && on[way[m * SLOTS + k]]) return true;
    return false;
  }
  /** Fills its list of moves up. */
  private extend(c: number, from = 0) {
    const { plan, turned, web } = this, k0 = turned[c], e = this.el[c];
    let run = web.runOf[e >= web.lanes ? web.to[e] : e];
    for (let k = 0; k < KNOWN; k++) {
      const i = c * PLAN + ((k0 + k) % PLAN);
      if (k >= from && run >= 0) plan[i] = this.draw(c, run, k0 + k);
      if (run < 0) plan[i] = -1;
      run = plan[i] < 0 ? -1 : web.moves.to[plan[i]];
    }
  }
  /** It cannot make its next move from where it is: another one, from this lane (or the one its way leads to). */
  private replan(c: number) {
    const { web } = this, at = this.el[c], e = at < web.lanes ? at : web.to[at], m = this.draw(c, web.runOf[e], this.turned[c] * 64 + (this.t & 63), web.slotOf[e]);
    if (m < 0) return;
    this.plan[c * PLAN + (this.turned[c] % PLAN)] = m;
    this.extend(c, 1);
  }

  /** m/s it goes round the bend of a way with: with a truck's load, or people who stand, less than a car */
  private round(c: number, way: number) {
    const v = this.web.speed[way];
    return this.pull[c] < 1 && v <= TURNS ? 0.8 * v : v;
  }

  // ---- one second
  private lights() {
    const { controllers, lamp, till, since, t } = this;
    for (let i = 1; i < controllers.length; i++) {
      const c = controllers[i], first = c.cycle * c.split, at = (((t + c.offset) % c.cycle) + c.cycle) % c.cycle;
      for (let p = 0; p < 2; p++) {
        const h = p ? at - first : at, long = p ? c.cycle - first : first, green = long - YELLOW - ALL_RED, red = green + YELLOW, k = 2 * i + p;
        since[k] = h < 0 || h >= long ? 1e9 : h;
        if (h < 0 || h >= long || h >= red) (lamp[k] = 2), (till[k] = 0);
        else (lamp[k] = h + 1 < green ? 0 : 1), (till[k] = red - h);
      }
    }
    const { crossings: rails, bars } = this;
    if (rails) for (let i = 0; i < bars.length; i++) bars[i] = rails.shut(i, t) ? 2 : rails.soon(i, t, HURRY) ? 1 : 0;
  }
  /** Whether a way leads over a level crossing that is shut (or will be in a moment: `least` 1). */
  private barred(w: number, least = 2) {
    const r = this.web.rails[w];
    return r > 0 && this.bars[r - 1] >= least;
  }
  /** Whether people crowd over the street a way turns into: they have set out with it. (`d` m before them, at `v` m/s: where another signal's people set out just before a vehicle, it goes by; they need their time to its lane.) */
  private walked(w: number, d: number, v: number) {
    const { over, light } = this.web;
    return this.crowd[w] > 0 && this.since[over[w]] < this.crowd[w] && (over[w] === light[w] || v * v <= 2 * YIELD * d);
  }
  /** Whether a vehicle `d` m before a stop line has to halt for its light. */
  private stops(k: number, d: number, v: number) {
    const l = this.lamp[k];
    if (l === 0) return false;
    return l === 2 || v * v <= 2 * YIELD * d || d > v * (this.till[k] - 0.1);
  }
  /** Where each has to halt, and who comes near which junction. */
  private look() {
    const { web, n, el, s, v, plan, turned, granted, halt, halted, near, nearAt, t } = this, { length, lanes, holdAt, holds, moves, slotOf, to, crossAt, ahead } = web;
    let k = 0;
    for (let c = 0; c < n; c++) {
      let e = el[c];
      halt[c] = 1e9;
      if (e < 0) continue;
      const vc = v[c], H = Math.max(24, 8 * vc);
      let base = -s[c], at = turned[c];
      // (as far as it was granted its way in any case)
      walk: while (base < H || at - turned[c] < granted[c]) {
        if (e < lanes) {
          for (let i = holdAt[e]; i < holdAt[e + 1]; i++) {
            const d = base + holds.at[i];
            if (d <= 0.001) continue;
            const what = holds.kind[i], line = what === HOLD.signal || what === KEEP;
            if (line ? (what !== KEEP && this.stops(holds.light[i], d, vc)) || this.filled(c, e, i, d) : !halted[c] || base > 0 || (what === RAILS && this.bars[holds.light[i]] === 2 && vc * vc <= 2 * YIELD * d)) {
              halt[c] = d;
              // what it was granted beyond is given back
              if (granted[c] > at - turned[c]) this.back(c, at - turned[c]);
              break walk;
            }
          }
          base += length[e];
          if (base >= H && at - turned[c] >= granted[c]) break;
          const m = plan[c * PLAN + (at++ % PLAN)];
          if (m < 0 || at - turned[c] > KNOWN) break;
          e = moves.way[m * SLOTS + slotOf[e]];
          if (e < 0) break;
          if (this.barred(e)) {
            // a crossing right behind a junction, whose stop line is that junction's
            const d = base - ahead[e];
            if (d > 0.001 && vc * vc <= 2 * YIELD * d) {
              halt[c] = d;
              if (granted[c] > at - 1 - turned[c]) this.back(c, at - 1 - turned[c]);
              break;
            }
          }
          if (crossAt[e + 1] > crossAt[e]) {
            if (nearAt[e] !== t) (nearAt[e] = t), (near[e] = -1);
            if (k === this.nearCar.length) this.wider();
            (this.nearCar[k] = c), (this.nearD[k] = base), (this.nearNext[k] = near[e]), (near[e] = k++);
          }
        } else (base += length[e]), (e = to[e]);
      }
    }
  }
  /** Whether the light one comes to next on a lane (behind it on the way of `next`, a move from there) is not green. */
  private red(lane: number, next = -1): boolean {
    const { holdAt, holds, length, moves, slotOf, to } = this.web;
    for (let i = holdAt[lane]; i < holdAt[lane + 1]; i++) if (holds.kind[i] !== KEEP) return holds.kind[i] === RAILS ? this.bars[holds.light[i]] === 2 : holds.kind[i] === HOLD.signal && this.lamp[holds.light[i]] !== 0;
    const w = next < 0 || length[lane] > 40 ? -1 : moves.way[next * SLOTS + slotOf[lane]];
    return w >= 0 && this.red(to[w]);
  }
  /**
   * Whether there is no place on a lane for one more of `long` m. Where those on it stand, or will have to, the
   * crosswalk at its beginning is left free as well (as far as one can stand behind it); `soft`: only then is asked.
   */
  private full(lane: number, long: number, soft: boolean, next: number) {
    const { last, v, load, holds, web } = this, q = last[lane], room = holds[lane] - load[lane] - long - 0.5;
    if ((q >= 0 && v[q] < 3) || this.red(lane, next)) return room < Math.max(0, Math.min(web.stripes[lane], holds[lane] - long - 0.6));
    return !soft && room < 0;
  }
  /** Whether those ahead of it on its lane leave no place behind the crosswalk of a stop line in the lane's middle, `d` m ahead of it. */
  private filled(c: number, e: number, i: number, d: number) {
    const { web, el, s, v, len, fore, last, lamp } = this, { holds, holdAt } = web, at = holds.at[i], end = i + 1 < holdAt[e + 1] ? holds.at[i + 1] : web.length[e];
    if (end - at < STRIPES + 1 || v[c] * v[c] > 2 * YIELD * d) return false;
    let calm = i + 1 < holdAt[e + 1] && holds.kind[i + 1] === HOLD.signal && lamp[holds.light[i + 1]] !== 0, near = true, taken = STRIPES + len[c] + LINE;
    for (let q = el[c] === e ? fore[c] : last[e]; q >= 0 && s[q] - len[q] < end; q = fore[q]) {
      if (near && s[q] > at) (near = false), (calm ||= v[q] < 3);
      taken += len[q] + SPACE;
    }
    return calm && taken > end - at && taken > STRIPES + len[c] + LINE;
  }
  private wider() {
    const m = this.nearCar.length * 2, i = (a: Int32Array) => {
      const b = new Int32Array(m);
      b.set(a);
      return b;
    }, d = new Float64Array(m);
    d.set(this.nearD);
    (this.nearCar = i(this.nearCar)), (this.nearNext = i(this.nearNext)), (this.nearD = d);
  }

  /** The speed at the end of a second from which one can still stop behind something `g` m ahead that goes at `u`. */
  private static safe(g: number, v: number, u: number, b: number) {
    const q = b * b + b * (2 * g - v) + u * u;
    return q <= b * b ? 0 : Math.sqrt(q) - b;
  }

  /** s for `x` m from a speed `v` on, with `a` m/s² up to `top`. */
  private static takes(x: number, v: number, top: number, a: number) {
    if (x <= 0) return 0;
    if (v >= top) return x / top;
    const up = (top * top - v * v) / (2 * a);
    return up >= x ? (Math.sqrt(v * v + 2 * a * x) - v) / a : (top - v) / a + (x - up) / top;
  }

  private choose() {
    const { web, n, el, s, v, len, temper, pull, fore, last, plan, turned, granted, clear, halt, held, next, guest, guestNext, guestOf, halted, still, walkers } = this;
    const { length, speed, lanes, moves, slotOf, from, to, lead: curve, ahead, wait, zebra, forkAt, fork, crossAt, callAt } = web, safe = Timetable.safe;
    for (let c = 0; c < n; c++) {
      let e = el[c];
      if (e < 0) continue;
      const vc = v[c], sc = s[c], own = temper[c], V = e < lanes ? speed[e] * (0.88 + 0.26 * own) : sc < curve[e] ? Math.max(speed[e], speed[from[e]] * (0.88 + 0.26 * own)) : this.round(c, e);
      let u: number, why = 0;
      // the speed it would like: quick from rest, slower and slower towards its own
      if (vc >= V) u = Math.max(V, vc - 2);
      else {
        const q = vc / V;
        u = Math.min(V, vc + 2.5 * (1.5 + 0.7 * own) * (1 - q) * Math.sqrt(0.025 + q) * pull[c]);
      }
      const stand = GAP + 0.9 * own, H = 8 + 2.2 * vc + (vc * vc) / 4;
      // the one ahead on the same lane or way, and whoever is still half in this lane
      const a = fore[c];
      let lead = false, who = a;
      if (a >= 0) (lead = true), (u = Math.min(u, safe(s[a] - len[a] - sc - stand, vc, v[a], BRAKE)));
      if (e < lanes) for (let g = guest[e]; g >= 0; g = guestNext[g]) if (g !== c && s[g] > sc && el[g] < lanes && web.runOf[el[g]] === web.runOf[e]) u = Math.min(u, safe(s[g] - len[g] - sc - stand, vc, v[g], BRAKE));
      // (it is itself still half in the lane it leaves: the one ahead there)
      if (guestOf[c] >= 0 && e < lanes && web.runOf[guestOf[c]] === web.runOf[e]) {
        let q = last[guestOf[c]];
        while (q >= 0 && s[q] <= sc) q = fore[q];
        if (q >= 0) u = Math.min(u, safe(s[q] - len[q] - sc - 1.2, vc, v[q], BRAKE));
      }
      // a light or a stop line
      if (halt[c] < H + 10) {
        const w = safe(halt[c] - LINE - own, vc, 0, BRAKE);
        if (w < u) (u = w), (why = 1);
      }
      if (e < lanes && callAt[e + 1] > callAt[e] && this.calls[this.type[c]]) {
        const x = this.call(c, e);
        if (x < u) (u = x), (why = 1);
      }
      // (who turns stands before the stripes until the people are over; they may begin on the lane he comes to)
      if (walkers) {
        const w = e >= lanes ? e : sc < REACH && this.trail[c] ? this.trailEl[c * TRAIL + ((this.trail[c] - 1) % TRAIL)] : -1, before = w < lanes ? -1 : zebra[w] - sc - (e < lanes ? length[w] : 0), d = w < lanes || !this.walked(w, before - TOES, vc) ? -1 : before;
        if (d > 0) {
          const x = safe(d - TOES, vc, 0, BRAKE);
          if (x < u) (u = x), (why = 1);
        }
      }
      // along the way ahead
      let base = -sc, k = 0, at = turned[c];
      if (e >= lanes) {
        if (sc < curve[e]) u = Math.min(u, safe(curve[e] - sc, vc, this.round(c, e), 1.9));
        if (!clear[c] && wait[e] >= 0) {
          // it waits in the middle of the junction
          if ((a < 0 || clear[a]) && !this.walked(e, zebra[e] - sc - TOES, vc) && this.free(c, e, base, 0)) (clear[c] = 1), (this.load[to[e]] += len[c] + SPACE);
          else {
            const w = safe(wait[e] - sc, vc, 0, BRAKE);
            if (w <= u) (u = w), (why = 2);
            (next[c] = u < 0.05 && vc < 0.3 ? 0 : u), (held[c] = why);
            continue;
          }
        }
        if (!lead) {
          // others that left the same lane by another way
          for (let i = forkAt[e]; i < forkAt[e + 1]; i++) if (fork.until[i] > sc) u = Math.min(u, this.beside(c, fork.way[i], fork.until[i], base, stand));
        }
        // whoever has come into its way from the side
        if (crossAt[e + 1] > crossAt[e]) u = Math.min(u, this.blocked(c, e, base));
      }
      while (base < H) {
        const end = base + length[e];
        // The nose of a bus can be beyond the braking horizon but its
        // tail can still be here. Include a short joint before that tail.
        if (!lead) {
          const q = this.gone[e];
          if (q >= 0 && q !== c && el[q] >= 0) {
            const tail = this.odo[q] - this.goneOdo[e] - len[q];
            if (tail < length[e]) (who = q), (u = Math.min(u, safe(base + tail - stand, vc, v[q], BRAKE)));
          }
        }
        // (a lane's stop line may lie well before its end)
        if ((e < lanes ? base + this.holds[e] : end) > H) break;
        if (e < lanes) {
          const m = plan[c * PLAN + (at++ % PLAN)], w = m < 0 ? -1 : moves.way[m * SLOTS + slotOf[e]];
          // whoever has just left this lane may still stand half in it
          let leads = false;
          if (w >= 0 && !lead) {
            for (let i = forkAt[w]; i < forkAt[w + 1]; i++) u = Math.min(u, this.beside(c, fork.way[i], fork.until[i], end, stand));
            if ((leads = this.follow(c, w, end, stand))) u = Math.min(u, this.got);
          }
          if (halt[c] < end || m < 0) break;
          if (w < 0) {
            // not from this lane
            u = Math.min(u, safe(base + this.holds[e] - LINE - own, vc, 0, BRAKE));
            break;
          }
          if (k >= granted[c]) {
            const inside = wait[w] >= 0, line = end - (inside ? 0 : ahead[w]);
            // (behind one who is not granted his way there is nothing to ask for)
            const ask = base > 0 || k > 0 || !this.behind(c, e);
            if (!inside) {
              if (ask && this.free(c, w, end, k)) k = Math.max(k, granted[c] - 1);
              else {
                const x = safe((line > 0 ? line - LINE - own * 0.6 : end - 0.4), vc, 0, BRAKE);
                if (x < u) (u = x), (why = 2);
                break;
              }
            } else {
              if (ask && !this.walked(w, end + zebra[w] - TOES, vc) && this.free(c, w, end, k)) k = Math.max(k, granted[c] - 1);
              else {
                // into the junction as far as the place where it waits, if that is empty
                const in_ = ask && this.middle(c, w), first = end - ahead[w], x = safe(in_ ? end + wait[w] : first > 0 ? first - LINE - own * 0.6 : end - 0.4, vc, 0, BRAKE);
                if (x < u) (u = x), (why = 2);
                break;
              }
            }
          }
          k++;
          u = Math.min(u, safe(end + curve[w], vc, this.round(c, w), 1.9));
          if (this.walked(w, end + zebra[w] - TOES, vc)) {
            const x = safe(end + zebra[w] - TOES, vc, 0, BRAKE);
            if (x < u) (u = x), (why = 1);
          }
          lead ||= leads;
          if (crossAt[w + 1] > crossAt[w]) u = Math.min(u, this.blocked(c, w, end));
          (base = end), (e = w);
        } else {
          const l = to[e];
          if (!lead) {
            const q = last[l];
            if (q >= 0) (lead = true), (who = q), (u = Math.min(u, safe(end + s[q] - len[q] - stand, vc, v[q], BRAKE)));
            for (let g = guest[l]; g >= 0; g = guestNext[g]) if (g !== c && web.runOf[el[g]] === web.runOf[l]) u = Math.min(u, safe(end + s[g] - len[g] - stand, vc, v[g], BRAKE));
          }
          u = Math.min(u, safe(end, vc, speed[l], 1.9));
          (base = end), (e = l);
        }
      }
      if (u < 0.05 && vc < 0.3) u = 0;
      // (a queue before a light waits for that light)
      if (!why && who >= 0 && u < 0.2 && v[who] < 0.3 && held[who] === 1) why = 1;
      (next[c] = u), (held[c] = why);
      // it has stood at the stop line
      if (!halted[c] && halt[c] < LINE + own + 1.2 && vc < 0.4) halted[c] = 1;
      if (vc < 0.2 && u < 0.2) {
        if (why !== 1) still[c]++;
      } else still[c] = 0;
    }
  }

  /** How fast a bus may be for the next stop beside its lane: it halts there, its doors open for a while, and it goes on. */
  private call(c: number, e: number) {
    const { web, s, v, called, boards } = this;
    for (let i = web.callAt[e]; i < web.callAt[e + 1]; i++) {
      const d = web.calls[i] - s[c], vc = v[c];
      if (d < -0.6 || called[c] === i) continue;
      // (nobody waits there whom it would have to brake hard for)
      if (vc * vc > 2 * HARD * Math.max(0.1, d)) (called[c] = i), (boards[c] = 0);
      else if (d < 1.5 && vc < 0.2 && ++boards[c] > this.calls[this.type[c]] + MORE * roll(this.seed ^ 0x3b5, c, i)) (called[c] = i), (boards[c] = 0);
      else return Timetable.safe(d, vc, 0, SOFT);
    }
    return 1e9;
  }
  /** Whether a bus comes to a stop beside the lane at the kerb while it can still get over there. */
  private due(c: number, lane: number, rest: number) {
    const { callAt, calls } = this.web, s = this.s[c];
    for (let i = callAt[lane]; i < callAt[lane + 1]; i++) if (calls[i] > s + 40 && calls[i] < s + rest) return true;
    return false;
  }
  /** Whether somebody ahead of it on its lane waits there without leave to go on. */
  private behind(c: number, e: number) {
    const { fore, granted, guest, guestNext, s, el } = this, a = fore[c];
    if (a >= 0 && !granted[a]) return true;
    for (let g = guest[e]; g >= 0; g = guestNext[g]) if (g !== c && !granted[g] && s[g] > s[c] && el[g] < this.web.lanes) return true;
    return false;
  }
  /** Whether it may drive in as far as the place where those wait who turn right. */
  private middle(c: number, w: number) {
    const { web, last, fore, s, len, clear, gone, goneOdo, odo, el } = this, { cross, crossAt, wait } = web;
    const { near, nearAt, nearCar, nearNext, granted, t } = this;
    let k = 0;
    for (let q = last[w]; q >= 0; q = fore[q]) if (!clear[q] && ++k > 1) return false;
    // (nobody of the other phase is left there)
    for (let i = crossAt[w]; i < crossAt[w + 1]; i++) if (cross.give[i] === GIVE.inside && cross.a[i] < wait[w] + 0.5) {
      const f = cross.way[i], g = gone[f];
      for (let q = last[f]; q >= 0; q = fore[q]) if (s[q] - len[q] < cross.fb[i]) return false;
      if (g >= 0 && g !== c && el[g] >= 0 && odo[g] - goneOdo[f] - len[g] < cross.fb[i]) return false;
      if (nearAt[f] === t) for (let j = near[f]; j >= 0; j = nearNext[j]) if (granted[nearCar[j]] && this.has(nearCar[j], f)) return false;
    }
    return true;
  }
  private got = 0;
  private readonly chain = new Int32Array(8);
  /** The last one on a way that begins `d` m ahead. */
  private follow(c: number, w: number, d: number, stand: number) {
    const q = this.last[w];
    if (q < 0) return false;
    this.got = Timetable.safe(d + this.s[q] - this.len[q] - stand, this.v[c], this.v[q], BRAKE);
    return true;
  }
  /** How fast it may be for those on another way that has the same beginning (up to `until`). */
  private beside(c: number, f: number, until: number, d: number, stand: number) {
    const { last, s, len, v, gone, goneOdo, odo, el, fore } = this;
    let u = 1e9;
    for (let q = last[f]; q >= 0; q = fore[q]) {
      const tail = s[q] - len[q];
      if (q !== c && tail < until && d + s[q] > 0) u = Math.min(u, Timetable.safe(d + tail - stand, v[c], v[q], BRAKE));
      break;
    }
    const g = gone[f];
    if (g >= 0 && g !== c && el[g] >= 0) {
      const tail = odo[g] - goneOdo[f] - len[g];
      if (tail < until) u = Math.min(u, Timetable.safe(d + tail - stand, v[c], v[g], BRAKE));
    }
    return u;
  }
  /**
   * How fast it may be for those who are across its way (its beginning is `d` m ahead) already, and for those who were
   * granted one across it and will be there first: grants reckon with time, and time is lost on the way.
   */
  private blocked(c: number, w: number, d: number) {
    const { web, last, fore, s, len, v, clear, granted, gone, goneOdo, odo, el, near, nearAt, nearNext, nearCar, nearD, t } = this, { crossAt, cross } = web, vc = v[c];
    let u = 1e9;
    for (let k = crossAt[w]; k < crossAt[w + 1]; k++) {
      const a = d + cross.a[k];
      // (it is in there itself, or through)
      if (a < -0.5) continue;
      const f = cross.way[k], fa = cross.fa[k], fb = cross.fb[k];
      for (let q = last[f]; q >= 0; q = fore[q]) {
        if (s[q] > fa) {
          if (s[q] - len[q] < fb) u = Math.min(u, Timetable.safe(a - 0.8, vc, 0, BRAKE));
          break;
        }
        if (clear[q]) u = Math.min(u, this.yields(c, a, q, fa - s[q], cross.joins[k]));
      }
      const g = gone[f];
      if (g >= 0 && el[g] >= 0 && odo[g] - goneOdo[f] - len[g] < fb - 0.3 && !cross.joins[k]) u = Math.min(u, Timetable.safe(a - 0.8, vc, 0, BRAKE));
      if (nearAt[f] === t) for (let i = near[f]; i >= 0; i = nearNext[i]) {
        const q = nearCar[i];
        if (granted[q] && this.has(q, f)) u = Math.min(u, this.yields(c, a, q, nearD[i] + fa, cross.joins[k]));
      }
    }
    return u;
  }
  /** How fast it may be, `a` m before the place where its way meets that of another who is `b` m before it. */
  private yields(c: number, a: number, q: number, b: number, joins: number) {
    const { v, len } = this;
    // into one lane: the nearer one is the one ahead
    if (joins) return b < a || (b === a && q < c) ? Timetable.safe(a - b - len[q] - GAP, v[c], v[q], BRAKE) : 1e9;
    const x = a * Math.max(2, v[q]), y = b * Math.max(2, v[c]);
    return y < x || (x === y && q < c) ? Timetable.safe(a - 0.8, v[c], 0, BRAKE) : 1e9;
  }
  /**
   * Whether a way (its beginning `d` m ahead, the `k`th to come) is free for a vehicle, all the way to where it can
   * stand again. If it is, it is granted.
   */
  private free(c: number, w: number, d: number, k: number): boolean {
    const { web, plan, turned, granted, len, load, last, clear, s, chain } = this, { crossAt, to, length, moves, slotOf, holdAt, holds, forkAt, fork, outlet, runOf, light, rails } = web;
    const onIt = this.el[c] === w, room = len[c] + SPACE, tired = this.still[c] >= 25 + (c & 15);
    // (over rails: nobody goes onto them who cannot stand behind them with all his length, however long he has waited)
    let m = 0, at = k + (onIt ? 0 : 1), over = false;
    for (;;) {
      const l = to[w], busy = crossAt[w + 1] > crossAt[w], short = this.holds[l] < len[c] + 0.5;
      if (rails[w]) {
        if (this.barred(w, 1)) return false;
        over = true;
      }
      // (where nothing crosses, over a crosswalk with its light: only behind those who stand)
      if ((busy || m || light[w] || over) && !short && this.full(l, len[c], !busy && !m && !over, plan[c * PLAN + ((turned[c] + at) % PLAN)])) return false;
      if (busy) {
        if (!onIt || m) {
          // (not behind one who waits in the middle)
          let q = last[w];
          if (q >= 0 && !clear[q]) return false;
          for (let i = forkAt[w]; i < forkAt[w + 1]; i++) if ((q = last[fork.way[i]]) >= 0 && !clear[q] && s[q] - len[q] < fork.until[i]) return false;
        }
        if (!this.apart(c, w, d)) return false;
      }
      chain[m++] = l;
      // nobody can stand on that lane: the next way has to be free as well (after a long wait it goes in all the same)
      if (over && short && m > 3) return false;
      if (!short || (!over && (!(busy || m > 1) || tired || m > 3)) || outlet[runOf[l]]) break;
      const next = plan[c * PLAN + ((turned[c] + at++) % PLAN)], w2 = next < 0 ? -1 : moves.way[next * SLOTS + slotOf[l]];
      if (w2 < 0) {
        if (over) return false;
        break;
      }
      for (let i = holdAt[l]; i < holdAt[l + 1]; i++) if (holds.kind[i] === HOLD.signal && this.lamp[holds.light[i]] === 2) return false;
      (d += length[w] + length[l]), (w = w2);
    }
    this.still[c] = 0;
    for (let i = onIt ? 1 : 0; i < m; i++) load[chain[i]] += room;
    granted[c] = Math.max(granted[c], k + m - (onIt ? 1 : 0));
    return true;
  }
  /** Whether nobody is, or will be, where a way (its beginning `d` m ahead) crosses others while a vehicle is on it. */
  private apart(c: number, w: number, d: number) {
    const { web, last, fore, s, len, v, clear, gone, goneOdo, odo, el, near, nearAt, nearNext, nearCar, nearD, granted, halt, held, t, still } = this, { crossAt, cross, speed, length, wait } = web;
    const vc = v[c], top = Math.max(2.5, this.round(c, w)), long = len[c], patient = still[c] < 20;
    for (let k = crossAt[w]; k < crossAt[w + 1]; k++) {
      const f = cross.way[k], fa = cross.fa[k], fb = cross.fb[k], b = d + cross.b[k] + long;
      // (it is through there already)
      if (b <= 0) continue;
      // on the other way now
      for (let q = last[f]; q >= 0; q = fore[q]) {
        if (s[q] - len[q] >= fb + 0.3) break;
        if (s[q] > fa - 0.3 || clear[q] || cross.give[k] === GIVE.always || wait[f] > fa - 0.3) return false;
      }
      const g = gone[f];
      if (g >= 0 && g !== c && el[g] >= 0 && odo[g] - goneOdo[f] - len[g] < fb + (cross.joins[k] ? 0 : 0.3) && odo[g] - goneOdo[f] < length[f] + 40) return false;
      // coming towards it
      if (nearAt[f] !== t) continue;
      const joins = cross.joins[k] === 1, calm = d > 2 + (vc * vc) / 5, long_ = this.kin(w, f) ? 2 : 15;
      let mine = -1, until = 1e9;
      for (let i = near[f]; i >= 0; i = nearNext[i]) {
        const q = nearCar[i];
        if (halt[q] < nearD[i] || (v[q] < 0.8 && held[q] === 2 && patient) || (this.lets[q] === w && this.letsAt[q] >= t - 1)) until = Math.min(until, nearD[i]);
      }
      for (let i = near[f]; i >= 0; i = nearNext[i]) {
        const q = nearCar[i], dq = nearD[i];
        if (q === c || halt[q] < dq) continue;
        const sure = granted[q] > 0 && this.has(q, f);
        if (!sure) {
          // where two streams become one, one after the other
          if (joins && dq < 4 && still[q] >= long_ && still[q] > still[c] && calm && cross.give[k] !== GIVE.always) {
            (this.lets[c] = f), (this.letsAt[c] = t);
            return false;
          }
          // (one who is held up himself does not count, nor those behind him)
          if (cross.give[k] !== GIVE.always || dq >= until || (!patient && v[q] < 2) || (v[q] < 0.8 && fore[q] >= 0 && !granted[fore[q]])) continue;
        }
        // (when it is through and out of the way; and when the other can be there)
        if (mine < 0) mine = Timetable.takes(b, vc, top, 1.7 * this.pull[c]);
        if (Timetable.takes(dq + fa, v[q], Math.max(3, v[q], speed[f]), 2.2) < mine + (sure ? 1 : 0.8)) return false;
      }
    }
    return true;
  }
  /** Two ways out of the same street, or out of streets of one rank. */
  private kin(w: number, f: number) {
    const { runs, runOf, from } = this.web, a = runs[runOf[from[w]]], b = runs[runOf[from[f]]];
    return a === b || (a.cls === b.cls && a.rule === b.rule);
  }
  /** Whether a way is among those granted to a vehicle. */
  private has(q: number, f: number) {
    const { web, plan, turned, granted } = this, { lanes, moves, slotOf, to } = web;
    let e = this.el[q];
    if (e >= lanes) e = to[e];
    for (let k = 0; k < granted[q]; k++) {
      const m = plan[q * PLAN + ((turned[q] + k) % PLAN)];
      if (m < 0) return false;
      const w = moves.way[m * SLOTS + slotOf[e]];
      if (w === f) return true;
      if (w < 0) return false;
      e = to[w];
    }
    return false;
  }

  private go() {
    const { web, n, el, s, v, next, odo, len, granted, clear, halted, turned, plan, load, gone, goneOdo, still, guestOf, shiftAt, shiftLen, shiftBy } = this;
    const { length, lanes, moves, slotOf, to, runOf, aside, holdAt, holds } = web;
    for (let c = 0; c < n; c++) {
      let e = el[c];
      if (e < 0) {
        this.arrive(c);
        continue;
      }
      const d = (v[c] + next[c]) / 2;
      let q = s[c] + d;
      v[c] = next[c];
      odo[c] += d;
      if (guestOf[c] >= 0 && odo[c] > shiftAt[c] + 0.65 * shiftLen[c]) this.away(c);
      if (halted[c] && e < lanes) for (let i = holdAt[e]; i < holdAt[e + 1]; i++) if (holds.kind[i] !== HOLD.signal && holds.at[i] > s[c] && holds.at[i] <= q) halted[c] = 0;
      while (q >= length[e]) {
        q -= length[e];
        const from = e, begun = odo[c] - q - length[e];
        if (e < lanes) {
          const m = plan[c * PLAN + (turned[c] % PLAN)], w = m < 0 ? -1 : moves.way[m * SLOTS + slotOf[e]];
          if (w < 0) {
            // out of the map
            this.vanish(c);
            break;
          }
          this.leave(c), this.away(c);
          (gone[e] = c), (goneOdo[e] = begun);
          load[from] -= len[c] + SPACE;
          this.enter(c, (e = w), q);
          turned[c]++;
          halted[c] = 0;
          this.extend(c);
          clear[c] = granted[c] > 0 ? 1 : 0;
          if (granted[c]) granted[c]--;
          // no time to change lanes on the one it comes into
          const l = to[e], r = runOf[l], m2 = plan[c * PLAN + (turned[c] % PLAN)], on = this.routes[this.type[c]];
          if (m2 >= 0 && (web.runs[r].lanes < 2 || this.holds[l] < (on ? OVER : 2 * SOLID)) && !this.ways(on, m2)(moves.way[m2 * SLOTS + slotOf[l]]) && (moves.way[m2 * SLOTS + slotOf[l]] < 0 || this.wide(on!, web.moveAt[r], web.moveAt[r + 1], slotOf[l]))) this.replan(c);
        } else {
          const l = to[e];
          this.leave(c);
          (gone[e] = c), (goneOdo[e] = begun);
          if (!clear[c]) load[l] += len[c] + SPACE;
          clear[c] = 0;
          this.enter(c, (e = l), q);
          const off = aside[from];
          if (Math.abs(off) > 0.05 && odo[c] - q > shiftAt[c] + shiftLen[c]) {
            (shiftAt[c] = odo[c] - q), (shiftBy[c] = off), (shiftLen[c] = Math.min(45, Math.max(9 + 3 * Math.abs(off), 3.2 * v[c])));
            // still half in the lane beside
            const r = web.runs[runOf[l]], k = slotOf[l] + (off > 0 ? 1 : -1);
            if (Math.abs(off) > 1.2 && k >= 0 && k < r.lanes) this.visit(c, r.first + k);
          }
        }
      }
      if (el[c] >= 0) s[c] = q;
      // stuck for good: it is taken out and comes in again elsewhere
      if (el[c] >= 0 && still[c] > 0) {
        if (granted[c] && el[c] < lanes && still[c] > 10) this.back(c);
        else if (still[c] === 45 + (c & 31) && el[c] < lanes) this.replan(c);
        else if (still[c] > (el[c] < lanes ? 200 : 90)) this.taken++, this.vanish(c);
      }
    }
  }
  /** What it was granted is given back, but for the first `keep` ways. */
  private back(c: number, keep = 0) {
    const { web, granted, load, len, plan, turned } = this, { lanes, moves, slotOf, to } = web, room = len[c] + SPACE;
    let e = this.el[c];
    if (e >= lanes) e = to[e];
    for (let k = 0; k < granted[c]; k++) {
      const m = plan[c * PLAN + ((turned[c] + k) % PLAN)], w = m < 0 ? -1 : moves.way[m * SLOTS + slotOf[e]];
      if (w < 0) break;
      e = to[w];
      if (k >= keep) load[e] -= room;
    }
    granted[c] = keep;
  }
  private vanish(c: number) {
    const { web, clear, load, len } = this, e = this.el[c], room = len[c] + SPACE;
    if (e < web.lanes) load[e] -= room;
    else if (clear[c]) load[web.to[e]] -= room;
    this.back(c), this.away(c), this.leave(c);
    (this.el[c] = -1), (clear[c] = this.halted[c] = this.still[c] = this.held[c] = 0), (this.v[c] = this.next[c] = 0), (this.shiftAt[c] = -1e6);
    this.wake[c] = this.t + 2 + Math.floor(20 * roll(this.seed, c, this.t));
  }
  /** Comes in at one of the map's ends. */
  private arrive(c: number) {
    if (this.t < this.wake[c]) return;
    const { web, seed, t, last, s, len, v } = this, k = this.system[c], list = web.inlets[k], sum = this.inletSum[k];
    this.wake[c] = t + 3;
    if (!list.length) return;
    const d = roll(seed ^ 0x3c6ef372, c, t) * sum[sum.length - 1];
    let i = 0;
    while (i < sum.length - 1 && sum[i] <= d) i++;
    const r = web.runs[list[i]], lane = r.first + Math.floor(roll(seed ^ 0x3c6ef372, c, t + 1e6) * r.lanes), q = last[lane], on = this.routes[this.type[c]];
    if ((on && !on[lane]) || (q >= 0 && s[q] - len[q] < 14) || this.load[lane] + len[c] > this.holds[lane]) return;
    this.load[lane] += len[c] + SPACE;
    (this.odo[c] = Math.ceil(this.odo[c]) + 100), (v[c] = Math.min(web.speed[lane] * 0.8, q >= 0 ? v[q] : 99, Math.sqrt(2 * BRAKE * Math.max(0, this.holds[lane] - 4)))), (this.turned[c] += 1);
    this.enter(c, lane, 0);
    this.extend(c);
  }

  /** Over into the next lane: because its way leads from there, or because it is emptier. */
  private change() {
    const { web, n, el, s, v, len, plan, turned, granted, shiftAt, shiftLen, shiftBy, odo, t, last, fore, guest, guestNext, load, holds: room, seed, halted, ends } = this;
    const { lanes, runOf, slotOf, moves, moveAt, length, holdAt, holds, to } = web, safe = Timetable.safe;
    for (let c = t & 1; c < n; c += 2) {
      const e = el[c];
      if (e < 0 || e >= lanes || granted[c]) continue;
      const m = plan[c * PLAN + (turned[c] % PLAN)];
      if (m < 0) continue;
      // (a truck into the lane from which the turn is wide enough for it, if there is one)
      const slot = slotOf[e], on = this.routes[this.type[c]], can = this.ways(on, m), must = !can(moves.way[m * SLOTS + slot]);
      if (!must && (v[c] < 3 || odo[c] < shiftAt[c] + shiftLen[c])) continue;
      const r = web.runs[runOf[e]], stuck = must && (moves.way[m * SLOTS + slot] < 0 || this.wide(on!, moveAt[r.id], moveAt[r.id + 1], slot));
      if (r.lanes < 2) {
        if (stuck) this.replan(c);
        continue;
      }
      // the next line it cannot cross
      let line = length[e];
      for (let i = holdAt[e]; i < holdAt[e + 1]; i++) if (holds.kind[i] === HOLD.signal && holds.at[i] > s[c]) {
        line = holds.at[i];
        break;
      }
      const rest = line - s[c], vc = v[c];
      // (one that could go from here, but not well: before it asks for its way, `choose`)
      if (must && rest < SOLID + 14 + (moves.way[m * SLOTS + slot] < 0 ? 0 : 2 * vc + (vc * vc) / 4)) {
        if (stuck) this.replan(c);
        continue;
      }
      if (odo[c] < shiftAt[c] + shiftLen[c] || vc < 3 || rest < SOLID + Math.max(14, 2 * vc)) continue;
      let dir = 0;
      if (must) for (let k = 1; k < r.lanes && !dir; k++) dir = slot - k >= 0 && can(moves.way[m * SLOTS + slot - k]) ? -1 : slot + k < r.lanes && can(moves.way[m * SLOTS + slot + k]) ? 1 : 0;
      else {
        // a lane from which the move after the next can be made too
        const m2 = plan[c * PLAN + ((turned[c] + 1) % PLAN)], can2 = this.ways(on, m2), good = (k: number) => {
          const w = k < 0 || k >= r.lanes ? -1 : moves.way[m * SLOTS + k];
          return can(w) && !ends[r.first + k] && (m2 < 0 || can2(moves.way[m2 * SLOTS + slotOf[to[w]]]));
        };
        if (!good(slot)) dir = good(slot - 1) ? -1 : good(slot + 1) ? 1 : 0;
        else if (slot && this.calls[this.type[c]] && good(slot - 1) && this.due(c, r.first, rest)) dir = -1;
        else if (((t >> 1) + c) % 6 === 0 && !this.calls[this.type[c]]) {
          // the queue beside it is shorter
          const gap = (lane: number) => {
            let q = last[lane];
            while (q >= 0 && s[q] <= s[c]) q = fore[q];
            return q < 0 ? Math.min(90, rest) : Math.min(90, s[q] - len[q] - s[c] + 3 * v[q]);
          }, here = fore[c] < 0 ? Math.min(90, rest) : Math.min(90, s[fore[c]] - len[fore[c]] - s[c] + 3 * v[fore[c]]);
          if (here < 45) for (const k of roll(seed, c, t) < 0.5 ? [-1, 1] : [1, -1]) if (!dir && good(slot + k) && gap(e + k) > here + 22) dir = k;
        }
      }
      if (!dir) continue;
      const l = e + dir, over = Math.min(45, Math.max(15, 3.4 * vc)), h = fore[c];
      // (it is out of its lane before it is up with the one ahead there)
      if (h >= 0 && s[h] - len[h] - s[c] + (0.5 * over * v[h]) / vc < 0.75 * over + 1.5) continue;
      // is there a gap?
      let a = last[l], b = -1;
      while (a >= 0 && s[a] < s[c]) (b = a), (a = fore[a]);
      if (a >= 0 && (s[a] - len[a] - s[c] < 3 || safe(s[a] - len[a] - s[c] - GAP, vc, v[a], BRAKE) < vc - 0.4)) continue;
      const tail = s[c] - len[c];
      if (b >= 0 && (tail - s[b] < 3 || safe(tail - s[b] - GAP, v[b], vc, BRAKE) < v[b] - 0.8)) continue;
      // (room for those who are on their way there as well)
      if (load[l] + len[c] + SPACE > room[l]) continue;
      let busy = tail < 1 || (b < 0 && tail < 18 && load[l] > this.on(l));
      for (let g = guest[l]; g >= 0; g = guestNext[g]) if (s[g] > tail - 6 && s[g] - len[g] < s[c] + 6) busy = true;
      if (busy) continue;
      this.leave(c);
      (load[e] -= len[c] + SPACE), (load[l] += len[c] + SPACE);
      this.enter(c, l, s[c]);
      this.visit(c, e);
      (shiftAt[c] = odo[c]), (shiftLen[c] = over), (shiftBy[c] = -dir * this.width(r.id, slot, dir)), (halted[c] = 0);
    }
  }
  /** m taken by those who are on a lane */
  private on(lane: number) {
    let m = 0.01;
    for (let q = this.last[lane]; q >= 0; q = this.fore[q]) m += this.len[q] + SPACE;
    return m;
  }
  private width(run: number, slot: number, dir: number) {
    const r = this.web.runs[run];
    return Math.abs(r.o1[slot + dir] - r.o1[slot]);
  }
}
