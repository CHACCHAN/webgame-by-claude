// Step 7: what is painted on the streets, by the Japanese rules (道路標識、区画線及び道路標示に関する命令; traffic keeps
// to the left): the line between the two directions, between lanes, along the edge, crossings, stop lines, 止まれ,
// arrows, speed limits. Lines run along strands (strands.ts), stop at the junctions that break them, and every point of
// them is held against the ground: what would not lie on a carriageway is not painted.
//   CITY_WORK=… CITY_SRC=… npx tsx tools/city/marks.ts → marks.ndjson
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { GLYPH, GLYPH_SIZE, type Bar, type Glyph, type Line } from '../../src/game/city/format';
import { thin } from './arcs';
import { AREA, TILE } from './area';
import { STOP, rankAt, runs, streetsOf, type Hold } from './crossings';
import { arrows, dashed } from './lanes';
import { even, find, footing, nearest, spot, stretches, without, type Strand } from './strands';
import { TX, TZ, hash, heightOn, log, tileOf, turn, work, type Lv } from './streets';

const base = streetsOf(), { c, courses, js, net, zebras, holds, byStrand, halts } = base, on = footing(c);
const tiles = new Map<number, { i: number; j: number; lines: Line[]; bars: Bar[]; glyphs: Glyph[] }>();
for (let j = 0; j < TZ; j++) for (let i = 0; i < TX; i++) if (c.zone[j * TX + i]) tiles.set(j * TX + i, { i, j, lines: [], bars: [], glyphs: [] });
const cm = (v: number, o: number) => Math.min(TILE * 100, Math.max(0, Math.round((v - o) * 100)));

// ---- lines
interface Look {
  /** 0 white, 1 yellow */
  colour: 0 | 1;
  /** m */
  width: number;
  /** m painted, m open; none = solid */
  dash?: [number, number];
}
const WHITE: Look = { colour: 0, width: 0.15 }, YELLOW: Look = { colour: 1, width: 0.15 }, LANE: Look = { colour: 0, width: 0.15, dash: [5, 5] };
const total: Record<string, number> = {};
let masked = 0, drawn = 0, given = 0;

/**
 * Where two streets run into each other at a small angle their lanes lie over one another for a while, and no junction's
 * mouth ends the lines of either: the bigger one keeps its lines there, the other's leave off where they come to its lanes.
 */
const yields = (() => {
  const beside = new Map<number, { st: Strand; k: number }[]>(), lanes = (st: Strand, i: number) => st.parts[st.part[i]].nf + st.parts[st.part[i]].nb;
  const before = (a: Strand, i: number, b: Strand, k: number) => rankAt(b, k) - rankAt(a, i) || lanes(b, k) - lanes(a, i) || b.s[b.n - 1] - a.s[a.n - 1] || a.id - b.id;
  const height = (st: Strand, i: number) => {
    const p = st.parts[st.part[i]], s = st.s[i] - p.s0;
    return heightOn(c, p.q.e, p.back ? p.q.e.length - s : s);
  };
  return (st: Strand, i: number, x: number, z: number) => {
    if (st.lv[i] === 2) return false;
    const key = st.id * 65536 + (i >> 3), at = Math.min(st.n - 1, ((i >> 3) << 3) + 4);
    let list = beside.get(key);
    if (!list) beside.set(key, (list = net.near(st.x[at], st.z[at], 30).filter((n) => n.st !== st && n.st.lv[n.i] < 2 && (!(n.st.lv[n.i] || st.lv[at]) || Math.abs(height(n.st, n.i) - height(st, at)) < 1) && lanes(n.st, n.i) > 0 && before(st, at, n.st, n.i) > 0).map((n) => ({ st: n.st, k: n.i }))));
    for (const o of list) {
      const b = o.st, off = (k: number) => (b.x[k] - x) ** 2 + (b.z[k] - z) ** 2;
      let k = o.k;
      while (k > 0 && off(k - 1) < off(k)) k--;
      while (k < b.n - 1 && off(k + 1) < off(k)) k++;
      o.k = k;
      const rx = x - b.x[k], rz = z - b.z[k], side = -rx * b.dz[k] + rz * b.dx[k];
      if (Math.abs(rx * b.dx[k] + rz * b.dz[k]) < 1.2 && side > b.lanes[k].left + 0.35 && side < b.lanes[k].right - 0.35) return true;
    }
    return false;
  };
})();

