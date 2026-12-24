// Who walks where and when, without a history: from every door people step out at times that dice name, one party a slot
// of its time at most; dice lead them along the strips and over the crossings (`ways.ts`) to another door, and from
// their pace, the lights and the places where they stop follows where they are at any second. Nobody has to be walked
// there step by step, and everybody works out the same people.
//
// A region is a sheet of the survey: the doors on it are its own, and nobody of them leaves the ground it knows
// (`ground.ts`: a tile more on every side), so what it says does not depend on what else is known.
//
// What is decided here is worked out with + − × ÷ and Math.sqrt alone (`traffic/timetable.ts` says why).
import type { Sheet } from '../format';
import { ALL_RED, BLINK, WALK_OVER, YELLOW } from '../signals';
import { roll } from '../traffic/timetable';
import { Ground, RIM, SIDE, far, type Streets } from './ground';
import type { Crowd } from './ease';
import { hourly, type Places } from './places';
import { KIND, MODE } from './told';
import { LINK, SORT, Ways, type Link } from './ways';
import { SHEET, TILE } from '../format';

/** s after its slot has begun nobody of a door is under way any more, nor of a place where one stands; how long before its slot such a party is thought of (it has to come there first) */
export const LONGEST = 720, STAYED = 900, EARLY = 100;
/** m: nobody goes farther from the door he came out of */
export const AWAY = 190;
/** m/s²: how somebody starts and stops */
const START = 1.3, STOP = 1.1;
/** m between two points of somebody's way */
const POINT = 0.8;
/** s a party walks on the average (from which follow how many come out of a door), people in it */
const MEAN = 130, HEADS = 1.35;
/** the share of a door's slots at most in which somebody comes */
const FULL = 0.8;
/** the share of a place's people that stand */
const STANDING = 0.1;

/** by LINK: how likely somebody takes one he comes by; how many samples before it and behind it are cut off, so that he turns in time */
const DRAW = [0.33, 0.75, 0.03, 0.07], CUT = [[3, 2], [0, 0], [2, 3], [2, 2]];

/** where people come from and go to */
export interface Door {
  /** its sample, the place (m from the window's corner), the way out of it */
  g: number;
  x: number;
  z: number;
  ux: number;
  uz: number;
  /** m from the door to the strip's line */
  deep: number;
  /** parties a second by night; how much of a station it is */
  rate: number;
  station: number;
  stairs: boolean;
}
/** a place where people stand for a while: at a shop's window, at a station's entrance */
interface Stand {
  g: number;
  /** across (m from the line), what they do there */
  o: number;
  mode: number;
  station: number;
  rate: number;
}
interface Leg {
  /** first sample, how many steps, the way along the ring, the link one leaves by (−1: none) and whether from its h */
  g: number;
  n: number;
  dir: number;
  link: number;
  back: boolean;
}

/** a party's way and time */
export class Party {
  /** the same number for the same party on every machine; its members are id + 0 … 3 */
  id = 0;
  heads = 1;
  kinds: number[] = [];
  v = 1.3;
  /** s of the shared clock */
  start = 0;
  end = 0;
  /** the way: places (m from the window's corner), m from its beginning, how far one can give way to the left and to the right, 1 = in file, the crossing it is on there (link + 1) */
  n = 0;
  x: Float32Array = EMPTY;
  z: Float32Array = EMPTY;
  s: Float32Array = EMPTY;
  left: Float32Array = EMPTY;
  right: Float32Array = EMPTY;
  file: Float32Array = EMPTY;
  on: Int16Array = SHORT;
  /** seven numbers a leg: begins at (s after `start`), at (m), lasts, long, its pace, from rest, to rest */
  legs: number[] = [];
  /** by stop (after leg k): what they do, the way they face (x, z) */
  stops: { mode: number; fx: number; fz: number; circle: boolean }[] = [];
  /** round all of it (m, city): least x and z, most x and z */
  box = [0, 0, 0, 0];
  /** dice of its own for what does not matter to others */
  key = 0;
  /** the door or the place it comes from */
  source = 0;
  constructor(readonly x0: number, readonly z0: number) {}

