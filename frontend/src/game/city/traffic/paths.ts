// The streets as lanes: where a vehicle may drive, which ways lead across each junction, which of them cross there and
// who gives way. Made once from the packed network (`Roads`), the same on every machine: whatever can change what a
// vehicle does (`timetable.ts`) is worked out with + − × ÷ √ only. Those are exact to the last bit everywhere; sine,
// arc tangent and powers are not.
//
// A *run* is one direction of a street between two junctions (streets that only go on into each other are one run). It
// has *lanes*, counted from the left as the traffic sees them. Across a junction lead *ways*: from one lane to another,
// a curve. Lanes and ways are numbered together (`Web.length` …): lanes first. A place on either is the distance (m)
// from where it begins.
import { GLYPH, HOLD, ROAD, type Roads, type Street } from '../format';

/** the way a turn goes */
export const TURN = { left: 0, ahead: 1, right: 2 } as const;
/** what a vehicle meets where a run ends */
export const RULE = { none: 0, signal: 1, stop: 2 } as const;
/** lanes a run has at most */
export const SLOTS = 8;
/** m/s²: what a bend is driven with; m/s: the fastest anybody turns off at a junction */
const GRIP = 2.1;
export const TURNS = 5.8;
/** m: two ways whose middles come closer than this cannot be used at once */
const CLOSE = 2.4;
/** the ground a car needs across (m): a street that is narrower and used both ways is left to those who live there */
const PASS = 6, SINGLE = 4.4;
/** a street between two junctions is part of one junction if no car can stand in it (m), or if the same signals stand at both and it is shorter than this; a junction grows no bigger than `WIDE` across */
const STAND = 7.5, WITHIN = 14, WIDE = 70;
/** m before a run's end within which a stop line belongs to that end; how much of the street behind it belongs to the junction at most */
const BEFORE = 45, BEHIND = 28;
/** m behind a signal's stop line that its crosswalk reaches: 2 m are left free, then come 4 m of stripes */
export const STRIPES = 6.4;
/**
 * People who cross while a vehicle turns towards them (`WebOptions.walkers`): m/s they walk with, s more until the last of
 * those who set out at green are over
 */
const WALK = 1.3, TAIL = 3;
/** m before a junction with signals where those halt for whom the survey has no stop line: before the crosswalk that is there as a rule */
const UNSAID = 8.5;
/** a kind of its own among the stop lines (HOLD): there is no line, but a crosswalk behind it on which nobody comes to a halt */
export const KEEP = 3;
/** … and one before the rails of a level crossing (`crossings.ts`): one halts there in any case and goes on when it is open; `light` = the crossing */
export const RAILS = 4;

/** a stretch of street a run is made of, in the order it is driven */
export interface Piece {
  street: number;
  /** driven against the street's line */
  back: boolean;
  /** where it begins on the run, how long it is, and how much of the street lies before its beginning (m, as driven) */
  at: number;
  length: number;
  skip: number;
}
/** x, z and the direction there */
export type Spot = [number, number, number, number];
export interface Run {
  id: number;
  pieces: Piece[];
  length: number;
  /** ROAD */
  cls: number;
  /** 0 … 1: how much a street of the third class is one that people drive through (`like`) */
  through: number;
  /** m/s */
  limit: number;
  lanes: number;
  /** its first lane's number */
  first: number;
  /** the lanes' middles, right of the street's line as it is driven (m), at its beginning and at its end */
  o0: number[];
  o1: number[];
  /** where it begins and ends (on the street's line) */
  from: Spot;
  to: Spot;
  /** a run ends at its signal's stop line; what it goes on for from there to the junction's edge, and the edge */
  rest: Piece[];
  mouth: Spot;
  o2: number[];
  /** junctions (groups of nodes) */
  a: number;
  b: number;
  /** RULE at its end, with the controller and phase of a signal, and the stop line's distance before the end (m) */
  rule: number;
  signal: number;
  phase: 0 | 1;
  line: number;
  /** GLYPHs on its lanes before the junction, [] = none */
  turn: number[];
}

/** the lanes and ways as arrays, for the timetable */
export interface Web {
  runs: Run[];
  /** how many lanes; ways have the numbers from there on */
  lanes: number;
  /** lanes and ways */
  n: number;
  length: Float64Array;
  /** m/s: the limit, or what a curve allows */
  speed: Float64Array;
  /** of a lane: its run and its place in it from the left */
  runOf: Int32Array;
  slotOf: Int32Array;
  /** of a lane: its stop lines [first, last) in `holds` (HOLD, KEEP or RAILS); `light` = signal · 2 + phase, or the level crossing */
  holdAt: Int32Array;
  holds: { at: Float64Array; kind: Uint8Array; light: Int32Array };
  /** of a lane: how far into it the crosswalk at its beginning reaches (m), on which nobody comes to a halt */
  stripes: Float64Array;
  /** of a lane: where the front of a bus that calls at a stop beside it comes to rest [first, last) in `calls` (m along it) */
  callAt: Int32Array;
  calls: Float64Array;
  /** of a way: the lanes it joins, the move it belongs to, its corners [first, last) in `way` */
  from: Int32Array;
  to: Int32Array;
  moveOf: Int32Array;
  way: { at: Int32Array; x: Float64Array; z: Float64Array; s: Float64Array };
  /** of a way: how far into it its curve begins (m): until there it is still the lane's street, driven at the lane's speed */
  lead: Float64Array;
  /** of a way: how far to the right of the lane it leads to a vehicle comes out of it (it then moves over, m) */
  aside: Float64Array;
  /** m: the tightest bend of a lane or way (its radius): not every truck gets round there */
  tight: Float64Array;
  /** of a way: signal · 2 + phase (0 = none), and how far before it begins the stop line lies */
  light: Int32Array;
  ahead: Float64Array;
  /** of a way: the level crossing it leads over, + 1 (0 = none) */
  rails: Int32Array;
  /**
   * of a way that turns off at a signal over a crosswalk whose people have green with it: where the stripes begin (m along
   * it, maybe on the lane behind it), and s from the green's beginning until the crowd that waited there is over (0 = none)
   */
  zebra: Float64Array;
  crowd: Float64Array;
  /** … signal · 2 + phase of the vehicles its people walk with: his own light, or that of the signals next to his */
  over: Int32Array;
  /** of a way: how far into it a vehicle that has to give way there may go (m; −1 = it waits before the junction) */
  wait: Float64Array;
  /** of a way: what it crosses [first, last) */
  crossAt: Int32Array;
  cross: Cross;
  /** of a way: others that begin on the same lane [first, last), and how far they run together */
  forkAt: Int32Array;
  fork: { way: Int32Array; until: Float64Array };
  /** of a run: its moves [first, last) */
  moveAt: Int32Array;
  moves: { to: Int32Array; turn: Uint8Array; weight: Float64Array; /** the way from each lane, −1 = none: SLOTS a move */ way: Int32Array };
  /** the ends of the map: runs that come in there (of the ground, of the motorway), and which runs lead out */
  inlets: Int32Array[];
  outlet: Uint8Array;
}
export interface Cross {
  way: Int32Array;
  /** the stretch on the way itself and on the other */
  a: Float64Array;
  b: Float64Array;
  fa: Float64Array;
  fb: Float64Array;
  /** GIVE */
  give: Uint8Array;
  /** both lead into the same lane */
  joins: Uint8Array;
}
/** who goes first where two ways cross: `never` this one gives way, `always` it lets the other go, `inside` whoever is in the junction */
export const GIVE = { never: 0, always: 1, inside: 2 } as const;

/** √(x² + z²), written out: `x ** 2` and `Math.hypot` may differ between browsers in the last bit */
const far = (x: number, z: number) => Math.sqrt(x * x + z * z);
export const sq = (x: number) => x * x;

/**
 * The lanes' middles of a street for its two directions, each from the left of its own traffic, as metres to the right
 * of the street's line. The lines between them are painted by the same rule (`tools/city/strands.ts`, `lay`).
 */