/** Paints from `a` to `b` along a strand at the offsets `off` (one per sample). `end`: the pattern ends open there. */
function paint(kind: string, st: Strand, a: number, b: number, off: ArrayLike<number>, look: Look, least: number, end = false) {
  if (b - a < least) return;
  const [i0] = find(st, a), [i1, f1] = find(st, b), p: number[] = [], who: number[] = [];
  const add = (S: number, i: number, o: number) => {
    const q = spot(st, S, o), n = p.length;
    // (on the inside of a sharp bend the points would run backwards)
    if (n >= 2 && (q.x - p[n - 2]) * q.dx + (q.z - p[n - 1]) * q.dz < 0.12) return;
    p.push(q.x, q.z), who.push(i);
  };
  const o = (S: number) => {
    const [i, f] = find(st, S), k = Math.min(st.n - 1, i + 1);
    return off[i] * (1 - f) + off[k] * f;
  };
  add(a, i0, o(a));
  for (let i = i0 + 1; i <= i1 + (f1 > 0.5 ? 0 : -1); i++) if (st.s[i] > a + 0.2 && st.s[i] < b - 0.2) add(st.s[i], i, off[i]);
  add(b, i1, o(b));
  if (p.length < 4) return;
  // the corners of the map's lines rounded
  for (let r = 0; r < 4; r++) for (let k = 2, x = p[0], z = p[1]; k < p.length - 2; k += 2) {
    const nx = (x + 2 * p[k] + p[k + 2]) / 4, nz = (z + 2 * p[k + 1] + p[k + 3]) / 4;
    (x = p[k]), (z = p[k + 1]), (p[k] = nx), (p[k + 1] = nz);
  }
  // held against the ground every half metre; runs on one level
  let run: number[] = [], level = -1, begun = 0, s = 0;
  const period = look.dash ? look.dash[0] + look.dash[1] : 0;
  const length = (() => {
    let L = 0;
    for (let k = 2; k < p.length; k += 2) L += Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]);
    return L;
  })();
  const flush = () => {
    if (run.length >= 4 && s - begun >= Math.min(least, 2)) put(kind, run, level, look, period ? (((end ? begun - length : begun) % period) + period) % period : 0);
    run = [];
  };
  for (let k = 0; k + 2 < p.length; k += 2) {
    const ax = p[k], az = p[k + 1], dx = p[k + 2] - ax, dz = p[k + 3] - az, d = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(d / 0.5)), i = who[k >> 1];
    for (let u = 0; u < n; u++) {
      const mx = ax + (dx * (u + 0.5)) / n, mz = az + (dz * (u + 0.5)) / n, other = yields(st, i, mx, mz), v = other ? -2 : on(mx, mz, st.lv[i] as Lv, st.ruled[i]);
      drawn += d / n;
      if (v !== level || v < 0) {
        flush();
        level = v;
        if (v >= 0) run.push(ax + (dx * u) / n, az + (dz * u) / n), (begun = s);
      }
      if (other) given += d / n;
      else if (v < 0) masked += d / n;
      s += d / n;
      if (v >= 0) run.push(ax + (dx * (u + 1)) / n, az + (dz * (u + 1)) / n);
    }
  }
  flush();
}
function put(kind: string, pts: number[], level: number, look: Look, phase: number) {
  const t = thin({ left: 0, right: 0, closed: false, pts: Float64Array.from(pts) }, 0.03).pts, [on, open] = look.dash ?? [0, 0], period = on + open;
  for (const piece of dashed(t, TILE, AREA.x0, AREA.z0, phase, period)) {
    const tile = tiles.get(piece.j * TX + piece.i), ox = AREA.x0 + piece.i * TILE, oz = AREA.z0 + piece.j * TILE, q: number[] = [];
    if (!tile || piece.length < 0.1) continue;
    for (let k = 0; k < piece.pts.length; k += 2) {
      const x = cm(piece.pts[k], ox), z = cm(piece.pts[k + 1], oz), n = q.length;
      if (!n || x !== q[n - 2] || z !== q[n - 1]) q.push(x, z);
    }
    if (q.length < 4) continue;
    tile.lines.push({ colour: look.colour, width: Math.round(look.width * 100), on: on * 10, off: open * 10, phase: period ? Math.round(piece.phase * 10) % (period * 10) : 0, level, pts: q });
    total[kind] = (total[kind] ?? 0) + piece.length;
  }
}