  /** Where its members are at `t` (s of the shared clock), added to `out`: on their ways, nobody yet gives way to anybody. */
  at(t: number, out: Crowd, cx: number, cz: number, r: number) {
    const { legs, s, n, heads, key, box } = this, T = t - this.start, k7 = legs.length;
    if (T < 0 || t > this.end || box[0] > cx + r || box[2] < cx - r || box[1] > cz + r || box[3] < cz - r) return;
    let k = 0;
    while (k + 7 < k7 && T >= legs[k + 7]) k += 7;
    const t0 = legs[k], d0 = legs[k + 1], lasts = legs[k + 2], D = legs[k + 3], pace = legs[k + 4], rest = legs[k + 5], stop = legs[k + 6], e = T - t0;
    let d = d0 + D, v = 0;
    if (e < lasts) {
      const up = rest ? pace / START : 0, down = stop ? pace / STOP : 0;
      if (e < up) (d = d0 + (START * e * e) / 2), (v = START * e);
      else if (e > lasts - down) (d = d0 + D - (STOP * (lasts - e) * (lasts - e)) / 2), (v = STOP * (lasts - e));
      else (v = pace), (d = d0 + (pace * up) / 2 + pace * (e - up));
    }
    // the place on the way there
    let a = 0, b = n - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (s[m] <= d) a = m;
      else b = m;
    }
    const f = s[b] > s[a] ? Math.min(1, Math.max(0, (d - s[a]) / (s[b] - s[a]))) : 0, x = this.x[a] + (this.x[b] - this.x[a]) * f, z = this.z[a] + (this.z[b] - this.z[a]) * f;
    if ((x + this.x0 - cx) ** 2 + (z + this.z0 - cz) ** 2 > r * r) return;
    // the way it runs, turning evenly from place to place
    const p = Math.max(0, a - 1), q = Math.min(n - 1, b + 1), ux = (this.x[b] - this.x[p]) * (1 - f) + (this.x[q] - this.x[a]) * f, uz = (this.z[b] - this.z[p]) * (1 - f) + (this.z[q] - this.z[a]) * f, m = far(ux, uz) || 1, tx = ux / m, tz = uz / m;
    // how much it stands (0 … 1), and at which stop: a second and a half to gather and to set off again
    let still = 0, i = -1;
    if (stop) (i = k / 7), (still = soft((e - lasts + 1) / 1.5));
    if (rest && e < 0.9) (i = k / 7 - 1), (still = Math.max(still, soft((0.9 - e) / 1.5)));
    if (stop && k + 7 < k7) {
      const go = legs[k + 7] - T;
      if (go < 0.6) still = Math.min(still, soft((go + 0.9) / 1.5));
    }
    const at = i >= 0 ? this.stops[i] : null, file = this.file[a] + (this.file[b] - this.file[a]) * f, left = this.left[a] + (this.left[b] - this.left[a]) * f, right = this.right[a] + (this.right[b] - this.right[a]) * f, there = Math.min(1, (t - this.start) / 0.6, (this.end - t) / 0.6), on = this.on[a] && this.on[a] === this.on[b] ? this.on[a] : 0;
    for (let h = 0; h < heads; h++) {
      // beside each other (the third and fourth behind them), or in file
      const r = roll(key, 0x90, h), r2 = roll(key, 0x91, h), sway = 0.07 * Math.sin(t * (0.7 + 0.5 * r) + 40 * r2);
      let o = 0, l = 0;
      if (heads > 1) (o = (h & 1 ? -0.35 : 0.35) * (heads === 3 && h === 2 ? 0.2 : 1) * (1 - file)), (l = -(h >> 1) * 0.95 + (r - 0.5) * 0.24), (l += (-0.85 * h - l) * file);
      o += sway * (1 - still);
      let X = tx * l + tz * o, Z = tz * l - tx * o, head = 0, fx = tx, fz = tz;
      if (at && still) {
        (fx = at.fx), (fz = at.fz);
        let px = 0, pz = 0;
        if (at.circle) {
          // round a common middle, each turned to it, now and then to one more than to the other
          const w = 6.2832 * (h / heads + roll(key, 0x92, 0)) + (r - 0.5) * 0.3, R = heads === 2 ? 0.46 : 0.6;
          (px = Math.sin(w) * R), (pz = Math.cos(w) * R), (fx = -px / R), (fz = -pz / R);
          head = 0.45 * Math.sin(t * (0.23 + 0.2 * r) + 30 * r2) * (heads > 2 ? 1 : 0.5);
        } else {
          // in a row, all the same way, roughly
          const w = (r - 0.5) * (at.mode === MODE.wait ? 0.5 : 0.8), c = 1 - (w * w) / 2, side = heads > 1 ? (h & 1 ? -0.33 : 0.33) : 0, behind = -(h >> 1) * 0.7;
          (px = fz * side + fx * behind), (pz = -fx * side + fz * behind);
          [fx, fz] = [fx * c + fz * w, fz * c - fx * w];
          head = (at.mode === MODE.wait ? 0.5 : 0.12) * Math.sin(t * (0.19 + 0.17 * r) + 30 * r2);
        }
        (X += (px - X) * still), (Z += (pz - Z) * still);
      } else if (heads > 1 && !file) {
        // (who walks beside somebody looks at him at times)
        const w = Math.sin(t * (0.11 + 0.05 * r) + 50 * r2);
        head = w > 0.4 ? (o > 0 ? -1 : 1) * 0.7 * soft((w - 0.4) / 0.4) : 0;
      }
      out.add(this.id + h, x + X + this.x0, z + Z + this.z0, tx, tz, v, Math.max(0, left - o), Math.max(0, right + o), still, fx, fz, still > 0.5 && at ? at.mode : MODE.walk, this.kinds[h], there, head * (at ? still : 1), on ? 1 : 0, this);
    }
  }
}
const soft = (f: number) => (f <= 0 ? 0 : f >= 1 ? 1 : f * f * (3 - 2 * f));
const EMPTY = new Float32Array(0), SHORT = new Int16Array(0);

/** when somebody who comes to a crossing at `t` and needs `need` s to get over may step off (s of the clock); −1 = never */
export function stepOff(c: { cycle: number; offset: number; split: number }, phase: number, t: number, need: number) {
  const first = c.cycle * c.split, from = phase ? first : 0, end = (phase ? c.cycle - first : first) - YELLOW - ALL_RED - WALK_OVER;
  if (need > end || end < BLINK + 2) return -1;
  const at = (((t + c.offset - from) % c.cycle) + c.cycle) % c.cycle;
  return at + need <= end && at < end - BLINK ? t : t + c.cycle - at;
}

export class Region {
  readonly ground: Ground;
  readonly ways: Ways;
  readonly doors: Door[] = [];
  readonly stands: Stand[] = [];
  /** by sample: the doors there */
  private readonly at = new Map<number, number[]>();
  /** the doors on this sheet, that is those people of this region come from */
  private readonly own: number[] = [];
  /** people a metre of the line, how much of a station's crowd they are; on the average of the next 40 m either way */
  readonly many: Float32Array;
  readonly station: Float32Array;
  private readonly on: Float32Array;
  private readonly back: Float32Array;
  /** steps to where the strip ends, along the line and against it */
  private readonly restOn: Int16Array;
  private readonly restBack: Int16Array;
  private readonly seed: number;
  /** those under way, and up to which second they are thought of */
  readonly parties: Party[] = [];
  /** by source (the doors of this sheet, then the places where one stands): up to which second its people are thought of */
  private known = new Float64Array(0);
  private hour = '';

