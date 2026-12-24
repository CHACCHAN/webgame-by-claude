// Step 9: the floors that are not the ground: the streets' bridges, the expressway's viaducts, railway bridges, the open
// cuts and tunnels of the underpasses. Each is a second ground, made like the first (`tiles.ts`): borders between its
// kinds and a lattice of heights, in pieces per tile. What lies over itself (a ramp that crosses its own viaduct) is cut
// into floors that do not, along lines straight across; at such a line, and where a floor meets the ground, both sides
// carry the same heights at the same points. What holds them up and stands on them: `bearings.ts`.
//   CITY_SRC=… CITY_WORK=… npx tsx tools/city/floors.ts → floors.ndjson
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { FLOOR, KIND, NONE, SIDE_POINTS, type Border, type Floor, type Line, type Part } from '../../src/game/city/format';
import { despeckle, tidy, trace } from './arcs';
import { AREA, TILE } from './area';
import { Pieces, Under, bearings, type Cells } from './bearings';
import { ASIDE, Joints, jointsOf, jointsUnder, pieces, type Joint, type Stepped } from './cliffs';
import { Files, boxOf, cover, windowOf, type Item, type Window } from './cover';
import { bandsOf, paintExpressway } from './express';
import { readLows } from './land';
import type { Edge, Rail } from './network';
import { railway, type TileHouses } from './railway';
import { Grid } from './raster';
import { SPAN, Strips, along, groundNodes, place, readSpans, type Laid } from './spans';
import type { TileGround } from './tiles';
import { tunnels } from './tunnels';
import type { Underpass } from './under';
import { untangle } from './untangle';

const CELL = 0.5, M = 2, TX = (AREA.x1 - AREA.x0) / TILE, TZ = (AREA.z1 - AREA.z0) / TILE, GX = (AREA.x1 - AREA.x0) / M + 1;
/** two surfaces nearer to each other in height than this are one floor (m) */
const ONE = 0.8;
/** the ground at a line where a floor begins belongs to the floor's street within this height (m) */
const NEAR = 1.1;

/** the road of an open cut is so much wider than what lies between its walls (m) */
const UNDER = 0.7;

/** a strip with what its floor is */
export interface Strip {
  s: Laid;
  t: number;
  /** its place in spans.json, or −1 − its underpass */
  span: number;
}
/** a line across where a floor ends: at the ground, or where it goes on as another floor */
export interface End extends Joint {
  ground: boolean;
  /** the height there (m), and how much it changes per metre along the line (m to the right of the strip's way) where that lies askew */
  y: number;
  lean: number;
  /** at the ground its own heights, by how far along the line */
  knots: [number, number][];
}
/** a stretch of a strip (samples) in one floor */
export interface Run {
  strip: number;
  from: number;
  to: number;
  /** what it ends at on either side, if at a line */
  ends: [End | null, End | null];
}
export interface Group {
  id: number;
  t: number;
  runs: Run[];
}
export interface Stock {
  work: string;
  edges: Edge[];
  rails: (Rail & { y: number[] })[];
  /** the streets' heights every 4 m along them (cm) */
  y: number[][];
  strips: Strip[];
  under: Underpass[];
  zone: Uint8Array;
}