/** Tracks of the lines between the lanes of one direction: each is carried on to where it lies next, over a taper. */
function between(st: Strand, dir: 1 | -1) {
  const out: { from: number; off: number[] }[] = [];
  let live: { from: number; off: number[] }[] = [];
  for (let i = 0; i < st.n; i++) {
    const p = st.parts[st.part[i]], a = st.lanes[i], n = dir > 0 ? p.nf : p.nb, want: number[] = [];
    if (st.open[i]) for (let k = 1; k < n; k++) want.push(dir > 0 ? a.left + k * a.w : a.right - k * a.w);
    const pairs: [number, number, number][] = [];
    live.forEach((t, u) => want.forEach((o, v) => pairs.push([Math.abs(t.off[t.off.length - 1] - o), u, v])));
    pairs.sort((p, q) => p[0] - q[0]);
    const mine = new Array<number>(live.length).fill(-1), taken = new Array<boolean>(want.length).fill(false);
    for (const [d, u, v] of pairs) if (d < 1.9 && mine[u] < 0 && !taken[v]) (mine[u] = v), (taken[v] = true);
    const next: typeof live = [];
    live.forEach((t, u) => (mine[u] >= 0 ? (t.off.push(want[mine[u]]), next.push(t)) : out.push(t)));
    want.forEach((o, v) => !taken[v] && next.push({ from: i, off: [o] }));
    live = next;
  }
  return [...out, ...live];
}
const styles = new Map<string, number>();
const style = (st: Strand, what: string) => {
  // (a street keeps its look over its whole length: by its name, else by itself)
  const p = st.parts.reduce((a, b) => (b.q.e.name && b.q.e.length > a.q.e.length ? b : a), st.parts[0]), key = what + (p.q.e.name || `${st.id}`);
  let v = styles.get(key);
  if (v === undefined) styles.set(key, (v = hash(key)));
  return v;
};

