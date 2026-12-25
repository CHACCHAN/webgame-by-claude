// The lie of the land: the 2 m lattice of heights the game's ground is made on. A street's ground lies as its profile
// does, a railway's bed as its tracks do, water at the foot of its banks, and what is left as the elevation model says.
// The model is a 5 m grid: a wall between two levels is a slope of 5 to 10 m in it. So a height beside a street is
// taken from the model's points further in on the same piece of land, and where that ends well above or below the
// street there is a wall between the two and not a slope (`wall`): `tiles.ts` gives such a border two heights. Two
// streets (or tracks) side by side at different heights get the top of a wall between them, a kind of ground of its own.
//   CITY_WORK=… npx tsx tools/city/land.ts   → height.bin (int16, cm, 2 m lattice), sides.bin (the same for streets,
//                                              tracks and water, going on a little beyond their edges, and where they
//                                              have to be asked one by one), clear.bin, walls.bin (cells of wall tops),
//                                              lows.json (where a bridge or a ramp is closed down to the ground),
//                                              under.json (the underpasses: `under.ts`), banks.bin (where an open
//                                              yard falls like a bank: `yards.ts`), model.f32 (the elevation model with
//                                              the hill cut off sharply at the tunnels' mouths)
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AREA } from './area';
import { PIT, samples, type Edge, type Rail } from './network';
import { Pit } from './pit';
import { blur, roughly } from './raster';
import { Joints, jointsOf, jointsUnder, type Joint } from './cliffs';
import { Lines, SPAN, Strips, groundNodes, lay as laid, mouths, place, readSpans, type Cut, type Laid } from './spans';
import { PORTAL, mouthsOf } from './tunnels';
import { underpasses, type Underpass } from './under';
import { banksOf, evened, openYards } from './yards';

const work = process.env.CITY_WORK ?? '.';
const CELL = 0.5, nx = (AREA.x1 - AREA.x0) / CELL, nz = (AREA.z1 - AREA.z0) / CELL;
/** the lattice */
export const M = 2, GX = (AREA.x1 - AREA.x0) / M + 1, GZ = (AREA.z1 - AREA.z0) / M + 1;
/** no height known there */
export const NONE = -32768;
/** so high over a tunnel's road the land lies at least: its clear height, its roof, and some earth (m) */
const LID = 5.35;

/** the top of a wall between two streets or two tracks (KIND.free in the game's format until now) */
export const WALL = 17;
/** the kinds of ground (SURFACE) by who says how high they lie */
export const CLASS = { land: 0, street: 1, rail: 2, water: 3 } as const;
export const classOf = (kind: number): number => (kind <= 2 || kind === WALL ? CLASS.street : kind === 8 ? CLASS.rail : kind === 9 ? CLASS.water : CLASS.land);

/** The streets and tracks on the ground one by one: which of them a place belongs to where several lie side by side. */
export class Owners {
  private readonly cells = new Map<number, number[]>();
  /** ax, az, bx, bz, height at a, at b, class, bits: 1 = nothing of it before a, 2 = nothing beyond b, 4 … = 4 × the line it begins at */
  private readonly s: number[] = [];
  private readonly cut: (Cut | null)[] = [null];
  /** `lines`: where the bridges end that go on from them; `joints`: the abutments there; `pit`: the station's, its floor is told apart from all else */
  constructor(edges: Edge[], y: number[][], ramps: number[], rails: (Rail & { y: number[] })[], lines: Lines, private readonly joints: Joints, private readonly pit: Pit | null = null) {
    const ends = new Set<number>(), deep = new Set(ramps), railEnds = new Set<number>();
    for (const e of edges) if (e.level) ends.add(e.a), ends.add(e.b);
    for (const r of rails) if (r.level) railEnds.add(r.a), railEnds.add(r.b);
    const put = (line: number[], h: number[], cls: number, a: boolean, b: boolean, from: string, to: string) => {
      const at = samples(line, 4), R = 30, [c0, c1] = lines.ends(from, to, at), n0 = c0 ? this.cut.push(c0) - 1 : 0, n1 = c1 ? this.cut.push(c1) - 1 : 0;
      for (let k = 0; k + 1 < at.length; k++) {
        const p = at[k], q = at[k + 1], n = this.s.length, mine = k < 3 && n0 ? n0 : k + 4 >= at.length && n1 ? n1 : 0;
        this.s.push(p.x, p.z, q.x, q.z, h[k] / 100, h[k + 1] / 100, cls, (a && k === 0 && !c0 ? 1 : 0) | (b && k + 2 === at.length && !c1 ? 2 : 0) | (4 * mine));
        for (let j = Math.floor((Math.min(p.z, q.z) - R) / 16); j <= Math.floor((Math.max(p.z, q.z) + R) / 16); j++) for (let i = Math.floor((Math.min(p.x, q.x) - R) / 16); i <= Math.floor((Math.max(p.x, q.x) + R) / 16); i++) (this.cells.get(j * 4096 + i) ?? this.cells.set(j * 4096 + i, []).get(j * 4096 + i)!).push(n);
      }
    };
    for (const e of edges) if (!e.level && !deep.has(e.id) && !(pit && PIT.has(e.way))) put(e.line, y[e.id], CLASS.street, ends.has(e.a), ends.has(e.b), `${e.a}`, `${e.b}`);
    for (const r of rails) if (!r.level) put(r.line, r.y, CLASS.rail, railEnds.has(r.a), railEnds.has(r.b), `r${r.a}`, `r${r.b}`);
  }
  /** the height (m) of the street or track a place belongs to: the nearest that is reached without crossing another's kerb */
  at(cls: number, x: number, z: number, kind: (x: number, z: number) => number): number {
    if (this.pit?.on(x, z) === 1) return this.pit.floor(x, z);
    const { s } = this, lane = cls === CLASS.rail ? 8 : 0, own = kind(x, z), walls = this.joints.near(x, z);
    let best = 34, y = NaN;
    for (const n of this.cells.get(Math.floor(z / 16) * 4096 + Math.floor(x / 16)) ?? []) {
      if (s[n + 6] !== cls) continue;
      const ax = s[n], az = s[n + 1], dx = s[n + 2] - ax, dz = s[n + 3] - az, t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1);
      if ((t < 0 && s[n + 7] & 1) || (t > 1 && s[n + 7] & 2)) continue;
      const line = this.cut[s[n + 7] >> 2];
      if (line && (x - line.x) * line.dx + (z - line.z) * line.dz < 0) continue;
      const c = Math.min(1, Math.max(0, t)), ox = ax + dx * c - x, oz = az + dz * c - z, d = Math.hypot(ox, oz);
      if (d >= best) continue;
      // (each time the way there leaves the carriageway and comes to one again it is another street's)
      let cost = d, was = own === lane, off = !was && classOf(own) === cls;
      for (let q = 0.5; q < d; q += 0.5) {
        const road = kind(x + (ox * q) / d, z + (oz * q) / d) === lane;
        if (road && !was && !off) cost += 14;
        if (road) off = false;
        was = road;
      }
      // (nor is it that of the street beyond an abutment, which passes under the bridge)
      if (walls.some((j) => parted(j, x, z, x + ox, z + oz))) cost += 20;
      if (cost < best) (best = cost), (y = s[n + 4] + (s[n + 5] - s[n + 4]) * c);
    }
    return y;
  }
}

/** whether an abutment stands between two places */
const parted = (j: Joint, ax: number, az: number, bx: number, bz: number) => {
  const a = (ax - j.x) * j.dx + (az - j.z) * j.dz, b = (bx - j.x) * j.dx + (bz - j.z) * j.dz;
  if (Math.min(a, b) > -0.3 || Math.max(a, b) < 0.05) return false;
  const t = a / (a - b), u = ((ax + (bx - ax) * t - j.x) * -j.dz + (az + (bz - az) * t - j.z) * j.dx) * (j.end ? 1 : -1);
  return u > -j.l - 0.5 && u < j.r + 0.5;
};

/** how far from the line where a bridge or an underpass begins the ground is held at its street's height, how far on that eases out (m) */
const HELD = 1.5, EASED = 11;
/**
 * The heights the streets and tracks themselves have where they leave the ground: there it is theirs, whatever runs
 * beside it, under the bridge or over the tunnel. (The lattice is too coarse for the edge of an abutment.)
 */
