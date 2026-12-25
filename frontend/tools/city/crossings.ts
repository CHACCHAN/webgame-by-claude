// Where people cross and where vehicles halt: every zebra crossing as a rectangle on its carriageway, every place a
// vehicle stops at (signals, 止まれ, a crossing without signals) with its line. Where the survey drew the crossings
// and the stop lines themselves (PLATEAU's LOD3 streets) its places are taken.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { junctions, type Arm, type Streets } from './junctions';
import { RANK } from './network';
import { readOsm } from './osm';
import type { Furniture } from './plateau';
import { find, footing, nearest, spot, strands, type Net, type Strand } from './strands';
import { cellOf, loadCity, log, measure, src, tileOf, work, type City, type Course, type Lv } from './streets';

/** the clear space between a crossing and its stop line, and that line's thickness (m) */
export const CLEAR = 2, STOP = 0.45;
/** a line without a crossing before it keeps so far from the edge of the street that crosses there (m) */
const ROOM = 1.5;

export interface Zebra {
  st: Strand;
  /** its middle along the strand */
  S: number;
  x: number;
  z: number;
  /** the road's direction */
  dx: number;
  dz: number;
  /** across the road and along it (m) */
  w: number;
  l: number;
  level: number;
  /** controller (0 = none) and the vehicles' phase */
  signal: number;
  phase: 0 | 1;
  /** the junction it belongs to, −1 = between junctions */
  core: number;
  /** the stretch along the strand from it to that junction's mouth, where no lines run any more */
  blank: [number, number] | null;
  surveyed: boolean;
  /** its ends where there is no kerb: the other carriageway's crossing must go on from there */
  open: [number, number][];
}
export interface Hold {
  st: Strand;
  /** the stop line's middle along the strand */
  S: number;
  /** the traffic it holds: 1 with the strand, −1 against it */
  dir: 1 | -1;
  kind: 'signal' | 'stop' | 'yield';
  signal: number;
  phase: 0 | 1;
  core: number;
  zebra: Zebra | null;
  /** the line: its middle, the traffic's direction, its length; not painted where there is no room for it */
  x: number;
  z: number;
  dx: number;
  dz: number;
  w: number;
  level: number;
  painted: boolean;
  surveyed: boolean;
  /** before a level crossing: everybody halts there, without the writing and the sign */
  rail: boolean;
}
/** where a street crosses the railway's tracks on the ground: the gate one comes to who goes `dir`, also where only people may */
export interface Gate {
  st: Strand;
  S: number;
  dir: 1 | -1;
}

/** where a street opens into a junction: `dir` is the way along the strand that leads into it */
export interface Mouth {
  S: number;
  dir: 1 | -1;
  core: number;
  arm: Arm;
}

/** may traffic run this way here? */
export const runs = (st: Strand, i: number, dir: 1 | -1) => {
  const p = st.parts[st.part[i]];
  return !p.q.e.oneway || (p.back ? -1 : 1) === dir;
};
export const rankAt = (st: Strand, i: number) => RANK[st.parts[st.part[i]].q.e.cls];

/** A surveyed patch of paint (triangles) as a box: its middle, the direction of its long legs, its size along and across that. */
function box(rings: number[][]) {
  let c = 0, s = 0;
  for (const r of rings) {
    const legs: [number, number, number][] = [];
    for (let i = 0, n = r.length; i < n; i += 2) {
      const j = (i + 2) % n, dx = r[j] - r[i], dz = r[j + 1] - r[i + 1];
      legs.push([Math.hypot(dx, dz), dx, dz]);
    }
    // (of a right triangle's sides the middle one is the bar's own long side)
    legs.sort((a, b) => a[0] - b[0]);
    const [m, dx, dz] = legs[legs.length === 3 ? 1 : legs.length - 1], two = 2 * Math.atan2(dz, dx);
    (c += m * m * Math.cos(two)), (s += m * m * Math.sin(two));
  }
  const a = Math.atan2(s, c) / 2, ux = Math.cos(a), uz = Math.sin(a);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const r of rings) for (let i = 0; i < r.length; i += 2) {
    const u = r[i] * ux + r[i + 1] * uz, v = -r[i] * uz + r[i + 1] * ux;
    (u0 = Math.min(u0, u)), (u1 = Math.max(u1, u)), (v0 = Math.min(v0, v)), (v1 = Math.max(v1, v));
  }
  const u = (u0 + u1) / 2, v = (v0 + v1) / 2;
  return { x: u * ux - v * uz, z: u * uz + v * ux, ux, uz, along: u1 - u0, across: v1 - v0 };
}

