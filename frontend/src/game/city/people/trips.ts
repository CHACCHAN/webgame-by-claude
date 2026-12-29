// Who walks where and when, without a history: from every door people step out at times that dice name, one party a slot
// of its time at most; dice lead them along the strips and over the crossings (`ways.ts`) to another door, and from
// their pace, the lights and the places where they stop follows where they are at any second. Nobody has to be walked
// there step by step, and everybody works out the same people.
//
// A region is a sheet of the survey: the doors on it are its own, and nobody of them leaves the ground it knows
// (`ground.ts`: a tile more on every side), so what it says does not depend on what else is known.
//
// What is decided here is worked out with + − × ÷ and Math.sqrt alone (`traffic/timetable.ts` says why).
import { KIND as GROUND, PER, PROP, SHEET, TILE, USE, type Sheet } from '../format';
import { BLINK } from '../signals';
import type { Crossing, LevelCrossings } from '../traffic/crossings';
import { sq } from '../traffic/paths';
import { roll } from '../traffic/timetable';
import { BODY, BUILT, DOWN, Ground, RIM, SIDE, far, heading, type Streets } from './ground';
import type { Crowd } from './ease';
import { SQUARES, hourly, type Places } from './places';
import { KIND, MODE } from './told';
import { HALT, LINK, SORT, Ways, YARD, green, walked, type Link } from './ways';

/** s after its slot has begun nobody of a door is under way any more, nor of a place where one stands; how long before its slot such a party is thought of (it has to come there first) */
export const LONGEST = 720, STAYED = 1300, EARLY = 300;
/** s a party is kept after its end, and by how much a second that is asked for may lie before the latest one (the telling goes back and forth by 9 s): the clock put back by more, and everything is thought of anew */
const KEPT = 12;
/** m: nobody goes farther from the door he came out of */
export const AWAY = 190;
/** m: so far beside a level crossing's street one still walks over its rails; who comes nearer to them than this before the line of the gates is on them */
const ALONG = 4, RAILS = 1.2;
/** s: what level crossings may cost somebody on his way at most (they follow from the trains' timetable and are seldom shut for longer than two minutes) */
const BARRED = 300;
/** m/s²: how somebody starts and stops */
const START = 1.3, STOP = 1.1;
/** m between two points of somebody's way */
const POINT = 0.8;
/** s a party walks on the average (a first guess, see `flow`), people in it, m/s they walk */
const MEAN = 100, HEADS = 1.55, PACE = 1.27;
/** m: the cells in which `flow` counts people, and those whose doors it treats alike; rounds */
const COUNT = 16, GROUP = 32, ROUNDS = 8;
/** ways it tries for the doors of a cell together at least */
const TRIES = 48;
/** the share of a door's slots at most in which somebody comes */
const FULL = 0.8;
/** how many cross no crossing with a light on their way (fewer from a station), and one at most (the others two); s the longest red lasts */
const NONE = 0.5, ONCE = 0.88, RED = 140;
/** people a metre of the pavements on both sides from which on a crossing draws them, and at which it draws them most; how many of who come by take it then */
const DRAWS = [0.15, 0.5], KEEN = 0.7;
/** a crossing's room: how many go over a metre of its width, and stand on a square metre of it, in one green at most; how many more come than one sheet knows of */
const FRONT_OF = 14, PACKED = 0.6, MORE = 1.4;
/** so many who meet on a crossing go in lanes, every other one for those who come the other way; m from lane to lane */
const CROWD = 8, LANE = 0.74;
/** m behind the strip a door is still one of its own; that of a big house (its forecourt between) */
const BEHIND = 5, COURT = 26;
/** how many more use the stairs of the underground or a station's door than a shop's */
const STAIRS = 5, STATION = 4;
/** the share of a place's people that stand; the cells (m) of which each may have a place for it, and round the middle of two or three who talk how much they need */
const STANDING = 0.1, SPOT = 5, ROUND = 0.6, ALONE = 3.6;
/** on open ground: the cells (m) of which each may have a place where people stand, from the one to the other at least, how far from the strips at most; how many stand there on the average, counting those who are not there */
const OPEN = 2.4, ASIDE = 2.2, OUT = 30, STAND = 0.32;
/** m inside the wall where the way out of a door begins (so far in that the half second before he is seen can be told); m between two who come through it (one after the other); m from door to door at least */
const INSIDE = 1.3, FILE_OF = 0.85, APART = 2.6;
/** m further that way goes down the stairs of the underground, how steep they are, and m into them that the first step is: who goes down is gone when his head is under the ground */
const WELL = 0.9, STEEP = 0.62, FIRST_STEP = 0.15;
/**
 * How much of somebody is there `s` m before a door's face: all of him from a hand's breadth behind it on (the wall hides
 * him), on the open stairs of the underground until he is under the ground (`sunkAt`). It goes on beyond 0 and 1, so that between two half seconds
 * it can be read off a straight line.
 */
const atDoor = (s: number, stairs: boolean) => Math.min(9, stairs ? (s + INSIDE + WELL - 0.1) / 0.1 : (s + 0.35) / 0.25);
/** m under the ground, by the same (the stairs have no steps, only a floor on which one sees their edges: what is under it is hidden) */
const sunkAt = (s: number, stairs: boolean) => (stairs ? Math.max(0, DOWN - 0.3 - FIRST_STEP - s) * STEEP : 0);

/** by LINK: how likely somebody takes one he comes by; how many samples before it and behind it are cut off, so that he turns in time */
const DRAW = [0.55, 0.75, 0.03, 0.07, 0.25], CUT = [[4, 4], [0, 0], [2, 3], [2, 2], [0, 4]];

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
  /** An exact threshold for the final approach. Keep the original
   * sample and wall hit for door spacing, rates and the party's dice. */
  threshold?: { x: number; z: number; ux: number; uz: number; depth: number };
}
/** a place where people stand for a while: at a shop's window, at a station's entrance */
interface Stand {
  g: number;
  /** across (m from the line), what they do there, how far from there others walk past */
  o: number;
  mode: number;
  past: number;
  station: number;
  /** s from one party to the next at least; its dice */
  slot: number;
  key: number;
  /** out on open ground: the place (m from the window's corner), the way its people look, m to it from the strip */
  out?: { x: number; z: number; fx: number; fz: number; far: number };
}
interface Plan {
  legs: Leg[];
  from: Door;
  to: Door;
  /** at the end of leg `after`; how long (s), or until when whenever they come (s of the shared clock; 0: as long as that) */
  stand: { s: Stand; lasts: number; after: number; until: number } | null;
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
  /** m from the beginning of the way to the door's face, and from the other door's to its end; which of the two are stairs (1: the first, 2: the last) */
  deep = 0;
  stairs = 0;
  /** by stop (after leg k): what they do, the way they face (x, z), how far they may be pushed that way (m: to the kerb) */
  stops: { mode: number; fx: number; fz: number; circle: boolean; room: number }[] = [];
  /** round all of it (m, city): least x and z, most x and z */
  box = [0, 0, 0, 0];
  /** dice of its own for what does not matter to others */
  key = 0;
  /** the door or the place it comes from */
  source = 0;
  /** how it will walk (`Region.lay`), as long as it is too far away to be seen: `end` is then the latest it can be over */
  plan: Plan | null = null;
  constructor(readonly x0: number, readonly z0: number) {}