  constructor(readonly i: number, readonly j: number, sheet: (i: number, j: number) => Sheet | null, private readonly streets: Streets, places: Places) {
    this.ground = new Ground(i, j, sheet, streets);
    this.ways = new Ways(this.ground, streets);
    this.seed = Math.imul(i + 512, 1024) + j + 512;
    ({ many: this.many, station: this.station } = places.crowd(this.ground, this.ways));
    (this.restOn = new Int16Array(this.ways.n)), (this.restBack = new Int16Array(this.ways.n));
    (this.on = this.ahead(1, this.restOn)), (this.back = this.ahead(-1, this.restBack));
    this.open();
    this.stand();
  }

  /** People a metre on the average of the next 40 m along the line (d: 1) or against it (−1), and how many steps it goes on (`rest`). */
  private ahead(d: number, rest: Int16Array) {
    const { ways: w, many } = this, out = new Float32Array(w.n), R = 40;
    for (let r = 0; r + 1 < w.at.length; r++) {
      const a = w.at[r], n = w.at[r + 1] - a, turns = w.round[r] ? 2 * n : n;
      // (backwards along the way, a sum that forgets what lies too far ahead and all behind a gap)
      let sum = 0, len = 0, steps = 0;
      for (let q = turns - 1; q >= 0; q--) {
        const k = q % n, g = a + (d > 0 ? k : n - 1 - k);
        if (w.a[g] > w.b[g]) sum = len = steps = 0;
        else {
          (sum += many[g]), len++, steps++;
          if (len > R) {
            const f = (q + R) % n;
            (sum -= many[a + (d > 0 ? f : n - 1 - f)]), len--;
          }
        }
        (out[g] = Math.max(0, sum) / R), (rest[g] = Math.min(9999, steps));
      }
    }
    return out;
  }
  private inside(x: number, z: number) {
    const a = RIM * TILE, b = a + SHEET;
    return x >= a && z >= a && x < b && z < b;
  }

  /** The doors: in the fronts along the strips, and the stairs of the underground; who comes out of each how often. */
  private open() {
    const { ground, ways: w, doors, seed, many } = this, stairs = 5;
    const add = (d: Door) => {
      const at = this.at.get(d.g);
      if (at) at.push(doors.length);
      else this.at.set(d.g, [doors.length]);
      doors.push(d);
    };
    for (let r = 0; r < w.twins; r++) for (let g = w.at[r], wait = 2 + 5 * roll(seed, r, 11); g < w.at[r + 1]; g++) {
      if (--wait > 0 || w.a[g] > w.b[g]) continue;
      const px = w.x[g], pz = w.z[g], nx = w.nx[g], nz = w.nz[g], m = ground.front(px, pz, nx, nz, w.hi[g] - 0.2, w.hi[g] + 5);
      if (m < 0) continue;
      const k = ground.hit, h = ground.houses[ground.house[k]], b = ground.body, dx = b[5 * k + 2] - b[5 * k], dz = b[5 * k + 3] - b[5 * k + 1], L = far(dx, dz);
      // a front to the street, not met at a flat angle, and not its corner
      const X = px + nx * m, Z = pz + nz * m;
      if (!h.walls[ground.wall[k]]?.street || L < 1.6 || (dx * nx + dz * nz) ** 2 > 0.3 * L * L || Math.min(far(X - b[5 * k], Z - b[5 * k + 1]), far(X - b[5 * k + 2], Z - b[5 * k + 3])) < 0.6) continue;
      add({ g, x: X, z: Z, ux: -nx, uz: -nz, deep: m, rate: 0, station: this.station[g], stairs: false });
      wait = many[g] > 0.12 ? 4 + 3 * roll(seed, g, 12) : 6 + 6 * roll(seed, g, 12);
    }
    for (const s of ground.stairs) {
      // (one comes up out of the open end: onto the strip before it)
      let best = -1, least = 10 * 10;
      for (let q = 1; q <= 4; q++) {
        const x = s.x - s.dx * q, z = s.z - s.dz * q;
        for (const [ux, uz] of [[s.dz, -s.dx], [-s.dz, s.dx], [s.dx, s.dz], [-s.dx, -s.dz]]) {
          const g = w.nearest(x, z, 9, ux, uz, 0.6);
          if (g < 0) continue;
          const o = Math.min(w.hi[g], Math.max(w.lo[g], (x - w.x[g]) * w.nx[g] + (z - w.z[g]) * w.nz[g])), d = (w.x[g] + w.nx[g] * o - x) ** 2 + (w.z[g] + w.nz[g] * o - z) ** 2 + q;
          if (d < least) (least = d), (best = g);
        }
      }
      if (best >= 0) add({ g: best, x: s.x + s.dx * 1.2, z: s.z + s.dz * 1.2, ux: -s.dx, uz: -s.dz, deep: 0, rate: 0, station: Math.max(0.8, this.station[best]), stairs: true });
    }
    // everybody on a metre of the line came out of a door not far from it (36 m either way)
    const share = new Float64Array(doors.length), R = 36;
    for (let r = 0; r < w.twins; r++) {
      const a = w.at[r], n = w.at[r + 1] - a, on: number[] = [];
      for (let k = w.round[r] ? -R : 0; k < (w.round[r] ? n + R : n); k++) for (const q of this.at.get(a + (((k % n) + n) % n)) ?? []) on.push(k, q);
      for (let k = 2, i0 = 0; k < n; k += 4) {
        const g = a + k;
        if (w.gap(g)) continue;
        while (i0 < on.length && on[i0] < k - R) i0 += 2;
        let sum = 0;
        for (let i = i0; i < on.length && on[i] <= k + R; i += 2) sum += doors[on[i + 1]].stairs ? stairs : 1;
        const people = 4 * (many[g] + (w.twin[g] < 0 ? 0 : many[w.twin[g]]));
        for (let i = i0; i < on.length && on[i] <= k + R; i += 2) share[on[i + 1]] += (people * (doors[on[i + 1]].stairs ? stairs : 1)) / sum;
      }
    }
    doors.forEach((d, q) => {
      d.rate = (share[q] * (1 - STANDING)) / (MEAN * HEADS);
      if (d.rate > 1e-6 && this.inside(d.x, d.z)) this.own.push(q);
    });
  }