export function lanesOf(s: Street): [number[], number[]] {
  const l = s.l / 10, r = s.r / 10, W = l + r, nf = s.fwd, nb = s.back, fwd: number[] = [], back: number[] = [];
  if (!nf && !nb) {
    // (nothing is painted: each way on its own half)
    const mid = (r - l) / 2, half = Math.max(W / 4, 1.1);
    return s.oneway ? [[mid], []] : [[mid - half], [mid + half]];
  }
  let w: number, left: number, right: number;
  if (nf && nb) {
    w = Math.min(3.5, Math.max(2.4, (W - 1) / (nf + nb)));
    const edge = Math.max(0.1, (W - w * (nf + nb)) / 2);
    (left = -l + edge), (right = r - edge);
  } else {
    // one way: the lanes lie against the median, what is left over lies along the kerb
    const n = nf + nb, inner = 0.35;
    w = Math.min(3.5, Math.max(2.4, (W - inner - 0.45) / n));
    if (nf) (right = r - inner), (left = right - n * w);
    else (left = -l + inner), (right = left + n * w);
  }
  for (let k = 0; k < nf; k++) fwd.push(left + (k + 0.5) * w);
  for (let k = 0; k < nb; k++) back.push(right - (k + 0.5) * w);
  return [fwd, back];
}

/** A street's line in metres with the way run at each corner. */
export interface Course {
  x: Float64Array;
  z: Float64Array;
  s: Float64Array;
  length: number;
}
export function courseOf(s: Street): Course {
  const n = s.line.length / 2, x = new Float64Array(n), z = new Float64Array(n), at = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    (x[i] = s.line[2 * i] / 10), (z[i] = s.line[2 * i + 1] / 10);
    if (i) at[i] = at[i - 1] + far(x[i] - x[i - 1], z[i] - z[i - 1]);
  }
  return { x, z, s: at, length: at[n - 1] };
}
/** The place `s` m along a course, and the direction there. */
export function along(c: Course, s: number, out: Spot = [0, 0, 0, 1]): Spot {
  let i = 1;
  const n = c.s.length;
  if (n > 8 && s > c.s[n >> 1]) i = (n >> 1) + 1;
  while (i < n - 1 && c.s[i] < s) i++;
  const x = c.x[i] - c.x[i - 1], z = c.z[i] - c.z[i - 1], m = c.s[i] - c.s[i - 1] || 1, f = s - c.s[i - 1];
  (out[2] = x / m), (out[3] = z / m), (out[0] = c.x[i - 1] + out[2] * f), (out[1] = c.z[i - 1] + out[3] * f);
  return out;
}
/** How far to the right of a course a place lies (m), NaN before its beginning and beyond its end. */
function offset(c: Course, x: number, z: number): number {
  let near = 1e18, out = NaN;
  for (let i = 1; i < c.x.length; i++) {
    const dx = c.x[i] - c.x[i - 1], dz = c.z[i] - c.z[i - 1], px = x - c.x[i - 1], pz = z - c.z[i - 1], m = c.s[i] - c.s[i - 1] || 1, f = (px * dx + pz * dz) / (m * m), g = Math.min(1, Math.max(0, f)), ex = px - dx * g, ez = pz - dz * g, d = ex * ex + ez * ez;
    if (d < near) (near = d), (out = (i === 1 && f < 0) || (i === c.x.length - 1 && f > 1) ? NaN : (pz * dx - px * dz) / m);
  }
  return out;
}
/** A place on a run's piece `s` m from the piece's beginning, on the street's line: x, z and the direction driven. */
export function placeOn(c: Course, p: Piece, s: number, out: Spot = [0, 0, 0, 1]): Spot {
  const at = p.skip + s;
  along(c, p.back ? c.length - at : at, out);
  if (p.back) (out[2] = -out[2]), (out[3] = -out[3]);
  return out;
}

export interface WebOptions {
  /** quarters whose small streets no vehicle drives through (歌舞伎町 in the evening) */
  closed?: { x: number; z: number; r: number }[];
  /** railway lines on the ground that trains run on (x, z, x, z …): nobody drives over them */
  rails?: ArrayLike<number>[];
  /** the level crossings that shut for their trains, and where they lie: the streets are cut there already (`crossings.ts`, `cut`) */
  crossings?: readonly Bed[];
  /** the poles of the bus stops: x, z, x, z … (dm) */
  stops?: readonly number[];
  /** people walk in this town: whoever turns off at a signal lets those over who set out with him */
  walkers?: boolean;
  /**
   * the crossings with a light they walk over (`people/crosswalks.json`): five numbers each, from (x, z) to (x, z) in 0.1 m
   * and signal · 2 + phase of the vehicles they walk with. None: they are looked for behind the stop lines there are.
   */
  crosswalks?: readonly number[];
  /** quarters that live by night: their through streets are sought after; `avenues`: how many times as much as elsewhere the wider ones are, too */
  nights?: readonly { x: number; z: number; r: number; avenues?: number }[];
}
/** where a street lies across rails: the middle, the street's direction there, half of what it takes up along the street and across it (m) */
export interface Bed {
  x: number;
  z: number;
  dx: number;
  dz: number;
  deep: number;
  wide: number;
}

/** what a lane of a class carries at an ordinary evening hour (vehicles an hour): what the turns are weighed by */
export const FLOW = [0, 0, 9, 110, 300, 520, 640, 900];
/**
 * m between the kerbs: a street of the third class that is driven both ways (or one way in two lanes) is a back street up to
 * the first width, and from the second on as good as the next class: 区役所通り is one, and full of taxis every night
 */
const THROUGH = [6, 8];
/**
 * What one that is as wide as the second weighs at a turn. More than the next class does: nobody comes to it but by turning
 * off a bigger one (at 300 such streets held four vehicles a kilometre of lane, at this what `CROWD` asks for); and how many
 * times that in a quarter that lives by night.
 */
const SOUGHT = 500, NIGHTLY = 4;
/** what a table by ROAD says of a run's lanes: a through street is on its way to the next class */
export const like = (r: Pick<Run, 'cls' | 'through'>, table: readonly number[]) => table[r.cls] + (table[Math.min(r.cls + 1, ROAD.motorway)] - table[r.cls]) * r.through;

interface Move {
  from: Run;
  to: Run;
  turn: number;
  /** from which lane to which */
  pairs: [number, number][];
  ways: number[];
}
interface Way {
  from: number;
  to: number;
  move: Move;
  lead: number;
  aside: number;
  x: number[];
  z: number[];
  s: number[];
  length: number;
  speed: number;
  tight: number;
}

