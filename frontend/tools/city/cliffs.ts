// Where the ground steps: retaining walls, river walls, abutments, the mouths of tunnels. There the borders between the
// kinds of ground carry the height of either side (`Border.y`); the 2 m lattice alone would make a slope of every wall.
// Also the lines where bridges begin: ground and deck are cut along the same straight line, so nothing gapes there.
import { AREA } from './area';
import { CLASS, M, WALL, classOf, type Sides } from './land';
import { SPAN, place, type Laid } from './spans';
import type { Underpass } from './under';

/** a wall from this height on (m); the land beside a street comes up to it by itself where it is lower (`land.ts`) */
const STEP = 0.35;
/**
 * Thinning of the borders: in the plane, in height (m): kerbs, gutters and pavements, whose place in the cells is known;
 * coarser a wall where no street or pavement lies beside it …
 */
const FINE = 0.11, FLAT = 0.05, ROUGH = 0.3, UNEVEN = 0.12;
/** … and the borders inside the blocks (a park's lawn, a temple's gravel), known only to the half metre they were traced on: straight from corner to corner */
const COARSE = 0.45;

/** the line across a street or a track where its bridge begins, or a tube */
export interface Joint {
  /** the span (its place in spans.json) and which of its ends */
  span: number;
  end: 0 | 1;
  x: number;
  z: number;
  /** a unit step off the bridge */
  dx: number;
  dz: number;
  /** how far the line reaches to the left and right of the span's own direction (m) */
  l: number;
  r: number;
}
/** where spans begin and end that go on over the ground (or in a tube: another ground); `ground`: the nodes of what lies there */
export function jointsOf(spans: Laid[], ground: Set<string>): Joint[] {
  const out: Joint[] = [];
  spans.forEach((s, span) => {
    for (const end of [0, 1] as const) {
      if (!ground.has(`${s.t === SPAN.rail ? 'r' : ''}${end ? s.b : s.a}`)) continue;
      // (nothing ends where another goes on from there)
      const p = place(s, end ? s.at.length - 1 : 0), o = end ? 1 : -1, c = s.cut?.[end] ?? { x: p.x, z: p.z, dx: p.dx * o, dz: p.dz * o, on: 0 }, skew = (p.dx * c.dx + p.dz * c.dz) * o;
      if (!c.on) out.push({ span, end, x: c.x, z: c.z, dx: c.dx, dz: c.dz, l: p.l / skew, r: p.r / skew });
    }
  });
  return out;
}
/** the same for the underpasses (`under.json`): where their open ramps begin; numbered −1 − n */
export function jointsUnder(under: Pick<Underpass, 'pts' | 'half' | 'body'>[]): Joint[] {
  return under.flatMap((u, n) => ([0, 1] as const).map((end): Joint => {
    const k = u.body[end], p = Math.max(0, k - 1), q = Math.min(u.pts.length / 3 - 1, k + 1), dx = u.pts[3 * q] - u.pts[3 * p], dz = u.pts[3 * q + 1] - u.pts[3 * p + 1], o = (end ? 1 : -1) / (Math.hypot(dx, dz) || 1);
    return { span: -1 - n, end, x: u.pts[3 * k], z: u.pts[3 * k + 1], dx: dx * o, dz: dz * o, l: u.half, r: u.half };
  }));
}
/** how far beyond its strip a joint reaches (m): the survey's outline of a bridge is a little wider (`cover.ts`) */
export const ASIDE = 2.3;
/** the joints by squares of 64 m */
export class Joints {
  private readonly cells = new Map<number, Joint[]>();
  constructor(readonly list: Joint[]) {
    for (const j of list) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const k = (Math.floor(j.z / 64) + b) * 1024 + Math.floor(j.x / 64) + a;
      (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(j);
    }
  }
  /** those a place may lie near (their middles within 64 m) */
  near(x: number, z: number): readonly Joint[] {
    return this.cells.get(Math.floor(z / 64) * 1024 + Math.floor(x / 64)) ?? [];
  }
  /** the joint a place lies on (within `near` m), and how far off its line */
  at(x: number, z: number, near = 0.7): { j: Joint; off: number } | null {
    let best: { j: Joint; off: number } | null = null, low = Infinity;
    for (const j of this.cells.get(Math.floor(z / 64) * 1024 + Math.floor(x / 64)) ?? []) {
      const rx = x - j.x, rz = z - j.z, off = rx * j.dx + rz * j.dz, s = j.end ? 1 : -1, side = (rx * -j.dz + rz * j.dx) * s;
      // (side > 0: to the right of the edge's way)
      if (Math.abs(off) > near || side > j.r + ASIDE || side < -j.l - ASIDE) continue;
      // (two carriageways side by side end on one line, each at its own height: the nearer one's)
      const far = Math.abs(off) + 0.004 * Math.abs(side);
      if (far < low) (low = far), (best = { j, off });
    }
    return best;
  }
  /** moves the points of a border that runs along a joint onto its line; returns which are on one */
  snap(p: number[], closed: boolean): Uint8Array {
    const n = p.length / 2, on = new Uint8Array(n);
    if (!this.list.length) return on;
    for (let i = 0; i < n; i++) {
      const q = this.at(p[2 * i], p[2 * i + 1]);
      if (!q) continue;
      const a = closed ? (i + n - 1) % n : Math.max(0, i - 1), b = closed ? (i + 1) % n : Math.min(n - 1, i + 1), tx = p[2 * b] - p[2 * a], tz = p[2 * b + 1] - p[2 * a + 1], l = Math.hypot(tx, tz) || 1;
      const end = !closed && (i === 0 || i === n - 1);
      if (!end && Math.abs(tx * q.j.dx + tz * q.j.dz) / l > 0.72) continue;
      on[i] = 1;
    }
    // (a border comes in steps of half a metre: on the line it must not run back and forth, or its sides change places)
    let from = 0, own: Joint | null = null, u: number[] = [];
    const lay = () => {
      if (!own || u.length < 3) return;
      const a = u[0], b = u[u.length - 1], lo = Math.min(a, b), hi = Math.max(a, b), mid = u.slice(1, -1).map((v) => Math.min(hi, Math.max(lo, v))).sort((v, w) => (a < b ? v - w : w - v));
      mid.forEach((v, q) => (p[2 * (from + 1 + q)] = own!.x - own!.dz * v, p[2 * (from + 1 + q) + 1] = own!.z + own!.dx * v));
    };
    for (let i = 0; i < n; i++) {
      const j = on[i] ? this.at(p[2 * i], p[2 * i + 1])! : null;
      if (j) (p[2 * i] -= j.off * j.j.dx), (p[2 * i + 1] -= j.off * j.j.dz);
      if ((j?.j ?? null) !== own) lay(), (own = j?.j ?? null), (from = i), (u = []);
      if (j) u.push((p[2 * i] - j.j.x) * -j.j.dz + (p[2 * i + 1] - j.j.z) * j.j.dx);
    }
    lay();
    return on;
  }
}