/** how far beyond the ends of the map's line a kerb is looked for (m) */
const PAST = 11;
/** where two meet in the middle of a junction each ends so far before the other's line (m) */
const MEET = 2.5;
/** the map's ways over the streets' carriageways: `sure`: it knows of stripes there, `lit`: and of signals; `from`, `to`: another one goes on from that end (an island in the junction, which the survey does not have) */
function footways(c: City): { line: number[]; sure: boolean; lit: boolean; from: boolean; to: boolean }[] {
  const ends = new Map<string, number>(), key = (x: number, z: number) => `${x.toFixed(1)},${z.toFixed(1)}`;
  const all = readOsm(path.join(src, 'osm/b_roads.json')).ways.flatMap(({ tags: t, line }) => {
    if ((t.footway !== 'crossing' && t.cycleway !== 'crossing' && t.path !== 'crossing') || t.bridge || t.tunnel || (t.layer && t.layer !== '0')) return [];
    if (t.crossing === 'unmarked' || t.crossing === 'no' || t['crossing:markings'] === 'no' || line.length < 4) return [];
    const tile = tileOf(line[0], line[1]), lit = /signals/.test(t.crossing ?? '') || t['crossing:signals'] === 'yes';
    for (const k of [key(line[0], line[1]), key(line.at(-2)!, line.at(-1)!)]) ends.set(k, (ends.get(k) ?? 0) + 1);
    return tile >= 0 && c.zone[tile] ? [{ line, lit, sure: lit || !!(t.crossing || t['crossing:markings'] || t.crossing_ref) }] : [];
  });
  return all.map((w) => ({ ...w, from: ends.get(key(w.line[0], w.line[1]))! > 1, to: ends.get(key(w.line.at(-2)!, w.line.at(-1)!))! > 1 }));
}
/** a line's straight pieces, each from its first point to its last */
export function straight(line: number[]): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  let from = 0;
  for (let i = 2; i < line.length; i += 2) {
    const dx = line[i] - line[i - 2], dz = line[i + 1] - line[i - 1], ex = line[i + 2] - line[i], ez = line[i + 3] - line[i + 1];
    if (i + 2 < line.length && dx * ex + dz * ez > 0.975 * Math.hypot(dx, dz) * Math.hypot(ex, ez)) continue;
    out.push([line[from], line[from + 1], line[i], line[i + 1]]), (from = i);
  }
  return out;
}
/** the stretches between two places over which something holds, gaps of less than half a metre bridged */
export function runsOf(ok: (t: number) => boolean, from: number, to: number, step = 0.2): [number, number][] {
  const out: [number, number][] = [];
  let a = NaN, last = NaN;
  for (let t = from; t <= to + 1e-6; t += step) {
    if (ok(t)) (a = Number.isNaN(a) ? t : a), (last = t);
    else if (t - last > 0.5) out.push([a, last]), (a = last = NaN);
  }
  if (!Number.isNaN(a)) out.push([a, last]);
  return out;
}