  /** The places where people stop: along the fronts, at the inner side of the strip. */
  private stand() {
    const { ways: w, stands, seed, many, station } = this;
    for (let r = 0; r < w.twins; r++) for (let g = w.at[r], due = roll(seed, r, 21), last = -9; g < w.at[r + 1]; g++) {
      due += many[g] * STANDING * 1.6 * (1 + station[g]);
      if (due < 1 || g - last < 4 || w.a[g] > w.b[g] || w.sort[g] === SORT.edge || w.hi[g] - w.lo[g] < 1.7) continue;
      const wall = this.ground.front(w.x[g], w.z[g], w.nx[g], w.nz[g], w.hi[g] - 0.2, w.hi[g] + 2), d = roll(seed, g, 22);
      // (before a window one looks at it, elsewhere one talks, or reads what the telephone says)
      const mode = wall > 0 && d < 0.35 ? MODE.look : d < 0.65 ? MODE.talk : MODE.phone;
      if (this.inside(w.x[g], w.z[g])) stands.push({ g, o: w.hi[g] - (mode === MODE.talk ? 0.45 : 0.05), mode, station: station[g], rate: 1 / (260 + 200 * roll(seed, g, 23)) });
      (due -= 1), (last = g);
    }
  }

  /** Everybody who can be within `r` m of a place at `t` (s of the shared clock), or within `lead` s after it, is in `parties` after this. */
  think(t: number, lead: number, hour: string, x: number, z: number, r: number) {
    const { parties, doors, stands, own, ways: w, ground: { x0, z0 } } = this, until = t + lead, m = own.length;
    if (hour !== this.hour || !this.known.length) (parties.length = 0), (this.known = new Float64Array(m + stands.length).fill(-1e18)), (this.hour = hour);
    let k = 0;
    for (const p of parties) if (p.end > t - 6) parties[k++] = p;
    parties.length = k;
    const { known } = this, X = x - x0, Z = z - z0, R = (r + AWAY) * (r + AWAY);
    for (let i = 0; i < m + stands.length; i++) {
      if (known[i] >= until && known[i] < until + 90) continue;
      const s = i < m ? null : stands[i - m], d = i < m ? doors[own[i]] : null, a = d ? d.x : w.x[s!.g], b = d ? d.z : w.z[s!.g];
      if ((a - X) * (a - X) + (b - Z) * (b - Z) > R) continue;
      const q = d ? own[i] : 0x4000 + i - m;
      // (thought of before, and since then no longer than some seconds ago: on from there)
      const since = Math.max(t - (d ? LONGEST : STAYED), known[i] > until ? -1e18 : known[i]);
      if (known[i] > until) for (let j = parties.length - 1; j >= 0; j--) if (parties[j].source === q) parties.splice(j, 1);
      if (d) this.slots(q, FULL / d.rate, 0, since, until, FULL * hourly(hour, d.station), (n, at) => this.party(q, n, at, t, hour));
      else this.slots(q, 1 / s!.rate, EARLY, since, until, 0.75 * hourly(hour, s!.station), (n, at) => this.stay(s!, q, n, at, 1 / s!.rate, t, hour));
      known[i] = until;
    }
  }
  /** Calls `f` for the slots of a source whose time came since the last call and in which somebody comes. */
  private slots(q: number, slot: number, early: number, since: number, until: number, full: number, f: (k: number, at: number) => Party | null) {
    const { seed } = this, a = since + early, b = until + early, first = Math.floor(a / slot) - 1;
    for (let k = first; k * slot < b; k++) {
      const n = Math.floor(k % 0x3fffffff), at = (k + (early ? 0 : roll(seed ^ Math.imul(q, 0x9e3779b1), n, 1))) * slot;
      if (at <= a || at > b || roll(seed ^ Math.imul(q, 0x9e3779b1), n, 2) >= full) continue;
      const p = f(n, at);
      if (p) (p.source = q), this.parties.push(p);
    }
  }

  /** the number by which everybody knows a party */
  private name(q: number, k: number) {
    return (((((this.i & 3) << 2) | (this.j & 3)) << 28) | ((q & 0x7fff) << 13) | ((k & 0x7ff) << 2)) >>> 0;
  }
  /** Who they are: how many, what sort, how fast. */
  private who(p: Party, key: number, station: number, life: number, hour: string) {
    const r = (c: number) => roll(key, 0x77, c), many = r(1);
    p.key = key;
    p.heads = many < 0.74 - 0.08 * life ? 1 : many < 0.95 - 0.03 * life ? 2 : many < 0.99 - 0.01 * life ? 3 : 4;
    let v = 0.85 + (0.9 * (r(2) + r(3) + r(4))) / 3;
    const sort = r(5);
    // (whoever is out together is of a sort)
    const kind = sort < 0.09 ? KIND.older : sort < 0.24 + 0.2 * station ? KIND.office : sort < 0.36 ? KIND.student : sort < 0.375 && p.heads === 1 ? KIND.rider : sort < 0.4 + 0.35 * life ? KIND.out : KIND.casual;
    for (let m = 0; m < p.heads; m++) p.kinds.push(m && r(10 + m) < 0.3 && kind !== KIND.older ? KIND.casual : kind);
    if (kind === KIND.older) v *= 0.82;
    if (p.heads > 1) v *= p.heads > 2 ? 0.86 : 0.92;
    if (hour === 'rain') v *= 1.04;
    p.v = Math.min(1.75, Math.max(0.8, v));
  }