for (const st of net.strands) {
  const zs = byStrand.get(st) ?? [], hs = halts.get(st) ?? [], n = st.n;
  const past = zs.flatMap((z) => (z.blank ? [z.blank] : [])), over = [...zs.map((z): [number, number] => [z.S - z.l / 2 - 0.35, z.S + z.l / 2 + 0.35]), ...past], wide = [...zs.map((z): [number, number] => [z.S - z.l / 2 - 0.8, z.S + z.l / 2 + 0.8]), ...past];
  // from the stop line to beyond its crossing
  const held = (dir: 1 | -1) => hs.filter((h) => h.dir === dir).map((h): [number, number] => {
    const far = h.zebra ? h.zebra.S + (dir * h.zebra.l) / 2 + dir * 0.8 : h.S + dir * 3;
    return dir > 0 ? [h.S - STOP / 2, far] : [far, h.S + STOP / 2];
  });
  const ahead = held(1), against = held(-1), full = (o: number) => new Float32Array(n).fill(o);
  /** the last metres before a stop line, where nobody changes lanes or overtakes any more */
  const close = (dir: 1 | -1, len: number, kinds: Hold['kind'][]) => hs.filter((h) => h.dir === dir && kinds.includes(h.kind)).map((h): [number, number] => (dir > 0 ? [h.S - len, h.S] : [h.S, h.S + len]));

  // the middle
  const two = (i: number) => {
    const p = st.parts[st.part[i]];
    return p.nf > 0 && p.nb > 0;
  };
  const mid = Float32Array.from(st.lanes, (a) => a.mid);
  let from = 0;
  for (let i = 1; i <= n; i++) {
    // (one stretch per number of lanes: the look depends on it)
    const p = st.parts[st.part[from]], q = i < n ? st.parts[st.part[i]] : null;
    if (q && q.nf + q.nb === p.nf + p.nb && two(i) === two(from) && q.q.e.level < 0 === p.q.e.level < 0) continue;
    if (two(from)) {
      const lanes = p.nf + p.nb, a = from, b = Math.min(n - 1, i), rank = rankAt(st, from);
      const spans = without(stretches(st, (k) => k >= a && k <= b && !!st.open[k]), [...wide, ...ahead, ...against]);
      const y = style(st, 'middle'), solid = p.q.e.level < 0 || y < (rank >= 4 ? 0.8 : rank === 3 ? 0.6 : 0.2);
      for (const [u, v] of spans) {
        if (lanes >= 6) for (const d of [-0.17, 0.17]) paint('middle', st, u, v, mid.map((o) => o + d), solid && y < 0.4 ? YELLOW : WHITE, 5);
        else if (lanes >= 4) paint('middle', st, u, v, mid, y < 0.4 ? { ...YELLOW, width: 0.2 } : { ...WHITE, width: 0.2 }, 5);
        else if (solid) paint('middle', st, u, v, mid, YELLOW, 5);
        else {
          const near = [...close(1, 22, ['signal', 'stop']), ...close(-1, 22, ['signal', 'stop'])];
          for (const [e, f] of without([[u, v]], near)) paint('middle', st, e, f, mid, LANE, 5, near.some((k) => Math.abs(k[0] - f) < 0.5));
          for (const k of near) if (k[1] > u && k[0] < v) paint('middle', st, Math.max(u, k[0]), Math.min(v, k[1]), mid, WHITE, 2);
        }
      }
    }
    from = i;
  }

  // between the lanes
  for (const dir of [1, -1] as const) for (const t of between(st, dir)) {
    const to = t.from + t.off.length - 1;
    if (to - t.from < 6) continue;
    const off = full(0);
    off.set(even(Float32Array.from(t.off), 6), t.from);
    const deep = st.lv[Math.floor((t.from + to) / 2)] === 2, near = close(dir, 30, ['signal']), rank = rankAt(st, t.from);
    for (const [u, v] of without([[st.s[t.from], st.s[to]]], [...wide, ...(dir > 0 ? ahead : against)])) {
      if (v - u < 6) continue;
      if (deep) {
        paint('lanes', st, u, v, off, YELLOW, 6);
        continue;
      }
      for (const [e, f] of without([[u, v]], near)) paint('lanes', st, e, f, off, LANE, 5, dir > 0 && near.some((k) => Math.abs(k[0] - f) < 0.5));
      for (const k of near) if (k[1] > u && k[0] < v) paint('lanes', st, Math.max(u, k[0]), Math.min(v, k[1]), off, rank >= 5 ? YELLOW : WHITE, 3);
    }
  }

  // along the edges
  for (const side of [-1, 1] as const) {
    const raw = side < 0 ? st.l0 : st.r0, run = side < 0 ? st.l : st.r, kerb = side < 0 ? st.kl : st.kr, walk = side < 0 ? st.pl : st.pr, meets = side < 0 ? st.ml : st.mr;
    const off = full(0), flag = new Uint8Array(n);
    const some = style(st, 'edge');
    for (let i = 0; i < n; i++) {
      const p = st.parts[st.part[i]], a = st.lanes[i], rank = rankAt(st, i), W = st.l[i] + st.r[i], k = kerb[i] ? Math.min(run[i], raw[i] + 0.1) : run[i];
      let d = 0;
      if (meets[i]) {
        // the other carriageway begins here: its line and this one make the double line between them
        (flag[i] = 2), (off[i] = side * (run[i] - 0.17));
        continue;
      }
      if (st.lv[i] === 2) d = 0.5;
      else if (rank >= 3) d = W < 5.6 ? 0 : p.nf || p.nb ? Math.max(0.4, (side < 0 ? a.left : -a.right) + k) : 0.45;
      else if (walk[i] > 0.8) d = W >= 6 ? 0.4 : 0;
      // no pavement: the strip for those on foot (路側帯)
      else d = W < 4.3 || some > (W < 5.2 ? 0.55 : 0.85) ? 0 : W < 5.2 ? 0.5 : W < 6.5 ? 0.75 : 1;
      if (d > 0 && kerb[i]) flag[i] = 1;
      off[i] = side * (k - (d || 0.4));
    }
    // (a gap of a step or two in the kerb is a drive or a flaw in the survey: the line runs on)
    for (let i = 1, gap = 0; i < n; i++) {
      if (!flag[i]) gap++;
      else {
        if (gap && gap <= 3 && i > gap) for (let k = i - gap; k < i; k++) flag[k] = flag[i];
        gap = 0;
      }
    }
    const o = even(off, 3);
    for (const v of [1, 2]) for (const [a, b] of without(stretches(st, (i) => flag[i] === v && (v === 1 || !!st.open[i])), v === 1 ? over : wide)) paint(v === 1 ? 'edges' : 'double', st, a, b, o, WHITE, v === 1 ? 2.5 : 5);
  }
}