const VOID = 10;
/** a border with what the steps need: x, z, the heights left and right (m), 1 where they have to be told */
export interface Stepped {
  left: number;
  right: number;
  closed: boolean;
  x: Float64Array;
  z: Float64Array;
  l: Float64Array;
  r: Float64Array;
  told: Uint8Array;
  /** 1 on a joint: what is built on the other side meets the ground there to the centimetre */
  on: Uint8Array;
}

/** heights along a border: the middle one of ±2.5 m, then their mean; the ends stay */
function even(v: Float64Array, closed: boolean) {
  const n = v.length, R = 5;
  for (const f of [(q: number[]) => q.sort((a, b) => a - b)[q.length >> 1], (q: number[]) => q.reduce((a, b) => a + b, 0) / q.length]) {
    const o = v.slice();
    for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) {
      const r = closed ? Math.min(R, (n - 1) >> 1) : Math.min(R, i, n - 1 - i), q: number[] = [];
      for (let k = -r; k <= r; k++) q.push(o[(i + k + n) % n]);
      v[i] = f(q);
    }
  }
}

/** a place and what lies a step from it (m): a border's points are half a metre apart */
const AROUND = [[0, 0], [0.3, 0.3], [-0.3, 0.3], [0.3, -0.3], [-0.3, -0.3]] as const;
/** Works out where borders (metres, points every half metre or so) step, and which others run too near a step. */
export function steps(arcs: { left: number; right: number; closed: boolean; pts: number[]; on?: Uint8Array }[], sides: Sides): Stepped[] {
  const broken = new Set<number>(), cell = (x: number, z: number) => Math.floor((z - AREA.z0) / M) * 8192 + Math.floor((x - AREA.x0) / M);
  const out = arcs.map(({ left, right, closed, pts, on }): Stepped => {
    const n = pts.length / 2, s: Stepped = { left, right, closed, x: new Float64Array(n), z: new Float64Array(n), l: new Float64Array(n), r: new Float64Array(n), told: new Uint8Array(n), on: on ?? new Uint8Array(n) };
    for (let i = 0; i < n; i++) (s.x[i] = pts[2 * i]), (s.z[i] = pts[2 * i + 1]);
    return s;
  });
  // On the floor of the station's pit a side of a border lies as a whole or not at all, a wall stands all round it. It is
  // asked for the whole border: where three kinds meet a step into one of them ends in another, and the floor climbed the
  // wall there.
  const down = (s: Stepped, kind: number, k: 1 | -1) => {
    const n = s.x.length;
    let on = 0;
    if (sides.pit && kind !== WALL && kind !== VOID) for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = s.x[b] - s.x[a], dz = s.z[b] - s.z[a], f = (0.6 * k) / (Math.hypot(dx, dz) || 1);
      if (sides.pit.on(s.x[i] + dz * f, s.z[i] - dx * f) === 1) on++;
    }
    return on * 2 > n;
  }, below = new Map(out.map((s) => [s, [down(s, s.left, 1), down(s, s.right, -1)]]));
  const find = (s: Stepped, i: number) => {
    const n = s.x.length, [dl, dr] = below.get(s)!;
    let tx = 0, tz = 0;
    // (points moved onto a bridge's line may lie on one another)
    for (let w = 2; w < 7 && Math.hypot(tx, tz) < 0.5; w++) {
      const a = s.closed ? (i + n - w) % n : Math.max(0, i - w), b = s.closed ? (i + w) % n : Math.min(n - 1, i + w);
      (tx = s.x[b] - s.x[a]), (tz = s.z[b] - s.z[a]);
    }
    const k = 0.4 / (Math.hypot(tx, tz) || 1);
    // (left of the way: (dz, −dx))
    s.l[i] = sides.side(s.left, s.right, s.x[i], s.z[i], tz * k, -tx * k, dl);
    s.r[i] = sides.side(s.right, s.left, s.x[i], s.z[i], -tz * k, tx * k, dr);
  };
  for (const s of out) {
    if ((s.left === VOID) !== (s.right === VOID)) {
      // beside an opening (a ramp's foot, a tunnel's mouth) only what the ground itself says counts: the lattice may run
      // on into something else there
      const own = s.left === VOID ? s.r : s.l, far = s.left === VOID ? s.l : s.r, n = s.x.length;
      for (let i = 0; i < n; i++) {
        if (i % 2 && i < n - 1) continue;
        find(s, i);
      }
      for (let i = 1; i < n - 1; i += 2) own[i] = (own[i - 1] + own[i + 1]) / 2;
      if (classOf(s.left === VOID ? s.right : s.left) === CLASS.land) even(own, s.closed);
      for (let i = 0; i < n; i++) {
        far[i] = own[i];
        if (!s.on[i] && Math.abs(own[i] - sides.lattice(s.x[i], s.z[i])) < 0.1) continue;
        s.told[i] = 2;
        for (const [a, b] of AROUND) broken.add(cell(s.x[i] + a, s.z[i] + b));
      }
      continue;
    }
    if (s.left === VOID || (classOf(s.left) === classOf(s.right) && s.left !== WALL && s.right !== WALL)) continue;
    const n = s.x.length;
    for (let i = 0; i < n; i += 2) find(s, i);
    if (!s.closed && !(n & 1)) find(s, n - 1);
    for (let i = 1; i < n - 1 || (s.closed && i < n); i += 2) (s.l[i] = (s.l[i - 1] + s.l[(i + 1) % n]) / 2), (s.r[i] = (s.r[i - 1] + s.r[(i + 1) % n]) / 2);
    // (the land's edge over a wall is a coping, not the noise of the model)
    if (classOf(s.left) === CLASS.land) even(s.l, s.closed);
    if (classOf(s.right) === CLASS.land) even(s.r, s.closed);
    for (let i = 0; i < n; i++) if (Math.abs(s.l[i] - s.r[i]) >= STEP) {
      s.told[i] = 2;
      for (const [a, b] of AROUND) broken.add(cell(s.x[i] + a, s.z[i] + b));
    }
  }
  // (… and the lattice's squares with a corner on either side of the pit's wall, also where the wall's own line only comes
  // close: another border across such a one hung three metres down into the pit)
  const torn = (x: number, z: number) => {
    const i = Math.floor((x - AREA.x0) / M), j = Math.floor((z - AREA.z0) / M);
    let is = 0;
    for (let q = 0; q < 4; q++) is |= sides.pit!.on(AREA.x0 + (i + (q & 1)) * M, AREA.z0 + (j + (q >> 1)) * M) === 1 ? 1 : 2;
    return is === 3;
  }, split = (x: number, z: number) => broken.has(cell(x, z)) || (!!sides.pit && AROUND.some(([a, b]) => torn(x + a, z + b)));
  for (const s of out) {
    if (s.left === VOID && s.right === VOID) continue;
    const n = s.x.length, open = s.left === VOID || s.right === VOID;
    for (let i = 0; i < n; i++) if (split(s.x[i], s.z[i])) {
      if (s.told[i] !== 2 && !open) find(s, i);
      s.told[i] = 1;
    }
  }
  return out;
}