  /** A party that steps out of door `q` at `at`; null when it finds no way or is gone by `now`. */
  private party(q: number, k: number, at: number, now: number, hour: string): Party | null {
    const door = this.doors[q], key = Math.imul(this.seed ^ Math.imul(q, 0x9e3779b1), 0x5bd1e995) ^ k, g = door.g, p = new Party(this.ground.x0, this.ground.z0);
    this.who(p, key, door.station, Math.min(1, this.many[g] * 3), hour);
    const on = this.on[g], back = this.back[g], sum = on + back;
    if (!sum) return null;
    const plan = p.v * (55 + 170 * roll(key, 0x78, 1)), legs = this.route(g, roll(key, 0x78, 2) * sum < on ? 1 : -1, plan, key, q);
    if (!legs) return null;
    (p.id = this.name(q, k)), (p.start = at);
    return this.lay(p, legs, door, null, now) ? p : null;
  }
  /** A party that is at a place where one stands during slot `k` (it begins at `at`). */
  private stay(s: Stand, q: number, k: number, at: number, slot: number, now: number, hour: string): Party | null {
    const { ways: w } = this, key = Math.imul(this.seed ^ Math.imul(q, 0x9e3779b1), 0x5bd1e995) ^ k, r = (c: number) => roll(key, 0x79, c), p = new Party(this.ground.x0, this.ground.z0);
    // it comes along the line from a door 12 to 70 m off
    let dir = r(1) < 0.5 ? 1 : -1, from = -1, steps = 0;
    for (let turn = 0; turn < 2 && from < 0; turn++, dir = -dir as 1 | -1) {
      const wish = 12 + 45 * r(2);
      for (let n = 1; n < 70; n++) {
        const g = w.step(s.g, -dir * n);
        if (g < 0 || w.a[g] > w.b[g]) break;
        const at = this.at.get(g);
        if (at && n > 6) (from = at[0]), (steps = n);
        if (at && n > wish) break;
      }
      if (from >= 0) break;
    }
    if (from < 0) return null;
    this.who(p, key, s.station, Math.min(1, this.many[s.g] * 3), hour);
    if (s.mode === MODE.talk) (p.heads = r(3) < 0.72 ? 2 : 3), (p.kinds = Array.from({ length: p.heads }, () => p.kinds[0]));
    else if (p.heads > 2) (p.heads = 2), (p.kinds.length = 2);
    // (after it on the way they came, or back)
    const on = r(4) < 0.8 ? dir : -dir, legs = this.route(s.g, on, p.v * (30 + 110 * r(5)), key, from, 1);
    if (!legs) return null;
    legs.unshift({ g: this.doors[from].g, n: steps, dir, link: -1, back: false });
    const lasts = Math.min(slot - 60, s.mode === MODE.talk ? 60 + 150 * r(6) : 25 + 130 * r(6) * r(7));
    (p.id = this.name(q, k)), (p.start = at + 15 + (slot - 45 - lasts) * r(8));
    return this.lay(p, legs, this.doors[from], { s, lasts }, now) ? p : null;
  }

  /** the last door a route came to: how many legs, steps in the last one, the door */
  private readonly end = { legs: 0, n: 0, door: -1 };
  /** Dice along the strips: from a sample one way on until a door ends it, `plan` m from there or a little later. */
  private route(g: number, dir: number, plan: number, key: number, not: number, most = 2): Leg[] | null {
    const { ways: w, end, on, back, restOn, restBack, doors } = this, legs: Leg[] = [{ g, n: 0, dir, link: -1, back: false }];
    const ox = w.x[g], oz = w.z[g];
    let c = 0, len = 0, since = 0, last = -1, lights = 0;
    const r = () => roll(key, 0x101, c++);
    end.door = -1;
    for (;;) {
      const leg = legs[legs.length - 1], h = w.step(g, leg.dir);
      if (h < 0 || w.a[h] > w.b[h] || w.x[h] < 5 || w.z[h] < 5 || w.x[h] > SIDE - 5 || w.z[h] > SIDE - 5 || len > 1.35 * plan + 60 || (w.x[h] - ox) * (w.x[h] - ox) + (w.z[h] - oz) * (w.z[h] - oz) > (AWAY - 20) * (AWAY - 20)) break;
      (g = h), leg.n++, len++, since++;
      const at = this.at.get(g);
      if (at && len > 22 && since > 4) {
        const q = at[at.length - 1], d = doors[q];
        if (q !== not) {
          (end.legs = legs.length), (end.n = leg.n), (end.door = q);
          if (len >= plan ? r() < 0.6 : d.station > 0.5 && len > 40 && r() < (d.stairs ? 0.3 : 0.05)) break;
        }
      }
      const links = w.linked.get(g);
      if (!links || since < 6) continue;
      let gone = false;
      for (const k of links) {
        const l = w.links[k >> 1], from = (k & 1) === 1, to = from ? l.g : l.h, ahead = leg.dir > 0 ? on[g] : back[g], A = on[to], B = back[to];
        if ((k >> 1 === last && l.kind !== LINK.kerb) || (l.kind === LINK.mouth && (leg.dir > 0) === from)) continue;
        // (rather to where there are more people, and no more than two lights a way)
        const there = l.kind === LINK.mouth || l.kind === LINK.kerb ? (leg.dir > 0 ? A : B) : l.kind === LINK.over ? (leg.dir > 0 ? B : A) : Math.max(A, B);
        if (!there || (l.signal >= 0 && lights >= most)) continue;
        // (off the carriageway again before it ends, or he has to go in somewhere)
        const must = l.kind === LINK.kerb && from && (len > plan - 12 || (leg.dir > 0 ? restOn : restBack)[g] < 16);
        const draw = must ? 1 : DRAW[l.kind] * Math.min(1.3, (2 * there) / (there + ahead + 1e-9));
        if (r() >= draw) continue;
        let on2 = leg.dir;
        if (l.kind === LINK.over) on2 = -leg.dir;
        else if (l.kind === LINK.zebra) {
          // (over it: on the way one was going, or back along the other side, as many as go there)
          const cos = w.nx[g] * w.nx[to] + w.nz[g] * w.nz[to] < 0 ? -leg.dir : leg.dir, keep = 0.68 * (cos > 0 ? A : B), other = 0.32 * (cos > 0 ? B : A);
          on2 = r() * (keep + other) < keep ? cos : -cos;
          if (l.signal >= 0) lights++;
        }
        (leg.link = k >> 1), (leg.back = from), (last = k >> 1), (since = 0);
        legs.push({ g: to, n: 0, dir: on2, link: -1, back: false }), (g = to), (gone = true);
        break;
      }
      if (gone && legs.length > 9) break;
    }
    if (end.door < 0) return null;
    legs.length = end.legs;
    (legs[end.legs - 1].n = end.n), (legs[end.legs - 1].link = -1);
    return legs;
  }