export function readStock(work: string): Stock {
  const json = <T>(f: string) => JSON.parse(readFileSync(path.join(work, f), 'utf8')) as T, { edges } = json<{ edges: Edge[] }>('network.json'), { rails, y } = json<{ rails: (Rail & { y: number[] })[]; y: number[][] }>('profiles.json');
  const under = json<Underpass[]>('under.json'), zone = new Uint8Array(TX * TZ), T = { [SPAN.deck]: FLOOR.street, [SPAN.viaduct]: FLOOR.viaduct, [SPAN.rail]: FLOOR.rail, [SPAN.tube]: FLOOR.tunnel } as Record<number, number>;
  for (const m of readFileSync(path.join(work, 'tiles.ndjson'), 'utf8').matchAll(/^\{"i":(\d+),"j":(\d+)/gm)) zone[+m[2] * TX + +m[1]] = 1;
  const strips: Strip[] = readSpans(work, edges, rails).map((s, span) => ({ s, t: T[s.t], span }));
  under.forEach((u, n) => {
    const part = (a: number, b: number, t: number) => {
      if (b <= a) return;
      const at: Laid['at'] = [], Y: number[] = [];
      for (let k = a; k <= b; k++) {
        const p = Math.max(0, k - 1), q = Math.min(u.pts.length / 3 - 1, k + 1), dx = u.pts[3 * q] - u.pts[3 * p], dz = u.pts[3 * q + 1] - u.pts[3 * p + 1], l = Math.hypot(dx, dz) || 1;
        at.push({ x: u.pts[3 * k], z: u.pts[3 * k + 1], dx: dx / l, dz: dz / l, s: (k - a) * 2 }), Y.push(u.pts[3 * k + 2]);
      }
      // (an open one goes on under the edge of the ground: its walls stand there)
      const w = at.map(() => u.half + (t === FLOOR.open ? UNDER : 0));
      strips.push({ t, span: -1 - n, s: { t: SPAN.tube, edge: -1, level: -1, a: a === u.body[0] ? -1 : -2, b: b === u.body[1] ? -1 : -2, y: [], l: [], r: [], at, Y, L: w, R: w } });
    };
    let k = u.body[0];
    for (const [a, b] of u.roof) part(k, a, FLOOR.open), part(a, b, FLOOR.tunnel), (k = b);
    part(k, u.body[1], FLOOR.open);
  });
  return { work, edges, rails, y, strips, under, zone };
}

const inZone = (zone: Uint8Array, x: number, z: number, more: number) => {
  for (const [a, b] of [[0, 0], [more, more], [-more, more], [more, -more], [-more, -more]]) {
    const i = Math.floor((x + a - AREA.x0) / TILE), j = Math.floor((z + b - AREA.z0) / TILE);
    if (i >= 0 && j >= 0 && i < TX && j < TZ && zone[j * TX + i]) return true;
  }
  return false;
};

/** Sorts the strips into floors that lie nowhere over themselves. */
export function grouped({ edges, rails, strips, under, zone }: Stock, log: (s: string) => void = () => {}): Group[] {
  const list = strips.map((s) => s.s), of = new Map(list.map((s, n) => [s, n])), find = new Strips(list, 1.4);
  const first: number[] = [], seg: [number, number][] = [];
  strips.forEach(({ s }, n) => {
    first.push(seg.length);
    for (let k = 0; k + 1 < s.at.length; k++) seg.push([n, k]);
  });
  const mine = seg.map(([n, k]) => inZone(zone, strips[n].s.at[k].x, strips[n].s.at[k].z, 60));
  const up = Int32Array.from(seg.keys()), foes = new Map<number, Set<number>>(), size = new Int32Array(seg.length).fill(1);
  const root = (i: number) => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  const join = (a: number, b: number) => {
    let p = root(a), q = root(b);
    if (p === q) return true;
    if (foes.get(p)?.has(q)) return false;
    if (size[p] < size[q]) [p, q] = [q, p];
    (up[q] = p), (size[p] += size[q]);
    for (const f of foes.get(q) ?? []) foes.get(f)!.delete(q), foes.get(f)!.add(p), (foes.get(p) ?? foes.set(p, new Set()).get(p)!).add(f);
    foes.delete(q);
    return true;
  };
  // ---- what lies on what
  const same: [number, number][] = [], apart: [number, number, number, number, number][] = [], busy = new Uint8Array(seg.length);
  seg.forEach(([n, k], a) => {
    if (!mine[a]) return;
    const { s, t } = strips[n], p = place(s, k + 0.5), m = Math.max(2, Math.ceil((p.l + p.r + 0.8) / 1.4));
    for (let q = 0; q <= m + 2; q++) {
      // (the last two just inside its edges: what only touches it is met there)
      const o = q > m ? (q === m + 1 ? 0.03 - p.l : p.r - 0.03) : -p.l - 0.4 + ((p.l + p.r + 0.8) * q) / m, x = p.x - p.dz * o, z = p.z + p.dx * o, inside = o > -p.l + 0.2 && o < p.r - 0.2;
      for (const h of find.at(x, z, (e) => strips[of.get(e)!].t === t)) {
        const b = first[h.n] + Math.min(strips[h.n].s.at.length - 2, Math.floor(h.k));
        if (h.n === n && Math.abs(h.k - k - 0.5) < 5) continue;
        // (two tunnels side by side are two: a wall stands between them, unless their roads run into each other)
        const walled = t === FLOOR.tunnel && !(inside && h.in > 0.3);
        if (Math.abs(h.y - p.y) < ONE && !walled) same.push([a, b]), (busy[a] = busy[b] = 1);
        // (what only touches is apart too, at another height)
        else if ((inside && h.in > 0.2) || (o > -p.l - 0.1 && o < p.r + 0.1 && h.in > -0.9 && Math.abs(h.y - p.y) < 6)) apart.push([a, b, x, z, h.y - p.y]);
      }
    }
  });
  for (const [a, b] of same) join(a, b);
  const bad: string[] = [];
  for (const [a, b, x, z, d] of apart) {
    const p = root(a), q = root(b);
    if (p === q) bad.push(`(${x.toFixed(0)}, ${z.toFixed(0)}) ${d.toFixed(1)} m`);
    else (foes.get(p) ?? foes.set(p, new Set()).get(p)!).add(q), (foes.get(q) ?? foes.set(q, new Set()).get(q)!).add(p);
  }
  if (bad.length) log(`${bad.length} places where a floor lies over itself: ${bad.filter((_, i) => i % Math.ceil(bad.length / 12) === 0).join('; ')}`);
  // ---- links: beside others first, then over the nodes, then along the strips that lie alone: there the cuts fall
  const inner = seg.flatMap(([n, k], a) => (k + 2 < strips[n].s.at.length && mine[a] && mine[a + 1] ? [a] : []));
  const node = (n: number, end: 0 | 1) => {
    const { s, t, span } = strips[n], id = end ? s.b : s.a;
    return span < 0 ? `u${span}/${s.at[end ? s.at.length - 1 : 0].x.toFixed(1)}/${s.at[end ? s.at.length - 1 : 0].z.toFixed(1)}` : `${t === FLOOR.rail ? 'r' : ''}${id}`;
  };
  const at = new Map<string, { n: number; end: 0 | 1 }[]>();
  strips.forEach((_, n) => ([0, 1] as const).forEach((end) => (at.get(node(n, end)) ?? at.set(node(n, end), []).get(node(n, end))!).push({ n, end })));
  const last = ({ n, end }: { n: number; end: 0 | 1 }) => first[n] + (end ? strips[n].s.at.length - 2 : 0);
  for (const a of inner) if (busy[a] || busy[a + 1]) join(a, a + 1);
  const pairs = [...at.values()].flatMap((l) => l.flatMap((a, i) => l.slice(i + 1).map((b) => [a, b] as const))).filter(([a, b]) => mine[last(a)] && mine[last(b)]);
  let nodes = 0;
  for (const [a, b] of pairs) if (strips[a.n].t === strips[b.n].t && !join(last(a), last(b))) nodes++;
  for (const a of inner) if (!busy[a] && !busy[a + 1]) join(a, a + 1);
  // ---- the lines between them
  const ground = groundNodes(edges, rails, strips.filter((s) => s.span >= 0).map((s) => s.s)), grounds = [...jointsOf(strips.filter((s) => s.span >= 0).map((s) => s.s), ground), ...jointsUnder(under)];
  const joint = (n: number, end: 0 | 1): End | null => {
    const { s, span } = strips[n], j = span < 0 && [s.a, s.b][end] !== -1 ? undefined : grounds.find((q) => q.span === span && q.end === end);
    if (!j) return null;
    const e = end ? s.Y.length - 1 : 0, k = Math.min(3, s.Y.length - 1), q = end ? e - k : k, p = s.at[e], o = s.at[q], l = Math.hypot(p.x - o.x, p.z - o.z) || 1, up = (s.Y[e] - s.Y[q]) / l, side = end ? 1 : -1;
    // (along the line it goes a little with the strip's way or against it)
    return { ...j, ground: true, y: s.Y[e], lean: up * (((p.x - o.x) / l) * -j.dz * side + ((p.z - o.z) / l) * j.dx * side), knots: [] };
  };
  /** the line at a node where floors meet that are not one: across the mean of their ways */
  const seam = (n: number, end: 0 | 1): End | null => {
    const all = at.get(node(n, end))!.filter((o) => mine[last(o)]), me = strips[n].s, p = place(me, end ? me.at.length - 1 : 0), out = end ? 1 : -1;
    if (all.length < 2) return null;
    let x = p.dx * out, z = p.dz * out, l = p.l, r = p.r, y = p.y;
    for (const o of all) if (o.n !== n || o.end !== end) {
      const s = strips[o.n].s, q = place(s, o.end ? s.at.length - 1 : 0), d = o.end ? -1 : 1;
      if (q.dx * d * p.dx * out + q.dz * d * p.dz * out < 0.2) continue;
      (x += q.dx * d), (z += q.dz * d), (l = Math.max(l, d * out > 0 ? q.l : q.r)), (r = Math.max(r, d * out > 0 ? q.r : q.l)), (y = Math.max(y, q.y));
    }
    const h = Math.hypot(x, z) || 1, c = me.cut?.[end] ?? { x: p.x, z: p.z, dx: x / h, dz: z / h };
    return { span: n, end, x: c.x, z: c.z, dx: c.dx, dz: c.dz, l, r, ground: false, y, lean: 0, knots: [] };
  };
  const groups = new Map<number, Group>();
  let cuts = 0;
  strips.forEach(({ s, t }, n) => {
    const segs = s.at.length - 1;
    for (let k = 0; k < segs; ) {
      const a = first[n] + k;
      if (!mine[a]) {
        k++;
        continue;
      }
      let e = k + 1;
      while (e < segs && mine[first[n] + e] && root(first[n] + e) === root(a)) e++;
      const g = groups.get(root(a)) ?? groups.set(root(a), { id: 0, t, runs: [] }).get(root(a))!;
      const line = (q: number, end: 0 | 1): End | null => {
        if (q === (end ? segs : 0)) {
          const others = at.get(node(n, end))!.filter((o) => (o.n !== n || o.end !== end) && mine[last(o)]);
          return joint(n, end) ?? (others.length && others.every((o) => root(last(o)) !== root(a)) ? seam(n, end) : null);
        }
        if (!mine[first[n] + (end ? q : q - 1)]) return null;
        const p = place(s, q), o = end ? 1 : -1;
        cuts++;
        return { span: n, end, x: p.x, z: p.z, dx: p.dx * o, dz: p.dz * o, l: p.l, r: p.r, ground: false, y: p.y, lean: 0, knots: [] };
      };
      g.runs.push({ strip: n, from: k, to: e, ends: [line(k, 0), line(e, 1)] });
      k = e;
    }
  });
  // (numbered by where they are, so that the same city gives the same numbers)
  const out = [...groups.values()].sort((a, b) => a.runs[0].strip - b.runs[0].strip || a.runs[0].from - b.runs[0].from);
  out.forEach((g, i) => (g.id = i + 1));
  log(`${out.length} floors (${Object.entries(FLOOR).map(([k, t]) => `${k} ${out.filter((g) => g.t === t).length}`).join(', ')}); ${cuts / 2} cuts along strips, ${nodes} at nodes`);
  return out;
}

/** the heights of the ground along the lines where floors meet it, as its borders carry them */
export function knots(groups: Group[], tiles: Iterable<TileGround>, log: (s: string) => void) {
  const all = groups.flatMap((g) => g.runs.flatMap((r) => r.ends)).filter((e): e is End => !!e && e.ground), cells = new Map<number, End[]>();
  for (const e of all) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
    const k = (Math.floor(e.z / 64) + b) * 1024 + Math.floor(e.x / 64) + a;
    (cells.get(k) ?? cells.set(k, []).get(k)!).push(e);
  }
  for (const t of tiles) for (const a of t.arcs) {
    if (!a.y || (a.left === KIND.void && a.right === KIND.void)) continue;
    const n = a.pts.length / 2, X = (i: number) => AREA.x0 + t.i * TILE + a.pts[2 * i] / 100, Z = (i: number) => AREA.z0 + t.j * TILE + a.pts[2 * i + 1] / 100;
    for (let i = 0; i + 1 < n + (a.closed ? 1 : 0); i++) {
      const j = (i + 1) % n, x = X(i), z = Z(i);
      for (const e of cells.get(Math.floor(z / 64) * 1024 + Math.floor(x / 64)) ?? []) {
        const p = across(e, x, z), q = across(e, X(j), Z(j));
        if (Math.abs(p.off) > 0.03 || Math.abs(q.off) > 0.03 || Math.min(p.u, q.u) < -e.l - ASIDE || Math.max(p.u, q.u) > e.r + ASIDE) continue;
        // (the height of what lies beyond the line: on the other side is an opening, or the foot of the abutment)
        const side = (Z(j) - z) * e.dx - (X(j) - x) * e.dz > 0 ? 0 : 1;
        if ((side ? a.right : a.left) !== KIND.void) e.knots.push([p.u, a.y[2 * i + side] / 100], [q.u, a.y[2 * j + side] / 100]);
      }
    }
  }
  let none = 0, other = 0;
  for (const e of all) {
    // (what lies far over or under the street there is not its ground: a river's bank, the lane that passes below)
    const near = e.knots.filter(([u, y]) => Math.abs(y - e.y - e.lean * u) < NEAR);
    if (near.length < e.knots.length) other++;
    e.knots = near.sort((p, q) => p[0] - q[0]);
    e.knots = e.knots.filter((k, i) => !i || k[0] - e.knots[i - 1][0] > 0.004);
    if (e.knots.length < 2) none++;
  }
  log(`${all.length} lines where floors meet the ground, ${none} without an edge there, ${other} beside ground of another level; it lies ${Math.max(...all.filter((e) => e.knots.length > 1).map((e) => Math.max(...e.knots.map((k) => Math.abs(k[1] - e.y - e.lean * k[0]))))).toFixed(2)} m off the street's profile at most`);
}
/** a place by a line: how far beyond it (off the floor), how far along it to the right of the strip's way */
export const across = (e: Joint, x: number, z: number) => {
  const rx = x - e.x, rz = z - e.z;
  return { off: rx * e.dx + rz * e.dz, u: (rx * -e.dz + rz * e.dx) * (e.end ? 1 : -1) };
};
/** the height on a line (m) */
export const heightOn = (e: End, u: number) => {
  const k = e.knots;
  if (k.length < 2) return e.y + e.lean * u;
  if (u <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (u <= k[i][0]) return k[i - 1][1] + ((k[i][1] - k[i - 1][1]) * (u - k[i - 1][0])) / (k[i][0] - k[i - 1][0] || 1);
  return k[k.length - 1][1];
};

/** a floor's heights on the city's 2 m lattice, over its box (m) */
export class Lattice {
  readonly y: Float32Array;
  /** 1 under the floor itself, 2 where its height is known round it */
  readonly on: Uint8Array;
  constructor(readonly i0: number, readonly j0: number, readonly w: number, readonly h: number) {
    this.y = new Float32Array(w * h).fill(NaN);
    this.on = new Uint8Array(w * h);
  }
  at(x: number, z: number) {
    const u = (x - AREA.x0) / M - this.i0, v = (z - AREA.z0) / M - this.j0, i = Math.min(this.w - 2, Math.max(0, Math.floor(u))), j = Math.min(this.h - 2, Math.max(0, Math.floor(v))), a = u - i, b = v - j, k = j * this.w + i, { y, w } = this;
    return (y[k] * (1 - a) + y[k + 1] * a) * (1 - b) + (y[k + w] * (1 - a) + y[k + w + 1] * a) * b;
  }
}

const BLOCK = 512, MARGIN = 48;
/** `share`: how much of each cell the strips take, drawn out a little beyond the lines */
interface Block { a: number; b: number; v: Window; kinds: Uint8Array; share: Uint8Array }
/** a carriageway on a bridge the labels do not show (`deckways.json`); `across`: neither pavement nor island is in it */
interface Way { ring: number[]; across: boolean }

/** the cells of a floor in one block: its kinds, `void` beyond the lines it ends at, `air` round it */
function cells(g: Group, box: number[], stock: Stock, files: Files, ways: Map<number, Way[]>, a: number, b: number): Block | null {
  const X0 = AREA.x0 + a * BLOCK - MARGIN, Z0 = AREA.z0 + b * BLOCK - MARGIN, x0 = Math.max(X0, box[0]), z0 = Math.max(Z0, box[1]), x1 = Math.min(X0 + BLOCK + 2 * MARGIN, box[2]), z1 = Math.min(Z0 + BLOCK + 2 * MARGIN, box[3]);
  const near = g.runs.filter((r) => {
    const { s } = stock.strips[r.strip];
    for (let k = r.from; k <= r.to; k++) {
      const p = s.at[k], m = Math.max(s.L[k], s.R[k]) + 6;
      if (p.x > x0 - m && p.x < x1 + m && p.z > z0 - m && p.z < z1 + m) return true;
    }
    return false;
  });
  if (!near.length) return null;
  const v = windowOf(x0, z0, x1, z1), { w, h } = v, items = (line: number): Item[] => near.map((r) => {
    const { s } = stock.strips[r.strip], n = s.at.length - 1, past = (q: number, end: 0 | 1) => (r.ends[end] ? line : q === (end ? n : 0) && [s.a, s.b][end] !== -1 ? 1.2 : 0);
    return { s, from: r.from, to: r.to, past: [past(r.from, 0), past(r.to, 1)] };
  });
  const share = cover(files, items(0), v), more = cover(files, items(1.2), v), kinds = new Uint8Array(w * h).fill(KIND.air);
  const base = g.t === FLOOR.rail ? KIND.ballast : KIND.road, label = g.t === FLOOR.street ? files.read('ground.bin', v) : null;
  let any = false;
  for (let k = 0; k < kinds.length; k++) if (share[k] >= 128) (kinds[k] = label ? (label[k] === 2 ? KIND.pavement : label[k] === 3 ? KIND.island : KIND.road) : base), (any = true);
  if (!any) return null;
  // (what the labels show across a bridge belongs to the street below it)
  const rings = label ? near.flatMap((r) => ways.get(stock.strips[r.strip].s.edge) ?? []) : [];
  for (const across of [false, true]) {
    const list = rings.filter((r) => r.across === across);
    if (!list.length) continue;
    const road = new Grid(AREA.x0 + v.i0 * CELL, AREA.z0 + v.j0 * CELL, CELL, w, h);
    for (const { ring } of list) road.fill(ring);
    for (let k = 0; k < kinds.length; k++) if ((kinds[k] === KIND.pavement || (across && kinds[k] === KIND.island)) && road.data[k] >= 128) kinds[k] = KIND.road;
  }
  tidy(kinds, w, h), despeckle(kinds, w, h, 24);
  for (const r of near) for (const e of r.ends) if (e) {
    const R = Math.max(e.l, e.r) + 4, i0 = Math.max(0, Math.floor((e.x - R - AREA.x0) / CELL) - v.i0), i1 = Math.min(w - 1, Math.ceil((e.x + R - AREA.x0) / CELL) - v.i0), j0 = Math.max(0, Math.floor((e.z - R - AREA.z0) / CELL) - v.j0), j1 = Math.min(h - 1, Math.ceil((e.z + R - AREA.z0) / CELL) - v.j0);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * w + i, { off, u } = across(e, AREA.x0 + (v.i0 + i + 0.5) * CELL, AREA.z0 + (v.j0 + j + 0.5) * CELL);
      if (kinds[k] === KIND.air && more[k] >= 128 && off > -0.4 && off < 1.6 && u > -e.l - ASIDE && u < e.r + ASIDE) kinds[k] = KIND.void;
    }
  }
  // (its sides run on as they are to the lines it ends at: what lies beyond them counts)
  return { a, b, v, kinds, share: more };
}