  /** whether it may come within `r` m of a place */
  near(x: number, z: number, r: number) {
    const { box } = this;
    return box[0] <= x + r && box[2] >= x - r && box[1] <= z + r && box[3] >= z - r;
  }
  /** The place `d` m along the way, and the way it runs there: put into `out`. */
  private where(d: number, out: typeof spot) {
    const { s, n, x, z, left, right, file, on } = this;
    let a = 0, b = n - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (s[m] <= d) a = m;
      else b = m;
    }
    // (turning evenly from place to place; for two beside each other over a longer piece: they swing round a corner)
    const f = s[b] > s[a] ? Math.min(1, Math.max(0, (d - s[a]) / (s[b] - s[a]))) : 0, w = this.heads > 1 ? 2 : 1, p = Math.max(0, a - w), q = Math.min(n - 1, b + w), p1 = Math.max(0, p + 1), q1 = Math.max(0, q - 1), ux = (x[q1] - x[p]) * (1 - f) + (x[q] - x[p1]) * f, uz = (z[q1] - z[p]) * (1 - f) + (z[q] - z[p1]) * f, m = far(ux, uz) || 1;
    (out.x = x[a] + (x[b] - x[a]) * f), (out.z = z[a] + (z[b] - z[a]) * f), (out.tx = ux / m), (out.tz = uz / m);
    (out.left = left[a] + (left[b] - left[a]) * f), (out.right = right[a] + (right[b] - right[a]) * f), (out.file = file[a] + (file[b] - file[a]) * f), (out.on = on[a] && on[a] === on[b] ? on[a] : 0);
    return out;
  }
  /** Where its members are at `t` (s of the shared clock), added to `out`: on their ways, nobody yet gives way to anybody. */
  at(t: number, out: Crowd, cx: number, cz: number, r: number) {
    const { legs, n, heads, key } = this, T = t - this.start, k7 = legs.length;
    if (T < 0 || t > this.end || this.plan || !this.near(cx, cz, r)) return;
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
    const here = this.where(d, spot), ox = here.x, oz = here.z, { file, on } = here;
    if (sq(ox + this.x0 - cx) + sq(oz + this.z0 - cz) > r * r) return;
    // how much it stands (0 … 1), and at which stop: two seconds to gather and to set off again
    let still = 0, i = -1;
    if (stop) (i = k / 7), (still = soft((e - lasts + 1.3) / 2.1));
    if (rest && e < 1.3) (i = k / 7 - 1), (still = Math.max(still, soft((1.3 - e) / 2.1)));
    if (stop && k + 7 < k7) {
      const go = legs[k + 7] - T;
      if (go < 0.8) still = Math.min(still, soft((go + 1.3) / 2.1));
    }
    // … and how far he is turned the way he stands: on the spot, once he has all but halted, and back again before he sets off (turning while he
    // walked, everybody who set out slid sideways for a second)
    let faced = 0;
    if (stop) faced = soft((e - lasts + 0.35) / 1.05);
    if (stop && k + 7 < k7) faced = Math.min(faced, soft((legs[k + 7] - T - 0.05) / 0.95));
    const at = i >= 0 ? this.stops[i] : null;
    for (let h = 0; h < heads; h++) {
      // beside each other (the third and fourth behind them), or in file
      const r = roll(key, 0x90, h), r2 = roll(key, 0x91, h), sway = 0.07 * Math.sin(t * (0.7 + 0.5 * r) + 40 * r2);
      let o = 0, l = 0;
      if (heads > 1) (o = (h & 1 ? -0.35 : 0.35) * (heads === 3 && h === 2 ? 0.2 : 1) * (1 - file)), (l = -(h >> 1) * 0.95 + (r - 0.5) * 0.24), (l += (-FILE_OF * h - l) * file);
      o += sway * (1 - still);
      // (out of the wall, into the wall; who stands with others does so where they stand, not behind them on the way: near the stairs he sank into the pavement)
      const along = d + l * (1 - still), s0 = along - this.deep, s1 = this.s[n - 1] - this.deep - along, s = Math.min(s0, s1);
      const stairs = (this.stairs & (s0 < s1 ? 1 : 2)) > 0;
      if (s <= (stairs ? -INSIDE - WELL : -INSIDE)) continue;
      // (who walks behind walks on the way too: round the corner, not across it)
      if (heads > 1) this.where(along, spot);
      const { x, z, tx, tz, left, right } = spot;
      // (to others the two beside each other are one, and so are those who stand together: its middle and half its breadth)
      let X = tz * o, Z = -tx * o, head = 0, fx = tx, fz = tz, mx = 0, mz = 0, half = heads > 1 && (heads !== 3 || h < 2) ? 0.35 * (1 - file) : 0;
      if (at && still) {
        (fx = at.fx), (fz = at.fz);
        let px = 0, pz = 0, qx = 0, qz = 0, wide = 0;
        if (at.circle) {
          // round a common middle, each turned to it, now and then to one more than to the other
          const w = 6.2832 * (h / heads + roll(key, 0x92, 0)) + (r - 0.5) * 0.3, R = heads === 2 ? 0.46 : ROUND;
          (px = Math.sin(w) * R), (pz = Math.cos(w) * R), (fx = -px / R), (fz = -pz / R), (wide = R);
          head = 0.45 * Math.sin(t * (0.23 + 0.2 * r) + 30 * r2) * (heads > 2 ? 1 : 0.5);
        } else {
          // in a row, each a little askew: who waits by himself up to 40° off, the two of a pair half turned to each other
          const u = 2 * r - 1, q = heads > 1 ? (h & 1 ? 1 : -1) * (0.12 + 0.6 * r) : u * (0.34 + 0.5 * Math.abs(u)), c = 1 / Math.sqrt(1 + q * q), w = q * c, side = heads > 1 ? (h & 1 ? -0.33 : 0.33) : 0, behind = -(h >> 1) * 0.7;
          (px = fz * side + fx * behind), (pz = -fx * side + fz * behind), (qx = fx * behind), (qz = fz * behind), (wide = heads > 1 ? 0.33 : 0);
          [fx, fz] = [fx * c + fz * w, fz * c - fx * w];
          head = (at.mode === MODE.wait ? 0.5 : 0.12) * Math.sin(t * (0.19 + 0.17 * r) + 30 * r2);
        }
        (X += (px - X) * still), (Z += (pz - Z) * still), (mx += (qx - mx) * still), (mz += (qz - mz) * still), (half += (wide - half) * still);
        // (he turns the shorter way round, evenly)
        const c = tx * fx + tz * fz, side = Math.atan2(tz * fx - tx * fz, c) * faced, sn = Math.sin(side), cs = Math.cos(side);
        (fx = tx * cs + tz * sn), (fz = tz * cs - tx * sn);
      } else if (heads > 1 && !file) {
        // (who walks beside somebody looks at him at times)
        const w = Math.sin(t * (0.11 + 0.05 * r) + 50 * r2);
        head = w > 0.4 ? (o > 0 ? -1 : 1) * 0.7 * soft((w - 0.4) / 0.4) : 0;
      }
      out.add(this.id + h, x + X + this.x0, z + Z + this.z0, tx, tz, v, Math.max(0, left - half), Math.max(0, right - half), o, x + mx + this.x0, z + mz + this.z0, half, still, fx, fz, still > 0.5 && at ? at.mode : MODE.walk, this.kinds[h], atDoor(s, stairs), head * (at ? still : 1), on ? 1 : 0, at ? at.room : 9, sunkAt(s, stairs), Math.min(1, Math.max(0, (s - 0.3) / 0.6)), this);
    }
  }
}
/** a place on a way (`Party.where`) */
const spot = { x: 0, z: 0, tx: 0, tz: 0, left: 0, right: 0, file: 0, on: 0 };
const soft = (f: number) => (f <= 0 ? 0 : f >= 1 ? 1 : f * f * (3 - 2 * f));
const EMPTY = new Float32Array(0), SHORT = new Int16Array(0);

/** when somebody who comes to a crossing at `t` and needs `need` s to get over may step off (s of the clock); −1 = never. `on`: he is on his way over already (and goes on while it blinks) */
export function stepOff(c: { cycle: number; offset: number; split: number }, phase: number, t: number, need: number, on = false) {
  const from = phase ? c.cycle * c.split : 0, end = green(c, phase);
  if (need > end || end < BLINK + 2) return -1;
  const at = (((t + c.offset - from) % c.cycle) + c.cycle) % c.cycle;
  return at + need <= end && (on || at < end - BLINK) ? t : t + c.cycle - at;
}
/** a piece of a crossing with a light of its own (m from the kerb one comes from) */
interface Part {
  signal: number;
  from: number;
  to: number;
}
/** a crossing's pieces, seen from the end one comes from; whether one can wait between them */
const partsOf = ({ signal, then }: Link, back: boolean, len: number): Part[] => (signal < 0 ? [] : !then ? [{ signal, from: 0, to: len }] : back ? [{ signal: then.signal, from: 0, to: len - then.to }, { signal, from: len - then.from, to: len }] : [{ signal, from: 0, to: then.from }, { signal: then.signal, from: then.to, to: len }]);
const halts = ({ then }: Link) => then !== undefined && then.to - then.from >= HALT;

/** m from a level crossing's middle to the arms on either side of it: they stand where the survey's streets had room for them */
function arms(c: Crossing, sheet: (i: number, j: number) => Sheet | null): [number, number] {
  const out: [number, number] = [c.deep, c.deep], I = Math.floor(c.x / TILE), J = Math.floor(c.z / TILE);
  for (let j = J - 1; j <= J + 1; j++) for (let i = I - 1; i <= I + 1; i++) {
    const p = Math.floor(i / PER), q = Math.floor(j / PER), t = sheet(p, q)?.tiles[(j - q * PER) * PER + i - p * PER];
    for (const o of t?.props ?? []) if (o.t === PROP.gate) {
      const x = i * TILE + o.x / 100 - c.x, z = j * TILE + o.z / 100 - c.z, a = x * c.dx + z * c.dz, b = z * c.dx - x * c.dz, d = a < 0 ? -a : a;
      if (d < c.deep + ALONG && b * b < (c.wide + ALONG) * (c.wide + ALONG)) out[a < 0 ? 0 : 1] = Math.max(out[a < 0 ? 0 : 1], d + 0.2);
    }
  }
  return out;
}

export class Region {
  readonly ground: Ground;
  readonly ways: Ways;
  readonly doors: Door[] = [];
  readonly stands: Stand[] = [];
  /** by sample: the doors there */
  private readonly at = new Map<number, number[]>();
  /** the doors and the places to stand on this sheet, that is those people of this region come from */
  private readonly own: number[] = [];
  private readonly mine: number[] = [];
  /** people a metre of the line, how much of a station's crowd they are; on the average of the next 40 m either way */
  readonly many: Float32Array;
  readonly station: Float32Array;
  /** by link: how much a crossing with a light draws the people (0 … 1: from full pavement to full pavement), how fast one has to walk to get over (m/s); by its ends: people a second who come to cross there by night */
  private readonly full: Float32Array;
  readonly brisk: Float32Array;
  /** by link: the share of those who would take it that it has room for */
  private readonly room: Float32Array;
  readonly come: Float32Array;
  private readonly on: Float32Array;
  private readonly back: Float32Array;
  /** steps to where the strip ends, along the line and against it */
  private readonly restOn: Int16Array;
  private readonly restBack: Int16Array;
  /** the level crossings on its ground that shut for their trains: which, the middle (m from the window's corner), how it lies (`Crossing`), and from there to the arms on this side of it and on the other (m) */
  private readonly gates: { no: number; x: number; z: number; dx: number; dz: number; deep: number; wide: number; arms: [number, number] }[] = [];
  /** by sample: the place where people stand there (index + 1) */
  private readonly spot: Int32Array;
  private readonly seed: number;
  /** those under way, and up to which second they are thought of */
  readonly parties: Party[] = [];
  /** by source (the doors of this sheet, then the places where one stands): up to which second its people are thought of */
  private known = new Float64Array(0);
  private hour = '';