// ---- crossings and stop lines
const bar = (zebra: boolean, x: number, z: number, dx: number, dz: number, w: number, l: number, level: number) => {
  const k = tileOf(x, z), t = tiles.get(k);
  if (!t) return false;
  t.bars.push({ zebra, x: cm(x, AREA.x0 + t.i * TILE), z: cm(z, AREA.z0 + t.j * TILE), a: turn(dx, dz), w: Math.round(w * 100), l: Math.round(l * 100), level });
  return true;
};
let nz = 0, nh = 0;
for (const z of zebras) if (bar(true, z.x, z.z, z.dx, z.dz, z.w, z.l, z.level)) nz++;
for (const h of holds) if (h.painted && bar(false, h.x, h.z, h.dx, h.dz, h.w, STOP, h.level)) nh++;

// ---- writing: only where all of it lies on the carriageway, and never one on another
const taken = new Map<Strand, { S: number; o: number; l: number }[]>(), count: Record<string, number> = {};
const NAMES = Object.entries(GLYPH) as [string, number][];
function write(g: number, st: Strand, S: number, o: number, dir: 1 | -1, free = 1.5): boolean {
  if (S < 0 || S > st.s[st.n - 1]) return false;
  const [w, l] = GLYPH_SIZE[g], p = spot(st, S, o), i = p.i;
  for (let u = -2; u <= 2; u++) for (let v = -1; v <= 1; v++) {
    const f = spot(st, S + (u * l) / 4, o + (v * w) / 2);
    if (on(f.x, f.z, st.lv[f.i] as Lv, st.ruled[f.i]) < 0 || yields(st, f.i, f.x, f.z)) return false;
  }
  for (const z of byStrand.get(st) ?? []) if (Math.abs(z.S - S) < (z.l + l) / 2 + 0.6) return false;
  for (const h of halts.get(st) ?? []) if (Math.abs(h.S - S) < l / 2 + 0.5 && (h.dir === dir || !h.painted)) return false;
  const mine = taken.get(st) ?? taken.set(st, []).get(st)!;
  if (mine.some((t) => Math.abs(t.S - S) < (t.l + l) / 2 + free && Math.abs(t.o - o) < 1.6)) return false;
  const t = tiles.get(tileOf(p.x, p.z));
  if (!t) return false;
  mine.push({ S, o, l });
  t.glyphs.push({ g, x: cm(p.x, AREA.x0 + t.i * TILE), z: cm(p.z, AREA.z0 + t.j * TILE), a: turn(p.dx * dir, p.dz * dir), level: Math.max(0, on(p.x, p.z, st.lv[i] as Lv, st.ruled[i])) });
  const name = NAMES.find((k) => k[1] === g)![0];
  count[name] = (count[name] ?? 0) + 1;
  return true;
}
/** the middles of the lanes of one direction, from the traffic's left */
const middles = (st: Strand, S: number, dir: 1 | -1): number[] => {
  const i = nearest(st, S), p = st.parts[st.part[i]], a = st.lanes[i], m = dir > 0 ? p.nf : p.nb, out: number[] = [];
  for (let k = 0; k < m; k++) out.push(dir > 0 ? a.left + (k + 0.5) * a.w : a.right - (k + 0.5) * a.w);
  if (!m && runs(st, i, dir)) out.push(p.q.e.oneway || st.l[i] + st.r[i] < 5 ? a.mid : (a.mid + (dir > 0 ? -st.l[i] : st.r[i])) / 2);
  return out;
};
const openAt = (st: Strand, S: number) => S > 0 && S < st.s[st.n - 1] && st.open[nearest(st, S)] === 1;
for (const h of holds) if (h.kind === 'stop' && !h.rail) {
  // 止まれ right before its line, under the driver's eyes
  const S = h.S - h.dir * (STOP / 2 + 0.7 + GLYPH_SIZE[GLYPH.stop][1] / 2), i = nearest(h.st, S), lat = (h.x - h.st.x[nearest(h.st, h.S)]) * -h.st.dz[i] + (h.z - h.st.z[nearest(h.st, h.S)]) * h.st.dx[i];
  if (!write(GLYPH.stop, h.st, S, lat, h.dir)) write(GLYPH.stop, h.st, S, (h.st.r[i] - h.st.l[i]) / 2, h.dir);
}
// arrows
for (const h of holds) if (h.kind === 'signal') {
  const turns = arrows(h.st, h.S - h.dir * 9, h.dir, h.core >= 0 ? js.cores[h.core] : null);
  if (turns.length) for (const back of [7.5, 33, 58]) {
    const S = h.S - h.dir * back, m = middles(h.st, S, h.dir);
    if (!openAt(h.st, S) || m.length !== turns.length) break;
    m.forEach((o, k) => turns[k] >= 0 && write(turns[k], h.st, S, o, h.dir));
  }
}
// ◇◇: a crossing without signals lies ahead
for (const h of holds) if (h.kind === 'yield' && h.zebra && rankAt(h.st, nearest(h.st, h.S)) >= 3) for (const back of [30, 50]) {
  const S = h.S - h.dir * back;
  if (openAt(h.st, S) && !(halts.get(h.st) ?? []).some((o) => o !== h && (o.S - S) * h.dir > 0 && (h.S - o.S) * h.dir > 0)) for (const o of middles(h.st, S, h.dir)) write(GLYPH.diamond, h.st, S, o, h.dir);
}
// speed limits where they are signed: after a junction and again on the way
const LIMITS: Record<string, number> = { 20: GLYPH.limit20, 30: GLYPH.limit30, 40: GLYPH.limit40, 50: GLYPH.limit50, 60: GLYPH.limit60 };
for (const st of net.strands) for (const dir of [1, -1] as const) for (const [a, b] of stretches(st, (i) => !!st.open[i] && runs(st, i, dir) && st.lv[i] !== 2)) {
  if (b - a < 60) continue;
  const rank = rankAt(st, nearest(st, (a + b) / 2));
  if (rank < 3 && hash('limit', Math.round(st.x[0]), Math.round(st.z[0]), dir) > 0.5) continue;
  for (let d = 24; d < b - a - 40; d += rank >= 3 ? 210 : 1e9) {
    const S = dir > 0 ? a + d : b - d, i = nearest(st, S), g = LIMITS[st.parts[st.part[i]].tags.maxspeed ?? ''];
    if (g !== undefined) for (const o of middles(st, S, dir)) write(g, st, S, o, dir);
  }
}
// where bicycles run along the kerb
for (const st of net.strands) for (const dir of [1, -1] as const) {
  const wants = (i: number) => {
    const p = st.parts[st.part[i]], t = p.tags, own = dir > 0 === !p.back ? (t['cycleway:left'] ?? '') : (t['cycleway:right'] ?? ''), v = `${own} ${t['cycleway:both'] ?? ''} ${t.cycleway ?? ''}`;
    return rankAt(st, i) >= 3 && /lane|shared/.test(v) && runs(st, i, dir) && (dir > 0 ? st.kl[i] : st.kr[i]) === 1 && st.lv[i] !== 2;
  };
  for (const [a, b] of stretches(st, wants)) for (let d = 8; d < b - a - 3; d += 30) {
    const S = dir > 0 ? a + d : b - d, i = nearest(st, S);
    write(GLYPH.bicycle, st, S, dir > 0 ? -st.l[i] + 0.85 : st.r[i] - 0.85, dir);
  }
}
// the small ＋ and Ｔ in the middle of a crossing of side streets
for (const k of js.cores) {
  const arms = k.arms.filter((a) => a.rank >= 2);
  if (k.signal || k.rank > 2 || k.nodes.length > 1 || (arms.length !== 3 && arms.length !== 4) || arms.some((a) => a.width > 7 || a.width < 3 || courses[a.edge]!.inner) || hash('cross', Math.round(k.x), Math.round(k.z)) > 0.5) continue;
  // two that run on into each other, and the one (or two) across them
  let best = -0.85, pair: [number, number] | null = null;
  for (let a = 0; a < arms.length; a++) for (let b = a + 1; b < arms.length; b++) {
    const d = arms[a].dx * arms[b].dx + arms[a].dz * arms[b].dz;
    if (d < best) (best = d), (pair = [a, b]);
  }
  if (!pair) continue;
  const main = arms[pair[0]], rest = arms.filter((_, i) => i !== pair![0] && i !== pair![1]);
  if (rest.some((a) => Math.abs(a.dx * main.dx + a.dz * main.dz) > 0.45)) continue;
  const g = arms.length === 3 ? GLYPH.tee : GLYPH.cross, [w] = GLYPH_SIZE[g], dx = -rest[0].dx, dz = -rest[0].dz, t = tiles.get(tileOf(k.x, k.z));
  if (!t || ![[0, 0], [w, 0], [-w, 0], [0, w], [0, -w]].every(([a, b]) => on(k.x + a / 2, k.z + b / 2, 0) === 0)) continue;
  t.glyphs.push({ g, x: cm(k.x, AREA.x0 + t.i * TILE), z: cm(k.z, AREA.z0 + t.j * TILE), a: turn(dx, dz), level: 0 });
  count[arms.length === 3 ? 'tee' : 'cross'] = (count[arms.length === 3 ? 'tee' : 'cross'] ?? 0) + 1;
}

const out = [...tiles.values()].map((t) => JSON.stringify(t));
writeFileSync(path.join(work, 'marks.ndjson'), out.join('\n') + '\n');
const pts = [...tiles.values()].reduce((s, t) => s + t.lines.reduce((u, l) => u + l.pts.length / 2, 0), 0), most = Math.max(...[...tiles.values()].map((t) => t.lines.length));
log(`${out.length} tiles: ${[...tiles.values()].reduce((s, t) => s + t.lines.length, 0)} lines (at most ${most} in one tile, ${pts} points): ${Object.entries(total).map(([k, v]) => `${k} ${(v / 1000).toFixed(1)} km`).join(', ')}; not painted for want of a carriageway ${((100 * masked) / drawn).toFixed(2)} %, ${given.toFixed(0)} m left to a bigger street's lanes`);
log(`${nz} crossings, ${nh} stop lines; ${Object.entries(count).map(([k, v]) => `${k} ${v}`).join(', ')}`);