/** a floor's heights: its strips' profiles laid out to both sides, ironed, and bent to meet the ground at its lines */
function heights(g: Group, stock: Stock, blocks: Block[]): Lattice {
  let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
  for (const { strip } of g.runs) {
    const b = boxOf(stock.strips[strip].s);
    (i0 = Math.min(i0, b[0])), (j0 = Math.min(j0, b[1])), (i1 = Math.max(i1, b[2])), (j1 = Math.max(j1, b[3]));
  }
  const c = (v: number, o: number) => Math.floor((v - o) / M), I0 = c(i0, AREA.x0) - 5, J0 = c(j0, AREA.z0) - 5, l = new Lattice(I0, J0, c(i1, AREA.x0) + 7 - I0, c(j1, AREA.z0) + 7 - J0), { w, h, y, on } = l, sum = new Float64Array(w * h), W = new Float64Array(w * h);
  for (const r of g.runs) {
    const { s } = stock.strips[r.strip];
    // (a little beyond its lines too: the floor that goes on there lies the same way)
    for (let k = Math.max(0, r.from - 4); k < Math.min(s.at.length - 1, r.to + 4); k++) {
      const p = s.at[k], q = s.at[k + 1], half = Math.max(s.L[k], s.R[k], s.L[k + 1], s.R[k + 1]) + 6, dx = q.x - p.x, dz = q.z - p.z, L2 = dx * dx + dz * dz || 1;
      const u0 = Math.max(0, Math.ceil((Math.min(p.x, q.x) - half - AREA.x0) / M) - I0), u1 = Math.min(w - 1, Math.floor((Math.max(p.x, q.x) + half - AREA.x0) / M) - I0), v0 = Math.max(0, Math.ceil((Math.min(p.z, q.z) - half - AREA.z0) / M) - J0), v1 = Math.min(h - 1, Math.floor((Math.max(p.z, q.z) + half - AREA.z0) / M) - J0);
      for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) {
        const x = AREA.x0 + (I0 + u) * M, z = AREA.z0 + (J0 + v) * M, t = ((x - p.x) * dx + (z - p.z) * dz) / L2, f = Math.min(1, Math.max(0, t)), d2 = (x - p.x - f * dx) ** 2 + (z - p.z - f * dz) ** 2;
        if (d2 > half * half) continue;
        const d = Math.sqrt(d2), side = (x - p.x) * -dz + (z - p.z) * dx > 0 ? s.R[k] : s.L[k], own = d <= side + 0.5 ? 1 : Math.max(0.004, (1 - Math.min(1, (d - side - 0.5) / 4)) ** 3), e = own / (0.6 + d2) ** 2.5;
        (sum[v * w + u] += e * (s.Y[k] + (s.Y[k + 1] - s.Y[k]) * f)), (W[v * w + u] += e);
      }
    }
  }
  for (let k = 0; k < y.length; k++) if (W[k]) y[k] = sum[k] / W[k];
  // where the floor is, and two points round it
  for (const { v, kinds } of blocks) for (let j = 0; j < v.h; j++) for (let i = 0; i < v.w; i++) {
    if (kinds[j * v.w + i] === KIND.air) continue;
    const u = (v.i0 + i + 0.5) / 4 - I0, q = (v.j0 + j + 0.5) / 4 - J0;
    for (let b = Math.max(0, Math.floor(q) - 1); b <= Math.min(h - 1, Math.floor(q) + 2); b++) for (let a = Math.max(0, Math.floor(u) - 1); a <= Math.min(w - 1, Math.floor(u) + 2); a++) on[b * w + a] ||= 2;
    const a = Math.round(u), b = Math.round(q);
    if (a >= 0 && b >= 0 && a < w && b < h) on[b * w + a] = 1;
  }
  for (let round = 0; round < 10; round++) {
    const was = y.slice();
    for (let v = 1; v < h - 1; v++) for (let u = 1; u < w - 1; u++) {
      const k = v * w + u;
      if (on[k] !== 1) continue;
      let d = 0;
      for (const o of [1, w]) if (on[k - o] === 1 && on[k + o] === 1 && Math.abs(was[k - o] - was[k]) < 0.45 && Math.abs(was[k + o] - was[k]) < 0.45) d += was[k - o] - 2 * was[k] + was[k + o];
      y[k] = was[k] + d * 0.2;
    }
  }
  // (a place between two lines takes the more of either the nearer it is to it; a line at which the ground has no edge asks nothing)
  const more = new Float32Array(w * h), how = new Float32Array(w * h), beside = new Strips(g.runs.map((r) => stock.strips[r.strip].s), 0);
  for (const r of g.runs) for (const e of r.ends) if (e && (!e.ground || e.knots.length > 1)) {
    const first = e.ground ? Math.max(e.knots[0][0], -e.l - 0.4) : -e.l - 0.4, last = e.ground ? Math.min(e.knots[e.knots.length - 1][0], e.r + 0.4) : e.r + 0.4;
    // (what goes on past this line beside it, a ramp by the side of the main deck's end, is not bent with it)
    const here0 = new Set(g.runs.flatMap((q, n) => (q === r || q.ends.some((o) => o && Math.abs(across(o, e.x, e.z).off) < 0.3 && Math.abs(o.dx * e.dx + o.dz * e.dz) > 0.98) ? [n] : [])));
    const stays = (x: number, z: number) => {
      let own = 0, other = 0;
      for (const o of beside.at(x, z)) if (o.k >= g.runs[o.n].from - 0.1 && o.k <= g.runs[o.n].to + 0.1) here0.has(o.n) ? (own = Math.max(own, o.in)) : (other = Math.max(other, o.in));
      return Math.min(1, Math.max(0, other - own));
    };
    const long = (r.to - r.from) * 4, reach = Math.min(16, 0.8 * long), R = Math.max(e.l, e.r) + reach + 6;
    for (let v = Math.max(0, c(e.z - R, AREA.z0) - J0); v <= Math.min(h - 1, c(e.z + R, AREA.z0) - J0); v++) for (let u = Math.max(0, c(e.x - R, AREA.x0) - I0); u <= Math.min(w - 1, c(e.x + R, AREA.x0) - I0); u++) {
      const k = v * w + u, p = across(e, AREA.x0 + (I0 + u) * M, AREA.z0 + (J0 + v) * M);
      const m = Math.min(last, Math.max(first, p.u)), aside = Math.max(0, 1 - Math.max(0, Math.abs(p.u - m) - 1.5) / 4), o = e.end ? 1 : -1, here = l.at(e.x - e.dz * m * o, e.z + e.dx * m * o);
      if (!on[k] || p.off > 6 || p.off < -reach || !aside || Number.isNaN(here)) continue;
      const f = aside * (p.off >= 0 ? 1 : (1 + p.off / reach) ** 2) * (1 - stays(AREA.x0 + (I0 + u) * M, AREA.z0 + (J0 + v) * M)), much = f / (1.002 - f);
      if (f <= 0) continue;
      (more[k] += much * f * (heightOn(e, m) - here)), (how[k] += much);
    }
  }
  for (let k = 0; k < y.length; k++) y[k] = on[k] ? y[k] + (how[k] ? more[k] / how[k] : 0) : NaN;
  return l;
}