export class Ends {
  private readonly cells = new Map<number, { j: Joint; cls: number; pts: number[] }[]>();
  constructor(joints: Joint[], spans: Laid[], edges: Edge[], y: number[][], rails: (Rail & { y: number[] })[], under: Underpass[]) {
    const at = new Map<string, { line: number[]; y: number[]; fwd: boolean }[]>(), put = (k: string, line: number[], h: number[], fwd: boolean) => (at.get(k) ?? at.set(k, []).get(k)!).push({ line, y: h, fwd });
    for (const e of edges) if (e.level === 0 && e.cls !== 'walk') put(`${e.a}`, e.line, y[e.id], true), put(`${e.b}`, e.line, y[e.id], false);
    for (const r of rails) if (r.level === 0) put(`r${r.a}`, r.line, r.y, true), put(`r${r.b}`, r.line, r.y, false);
    for (const j of joints) {
      const pts: number[] = [], s = spans[j.span], cls = s?.t === SPAN.rail ? CLASS.rail : CLASS.street;
      if (s) {
        // the last of the bridge, and what goes on from it over the ground
        const n = s.at.length - 1;
        for (let k = Math.min(3, n); k >= 0; k--) pts.push(s.at[j.end ? n - k : k].x, s.at[j.end ? n - k : k].z, s.Y[j.end ? n - k : k]);
        let best = 0.5, on: number[] = [];
        for (const o of at.get(`${cls === CLASS.rail ? 'r' : ''}${j.end ? s.b : s.a}`) ?? []) {
          const p = samples(o.line, 4).map((q, k) => [q.x, q.z, o.y[k] / 100]);
          if (!o.fwd) p.reverse();
          const l = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) || 1, d = ((p[1][0] - p[0][0]) * j.dx + (p[1][1] - p[0][1]) * j.dz) / l;
          if (d > best) (best = d), (on = p.slice(1, 6).flat());
        }
        pts.push(...on);
      } else {
        const u = under[-1 - j.span], k = u.body[j.end], o = j.end ? 1 : -1;
        for (let q = -2; q <= 8; q++) if (k + q * o >= 0 && k + q * o < u.pts.length / 3) pts.push(...u.pts.slice(3 * (k + q * o), 3 * (k + q * o) + 3));
      }
      const R = Math.max(j.l, j.r) + HELD + EASED, e = { j, cls, pts };
      for (let b = Math.floor((j.z - R) / 16); b <= Math.floor((j.z + R) / 16); b++) for (let a = Math.floor((j.x - R) / 16); a <= Math.floor((j.x + R) / 16); a++) (this.cells.get(b * 4096 + a) ?? this.cells.set(b * 4096 + a, []).get(b * 4096 + a)!).push(e);
    }
  }
  /** what the streets that end there say of the ground at a place (m), and how much that counts (0 … 1) */
  at(cls: number, x: number, z: number): { y: number; w: number } | null {
    let y = 0, sum = 0, w = 0;
    for (const { j, cls: c, pts } of this.cells.get(Math.floor(z / 16) * 4096 + Math.floor(x / 16)) ?? []) {
      const rx = x - j.x, rz = z - j.z, off = rx * j.dx + rz * j.dz;
      if (c !== cls || off < -0.8 || off > HELD + EASED) continue;
      const u = (rx * -j.dz + rz * j.dx) * (j.end ? 1 : -1), aside = Math.max(-j.l - u, u - j.r);
      if (aside > 1.5) continue;
      let d2 = Infinity, h = 0;
      for (let k = 0; k + 5 < pts.length; k += 3) {
        const dx = pts[k + 3] - pts[k], dz = pts[k + 4] - pts[k + 1], t = Math.min(1, Math.max(0, ((x - pts[k]) * dx + (z - pts[k + 1]) * dz) / (dx * dx + dz * dz || 1))), q = (pts[k] + dx * t - x) ** 2 + (pts[k + 1] + dz * t - z) ** 2;
        if (q < d2) (d2 = q), (h = pts[k + 2] + (pts[k + 5] - pts[k + 2]) * t);
      }
      const e = 1 / (0.6 + d2) ** 2.5;
      (y += e * h), (sum += e), (w = Math.max(w, (off <= HELD ? 1 : (1 - (off - HELD) / EASED) ** 2) * Math.min(1, 1.5 - aside)));
    }
    return sum ? { y: y / sum, w } : null;
  }
  /** a height there with what they say of it: not where the ground is another street's (a river's bank, the lane below) */
  hold(cls: number, x: number, z: number, y: number): number {
    const p = this.at(cls, x, z);
    if (!p) return y;
    return Number.isNaN(y) ? (p.w > 0.9 ? p.y : y) : y + (p.y - y) * p.w * Math.min(1, Math.max(0, (1.8 - Math.abs(p.y - y)) / 0.6));
  }
}

/**
 * Where a deck begins: the stretch of a span (`from` … `to`, in samples) that is no bridge yet but a ramp or an abutment,
 * with walls down to the ground on both sides and nothing under it. Whoever makes the ground leaves it open there.
 */
export interface Low {
  /** the span's place in spans.json */
  span: number;
  from: number;
  to: number;
}
/** from this height over the land on a deck stands free (m) */
const FREE = 3.6;
/** how far the land stays below the top of what stands free over it (m) */
const UNDER = 1.1;
export const readLows = () => JSON.parse(readFileSync(path.join(work, 'lows.json'), 'utf8')) as Low[];
/** how high the land may reach under the decks at a place (m): where one stands free, and at the foot of its abutment */
export const capOf = (strips: Strips, lows: Low[]) => {
  const low = new Map<number, Low[]>();
  for (const l of lows) (low.get(l.span) ?? low.set(l.span, []).get(l.span)!).push(l);
  return (x: number, z: number) => {
    let y = Infinity;
    for (const o of strips.at(x, z, (s) => s.t !== SPAN.tube)) if (o.in > -0.3 && !low.get(o.n)?.some((l) => o.k > l.from + (l.from ? 0.15 : -0.3) && o.k < l.to + (l.to < strips.list[o.n].at.length - 1 ? -0.15 : 0.3))) y = Math.min(y, o.y - UNDER);
    return y;
  };
};

/**
 * The earth over the expressway's tunnels: along an edge of theirs the model lies lower than their roofs stand here and
 * there (a cut beside the road, a yard dug into the slope). It is raised to them, as far as a metre beyond their walls,
 * and runs out over two more. Returns how many points that are.
 */
export function lidded(spans: readonly Laid[], y: Float32Array | Float64Array, free: (k: number) => boolean, cap: (x: number, z: number) => number): number {
  const tubes = new Strips(spans.filter((s) => s.t === SPAN.tube), 3.5), seen = new Set<number>();
  let n = 0;
  for (const s of tubes.list) for (const a of s.at) for (let v = Math.ceil((a.z - 14 - AREA.z0) / M); v <= (a.z + 14 - AREA.z0) / M; v++) for (let u = Math.ceil((a.x - 14 - AREA.x0) / M); u <= (a.x + 14 - AREA.x0) / M; u++) {
    const k = v * GX + u;
    if (u < 0 || v < 0 || u >= GX || v >= GZ || seen.has(k)) continue;
    seen.add(k);
    if (!free(k)) continue;
    const x = AREA.x0 + u * M, z = AREA.z0 + v * M;
    let to = y[k];
    for (const o of tubes.at(x, z)) {
      const { at } = tubes.list[o.n], from = o.k * at[1].s;
      // (before its mouths, and where the portal's own roof lies, the land is what it is)
      if (from < PORTAL - 0.5 || (at.length - 1) * at[1].s - from < PORTAL - 0.5) continue;
      to = Math.max(to, y[k] + (o.y + LID - y[k]) * Math.min(1, Math.max(0, (o.in + 3) / 2)));
    }
    to = Math.min(to, Math.max(y[k], cap(x, z)));
    if (to > y[k]) (y[k] = to), n++;
  }
  return n;
}

/** 0 … 1: how far the land beside a street keeps a height of its own there, by the difference (m) */
export const wall = (d: number) => {
  const t = Math.min(1, Math.max(0, (Math.abs(d) - 0.9) / 0.6));
  return t * t * (3 - 2 * t);
};

/** a strip of land between a street and tracks narrower than this is one with the street (m) */
const STRIP = 5.3;
const ROUND = Array.from({ length: 12 }, (_, i) => [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)] as const);