export function weave(roads: Roads, opts: WebOptions = {}): Web {
  const { streets, nodes } = roads, S = streets.length, courses = streets.map(courseOf), closed = opts.closed ?? [], over = crossed(streets, opts.rails ?? []);
  // ---- which streets are driven
  const drives = streets.map((s, i) => {
    if (s.cls < ROAD.street || courses[i].length < 0.5 || over.has(i)) return false;
    if (s.cls > ROAD.street) return true;
    const W = (s.l + s.r) / 10, m = along(courses[i], courses[i].length / 2);
    return !closed.some((q) => far(m[0] - q.x, m[1] - q.z) < q.r) && W >= (s.oneway ? SINGLE : PASS);
  });

  // ---- junctions: nodes joined by a street in which nobody can stand are one
  const up = nodes.map((_, i) => i), box = nodes.map((n) => [n.x / 10, n.z / 10, n.x / 10, n.z / 10]), root = (i: number) => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  const inner = new Array<boolean>(S).fill(false), margin = new Float64Array(2 * S);
  /** a street's direction: street · 2 + (1 = against its line) */
  const goes = (d: number) => drives[d >> 1] && !inner[d >> 1] && (!(d & 1) || !streets[d >> 1].oneway);
  const tail = (d: number) => (d & 1 ? streets[d >> 1].b : streets[d >> 1].a), tip = (d: number) => (d & 1 ? streets[d >> 1].a : streets[d >> 1].b);
  const offsets = streets.map(lanesOf), lanesIn = (d: number) => offsets[d >> 1][d & 1], sign = (d: number) => (d & 1 ? -1 : 1);
  /** the last stop line before a direction's end, and how far before it */
  const lastHold = (d: number): [Street['holds'][number] | null, number] => {
    const s = streets[d >> 1], L = courses[d >> 1].length;
    let best: Street['holds'][number] | null = null, near = BEFORE;
    for (const h of s.holds) if (h.kind !== HOLD.yield && h.back === !!(d & 1)) {
      const e = d & 1 ? h.at / 10 : L - h.at / 10;
      if (e < near) (near = e), (best = h);
    }
    return [best, near];
  };
  const halts = (h: Street['holds'][number] | null) => h?.kind === HOLD.stop || h?.kind === RAILS;
  /** whether one direction only goes on in another, lane by lane */
  const flows = (dp: number, dq: number) => {
    const p = dp >> 1, q = dq >> 1, A = lanesIn(dp), B = lanesIn(dq), sp = streets[p], sq = streets[q];
    if (A.length !== B.length || (sp.cls === ROAD.motorway) !== (sq.cls === ROAD.motorway) || sp.level !== sq.level) return false;
    if (halts(lastHold(dp)[0]) || A.some((o, k) => Math.abs(o * sign(dp) - B[k] * sign(dq)) > 1.6)) return false;
    const u = along(courses[p], dp & 1 ? 0 : courses[p].length), v = along(courses[q], dq & 1 ? courses[q].length : 0);
    return (u[2] * v[2] + u[3] * v[3]) * sign(dp) * sign(dq) >= 0.7;
  };
  /** the streets' ends at a junction, whichever way they are driven */
  let arms = new Map<number, number[]>();
  const shut = (i: number) => {
    const s = streets[i], a = root(s.a), b = root(s.b), A = box[a], B = box[b], x0 = Math.min(A[0], B[0]), z0 = Math.min(A[1], B[1]), x1 = Math.max(A[2], B[2]), z1 = Math.max(A[3], B[3]);
    if (a === b && s.a === s.b) return false;
    if (far(x1 - x0, z1 - z0) > WIDE) return false;
    (up[a] = b), (box[b] = [x0, z0, x1, z1]);
    return (inner[i] = true);
  };
  for (let i = 0; i < S; i++) {
    const s = streets[i], one = nodes[s.a].signal, open = courses[i].length - (s.ma + s.mb) / 10;
    if (drives[i] && s.cls !== ROAD.motorway && ((open <= 0.5 && !s.holds.length) || (open < WITHIN && one > 0 && one === nodes[s.b].signal))) shut(i);
  }
  const count = () => {
    arms = new Map();
    for (let i = 0; i < S; i++) if (drives[i] && !inner[i]) for (const n of [streets[i].a, streets[i].b]) push(arms, root(n), i);
  };
  // (what lies between a signal's stop line and the junction's middle has a line of its own now and then)
  count();
  for (let i = 0; i < S; i++) {
    const s = streets[i];
    if (!drives[i] || inner[i] || s.cls === ROAD.motorway || s.holds.length || courses[i].length > BEHIND) continue;
    for (const d of s.oneway ? [2 * i] : [2 * i, 2 * i + 1]) {
      const here = arms.get(root(tail(d)))!, j = here[0] === i ? here[1] : here[0];
      if (inner[i] || here.length !== 2 || arms.get(root(tip(d)))!.length < 3 || !nodes[tip(d)].signal) continue;
      if ([2 * j, 2 * j + 1].some((e) => goes(e) && tip(e) === tail(d) && lastHold(e)[0]?.kind === HOLD.signal && lastHold(e)[1] < 3)) shut(i);
    }
  }
  for (let round = 0, more = true; more && round < 6; round++) {
    more = false;
    count();
    // where the open street ends before a junction: there is room for what crosses there, and no stop line beyond it
    for (let i = 0; i < S; i++) {
      if (!drives[i] || inner[i]) continue;
      const s = streets[i], L = courses[i].length;
      for (const end of [0, 1]) {
        const at = root(end ? s.b : s.a), here = arms.get(at)!, d = along(courses[i], end ? L : 0);
        let m = (end ? s.mb : s.ma) / 10;
        const most = Math.min(0.45 * L, 28);
        if (here.length > 2) for (const o of here) {
          if (o === i) continue;
          const q = streets[o], e = along(courses[o], root(q.a) === at ? 0 : courses[o].length);
          if (Math.abs(d[2] * e[3] - d[3] * e[2]) > 0.5) m = Math.max(m, Math.max(q.l, q.r) / 10 + 1.2);
          // (one that leaves another at a flat angle runs on its carriageway for a while)
          else if (q.level === s.level) for (let u = m + 0.5; u <= most; u += 0.5) {
            along(courses[i], end ? L - u : u, e);
            const off = offset(courses[o], e[0], e[1]);
            if (Number.isNaN(off) || off < -q.l / 10 - 1.2 || off > q.r / 10 + 1.2) break;
            m = u;
          }
        }
        m = Math.min(m, most);
        for (const h of s.holds) if (h.kind !== HOLD.yield && h.back === (end === 0)) {
          const e = end ? L - h.at / 10 : h.at / 10;
          if (e < m + 0.3 && e > -1) m = Math.max(0, e - 0.3);
        }
        margin[2 * i + end] = m;
      }
      // (where it only goes on into another street it is a part of that one; not so where the lanes are others there)
      const busy = (n: number) => {
        const l = arms.get(root(n))!;
        if (l.length !== 2) return l.length > 2;
        const j = l[0] === i ? l[1] : l[0];
        return ![2 * i, 2 * i + 1].every((d) => !goes(d) || [2 * j, 2 * j + 1].some((e) => goes(e) && (root(tip(d)) === root(n) ? tip(d) === tail(e) && flows(d, e) : tip(e) === tail(d) && flows(e, d))));
      };
      if (s.cls !== ROAD.motorway && L - margin[2 * i] - margin[2 * i + 1] < STAND && busy(s.a) && busy(s.b) && !s.holds.length && shut(i)) more = true;
    }
  }

  // ---- arms of a junction with signals that have no stop line in the survey: they halt with the arm they face, or
  // while those halt who cross
  type Hold = Street['holds'][number];
  const unsaid = new Map<number, Hold>();
  for (const [n, list] of arms) {
    const ends = [...new Set(list)].flatMap((i) => [2 * i, 2 * i + 1]).filter((d) => goes(d) && root(tip(d)) === n && streets[d >> 1].cls !== ROAD.motorway).map((d) => {
      const g = along(courses[d >> 1], d & 1 ? 0 : courses[d >> 1].length);
      return { d, x: g[2] * sign(d), z: g[3] * sign(d), h: lastHold(d)[0] };
    }), lit = ends.filter((e) => e.h?.kind === HOLD.signal);
    for (const e of ends) if (!e.h) {
      const turn = (q: typeof e) => Math.abs(q.x * e.x + q.z * e.z), like = lit.filter((q) => turn(q) > 0.8).sort((p, q) => turn(q) - turn(p))[0]?.h, across = lit.find((q) => turn(q) < 0.4)?.h;
      if (like) unsaid.set(e.d, like);
      else if (across) unsaid.set(e.d, { ...across, phase: across.phase ? 0 : 1 });
    }
  }

  // ---- runs
  /** the direction this one only goes on into, or −1 */
  const next = new Int32Array(2 * S).fill(-1), prior = new Int32Array(2 * S).fill(-1);
  for (const list of arms.values()) {
    if (list.length !== 2 || list[0] === list[1]) continue;
    for (const [p, q] of [[list[0], list[1]], [list[1], list[0]]]) for (const dp of [2 * p, 2 * p + 1]) for (const dq of [2 * q, 2 * q + 1]) {
      if (goes(dp) && goes(dq) && tip(dp) === tail(dq) && next[dp] < 0 && flows(dp, dq)) (next[dp] = dq), (prior[dq] = dp);
    }
  }
  const all: Run[] = [], runAt = new Int32Array(2 * S).fill(-1);
  const build = (d0: number) => {
    const pieces: Piece[] = [], ds: number[] = [];
    for (let d = d0; d >= 0 && runAt[d] < 0; d = next[d]) (runAt[d] = all.length), ds.push(d);
    let at = 0, limit = 99;
    ds.forEach((d, k) => {
      const i = d >> 1, back = (d & 1) === 1, skip = k ? 0 : margin[2 * i + (back ? 1 : 0)], cut = k < ds.length - 1 ? 0 : margin[2 * i + (back ? 0 : 1)], length = Math.max(0.5, courses[i].length - skip - cut);
      pieces.push({ street: i, back, at, length, skip });
      (at += length), (limit = Math.min(limit, streets[i].limit / 3.6));
    });
    const last = ds[ds.length - 1], p0 = pieces[0], p1 = pieces[pieces.length - 1], cut = margin[2 * (last >> 1) + (last & 1 ? 0 : 1)], mouth = placeOn(courses[p1.street], p1, p1.length), rest: Piece[] = [];
    // the last stop line, on whichever of its streets it lies (a big junction's middle may be a street of its own)
    let [h, before] = lastHold(last), k = ds.length - 1;
    for (let more = courses[last >> 1].length; !h && k > 0 && more < BEFORE; more += courses[ds[k] >> 1].length) {
      const [g, e] = lastHold(ds[--k]);
      if (g?.kind === HOLD.signal && e + more < BEFORE) (h = g), (before = e + more);
    }
    if (!h && unsaid.has(last)) (h = unsaid.get(last)!), (before = cut + (at > UNSAID + STAND ? UNSAID : 0.3));
    const signal = h?.kind === HOLD.signal ? h : null;
    let line = h ? Math.max(0, before - cut) : 0;
    if (signal && line > 0.6 && line < BEHIND) {
      // what lies behind it belongs to the junction
      let off = Math.min(line, at - 1) - 0.3;
      while (off > 0.05) {
        const p = pieces[pieces.length - 1], d = Math.min(off, p.length);
        rest.unshift({ ...p, at: 0, length: d, skip: p.skip + p.length - d });
        (off -= d), (at -= d), (line -= d);
        if (p.length - d < 0.05 && pieces.length > 1) pieces.pop();
        else p.length -= d;
      }
    }
    const end = pieces[pieces.length - 1], foot = 2 * end.street + (end.back ? 1 : 0);
    let wide = 0, far = 0, shared = true;
    for (const p of pieces) {
      const s = streets[p.street];
      (wide += ((s.l + s.r) / 10) * p.length), (far += p.length), (shared &&= !s.oneway || s.fwd > 1);
    }
    all.push({
      id: all.length, pieces, length: at, cls: Math.min(streets[d0 >> 1].cls, streets[last >> 1].cls), through: shared && Math.min(streets[d0 >> 1].cls, streets[last >> 1].cls) === ROAD.tertiary ? Math.min(1, Math.max(0, (wide / far - THROUGH[0]) / (THROUGH[1] - THROUGH[0]))) : 0, limit, lanes: Math.min(SLOTS, lanesIn(d0).length), first: 0,
      o0: lanesIn(d0).map((o) => o * sign(d0)), o1: lanesIn(foot).map((o) => o * sign(foot)), o2: lanesIn(last).map((o) => o * sign(last)), from: placeOn(courses[p0.street], p0, 0), to: placeOn(courses[end.street], end, end.length), rest, mouth,
      a: root(tail(d0)), b: root(tip(last)), rule: signal ? RULE.signal : h ? RULE.stop : RULE.none, signal: signal?.signal ?? 0, phase: signal?.phase ?? 0, line,
      turn: arrows(streets[last >> 1], !!(last & 1)),
    });
  };
  for (let d = 0; d < 2 * S; d++) if (goes(d) && prior[d] < 0) build(d);
  for (let d = 0; d < 2 * S; d++) if (goes(d) && runAt[d] < 0) build(d);

  // ---- moves: from which run into which, by which turn and from which lane to which
  const out = new Map<number, Run[]>(), links = new Map<number, number[]>();
  for (const r of all) push(out, r.a, r);
  streets.forEach((s, i) => {
    if (!inner[i]) return;
    push(links, s.a, s.b);
    if (!s.oneway) push(links, s.b, s.a);
  });
  const head = (r: Run) => tail(2 * r.pieces[0].street + (r.pieces[0].back ? 1 : 0)), final = (r: Run) => r.rest[r.rest.length - 1] ?? r.pieces[r.pieces.length - 1], foot = (r: Run) => tip(2 * final(r).street + (final(r).back ? 1 : 0));
  const moves = all.map((r): Move[] => {
    // the nodes of the junction that can be reached from where the run ends
    const seen = [foot(r)], list: Move[] = [];
    for (let i = 0; i < seen.length; i++) for (const n of links.get(seen[i]) ?? []) if (!seen.includes(n)) seen.push(n);
    for (const q of out.get(r.b) ?? []) {
      if (!seen.includes(head(q)) || (r.cls === ROAD.motorway) !== (q.cls === ROAD.motorway) || final(r).street === q.pieces[0].street) continue;
      const g = r.mouth, f = g[2] * q.from[2] + g[3] * q.from[3], c = -g[3] * q.from[2] + g[2] * q.from[3], turn = f > 0.75 ? TURN.ahead : c > 0 ? TURN.right : TURN.left;
      // (not back along the other carriageway, nor across a big junction into a street that goes on far aside)
      if (f < -0.8 || (turn === TURN.ahead && Math.abs(beside(g, q.from)) > 12 + 0.25 * far(q.from[0] - g[0], q.from[1] - g[1]))) continue;
      list.push({ from: r, to: q, turn, pairs: [], ways: [] });
    }
    pair(r, list);
    return list.filter((m) => m.pairs.length);
  });

  // ---- which runs can be driven for ever: all that is reached from there leads on (or out of the map, and in again elsewhere)
  const border = (r: Run, n: number) => arms.get(n)!.length === 1 && r.cls >= ROAD.tertiary, used = new Uint8Array(all.length), N = all.length;
  for (const ground of [true, false]) {
    const mine = all.filter((r) => (r.cls !== ROAD.motorway) === ground), fore: number[][] = Array.from({ length: N + 1 }, () => []), rear: number[][] = Array.from({ length: N + 1 }, () => []);
    const join = (a: number, b: number) => (fore[a].push(b), rear[b].push(a));
    for (const r of mine) {
      for (const m of moves[r.id]) join(r.id, m.to.id);
      if (border(r, r.b)) join(r.id, N);
      if (border(r, r.a)) join(N, r.id);
    }
    const reach = (g: number[][], from: number) => {
      const on = new Uint8Array(N + 1), stack = [from];
      on[from] = 1;
      while (stack.length) for (const b of g[stack.pop()!]) if (!on[b]) (on[b] = 1), stack.push(b);
      return on;
    };
    // (from the map's border; a network without one: from its biggest street)
    const seed = fore[N].length && rear[N].length ? N : mine.length ? mine.reduce((a, b) => (b.length * b.cls > a.length * a.cls ? b : a)).id : -1;
    if (seed < 0) continue;
    const f = reach(fore, seed), b = reach(rear, seed);
    for (const r of mine) used[r.id] = f[r.id] & b[r.id];
  }
  const runs = all.filter((r) => used[r.id]), mv = runs.map((r) => moves[r.id].filter((m) => used[m.to.id])), isBorder = runs.map((r) => [border(r, r.a), border(r, r.b)]);
  let lanes = 0;
  runs.forEach((r, i) => ((r.id = i), (r.first = lanes), (lanes += r.lanes), fill(r, mv[i])));

  // ---- ways
  const ways: Way[] = [];
  for (const list of mv) for (const m of list) for (const [i, j] of m.pairs) m.ways.push(ways.length), ways.push(curve(m, i, j, courses, lanesIn));

  // ---- arrays
  const n = lanes + ways.length, fresh = () => new Float64Array(n), W: Web = {
    runs, lanes, n, length: fresh(), speed: fresh(), runOf: new Int32Array(lanes), slotOf: new Int32Array(lanes),
    holdAt: new Int32Array(lanes + 1), holds: { at: new Float64Array(0), kind: new Uint8Array(0), light: new Int32Array(0) }, stripes: new Float64Array(lanes), callAt: new Int32Array(lanes + 1), calls: new Float64Array(0),
    from: new Int32Array(n).fill(-1), to: new Int32Array(n).fill(-1), moveOf: new Int32Array(n).fill(-1),
    way: { at: new Int32Array(n + 1), x: new Float64Array(0), z: new Float64Array(0), s: new Float64Array(0) },
    lead: fresh(), aside: fresh(), tight: fresh(), light: new Int32Array(n), ahead: fresh(), rails: new Int32Array(n), zebra: fresh(), crowd: fresh(), over: new Int32Array(n), wait: fresh().fill(-1),
    crossAt: new Int32Array(n + 1), cross: null as unknown as Cross, forkAt: new Int32Array(n + 1), fork: null as unknown as Web['fork'],
    moveAt: new Int32Array(runs.length + 1), moves: null as unknown as Web['moves'], inlets: [], outlet: new Uint8Array(runs.length),
  };
  const hAt: number[] = [], hKind: number[] = [], hLight: number[] = [], fed = new Uint8Array(runs.length), stripes = zebras(streets, drives, courses), behind = new Map<Run, { at: number; light: number; wide: number }>();
  for (const r of runs) {
    // the stop lines on it, as they are met
    const mine: [number, number, number][] = [];
    for (const p of r.pieces) for (const h of streets[p.street].holds) {
      if (h.back !== p.back || h.kind === HOLD.yield) continue;
      const at = p.at + (p.back ? courses[p.street].length - h.at / 10 : h.at / 10) - p.skip;
      if (at > 0.2 && at <= r.length + 1.5) mine.push([Math.min(at, r.length), h.kind, h.kind === HOLD.signal ? 2 * h.signal + h.phase : h.kind === RAILS ? h.signal : 0]);
    }
    if (r.rule === RULE.signal && !mine.some((h) => h[1] === HOLD.signal && h[0] > r.length - 1.5)) mine.push([r.length - r.line, HOLD.signal, 2 * r.signal + r.phase]);
    // the crosswalks of the other direction's stop lines: at its beginning, where it comes out of a junction, and on the way
    let first = 0;
    for (const p of r.pieces) for (const [back, at, light, wide] of stripes[p.street]) {
      const s = p.at + (p.back ? courses[p.street].length - at : at) - p.skip;
      if (back !== p.back || s < -2.5 || s > r.length) continue;
      if (s < 9) {
        if (s + 2.6 > first) behind.set(r, { at: s - 2.2, light, wide });
        first = Math.max(first, s + 2.6);
      }
      else if (!mine.some((h) => h[0] < s && h[0] > s - 12)) mine.push([s - STRIPES + 2.3, KEEP, 0]);
    }
    mine.sort((a, b) => a[0] - b[0]);
    const bend = bendOf(r, courses), v = Math.min(r.limit, Math.sqrt(GRIP * Math.max(4, bend)));
    for (let k = 0; k < r.lanes; k++) {
      const i = r.first + k;
      (W.length[i] = r.length), (W.speed[i] = v), (W.tight[i] = bend), (W.runOf[i] = r.id), (W.slotOf[i] = k), (W.holdAt[i] = hAt.length);
      W.stripes[i] = first;
      for (const h of mine) hAt.push(h[0]), hKind.push(h[1]), hLight.push(h[2]);
    }
    for (const m of mv[r.id]) fed[m.to.id] = 1;
    if (isBorder[r.id][1] && !mv[r.id].length) W.outlet[r.id] = 1;
  }
  W.holdAt[lanes] = hAt.length;
  W.holds = { at: Float64Array.from(hAt), kind: Uint8Array.from(hKind), light: Int32Array.from(hLight) };
  if (opts.stops) calls(W, opts.stops, streets, courses);
  W.inlets = [true, false].map((ground) => Int32Array.from(runs.filter((r) => (r.cls !== ROAD.motorway) === ground && isBorder[r.id][0] && !fed[r.id]).map((r) => r.id)));
  // moves
  const quarter = ({ from: a, to: b }: Run) => opts.nights?.find((q) => far((a[0] + b[0]) / 2 - q.x, (a[1] + b[1]) / 2 - q.z) < q.r), sought = (r: Run) => SOUGHT * (quarter(r) ? NIGHTLY : 1);
  const mTo: number[] = [], mTurn: number[] = [], mWeight: number[] = [], mWay: number[] = [], number = new Map<Move, number>();
  for (const r of runs) {
    W.moveAt[r.id] = mTo.length;
    for (const m of mv[r.id]) {
      const line = new Array<number>(SLOTS).fill(-1);
      number.set(m, mTo.length);
      // (one way a lane: where a lane begins in front, its neighbour's second way leads there)
      m.pairs.forEach(([i], u) => line[i] < 0 && (line[i] = lanes + m.ways[u]));
      let w = (FLOW[m.to.cls] + (sought(m.to) - FLOW[m.to.cls]) * m.to.through) * m.to.lanes * (m.to.cls === ROAD.secondary ? (quarter(m.to)?.avenues ?? 1) : 1);
      if (m.turn === TURN.left) w *= 0.8;
      // right turns wait for those who come towards them: few where they have no lane of their own
      if (m.turn === TURN.right) w *= r.rule !== RULE.signal ? 0.35 : r.lanes === 1 && r.cls >= ROAD.tertiary ? 0.3 : 0.6;
      mTo.push(m.to.id), mTurn.push(m.turn), mWeight.push(w), mWay.push(...line);
    }
  }
  W.moveAt[runs.length] = mTo.length;
  W.moves = { to: Int32Array.from(mTo), turn: Uint8Array.from(mTurn), weight: Float64Array.from(mWeight), way: Int32Array.from(mWay) };
  // ways
  const walks = opts.crosswalks && crosswalks(opts.crosswalks);
  const wx: number[] = [], wz: number[] = [], ws: number[] = [];
  ways.forEach((w, k) => {
    const i = lanes + k, r = w.move.from;
    (W.length[i] = w.length), (W.speed[i] = w.speed), (W.from[i] = w.from), (W.to[i] = w.to), (W.moveOf[i] = number.get(w.move)!), (W.way.at[i] = wx.length), (W.lead[i] = w.lead), (W.aside[i] = w.aside), (W.tight[i] = w.tight);
    (W.light[i] = r.rule === RULE.signal ? 2 * r.signal + r.phase : 0), (W.ahead[i] = r.line);
    // (the people cross the other street's vehicles' way while those stand; whoever goes on along his street meets them, too, where that bends)
    if (opts.walkers && r.rule === RULE.signal && (w.move.turn !== TURN.ahead || bends(w.move, courses))) {
      const z = walks ? walks(w, courses) : behind.get(w.move.to), at = z && (walks ? z.at : w.length + z.at);
      if (z && at! > FIRST && (walks || z.light === 2 * r.signal + 1 - r.phase)) (W.zebra[i] = at!), (W.crowd[i] = z.wide / WALK + TAIL), (W.over[i] = walks ? z.light : W.light[i]);
    }
    for (let u = 0; u < w.x.length; u++) wx.push(w.x[u]), wz.push(w.z[u]), ws.push(w.s[u]);
    // (over the rails: it comes past the crossing's middle)
    opts.crossings?.forEach((c, no) => {
      for (let u = 1; u < w.x.length; u++) {
        const ax = w.x[u - 1] - c.x, az = w.z[u - 1] - c.z, bx = w.x[u] - c.x, bz = w.z[u] - c.z, a = ax * c.dx + az * c.dz, b = bx * c.dx + bz * c.dz;
        if (a * b > 0 || a === b) continue;
        const f = a / (a - b), side = (az + (bz - az) * f) * c.dx - (ax + (bx - ax) * f) * c.dz;
        if (side * side < (c.wide + 1) * (c.wide + 1)) W.rails[i] = no + 1;
      }
    });
  });
  W.way.at[n] = wx.length;
  (W.way.x = Float64Array.from(wx)), (W.way.z = Float64Array.from(wz)), (W.way.s = Float64Array.from(ws));
  crossings(W, ways.map((w) => ({ run: w.move.from, turn: w.move.turn })));
  return W;
}