/** the floor's borders in one block, with the heights it shares at its lines */
function borders(g: Group, { v, kinds, share }: Block, files: Files): Stepped[] {
  const X0 = AREA.x0 + v.i0 * CELL, Z0 = AREA.z0 + v.j0 * CELL, ends = g.runs.flatMap((r) => r.ends).filter((e): e is End => !!e), lines = new Joints(ends);
  const street = g.t === FLOOR.street, road = street ? files.read('share.bin', v) : null, all = street ? files.read('all.bin', v) : null;
  const known = (l: number, r: number) => (l === KIND.void || r === KIND.void ? null : l === KIND.air || r === KIND.air ? share : l === KIND.road || r === KIND.road ? road : all);
  return trace(kinds, v.w, v.h, known).map((arc) => {
    const p = Array.from(arc.pts, (q, i) => (i & 1 ? Z0 : X0) + q * CELL), at = lines.snap(p, arc.closed), open = (arc.left === KIND.void) !== (arc.right === KIND.void) && arc.left !== KIND.air && arc.right !== KIND.air;
    const x: number[] = [], z: number[] = [], y: number[] = [], n = at.length;
    for (let i = 0; i < n; i++) {
      const e = open && at[i] ? (lines.at(p[2 * i], p[2 * i + 1])!.j as End) : null;
      x.push(p[2 * i]), z.push(p[2 * i + 1]), y.push(e ? heightOn(e, across(e, p[2 * i], p[2 * i + 1]).u) : NaN);
      const j = arc.closed ? (i + 1) % n : i + 1;
      if (!e || j >= n || !at[j] || lines.at(p[2 * j], p[2 * j + 1])!.j !== e) continue;
      // (the ground's own points on the line: both edges run through the same ones)
      const a = across(e, p[2 * i], p[2 * i + 1]).u, b = across(e, p[2 * j], p[2 * j + 1]).u, o = e.end ? 1 : -1, between = e.knots.filter(([u]) => u > Math.min(a, b) + 0.01 && u < Math.max(a, b) - 0.01);
      if (a > b) between.reverse();
      for (const [u, h] of between) x.push(e.x - e.dz * u * o), z.push(e.z + e.dx * u * o), y.push(h);
    }
    const told = Uint8Array.from(y, (q) => (Number.isNaN(q) ? 0 : 1)), h = Float64Array.from(y, (q) => (Number.isNaN(q) ? 0 : q));
    return { left: arc.left, right: arc.right, closed: arc.closed, x: Float64Array.from(x), z: Float64Array.from(z), l: h, r: h.slice(), told, on: told.slice() };
  });
}