  /** From samples to a line on the ground and a timetable. Null when the party is gone by `now`. */
  private lay(p: Party, legs: Leg[], from: Door, stand: { s: Stand; lasts: number } | null, now: number): boolean {
    const { ways: w, doors } = this, { v, heads, key } = p, to = doors[this.end.door], controllers = this.streets.roads.controllers;
    // gone long ago whatever happens on the way?
    let steps = 0, held = 0;
    for (const l of legs) {
      steps += l.n;
      if (l.link >= 0) (steps += 20), (held += w.links[l.link].signal >= 0 ? controllers[w.links[l.link].signal >> 1].cycle : 0);
    }
    if (p.start + (1.25 * steps + 25) / v + held + (stand ? stand.lasts + 8 : 0) < now) return false;
    // most keep to the left, not all
    const r = (c: number) => roll(key, 0x7a, c), left = r(1) < 0.7 ? 0.42 + 0.58 * r(2) : r(2), half = heads > 1 ? 0.36 : 0;
    raw.n = 0;
    const holds: Hold[] = [];
    put(from.x, from.z, 0, 0, 0), put(from.x + from.ux * 0.7, from.z + from.uz * 0.7, 0, 0, 0);
    let clock = p.start, walked = 0;
    legs.forEach((l, q) => {
      const link: Link | null = l.link >= 0 ? w.links[l.link] : null, before = q ? legs[q - 1] : null, was = before && before.link >= 0 ? w.links[before.link] : null, last = q === legs.length - 1;
      const stay = stand && q === 0 ? stand : null, begun = stand && q === 1 ? stand : null;
      // (the turns are cut short: out of a door, off a crossing, towards either)
      const o0 = w.lo[l.g] + (l.dir > 0 ? left : 1 - left) * (w.hi[l.g] - w.lo[l.g]);
      const cutA = !q ? Math.round(1 + 0.5 * Math.min(6, Math.abs(from.deep - o0))) : was ? CUT[was.kind][1] : 1;
      const cutB = last ? Math.round(1 + 0.5 * Math.min(6, Math.abs(to.deep - o0))) : link ? CUT[link.kind][0] : 1;
      this.arc(l, Math.min(cutA, Math.floor(l.n / 2)), Math.min(cutB, Math.floor(l.n / 2)), left, half, stay ? stay.s.o : begun ? begun.s.o : NaN, stay ? 1 : begun ? -1 : 0);
      walked += l.n;
      if (stay) {
        const g = stay.s.g, o = stay.s.o, x = w.x[g] + w.nx[g] * o, z = w.z[g] + w.nz[g] * o, [tx, tz] = [-w.nz[g] * l.dir, w.nx[g] * l.dir];
        put(x, z, 0.1, 0.1, 0);
        // (the window is behind the houses' line; who reads stands with his back to it or looks along the street)
        const look = stay.s.mode === MODE.look, side = r(3) < 0.6 ? -1 : 0;
        clock = p.start + stay.lasts - walked / v;
        holds.push({ at: raw.n - 1, over: 0, link: null, lasts: stay.lasts, wait: 0, mode: stay.s.mode, fx: look ? w.nx[g] : side ? -w.nx[g] : tx, fz: look ? w.nz[g] : side ? -w.nz[g] : tz });
      }
      if (link && link.kind === LINK.zebra) {
        const sign = l.back ? -1 : 1, ax = l.back ? link.bx : link.ax, az = l.back ? link.bz : link.az, bx = l.back ? link.ax : link.bx, bz = l.back ? link.az : link.bz, len = far(bx - ax, bz - az), cx = (bx - ax) / len, cz = (bz - az) / len;
        const room = Math.max(0, link.wide / 2 - 0.45 - half), lane = (2 * left - 1) * room * (0.6 + 0.4 * r(20 + q)), ka = l.back ? link.kb : link.ka, kb = l.back ? link.ka : link.kb;
        let row = 0.4, lateral = lane;
        const signal = link.signal;
        if (signal >= 0) {
          // where one waits: the first at the kerb, who comes later behind them, over the whole width
          const c = controllers[signal >> 1], there = clock + (walked + 3) / v, go = stepOff(c, signal & 1, there, len / v + 1.5);
          if (go > there) {
            const red = c.cycle * 0.6, rank = (this.many[l.g] * 14 * Math.max(0, red - (go - there))) / red + 2 * r(30 + q), wide = Math.max(2, Math.floor((link.wide + 0.6) / 0.85));
            row = 0.45 + 0.85 * Math.min(Math.max(0, Math.floor((sign > 0 ? link.da : link.db) / 0.85) - 1), Math.floor(rank / wide)) + 0.3 * r(40 + q);
            lateral = (link.wide / 2 + 0.2) * (2 * r(50 + q) - 1);
            clock = go - (walked + 3) / v;
          }
        }
        const at = (along: number, side: number, on: number) => put(ax + cx * along + cz * side, az + cz * along - cx * side, room + lane * -1 + 0.2, room + lane + 0.2, 0, on);
        at(-ka - row, lateral, 0);
        const hold: Hold = { at: raw.n - 1, over: 0, link, lasts: 0, wait: 0.3 + 0.9 * r(60 + q) + 0.35 * row, mode: r(70 + q) < 0.3 ? MODE.phone : MODE.wait, fx: cx, fz: cz };
        at(-ka + 0.05, lane, l.link + 1), at(len + kb - 0.05, lane, l.link + 1);
        hold.over = raw.n - 1;
        if (signal >= 0) holds.push(hold);
        at(len + kb + 0.8, lane, 0);
        walked += len + 3;
      }
    });
    put(to.x + to.ux * 0.7, to.z + to.uz * 0.7, 0, 0, 0), put(to.x, to.z, 0, 0, 0);
    this.draw(p, holds);
    // when: from stop to stop
    const { s, n } = p;
    let t = 0, d = 0, rest = 0;
    const leg = (upTo: number, stop: number) => {
      const D = upTo - d, a = rest / (2 * START), b = stop / (2 * STOP), full = v * v * (a + b);
      const pace = full <= D ? v : Math.sqrt(Math.max(0, D) / (a + b)), T = full <= D ? D / v + v * (a + b) : 2 * pace * (a + b);
      p.legs.push(t, d, T, D, pace, rest, stop);
      (t += T), (d = upTo), (rest = stop);
    };
    for (const h of holds) {
      const at = s[h.at], far = at - d, arrive = t + far / v + (rest * v) / (2 * START);
      if (h.link) {
        const c = controllers[h.link.signal >> 1], need = (s[h.over] - at) / v, begins = p.start + arrive, go = stepOff(c, h.link.signal & 1, begins, need + 0.4);
        if (go === begins) continue;
        if (go < 0) return false;
        leg(at, 1);
        const off = Math.max(go - p.start, t) + h.wait;
        // (whoever is held up behind the others goes only if it is still enough)
        t = stepOff(c, h.link.signal & 1, p.start + off, need + v / (2 * START)) - p.start;
        if (t < off) t = off;
      } else {
        leg(at, 1);
        // (its time counts from the moment it stands there)
        (p.start -= t), (t += h.lasts);
      }
      p.stops.push({ mode: h.mode, fx: h.fx, fz: h.fz, circle: h.mode === MODE.talk });
    }
    leg(s[n - 1], 0);
    p.end = p.start + t;
    return p.end > now - 4;
  }