  constructor(readonly i: number, readonly j: number, sheet: (i: number, j: number) => Sheet | null, private readonly streets: Streets, places: Places, private readonly crossings: LevelCrossings | null = null) {
    this.ground = new Ground(i, j, sheet, streets);
    this.ways = new Ways(this.ground, streets);
    this.seed = Math.imul(i + 512, 1024) + j + 512;
    crossings?.list.forEach((c, no) => {
      const x = c.x - this.ground.x0, z = c.z - this.ground.z0;
      if (x > 0 && z > 0 && x < SIDE && z < SIDE) this.gates.push({ no, x, z, dx: c.dx, dz: c.dz, deep: c.deep, wide: c.wide, arms: arms(c, sheet) });
    });
    ({ many: this.many, station: this.station } = places.crowd(this.ground, this.ways));
    (this.restOn = new Int16Array(this.ways.n)), (this.restBack = new Int16Array(this.ways.n)), (this.spot = new Int32Array(this.ways.n));
    (this.on = this.ahead(1, this.restOn)), (this.back = this.ahead(-1, this.restBack));
    const { links } = this.ways, { controllers } = streets.roads;
    (this.full = new Float32Array(links.length)), (this.brisk = new Float32Array(links.length)), (this.room = new Float32Array(links.length).fill(1)), (this.come = new Float32Array(2 * links.length));
    links.forEach((l, i) => {
      if (l.signal < 0) return;
      const parts = partsOf(l, false, far(l.bx - l.ax, l.bz - l.az)), needs = (from: number, to: number, s: number) => (to - from + 1.2) / (s - 5.5), greens = parts.map((p) => green(controllers[p.signal >> 1], p.signal & 1));
      this.full[i] = Math.min(1, Math.max(0, (Math.min(Math.max(this.on[l.g], this.back[l.g]), Math.max(this.on[l.h], this.back[l.h])) - DRAWS[0]) / (DRAWS[1] - DRAWS[0]))) * (halts(l) ? 0.5 : 1) * Math.min(1, (0.4 + l.wide) / 8);
      this.brisk[i] = halts(l) ? Math.max(...parts.map((p, k) => needs(p.from, p.to, greens[k]))) : needs(0, parts[parts.length - 1].to, Math.min(...greens));
    });
    this.open();
    this.stand();
    this.squares(places, sheet(i, j));
    this.ground.forget();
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
    const { ground, ways: w, doors, seed, many } = this, use: number[] = [];
    const add = (d: Door, much: number) => {
      use.push(much);
      const at = this.at.get(d.g);
      if (at) at.push(doors.length);
      else this.at.set(d.g, [doors.length]);
      doors.push(d);
    };
    // (the way out of it: from half a metre before it on, over no carriageway but the edge its strip lies on)
    const clear = (x: number, z: number, ux: number, uz: number, long: number) => {
      for (let d = 0.8; d < long; d += 0.4) for (let o = -0.45; o < 0.5; o += 0.45) {
        const X = x + ux * d + uz * o, Z = z + uz * d - ux * o, k = ground.kindAt(X, Z), bare = walked(k) || (k === GROUND.road && (d > long - 1.2 || !ground.inUse(X, Z)));
        if ((!bare && (d > 1.5 || !o)) || (!o && ground.clear(X, Z) < (d > 1.5 ? 0.45 : 0.3))) return false;
      }
      // (and no post right before it)
      for (let d = 0.1; d < 0.8; d += 0.3) if (ground.clear(x + ux * d, z + uz * d, BODY.wall) < 0.42 && ground.kindAt(x + ux * d, z + uz * d) !== BUILT) return false;
      return true;
    };
    for (let r = 0; r < w.twins; r++) for (let g = w.at[r], wait = 2 + 5 * roll(seed, r, 11); g < w.at[r + 1]; g++) {
      if (--wait > 0 || w.a[g] > w.b[g]) continue;
      const px = w.x[g], pz = w.z[g], nx = w.nx[g], nz = w.nz[g], m = ground.front(px, pz, nx, nz, w.hi[g] - 0.2, w.hi[g] + COURT);
      if (m < 0) continue;
      const k = ground.hit, h = ground.houses[ground.house[k]], b = ground.body, court = m - w.hi[g] > BEHIND;
      // (nobody goes through the closed gate of a front yard either: who lives there is at home)
      if ((court && (h.use === USE.house || h.use === USE.works || h.use === USE.factory)) || ground.yard(px, pz, nx, nz, w.hi[g] - 0.2, w.hi[g] + COURT) > YARD) continue;
      const dx = b[5 * k + 2] - b[5 * k], dz = b[5 * k + 3] - b[5 * k + 1], L = far(dx, dz);
      // a front to the street, not met at a flat angle, and not its corner
      const X = px + nx * m, Z = pz + nz * m;
      if (!h.walls[ground.wall[k]]?.street || L < 1.6 || !clear(X, Z, -nx, -nz, m - w.hi[g]) || sq(dx * nx + dz * nz) > 0.3 * L * L || Math.min(far(X - b[5 * k], Z - b[5 * k + 1]), far(X - b[5 * k + 2], Z - b[5 * k + 3])) < 0.6) continue;
      // (in a corner the rays draw together)
      const near = doors[doors.length - 1];
      if (near && far(near.x - X, near.z - Z) < APART) continue;
      const door = { g, x: X, z: Z, ux: -nx, uz: -nz, deep: m, rate: 0, station: this.station[g], stairs: false };
      const threshold = ground.threshold(k, X, Z);
      add(threshold ? { ...door, threshold } : door, h.use === USE.transport ? STATION : 1);
      wait = court ? 14 + 10 * roll(seed, g, 12) : many[g] > 0.12 ? 4 + 3 * roll(seed, g, 12) : 6 + 6 * roll(seed, g, 12);
    }
    for (const s of ground.stairs) {
      // (one comes up out of the open end, if nothing stands in it (here and there two of them were surveyed into each other): onto the strip before it)
      let best = -1, least = 10 * 10;
      if ([-0.8, -0.4, 0, 0.5].some((q) => ground.clear(s.x - s.dx * q, s.z - s.dz * q) < 0.35)) continue;
      for (let q = 1; q <= 4; q++) {
        const x = s.x - s.dx * q, z = s.z - s.dz * q;
        if (ground.clear(x, z) < 0.35) break;
        for (const [ux, uz] of [[s.dz, -s.dx], [-s.dz, s.dx], [s.dx, s.dz], [-s.dx, -s.dz]]) {
          const g = w.nearest(x, z, 9, ux, uz, 0.6);
          if (g < 0) continue;
          const o = Math.min(w.hi[g], Math.max(w.lo[g], (x - w.x[g]) * w.nx[g] + (z - w.z[g]) * w.nz[g])), d = sq(w.x[g] + w.nx[g] * o - x) + sq(w.z[g] + w.nz[g] * o - z) + q;
          if (d < least) (least = d), (best = g);
        }
      }
      if (best >= 0) add({ g: best, x: s.x + s.dx * (DOWN - 0.3), z: s.z + s.dz * (DOWN - 0.3), ux: -s.dx, uz: -s.dz, deep: 0, rate: 0, station: Math.max(0.8, this.station[best]), stairs: true }, STAIRS);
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
        for (let i = i0; i < on.length && on[i] <= k + R; i += 2) sum += use[on[i + 1]];
        const people = 4 * (many[g] + (w.twin[g] < 0 ? 0 : many[w.twin[g]]));
        for (let i = i0; i < on.length && on[i] <= k + R; i += 2) share[on[i + 1]] += (people * use[on[i + 1]]) / sum;
      }
    }
    // (once more where more would meet on a crossing than it has room for)
    for (let turn = 0; turn < 3; turn++) {
      doors.forEach((d, q) => void (d.rate = (share[q] * (1 - STANDING)) / (MEAN * HEADS)));
      this.flow();
      if (!this.crowded()) break;
    }
    doors.forEach((d, q) => d.rate > 1e-6 && this.inside(d.x, d.z) && this.own.push(q));
  }

  /**
   * Whoever comes out of a door walks on, over a crossing perhaps, and is one of the people of another street: how often
   * they must come so that every place has as many as it should follows from a few ways out of the doors, as dice draw them. Where there are too few, the doors whose people come by there are given more, and the other way round.
   */
  private flow() {
    const { ways: w, doors, many } = this, M = SIDE / COUNT, E = SIDE / GROUP, cell = (g: number) => Math.floor(w.z[g] / COUNT) * M + Math.floor(w.x[g] / COUNT);
    const want = new Float64Array(M * M), got = new Float64Array(M * M), over = new Float64Array(E * E), all = new Float64Array(E * E), at = [0], cells: number[] = [], secs: number[] = [], cross: number[] = [];
    for (let g = 0; g < w.n; g++) if (w.a[g] <= w.b[g] && w.x[g] > 0 && w.z[g] > 0 && w.x[g] < SIDE && w.z[g] < SIDE) want[cell(g)] += many[g] * (1 - STANDING);
    const spend = (c: number, s: number) => {
      const k = cells.length - 1;
      if (k >= at[at.length - 1] && cells[k] === c) secs[k] += s;
      else cells.push(c), secs.push(s);
    };
    const group = (d: Door) => Math.min(E - 1, Math.max(0, Math.floor(d.z / GROUP))) * E + Math.min(E - 1, Math.max(0, Math.floor(d.x / GROUP)));
    for (const d of doors) if (d.rate > 1e-6) all[group(d)]++;
    const tries = doors.map((d) => (d.rate > 1e-6 ? Math.min(12, Math.ceil(TRIES / all[group(d)])) : 0));
    doors.forEach((_, q) => {
      for (let k = 0; k < tries[q]; k++) {
        const legs = this.way(q, Math.imul(this.seed ^ Math.imul(q, 0x9e3779b1), 0x5bd1e995) ^ (0x7fff0000 + k), PACE, -1e18, -1e18);
        for (const l of legs ?? []) {
          let g = l.g;
          for (let i = 0; i < l.n; i++) spend(cell(g), 1 / PACE / tries[q]), (g = w.step(g, l.dir));
          // (at a light as long as one waits there on the average)
          if (l.link >= 0 && w.links[l.link].signal >= 0) spend(cell(g), (0.25 * RED) / tries[q]);
          if (l.link >= 0 && w.links[l.link].kind === LINK.zebra) cross.push(q, 2 * l.link + (l.back ? 1 : 0));
        }
      }
      at.push(cells.length);
    });
    for (let round = 0; round < ROUNDS; round++) {
      got.fill(0), over.fill(0), all.fill(0);
      doors.forEach((d, q) => {
        for (let k = at[q]; k < at[q + 1]; k++) got[cells[k]] += d.rate * HEADS * secs[k];
      });
      doors.forEach((d, q) => {
        const e = group(d);
        for (let k = at[q]; k < at[q + 1]; k++) (over[e] += d.rate * secs[k] * Math.min(4, (want[cells[k]] + 0.02) / (got[cells[k]] + 0.02))), (all[e] += d.rate * secs[k]);
      });
      for (const d of doors) {
        const e = group(d);
        if (all[e] > 0) d.rate *= over[e] / all[e];
      }
    }
    this.come.fill(0);
    for (let k = 0; k < cross.length; k += 2) this.come[cross[k + 1]] += (doors[cross[k]].rate * HEADS) / tries[cross[k]];
  }
  /** Whether more people gather at a crossing during its red than can go over it; fewer take it then. */
  private crowded() {
    const { ways: { links }, come, room, streets: { roads: { controllers } } } = this;
    let some = false;
    links.forEach((l, i) => {
      if (l.signal < 0) return;
      const c = controllers[l.signal >> 1], many = MORE * (come[2 * i] + come[2 * i + 1]) * (c.cycle - green(c, l.signal & 1) + BLINK), most = Math.min(FRONT_OF * l.wide, 10 + PACKED * l.wide * far(l.bx - l.ax, l.bz - l.az));
      if (many > 1.15 * most) (room[i] *= Math.max(0.2, most / many)), (some = true);
    });
    return some;
  }

  /**
   * The places where people stop: beside the strips if there is room, else at their inner side; one at most to a cell of
   * the town's own grid, so that the regions beside this one find the same ones at the same times (whose walkers go round
   * them: `arc`), and none near another.
   */
  private stand() {
    const { ground: { x0, z0 }, ways: w, stands, spot, many, station } = this, M = Math.ceil(SIDE / SPOT) + 1, ci = Math.floor(x0 / SPOT), cj = Math.floor(z0 / SPOT);
    const best = new Int32Array(M * M).fill(-1), least = new Float64Array(M * M).fill(2.5 * 2.5), at = (c: number, k: number, n: number) => (c + 0.3 + 0.4 * n) * SPOT - (k ? z0 : x0);
    for (let g = 0; g < w.at[w.twins]; g++) {
      if (w.a[g] > w.b[g] || w.sort[g] === SORT.edge || w.hi[g] - w.lo[g] < 1.7) continue;
      const i = Math.floor((w.x[g] + x0) / SPOT), j = Math.floor((w.z[g] + z0) / SPOT), k = (j - cj) * M + i - ci, dx = at(i, 0, roll(i, j, 0x21)) - w.x[g], dz = at(j, 1, roll(i, j, 0x22)) - w.z[g], d = dx * dx + dz * dz;
      if (k >= 0 && k < M * M && d < least[k]) (least[k] = d), (best[k] = g);
    }
    const found: { s: Stand; x: number; z: number; dice: number; own: boolean }[] = [], row = new Map<number, typeof found>();
    for (let k = 0; k < M * M; k++) {
      const g = best[k], i = ci + (k % M), j = cj + Math.floor(k / M);
      if (g < 0 || roll(i, j, 0x23) >= Math.min(0.85, many[g] * STANDING * 1.6 * (1 + station[g]) * SPOT)) continue;
      const wall = this.ground.front(w.x[g], w.z[g], w.nx[g], w.nz[g], w.hi[g] - 0.2, w.hi[g] + 4), d = roll(i, j, 0x24);
      // (before a window one looks at it, elsewhere one talks, or reads what the telephone says)
      const mode = wall > 0 && d < 0.35 ? MODE.look : d < 0.65 ? MODE.talk : MODE.phone, talk = mode === MODE.talk, past = talk ? ROUND + 0.7 : 0.8, most = w.b[g] - (talk ? ROUND + 0.1 : 0.1), o = mode === MODE.look ? most : Math.min(most, w.hi[g] + past + 0.6 * roll(i, j, 0x27));
      // (somebody must get past them)
      if (o - past < w.lo[g] + 0.1) continue;
      const q = { s: { g, o, mode, past, station: station[g], slot: 260 + 200 * roll(i, j, 0x25), key: Math.imul(i, 0x9e3779b1) ^ Math.imul(j, 0x85ebca6b) }, x: w.x[g] + w.nx[g] * o, z: w.z[g] + w.nz[g] * o, dice: roll(i, j, 0x26), own: this.inside(at(i, 0, roll(i, j, 0x21)), at(j, 1, roll(i, j, 0x22))) };
      const cell = Math.floor(q.z / ALONE) * 4096 + Math.floor(q.x / ALONE), beside = row.get(cell);
      found.push(q);
      if (beside) beside.push(q);
      else row.set(cell, [q]);
    }
    for (const q of found) {
      const a = Math.floor(q.x / ALONE), b = Math.floor(q.z / ALONE);
      let alone = true;
      for (let j = b - 1; j <= b + 1; j++) for (let i = a - 1; i <= a + 1; i++) for (const p of row.get(j * 4096 + i) ?? []) if (p !== q && p.dice > q.dice && (p.x - q.x) * (p.x - q.x) + (p.z - q.z) * (p.z - q.z) < ALONE * ALONE) alone = false;
      if (!alone) continue;
      stands.push(q.s);
      if (q.own) this.mine.push(stands.length - 1);
      for (let e = -2; e <= 2; e++) {
        const g = w.step(q.s.g, e);
        if (g >= 0) spot[g] = stands.length;
      }
    }
  }
  /**
   * The places on open ground (`SQUARES`) where people wait for somebody, talk, or read what the telephone says: away from
   * the strips, so nobody else walks there, and each belongs to the sheet it lies on alone. They come over the open
   * ground from the nearest strip they are seen from, and go back there.
   */
  private squares(places: Places, sheet: Sheet | null) {
    const { ground, ways: w, stands } = this, { x0, z0 } = ground, found: { s: Stand; dice: number }[] = [];
    let cars: Float32Array | null = null;
    const open = (x: number, z: number, room: number) => {
      const k = ground.kindAt(x, z);
      return paved(k) && ground.clear(x, z) >= room;
    };
    // (from a car's middle and along it: 4.7 × 1.9 m, and a step round it)
    const parked = (x: number, z: number) => {
      if (ground.kindAt(x, z) !== GROUND.tarred) return false;
      cars ??= sheet ? places.parked(sheet) : new Float32Array(0);
      for (let i = 0; i < cars.length; i += 4) {
        const dx = x + x0 - cars[i], dz = z + z0 - cars[i + 1];
        if (dx * dx + dz * dz > 25) continue;
        const [s, c] = heading(Math.round((cars[i + 2] * 128) / 3.141592653589793)), f = dx * s + dz * c, r = dx * c - dz * s;
        if (f < 3.2 && f > -3.2 && r < 1.9 && r > -1.9) return true;
      }
      return false;
    };
    for (const [X, Z, R, many, station] of SQUARES) {
      if (X + R < x0 || Z + R < z0 || X - R > x0 + SIDE || Z - R > z0 + SIDE) continue;
      for (let j = Math.floor((Z - R) / OPEN); j * OPEN < Z + R; j++) for (let i = Math.floor((X - R) / OPEN); i * OPEN < X + R; i++) {
        const x = (i + 0.1 + 0.8 * roll(i, j, 0x32)) * OPEN - x0, z = (j + 0.1 + 0.8 * roll(i, j, 0x33)) * OPEN - z0;
        if (roll(i, j, 0x31) >= (many / STAND) * OPEN * OPEN || !this.inside(x, z) || (x + x0 - X) * (x + x0 - X) + (z + z0 - Z) * (z + z0 - Z) > R * R || !open(x, z, 1)) continue;
        if (!RING.every(([a, b]) => open(x + a, z + b, 0.2)) || parked(x, z)) continue;
        // the nearest place on a strip he comes from in a straight line, and out of others' way there
        let g = -1, off = 0, ux = 0, uz = 0;
        for (const [q, d] of w.around(x, z, OUT)) {
          const o = w.hi[q], dx = w.x[q] + w.nx[q] * o - x, dz = w.z[q] + w.nz[q] * o - z, L = far(dx, dz), across = (x - w.x[q]) * w.nx[q] + (z - w.z[q]) * w.nz[q];
          if (d < 1 || (across < o + 1.3 && L < 3)) break;
          if (w.sort[q] === SORT.edge || L < 1.4 || !(this.on[q] + this.back[q])) continue;
          let free = true;
          for (let s = 0.6; s < L && free; s += 0.4) free = open(x + (dx / L) * s, z + (dz / L) * s, 0.45) && !parked(x + (dx / L) * s, z + (dz / L) * s);
          if (free) {
            (g = q), (off = L), (ux = dx / L), (uz = dz / L);
            break;
          }
        }
        if (g < 0) continue;
        const d = roll(i, j, 0x34), mode = d < 0.42 ? MODE.talk : d < 0.8 ? MODE.phone : MODE.wait, [fx, fz] = heading(Math.floor(256 * roll(i, j, 0x35)));
        found.push({ s: { g, o: w.hi[g], mode, past: 0.8, station, slot: 420 + 200 * roll(i, j, 0x36), key: Math.imul(i, 0x9e3779b1) ^ Math.imul(j, 0x85ebca6b) ^ 0x5bd1e995, out: { x, z, fx: ux * 0.3 + fx, fz: uz * 0.3 + fz, far: off } }, dice: roll(i, j, 0x37) });
      }
    }
    for (const { s, dice } of found) if (found.every((q) => q.s === s || q.dice < dice || far(q.s.out!.x - s.out!.x, q.s.out!.z - s.out!.z) >= ASIDE)) stands.push(s), this.mine.push(stands.length - 1);
  }
  /** Whether somebody comes to a place in its slot `k`, and how long he stays there from when on (s of the clock). */
  private held(s: Stand, k: number, hour: string): readonly [number, number] | null {
    const n = Math.floor(k % 0x3fffffff), r = (c: number) => roll(s.key, 0x79 + 16 * c, n);
    if (s.out) {
      if (r(0) >= 0.9 * hourly(hour, s.station)) return null;
      const lasts = (s.slot - 80) * (0.5 + 0.5 * r(6));
      return [k * s.slot + 25 + (s.slot - 70 - lasts) * r(8), lasts];
    }
    if (r(0) >= 0.75 * hourly(hour, s.station)) return null;
    const lasts = Math.min(s.slot - 60, s.mode === MODE.talk ? 60 + 150 * r(6) : 25 + 130 * r(6) * r(7));
    return [k * s.slot + 15 + (s.slot - 45 - lasts) * r(8), lasts];
  }

  /** Everybody who can be within `r` m of a place at `t` (s of the shared clock), or within `lead` s after it, is in `parties` after this. */
  think(t: number, lead: number, hour: string, x: number, z: number, r: number) {
    const { parties, doors, stands, own, mine, ways: w, ground: { x0, z0 } } = this, until = t + lead, m = own.length;
    if (hour !== this.hour || !this.known.length) (parties.length = 0), (this.known = new Float64Array(m + mine.length).fill(-1e18)), (this.hour = hour);
    let k = 0;
    for (const p of parties) if (p.end > t - KEPT && (!p.plan || !p.near(x, z, r) || this.lay(p, t, hour))) parties[k++] = p;
    parties.length = k;
    const { known } = this, X = x - x0, Z = z - z0, R = (r + AWAY) * (r + AWAY);
    for (let i = 0; i < m + mine.length; i++) {
      if (known[i] >= until && known[i] < until + KEPT) continue;
      const s = i < m ? null : stands[mine[i - m]], d = i < m ? doors[own[i]] : null, a = d ? d.x : w.x[s!.g], b = d ? d.z : w.z[s!.g];
      if ((a - X) * (a - X) + (b - Z) * (b - Z) > R) continue;
      const q = d ? own[i] : 0x4000 + i - m;
      // (thought of before, and since then no longer than some seconds ago: on from there)
      const since = Math.max(t - (d ? LONGEST : STAYED), known[i] > until ? -1e18 : known[i]);
      if (known[i] > until) for (let j = parties.length - 1; j >= 0; j--) if (parties[j].source === q) parties.splice(j, 1);
      // (the slots whose time came since the last call, and in which somebody comes)
      const slot = d ? FULL / d.rate : s!.slot, a0 = since + (d ? 0 : EARLY), b0 = until + (d ? 0 : EARLY), full = d ? FULL * hourly(hour, d.station) : 1, dice = this.seed ^ Math.imul(q, 0x9e3779b1);
      for (let k = Math.floor(a0 / slot) - 1; k * slot < b0; k++) {
        const n = Math.floor(k % 0x3fffffff), at = d ? (k + roll(dice, n, 1)) * slot : k * slot;
        if (at <= a0 || at > b0 || (d && roll(dice, n, 2) >= full)) continue;
        const when = d ? null : this.held(s!, k, hour), p = d ? this.party(q, n, at, t) : when && this.stay(s!, q, n, when, t);
        if (p && (!p.near(x, z, r) || this.lay(p, t, hour))) (p.source = q), parties.push(p);
      }
      known[i] = until;
    }
  }

  /** the number by which everybody knows a party */
  private name(q: number, k: number) {
    return (((((this.i & 3) << 2) | (this.j & 3)) << 28) | ((q & 0x7fff) << 13) | ((k & 0x7ff) << 2)) >>> 0;
  }
  /** Who they are: how many, what sort, how fast. */
  private who(p: Party, key: number, station: number, life: number) {
    const r = (c: number) => roll(key, 0x77, c), many = r(1);
    p.key = key;
    p.heads = many < 0.64 - 0.1 * life ? 1 : many < 0.89 - 0.05 * life ? 2 : many < 0.97 - 0.02 * life ? 3 : 4;
    // (0.9 to 1.6 m/s, most of them between 1.1 and 1.5: two throws of the dice; with three they all walked at one speed)
    let v = 0.86 + (0.84 * (r(2) + r(3))) / 2;
    const sort = r(5);
    // (whoever is out together is of a sort)
    const kind = sort < 0.09 ? KIND.older : sort < 0.24 + 0.2 * station ? KIND.office : sort < 0.36 ? KIND.student : sort < 0.375 && p.heads === 1 ? KIND.rider : sort < 0.4 + 0.35 * life ? KIND.out : KIND.casual;
    for (let m = 0; m < p.heads; m++) p.kinds.push(m && r(10 + m) < 0.3 && kind !== KIND.older ? KIND.casual : kind);
    if (kind === KIND.older) v *= 0.82;
    if (p.heads > 1) v *= p.heads > 2 ? 0.86 : 0.92;
    p.v = Math.min(1.75, Math.max(0.8, v));
  }

  /** Which way somebody goes who steps out of door `q` at `at` and walks `v` m/s; null when there is none, or when he is gone by `now` whatever it is. */
  private way(q: number, key: number, v: number, at: number, now: number) {
    const { g, station } = this.doors[q], on = this.on[g], sum = on + this.back[g], lights = roll(key, 0x78, 3), most = lights < NONE - 0.3 * station ? 0 : lights < ONCE ? 1 : 2, plan = v * (55 + 170 * roll(key, 0x78, 1));
    if (!sum || at + (1.35 * (1.35 * plan + 60) + 60) / v + (most + 1) * RED + (this.gates.length ? BARRED : 0) < now) return null;
    return this.route(g, roll(key, 0x78, 2) * sum < on ? 1 : -1, plan, key, q, most);
  }
  /** A party that steps out of door `q` at `at`; null when it finds no way or is gone by `now`. */
  private party(q: number, k: number, at: number, now: number): Party | null {
    const door = this.doors[q], key = Math.imul(this.seed ^ Math.imul(q, 0x9e3779b1), 0x5bd1e995) ^ k, p = new Party(this.ground.x0, this.ground.z0);
    this.who(p, key, door.station, Math.min(1, this.many[door.g] * 3));
    const legs = this.way(q, key, p.v, at, now);
    if (!legs) return null;
    (p.id = this.name(q, k)), (p.start = at);
    return this.plan(p, { legs, from: door, to: this.doors[this.end.door], stand: null }, now);
  }
  /** A party that stands at a place, `when[1]` s from `when[0]` on. */
  private stay(s: Stand, q: number, k: number, when: readonly [number, number], now: number): Party | null {
    const { ways: w } = this, key = Math.imul(this.seed ^ Math.imul(q, 0x9e3779b1), 0x5bd1e995) ^ k, r = (c: number) => roll(key, 0x79, c), p = new Party(this.ground.x0, this.ground.z0);
    if (s.out) return this.meet(p, s, q, k, when, now);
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
    this.who(p, key, s.station, Math.min(1, this.many[s.g] * 3));
    if (s.mode === MODE.talk) (p.heads = r(3) < 0.72 ? 2 : 3), (p.kinds = Array.from({ length: p.heads }, () => p.kinds[0]));
    else if (p.heads > 2) (p.heads = 2), (p.kinds.length = 2);
    // (after it on the way they came, or back)
    const on = r(4) < 0.8 ? dir : -dir, legs = this.route(s.g, on, p.v * (30 + 110 * r(5)), key, from, r(7) < NONE ? 0 : 1);
    if (!legs) return null;
    legs.unshift({ g: this.doors[from].g, n: steps, dir, link: -1, back: false });
    (p.id = this.name(q, k)), (p.start = when[0]);
    return this.plan(p, { legs, from: this.doors[from], to: this.doors[this.end.door], stand: { s, lasts: when[1], after: 0, until: 0 } }, now);
  }
  /**
   * A party that waits, or talks, out on open ground: from somewhere round it, over a crossing if need be. Few squares have a
   * door beside them, so the way there is one that leads away from it, gone backwards; what the lights cost it on the way it
   * stands there the less, for the place is somebody else's after it.
   */
  private meet(p: Party, s: Stand, q: number, k: number, when: readonly [number, number], now: number): Party | null {
    const { ways: w, end } = this, key = Math.imul(this.seed ^ Math.imul(q, 0x9e3779b1), 0x5bd1e995) ^ k, r = (c: number) => roll(key, 0x79, c);
    this.who(p, key, s.station, Math.min(1, this.many[s.g] * 3));
    if (s.mode === MODE.talk) (p.heads = r(3) < 0.52 ? 2 : 3), (p.kinds = Array.from({ length: p.heads }, () => p.kinds[0]));
    else (p.heads = 1), (p.kinds.length = 1);
    const way = (c: number, not: number) => {
      for (let turn = 0; turn < 4; turn++) {
        const legs = this.route(s.g, r(c) < 0.5 === (turn & 1) < 1 ? 1 : -1, p.v * (25 + 95 * r(c + 1 + turn)), key ^ (c + turn), not, r(c + 5) < NONE / 2 ? 0 : 1);
        if (legs) return legs;
      }
      return null;
    };
    const out = way(20, -1), from = end.door, legs = out && way(30, from);
    if (!out || !legs) return null;
    const to = this.doors[end.door], come: Leg[] = [];
    let long = this.doors[from].deep + s.out!.far, held = 0;
    for (let i = out.length - 1; i >= 0; i--) {
      const { g, n, dir } = out[i], before = i ? out[i - 1] : null, l = before ? w.links[before.link] : null;
      come.push({ g: w.step(g, dir * n), n, dir: -dir, link: before ? before.link : -1, back: before ? !before.back : false });
      long += n;
      if (l) (long += far(l.bx - l.ax, l.bz - l.az)), (held += l.signal < 0 ? 0 : halts(l) ? 2 : 1);
    }
    const lead = long / p.v + 0.3 * RED * held;
    if (lead > EARLY - 30) return null;
    (p.id = this.name(q, k)), (p.start = when[0] - lead);
    return this.plan(p, { legs: [...come, ...legs], from: this.doors[from], to, stand: { s, lasts: when[1], after: come.length - 1, until: when[0] + when[1] } }, now);
  }
  /** Notes how a party will go; null when it is gone by `now` whatever happens on the way. */
  private plan(p: Party, plan: Plan, now: number): Party | null {
    const { ways: w, streets: { roads: { controllers } } } = this, { box } = p, M = 14;
    let steps = 0, held = 0;
    (box[0] = box[1] = 1e9), (box[2] = box[3] = -1e9);
    const see = (g: number) => {
      const x = w.x[g] + p.x0, z = w.z[g] + p.z0;
      if (x - M < box[0]) box[0] = x - M;
      if (z - M < box[1]) box[1] = z - M;
      if (x + M > box[2]) box[2] = x + M;
      if (z + M > box[3]) box[3] = z + M;
    };
    for (const l of plan.legs) {
      steps += l.n;
      if (l.link >= 0) (steps += 20), (held += w.links[l.link].signal >= 0 ? controllers[w.links[l.link].signal >> 1].cycle * (halts(w.links[l.link]) ? 2.2 : 1) : 0);
      for (let i = 0; i < l.n; i += 8) see(w.step(l.g, l.dir * i));
      see(w.step(l.g, l.dir * l.n));
    }
    const out = plan.stand?.s.out;
    if (out) {
      const x = out.x + p.x0, z = out.z + p.z0;
      (steps += 2 * out.far), (box[0] = Math.min(box[0], x - 3)), (box[1] = Math.min(box[1], z - 3)), (box[2] = Math.max(box[2], x + 3)), (box[3] = Math.max(box[3], z + 3));
    }
    (p.plan = plan), (p.end = p.start + (1.25 * steps + plan.from.deep + plan.to.deep + 25) / p.v + held + (plan.stand ? plan.stand.lasts + 8 : 0) + (this.gates.length ? BARRED : 0));
    return p.end < now ? null : p;
  }

  /** the last door a route came to: how many legs, steps in the last one, the door */
  private readonly end = { legs: 0, n: 0, door: -1 };
  /** Dice along the strips: from a sample one way on until a door ends it, `plan` m from there or a little later. */
  private route(g: number, dir: number, plan: number, key: number, not: number, most: number): Leg[] | null {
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
      if (!links || since < 3) continue;
      let gone = false;
      for (const k of links) {
        const l = w.links[k >> 1], from = (k & 1) === 1, to = from ? l.g : l.h, ahead = leg.dir > 0 ? on[g] : back[g];
        let A = on[to], B = back[to];
        // (at a corner one crossing comes straight after the other)
        if ((since < 6 && l.signal < 0) || (k >> 1 === last && l.kind !== LINK.kerb) || (l.kind === LINK.mouth && (leg.dir > 0) === from) || (l.kind === LINK.end && !from && leg.dir !== l.out)) continue;
        if (l.kind === LINK.zebra || (l.kind === LINK.end && !from)) {
          // (nobody turns back sharply, onto it or off it; at a corner it is the pavement a few steps before that counts, and behind)
          const cx = from ? l.ax - l.bx : l.bx - l.ax, cz = from ? l.az - l.bz : l.bz - l.az, most = -0.55 * far(cx, cz), t = (s: number) => (s < 0 ? -1e9 : w.nx[s] * cz - w.nz[s] * cx), a = w.step(to, 4), b = w.step(to, -4), c = w.step(g, -leg.dir * Math.min(4, leg.n));
          if (leg.dir * t(g) < most && (c < 0 || leg.dir * t(c) < most)) continue;
          if (t(to) < most && t(a) < most) A = 0;
          if (-t(to) < most && (b < 0 || -t(b) < most)) B = 0;
        }
        // (rather to where there are more people, and no more than two lights a way)
        const there = l.kind === LINK.mouth || l.kind === LINK.kerb ? (leg.dir > 0 ? A : B) : l.kind === LINK.over ? (leg.dir > 0 ? B : A) : l.kind === LINK.end && from ? (l.out > 0 ? B : A) : Math.max(A, B);
        // (one more than that where it draws them: from one full pavement to another)
        const full = this.full[k >> 1], stops = halts(l) ? 2 : 1;
        if (!there || (l.signal >= 0 && lights + stops > most + (full && r() < full ? 1 : 0))) continue;
        // (off the carriageway again before it ends, or he has to go in somewhere)
        // (and out of a street that ends)
        const must = (l.kind === LINK.kerb && from && (len > plan - 12 || (leg.dir > 0 ? restOn : restBack)[g] < 16)) || (l.kind === LINK.end && !from);
        const draw = must ? 1 : DRAW[l.kind] * Math.min(1.3, (2 * there) / (there + ahead + 1e-9));
        if (r() >= (draw + (KEEN - draw) * full) * this.room[k >> 1]) continue;
        let on2 = leg.dir;
        if (l.kind === LINK.over) on2 = -leg.dir;
        else if (l.kind === LINK.end && from) on2 = -l.out;
        else if (l.kind === LINK.zebra || l.kind === LINK.end) {
          // (over it: on the way one was going, or back along the other side, as many as go there)
          const cos = w.nx[g] * w.nx[to] + w.nz[g] * w.nz[to] < 0 ? -leg.dir : leg.dir, keep = 0.68 * (cos > 0 ? A : B), other = 0.32 * (cos > 0 ? B : A);
          on2 = r() * (keep + other) < keep ? cos : -cos;
          if (l.signal >= 0) lights += stops;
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

  /** From samples to a line on the ground and a timetable. False when the party is gone by `now`, or cannot go that way. */
  private lay(p: Party, now: number, hour: string): boolean {
    const plan = p.plan!;
    p.plan = null;
    // (who has a long crossing before him walks as fast as its light wants it)
    for (const l of plan.legs) if (l.link >= 0) p.v = Math.min(1.75, Math.max(p.v, this.brisk[l.link]));
    // (where something stands in a corner he goes round that corner, he does not cut it)
    const holds = this.line(p, plan, hour, false) ?? this.line(p, plan, hour, true);
    if (!holds || (this.gates.length && !this.barred(p, holds, plan.stand !== null && !plan.stand.until))) return false;
    // when: from stop to stop
    const { v, s, n } = p;
    let t = 0, d = 0, rest = 0, barred = false;
    const leg = (upTo: number, stop: number) => {
      const D = upTo - d, a = rest / (2 * START), b = stop / (2 * STOP), full = v * v * (a + b);
      const pace = full <= D ? v : Math.sqrt(Math.max(0, D) / (a + b)), T = full <= D ? D / v + v * (a + b) : 2 * pace * (a + b);
      p.legs.push(t, d, T, D, pace, rest, stop);
      (t += T), (d = upTo), (rest = stop);
    };
    for (const h of holds) {
      const at = s[h.at], far = at - d, arrive = t + far / v + (rest * v) / (2 * START);
      if (h.parts) {
        // (from where he waits to the kerb, and what who walks behind him needs)
        const lead = Math.max(0, s[h.over] - at - h.parts[h.parts.length - 1].to), more = (p.heads > 1 ? 0.95 * ((p.heads - 1) >> (p.file[h.over] > 0.5 ? 0 : 1)) : 0) / v + 0.6, begins = p.start + arrive, go = this.leave(h.parts, begins, v, lead, more + 0.4);
        if (go === begins) continue;
        if (go < 0) return false;
        leg(at, 1);
        const off = Math.max(go - p.start, t) + h.wait;
        // (whoever is held up behind the others goes only if it is still enough)
        t = this.leave(h.parts, p.start + off, v, lead, more + v / (2 * START)) - p.start;
        if (t < off) t = off;
      } else if (h.gate >= 0) {
        // (whoever would come onto the rails after the bell has begun waits until the arms are up; who is on them goes on)
        const c = this.crossings!, begins = p.start + arrive, lead = (s[h.over] - at) / v;
        let go = begins;
        for (let k = 0; k < 4 && c.shut(h.gate, go + lead); k++) go = c.when(h.gate, go + lead).to + h.wait;
        if (go === begins) continue;
        leg(at, 1);
        (t = Math.max(t, go - p.start)), (barred = true);
      } else {
        leg(at, 1);
        // (its time counts from the moment it stands there, or it ends when the next one may come)
        if (!h.until) (p.start -= t), (t += h.lasts);
        else if (h.until - p.start < t + 25 || h.until - h.lasts - 65 > p.start + t) return false;
        else t = h.until - p.start;
      }
      p.stops.push({ mode: h.mode, fx: h.fx, fz: h.fz, circle: h.mode === MODE.talk, room: h.room });
    }
    leg(s[n - 1], 0);
    p.end = p.start + t;
    // (nobody is under way for longer than all who ask reckon with)
    if (barred && t > (plan.stand ? STAYED - EARLY - 100 : LONGEST)) return false;
    return p.end > now - 4;
  }
  /**
   * Puts a place to wait before every level crossing a way leads over into its `holds`: outside the arms, whoever comes later
   * behind the others. False: it is no way, because somebody would have to stand on the rails, or on a carriageway before them.
   * `counts`: the party stands somewhere on its way, and its time counts from there.
   */
  private barred(p: Party, holds: Hold[], counts: boolean): boolean {
    const { s, x, z, n, key } = p;
    for (const { no, x: cx, z: cz, dx, dz, deep, wide, arms: [low, high] } of this.gates) {
      const along = (i: number) => (x[i] - cx) * dx + (z[i] - cz) * dz, on = (i: number, l: number, h: number) => {
        const a = along(i), b = (z[i] - cz) * dx - (x[i] - cx) * dz;
        return a < h && a > -l && b < wide + ALONG && b > -wide - ALONG;
      };
      for (let i = 0; i < n; i++) {
        if (!on(i, low, high)) continue;
        const from = i;
        let over = false;
        for (; i < n && on(i, low, high); i++) over ||= on(i, deep - RAILS, deep - RAILS);
        // (who only comes by its gates is no matter)
        if (!over) continue;
        if (!from || i === n) return false;
        // (most at the arms, some behind them)
        const row = roll(key, 0x7c, no), back = 0.5 + 0.5 * roll(key, 0x7b, no) + (row < 0.6 ? 0 : row < 0.9 ? 0.85 : 1.7);
        let at = from;
        while (at > 1 && s[from] - s[at] < back) at--;
        let k = 0;
        while (k < holds.length && holds[k].at < from) k++;
        const h = holds[k - 1];
        // (whoever stands somewhere just before it goes on from there)
        if (h && h.at > at) at = h.at;
        if ((h && h.parts && h.over > at) || (k < holds.length && holds[k].at < i) || (counts && holds.some((o, q) => q >= k && !o.parts && !o.until))) return false;
        const side = along(from) > 0 ? -1 : 1;
        holds.splice(k, 0, { at, over: from, parts: null, gate: no, lasts: 0, wait: 1.2 + 1.2 * roll(key, 0x7d, no) + 0.4 * back, room: Math.max(0.1, s[from] - s[at] - 0.4), mode: roll(key, 0x7e, no) < 0.3 ? MODE.phone : MODE.wait, fx: side * dx, fz: side * dz });
      }
    }
    return true;
  }
  /** A party's line on the ground, and where on it it may have to stop; null when nobody can go that way. `tight`: the corners are not cut. */
  private line(p: Party, { legs, from, to, stand }: Plan, hour: string, tight: boolean): Hold[] | null {
    const { ways: w } = this, { heads, key, v } = p, controllers = this.streets.roads.controllers;
    // most keep to the left, not all
    const r = (c: number) => roll(key, 0x7a, c), left = r(1) < 0.7 ? 0.42 + 0.58 * r(2) : r(2), half = heads > 1 ? 0.36 : 0;
    raw.n = 0;
    const holds: Hold[] = [], cut = (samples: number) => (tight ? Math.min(1, samples) : samples);
    const deep = (p.deep = INSIDE + FILE_OF * (heads - 1) + (from.stairs || to.stairs ? WELL : 0));
    const out = (d: Door) => d.stairs ? DOWN + .6 : d.threshold ? .95 + d.threshold.depth : .7;
    p.stairs = (from.stairs ? 1 : 0) | (to.stairs ? 2 : 0);
    // (up the stairs and clear of the walls beside them)
    const start = from.threshold ?? from, end = to.threshold ?? to;
    put(start.x - start.ux * deep, start.z - start.uz * deep, 0, 0, 1), put(start.x, start.z, 0, 0, 1), put(start.x + start.ux * out(from), start.z + start.uz * out(from), 0, 0, 1);
    let clock = p.start, walked = 0;
    legs.forEach((l, q) => {
      const link: Link | null = l.link >= 0 ? w.links[l.link] : null, before = q ? legs[q - 1] : null, was = before && before.link >= 0 ? w.links[before.link] : null, last = q === legs.length - 1;
      const stay = stand && q === stand.after ? stand : null, begun = stand && q === stand.after + 1 ? stand : null;
      // (the turns are cut short: out of a door, off a crossing, towards either)
      const o0 = w.lo[l.g] + (l.dir > 0 ? left : 1 - left) * (w.hi[l.g] - w.lo[l.g]);
      // (to a place out on open ground he goes slantwise, and back)
      const slant = stand?.s.out ? Math.round(Math.min(12, 0.7 * stand.s.out.far)) : 1;
      const cutA = cut(!q ? Math.round(1 + 0.5 * Math.min(6, Math.abs(from.deep - o0))) : was ? CUT[was.kind][1] : begun ? slant : 1);
      const cutB = cut(last ? Math.round(1 + 0.5 * Math.min(6, Math.abs(to.deep - o0))) : link ? CUT[link.kind][0] : stay ? slant : 1);
      this.arc(l, Math.min(cutA, Math.floor(l.n / 2)), Math.min(cutB, Math.floor(l.n / 2)), left, half, stay ? stay.s.o : begun ? begun.s.o : NaN, stay ? 1 : begun ? -1 : 0, was?.kind === LINK.mouth ? was.wide / 2 : 9, link?.kind === LINK.mouth ? link.wide / 2 : 9, clock + (walked + (q ? 0 : from.deep)) / v, v, stand?.s, hour);
      walked += l.n;
      if (stay) {
        const { g, o, out } = stay.s, x = out ? out.x : w.x[g] + w.nx[g] * o, z = out ? out.z : w.z[g] + w.nz[g] * o, [tx, tz] = [-w.nz[g] * l.dir, w.nx[g] * l.dir];
        if (out) walked += out.far;
        put(x, z, 0.1, 0.1, 0);
        // (the window is behind the houses' line; who reads stands with his back to it or looks along the street)
        const look = stay.s.mode === MODE.look, side = r(3) < 0.6 ? -1 : 0, n = out ? far(out.fx, out.fz) || 1 : 1;
        clock = (stay.until || p.start + stay.lasts) - walked / v;
        holds.push({ at: raw.n - 1, over: 0, parts: null, gate: -1, lasts: stay.lasts, until: stay.until, wait: 0, room: 9, mode: stay.s.mode, fx: out ? out.fx / n : look ? w.nx[g] : side ? -w.nx[g] : tx, fz: out ? out.fz / n : look ? w.nz[g] : side ? -w.nz[g] : tz });
      }
      if (link && link.kind === LINK.zebra) {
        const sign = l.back ? -1 : 1, ax = l.back ? link.bx : link.ax, az = l.back ? link.bz : link.az, bx = l.back ? link.ax : link.bx, bz = l.back ? link.az : link.bz, len = far(bx - ax, bz - az), cx = (bx - ax) / len, cz = (bz - az) / len;
        // how many come to cross here, and from the other side; a crowd goes over in lanes, theirs between ours, more of them to the left
        const end = 2 * l.link + (l.back ? 1 : 0), hours = hourly(hour, this.station[l.g]), come = this.come[end] * hours, parts = partsOf(link, l.back, len), halt = halts(link), first = halt ? parts.slice(0, 1) : parts;
        const crowd = (come + this.come[end ^ 1] * hours) * (parts.length ? RED : 30) > CROWD, lanes = Math.floor((link.wide + 0.4) / LANE), room = crowd ? (lanes * LANE) / 2 : Math.max(0, link.wide / 2 - 0.45 - half);
        const across = (u: number) => {
          if (!crowd) return room * (0.6 * u + 0.4 * (2 * left - 1));
          const own = (lanes + (sign > 0 ? 0 : 1)) & 1, t = Math.min(1, Math.max(-1, 0.7 * u + 0.4 * (2 * left - 1)));
          let k = 2 * Math.round(((sign * t + 1) * lanes * 0.5 - own) / 2) + own;
          while (k > lanes) k -= 2;
          return sign * (Math.max(k, own) * LANE - room) + 0.16 * (r(80 + q) - 0.5);
        };
        let lane = crowd ? across(2 * r(20 + q) - 1) : (2 * left - 1) * room * (0.6 + 0.4 * r(20 + q)), row = 0.4, lateral = lane, rank = 0;
        const wide = Math.max(2, Math.floor((link.wide + 0.6) / 0.85));
        if (parts.length) {
          // where one waits: the first at the kerb, who comes later behind them, over the whole width
          const c = controllers[parts[0].signal >> 1], there = clock + (walked + 3) / v, go = this.leave(first, there, v, 0, 1.5);
          if (go > there) {
            rank = come * Math.max(0, c.cycle - green(c, parts[0].signal & 1) + BLINK - (go - there)) + 0.8 * r(30 + q);
            row = 0.45 + 0.85 * Math.min(Math.max(0, Math.floor((sign > 0 ? link.da : link.db) / 0.85) - 1), Math.floor(rank / wide)) + 0.3 * r(40 + q);
            // (each where there is room yet: by the golden section, who comes next to him is far beside him; many of them also stand beside the crossing)
            const e = rank * 0.618034 + (rank < 1 ? 1 : 0.12) * r(50 + q), u = 2 * (e - Math.floor(e)) - 1;
            // (over it they go beside each other as they stood)
            (lateral = (link.wide / 2 + Math.min(1.6, 0.2 + rank * 0.035)) * u), (lane = across(u));
            clock = go - (walked + 3) / v;
          }
        }
        // (the kerb is a line of its own: seldom straight, seldom square to the crossing)
        const at = (along: number, side: number, on: number) => put(ax + cx * along + cz * side, az + cz * along - cx * side, on ? room - lane + 0.2 : 0.2, on ? room + lane + 0.2 : 0.2, crowd && on ? 1 : 0, on);
        const kerb = (x: number, z: number, side: number, d: number) => {
          let k = -1.5;
          while (k < 3.5 && this.ground.kindAt(x + cz * side + d * cx * k, z - cx * side + d * cz * k) === GROUND.road) k += 0.25;
          return k;
        }, ka = kerb(ax, az, lane, -1), kb = kerb(bx, bz, lane, 1);
        // (at a corner the kerb runs away from it: he waits where there is a pavement to stand on)
        for (let n = 0; n < 6; n++) {
          const k = kerb(ax, az, lateral, -1) + row, kind = this.ground.kindAt(ax - cx * k + cz * lateral, az - cz * k - cx * lateral);
          if (k - row < 2.6 && paved(kind)) break;
          lateral *= 0.6;
        }
        at(-kerb(ax, az, lateral, -1) - row, lateral, 0);
        const mode = r(70 + q) < 0.3 ? MODE.phone : MODE.wait, hold: Hold = { at: raw.n - 1, over: 0, parts: first, gate: -1, lasts: 0, wait: 0.3 + 0.9 * r(60 + q) + 0.35 * row, room: row - 0.25, mode, fx: cx, fz: cz };
        at(-ka + 0.05, lane, l.link + 1);
        if (halt) {
          // (on the island he waits again, if the second light says so: behind who came before him)
          const [p, { signal, from, to }] = parts, back = 0.4 + 0.85 * Math.min(Math.max(0, Math.floor((from - p.to) / 0.85) - 1), Math.floor(rank / wide)) + 0.2 * r(41 + q);
          at(p.to + 0.2, lane, l.link + 1), (hold.over = raw.n - 1), holds.push(hold);
          at(from - back, lane, l.link + 1), holds.push({ ...hold, at: raw.n - 1, parts: [{ signal, from: 0, to: to - from }], wait: 0.3 + 0.7 * r(61 + q) + 0.35 * back, room: back - 0.25 });
        }
        for (let k = 2.4; k > 0; k -= 0.8) if (len + kb - k > 1) at(len + kb - k, lane, l.link + 1);
        at(len + kb - 0.05, lane, l.link + 1);
        if (parts.length && !halt) holds.push(hold);
        if (parts.length) holds[holds.length - 1].over = raw.n - 1;
        // (on to the strip there, which may be a hand's breadth behind the kerb)
        const g = legs[q + 1].g;
        at(len + kb + Math.min(0.8, Math.max(0.1, (w.lo[g] + w.hi[g]) / 2)), lane, 0);
        walked += len + 3;
      }
    });
    put(end.x + end.ux * out(to), end.z + end.uz * out(to), 0, 0, 1), put(end.x, end.z, 0, 0, 1), put(end.x - end.ux * deep, end.z - end.uz * deep, 0, 0, 1);
    if (!this.draw(p, holds, tight, from.threshold?.depth ?? 0, to.threshold?.depth ?? 0)) return null;
    // (where the way turns back beside the stairs the short cut through their side wall was taken: nobody comes up there)
    const by = (d: Door) => p.x.some((x, i) => far(x - d.x - d.ux * (DOWN - 0.3), p.z[i] - d.z - d.uz * (DOWN - 0.3)) < 0.8);
    return (from.stairs && !by(from)) || (to.stairs && !by(to)) ? null : holds;
  }

  /**
   * When somebody who is before a crossing at `t` may set off (s of the clock), so that he goes over each part of it in the
   * time of its light and need not stop between them; `lead`: m from where he is to the kerb, `more`: s to spare. −1 = never.
   */
  private leave(parts: readonly Part[], t: number, v: number, lead: number, more: number) {
    const { controllers } = this.streets.roads;
    for (let n = 0; n < 5; n++) {
      let go = t;
      for (let k = 0; k < parts.length; k++) {
        const { signal, from, to } = parts[k], at = k ? go + (lead + from) / v : go, q = stepOff(controllers[signal >> 1], signal & 1, at, (k ? to - from : lead + to) / v + more, k > 0);
        if (q < 0) return -1;
        if (q > at) go += q - at;
      }
      if (go - t < 1e-3) return t;
      t = go;
    }
    return -1;
  }

  /** The samples of a leg as places: across where the party likes to walk, never beside the strip. */
  private arc(l: Leg, cutA: number, cutB: number, left: number, half: number, stand: number, end: number, from: number, to: number, t: number, v: number, own: Stand | undefined, hour: string) {
    const { ways: w, spot, stands } = this, n = l.n + 1, u = l.dir > 0 ? left : 1 - left;
    let g = l.g;
    for (let i = 0; i < n; i++) {
      ids[i] = g;
      const wide = w.hi[g] - w.lo[g], m = Math.min(half, wide / 2);
      off[i] = w.lo[g] + m + u * (wide - 2 * m), cap[i] = 99;
      // (round whoever stands there when they come by)
      const s = spot[g] ? stands[spot[g] - 1] : own;
      if (s && s !== own) {
        const top = s.o - s.past - half, at = t + i / v, when = off[i] > top - 0.4 ? this.held(s, Math.floor(at / s.slot), hour) : null;
        if (when && at > when[0] - 5 && at < when[0] + when[1] + 5) cap[i] = top;
      }
      const near = Math.min(from + 0.5 * i, to + 0.5 * (n - 1 - i));
      if (near < 4) off[i] = Math.min((w.lo[g] + w.hi[g]) / 2 + Math.max(0, near - m), Math.max((w.lo[g] + w.hi[g]) / 2 - Math.max(0, near - m), off[i]));
      g = w.step(g, l.dir);
    }
    // (to where one stands, or away from there)
    if (end) for (let i = 0; i < Math.min(5, n); i++) off[end > 0 ? n - 1 - i : i] = stand;
    for (let q = 0; q < 14; q++) {
      let p = off[0];
      for (let i = 0; i < n; i++) {
        const o = off[i], f = i < n - 1 ? off[i + 1] : o, a = w.a[ids[i]], b = w.b[ids[i]], m = Math.min(half, (b - a) / 2);
        off[i] = Math.min(b - m, Math.max(a + m, Math.min(cap[i], (p + 2 * o + f) / 4)));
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

  /** Leads a way (`X`, `Z`: n places, `h` m apart) round what it comes too near to; false when it cannot be done, or when it goes over a garden or through a house. */
  private free(n: number, h: number, deep: number, on: Int16Array, start: number, end: number) {
    // The survey's wall is still at the street edge of a recessed
    // entrance. Apply its clearance only after crossing that edge.
    const { ground } = this, a = Math.ceil((deep + start + .5) / h), b = n - 1 - Math.ceil((deep + end + .5) / h), turns = 5;
    for (let turn = 0; turn <= turns; turn++) {
      let near = 0;
      for (let i = a; i <= b; i++) {
        const k = ground.kindAt(X[i], Z[i]);
        if (!walked(k) && k !== GROUND.road && k !== GROUND.tarred && !(k === GROUND.island && on[i])) return false;
        (away[0] = 0), (away[1] = 0);
        const d = ground.leave(X[i], Z[i], 0.3, away);
        if (d >= 0.29) continue;
        if (turn === turns && d < 0.13) return false;
        (X[i] += away[0]), (Z[i] += away[1]), (near = i);
        for (let e = Math.max(1, i - 2); e <= Math.min(n - 2, i + 2); e++) if (e !== i) (X[e] = (X[e - 1] + 2 * X[e] + X[e + 1]) / 4), (Z[e] = (Z[e - 1] + 2 * Z[e] + Z[e + 1]) / 4);
      }
      if (!near) break;
    }
    return true;
  }

  /** The rough line made into a way: places at equal distances, the corners rounded. */
  private draw(p: Party, holds: Hold[], tight: boolean, start: number, end: number): boolean {
    const { x, z, l, r, f, on, d } = raw;
    let L = 0;
    dense(holds);
    d[0] = 0;
    for (let i = 1; i < raw.n; i++) d[i] = L += far(x[i] - x[i - 1], z[i] - z[i - 1]);
    L = shorten(holds, L, this.ground);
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
    for (let q = tight ? 4 : 0; q < 6; q++) for (let i = 1, a = X[0], b = Z[0]; i < n - 1; i++) {
      const u = X[i], w = Z[i];
      (X[i] = (a + 2 * u + X[i + 1]) / 4), (Z[i] = (b + 2 * w + Z[i + 1]) / 4), (a = u), (b = w);
    }
    // (and no sharper round one than somebody walks: at the tip of a narrow pavement he turns before its end)
    for (let q = 0, bent = true; q < 16 && bent; q++) {
      bent = false;
      for (let i = 2; i < n - 2; i++) {
        const ax = X[i] - X[i - 1], az = Z[i] - Z[i - 1], bx = X[i + 1] - X[i], bz = Z[i + 1] - Z[i];
        if (ax * bx + az * bz > 0.6 * far(ax, az) * far(bx, bz) || holds.some((o) => o.at === i)) continue;
        (X[i] = (X[i - 1] + X[i + 1]) / 2), (Z[i] = (Z[i - 1] + Z[i + 1]) / 2), (bent = true);
      }
    }
    if (!this.free(n, h, p.deep, p.on, start, end)) return false;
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
    return true;
  }
}

interface Hold {
  /** how far he may be pushed on (m) */
  room: number;
  /** the place where one stands and where one is over (index into the rough line, then into the way) */
  at: number;
  over: number;
  /** what he goes over from there, each with its light (null: he only stands there, for `lasts` s) */
  parts: Part[] | null;
  /** … or as long as this level crossing is shut (−1: it is none) */
  gate: number;
  lasts: number;
  /** … or until then, however late he comes (s of the shared clock) */
  until?: number;
  /** s after the light has changed */
  wait: number;
  mode: number;
  fx: number;
  fz: number;
}

/** ground one can stand on */
const paved = (kind: number) => walked(kind) || kind === GROUND.tarred;
/** a step round somebody */
const RING: readonly (readonly [number, number])[] = [[0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9], [0.64, 0.64], [-0.64, 0.64], [0.64, -0.64], [-0.64, -0.64]];

// what is worked on (one party after the other)
const away = [0, 0];
const MOST = 1200, ids = new Int32Array(MOST), off = new Float64Array(MOST), cap = new Float64Array(MOST), X = new Float32Array(MOST), Z = new Float32Array(MOST);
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
    if (!cut) drop(i + 1, e + 1);
  }
}
/** Between two places far from each other (a forecourt, a crossing) come others, so that `shorten` sees how the way runs there. */
function dense(holds: Hold[]) {
  const { x, z, l, r, f, on } = raw, parts = (i: number) => Math.max(1, Math.ceil(far(x[i] - x[i - 1], z[i] - z[i - 1]) / 1.6));
  let more = 0;
  for (let i = 1; i < raw.n; i++) more += parts(i) - 1;
  if (!more || raw.n + more > MOST) return;
  // (from the end on, so that nothing is written over that is still needed)
  for (let i = raw.n - 1, o = i + more; i > 0; i--) {
    const m = parts(i), same = on[i] === on[i - 1] ? on[i] : 0;
    for (const h of holds) {
      if (h.at === i) h.at = -o;
      if (h.over === i) h.over = -o;
    }
    for (let k = 0; k < m; k++, o--) {
      const w = k / m;
      for (const q of [x, z, l, r, f]) q[o] = q[i] + (q[i - 1] - q[i]) * w;
      on[o] = k ? same : on[i];
    }
  }
  raw.n += more;
  for (const h of holds) (h.at = Math.abs(h.at)), (h.over = Math.abs(h.over));
}
/** Where the way turns back sharply (off a crossing, back along the other pavement, round the tip of a square) its end is cut off: nobody goes to the end of it and turns on his heel. Returns how long the way is then. */
function shorten(holds: Hold[], L: number, ground: Ground) {
  const { x, z, d } = raw;
  // (straight over there, if nothing stands between)
  const over = (a: number, b: number) => {
    const n = Math.ceil(far(x[b] - x[a], z[b] - z[a]) / 0.4);
    for (let k = 1; k < n; k++) {
      const u = x[a] + ((x[b] - x[a]) * k) / n, w = z[a] + ((z[b] - z[a]) * k) / n, kind = ground.kindAt(u, w);
      if ((!walked(kind) && (kind !== GROUND.road || ground.inUse(u, w))) || ground.clear(u, w) < 0.35) return false;
    }
    return true;
  };
  for (let i = 1; i < raw.n - 2; i++) {
    // the farthest place ahead that is near again
    let e = -1;
    for (let k = i + 2; k < raw.n - 1 && d[k] - d[i] < 14; k++) {
      const m = far(x[k] - x[i], z[k] - z[i]), long = d[k] - d[i];
      if ((m < 1.4 && long > 2.6 && long < 6) || (m < 2.4 && long > 2 * m + 1 && over(i, k))) e = k;
    }
    if (e < 0) continue;
    // (not over a place where one waits: that tip is cut from there on)
    let from = i;
    for (const h of holds) if (h.at > from && h.at < e) from = h.at;
    if (e - from < 2) continue;
    const cut = e - from - 1, less = d[e] - d[from] - far(x[e] - x[from], z[e] - z[from]);
    drop(from + 1, e);
    d.copyWithin(from + 1, e, raw.n + cut);
    for (let k = from + 1; k < raw.n; k++) d[k] -= less;
    for (const h of holds) {
      if (h.at > from) h.at = Math.max(from, h.at - cut);
      if (h.over > from) h.over = Math.max(from + 1, h.over - cut);
    }
    (L -= less), (i = from);
  }
  return L;
}
/** takes the places from a up to b (without it) out of the rough line */
function drop(a: number, b: number) {
  if (b <= a) return;
  for (const q of [raw.x, raw.z, raw.l, raw.r, raw.f, raw.tx, raw.tz, raw.on]) q.copyWithin(a, b, raw.n);
  raw.n -= b - a;
}