/** a piece of a border in one square (m); `coarse`: the same line thinned further, x and z in turn, where that may be done (`apart`) */
export interface Piece {
  i: number;
  j: number;
  closed: boolean;
  x: number[];
  z: number[];
  /** heights left and right, where they are told */
  l: number[] | null;
  r: number[] | null;
  coarse: number[] | null;
}
/** Cuts a stepped border at the squares' sides, splits it where its heights begin and end to be told, and thins it out. */
export function pieces(s: Stepped, side: number, x0: number, z0: number): Piece[] {
  const out: Piece[] = [], n = s.x.length, last = s.closed ? n : n - 1;
  interface P { x: number; z: number; l: number; r: number; t: number; on: number }
  const wild = (k: number) => classOf(k) !== CLASS.street || k === WALL, rough = wild(s.left) && wild(s.right), loose = rough && ![s.left, s.right].some((k) => k === VOID || k === WALL);
  const at = (i: number): P => ({ x: s.x[i], z: s.z[i], l: s.l[i], r: s.r[i], t: s.told[i], on: s.on[i] });
  const mix = (a: P, b: P, t: number): P => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, l: a.t && b.t ? a.l + (b.l - a.l) * t : a.t ? a.l : b.l, r: a.t && b.t ? a.r + (b.r - a.r) * t : a.t ? a.r : b.r, t: a.t && b.t ? 1 : 0, on: a.on && b.on ? 1 : 0 });
  const cut: { i: number; j: number; p: P[] }[] = [];
  let now: { i: number; j: number; p: P[] } | null = null;
  for (let k = 0; k < last; k++) {
    const a = at(k), b = at((k + 1) % n), ts = [0, 1];
    for (const [u, v, o] of [[a.x, b.x, x0], [a.z, b.z, z0]]) {
      if (u === v) continue;
      const lo = Math.min(u, v), hi = Math.max(u, v);
      for (let q = Math.floor((lo - o) / side) + 1; o + q * side < hi; q++) {
        const t = (o + q * side - u) / (v - u);
        if (t > 1e-9 && t < 1 - 1e-9) ts.push(t);
      }
    }
    ts.sort((p, q) => p - q);
    for (let q = 0; q + 1 < ts.length; q++) {
      if (ts[q + 1] - ts[q] < 1e-9) continue;
      const c = ts[q] === 0 ? a : mix(a, b, ts[q]), d = ts[q + 1] === 1 ? b : mix(a, b, ts[q + 1]);
      const i = Math.floor(((c.x + d.x) / 2 - x0) / side), j = Math.floor(((c.z + d.z) / 2 - z0) / side);
      if (!now || i !== now.i || j !== now.j) cut.push((now = { i, j, p: [c] }));
      now.p.push(d);
    }
  }
  if (s.closed && cut.length > 1) {
    const a = cut[0], b = cut[cut.length - 1];
    if (a.i === b.i && a.j === b.j) (a.p = [...b.p, ...a.p.slice(1)]), cut.pop();
  }
  for (const { i, j, p } of cut) {
    const whole = s.closed && cut.length === 1;
    // runs whose heights are told, and those that lie as the lattice does; they share the point between them
    const runs: { from: number; to: number; told: boolean }[] = [];
    for (let k = 0; k + 1 < p.length; k++) {
      const told = p[k].t === 1 && p[k + 1].t === 1, l = runs.at(-1);
      if (l && l.told === told) l.to = k + 1;
      else runs.push({ from: k, to: k + 1, told });
    }
    for (const { from, to, told } of runs) {
      const q = p.slice(from, to + 1), closed = whole && runs.length === 1, keep = slim(q, told, closed, told && rough ? ROUGH : FINE, rough ? UNEVEN : FLAT), k = closed ? keep.slice(0, -1) : keep;
      out.push({ i, j, closed, x: k.map((v) => v.x), z: k.map((v) => v.z), l: told ? k.map((v) => v.l) : null, r: told ? k.map((v) => v.r) : null, coarse: loose && !told ? slim(q, false, closed, COARSE, FLAT).flatMap((v) => [v.x, v.z]) : null });
    }
  }
  return out;
}