/** Heights at any place, for each side of a border by itself. */
export class Sides {
  private readonly dem: Float32Array;
  private readonly meta: { x0: number; z0: number; cell: number; nx: number; nz: number };
  /** how far each of the model's points is from the next piece of ground of another class (dm) */
  private readonly clear: Uint8Array;
  private readonly sides: Int16Array;
  private readonly height: Int16Array;
  readonly pit = Pit.read();
  /** `kind`: what the ground is at a place (SURFACE); `cap`: how high the land may reach there (under a deck) */
  constructor(private readonly kind: (x: number, z: number) => number, private readonly owners: Owners | null, private readonly ends: Ends | null = null, private readonly cap: (x: number, z: number) => number = () => Infinity, given?: { clear: Uint8Array; sides: Int16Array; height: Int16Array }) {
    const load = (f: string) => new Uint8Array(readFileSync(path.join(work, f)));
    this.meta = JSON.parse(readFileSync(path.join(work, 'dem.json'), 'utf8'));
    this.dem = new Float32Array(load('model.f32').buffer);
    this.clear = given?.clear ?? load('clear.bin');
    this.sides = given?.sides ?? new Int16Array(load('sides.bin').buffer);
    this.height = given?.height ?? new Int16Array(load('height.bin').buffer);
  }
  /** the model as it is (m); beside the walls of the station's pit what it says of this side of them */
  model(x: number, z: number) {
    const { dem, meta: m, pit } = this, u = (x - m.x0) / m.cell, v = (z - m.z0) / m.cell, i = Math.min(m.nx - 2, Math.max(0, Math.floor(u))), j = Math.min(m.nz - 2, Math.max(0, Math.floor(v)));
    const a = Math.min(1, Math.max(0, u - i)), b = Math.min(1, Math.max(0, v - j)), k = j * m.nx + i;
    if (pit?.on(x, z) === 1) return pit.floor(x, z);
    if (pit?.near(x, z, 6)) {
      let sum = 0, y = 0;
      for (let q = -1; q <= 2; q++) for (let p = -1; p <= 2; p++) {
        if (pit.on(m.x0 + (i + p) * m.cell, m.z0 + (j + q) * m.cell) === 1) continue;
        const w = 1 / (0.2 + (u - i - p) ** 2 + (v - j - q) ** 2) ** 2;
        (sum += w), (y += w * dem[k + q * m.nx + p]);
      }
      if (sum) return y / sum;
    }
    return (dem[k] * (1 - a) + dem[k + 1] * a) * (1 - b) + (dem[k + m.nx] * (1 - a) + dem[k + m.nx + 1] * a) * b;
  }
  /** the lattice as the game reads it (m) */
  lattice(x: number, z: number) {
    const h = this.height, u = (x - AREA.x0) / M, v = (z - AREA.z0) / M, i = Math.min(GX - 2, Math.max(0, Math.floor(u))), j = Math.min(GZ - 2, Math.max(0, Math.floor(v))), a = u - i, b = v - j, k = j * GX + i;
    return ((h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + GX] * (1 - a) + h[k + GX + 1] * a) * b) / 100;
  }
  /** whether streets or tracks at different heights meet near a place */
  mixed(x: number, z: number) {
    const i = Math.min(GX - 1, Math.max(0, Math.round((x - AREA.x0) / M))), j = Math.min(GZ - 1, Math.max(0, Math.round((z - AREA.z0) / M)));
    return this.sides[3 * GX * GZ + j * GX + i] === 1;
  }
  /**
   * What a street, a track or water says of a place at its edge or a little beyond (m), NaN where it says nothing.
   * `inx`, `inz`: a step into it, for where others lie beside it at another height
   */
  of(cls: number, x: number, z: number, inx = 0, inz = 0) {
    const y = this.said(cls, x, z, inx, inz);
    return cls === CLASS.water || !this.ends ? y : this.ends.hold(cls, x, z, y);
  }
  private said(cls: number, x: number, z: number, inx: number, inz: number) {
    if (cls !== CLASS.water && this.owners && this.mixed(x, z)) {
      const y = this.owners.at(cls, x + inx, z + inz, this.kind);
      if (!Number.isNaN(y)) return y;
    }
    const u = (x - AREA.x0) / M, v = (z - AREA.z0) / M, i = Math.min(GX - 2, Math.max(0, Math.floor(u))), j = Math.min(GZ - 2, Math.max(0, Math.floor(v))), a = u - i, b = v - j;
    if (this.pit?.near(x, z, 5)) return this.beside(cls, x + inx, z + inz);
    const s = this.sides, o = (cls - 1) * GX * GZ + j * GX + i;
    let sum = 0, w = 0;
    for (const [k, q] of [[o, (1 - a) * (1 - b)], [o + 1, a * (1 - b)], [o + GX, (1 - a) * b], [o + GX + 1, a * b]] as const) if (s[k] !== NONE) (sum += s[k] * q), (w += q);
    return w > 0.05 ? sum / w / 100 : NaN;
  }
  /** `said` beside the walls of the station's pit: its floor's height, or the lattice's points on the ground above */
  private beside(cls: number, x: number, z: number) {
    const pit = this.pit!, u = Math.round((x - AREA.x0) / M), v = Math.round((z - AREA.z0) / M), s = this.sides, o = (cls - 1) * GX * GZ;
    if (pit.on(x, z) === 1) return pit.floor(x, z);
    let sum = 0, y = 0;
    for (let j = v - 2; j <= v + 2; j++) for (let i = u - 2; i <= u + 2; i++) {
      const px = AREA.x0 + i * M, pz = AREA.z0 + j * M, h = s[o + j * GX + i];
      if (h === NONE || pit.on(px, pz) === 1) continue;
      const w = 1 / (0.3 + (px - x) ** 2 + (pz - z) ** 2) ** 2;
      (sum += w), (y += w * h);
    }
    return sum ? y / sum / 100 : NaN;
  }
  /**
   * The land at a place at its edge: a plane through the model's points around it that lie on the same piece of land,
   * the further from its edge the more they count (the model runs two levels into each other over some metres). A strip
   * too narrow for one of them to be free of that lies as the street or the track beside it does. (`on`: the same for
   * paved ground so far from any street's line that none of them says how high it is)
   */
  land(x: number, z: number, on: number = CLASS.land) {
    const { dem, clear, meta: m, pit } = this, u = (x - m.x0) / m.cell, v = (z - m.z0) / m.cell, R = 4;
    if (pit?.on(x, z) === 1) return pit.floor(x, z);
    let w0 = 0, wx = 0, wz = 0, wxx = 0, wzz = 0, wxz = 0, wy = 0, wxy = 0, wzy = 0, free = 0;
    for (let j = Math.max(0, Math.ceil(v - R)); j <= Math.min(m.nz - 1, v + R); j++) for (let i = Math.max(0, Math.ceil(u - R)); i <= Math.min(m.nx - 1, u + R); i++) {
      const c = clear[j * m.nx + i];
      if (!c || pit?.on(m.x0 + i * m.cell, m.z0 + j * m.cell) === 1) continue;
      const dx = (i - u) * m.cell, dz = (j - v) * m.cell, d2 = dx * dx + dz * dz;
      if (d2 > 100) continue;
      // on the same piece of land: nothing else in between
      let seen = true;
      const d = Math.sqrt(d2), n = Math.floor(d / 1.4);
      for (let q = 1; q <= n && seen; q++) seen = classOf(this.kind(x + (dx * (q + 0.3)) / (n + 0.6), z + (dz * (q + 0.3)) / (n + 0.6))) === on;
      if (!seen) continue;
      free = Math.max(free, c / 10);
      const f = Math.min(1, Math.max(0.02, (c / 10 - 0.6) / 3)), w = (f * f) / (1 + d2 / 20) ** 2, y = dem[j * m.nx + i];
      (w0 += w), (wx += w * dx), (wz += w * dz), (wxx += w * dx * dx), (wzz += w * dz * dz), (wxz += w * dx * dz), (wy += w * y), (wxy += w * dx * y), (wzy += w * dz * y);
    }
    const sure = Math.min(1, Math.max(0, (free - 2.5) / 3)), by = sure < 1 && on === CLASS.land ? this.nearest(x, z) : 0, first = by ? this.of(by, x, z) : NaN;
    const beside = by && Number.isNaN(first) ? this.of(by === CLASS.rail ? CLASS.street : CLASS.rail, x, z) : first;
    if (w0 < 1e-4) return Number.isNaN(beside) ? this.model(x, z) : beside;
    // (a slope is believed as far as the points around bear it out)
    const mx = wx / w0, mz = wz / w0, my = wy / w0, r = w0 * 5, a = wxx - w0 * mx * mx + r, b = wxz - w0 * mx * mz, c = wzz - w0 * mz * mz + r, p = wxy - w0 * mx * my, q = wzy - w0 * mz * my, D = a * c - b * b;
    const gx = (p * c - q * b) / D, gz = (q * a - p * b) / D;
    const own = my - gx * mx - gz * mz;
    return Number.isNaN(beside) ? own : beside + (own - beside) * sure;
  }
  /**
   * What lies nearest to a strip of land: a street or a track. Where one runs along each of its sides it lies as the
   * street does, as far as the bed: there stands the wall that holds the tracks (or that the street is held by).
   */
  private nearest(x: number, z: number) {
    let first = 0, near = 0;
    for (let r = 0.75; r < 6; r += 0.75) {
      let rail = 0, street = 0;
      for (const [a, b] of ROUND) {
        const c = classOf(this.kind(x + a * r, z + b * r));
        if (c === CLASS.rail) rail++;
        else if (c === CLASS.street) street++;
      }
      if (!first && (rail || street)) (first = rail > street ? CLASS.rail : CLASS.street), (near = r);
      if (first === CLASS.street) return first;
      if (first && street && near + r < STRIP) return CLASS.street;
      if (first && near + r >= STRIP) break;
    }
    return first || CLASS.street;
  }
  /** the land's height where a bridge or an underpass ends at it: its street's, as wide as that is */
  held(x: number, z: number, y: number) {
    return this.ends ? this.ends.hold(CLASS.rail, x, z, this.ends.hold(CLASS.street, x, z, y)) : y;
  }
  /** the height of one side of a border (m): what lies there (its kind), what the other side is, a step into this side; `down`: it lies on the floor of the station's pit */
  side(kind: number, other: number, x: number, z: number, inx: number, inz: number, down = false) {
    if (down) return this.held(x, z, this.pit!.floor(x, z));
    const c = classOf(kind), o = classOf(other);
    // (where that pit's wall ends beside its floor the step into it does so on the floor)
    if (kind === WALL && this.pit?.on(x + inx, z + inz) === 1) [inx, inz] = this.pit.off(x, z) ?? [inx, inz];
    if (c !== CLASS.land) {
      const y = this.of(c, x, z, inx, inz), h = Number.isNaN(y) ? this.land(x + inx, z + inz, c) : y;
      // (a wall's top under a bridge stays under it)
      return kind === WALL ? Math.min(h, this.cap(x + inx, z + inz)) : h;
    }
    const cap = this.cap(x + inx, z + inz), y = Math.min(this.held(x, z, this.land(x + inx * 0.5, z + inz * 0.5)), cap);
    if (o === CLASS.water || o === CLASS.land) return y;
    const s = this.of(o, x, z, -inx, -inz);
    return Number.isNaN(s) ? y : Math.min(cap, y + (s - y) * (1 - wall(y - s)));
  }
}