/** why a mapped crossing is not painted, for the report */
export const lost: { why: string; x: number; z: number; rank: number }[] = [];
export function crossings(c: City, courses: (Course | null)[], js: Streets, net: Net) {
  const on = footing(c), zebras: Zebra[] = [], holds: Hold[] = [], missed: { x: (typeof js.crossings)[number]; at: [number, number] }[] = [];
  const at = (st: Strand, x: number, z: number, i: number) => on(x, z, st.lv[i] as Lv, st.ruled[i]);
  /** the painted width at a place: from kerb to kerb (or a part of it), as far as there is carriageway under it */
  const fit = (st: Strand, S: number, from: number, to: number, half: number) => {
    const mid = (from + to) / 2, ok = (o: number) => [-half, 0, half].every((d) => {
      const p = spot(st, S + d, o);
      return at(st, p.x, p.z, p.i) >= 0;
    });
    // (the middle may lie on an island's tip: begin beside it)
    let m = mid;
    for (const d of [0, -1, 1, -2, 2]) if (mid + d > from && mid + d < to && ok(mid + d)) {
      m = mid + d;
      break;
    }
    if (!ok(m)) return null;
    let a = m, b = m;
    while (a - 0.25 >= from && ok(a - 0.25)) a -= 0.25;
    while (b + 0.25 <= to && ok(b + 0.25)) b += 0.25;
    if (a - from < 0.25) a = from;
    else a += 0.1;
    if (to - b < 0.25) b = to;
    else b -= 0.1;
    return b > a ? { o: (a + b) / 2, w: b - a } : null;
  };
  /** does the ground end (a kerb, an island) within a step or two beyond this place? how far off, or −1 */
  const kerb = (st: Strand, S: number, o: number, side: 1 | -1, reach: number) => {
    for (let t = 0.1; t <= reach; t += 0.25) {
      const p = spot(st, S, o + side * t);
      if (at(st, p.x, p.z, p.i) < 0) return t;
    }
    return -1;
  };
  const place = (st: Strand, S: number, l: number): Zebra | null => {
    const i = nearest(st, S), p = st.parts[st.part[i]].q, none = (why: string) => (lost.push({ why, x: st.x[i], z: st.z[i], rank: rankAt(st, i) }), null);
    if (st.lv[i] === 2) return none('under ground');
    // from kerb to kerb: the narrowest place over its length, or the street's own width where a corner widens it
    const [a] = find(st, S - l / 2), [b] = find(st, S + l / 2);
    let L = Infinity, R = Infinity;
    for (let k = a; k <= Math.min(st.n - 1, b + 1); k++) (L = Math.min(L, st.l0[k] || Infinity)), (R = Math.min(R, st.r0[k] || Infinity));
    if (!(L < st.l[i] + 4)) L = st.l[i] + 0.6;
    if (!(R < st.r[i] + 4)) R = st.r[i] + 0.6;
    const f = fit(st, S, -L + (st.ml[i] ? 0 : 0.3), R - (st.mr[i] ? 0 : 0.3), l / 2 - 0.1);
    if (!f || f.w < 2.2) return none('no room');
    // it leads from kerb to kerb (or to the other carriageway's crossing): reach out for them, or there is none here
    let open = 0;
    const ends: number[] = [];
    for (const side of [-1, 1] as const) {
      if (side < 0 ? st.ml[i] : st.mr[i]) {
        ends.push(side);
        continue;
      }
      const end = f.o + (side * f.w) / 2, d = kerb(st, S, end, side, 5);
      let more = d > 1 ? d - 0.5 : 0;
      if (d < 0) {
        // the other carriageway's crossing goes on from here: they meet half way between the two streets
        const m = spot(st, S), o = net.near(m.x, m.z, 32).filter((n) => {
          const v = -n.o * (n.st.dx[n.i] * m.dx + n.st.dz[n.i] * m.dz);
          return n.st !== st && Math.abs(n.st.dx[n.i] * m.dx + n.st.dz[n.i] * m.dz) > 0.87 && v * side > side * end - 0.5 && Math.abs(Math.hypot(n.st.x[n.i] - m.x, n.st.z[n.i] - m.z)) > 4;
        })[0];
        if (!o) return none(p.inner ? 'inside a junction' : 'no kerb');
        more = Math.max(0, o.d / 2 - side * end);
        open++, ends.push(side);
      }
      (f.o += (side * more) / 2), (f.w += more);
    }
    // (a stub in the middle of a junction, or a side street's crossing that ran out over the big street's open side)
    if (open > 1 || f.w > 32 || (open && f.w < 5) || (rankAt(st, i) === 2 && f.w > st.l[i] + st.r[i] + 5)) return none('no kerb');
    const m = spot(st, S, f.o), level = at(st, m.x, m.z, i);
    return { st, S, x: m.x, z: m.z, dx: m.dx, dz: m.dz, w: f.w, l, level: Math.max(0, level), signal: 0, phase: 0, core: -1, blank: null, surveyed: false, open: ends.map((side) => spot(st, S, f.o + (side * f.w) / 2)).map((e) => [e.x, e.z]) };
  };
  const inside = (st: Strand, S: number) => S > 1.5 && S < st.s[st.n - 1] - 1.5;
  const byStrand = new Map<Strand, Zebra[]>(), places = new Map<number, Zebra[]>();
  const cell = (x: number, z: number) => Math.floor(x / 24) * 4096 + Math.floor(z / 24);
  /** crossings that lie over a rectangle (its middle, its way along, its size) */
  const under = (r: { x: number; z: number; dx: number; dz: number; w: number; l: number }, grow = 0.3) => {
    const out: Zebra[] = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of places.get(cell(r.x + a * 24, r.z + b * 24)) ?? []) {
      const hits = (p: typeof r, q: typeof r) => {
        for (let u = -4; u <= 4; u++) for (const v of [-1, 0, 1]) {
          const x = p.x - (p.dz * p.w * u) / 8 + (p.dx * p.l * v) / 2 - q.x, z = p.z + (p.dx * p.w * u) / 8 + (p.dz * p.l * v) / 2 - q.z;
          if (Math.abs(x * q.dx + z * q.dz) < q.l / 2 + grow && Math.abs(-x * q.dz + z * q.dx) < q.w / 2 + grow) return true;
        }
        return false;
      };
      if (hits(r, o) || hits(o, r)) out.push(o);
    }
    return out;
  };
  const add = (z: Zebra | null) => {
    if (!z) return null;
    const l = byStrand.get(z.st) ?? byStrand.set(z.st, []).get(z.st)!;
    const same = l.find((o) => Math.abs(o.S - z.S) < 7.5);
    if (same) return same;
    // (two that share a kerb's corner may touch; one across the other may not)
    if (under({ ...z, w: Math.max(1, z.w - 2), l: Math.max(1, z.l - 1) }).length) return lost.push({ why: 'over another', x: z.x, z: z.z, rank: rankAt(z.st, nearest(z.st, z.S)) }), null;
    l.push(z), zebras.push(z);
    const k = cell(z.x, z.z);
    (places.get(k) ?? places.set(k, []).get(k)!).push(z);
    return z;
  };
  /** the junction with signals whose mouth lies at a place: its controller and the phase of the arm there */
  const mouths = new Map<Strand, Mouth[]>();
  for (const k of js.cores) for (const a of k.arms) {
    const q = courses[a.edge]!, m = net.on(a.edge, a.end ? q.e.length - q.mb : q.ma);
    // (a piece that begins and ends in the same junction is no way into it)
    if (!m || q.inner || (q.e.length < 60 && js.coreOf[c.joint.get(q.e.a)!] === js.coreOf[c.joint.get(q.e.b)!])) continue;
    // (which way along the strand the junction lies)
    const dir = (a.end === 1) === !m.back ? 1 : -1;
    (mouths.get(m.st) ?? mouths.set(m.st, []).get(m.st)!).push({ S: m.S, dir, core: k.id, arm: a });
  }
  const mouthOf = (st: Strand, S: number, reach: number) => {
    let best: Mouth | null = null, d = reach + 8;
    for (const m of mouths.get(st) ?? []) {
      const v = (m.S - S) * m.dir, e = Math.abs(v) + (js.cores[m.core].signal ? 0 : 8);
      if (v > -7 && Math.abs(v) < reach && e < d) (d = e), (best = m);
    }
    return best;
  };

  // ---- the survey's own crossings first
  const paint: Furniture[] = [];
  for (const l of readFileSync(path.join(work, 'furniture.ndjson'), 'utf8').split('\n')) if (l.includes('"kind":1110') || l.includes('"kind":1120')) paint.push(JSON.parse(l) as Furniture);
  let surveyed = 0, lines = 0;
  for (const f of paint) {
    if (f.kind !== 1110 || !f.rings?.length) continue;
    const b = box(f.rings);
    if (b.along < 2 || b.along > 14 || b.across < 2) continue;
    for (const n of net.near(b.x, b.z, b.across / 2 + 6)) {
      const { st } = n;
      // where the street's line passes through the box
      let best = -1, d = Infinity;
      for (let i = Math.max(0, n.i - 14); i < Math.min(st.n, n.i + 15); i++) {
        const rx = st.x[i] - b.x, rz = st.z[i] - b.z, u = Math.abs(rx * b.ux + rz * b.uz), v = Math.abs(-rx * b.uz + rz * b.ux);
        if (v < b.across / 2 + 0.5 && u < Math.min(1.5, d) && Math.abs(st.dx[i] * b.ux + st.dz[i] * b.uz) > 0.82) (d = u), (best = i);
      }
      if (best < 0) continue;
      const z = place(st, st.s[best], Math.min(8, b.along));
      if (!z) continue;
      z.surveyed = true;
      // (its own way across, where the street's line is drawn askew)
      const s = Math.sign(z.dx * b.ux + z.dz * b.uz) || 1;
      (z.dx = b.ux * s), (z.dz = b.uz * s);
      if (add(z) === z) surveyed++;
    }
  }
  for (const z of zebras) {
    const m = mouthOf(z.st, z.S, 13);
    if (m && js.cores[m.core].signal) (z.signal = js.cores[m.core].signal), (z.phase = m.arm.phase), (z.core = m.core);
    else if (m) z.core = m.core;
  }
  /** how deep a crossing at a place would lie on the carriageway of a bigger street that passes across there */
  const crossed = (st: Strand, S: number, l: number) => {
    const i = nearest(st, S);
    let deep = 0;
    for (const s of [-0.5, 0, 0.5]) for (const o of [-st.l[i] + 0.8, 0, st.r[i] - 0.8]) {
      const p = spot(st, S + s * l, o);
      for (const n of net.near(p.x, p.z, 24)) {
        if (n.st === st || rankAt(n.st, n.i) < 3 || (n.st.lv[n.i] ?? 0) !== (st.lv[i] ?? 0) || Math.abs(n.st.dx[n.i] * st.dx[i] + n.st.dz[n.i] * st.dz[i]) > 0.8) continue;
        if (n.i > 2 && n.i < n.st.n - 3) deep = Math.max(deep, Math.min(n.o + n.st.l[n.i], n.st.r[n.i] - n.o));
      }
    }
    return deep;
  };
  /** the place for a crossing the map has at S: beside the bigger street it would lie on, if that is near */
  const beside = (st: Strand, S: number) => {
    if (crossed(st, S, 4) < 1 || byStrand.get(st)?.some((o) => Math.abs(o.S - S) < 24)) return null;
    for (let q = 1; q <= 14; q++) for (const d of [1, -1]) if (inside(st, S + d * q) && crossed(st, S + d * q, 4) < 0.3) {
      const z = place(st, S + d * q, 4);
      if (z) return z;
    }
    return null;
  };
  for (const x of js.crossings) {
    const p = net.on(x.edge, x.s);
    if (!p) continue;
    const near = byStrand.get(p.st)?.find((o) => o.surveyed && Math.abs(o.S - p.S) < 10);
    if (near && x.signal && !near.signal) (near.signal = x.signal), (near.phase = x.phase), (near.core = x.core);
    if (near) continue;
    const z = beside(p.st, p.S) ?? place(p.st, p.S, 4), mine = z && add(z), m = spot(p.st, p.S);
    if (!mine) missed.push({ x, at: [m.x, m.z] });
    if (mine && (mine === z || (x.signal && !mine.signal))) (mine.signal = x.signal), (mine.phase = x.phase), (mine.core = x.core);
  }
  // one that finds no kerbs where the map puts it (the survey's junction is wider there): at the mouth of the arm it lies before
  const like = (o: Zebra, x: { signal: number; phase: 0 | 1; core: number }) => ((o.signal = x.signal), (o.phase = x.phase), (o.core = x.core));
  for (const { x, at: [px, pz] } of missed) {
    const k = js.cores[x.core];
    if (!k?.signal) continue;
    for (const a of k.arms) {
      const q = courses[a.edge]!, p = a.rank < 3 || q.inner ? null : net.on(a.edge, a.end ? q.e.length - q.mb - 2.6 : q.ma + 2.6);
      if (!p) continue;
      const m = spot(p.st, p.S), inward = (u: number, v: number) => (m.x - u) * a.dx + (m.z - v) * a.dz > -8 && (m.x - u) * a.dx + (m.z - v) * a.dz < 60 && Math.abs((m.x - u) * a.dz - (m.z - v) * a.dx) < a.width / 2 + 9;
      // (its own carriageway's: the other half of a divided road is another arm)
      if (!inward(px, pz) || zebras.some((o) => o.st === p.st && Math.abs(o.S - p.S) < 22)) continue;
      const z = place(p.st, p.S, 4);
      if (z && add(z) === z) like(z, { signal: k.signal, phase: a.phase, core: k.id });
    }
  }
  // a crossing that ends on open carriageway goes on over the other one: both halves in one line, or none of it
  const drop = (z: Zebra) => {
    for (const l of [zebras, byStrand.get(z.st)!, places.get(cell(z.x, z.z))!]) l.splice(l.indexOf(z), 1);
  };
  const back = (z: Zebra) => {
    zebras.push(z), byStrand.get(z.st)!.push(z), places.get(cell(z.x, z.z))!.push(z);
  };
  type End = [number, number];
  const met = (z: Zebra, [x, y]: End) => under({ x, z: y, dx: z.dx, dz: z.dz, w: 1, l: 1 }, 1.6).some((o) => o !== z);
  /** from an end: how far on across the road, how far along it another end lies */
  const gap = (z: Zebra, e: End, p: End) => {
    const side = Math.sign((e[0] - z.x) * -z.dz + (e[1] - z.z) * z.dx) || 1, x = p[0] - e[0], y = p[1] - e[1];
    return [(x * -z.dz + y * z.dx) * side, x * z.dx + y * z.dz];
  };
  const along = (z: Zebra, o: { dx: number; dz: number }) => Math.abs(o.dx * z.dx + o.dz * z.dz) > 0.87;
  /** an island's tip close by: whoever crosses waits there */
  const nose = ([x, z]: End) => {
    for (let r = 1.5; r < 4.6; r += 1) for (let u = 0; u < 16; u++) {
      const k = cellOf(x + r * Math.cos((u * Math.PI) / 8), z + r * Math.sin((u * Math.PI) / 8));
      if (k >= 0 && c.surface[k] !== 0) return true;
    }
    return false;
  };
  let joined = 0, halves = 0;
  for (const z of zebras.slice()) for (const e of z.open) {
    if (!zebras.includes(z)) break;
    if (nose(e)) continue;
    // the other half, mapped a few metres farther along
    let best = 24, other: Zebra | null = null, off = 0;
    for (const o of zebras) if (o !== z && o.st !== z.st && Math.hypot(o.x - z.x, o.z - z.z) < 60 && along(z, o)) for (const p of o.open) {
      const [on, by] = gap(z, e, p), d = Math.abs(on) + Math.abs(by) / 2;
      if (on > -3 && Math.abs(by) < 18 && d < best) (best = d), (other = o), (off = by);
    }
    if (other && (z.surveyed || other.surveyed || Math.abs(off) < 0.7)) continue;
    const st = other?.st ?? net.near(e[0], e[1], 22).find((n) => n.st !== z.st && along(z, { dx: n.st.dx[n.i], dz: n.st.dz[n.i] }) && gap(z, e, [n.st.x[n.i], n.st.z[n.i]])[0] > 1)?.st;
    if (!st || (!other && met(z, e))) continue;
    drop(z);
    if (other) drop(other);
    let done = false;
    for (let k = 0; k < 33 && !done; k++) {
      // from the middle between the two (from this one's own line) a step at a time either way
      const S = z.S + off / 2 + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 0.75, a = Math.abs(S - z.S) > 14 ? null : place(z.st, S, z.l), end = a?.open[0];
      if (!a || !end) continue;
      const n = net.near(end[0], end[1], 24).find((o) => o.st === st), b = n && place(st, st.s[n.i], z.l);
      if (!b || !b.open.some((p) => Math.abs(gap(a, end, p)[0]) < Math.max(1.5, best - 3) && Math.abs(gap(a, end, p)[1]) < 1.5)) continue;
      if (add(a) !== a) continue;
      if (add(b) !== b) {
        drop(a);
        continue;
      }
      like(a, z), like(b, z), joined++, (done = true);
    }
    if (done) break;
    back(z);
    if (other) back(other);
  }
  // (an island's nose close by is as good; over a wide median with the nose too short for them two ends may lie apart)
  const paired = (z: Zebra, e: End) => met(z, e) || nose(e) || zebras.some((o) => o !== z && o.st !== z.st && Math.hypot(o.x - z.x, o.z - z.z) < 60 && along(z, o) && o.open.some((p) => gap(z, e, p)[0] > -1.5 && gap(z, e, p)[0] < 24 && Math.abs(gap(z, e, p)[1]) < 5));
  for (let n = -1; n !== zebras.length; ) {
    n = zebras.length;
    for (const z of zebras.slice()) if (!z.open.every((e) => paired(z, e))) lost.push({ why: 'half a crossing', x: z.x, z: z.z, rank: rankAt(z.st, nearest(z.st, z.S)) }), drop(z), halves++;
  }

  // ---- the map's own lines from pavement to pavement, where none of all that found the kerbs: over the wide open
  // middles of the big junctions a crossing lies where the map draws it, as far as there is carriageway under it
  const wanted = new Map<Strand, { S: number; x: (typeof js.crossings)[number] }[]>();
  for (const x of js.crossings) {
    const p = net.on(x.edge, x.s);
    if (p) (wanted.get(p.st) ?? wanted.set(p.st, []).get(p.st)!).push({ S: p.S, x });
  }
  let drawn = 0;
  for (const { line: way, sure, lit, from: more, to: on2 } of footways(c)) for (const [ax, az, bx, bz] of straight(way)) {
    const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
    if (L < 4 || L > 70) continue;
    const road = (t: number) => [-1.6, 0, 1.6].every((v) => on(ax + ux * t - uz * v, az + uz * t + ux * v, 0) === 0);
    for (let [a, b] of runsOf(road, -PAST, L + PAST)) {
      // (from kerb to kerb, or it is none; where it meets another one in the middle of the junction, as far as that)
      if (a < -PAST + 0.3 && (ax !== way[0] || more)) a = MEET;
      if (b > L + PAST - 0.3 && (bx !== way.at(-2) || on2)) b = L - MEET;
      if (b - a < 2.2 || b - a > 56 || a < -PAST + 0.3 || b > L + PAST - 0.3 || (b < 0.5 || a > L - 0.5)) continue;
      const mx = ax + (ux * (a + b)) / 2, mz = az + (uz * (a + b)) / 2, over: { st: Strand; i: number; t: number }[] = [];
      for (const n of net.near(mx, mz, (b - a) / 2 + 4)) {
        // where the street's line crosses the way
        let best = -1, d = 1.5;
        for (let i = Math.max(0, n.i - 24); i < Math.min(n.st.n, n.i + 25); i++) {
          const off = Math.abs((n.st.x[i] - ax) * -uz + (n.st.z[i] - az) * ux);
          if (off < d) (d = off), (best = i);
        }
        const t = best < 0 ? NaN : (n.st.x[best] - ax) * ux + (n.st.z[best] - az) * uz;
        if (best >= 0 && (n.st.lv[best] ?? 0) === 0 && t > a - 0.5 && t < b + 0.5 && Math.abs(n.st.dx[best] * -uz + n.st.dz[best] * ux) > 0.75) over.push({ st: n.st, i: best, t });
      }
      over.sort((p, q) => p.t - q.t);
      // (one of two lines that run in one lane here will do)
      for (let k = 1; k < over.length; k++) if (over[k].t - over[k - 1].t < 2.4) over.splice(rankAt(over[k].st, over[k].i) > rankAt(over[k - 1].st, over[k - 1].i) ? k-- - 1 : k--, 1);
      if (!over.length || !(sure || over.some((o) => rankAt(o.st, o.i) >= 3))) continue;
      /** its parts, one on each street's side, between two places on the way */
      const partsOf = (a: number, b: number) => {
        const ends = [a, ...over.slice(1).map((o, k) => (o.t + over[k].t) / 2), b], point = (t: number): [number, number] => [ax + ux * t, az + uz * t];
        return over.map(({ st, i }, k): Zebra => {
          const [x, z] = point((ends[k] + ends[k + 1]) / 2), turn = st.dx[i] * -uz + st.dz[i] * ux > 0 ? 1 : -1;
          return { st, S: st.s[i], x, z, dx: -uz * turn, dz: ux * turn, w: ends[k + 1] - ends[k], l: 4, level: 0, signal: 0, phase: 0, core: -1, blank: null, surveyed: false, open: [...(k ? [point(ends[k])] : []), ...(k + 1 < over.length ? [point(ends[k + 1])] : [])] };
        });
      };
      // (halves that were found a little beside the line make room for the whole)
      const there = over.map(({ st, i }) => byStrand.get(st)?.find((o) => Math.abs(o.S - st.s[i]) < 10) ?? null);
      if (there.every(Boolean) || there.some((o) => o?.surveyed)) continue;
      for (const o of there) if (o) drop(o);
      // as far as the kerbs; where another crossing lies in the corner before them, as far as the map draws it
      let parts: Zebra[] = [], made: Zebra[] = [];
      for (const [p, q] of [[a, b], [Math.max(a, 0), Math.min(b, L)]]) {
        parts = partsOf(p, q);
        made = parts.every((o) => o.w >= 2) ? parts.filter((o) => add(o) === o) : [];
        if (made.length === parts.length) break;
        for (const o of made) drop(o);
        made = [];
      }
      if (made.length < parts.length) {
        for (const o of there) if (o) back(o);
        continue;
      }
      let known: { signal: number; phase: 0 | 1; core: number } | null = null;
      for (const p of parts) {
        const x = (wanted.get(p.st) ?? []).filter((o) => Math.abs(o.S - p.S) < 16).sort((o, q) => +!!q.x.signal - +!!o.x.signal || Math.abs(o.S - p.S) - Math.abs(q.S - p.S))[0]?.x, m = mouthOf(p.st, p.S, 22), core = m && js.cores[m.core];
        if (x?.signal || (x && !lit)) like(p, x);
        else if (core?.signal && (lit || Math.abs(m!.S - p.S) < 13)) like(p, { signal: core.signal, phase: m!.arm.phase, core: m!.core });
        if (p.signal) known ??= p;
      }
      // (both halves of it change together)
      if (known) for (const p of parts) if (!p.signal) like(p, known);
      drawn += parts.length;
    }
  }
  log(`${drawn} crossings laid along the map's own lines over wide junctions`);

  for (const z of zebras) {
    const m = mouthOf(z.st, z.S, z.signal ? 22 : 11), k = js.cores[z.core], i = nearest(z.st, z.S);
    if (m) z.blank = m.S > z.S ? [z.S, m.S] : [m.S, z.S];
    // (as far as the junction's open middle, where that begins farther in)
    if (!k?.signal) continue;
    const dir = (k.x - z.x) * z.st.dx[i] + (k.z - z.z) * z.st.dz[i] > 0 ? 1 : -1;
    for (let u = i; u >= 0 && u < z.st.n && Math.abs(z.st.s[u] - z.S) < 26; u += dir) if (!z.st.open[u]) {
      const [a, b] = z.blank ?? [z.S, z.S];
      z.blank = [Math.min(a, z.st.s[u]), Math.max(b, z.st.s[u])];
      break;
    }
  }

  // ---- where vehicles halt
  const line = (h: Hold) => {
    const { st, S, dir } = h, i = nearest(st, S), p = st.parts[st.part[i]], q = st.lanes[i], W = st.l[i] + st.r[i], one = p.q.e.oneway === 1;
    let from = -st.l[i] + 0.3, to = st.r[i] - (st.mr[i] ? 0.25 : 0.3);
    if (!one) {
      // up to the middle; on a street too narrow for two a little beyond it
      const mid = p.nf || p.nb ? q.mid : W < 4.6 ? (st.r[i] - st.l[i]) / 2 + dir * 0.12 * W : (st.r[i] - st.l[i]) / 2;
      if (dir > 0) to = mid - (p.nf || p.nb ? 0.12 : 0);
      else from = mid + (p.nf || p.nb ? 0.12 : 0);
    }
    const f = st.lv[i] === 2 ? null : fit(st, S, from, to, 0.1), m = spot(st, S, f ? f.o : (from + to) / 2);
    (h.x = m.x), (h.z = m.z), (h.dx = m.dx * dir), (h.dz = m.dz * dir), (h.w = f ? f.w : to - from), (h.level = Math.max(0, at(st, m.x, m.z, i)));
    // painted where it begins at a kerb, keeps to a street's width and lies clear of every crossing
    const wide = p.nf + p.nb > 0 ? (dir > 0 ? p.nf : p.nb) * 3.5 + 6 : 9;
    h.painted = !!f && f.w >= 1.2 && f.w <= wide && kerb(st, S, f.o - (dir * f.w) / 2, (dir > 0 ? -1 : 1), 1.6) >= 0 && !under({ ...h, l: STOP }, 0.1).length;
  };
  const halts = new Map<Strand, Hold[]>();
  const halt = (st: Strand, S: number, dir: 1 | -1, kind: Hold['kind'], signal: number, phase: 0 | 1, core: number, zebra: Zebra | null) => {
    if (!inside(st, S)) return null;
    const l = halts.get(st) ?? halts.set(st, []).get(st)!;
    // (behind a line of the same signals lies the junction itself: nobody stops in it once more)
    if (l.some((o) => o.dir === dir && Math.abs(o.S - S) < (signal && o.signal === signal ? 32 : 12))) return null;
    const h: Hold = { st, S, dir, kind, signal, phase, core, zebra, x: 0, z: 0, dx: 0, dz: 1, w: 0, level: 0, painted: false, surveyed: false, rail: false };
    line(h);
    l.push(h), holds.push(h);
    return h;
  };
  const before = (z: Zebra, dir: 1 | -1) => z.S - dir * (z.l / 2 + CLEAR + STOP / 2);
  // (without a crossing before it a line stands back from the street that crosses there: who waits must not stand in it)
  const clearOf = (st: Strand, S: number, dir: 1 | -1) => {
    for (let q = 0; q <= 18; q += 0.5) {
      const at = S - dir * q, i = nearest(st, at);
      if (!inside(st, at)) break;
      const free = [-st.l[i] + 0.6, 0, st.r[i] - 0.6].every((o) => {
        const p = spot(st, at, o);
        return !net.near(p.x, p.z, 24).some((n) => n.st !== st && (n.st.lv[n.i] ?? 0) === (st.lv[i] ?? 0) && Math.abs(n.st.dx[n.i] * st.dx[i] + n.st.dz[n.i] * st.dz[i]) < 0.85 && n.o > -n.st.l[n.i] - ROOM && n.o < n.st.r[n.i] + ROOM);
      });
      if (free) return at;
    }
    return S;
  };
  for (const [st, list] of mouths) for (const m of list.slice().sort((a, b) => a.dir * a.S - b.dir * b.S)) {
    const k = js.cores[m.core];
    if (!k.signal || !m.arm.into) continue;
    // (between two junctions that change together there is no room to wait)
    const e = courses[m.arm.edge]!.e, from = js.coreOf[c.joint.get(m.arm.end ? e.a : e.b)!];
    if (e.length < 45 && from >= 0 && js.cores[from].signal === k.signal) continue;
    const z = (byStrand.get(st) ?? []).filter((o) => (m.S - o.S) * m.dir > -7 && (m.S - o.S) * m.dir < (o.signal === k.signal ? 20 : 13)).sort((a, b) => Math.abs(a.S - m.S) - Math.abs(b.S - m.S))[0] ?? null;
    const S = z ? before(z, m.dir) : clearOf(st, m.S - m.dir * 1.4, m.dir);
    // (no line inside the junction before this one)
    if (inside(st, S) && st.open[nearest(st, S)] && !list.some((o) => o.dir !== m.dir && (o.S - S) * m.dir > -0.5 && (m.S - o.S) * m.dir > 0)) halt(st, S, m.dir, 'signal', k.signal, m.arm.phase, k.id, z);
  }
  // a crossing just before a stop line of signals is that junction's: they stop before it
  for (const h of holds) if (!h.zebra) {
    const z = (byStrand.get(h.st) ?? []).filter((o) => (!o.signal || o.signal === h.signal) && (h.S - o.S) * h.dir > 0 && (h.S - o.S) * h.dir < 36).sort((a, b) => Math.abs(b.S - h.S) - Math.abs(a.S - h.S))[0], S = z && before(z, h.dir);
    if (!z || !inside(h.st, S) || !h.st.open[nearest(h.st, S)]) continue;
    (z.signal = h.signal), (z.phase = h.phase), (z.core = h.core), (z.blank = h.dir > 0 ? [z.S, h.S + 3] : [h.S - 3, z.S]), (h.zebra = z), (h.S = S);
    line(h);
  }
  for (const z of zebras) if (z.signal && (z.core < 0 || js.cores[z.core].signal !== z.signal)) for (const dir of [1, -1] as const) {
    const S = before(z, dir);
    if (inside(z.st, S) && runs(z.st, nearest(z.st, S), dir)) halt(z.st, S, dir, 'signal', z.signal, z.phase, -1, z);
  }
  for (const s of js.stops) {
    const p = net.on(s.edge, s.s);
    if (!p) continue;
    const dir = (p.back ? -s.dir : s.dir) as 1 | -1;
    const z = (byStrand.get(p.st) ?? []).find((o) => (o.S - p.S) * dir > -6 && (o.S - p.S) * dir < 9) ?? null;
    if (z?.signal) continue;
    halt(p.st, z ? before(z, dir) : p.S, dir, 'stop', 0, 0, mouthOf(p.st, p.S, 12)?.core ?? -1, z);
  }
  // before the railway: the gate three metres from the first track, the line two metres before the gate
  const gates: Gate[] = [], tracks = new Map<Strand, number[]>();
  for (const r of js.rails) {
    const p = net.on(r.edge, r.s);
    if (p) (tracks.get(p.st) ?? tracks.set(p.st, []).get(p.st)!).push(p.S);
  }
  for (const [st, list] of tracks) {
    list.sort((a, b) => a - b);
    for (let i = 0; i < list.length; ) {
      let k = i;
      while (k + 1 < list.length && list[k + 1] - list[k] < 18) k++;
      for (const dir of [1, -1] as const) {
        const S = dir > 0 ? list[i] - 3.4 : list[k] + 3.4;
        if (!inside(st, S)) continue;
        // (a one-way street is shut on its far side too, without a line there: people come from both)
        gates.push({ st, S, dir });
        if (!runs(st, nearest(st, S), dir)) continue;
        const h = halt(st, S - dir * 2, dir, 'stop', 0, 0, -1, null);
        if (h) h.rail = true;
      }
      i = k + 1;
    }
  }
  for (const z of zebras) if (!z.signal) for (const dir of [1, -1] as const) {
    const S = before(z, dir), i = nearest(z.st, S), rank = rankAt(z.st, i);
    if (!inside(z.st, S) || !runs(z.st, i, dir) || !z.st.open[i] || (rank < 3 && z.w < 6)) continue;
    if (z.st.l0[i] > z.st.l[i] + 1.2 && z.st.r0[i] > z.st.r[i] + 1.2) continue;
    halt(z.st, S, dir, 'yield', 0, 0, -1, z);
  }
  // ---- the survey's stop lines: they say exactly where
  for (const f of paint) {
    if (f.kind !== 1120 || !f.rings?.length) continue;
    const b = box(f.rings);
    if (b.along < 1.2 || b.along > 30 || b.across > 1.6) continue;
    for (const n of net.near(b.x, b.z, 16)) {
      const { st, i, o } = n;
      if (Math.abs(st.dx[i] * b.ux + st.dz[i] * b.uz) > 0.5 || o < -st.l[i] - 0.5 || o > st.r[i] + 0.5) continue;
      const one = st.parts[st.part[i]].q.e.oneway === 1, dir = one ? (st.parts[st.part[i]].back ? -1 : 1) : o < st.lanes[i].mid ? 1 : -1;
      const S = st.s[i], h = (halts.get(st) ?? []).find((k) => k.dir === dir && !k.surveyed && Math.abs(k.S - S) < 14);
      // (a crossing that had to go farther out than the survey has it leaves the old line behind it)
      if ((byStrand.get(st) ?? []).some((k) => k.signal && (S - k.S) * dir > 0 && (S - k.S) * dir < 24)) break;
      let mine = h;
      if (!mine) {
        const z = (byStrand.get(st) ?? []).find((k) => (k.S - S) * dir > 0 && (k.S - S) * dir < 12) ?? null;
        // (without a crossing: the signals of the junction it leads into)
        const m = z ? null : (mouths.get(st) ?? []).filter((k) => k.dir === dir && js.cores[k.core].signal && (k.S - S) * dir > -3 && (k.S - S) * dir < 45).sort((a, b) => (a.S - b.S) * dir)[0];
        if (m) halt(st, S, dir, 'signal', js.cores[m.core].signal, m.arm.phase, m.core, null);
        else halt(st, S, dir, z?.signal ? 'signal' : 'yield', z?.signal ?? 0, z?.phase ?? 0, z?.core ?? -1, z);
        mine = holds.at(-1)!;
        if (mine.st !== st || mine.S !== S) break;
      }
      const s = Math.sign(-b.uz * st.dx[i] * dir + b.ux * st.dz[i] * dir) || 1;
      (mine.S = S), (mine.x = b.x), (mine.z = b.z), (mine.dx = -b.uz * s), (mine.dz = b.ux * s), (mine.w = b.along), (mine.level = Math.max(0, at(st, b.x, b.z, i))), (mine.painted = mine.surveyed = true);
      lines++;
      break;
    }
  }
  return { zebras, holds, byStrand, halts, mouths, gates, surveyed, lines, joined, halves };
}

/** Everything the steps for the network, the paint and the things along the streets begin from. */
export function streetsOf() {
  const c = loadCity(), courses = measure(c), js = junctions(c, courses), net = strands(c, courses, js), x = crossings(c, courses, js, net);
  log(`${courses.filter(Boolean).length} streets in ${net.strands.length} strands, ${js.cores.length} junctions (${js.cores.filter((k) => k.signal).length} with signals, ${js.controls.length - 1} controllers)`);
  log(`${x.zebras.length} crossings (${x.zebras.filter((z) => z.signal).length} with signals, ${x.surveyed} as surveyed), ${['signal', 'stop', 'yield'].map((k) => `${x.holds.filter((h) => h.kind === k).length} ${k}`).join(', ')} stop lines (${x.lines} as surveyed)`);
  return { c, courses, js, net, ...x };
}