  /** The samples of a leg as places: across where the party likes to walk, never beside the strip. */
  private arc(l: Leg, cutA: number, cutB: number, left: number, half: number, stand: number, end: number) {
    const { ways: w } = this, n = l.n + 1, u = l.dir > 0 ? left : 1 - left;
    let g = l.g;
    for (let i = 0; i < n; i++) {
      ids[i] = g;
      const wide = w.hi[g] - w.lo[g], m = Math.min(half, wide / 2);
      off[i] = w.lo[g] + m + u * (wide - 2 * m);
      g = w.step(g, l.dir);
    }
    // (to where one stands, or away from there)
    if (end) for (let i = 0; i < Math.min(5, n); i++) off[end > 0 ? n - 1 - i : i] = stand;
    for (let q = 0; q < 14; q++) {
      let p = off[0];
      for (let i = 0; i < n; i++) {
        const o = off[i], f = i < n - 1 ? off[i + 1] : o, a = w.a[ids[i]], b = w.b[ids[i]], m = Math.min(half, (b - a) / 2);
        off[i] = Math.min(b - m, Math.max(a + m, (p + 2 * o + f) / 4));
        p = o;
      }
    }
    const first = raw.n;
    for (let i = cutA; i < n - cutB; i++) {
      const k = ids[i], a = off[i] - w.a[k], b = w.b[k] - off[i], x = w.x[k] + w.nx[k] * off[i], z = w.z[k] + w.nz[k] * off[i];
      put(x, z, l.dir > 0 ? b : a, l.dir > 0 ? a : b, half && w.b[k] - w.a[k] < 0.9 ? 1 : 0);
      (raw.tx[raw.n - 1] = -w.nz[k] * l.dir), (raw.tz[raw.n - 1] = w.nx[k] * l.dir);
    }
    unfold(first);
  }