/** Finds where the bridges' and ramps' beginnings are closed down to the ground. */
function lowsOf(spans: Laid[], onGround: Set<string>, kind: (x: number, z: number) => number, look: Sides, lane: (x: number, z: number, y: number) => boolean): Low[] {
  const at = new Map<string, number[]>(), node = (s: Laid, n: number) => `${s.t === SPAN.rail ? 'r' : ''}${n}`, out: Low[] = [];
  spans.forEach((s, i) => s.t !== SPAN.tube && [s.a, s.b].forEach((n) => (at.get(node(s, n)) ?? at.set(node(s, n), []).get(node(s, n))!).push(i)));
  /** a span followed from where it leaves the ground as far as it is low; on into those that go on from it */
  const seen = new Set<string>(), follow = (i: number, fwd: boolean, first: boolean) => {
    const s = spans[i], n = s.at.length - 1, key = `${i}/${fwd}`;
    if (seen.has(key)) return;
    seen.add(key);
    let to = -1;
    for (let q = 0; q <= n * 4; q++) {
      const k = fwd ? q / 4 : n - q / 4, p = place(s, k);
      // what passes below: from side to side of the deck
      let free = false;
      if (q > 1 || !first) for (let o = -p.l + 0.3; o <= p.r - 0.3 && !free; o += 0.7) {
        const c = classOf(kind(p.x - p.dz * o, p.z + p.dx * o));
        // (a street's lanes too, whatever the survey calls the ground there)
        free = c === CLASS.water || (c !== CLASS.land && Math.min(q, 99) * s.at[1].s / 4 > 1.5 && p.y - look.of(c, p.x - p.dz * o, p.z + p.dx * o) > 1.6) || lane(p.x - p.dz * o, p.z + p.dx * o, p.y);
      }
      // (the land under it as it is beside it: under a deck the model shows this or that)
      const land = [-p.l - 2.5, -p.l / 2, 0, p.r / 2, p.r + 2.5].map((o) => look.model(p.x - p.dz * o, p.z + p.dx * o)).sort((a, b) => a - b)[2];
      if (free || p.y - land > FREE) break;
      to = q / 4;
    }
    if (to > 0) out.push(fwd ? { span: i, from: 0, to } : { span: i, from: n - to, to: n });
    if (to >= n - 0.01) for (const j of at.get(node(s, fwd ? s.b : s.a))!) if (j !== i) follow(j, node(spans[j], spans[j].a) === node(s, fwd ? s.b : s.a), false);
  };
  spans.forEach((s, i) => {
    if (s.t === SPAN.tube) return;
    for (const [n, fwd] of [[s.a, true], [s.b, false]] as const) if (onGround.has(node(s, n))) follow(i, fwd, true);
  });
  return out;
}

/** how far on either side of a tunnel's mouth the model is taken for blurred, and how far beside its walls (m) */
const FAR = 14, ASIDE = 10;
/**
 * The elevation model at the mouths of the expressway's tunnels: its five metre grid runs the road and the hill over it
 * into each other, a heap before the portal and a hollow behind it. Behind a mouth's line the land lies no lower than
 * `FAR` m further in, before it no higher than so far out.
 */
