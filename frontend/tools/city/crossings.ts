// Where people cross and where vehicles halt: every zebra crossing as a rectangle on its carriageway, every place a
// vehicle stops at (signals, 止まれ, a crossing without signals) with its line. Where the survey drew the crossings
// and the stop lines themselves (PLATEAU's LOD3 streets) its places are taken.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { junctions, type Streets } from './junctions';
import { RANK } from './network';
import type { Furniture } from './plateau';
import { find, footing, nearest, spot, strands, type Net, type Strand } from './strands';
import { loadCity, log, measure, work, type City, type Course, type Lv } from './streets';

/** the clear space between a crossing and its stop line, and that line's thickness (m) */
export const CLEAR = 2, STOP = 0.45;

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

/** why a mapped crossing is not painted, for the report */
export const lost: { why: string; x: number; z: number; rank: number }[] = [];
export function crossings(c: City, courses: (Course | null)[], js: Streets, net: Net) {
  const on = footing(c), zebras: Zebra[] = [], holds: Hold[] = [];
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
    for (const side of [-1, 1] as const) {
      if (side < 0 ? st.ml[i] : st.mr[i]) continue;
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
        open++;
      }
      (f.o += (side * more) / 2), (f.w += more);
    }
    // (a stub in the middle of a junction, or a side street's crossing that ran out over the big street's open side)
    if (open > 1 || f.w > 32 || (open && f.w < 5) || (rankAt(st, i) === 2 && f.w > st.l[i] + st.r[i] + 5)) return none('no kerb');
    const m = spot(st, S, f.o), level = at(st, m.x, m.z, i);
    return { st, S, x: m.x, z: m.z, dx: m.dx, dz: m.dz, w: f.w, l, level: Math.max(0, level), signal: 0, phase: 0, core: -1, blank: null, surveyed: false };
  };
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
  const mouths = new Map<Strand, { S: number; dir: 1 | -1; core: number; arm: { phase: 0 | 1; into: boolean } }[]>();
  for (const k of js.cores) for (const a of k.arms) {
    const q = courses[a.edge]!, m = net.on(a.edge, a.end ? q.e.length - q.mb : q.ma);
    if (!m || q.inner) continue;
    // (which way along the strand the junction lies)
    const dir = (a.end === 1) === !m.back ? 1 : -1;
    (mouths.get(m.st) ?? mouths.set(m.st, []).get(m.st)!).push({ S: m.S, dir, core: k.id, arm: a });
  }
  const mouthOf = (st: Strand, S: number, reach: number) => {
    let best: { S: number; dir: 1 | -1; core: number; arm: { phase: 0 | 1; into: boolean } } | null = null, d = reach + 8;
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
  for (const x of js.crossings) {
    const p = net.on(x.edge, x.s);
    if (!p) continue;
    const near = byStrand.get(p.st)?.find((o) => o.surveyed && Math.abs(o.S - p.S) < 10);
    if (near && x.signal && !near.signal) (near.signal = x.signal), (near.phase = x.phase), (near.core = x.core);
    if (near) continue;
    const z = place(p.st, p.S, 4);
    if (!z) continue;
    const mine = add(z);
    if (mine && (mine === z || (x.signal && !mine.signal))) (mine.signal = x.signal), (mine.phase = x.phase), (mine.core = x.core);
  }

  for (const z of zebras) {
    const m = mouthOf(z.st, z.S, z.signal ? 22 : 11);
    if (m) z.blank = m.S > z.S ? [z.S, m.S] : [m.S, z.S];
  }

  // ---- where vehicles halt
  const inside = (st: Strand, S: number) => S > 1.5 && S < st.s[st.n - 1] - 1.5;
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
    if (!inside(st, S)) return;
    const l = halts.get(st) ?? halts.set(st, []).get(st)!;
    // (behind a line of the same signals lies the junction itself: nobody stops in it once more)
    if (l.some((o) => o.dir === dir && Math.abs(o.S - S) < (signal && o.signal === signal ? 32 : 12))) return;
    const h: Hold = { st, S, dir, kind, signal, phase, core, zebra, x: 0, z: 0, dx: 0, dz: 1, w: 0, level: 0, painted: false, surveyed: false };
    line(h);
    l.push(h), holds.push(h);
  };
  const before = (z: Zebra, dir: 1 | -1) => z.S - dir * (z.l / 2 + CLEAR + STOP / 2);
  for (const [st, list] of mouths) for (const m of list.slice().sort((a, b) => a.dir * a.S - b.dir * b.S)) {
    const k = js.cores[m.core];
    if (!k.signal || !m.arm.into) continue;
    const z = (byStrand.get(st) ?? []).filter((o) => (m.S - o.S) * m.dir > -7 && (m.S - o.S) * m.dir < (o.signal === k.signal ? 20 : 13)).sort((a, b) => Math.abs(a.S - m.S) - Math.abs(b.S - m.S))[0] ?? null;
    const S = z ? before(z, m.dir) : m.S - m.dir * 1.4;
    // (no line inside the junction before this one)
    if (inside(st, S) && st.open[nearest(st, S)] && !list.some((o) => o.dir !== m.dir && (o.S - S) * m.dir > -0.5 && (m.S - o.S) * m.dir > 0)) halt(st, S, m.dir, 'signal', k.signal, m.arm.phase, k.id, z);
  }
  // a crossing without signals of its own just before a stop line of signals is that junction's: they stop before it
  for (const h of holds) if (!h.zebra) {
    const z = (byStrand.get(h.st) ?? []).filter((o) => !o.signal && (h.S - o.S) * h.dir > 0 && (h.S - o.S) * h.dir < 36).sort((a, b) => Math.abs(b.S - h.S) - Math.abs(a.S - h.S))[0], S = z && before(z, h.dir);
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
      let mine = h;
      if (!mine) {
        const z = (byStrand.get(st) ?? []).find((k) => (k.S - S) * dir > 0 && (k.S - S) * dir < 12) ?? null;
        halt(st, S, dir, z?.signal ? 'signal' : 'yield', z?.signal ?? 0, z?.phase ?? 0, z?.core ?? -1, z);
        mine = holds.at(-1)!;
        if (mine.st !== st || mine.S !== S) break;
      }
      const s = Math.sign(-b.uz * st.dx[i] * dir + b.ux * st.dz[i] * dir) || 1;
      (mine.S = S), (mine.x = b.x), (mine.z = b.z), (mine.dx = -b.uz * s), (mine.dz = b.ux * s), (mine.w = b.along), (mine.level = Math.max(0, at(st, b.x, b.z, i))), (mine.painted = mine.surveyed = true);
      lines++;
      break;
    }
  }
  return { zebras, holds, byStrand, halts, surveyed, lines };
}

/** Everything the steps for the network, the paint and the things along the streets begin from. */
export function streetsOf() {
  const c = loadCity(), courses = measure(c), js = junctions(c, courses), net = strands(c, courses, js), x = crossings(c, courses, js, net);
  log(`${courses.filter(Boolean).length} streets in ${net.strands.length} strands, ${js.cores.length} junctions (${js.cores.filter((k) => k.signal).length} with signals, ${js.controls.length - 1} controllers)`);
  log(`${x.zebras.length} crossings (${x.zebras.filter((z) => z.signal).length} with signals, ${x.surveyed} as surveyed), ${['signal', 'stop', 'yield'].map((k) => `${x.holds.filter((h) => h.kind === k).length} ${k}`).join(', ')} stop lines (${x.lines} as surveyed)`);
  return { c, courses, js, net, ...x };
}