export interface TileFloors { i: number; j: number; floors: (Omit<Floor, 'y'> & { y: number[] })[]; parts: Part[]; lines: Line[] }

function make() {
  const work = process.env.CITY_WORK ?? '.', t0 = performance.now(), log = (s: string) => console.log(((performance.now() - t0) / 1000).toFixed(1).padStart(6), s);
  const stock = readStock(work), groups = grouped(stock, log), files = new Files(work), tiles = new Map<number, TileFloors>(), grounds = readFileSync(path.join(work, 'tiles.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as TileGround);
  knots(groups, grounds, log);
  const ways = new Map<number, Way[]>(), file = path.join(work, 'deckways.json');
  if (existsSync(file)) for (const w of JSON.parse(readFileSync(file, 'utf8')) as { edge: number; ring: number[]; across?: 1 }[]) (ways.get(w.edge) ?? ways.set(w.edge, []).get(w.edge)!).push({ ring: w.ring, across: w.across === 1 });
  const tile = (i: number, j: number) => tiles.get(j * TX + i) ?? tiles.set(j * TX + i, { i, j, floors: [], parts: [], lines: [] }).get(j * TX + i)!, laid = new Map<number, Lattice>(), kinds = new Map<number, Cells[]>(), area: Record<number, number> = {};
  for (const g of groups) {
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const { strip, from, to } of g.runs) for (let k = from; k <= to; k++) {
      const { s } = stock.strips[strip], p = s.at[k], m = Math.max(s.L[k], s.R[k]) + 6;
      (box[0] = Math.min(box[0], p.x - m)), (box[1] = Math.min(box[1], p.z - m)), (box[2] = Math.max(box[2], p.x + m)), (box[3] = Math.max(box[3], p.z + m));
    }
    const blocks: Block[] = [];
    for (let b = Math.floor((box[1] - AREA.z0) / BLOCK); b <= Math.floor((box[3] - AREA.z0) / BLOCK); b++) for (let a = Math.floor((box[0] - AREA.x0) / BLOCK); a <= Math.floor((box[2] - AREA.x0) / BLOCK); a++) {
      const c = a >= 0 && b >= 0 ? cells(g, box, stock, files, ways, a, b) : null;
      if (c) blocks.push(c);
    }
    const l = heights(g, stock, blocks), per = BLOCK / TILE;
    laid.set(g.id, l), kinds.set(g.id, blocks);
    for (const c of blocks) {
      const parts = new Map<number, Border[]>();
      for (const s of borders(g, c, files)) for (const q of pieces(s, TILE, AREA.x0, AREA.z0)) {
        if (Math.floor(q.i / per) !== c.a || Math.floor(q.j / per) !== c.b || !stock.zone[q.j * TX + q.i]) continue;
        const ox = AREA.x0 + q.i * TILE, oz = AREA.z0 + q.j * TILE, cm = (v: number) => Math.min(TILE * 100, Math.max(0, Math.round(v * 100))), e: Border = { left: s.left, right: s.right, closed: q.closed, pts: [] }, y: number[] = [];
        for (let k = 0; k < q.x.length; k++) {
          const x = cm(q.x[k] - ox), z = cm(q.z[k] - oz), n = e.pts.length;
          if (n && x === e.pts[n - 2] && z === e.pts[n - 1]) continue;
          e.pts.push(x, z);
          if (q.l) y.push(Math.round(q.l[k] * 100), Math.round(q.l[k] * 100));
        }
        if (e.pts.length < 4) continue;
        if (y.length) e.y = y;
        (parts.get(q.j * TX + q.i) ?? parts.set(q.j * TX + q.i, []).get(q.j * TX + q.i)!).push(e);
      }
      const cell = (x: number, z: number) => {
        const u = Math.floor((x - AREA.x0) / CELL) - c.v.i0, v = Math.floor((z - AREA.z0) / CELL) - c.v.j0;
        return u < 0 || v < 0 || u >= c.v.w || v >= c.v.h ? KIND.air : c.kinds[v * c.v.w + u];
      };
      for (let j = c.b * per; j < (c.b + 1) * per; j++) for (let i = c.a * per; i < (c.a + 1) * per; i++) {
        const mid = cell(AREA.x0 + (i + 0.5) * TILE + 0.1, AREA.z0 + (j + 0.5) * TILE + 0.1), b = parts.get(j * TX + i) ?? [];
        if (!stock.zone[j * TX + i] || (!b.length && mid === KIND.air)) continue;
        const y: number[] = [], n = SIDE_POINTS - 1;
        for (let v = 0; v <= n; v++) for (let u = 0; u <= n; u++) {
          const p = i * n + u - l.i0, q = j * n + v - l.j0, h = p < 0 || q < 0 || p >= l.w || q >= l.h ? NaN : l.y[q * l.w + p];
          y.push(Number.isNaN(h) ? NONE : Math.round(h * 100));
        }
        tile(i, j).floors.push({ t: g.t, id: g.id, mid, borders: untangle(b).borders, lines: [], y });
      }
      for (let j = 0; j < BLOCK / CELL; j++) for (let i = 0; i < BLOCK / CELL; i++) {
        const k = (j + c.b * (BLOCK / CELL) - c.v.j0) * c.v.w + i + c.a * (BLOCK / CELL) - c.v.i0, q = i + c.a * (BLOCK / CELL) - c.v.i0;
        if (q >= 0 && q < c.v.w && k >= 0 && k < c.kinds.length && c.kinds[k] !== KIND.air && c.kinds[k] !== KIND.void) area[g.t] = (area[g.t] ?? 0) + 0.25;
      }
    }
  }
  log(`laid: ${Object.entries(FLOOR).map(([k, t]) => `${k} ${(area[t] ?? 0).toFixed(0)} m²`).join(', ')}`);
  const express = bandsOf(stock, files, (x, z) => inZone(stock.zone, x, z, 60));
  const noses = paintExpressway(stock, groups, express, tile, log);
  bearings(stock, groups, laid, kinds, files, express, noses, tiles, tile, log);
  const lattice = new Int16Array(new Uint8Array(readFileSync(path.join(work, 'height.bin'))).buffer), ground = (x: number, z: number) => {
    const u = (x - AREA.x0) / M, v = (z - AREA.z0) / M, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * GX + i;
    return ((lattice[k] * (1 - a) + lattice[k + 1] * a) * (1 - b) + (lattice[k + GX] * (1 - a) + lattice[k + GX + 1] * a) * b) / 100;
  };
  tunnels(stock, groups, laid, ground, new Pieces(stock.zone, tile), log);
  const decks = new Strips(stock.strips.filter((s) => s.t <= FLOOR.rail).map((s) => s.s), 3);
  const houses = () => readFileSync(path.join(work, 'houses.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as TileHouses);
  const sheds = railway(stock, new Under(files, stock, decks), decks, new Pieces(stock.zone, tile), process.env.CITY_SRC, houses, log);
  writeFileSync(path.join(work, 'sheds.json'), JSON.stringify(sheds));
  const out = [...tiles.values()].sort((a, b) => a.j - b.j || a.i - b.i);
  writeFileSync(path.join(work, 'floors.ndjson'), out.map((t) => JSON.stringify(t)).join('\n') + '\n');
  const parts = out.flatMap((t) => t.parts), points = out.reduce((s, t) => s + t.floors.reduce((q, f) => q + f.borders.reduce((r, b) => r + b.pts.length / 2, 0), 0), 0);
  log(`${out.length} tiles with ${out.reduce((s, t) => s + t.floors.length, 0)} pieces of floors (${points} points), ${parts.length} parts`);
  void along, void readLows;
}
if (process.argv[1]?.endsWith('floors.ts')) make();