export function sharp(dem: Float32Array, m: { x0: number; z0: number; cell: number; nx: number; nz: number }, mouths: readonly { x: number; z: number; dx: number; dz: number; l: number; r: number }[]): Float32Array {
  const out = dem.slice(), at = (x: number, z: number) => {
    const u = Math.min(m.nx - 1.001, Math.max(0, (x - m.x0) / m.cell)), v = Math.min(m.nz - 1.001, Math.max(0, (z - m.z0) / m.cell)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * m.nx + i;
    return (dem[k] * (1 - a) + dem[k + 1] * a) * (1 - b) + (dem[k + m.nx] * (1 - a) + dem[k + m.nx + 1] * a) * b;
  }, best = new Map<number, { off: number; y: number }>();
  for (const { x, z, dx, dz, l, r } of mouths) {
    const R = FAR + ASIDE + Math.max(l, r);
    for (let j = Math.max(0, Math.ceil((z - R - m.z0) / m.cell)); j <= Math.min(m.nz - 1, (z + R - m.z0) / m.cell); j++) for (let i = Math.max(0, Math.ceil((x - R - m.x0) / m.cell)); i <= Math.min(m.nx - 1, (x + R - m.x0) / m.cell); i++) {
      // (v in under the hill, u to the right of the way in)
      const X = m.x0 + i * m.cell - x, Z = m.z0 + j * m.cell - z, v = X * dx + Z * dz, u = Z * dx - X * dz, off = Math.max(0, -l - u, u - r), k = j * m.nx + i, s = v < 0 ? -FAR : FAR;
      if (Math.abs(v) >= FAR || off > ASIDE || (best.get(k)?.off ?? Infinity) <= off) continue;
      const y = at(x - dz * u + dx * s, z + dx * u + dz * s);
      best.set(k, { off, y: v < 0 ? Math.min(dem[k], y) : Math.max(dem[k], y) });
    }
  }
  for (const [k, { y }] of best) out[k] = y;
  return out;
}

/**
 * The rivers among the water of a lattice (`cls`, `w` points a row): long and narrow, however wide one is where two of
 * them meet. They run in channels of concrete here; what is left are ponds and moats.
 */
export function riversOf(cls: Uint8Array, w: number): Uint8Array {
  const N = cls.length, out = new Uint8Array(N), seen = new Uint8Array(N), by = [1, -1, w, -w], wet = (k: number) => k >= 0 && k < N && cls[k] === CLASS.water;
  for (let s = 0; s < N; s++) {
    if (!wet(s) || seen[s]) continue;
    const mine: number[] = [s];
    seen[s] = 1;
    for (let q = 0; q < mine.length; q++) for (const o of by) {
      const n = mine[q] + o;
      if (wet(n) && !seen[n]) (seen[n] = 1), mine.push(n);
    }
    // (rings from the banks inwards: how many there are says how wide it is)
    let front = mine.filter((n) => by.some((o) => !wet(n + o))), deep = 1;
    const banks = front.length, done = new Set(front);
    while (front.length) {
      const next: number[] = [];
      for (const n of front) for (const o of by) if (wet(n + o) && !done.has(n + o)) done.add(n + o), next.push(n + o);
      if (next.length) deep++;
      front = next;
    }
    if (mine.length > 60 && (deep * M < 17 || mine.length / banks < 5)) for (const n of mine) out[n] = 1;
  }
  return out;
}

/** how far from a river the model is mended, and how far apart two places on its bank may lie to fill what is between them (the model's points) */
const BANK = 3, HOLLOW = [-2, -1, 0, 1, 2].flatMap((b) => [-2, -1, 0, 1, 2].flatMap((a) => (a * a + b * b <= 5 ? [[a, b]] : [])));
/**
 * The elevation model beside the rivers: its five metre grid runs the channel and the land along it into each other, and
 * the tops of the walls came out as a row of notches. A hollow at a bank that is no wider than some ten metres is filled
 * to what lies around it on land. `river`: whether a place is one.
 */
export function banked(dem: Float32Array, m: { nx: number; nz: number }, river: (i: number, j: number) => boolean): Float32Array {
  const { nx: w, nz: h } = m, wet = new Uint8Array(w * h), out = dem.slice(), near = new Set<number>(), wide = new Map<number, number>();
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (river(i, j)) wet[j * w + i] = 1;
  const each = (k: number, r: number, f: (n: number) => void) => {
    const i = k % w, j = (k - i) / w;
    for (let b = Math.max(0, j - r); b <= Math.min(h - 1, j + r); b++) for (let a = Math.max(0, i - r); a <= Math.min(w - 1, i + r); a++) if (!wet[b * w + a]) f(b * w + a);
  };
  for (let k = 0; k < wet.length; k++) if (wet[k]) each(k, BANK, (n) => near.add(n)), each(k, BANK + 2, (n) => wide.set(n, 0));
  const round = (k: number, f: (n: number) => void) => {
    const i = k % w, j = (k - i) / w;
    for (const [a, b] of HOLLOW) if (i + a >= 0 && i + a < w && j + b >= 0 && j + b < h && !wet[(j + b) * w + i + a]) f((j + b) * w + i + a);
  };
  for (const k of wide.keys()) {
    let y = -Infinity;
    round(k, (n) => (y = Math.max(y, dem[n])));
    wide.set(k, y);
  }
  for (const k of near) {
    let y = Infinity;
    round(k, (n) => (y = Math.min(y, wide.get(n) ?? Infinity)));
    out[k] = Math.max(dem[k], y);
  }
  return out;
}

/** the open ramps to the underpasses: where one is still within a hand of the ground beside it the ground takes its height */
const SINK = 0.3;

function make() {
  const t0 = performance.now(), log = (s: string) => console.log(((performance.now() - t0) / 1000).toFixed(1).padStart(6), s);
  const net = JSON.parse(readFileSync(path.join(work, 'network.json'), 'utf8')) as { edges: Edge[] };
  const prof = JSON.parse(readFileSync(path.join(work, 'profiles.json'), 'utf8')) as { y: number[][]; half: [number, number][]; ramps: number[]; rails: (Rail & { y: number[] })[] };
  const spans = readSpans(work, net.edges, prof.rails), strips = new Strips(spans);
  const surface = new Uint8Array(readFileSync(path.join(work, 'surface.bin')));
  const kind = (x: number, z: number) => {
    const i = Math.floor((x - AREA.x0) / CELL), j = Math.floor((z - AREA.z0) / CELL);
    return i < 0 || j < 0 || i >= nx || j >= nz ? 3 : surface[j * nx + i];
  };
  const N = GX * GZ, cls = new Uint8Array(N);
  for (let v = 0; v < GZ; v++) for (let u = 0; u < GX; u++) cls[v * GX + u] = classOf(surface[Math.min(nz - 1, v * 4) * nx + Math.min(nx - 1, u * 4)]);
  const rivers = riversOf(cls, GX), pit = Pit.read();
  {
    const raw = new Float32Array(new Uint8Array(readFileSync(path.join(work, 'dem.f32'))).buffer), m = JSON.parse(readFileSync(path.join(work, 'dem.json'), 'utf8')) as { x0: number; z0: number; cell: number; nx: number; nz: number };
    let model = banked(sharp(raw, m, mouthsOf(spans, [])), m, (i, j) => {
      const u = Math.round((m.x0 + i * m.cell - AREA.x0) / M), v = Math.round((m.z0 + j * m.cell - AREA.z0) / M);
      return u >= 0 && v >= 0 && u < GX && v < GZ && rivers[v * GX + u] === 1;
    });
    if (pit) model = pit.stepped({ data: model, ...m });
    let more = 0;
    for (let k = 0; k < raw.length; k++) if (model[k] - raw[k] > 0.3) more++;
    writeFileSync(path.join(work, 'model.f32'), Buffer.from(model.buffer));
    log(`the model mended at the tunnels' mouths and along the rivers: ${more} of its points raised by more than 0.3 m`);
  }

  // ---- streets and tracks laid on the lattice, a little beyond their edges
  // (a street takes its height from streets only, not from the embankment beside it, and not from one that ends at the
  // bridge over it)
  const ends = new Set<number>(), ramps = new Set(prof.ramps);
  for (const e of net.edges) if (e.level) ends.add(e.a), ends.add(e.b);
  const railEnds = new Set<number>();
  for (const r of prof.rails) if (r.level) railEnds.add(r.a), railEnds.add(r.b);
  const S = new Float32Array(N), Sw = new Float32Array(N), R = new Float32Array(N), Rw = new Float32Array(N);
  const lines = new Lines([...spans, ...mouths(net.edges)]), joints = jointsOf(spans, groundNodes(net.edges, prof.rails, spans)), abutments = new Joints(joints), meets = new Ends(joints, spans, net.edges, prof.y, prof.rails, []);
  const lay = (line: number[], y: number[], l: number, r: number, half: number, capA: boolean, capB: boolean, rail: boolean, from: string, till: string) => {
    const at = samples(line, 4), to = rail ? R : S, W = rail ? Rw : Sw, [c0, c1] = lines.ends(from, till, at);
    for (let k = 0; k + 1 < at.length; k++) {
      const c = k < 3 && c0 ? c0 : k + 4 >= at.length ? c1 : null;
      const a = at[k], b = at[k + 1], ha = y[k] / 100, hb = y[k + 1] / 100, dx = b.x - a.x, dz = b.z - a.z, q = dx * dx + dz * dz || 1;
      const u0 = Math.max(0, Math.ceil((Math.min(a.x, b.x) - half - AREA.x0) / M)), u1 = Math.min(GX - 1, Math.floor((Math.max(a.x, b.x) + half - AREA.x0) / M));
      const v0 = Math.max(0, Math.ceil((Math.min(a.z, b.z) - half - AREA.z0) / M)), v1 = Math.min(GZ - 1, Math.floor((Math.max(a.z, b.z) + half - AREA.z0) / M));
      for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) {
        const x = AREA.x0 + u * M, z = AREA.z0 + v * M, t = ((x - a.x) * dx + (z - a.z) * dz) / q, f0 = Math.min(1, Math.max(0, t));
        if ((k === 0 && t < 0 && !capA && !c0) || (k + 2 === at.length && t > 1 && !capB && !c1) || (c && (x - c.x) * c.dx + (z - c.z) * c.dz < -0.05)) continue;
        const d2 = (x - a.x - f0 * dx) ** 2 + (z - a.z - f0 * dz) ** 2;
        if (d2 > half * half) continue;
        // (sharp: the own street decides, neighbours only where they are as near; one whose own ground ends before here
        // hardly counts beside one whose ground this is)
        const d = Math.sqrt(d2), side = rail ? half : (x - a.x) * -dz + (z - a.z) * dx > 0 ? r : l, f = d <= side + 0.5 ? 1 : Math.max(0.004, (1 - (d - side - 0.5) / 3) ** 3);
        const w = f / (0.6 + d2) ** 2.5, n = v * GX + u;
        (to[n] += w * (ha + (hb - ha) * f0)), (W[n] += w);
      }
    }
  };
  for (const e of net.edges) {
    if (e.level || ramps.has(e.id) || (pit && PIT.has(e.way))) continue;
    // (a short piece between two carriageways is not as wide as the junction round it: its height ran on along the strip
    // between them, a trench of half a metre in the plaza over 諏訪通り's underpass)
    const most = e.length < 40 ? Math.max(5, 0.35 * e.length) : 99, [l, r] = prof.half[e.id].map((v) => v / 10);
    lay(e.line, prof.y[e.id], Math.min(l, most), Math.min(r, most), Math.min(24, Math.max(l, r)) + 7, !ends.has(e.a), !ends.has(e.b), false, `${e.a}`, `${e.b}`);
  }
  for (const r of prof.rails) if (!r.level) lay(r.line, r.y, 5, 5, 9, !railEnds.has(r.a), !railEnds.has(r.b), true, `r${r.a}`, `r${r.b}`);
  for (let k = 0; k < N; k++) (S[k] = Sw[k] > 0 ? S[k] / Sw[k] : NaN), (R[k] = Rw[k] > 0 ? R[k] / Rw[k] : NaN);
  // (down in the station's pit its floor's height, whatever runs along its rim)
  const inPit: number[] = [];
  if (pit) for (let v = Math.ceil(pit.j0 / 4) - 4; v <= (pit.j0 + pit.h) / 4 + 4; v++) for (let u = Math.ceil(pit.i0 / 4) - 4; u <= (pit.i0 + pit.w) / 4 + 4; u++) {
    const k = v * GX + u, x = AREA.x0 + u * M, z = AREA.z0 + v * M;
    if (pit.on(x, z) === 1) (S[k] = pit.floor(x, z)), (R[k] = NaN);
    if (pit.near(x, z, 14)) inPit.push(k);
  }
  log('streets and tracks laid on the lattice');
  // what is left of dents where streets of slightly different heights meet: the paved ground is ironed out over a few
  // metres; a slope stays as it is, and so does a step between two levels
  for (let round = 0; round < 10; round++) {
    const y = S.slice();
    for (let v = 1; v < GZ - 1; v++) for (let u = 1; u < GX - 1; u++) {
      const k = v * GX + u;
      if (cls[k] !== CLASS.street) continue;
      let d = 0;
      for (const o of [1, GX]) if (cls[k - o] === CLASS.street && cls[k + o] === CLASS.street && Math.abs(y[k - o] - y[k]) < 0.45 && Math.abs(y[k + o] - y[k]) < 0.45) d += y[k - o] - 2 * y[k] + y[k + o];
      S[k] = y[k] + d * 0.2;
    }
  }
  // (where a bridge ends the street has the height it has on the bridge, from kerb to kerb)
  let held = 0;
  for (let v = 0; v < GZ; v++) for (let u = 0; u < GX; u++) {
    const k = v * GX + u;
    for (const [c, F] of [[CLASS.street, S], [CLASS.rail, R]] as const) {
      if (cls[k] !== c || Number.isNaN(F[k])) continue;
      const y = meets.hold(c, AREA.x0 + u * M, AREA.z0 + v * M, F[k]);
      if (Math.abs(y - F[k]) > 0.02) held++;
      F[k] = y;
    }
  }
  log(`ironed; ${held} points held at the height of the bridges that end there`);

  // ---- how far each point is from a street or a bed, how far each of the model's points from the edge of its land
  const meta = JSON.parse(readFileSync(path.join(work, 'dem.json'), 'utf8')) as { x0: number; z0: number; cell: number; nx: number; nz: number };
  // (only where the city is built in full is it worth finding out what lies beside the streets)
  const ward = readFileSync(path.join(work, 'ward.bin')), W8 = (AREA.x1 - AREA.x0) / 8, H8 = (AREA.z1 - AREA.z0) / 8, built = new Uint8Array(W8 * H8);
  for (let j = 0; j < H8; j++) for (let i = 0; i < W8; i++) if (ward[j * W8 + i]) for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) {
    const p = i + a * 19, q = j + b * 19;
    if (p >= 0 && q >= 0 && p < W8 && q < H8) for (let d = -10; d <= 10; d++) for (let c = -10; c <= 10; c += 5) if (p + c >= 0 && q + d >= 0 && p + c < W8 && q + d < H8) built[(q + d) * W8 + p + c] = 1;
  }
  const toStreet = new Float32Array(N).fill(1e3), toRail = new Float32Array(N).fill(1e3), clear = new Uint8Array(meta.nx * meta.nz);
  {
    const Bk = 512, Mg = 24, per = meta.cell / CELL;
    for (let bz = 0; bz < nz; bz += Bk) for (let bx = 0; bx < nx; bx += Bk) {
      let some = false;
      for (let j = bz >> 4; j < (bz + Bk) >> 4 && !some; j++) for (let i = bx >> 4; i < (bx + Bk) >> 4; i++) if (built[j * W8 + i]) some = true;
      if (!some) continue;
      const x0 = Math.max(0, bx - Mg), z0 = Math.max(0, bz - Mg), x1 = Math.min(nx, bx + Bk + Mg), z1 = Math.min(nz, bz + Bk + Mg), w = x1 - x0, hh = z1 - z0;
      const on = [CLASS.street, CLASS.rail, CLASS.water].map((c) => {
        const mask = new Uint8Array(w * hh);
        let any = false;
        for (let j = 0; j < hh; j++) for (let i = 0, k = j * w; i < w; i++, k++) if (classOf(surface[(z0 + j) * nx + x0 + i]) === c) (mask[k] = 255), (any = true);
        return any ? roughly(mask, w, hh, 40) : null;
      }), [ds, dr] = on;
      for (let v = Math.ceil(bz / 4); v * 4 <= Math.min(nz, bz + Bk) && v < GZ; v++) for (let u = Math.ceil(bx / 4); u * 4 <= Math.min(nx, bx + Bk) && u < GX; u++) {
        const q = Math.min(hh - 1, v * 4 - z0) * w + Math.min(w - 1, u * 4 - x0);
        if (ds) toStreet[v * GX + u] = ds[q] / 10;
        if (dr) toRail[v * GX + u] = dr[q] / 10;
      }
      for (let v = Math.ceil(bz / per); v * per <= Math.min(nz, bz + Bk) && v < meta.nz; v++) for (let u = Math.ceil(bx / per); u * per <= Math.min(nx, bx + Bk) && u < meta.nx; u++) {
        const q = Math.min(hh - 1, v * per - z0) * w + Math.min(w - 1, u * per - x0);
        clear[v * meta.nx + u] = Math.min(200, ...on.map((d) => (d ? d[q] : 200)));
      }
    }
  }
  log('distances');

  // ---- the land itself
  const owners = new Owners(net.edges, prof.y, prof.ramps, prof.rails, lines, abutments, pit);
  const own = new Float32Array(N), sidesOut = new Int16Array(4 * N).fill(NONE), height = new Int16Array(N), given = { clear, sides: sidesOut, height }, plain = new Sides(kind, owners, meets, undefined, given);
  for (let v = 0; v < GZ; v++) for (let u = 0; u < GX; u++) own[v * GX + u] = plain.model(AREA.x0 + u * M, AREA.z0 + v * M);
  const land = blur(own, GX, GZ, 1, 2), y = new Float32Array(N);
  for (const k of inPit) land[k] = own[k];
  // ---- streets side by side at different heights: there each place takes the height of the one it belongs to, and
  // where two such pieces touch the upper one ends in the top of a wall (under a bridge it is the lower one that does:
  // the foot of its abutment)
  const mixed = sidesOut.subarray(3 * N), tops: number[] = [], lanes = net.edges.filter((e) => !e.level && e.cls !== 'walk').map((s) => ({ s, w: ramps.has(s.id) ? 4 : Math.max(1.5, (s.fwd + s.back) * 1.5 - 0.6) }));
  {
    const deck = new Uint16Array(new Uint8Array(readFileSync(path.join(work, 'deck.bin'))).buffer), list: number[] = [];
    for (let v = 1; v < GZ - 1; v++) for (let u = 1; u < GX - 1; u++) {
      const k = v * GX + u, c = cls[k];
      if ((c !== CLASS.street && c !== CLASS.rail) || !built[Math.min(H8 - 1, v >> 2) * W8 + Math.min(W8 - 1, u >> 2)]) continue;
      const F = c === CLASS.street ? S : R, y = Number.isNaN(F[k]) ? land[k] : F[k];
      // (beside it too the lattice carries a street's height: that of another one that passes there lower or higher)
      for (const o of [1, GX, -1, -GX]) if (cls[k + o] === c ? o > 0 && Math.abs((Number.isNaN(F[k + o]) ? land[k + o] : F[k + o]) - y) > 0.45 : !Number.isNaN(F[k + o]) && Math.abs(F[k + o] - y) > 0.45) list.push(k, k + o);
    }
    for (const k of inPit) mixed[k] = 1;
    for (const k of list) for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) if (k + b * GX + a >= 0 && k + b * GX + a < N) mixed[k + b * GX + a] = 1;
    const cells = new Map<number, number>(), of = (i: number, j: number) => {
      const k = j * nx + i, was = cells.get(k);
      if (was !== undefined) return was;
      const c = classOf(surface[k]), x = AREA.x0 + (i + 0.5) * CELL, z = AREA.z0 + (j + 0.5) * CELL;
      let y = NaN;
      if (c === CLASS.street || c === CLASS.rail) (y = owners.at(c, x, z, kind)), (y = Number.isNaN(y) ? plain.model(x, z) : y);
      cells.set(k, y);
      return y;
    };
    for (let v = 0; v < GZ; v++) for (let u = 0; u < GX; u++) {
      const k = v * GX + u, c = cls[k];
      if (mixed[k] !== 1) continue;
      if (c === CLASS.street || c === CLASS.rail) {
        const y = meets.hold(c, AREA.x0 + u * M, AREA.z0 + v * M, owners.at(c, AREA.x0 + u * M, AREA.z0 + v * M, kind));
        if (!Number.isNaN(y)) (c === CLASS.street ? S : R)[k] = y;
      }
      for (let j = Math.max(1, v * 4 - 2); j < Math.min(nz - 1, v * 4 + 2); j++) for (let i = Math.max(1, u * 4 - 2); i < Math.min(nx - 1, u * 4 + 2); i++) {
        const y = of(i, j);
        if (Number.isNaN(y)) continue;
        // (two cells wide: a line of one is lost when the borders are drawn)
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const q = of(i + a, j + b);
          if (Number.isNaN(q) || y - q < 0.75) continue;
          // (at a bridge's end the street goes on to its line and the wall stands under the bridge)
          const x = AREA.x0 + (i + a + 0.5) * CELL, z = AREA.z0 + (j + b + 0.5) * CELL, line = abutments.at(x, z, 1.4), low = line ? line.off < 0.1 : deck[(j + b) * nx + i + a] > 0;
          for (const s of low ? [1, 2] : [0, -1]) {
            const g = (j + b * s) * nx + i + a * s, w = of(i + a * s, j + b * s);
            if (Math.abs(w - (low ? q : y)) < 0.4) tops.push(g);
          }
        }
      }
    }
    // (none in a lane, whatever the survey makes of the place: there one drives; those at an abutment stand under the bridge)
    const was = new Set(tops), near = new Set<number>(), block = (i: number, j: number) => (j >> 5) * 1024 + (i >> 5);
    for (const g of was) for (const b of [-16, 16]) for (const a of [-16, 16]) near.add(block((g % nx) + a, Math.floor(g / nx) + b));
    for (const { s, w } of lanes) for (const p of samples(s.line, 0.5)) {
      if (!near.has(block(Math.floor((p.x - AREA.x0) / CELL), Math.floor((p.z - AREA.z0) / CELL)))) continue;
      const Y = prof.y[s.id], f = Math.min(1, p.s / (s.length || 1)) * (Y.length - 1), k = Math.min(Y.length - 2, Math.floor(f)), y = Y.length > 1 ? (Y[k] + (Y[k + 1] - Y[k]) * (f - k)) / 100 : Y[0] / 100;
      for (let o = -w; o <= w; o += 0.4) {
        const x = p.x - p.dz * o, z = p.z + p.dx * o, i = Math.floor((x - AREA.x0) / CELL), j = Math.floor((z - AREA.z0) / CELL), g = j * nx + i;
        // (its outer edge may be the top of the wall it runs on: that lies as high as it does)
        if (was.has(g) && !(Math.abs(of(i, j) - y) < 0.3 && Math.abs(o) > w - 1.1) && !abutments.at(x, z, 1.8)) was.delete(g);
      }
    }
    log(`${list.length / 2} steps between streets or tracks side by side; ${was.size / 4} m² of wall tops, ${(new Set(tops).size - was.size) / 4} m² more left out of the lanes`);
    // an abutment, and what stands over a tunnel's mouth, is one piece from side to side, whatever slivers the labels
    // have along its line: where the street or track beyond the line lies at another height
    const cell = (x: number, z: number) => [Math.floor((x - AREA.x0) / CELL), Math.floor((z - AREA.z0) / CELL)] as const;
    let whole = 0;
    for (const { x, z, dx, dz, l, r, y } of [
      ...joints.map((j) => ({ ...j, ...(j.end ? {} : { l: j.r, r: j.l }), y: spans[j.span].Y[j.end ? spans[j.span].Y.length - 1 : 0] })),
      ...mouths(net.edges).flatMap(({ cut, edge }) => cut!.map((c, end) => ({ ...c!, l: edge.fwd * 2 + 4, r: edge.fwd * 2 + 4, y: prof.y[edge.id][end ? prof.y[edge.id].length - 1 : 0] / 100 }))),
    ]) for (let u = -l; u <= r; u += 0.25) {
      const at = (off: number) => cell(x + dx * off - dz * u, z + dz * off + dx * u), high = (off: number) => {
        const [i, j] = at(off);
        return i > 0 && j > 0 && i < nx && j < nz ? of(i, j) : NaN;
      };
      // (on this side of it the street itself, on the other another one)
      if (!(Math.abs(high(-1.9) - y) >= 0.75) || !(Math.abs(high(0.6) - y) < 0.75 || Math.abs(high(1.4) - y) < 0.75)) continue;
      for (const off of [-0.25, -0.75]) {
        const [a, b] = at(off), g = b * nx + a;
        if (!was.has(g)) was.add(g), whole++;
      }
    }
    log(`${whole / 4} m² of it added at bridges' ends and tunnels' mouths`);
    // (where two of its cells touch only by a corner the streets on its two sides would have a point, and so its height,
    // in common: the one of the other two that lies as high as the wall joins them)
    let joined = 0;
    for (const g of [...was]) for (const s of [1, -1]) {
      if (!was.has(g + nx + s) || was.has(g + nx) || was.has(g + s)) continue;
      const i = g % nx, j = (g - i) / nx, y = of(i, j), off = (a: number, b: number) => Math.abs((Number.isNaN(of(a, b)) ? 1e3 : of(a, b)) - y);
      was.add(off(i, j + 1) <= off(i + s, j) ? g + nx : g + s), joined++;
    }
    log(`${joined} of its corners filled`);
    // (all round the station's pit, whatever the ground is there)
    for (const g of pit?.rim() ?? []) was.add(g);
    (tops.length = 0), was.forEach((g) => tops.push(g));
  }
  // (what the land asks of the streets and tracks beside it)
  for (let k = 0; k < N; k++) {
    if (!Number.isNaN(S[k])) sidesOut[k] = Math.round(S[k] * 100);
    if (!Number.isNaN(R[k])) sidesOut[N + k] = Math.round(R[k] * 100);
  }
  // where the bridges and ramps begin, and what they leave of the land under them
  const passing = new Strips(lanes.filter(({ s }) => !ramps.has(s.id)).map(({ s, w }) => laid({ t: SPAN.deck, edge: s.id, level: 0, a: s.a, b: s.b, y: prof.y[s.id], l: prof.y[s.id].map(() => w * 10), r: prof.y[s.id].map(() => w * 10) }, s.line)), 0);
  const lows = lowsOf(spans, groundNodes(net.edges, prof.rails, spans), kind, plain, (x, z, y) => passing.at(x, z).some((o) => o.in > 0 && y - o.y > FREE)), cap = capOf(strips, lows), look = new Sides(kind, owners, meets, cap, given);
  writeFileSync(path.join(work, 'lows.json'), JSON.stringify(lows));
  log(`${lows.length} beginnings of bridges and ramps closed down to the ground, ${(lows.reduce((s, l) => s + l.to - l.from, 0) * 4).toFixed(0)} m`);
  let fitted = 0, walls = 0, paved = 0;
  for (let v = 0; v < GZ; v++) for (let u = 0; u < GX; u++) {
    const k = v * GX + u, c = cls[k], x = AREA.x0 + u * M, z = AREA.z0 + v * M, near = built[Math.min(H8 - 1, v >> 2) * W8 + Math.min(W8 - 1, u >> 2)];
    const edge = near && clear[Math.round((z - meta.z0) / meta.cell) * meta.nx + Math.round((x - meta.x0) / meta.cell)] < 75;
    if (c === CLASS.street || c === CLASS.rail) {
      // (paved ground off the streets: over a river's wall the model has begun to fall)
      const own = c === CLASS.street ? S[k] : R[k];
      if (Number.isNaN(own) && edge) paved++;
      y[k] = !Number.isNaN(own) ? own : edge ? look.land(x, z, c) : land[k];
      continue;
    }
    const d = Math.min(toStreet[k], toRail[k]);
    let L = land[k];
    if (edge && c === CLASS.land) (L = look.land(x, z)), fitted++;
    // (under a bridge as low as it leaves room for, at its end as high as it is)
    const most = near ? cap(x, z) : Infinity;
    if (near && c === CLASS.land) L = look.held(x, z, L);
    y[k] = L = Math.min(L, most);
    // (within 1.5 m of the road its height, from 5.5 m on the land's; not where a wall holds the land)
    if (d >= 5.5) continue;
    const s = toStreet[k] <= toRail[k] ? S[k] : R[k];
    if (Number.isNaN(s)) continue;
    const t = Math.min(1, Math.max(0, (d - 1.5) / 4)), keep = near ? wall(L - s) : 0;
    if (keep > 0.5) walls++;
    y[k] = Math.min(most, L + (s - L) * (1 - t * t * (3 - 2 * t)) * (1 - keep));
  }
  log(`the land beside streets, tracks and water found anew at ${fitted} points, paved ground off the streets at ${paved}; at ${walls} it is held by a wall`);
  log(`${lidded(spans, y, (k) => cls[k] === CLASS.land, cap)} points of land raised over the expressway's tunnels`);

  // ---- water: at the foot of its banks. A river here runs in a concrete channel some five metres deep, a pond or a
  // moat lies as the model has it
  const wet = new Float32Array(N).fill(NaN);
  {
    const seen = new Uint8Array(N), levels: string[] = [];
    for (let s = 0; s < N; s++) {
      if (cls[s] !== CLASS.water || seen[s]) continue;
      const mine: number[] = [s];
      seen[s] = 1;
      for (let q = 0; q < mine.length; q++) for (const o of [1, -1, GX, -GX]) {
        const n = mine[q] + o;
        if (n >= 0 && n < N && cls[n] === CLASS.water && !seen[n]) (seen[n] = 1), mine.push(n);
      }
      // rings from the banks inwards: each point the height of the bank nearest to it
      const bank = new Map<number, number>();
      let front: number[] = [];
      for (const n of mine) {
        let sum = 0, w = 0;
        for (const o of [1, -1, GX, -GX]) if (n + o >= 0 && n + o < N && cls[n + o] !== CLASS.water) (sum += y[n + o]), w++;
        if (w) bank.set(n, sum / w), front.push(n);
      }
      while (front.length) {
        const next: number[] = [];
        for (const n of front) for (const o of [1, -1, GX, -GX]) if (cls[n + o] === CLASS.water && !bank.has(n + o)) bank.set(n + o, bank.get(n)!), next.push(n + o);
        front = next;
      }
      const river = rivers[s] === 1;
      const low = mine.map((n) => own[n]).sort((a, b) => a - b), level = low[Math.floor(low.length * 0.2)];
      const at = new Map(mine.map((n, q) => [n, q])), beside = Int32Array.from(mine.flatMap((n) => [1, -1, GX, -GX].map((o) => at.get(n + o) ?? -1)));
      let now = Float64Array.from(mine, (n) => (river ? bank.get(n)! - 4.8 : Math.min(bank.get(n)! - 0.45, Math.max(own[n], level) - 0.2))), next = new Float64Array(now.length);
      const pass = (rounds: number, of: (q: number) => number) => {
        for (let round = 0; round < rounds; round++) {
          for (let q = 0; q < now.length; q++) next[q] = of(q);
          [now, next] = [next, now];
        }
      };
      // (under the lower of its banks: a ramp or a slope on one side says nothing of the water; level across, falling along)
      if (river) pass(8, (q) => Math.min(now[q], ...[0, 1, 2, 3].map((o) => (beside[4 * q + o] < 0 ? Infinity : now[beside[4 * q + o]]))));
      pass(river ? 900 : 200, (q) => {
        let sum = now[q] * 2, w = 2;
        for (let o = 4 * q; o < 4 * q + 4; o++) if (beside[o] >= 0) (sum += now[beside[o]]), w++;
        return sum / w;
      });
      mine.forEach((n, q) => (y[n] = wet[n] = now[q]));
      if (mine.length > 300) levels.push(`${river ? 'river' : 'pond'} ${mine.length * 4} m² (${AREA.x0 + (mine[0] % GX) * M}, ${AREA.z0 + Math.floor(mine[0] / GX) * M}) ${Math.min(...mine.map((n) => wet[n])).toFixed(1)}…${Math.max(...mine.map((n) => wet[n])).toFixed(1)} m`);
    }
    // two points on beyond the banks
    for (let round = 0; round < 3; round++) {
      const more: [number, number][] = [];
      for (let k = GX + 1; k < N - GX - 1; k++) if (Number.isNaN(wet[k])) {
        let sum = 0, w = 0;
        for (const o of [1, -1, GX, -GX]) if (!Number.isNaN(wet[k + o])) (sum += wet[k + o]), w++;
        if (w) more.push([k, sum / w]);
      }
      for (const [k, v] of more) wet[k] = v;
    }
    log(`water: ${levels.join('; ')}`);
  }
  for (let k = 0; k < N; k++) {
    height[k] = Math.round(y[k] * 100);
    const s = cls[k] === CLASS.street ? y[k] : S[k], r = cls[k] === CLASS.rail ? y[k] : R[k];
    if (!Number.isNaN(s)) sidesOut[k] = Math.round(s * 100);
    if (!Number.isNaN(r)) sidesOut[N + k] = Math.round(r * 100);
    if (!Number.isNaN(wet[k])) sidesOut[2 * N + k] = Math.round(wet[k] * 100);
  }
  // ---- the open ramps to the underpasses: where one is still within a hand of the ground beside it the ground takes its
  // height (it is one surface there); from where it lies deeper it is a structure of its own in an opening
  for (const id of ramps) {
    const e = net.edges[id], line = samples(e.line, 4), h = prof.y[id];
    for (let k = 0; k + 1 < line.length; k++) {
      const a = line[k], b = line[k + 1], ha = h[k], hb = h[k + 1], dx = b.x - a.x, dz = b.z - a.z, q = dx * dx + dz * dz || 1, half = 6;
      if (Math.abs(height[Math.round((a.z - AREA.z0) / M) * GX + Math.round((a.x - AREA.x0) / M)] - ha) > (SINK + 0.35) * 100) continue;
      for (let v = Math.ceil((Math.min(a.z, b.z) - half - AREA.z0) / M); v <= Math.floor((Math.max(a.z, b.z) + half - AREA.z0) / M); v++) for (let u = Math.ceil((Math.min(a.x, b.x) - half - AREA.x0) / M); u <= Math.floor((Math.max(a.x, b.x) + half - AREA.x0) / M); u++) {
        const x = AREA.x0 + u * M, z = AREA.z0 + v * M, t = ((x - a.x) * dx + (z - a.z) * dz) / q;
        if (t < 0 || t >= 1) continue;
        const d = Math.abs((x - a.x) * -dz + (z - a.z) * dx) / Math.sqrt(q), s = Math.min(1, Math.max(0, (half - d) / 2)), n = v * GX + u, more = Math.round((ha + (hb - ha) * t - height[n]) * s);
        height[n] += more;
        if (sidesOut[n] !== NONE) sidesOut[n] += more;
      }
    }
  }
  // ---- the underpasses, and the ground where they come up to it
  const under = underpasses(net.edges, prof.ramps, prof.y, (x, z) => look.lattice(x, z), (x, z) => kind(x, z) === 0), below = jointsUnder(under), up = new Ends(below, [], [], [], [], under);
  for (const u of under) log(`${u.name}: ${u.pts.length / 3} samples, structure ${u.body.join('–')}, roofed ${u.roof.map((r) => r.join('–')).join(', ')}, half ${u.half}`);
  for (const j of below) for (let v = Math.ceil((j.z - 20 - AREA.z0) / M); v <= (j.z + 20 - AREA.z0) / M; v++) for (let u = Math.ceil((j.x - 20 - AREA.x0) / M); u <= (j.x + 20 - AREA.x0) / M; u++) {
    const k = v * GX + u;
    if (cls[k] !== CLASS.street) continue;
    height[k] = Math.round(up.hold(CLASS.street, AREA.x0 + u * M, AREA.z0 + v * M, height[k] / 100) * 100);
    if (sidesOut[k] !== NONE) sidesOut[k] = height[k];
  }
  // ---- the open yards: evened out, and planted where they fall steeply; what lies near a bridge or a tunnel is left as it is
  {
    const YARD = 3, PLAZA = 11, at = new Uint8Array(N), still = new Uint8Array(N), hold = (x: number, z: number, r: number) => {
      for (let v = Math.max(0, Math.ceil((z - r - AREA.z0) / M)); v <= Math.min(GZ - 1, (z + r - AREA.z0) / M); v++) for (let u = Math.max(0, Math.ceil((x - r - AREA.x0) / M)); u <= Math.min(GX - 1, (x + r - AREA.x0) / M); u++) if (Math.hypot(AREA.x0 + u * M - x, AREA.z0 + v * M - z) <= r) still[v * GX + u] = 1;
    };
    for (const s of spans) s.at.forEach((p, q) => hold(p.x, p.z, Math.max(s.L[Math.min(q, s.L.length - 1)], s.R[Math.min(q, s.R.length - 1)]) + 6));
    for (const { pts, half } of under) for (let q = 0; q < pts.length; q += 3) hold(pts[q], pts[q + 1], half + 8);
    for (let v = 0; v < GZ; v++) for (let u = 0; u < GX; u++) {
      const s = surface[Math.min(nz - 1, v * 4) * nx + Math.min(nx - 1, u * 4)];
      if (built[Math.min(H8 - 1, v >> 2) * W8 + Math.min(W8 - 1, u >> 2)]) at[v * GX + u] = s === PLAZA ? YARD : s;
    }
    const open = openYards(work, at, GX, M, YARD), was = Float32Array.from(height, (h) => h / 100);
    for (let k = 0; k < N; k++) if (still[k]) open[k] = 0;
    const now = evened(was, open, GX, M), banks = banksOf(now, open, GX, M);
    let n = 0, moved = 0, most = 0, green = 0;
    for (let k = 0; k < N; k++) if (open[k]) {
      const d = Math.abs(now[k] - was[k]);
      n++, (moved += +(d > 0.1)), (most = Math.max(most, d)), (green += +(banks[k] > 127));
      height[k] = Math.round(now[k] * 100);
    }
    writeFileSync(path.join(work, 'banks.bin'), banks);
    log(`open yards: ${n * M * M} m², ${moved * M * M} m² of them moved by more than 10 cm (at most ${most.toFixed(2)} m), ${green * M * M} m² of banks`);
  }
  writeFileSync(path.join(work, 'under.json'), JSON.stringify(under));
  writeFileSync(path.join(work, 'height.bin'), Buffer.from(height.buffer));
  writeFileSync(path.join(work, 'sides.bin'), Buffer.from(sidesOut.buffer));
  writeFileSync(path.join(work, 'clear.bin'), clear);
  writeFileSync(path.join(work, 'walls.bin'), Buffer.from(Uint32Array.from(new Set(tops)).buffer));
  // bumps: where the road bends by more than 5 cm over 2 m
  const found: [number, number, number][] = [], steps: [number, number, number][] = [];
  let points = 0;
  for (let v = 1; v < GZ - 1; v++) for (let u = 1; u < GX - 1; u++) {
    const k = v * GX + u, road = (q: number) => surface[Math.min(nz - 1, Math.floor(q / GX) * 4) * nx + Math.min(nx - 1, (q % GX) * 4)] === 0;
    if (!road(k)) continue;
    points++;
    let d = 0;
    if (road(k - 1) && road(k + 1)) d = Math.abs(height[k - 1] - 2 * height[k] + height[k + 1]);
    if (road(k - GX) && road(k + GX)) d = Math.max(d, Math.abs(height[k - GX] - 2 * height[k] + height[k + GX]));
    if (d > 5) found.push([d, AREA.x0 + u * M, AREA.z0 + v * M]);
    for (const o of [1, GX]) if (road(k + o) && Math.abs(height[k + o] - height[k]) > 70) steps.push([Math.abs(height[k + o] - height[k]), AREA.x0 + u * M, AREA.z0 + v * M]);
  }
  const list = (f: [number, number, number][], n: number, unit: string) => {
    const shown: typeof f = [];
    for (const q of f.sort((a, b) => b[0] - a[0])) if (shown.length < n && shown.every((o) => Math.hypot(o[1] - q[1], o[2] - q[2]) > 25)) shown.push(q);
    console.log('   ', shown.map((q) => `${q[0]} ${unit} (${q[1]}, ${q[2]})`).join(' | '));
  };
  log(`${found.length} bumps over 5 cm, ${found.filter((f) => f[0] > 10).length} over 10 cm on ${points} points of road`);
  list(found, 24, 'cm');
  log(`${steps.length} steps of the carriageway over 70 cm in 2 m`);
  list(steps, 60, 'cm');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) make();