  /** The rough line made into a way: places at equal distances, the corners rounded. */
  private draw(p: Party, holds: Hold[]) {
    const { x, z, l, r, f, on, d } = raw;
    let L = 0;
    d[0] = 0;
    for (let i = 1; i < raw.n; i++) d[i] = L += far(x[i] - x[i - 1], z[i] - z[i - 1]);
    const n = Math.min(MOST, Math.max(4, Math.ceil(L / POINT) + 1)), h = L / (n - 1);
    (p.n = n), (p.left = new Float32Array(n)), (p.right = new Float32Array(n)), (p.file = new Float32Array(n)), (p.on = new Int16Array(n));
    for (let i = 0, k = 1; i < n; i++) {
      const at = Math.min(L, i * h);
      while (k < raw.n - 1 && d[k] < at) k++;
      const e = d[k] - d[k - 1], q = e > 0 ? (at - d[k - 1]) / e : 0;
      (X[i] = x[k - 1] + (x[k] - x[k - 1]) * q), (Z[i] = z[k - 1] + (z[k] - z[k - 1]) * q);
      (p.left[i] = l[k - 1] + (l[k] - l[k - 1]) * q), (p.right[i] = r[k - 1] + (r[k] - r[k - 1]) * q), (p.file[i] = f[k - 1] + (f[k] - f[k - 1]) * q);
      p.on[i] = on[k] === on[k - 1] ? on[k] : 0;
    }
    for (const o of holds) (o.at = Math.round(d[o.at] / h)), (o.over = Math.round(d[o.over] / h));
    for (let q = 0; q < 4; q++) for (let i = 1, a = X[0], b = Z[0]; i < n - 1; i++) {
      const u = X[i], w = Z[i];
      (X[i] = (a + 2 * u + X[i + 1]) / 4), (Z[i] = (b + 2 * w + Z[i + 1]) / 4), (a = u), (b = w);
    }
    // (in file where it is narrow, and back beside each other: over a few steps)
    for (let q = 0; q < 6; q++) for (let i = 1, a = p.file[0]; i < n - 1; i++) {
      const u = p.file[i];
      (p.file[i] = (a + 2 * u + p.file[i + 1]) / 4), (a = u);
    }
    (p.x = X.slice(0, n)), (p.z = Z.slice(0, n)), (p.s = new Float32Array(n));
    const box = (p.box = [1e9, 1e9, -1e9, -1e9]);
    for (let i = 0, s = 0; i < n; i++) {
      if (i) p.s[i] = s += far(p.x[i] - p.x[i - 1], p.z[i] - p.z[i - 1]);
      const x = p.x[i] + p.x0, z = p.z[i] + p.z0;
      if (x < box[0]) box[0] = x;
      if (z < box[1]) box[1] = z;
      if (x > box[2]) box[2] = x;
      if (z > box[3]) box[3] = z;
    }
  }
}

interface Hold {
  /** the place where one stands and where one is over (index into the rough line, then into the way) */
  at: number;
  over: number;
  link: Link | null;
  lasts: number;
  /** s after the light has changed */
  wait: number;
  mode: number;
  fx: number;
  fz: number;
}

// what is worked on (one party after the other)
const MOST = 1200, ids = new Int32Array(MOST), off = new Float64Array(MOST), X = new Float32Array(MOST), Z = new Float32Array(MOST);
const raw = { n: 0, x: new Float64Array(MOST), z: new Float64Array(MOST), l: new Float64Array(MOST), r: new Float64Array(MOST), f: new Float64Array(MOST), d: new Float64Array(MOST), tx: new Float64Array(MOST), tz: new Float64Array(MOST), on: new Int16Array(MOST) };
function put(x: number, z: number, l: number, r: number, f: number, on = 0) {
  if (raw.n >= MOST) return;
  const i = raw.n++;
  (raw.x[i] = x), (raw.z[i] = z), (raw.l[i] = Math.max(0, l)), (raw.r[i] = Math.max(0, r)), (raw.f[i] = f), (raw.on[i] = on), (raw.tx[i] = 0), (raw.tz[i] = 0);
}
/** Far inside a corner the places of a leg run backwards for a while: there the way before and the way after cross, and what lies between is cut out. */
function unfold(first: number) {
  const { x, z, tx, tz } = raw;
  for (let i = first; i < raw.n - 1; i++) {
    if ((x[i + 1] - x[i]) * tx[i] + (z[i + 1] - z[i]) * tz[i] > 0.12) continue;
    let e = i + 1;
    while (e < raw.n - 1 && (x[e + 1] - x[e]) * tx[e] + (z[e + 1] - z[e]) * tz[e] <= 0.12) e++;
    // (the nearest two pieces before and after that cross)
    let cut = false;
    for (let sum = 0; sum < 40 && !cut; sum++) for (let u = 0; u <= sum && !cut; u++) {
      const p = i - u, q = e + sum - u;
      if (p - 1 < first || q + 1 >= raw.n) continue;
      const ax = x[p] - x[p - 1], az = z[p] - z[p - 1], bx = x[q + 1] - x[q], bz = z[q + 1] - z[q], m = ax * bz - az * bx;
      if (m < 1e-9 && m > -1e-9) continue;
      const cx = x[q] - x[p - 1], cz = z[q] - z[p - 1], f = (cx * bz - cz * bx) / m, h = (cx * az - cz * ax) / m;
      if (f < 0 || f > 1 || h < 0 || h > 1) continue;
      (x[p] = x[p - 1] + ax * f), (z[p] = z[p - 1] + az * f);
      drop(p + 1, q + 1), (i = p), (cut = true);
    }
    if (!cut) drop(i + 1, e + 1), i--;
  }
}
/** takes the places from a up to b (without it) out of the rough line */
function drop(a: number, b: number) {
  if (b <= a) return;
  for (const q of [raw.x, raw.z, raw.l, raw.r, raw.f, raw.tx, raw.tz, raw.on]) q.copyWithin(a, b, raw.n);
  raw.n -= b - a;
}