function push<T>(map: Map<number, T[]>, k: number, v: T) {
  const l = map.get(k);
  if (l) l.push(v);
  else map.set(k, [v]);
}

/** Whether who goes on along a street comes round a corner there (30°): the people behind it have the same light then. */
function bends({ from, to }: Move, courses: Course[]) {
  const p = from.pieces[from.pieces.length - 1], q = to.pieces[0], a = placeOn(courses[p.street], p, p.length), b = placeOn(courses[q.street], q, 0);
  return a[2] * b[2] + a[3] * b[3] < 0.87;
}

/** m of the street behind a junction on which a crosswalk is looked for; m a crosswalk is taken for longer at both ends; m from its middle to where the stripes begin; m a way goes before the first */
const BEYOND = 25, ENDS = 1, HALF = 2.2, FIRST = 2;
/**
 * The first crosswalk a way (and the street it leads to) goes over whose people have green while he drives: with his own
 * light, or with that of other signals, which have a round of their own.
 */
function crosswalks(list: readonly number[]) {
  const CELL = 32, cells = new Map<number, number[]>(), cell = (x: number, z: number) => (Math.floor(x / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;
  for (let i = 0; i < list.length; i += 5) {
    const [ax, az, bx, bz] = list.slice(i, i + 4).map((v) => v / 10), n = Math.max(1, Math.ceil(far(bx - ax, bz - az) / 8)), at = new Set<number>();
    for (let k = 0; k <= n; k++) at.add(cell(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n));
    for (const c of at) push(cells, c, i);
  }
  return (w: Way, courses: Course[]) => {
    const { from, to } = w.move, own = 2 * from.signal + from.phase, x = w.x.slice(), z = w.z.slice(), s = w.s.slice();
    // (on along the lane it comes to: as far beside the street's middle as it ends there)
    const first = placeOn(courses[to.pieces[0].street], to.pieces[0], 0), n = x.length - 1, beside = (x[n] - first[0]) * -first[3] + (z[n] - first[1]) * first[2];
    for (let d = 2, k = 0; d <= Math.min(BEYOND, to.length); d += 2) {
      while (k + 1 < to.pieces.length && to.pieces[k + 1].at <= d) k++;
      const p = to.pieces[k], g = placeOn(courses[p.street], p, Math.min(p.length, d - p.at));
      x.push(g[0] - g[3] * beside), z.push(g[1] + g[2] * beside), s.push(w.length + d);
    }
    let best: { at: number; light: number; wide: number } | undefined;
    for (let u = 1; u < x.length && !best; u++) {
      const dx = x[u] - x[u - 1], dz = z[u] - z[u - 1], m = far(dx, dz), near = new Set([...cells.get(cell(x[u - 1], z[u - 1])) ?? [], ...cells.get(cell(x[u], z[u])) ?? []]);
      if (m < 1e-6) continue;
      for (const i of near) {
        const light = list[i + 4], ax = list[i] / 10, az = list[i + 1] / 10, ex = list[i + 2] / 10 - ax, ez = list[i + 3] / 10 - az, wide = far(ex, ez), det = dx * ez - dz * ex;
        // (his own signal's other half: they stand while he drives)
        if (light >> 1 === from.signal && light !== own) continue;
        if (det * det < sq(0.4 * m * wide)) continue;
        const f = ((ax - x[u - 1]) * ez - (az - z[u - 1]) * ex) / det, g = ((ax - x[u - 1]) * dz - (az - z[u - 1]) * dx) / det;
        if (f < 0 || f > 1 || g < -ENDS / wide || g > 1 + ENDS / wide) continue;
        const at = s[u - 1] + (s[u] - s[u - 1]) * f - (HALF * m * wide) / Math.abs(det);
        // (one he stands before already is no matter of his way)
        if (at > FIRST && (!best || at < best.at)) best = { at, light, wide };
      }
    }
    return best;
  };
}

/**
 * The crosswalk behind a stop line leads over the whole street, also where the other direction has a carriageway of its
 * own and no line. For each street: [the direction that has to do with it, where its middle is (m along the street), the
 * light of the vehicles that stop before it (signal · 2 + phase), how long the way over it is (m)].
 */
function zebras(streets: Street[], drives: boolean[], courses: Course[]) {
  const CELL = 40, at = new Map<number, number[][]>(), cell = (x: number, z: number) => (Math.floor(x / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;
  streets.forEach((s, i) => {
    if (drives[i]) for (const h of s.holds) if (h.kind === HOLD.signal) {
      const g = along(courses[i], h.at / 10), d = h.back ? -1 : 1, m = (STRIPES - 2.3) * d;
      push(at, cell(g[0], g[1]), [g[0] + g[2] * m, g[1] + g[3] * m, g[2] * d, g[3] * d, s.level, 2 * h.signal + h.phase, i, (s.l + s.r) / 10]);
    }
  });
  return streets.map((s, i) => {
    const out: [boolean, number, number, number][] = [], c = courses[i];
    if (!drives[i]) return out;
    for (let k = 1; k < c.x.length; k++) {
      const m = c.s[k] - c.s[k - 1] || 1, dx = (c.x[k] - c.x[k - 1]) / m, dz = (c.z[k] - c.z[k - 1]) / m, n = Math.max(1, Math.ceil(m / CELL)), done = new Set<number>();
      for (let u = 0; u <= n; u++) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) {
        const q = cell(c.x[k - 1] + (dx * m * u) / n + a * CELL, c.z[k - 1] + (dz * m * u) / n + b * CELL);
        if (done.has(q)) continue;
        done.add(q);
        for (const [px, pz, tx, tz, level, light, own, wide] of at.get(q) ?? []) {
          const cos = dx * tx + dz * tz, back = cos > 0;
          if (cos * cos < 0.81 || level !== s.level || (back && s.oneway)) continue;
          // where the street's line meets the crosswalk's middle, and how far to the right of the one who drives it that way its stop line lies
          const f = ((px - c.x[k - 1]) * tx + (pz - c.z[k - 1]) * tz) / cos, side = ((px - c.x[k - 1] - dx * f) * -dz + (pz - c.z[k - 1] - dz * f) * dx) * (back ? -1 : 1);
          if (f >= (k > 1 ? 0 : -3) && f <= m + (k < c.x.length - 1 ? 0 : 3) && side > -3 && side < 35 && !out.some((o) => o[0] === back && Math.abs(o[1] - c.s[k - 1] - f) < 3)) out.push([back, c.s[k - 1] + f, light, own === i ? wide : wide + (s.l + s.r) / 10]);
        }
      }
    }
    return out;
  });
}

/** m: how far from the middle of the lane beside it a stop's pole is looked for (from, to); how long the bus is that calls there; how far before a stop line and beyond the pole its front stands; two stops nearer to each other than this are one */
const POLE = [0.9, 8], BUS = 13, SHY = 4, NOSE = 1.5, APART = 40;
/** Finds the lane beside each bus stop, on whose left it stands, and where a bus halts on it. */
function calls(W: Web, stops: readonly number[], streets: Street[], courses: Course[]) {
  const CELL = 40, cells = new Map<number, number[]>(), n = stops.length / 2, best = new Float64Array(n).fill(1e9), lane = new Int32Array(n).fill(-1), at = new Float64Array(n), cell = (i: number, j: number) => (i + 512) * 1024 + j + 512;
  for (let k = 0; k < n; k++) push(cells, cell(Math.floor(stops[2 * k] / 10 / CELL), Math.floor(stops[2 * k + 1] / 10 / CELL)), k);
  for (const r of W.runs) if (r.cls >= ROAD.street && r.cls <= ROAD.primary && r.length > BUS + r.line + SHY + 4) for (const p of r.pieces) {
    const c = courses[p.street], d = p.back ? -1 : 1;
    if (streets[p.street].level !== 0) continue;
    for (let u = 1; u < c.x.length; u++) {
      const ax = c.x[u - 1], az = c.z[u - 1], m = c.s[u] - c.s[u - 1] || 1, dx = (c.x[u] - ax) / m, dz = (c.z[u] - az) / m;
      for (let i = Math.floor((Math.min(ax, c.x[u]) - 12) / CELL); i <= Math.floor((Math.max(ax, c.x[u]) + 12) / CELL); i++) for (let j = Math.floor((Math.min(az, c.z[u]) - 12) / CELL); j <= Math.floor((Math.max(az, c.z[u]) + 12) / CELL); j++) for (const k of cells.get(cell(i, j)) ?? []) {
        const px = stops[2 * k] / 10 - ax, pz = stops[2 * k + 1] / 10 - az, f = px * dx + pz * dz, off = r.o0[0] - (pz * dx - px * dz) * d, s = p.at - p.skip + (p.back ? c.length - c.s[u - 1] - f : c.s[u - 1] + f);
        if (f < 0 || f > m || off < POLE[0] || off > POLE[1] || off >= best[k] || s < 2 || s > r.length) continue;
        (best[k] = off), (lane[k] = r.first), (at[k] = Math.min(r.length - r.line - SHY, Math.max(BUS, s + NOSE)));
      }
    }
  }
  const by = new Map<number, number[]>(), out: number[] = [];
  lane.forEach((l, k) => l >= 0 && push(by, l, at[k]));
  for (let l = 0; l < W.lanes; l++) {
    W.callAt[l] = out.length;
    let last = -1e9;
    for (const s of (by.get(l) ?? []).sort((a, b) => a - b)) if (s - last >= APART) out.push((last = s));
  }
  (W.callAt[W.lanes] = out.length), (W.calls = Float64Array.from(out));
}

/** the streets on the ground that lie across a railway */
function crossed(streets: Street[], rails: ArrayLike<number>[]) {
  const out = new Set<number>(), CELL = 64, at = new Map<number, number[][]>();
  if (!rails.length) return out;
  /** the cells a stretch lies in */
  const cells = (ax: number, az: number, bx: number, bz: number, f: (k: number) => void) => {
    for (let i = Math.floor(Math.min(ax, bx) / CELL); i <= Math.floor(Math.max(ax, bx) / CELL); i++) for (let j = Math.floor(Math.min(az, bz) / CELL); j <= Math.floor(Math.max(az, bz) / CELL); j++) f((i + 512) * 1024 + j + 512);
  };
  streets.forEach((s, k) => {
    if (s.level !== 0 || s.cls < ROAD.street) return;
    for (let u = 2; u < s.line.length; u += 2) {
      const q = [s.line[u - 2] / 10, s.line[u - 1] / 10, s.line[u] / 10, s.line[u + 1] / 10, k];
      cells(q[0], q[1], q[2], q[3], (c) => push(at, c, q));
    }
  });
  for (const t of rails) for (let i = 2; i < t.length; i += 2) {
    const ax = t[i - 2], az = t[i - 1], bx = t[i], bz = t[i + 1];
    cells(ax, az, bx, bz, (c) => at.get(c)?.forEach(([cx, cz, dx, dz, k]) => {
      const side = (px: number, pz: number) => (bx - ax) * (pz - az) - (bz - az) * (px - ax), of = (px: number, pz: number) => (dx - cx) * (pz - cz) - (dz - cz) * (px - cx);
      if (side(cx, cz) * side(dx, dz) <= 0 && of(ax, az) * of(bx, bz) <= 0) out.add(k);
    }));
  }
  return out;
}

/** the arrows on a street's lanes for the traffic of one direction */
function arrows(s: Street, back: boolean): number[] {
  return !s.turn.length ? [] : back ? s.turn.slice(s.fwd) : s.turn.slice(0, Math.max(1, s.fwd));
}

/** How far to the right of straight on from `p` the place `q` lies that is driven on in nearly the same direction (m). */
function beside(p: Spot, q: Spot) {
  const ux = p[2] + q[2], uz = p[3] + q[3];
  return ((p[0] - q[0]) * uz + (q[1] - p[1]) * ux) / far(ux, uz);
}
/** A lane's middle and direction where its run begins (0) or meets the junction (1). */
function gate(r: Run, slot: number, end: 0 | 1): Spot {
  const g = end ? r.mouth : r.from, o = (end ? r.o2 : r.o0)[slot];
  return [g[0] - g[3] * o, g[1] + g[2] * o, g[2], g[3]];
}

/** Says for each move of a run which of its lanes it is made from, and into which lane each leads. */
function pair(r: Run, list: Move[]) {
  const n = r.lanes, has = (t: number) => list.some((m) => m.turn === t), signed = r.turn.length === n && r.turn.some((g) => g < 255);
  const G = GLYPH, allows = [[G.left, G.aheadLeft, G.leftRight, G.all], [G.ahead, G.aheadLeft, G.aheadRight, G.all], [G.right, G.aheadRight, G.leftRight, G.all]] as number[][];
  for (const m of list) {
    const k = m.to.lanes, slots = Array.from({ length: n }, (_, i) => i), share = has(TURN.ahead) ? 1 : Math.max(1, n >> 1);
    let on = slots.filter((i) => (signed && r.turn[i] < 255 ? allows[m.turn].includes(r.turn[i]) : m.turn === TURN.ahead || (m.turn === TURN.left ? i < share : i >= n - share)));
    // (arrows for a turn that the map knows under another name: the outermost lane then)
    if (!on.length && !(signed && m.turn !== TURN.ahead && has(TURN.ahead))) on = m.turn === TURN.left ? [0] : m.turn === TURN.right ? [n - 1] : slots;
    if (!on.length) continue;
    if (m.turn === TURN.left) on.forEach((i, u) => u < k && m.pairs.push([i, u]));
    else if (m.turn === TURN.right) on.reverse().forEach((i, u) => u < k && m.pairs.push([i, k - 1 - u]));
    else {
      // ahead: into the lanes that lie in front, each lane its own
      const ux = r.mouth[2] + m.to.from[2], uz = r.mouth[3] + m.to.from[3], q = far(ux, uz), side = (g: Spot) => (-g[0] * uz + g[1] * ux) / q;
      const A = on.map((i) => side(gate(r, i, 1))), B = Array.from({ length: k }, (_, j) => side(gate(m.to, j, 0))), c = Math.min(on.length, k);
      let best = 1e9, a0 = 0, b0 = 0;
      for (let a = 0; a + c <= on.length; a++) for (let b = 0; b + c <= k; b++) {
        let d = 0;
        for (let u = 0; u < c; u++) d += Math.abs(B[b + u] - A[a + u]);
        if (d < best - 1e-9) (best = d), (a0 = a), (b0 = b);
      }
      for (let u = 0; u < c; u++) m.pairs.push([on[a0 + u], b0 + u]);
      // a lane that begins there is reached from the one beside it
      for (let j = b0 - 1; j >= 0; j--) if (B[b0] - B[j] < 4.5) m.pairs.push([on[a0], j]);
      for (let j = b0 + c; j < k; j++) if (B[j] - B[b0 + c - 1] < 4.5) m.pairs.push([on[a0 + c - 1], j]);
    }
  }
  fill(r, list);
}
/** A lane from which no move is left does what the one beside it does (it ends there). */
function fill(r: Run, list: Move[]) {
  for (let i = 0; i < r.lanes; i++) {
    if (list.some((m) => m.pairs.some((p) => p[0] === i))) continue;
    let best: Move | null = null, d = 99, to = 0;
    for (const m of list) for (const p of m.pairs) if (Math.abs(p[0] - i) < d) (d = Math.abs(p[0] - i)), (best = m), (to = p[1] + i - p[0]);
    if (best) best.pairs.push([i, Math.min(best.to.lanes - 1, Math.max(0, to))]);
  }
}

/** The way from one lane to another across a junction. */
function curve(m: Move, i: number, j: number, courses: Course[], lanesIn: (d: number) => number[]): Way {
  const r = m.from, p = gate(r, i, 1), q = gate(m.to, j, 0), gap = far(q[0] - p[0], q[1] - p[1]), turn = p[2] * q[3] - p[3] * q[2], f = p[2] * q[2] + p[3] * q[3];
  let aside = 0, ex = q[0], ez = q[1];
  if (m.turn === TURN.ahead) {
    // beside the way straight on by more than such a short stretch can take: straight on, and over afterwards (a wide
    // junction is room enough). After a long stretch only as far as there are lanes beside it, what is left over is
    // taken in the curve
    const side = beside(p, q), most = Math.max(0.1 * gap + 0.1, (gap * gap) / 90), o = m.to.o0[j], last = m.to.o0[m.to.lanes - 1], spare = Math.max(0.3, 4 - 0.4 * gap);
    if (Math.abs(side) > most) {
      aside = Math.min(last - o + spare, Math.max(m.to.o0[0] - o - spare, -(side - Math.sign(side) * most)));
      (ex += -q[3] * aside), (ez += q[2] * aside);
    }
  }
  const x: number[] = [], z: number[] = [], s: number[] = [], dx = ex - p[0], dz = ez - p[1], d = far(dx, dz);
  let h0 = d * 0.36, h1 = d * 0.36;
  if (Math.abs(turn) > 0.2) {
    // the corner where the two lanes' lines meet: the curve leaves the one and joins the other before it
    const a = (dx * q[3] - dz * q[2]) / turn, b = (p[2] * dz - p[3] * dx) / turn;
    if (a > 0.8 && b > 0.8 && a < 2.5 * d && b < 2.5 * d) (h0 = a * 0.58), (h1 = b * 0.58);
  }
  if (f < -0.3 && h0 < 0.3 * d) (h0 = 0.6 * d), (h1 = 0.6 * d);
  const n = d < 1.5 ? 1 : Math.min(28, Math.max(Math.abs(turn) > 0.05 ? 6 : 3, Math.ceil(d / 1.6))), x1 = p[0] + p[2] * h0, z1 = p[1] + p[3] * h0, x2 = ex - q[2] * h1, z2 = ez - q[3] * h1;
  // from the stop line on: along what is left of the lane
  let length = 0, tight = 1e9;
  const put = (a: number, b: number) => {
    const u = x.length;
    if (u) length += far(a - x[u - 1], b - z[u - 1]);
    x.push(a), z.push(b), s.push(length);
  };
  for (const g of r.rest) {
    const o = lanesIn(2 * g.street + (g.back ? 1 : 0))[i] * (g.back ? -1 : 1), k = Math.max(1, Math.ceil(g.length / 2.5));
    for (let u = 0; u < k; u++) {
      const at = placeOn(courses[g.street], g, (g.length * u) / k);
      put(at[0] - at[3] * o, at[1] + at[2] * o);
    }
  }
  if (x.length) put(p[0], p[1]);
  const lead = length, k0 = Math.max(0, x.length - 1);
  if (x.length) x.pop(), z.pop(), s.pop();
  for (let k = 0; k <= n; k++) {
    const t = k / n, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, e = t * t * t;
    if (k) put(a * p[0] + b * x1 + c * x2 + e * ex, a * p[1] + b * z1 + c * z2 + e * ez);
    else x.push(p[0]), z.push(p[1]), s.push(length);
    if (k > 1) {
      const q = k0 + k, ax = x[q - 1] - x[q - 2], az = z[q - 1] - z[q - 2], bx = x[q] - x[q - 1], bz = z[q] - z[q - 1], w = Math.abs(ax * bz - az * bx);
      if (w > 1e-6) tight = Math.min(tight, (far(ax, az) * far(bx, bz) * far(ax + bx, az + bz)) / (2 * w));
    }
  }
  const side = Math.sqrt(GRIP * tight);
  return { from: r.first + i, to: m.to.first + j, move: m, lead, aside, x, z, s, length, tight, speed: Math.max(2.2, m.turn === TURN.ahead ? Math.min(r.limit, m.to.limit, side * 1.25) : Math.min(TURNS, side)) };
}

/** the radius of a run's sharpest bend (m) */
function bendOf(r: Run, courses: Course[]) {
  let tight = 1e9;
  for (const p of r.pieces) {
    const c = courses[p.street], n = c.s.length, a = p.back ? c.length - p.skip - p.length : p.skip, b = a + p.length;
    for (let i = 1; i < n - 1; i++) {
      if (c.s[i] <= a + 1 || c.s[i] >= b - 1) continue;
      const u = c.s[i] - c.s[i - 1], w = c.s[i + 1] - c.s[i], ux = (c.x[i] - c.x[i - 1]) / u, uz = (c.z[i] - c.z[i - 1]) / u, vx = (c.x[i + 1] - c.x[i]) / w, vz = (c.z[i + 1] - c.z[i]) / w, dot = ux * vx + uz * vz;
      if (dot > 0.985) continue;
      // the corner is driven round over the shorter of its legs (at most 9 m of it)
      const leg = Math.min(9, u / 2 + 2, w / 2 + 2);
      tight = Math.min(tight, (leg * (1 + dot)) / Math.max(1e-3, Math.abs(ux * vz - uz * vx)));
    }
  }
  return tight;
}

/** Which ways cross or join, where, and who gives way; where one waits inside; which ways leave a lane together. */
function crossings(W: Web, of: { run: Run; turn: number }[]) {
  const { lanes, n, way } = W, groups = new Map<number, number[]>();
  of.forEach((o, k) => push(groups, o.run.b, k));
  // every way as places at most a metre apart
  const px: Float64Array[] = [], pz: Float64Array[] = [], step: number[] = [], box: number[][] = [];
  of.forEach((_, k) => {
    const i = lanes + k, L = W.length[i], m = Math.max(1, Math.ceil(L)), a = way.at[i], b = way.at[i + 1], x = new Float64Array(m + 1), z = new Float64Array(m + 1), q = [1e9, 1e9, -1e9, -1e9];
    for (let u = 0, c = a; u <= m; u++) {
      const s = (L * u) / m;
      while (c < b - 2 && way.s[c + 1] < s) c++;
      const f = (s - way.s[c]) / (way.s[c + 1] - way.s[c] || 1);
      (x[u] = way.x[c] + (way.x[c + 1] - way.x[c]) * f), (z[u] = way.z[c] + (way.z[c + 1] - way.z[c]) * f);
      (q[0] = Math.min(q[0], x[u])), (q[1] = Math.min(q[1], z[u])), (q[2] = Math.max(q[2], x[u])), (q[3] = Math.max(q[3], z[u]));
    }
    px.push(x), pz.push(z), step.push(L / m), box.push(q);
  });
  const found: { way: number; a: number; b: number; fa: number; fb: number; give: number; joins: number }[][] = of.map(() => []), forks: [number, number][][] = of.map(() => []);
  for (const list of groups.values()) for (let u = 0; u < list.length; u++) for (let v = u + 1; v < list.length; v++) {
    const p = list[u], q = list[v], A = box[p], B = box[q], ip = lanes + p, iq = lanes + q, ax = px[p], az = pz[p], bx = px[q], bz = pz[q], joins = W.to[ip] === W.to[iq];
    // (two that lead into one lane meet there, also if one of them comes out beside it)
    if (!joins && (A[0] > B[2] + CLOSE || B[0] > A[2] + CLOSE || A[1] > B[3] + CLOSE || B[1] > A[3] + CLOSE)) continue;
    if (W.from[ip] === W.from[iq]) {
      // together as far as they lie on each other
      let k = 0;
      const m = Math.min(ax.length, bx.length);
      while (k < m && far(ax[k] - bx[k], az[k] - bz[k]) < 2.1) k++;
      forks[p].push([iq, k * step[p]]), forks[q].push([ip, k * step[q]]);
      continue;
    }
    const P = W.length[ip], Q = W.length[iq], stride = step[q];
    let a0 = 1e9, a1 = -1, b0 = 1e9, b1 = -1;
    for (let i = 0; i < ax.length; i++) for (let j = 0; j < bx.length; ) {
      const d = far(ax[i] - bx[j], az[i] - bz[j]) - CLOSE;
      if (d >= 0) j += Math.max(1, Math.floor(d / stride));
      else (a0 = Math.min(a0, i)), (a1 = i), (b0 = Math.min(b0, j)), (b1 = Math.max(b1, j)), j++;
    }
    if (a1 < 0) {
      if (!joins) continue;
      (a0 = a1 = ax.length - 1), (b0 = b1 = bx.length - 1);
    }
    const za = Math.max(0, a0 * step[p] - 0.5), zb = joins ? P : Math.min(P, a1 * step[p] + 0.5), fa = Math.max(0, b0 * stride - 0.5), fb = joins ? Q : Math.min(Q, b1 * stride + 0.5), [g, h] = order(of[p], of[q]);
    found[p].push({ way: iq, a: za, b: zb, fa, fb, give: g, joins: joins ? 1 : 0 });
    found[q].push({ way: ip, a: fa, b: fb, fa: za, fb: zb, give: h, joins: joins ? 1 : 0 });
  }
  const total = found.reduce((a, f) => a + f.length, 0), fresh = () => new Float64Array(total), c: Cross = { way: new Int32Array(total), a: fresh(), b: fresh(), fa: fresh(), fb: fresh(), give: new Uint8Array(total), joins: new Uint8Array(total) };
  const fw: number[] = [], fu: number[] = [];
  let at = 0;
  of.forEach((o, k) => {
    const i = lanes + k;
    (W.crossAt[i] = at), (W.forkAt[i] = fw.length);
    let wait = 1e9;
    found[k].sort((p, q) => p.a - q.a);
    for (const f of found[k]) {
      (c.way[at] = f.way), (c.a[at] = f.a), (c.b[at] = f.b), (c.fa[at] = f.fa), (c.fb[at] = f.fb), (c.give[at] = f.give), (c.joins[at] = f.joins), at++;
      if (f.give === GIVE.always) wait = Math.min(wait, f.a);
    }
    // those who turn right at a signal wait in the middle, before the first way they would cut
    if (o.run.rule === RULE.signal && o.turn === TURN.right && wait < 1e8) W.wait[i] = Math.max(0, wait - 1);
    for (const [w, d] of forks[k]) fw.push(w), fu.push(d);
  });
  (W.crossAt[n] = at), (W.forkAt[n] = fw.length);
  W.cross = c;
  W.fork = { way: Int32Array.from(fw), until: Float64Array.from(fu) };
}

/** Who gives way of two ways that cross: [the first, the second] (GIVE). */
function order(p: { run: Run; turn: number }, q: { run: Run; turn: number }): [number, number] {
  const A = p.run, B = q.run, first: [number, number] = [GIVE.never, GIVE.always], last: [number, number] = [GIVE.always, GIVE.never];
  if (A.rule === RULE.signal && B.rule === RULE.signal && (A.signal !== B.signal || A.phase !== B.phase)) return [GIVE.inside, GIVE.inside];
  if ((A.rule === RULE.signal) !== (B.rule === RULE.signal)) return A.rule === RULE.signal ? first : last;
  if (A.rule !== RULE.signal) {
    if ((A.rule === RULE.stop) !== (B.rule === RULE.stop)) return B.rule === RULE.stop ? first : last;
    if (A.cls !== B.cls) return A.cls > B.cls ? first : last;
  }
  // those who turn right let everybody else go; else whoever comes from the left goes first
  if ((p.turn === TURN.right) !== (q.turn === TURN.right)) return q.turn === TURN.right ? first : last;
  if (p.turn === TURN.right) return A.id < B.id ? first : last;
  if (p.turn !== q.turn && A.mouth[2] * B.mouth[2] + A.mouth[3] * B.mouth[3] < -0.5) return p.turn === TURN.ahead ? first : last;
  return -A.mouth[3] * B.mouth[2] + A.mouth[2] * B.mouth[3] > 0 ? last : first;
}