/** Douglas–Peucker over place and heights; the ends stay (of a closed line also the point farthest from its beginning) */
function slim<P extends { x: number; z: number; l: number; r: number; on: number }>(p: P[], told: boolean, closed: boolean, fine: number, flat: number): P[] {
  const n = p.length, on = new Uint8Array(n), stack: [number, number][] = [];
  on[0] = on[n - 1] = 1;
  if (closed) {
    let far = 0, best = -1;
    for (let i = 0; i < n; i++) {
      const d = (p[i].x - p[0].x) ** 2 + (p[i].z - p[0].z) ** 2;
      if (d > best) (best = d), (far = i);
    }
    on[far] = 1, stack.push([0, far], [far, n - 1]);
  } else stack.push([0, n - 1]);
  while (stack.length) {
    const [a, b] = stack.pop()!;
    if (b - a < 2) continue;
    const A = p[a], B = p[b], dx = B.x - A.x, dz = B.z - A.z, l2 = dx * dx + dz * dz;
    let worst = 1, m = -1;
    for (let i = a + 1; i < b; i++) {
      const q = p[i], t = l2 > 0 ? Math.min(1, Math.max(0, ((q.x - A.x) * dx + (q.z - A.z) * dz) / l2)) : 0;
      let e = Math.hypot(q.x - A.x - t * dx, q.z - A.z - t * dz) / fine;
      if (q.on) e *= fine / 0.02;
      if (told) e = Math.max(e, Math.max(Math.abs(q.l - A.l - (B.l - A.l) * t), Math.abs(q.r - A.r - (B.r - A.r) * t)) / (q.on ? 0.01 : flat));
      if (e > worst) (worst = e), (m = i);
    }
    if (m >= 0) (on[m] = 1), stack.push([a, m], [m, b]);
  }
  return p.filter((_, i) => on[i]);
}
