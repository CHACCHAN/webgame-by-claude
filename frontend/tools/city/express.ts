// The expressway as a road: where the lanes lie on each of its carriageways and ramps, and what is painted there by the
// order on signs and markings (道路標識、区画線及び道路標示に関する命令): the edges, the lanes, the broad dashes along the
// lane that leaves or joins, the hatched wedge between two ways that part. `floors.ts` asks for it when its floors are laid.
import type { Line } from '../../src/game/city/format';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { thin } from './arcs';
import { AREA, TILE } from './area';
import { windowOf, type Files } from './cover';
import type { Group, Stock, TileFloors } from './floors';
import { dashed } from './lanes';
import { TUBES, samples, type Edge } from './network';
import { SPAN, Strips, along, smoothed, type Laid, type Place } from './spans';

/** one way of the expressway between two junctions, with its lanes */
export interface Band {
  n: number;
  e: Edge;
  /** its strip, −1 on the ground */
  strip: number;
  at: Place[];
  /** its height (m) */
  y: number[];
  /** how far its own half of the deck or the ground reaches to either side of its line (m), and the whole of it */
  l: number[];
  r: number[];
  L: number[];
  R: number[];
  lanes: number;
  /** the lanes' middle, to the right of the line (m), and how wide one of them is */
  c: number[];
  w: number[];
  /** the row of ways that run on into each other it is part of, and how far along that it begins (m) */
  row: number;
  s0: number;
  step: number;
}
/** a lane's width as the expressway was built with (m); what is left beside the lanes at least */
const LANE = 3.25, BESIDE = 0.45;
/** two ways nearer to each other in height than this lie on one surface (m) */
const ONE = 0.9;
const WIDE = 14;

export const lengthTo = (b: Band) => b.step * (b.at.length - 1);
const mix = (v: number[], k: number) => {
  const i = Math.min(v.length - 1, Math.max(0, Math.floor(k))), j = Math.min(v.length - 1, i + 1);
  return v[i] + (v[j] - v[i]) * Math.min(1, Math.max(0, k - i));
};
/** a place on a band, `s` metres along it and `o` to the right of its line */
export function on(b: Band, s: number, o = 0) {
  const k = Math.min(b.at.length - 1, Math.max(0, s / b.step)), i = Math.min(b.at.length - 2, Math.floor(k)), t = k - i, p = b.at[i], q = b.at[i + 1], [ax, az] = along(b.at, i), [bx, bz] = along(b.at, i + 1);
  let dx = ax + (bx - ax) * t, dz = az + (bz - az) * t;
  const n = Math.hypot(dx, dz) || 1, past = s < 0 ? s : Math.max(0, s - b.step * (b.at.length - 1));
  (dx /= n), (dz /= n);
  return { x: p.x + (q.x - p.x) * t + dx * past - dz * o, z: p.z + (q.z - p.z) * t + dz * past + dx * o, dx, dz, y: mix(b.y, k), c: mix(b.c, k), w: mix(b.w, k) };
}
/** what outranks what where two ways share a place: the main line its ramps, the broader way the narrower */
const over = (a: Band, b: Band) => (a.e.link !== b.e.link ? !a.e.link : a.lanes !== b.lanes ? a.lanes > b.lanes : a.n < b.n);

export function bandsOf(stock: Stock, files: Files, near: (x: number, z: number) => boolean): { bands: Band[]; find: Strips } {
  const { edges, strips, y } = stock, of = new Map<number, number>(), bands: Band[] = [];
  const lattice = new Int16Array(new Uint8Array(readFileSync(path.join(stock.work, 'height.bin'))).buffer), gx = (AREA.x1 - AREA.x0) / 2 + 1;
  const ground = (x: number, z: number) => {
    const u = (x - AREA.x0) / 2, v = (z - AREA.z0) / 2, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * gx + i;
    return ((lattice[k] * (1 - a) + lattice[k + 1] * a) * (1 - b) + (lattice[k + gx] * (1 - a) + lattice[k + gx + 1] * a) * b) / 100;
  };
  strips.forEach(({ s }, n) => (s.t === SPAN.viaduct || s.t === SPAN.tube) && s.edge >= 0 && of.set(s.edge, n));
  for (const e of edges) {
    if (e.cls !== 'motorway') continue;
    const strip = of.get(e.id) ?? -1;
    if (strip < 0 && (e.level !== 0 || TUBES.has(e.way))) continue;
    const at = samples(e.line, 4);
    if (!at.some((p) => near(p.x, p.z))) continue;
    const s = strip < 0 ? null : strips[strip].s, h = s ? s.Y : at.map((_, k) => y[e.id][Math.min(k, y[e.id].length - 1)] / 100), [L, R] = s ? [s.L, s.R] : road(at, files, ground);
    bands.push({ n: bands.length, e, strip, at, y: h, l: [...L], r: [...R], L, R, lanes: Math.max(1, e.fwd), c: [], w: [], row: -1, s0: 0, step: at.length > 1 ? at[1].s : 4 });
  }
  const find = new Strips(bands.map((b): Laid => ({ t: SPAN.viaduct, edge: b.e.id, level: b.e.level, a: 0, b: 0, y: [], l: [], r: [], at: b.at, Y: b.y, L: b.at.map(() => WIDE), R: b.at.map(() => WIDE) })), 0);
  // ---- each its own half: up to the middle between it and one that runs the other way
  for (const b of bands) b.at.forEach((p, k) => {
    const [dx, dz] = along(b.at, k);
    for (const h of find.at(p.x, p.z)) {
      const o = bands[h.n];
      if (o === b || Math.abs(h.y - b.y[k]) > ONE) continue;
      const [ex, ez] = along(o.at, Math.min(o.at.length - 1, Math.round(h.k))), q = on(o, h.k * o.step), side = (q.x - p.x) * -dz + (q.z - p.z) * dx;
      if (dx * ex + dz * ez > -0.5 || Math.abs(side) < 3) continue;
      if (side > 0) b.r[k] = Math.min(b.r[k], side / 2);
      else b.l[k] = Math.min(b.l[k], -side / 2);
    }
  });
  rows(bands);
  // ---- the lanes in it: in its middle where it is as wide as such a road is, carried on where it opens
  const row = new Map<number, Band[]>();
  for (const b of bands) (row.get(b.row) ?? row.set(b.row, []).get(b.row)!).push(b);
  for (const list of row.values()) {
    list.sort((a, b) => a.s0 - b.s0);
    const c: number[] = [], w: number[] = [];
    for (const b of list) b.at.forEach((_, k) => {
      const room = b.l[k] + b.r[k], most = b.lanes > 1 ? LANE : 3.5, need = b.lanes * most + 2 * BESIDE;
      c.push(room > need + 2.6 ? NaN : Math.max(-1, Math.min(1, (b.r[k] - b.l[k]) / 2)));
      w.push(room > need + 2.6 ? NaN : Math.max(2.75, Math.min(most, (room - 2 * BESIDE) / b.lanes)));
    });
    const C = smoothed(c, 4) ?? c.map(() => 0), W = smoothed(w, 4) ?? w.map(() => (list[0].lanes > 1 ? LANE : 3.5));
    let o = 0;
    for (const b of list) (b.c = C.slice(o, o + b.at.length)), (b.w = W.slice(o, o + b.at.length)), (o += b.at.length);
  }
  beside(bands, find);
  return { bands, find };
}

/** how far the carriageway reaches to either side of a way on the ground (m), and no bank begins */
function road(at: Place[], files: Files, ground: (x: number, z: number) => number): [number[], number[]] {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const p of at) (x0 = Math.min(x0, p.x)), (z0 = Math.min(z0, p.z)), (x1 = Math.max(x1, p.x)), (z1 = Math.max(z1, p.z));
  const v = windowOf(x0, z0, x1, z1, 12), kinds = files.read('surface.bin', v), is = (x: number, z: number) => {
    const i = Math.floor((x - AREA.x0) * 2) - v.i0, j = Math.floor((z - AREA.z0) * 2) - v.j0;
    return i >= 0 && j >= 0 && i < v.w && j < v.h && kinds[j * v.w + i] === 0;
  };
  const side = (s: 1 | -1) => at.map((p, k) => {
    const [dx, dz] = along(at, k), y = ground(p.x, p.z);
    for (let o = 0.5; o < 9; o += 0.25) {
      const x = p.x - dz * o * s, z = p.z + dx * o * s;
      if (!is(x, z) && !is(x - dz * 0.5 * s, z + dx * 0.5 * s)) return Math.max(1.5, o - 0.25);
      if (Math.abs(ground(x, z) - y) > 0.3 + 0.08 * o) return Math.max(1.5, o - 0.75);
    }
    return 9;
  });
  return [side(-1), side(1)];
}

/** Puts the ways in rows: each runs on into the one that goes most nearly straight on, main line into main line, ramp into ramp. */
function rows(bands: Band[]) {
  const next = new Map<Band, Band>(), prev = new Map<Band, Band>(), pairs: [number, Band, Band][] = [], from = new Map<number, Band[]>();
  for (const b of bands) (from.get(b.e.a) ?? from.set(b.e.a, []).get(b.e.a)!).push(b);
  for (const a of bands) for (const b of from.get(a.e.b) ?? []) {
    const [ax, az] = along(a.at, a.at.length - 1), [bx, bz] = along(b.at, 0), d = ax * bx + az * bz;
    if (a.e.link === b.e.link && d > 0.8) pairs.push([d, a, b]);
  }
  for (const [, a, b] of pairs.sort((p, q) => q[0] - p[0] || p[1].n - q[1].n)) if (!next.has(a) && !prev.has(b)) next.set(a, b), prev.set(b, a);
  let row = 0;
  for (const first of [...bands.filter((b) => !prev.has(b)), ...bands]) {
    if (first.row >= 0) continue;
    let s = 0;
    for (let b: Band | undefined = first; b && b.row < 0; b = next.get(b)) (b.row = row), (b.s0 = s), (s += lengthTo(b));
    row++;
  }
}

/** Where a ramp leaves or joins its lane runs beside the others as long as the deck is wide enough for it: its line on the map goes slantwise through them. */
function beside(bands: Band[], find: Strips) {
  for (const b of bands) {
    if (!b.e.link) continue;
    const n = b.at.length, shift = new Float64Array(n);
    for (const end of [0, 1] as const) {
      const q = b.at[end ? n - 1 : 0], main = find.at(q.x, q.z).map((h) => bands[h.n]).find((o) => o !== b && over(o, b) && (o.e.b === (end ? b.e.b : b.e.a) || o.e.a === (end ? b.e.b : b.e.a)));
      if (!main) continue;
      // (to which side it goes: as it lies where it has left the main line)
      let side = 0;
      const list: { k: number; d: number; most: number; half: number }[] = [];
      for (let m = 0; m < n; m++) {
        const k = end ? n - 1 - m : m, p = b.at[k], h = find.at(p.x, p.z).filter((o) => bands[o.n] !== b && over(bands[o.n], b) && bands[o.n].row === main.row && Math.abs(o.y - b.y[k]) < ONE).sort((x, y) => Math.abs(x.off) - Math.abs(y.off))[0];
        if (!h) break;
        const o = bands[h.n], g = on(o, h.k * o.step), d = h.off - g.c, half = (o.lanes * g.w) / 2;
        if (Math.abs(d) > 0.6) side = Math.sign(d);
        const own = (b.lanes * b.w[k]) / 2;
        if (Math.abs(d) >= half + own) break;
        list.push({ k, d, half: half + own, most: 0 });
        const room = (v: number) => (v > 0 ? mix(o.R, h.k) - g.c : mix(o.L, h.k) + g.c) - own - BESIDE;
        list[list.length - 1].most = room(side || 1) + (side ? 0 : 1000 * room(-1));
      }
      if (!side) continue;
      for (const [m, { k, d, half }] of list.entries()) {
        const p = b.at[k], h = find.at(p.x, p.z).filter((o) => bands[o.n].row === main.row).sort((x, y) => Math.abs(x.off) - Math.abs(y.off))[0], o = bands[h.n], g = on(o, h.k * o.step), own = (b.lanes * b.w[k]) / 2;
        const room = (side > 0 ? mix(o.R, h.k) - g.c : mix(o.L, h.k) + g.c) - own - BESIDE, want = Math.max(d * side, Math.min(half, room)), t = Math.min(1, (m * b.step) / 28), way = along(o.at, Math.min(o.at.length - 1, Math.round(h.k))), mine = along(b.at, k);
        shift[k] += (want - d * side) * side * (t * t * (3 - 2 * t)) * Math.sign(way[0] * mine[0] + way[1] * mine[1]);
      }
    }
    if (shift.some((v) => v)) b.c = b.c.map((c, k) => c + shift[k]);
  }
}

/** m painted, m open */
const DASH = [6, 9], BROAD = [3, 3];
interface Look { colour: 0 | 1; width: number; dash?: number[] }
/** the hatched wedge ends where it is so wide or so long (m): there stands its nose */
const WEDGE = { wide: 3.6, long: 34 };
const EDGE: Look = { colour: 0, width: 0.2 }, LANES: Look = { colour: 0, width: 0.15, dash: DASH }, KEEP: Look = { colour: 1, width: 0.15 }, APART: Look = { colour: 0, width: 0.45, dash: BROAD }, STRIPE: Look = { colour: 0, width: 0.45 };

/** … and gives the places where a ramp parts from the main line for good: there stand the drums, against the traffic (dx, dz) */
export function paintExpressway(stock: Stock, groups: Group[], { bands, find }: { bands: Band[]; find: Strips }, tile: (i: number, j: number) => TileFloors, log: (s: string) => void) {
  const noses: { x: number; z: number; dx: number; dz: number; floor: number }[] = [];
  const total: Record<string, number> = {}, TX = (AREA.x1 - AREA.x0) / TILE;
  /** on which floor a band lies, by its metres: [from, to, the floor or 0 = the ground] */
  const floors = (b: Band): [number, number, number][] => {
    if (b.strip < 0) return [[0, lengthTo(b), 0]];
    return groups.flatMap((g) => g.runs.filter((r) => r.strip === b.strip).map((r): [number, number, number] => [r.from * b.step, r.to * b.step, g.id])).sort((p, q) => p[0] - q[0]);
  };
  const put = (kind: string, pts: number[], look: Look, phase: number, floor: number, under: boolean) => {
    const t = thin({ left: 0, right: 0, closed: false, pts: Float64Array.from(pts) }, 0.02).pts, [a, b] = look.dash ?? [0, 0], period = a + b;
    if (t.length < 4) return;
    for (const p of dashed(t, TILE, AREA.x0, AREA.z0, phase, period)) {
      if (p.i < 0 || p.j < 0 || p.i >= TX || !stock.zone[p.j * TX + p.i] || p.length < 0.1) continue;
      const ox = AREA.x0 + p.i * TILE, oz = AREA.z0 + p.j * TILE, cm = (v: number) => Math.min(TILE * 100, Math.max(0, Math.round(v * 100))), q: number[] = [];
      for (let k = 0; k < p.pts.length; k += 2) {
        const x = cm(p.pts[k] - ox), z = cm(p.pts[k + 1] - oz), n = q.length;
        if (!n || x !== q[n - 2] || z !== q[n - 1]) q.push(x, z);
      }
      if (q.length < 4) continue;
      const l: Line = { colour: look.colour, width: Math.round(look.width * 100), on: a * 10, off: b * 10, phase: period ? Math.round(p.phase * 10) % (period * 10) : 0, level: floor ? (under ? 2 : 1) : 0, pts: q }, to = tile(p.i, p.j);
      if (!floor) to.lines.push(l);
      else {
        const f = to.floors.find((o) => o.id === floor);
        if (!f) continue;
        f.lines.push(l);
      }
      total[kind] = (total[kind] ?? 0) + p.length;
    }
  };
  /** what else lies there: the lanes of another way it is in, how deep, and how far those reach beyond it */
  const inside = (b: Band, x: number, z: number, y: number) => {
    let who: Band | null = null, deep = 0.12, past = 0;
    for (const h of find.at(x, z)) {
      const o = bands[h.n];
      if (o === b || (o.row === b.row && !o.e.link) || Math.abs(h.y - y) > ONE) continue;
      const g = on(o, h.k * o.step), half = (o.lanes * g.w) / 2, q = half - Math.abs(h.off - g.c);
      if (q > deep) (who = o), (deep = q), (past = half * 2 - q);
    }
    return { who, deep, past };
  };
  const row = new Map<number, Band[]>();
  for (const b of bands) (row.get(b.row) ?? row.set(b.row, []).get(b.row)!).push(b);
  for (const list of row.values()) {
    list.sort((a, b) => a.s0 - b.s0);
    const whole = list[list.length - 1].s0 + lengthTo(list[list.length - 1]), M = Math.max(2, Math.round(whole)), of = (S: number) => list.filter((b) => b.s0 <= S + 1e-6).at(-1) ?? list[0];
    // ---- the row metre by metre
    const at = Array.from({ length: M + 1 }, (_, m) => {
      const S = (whole * m) / M, b = of(S);
      return { S, b, ...on(b, S - b.s0) };
    });
    // where it bends so tightly that nobody may change the lane (and in its tunnels): the line between the lanes is yellow
    const tight = at.map((_, m) => {
      const p = at[Math.max(0, m - 12)], q = at[Math.min(M, m + 12)], turn = Math.acos(Math.min(1, p.dx * q.dx + p.dz * q.dz));
      return turn / (q.S - p.S) > 1 / 190 || at[m].b.e.level < 0;
    });
    const keep = tight.map((_, m) => tight.slice(Math.max(0, m - 15), m + 16).some((v) => v));
    // ---- the floors it runs over, joined where one goes on
    const ways: { a: number; b: number; floor: number; under: boolean }[] = [];
    for (const b of list) for (const [p, q, floor] of floors(b)) {
      const last = ways[ways.length - 1];
      if (last && last.floor === floor && b.s0 + p - last.b < 0.5) last.b = b.s0 + q;
      else ways.push({ a: b.s0 + p, b: b.s0 + q, floor, under: b.e.level < 0 });
    }
    const lay = (kind: string, off: (m: number) => number, look: (m: number) => Look | null) => {
      const what = at.map((_, m) => look(m));
      for (let m = 0; m <= M; ) {
        const l = what[m];
        let e = m;
        while (e < M && what[e + 1] === l) e++;
        if (l && e - m >= (l.dash ? 6 : 2)) for (const w of ways) {
          const a = Math.max(m, Math.round((w.a / whole) * M) - 2), b = Math.min(e, Math.round((w.b / whole) * M) + 2), pts: number[] = [];
          for (let k = a; k <= b; k++) {
            const p = at[k], o = off(k), x = p.x - p.dz * o, z = p.z + p.dx * o, n = pts.length;
            if (n && (x - pts[n - 2]) * p.dx + (z - pts[n - 1]) * p.dz < 0.1) continue;
            pts.push(x, z);
          }
          if (pts.length >= 4) put(kind, pts, l, l.dash ? at[a].S % (l.dash[0] + l.dash[1]) : 0, w.floor, w.under);
        }
        m = e + 1;
      }
    };
    for (const side of [-1, 1]) {
      const off = (m: number) => at[m].c + (side * at[m].b.lanes * at[m].w) / 2;
      lay('edges', off, (m) => {
        const p = at[m], o = off(m), { who, past } = inside(p.b, p.x - p.dz * o, p.z + p.dx * o, p.y);
        return !who ? EDGE : over(p.b, who) ? (past > 1 ? APART : EDGE) : null;
      });
    }
    const most = Math.max(...list.map((b) => b.lanes));
    for (let i = 1; i < most; i++) lay('lanes', (m) => at[m].c + (i - at[m].b.lanes / 2) * at[m].w, (m) => {
      const p = at[m], o = p.c + (i - p.b.lanes / 2) * p.w;
      if (i >= p.b.lanes) return null;
      const { who } = inside(p.b, p.x - p.dz * o, p.z + p.dx * o, p.y);
      return who && !over(p.b, who) ? null : keep[m] ? KEEP : LANES;
    });
    // ---- the wedge between it and the one it leaves or joins: stripes from edge to edge until its nose
    if (!list[0].e.link) continue;
    for (const dir of [1, -1]) {
      let begun = -1, tip: (typeof noses)[number] | null = null;
      for (let k = 0; k <= M; k++) {
        const m = dir > 0 ? k : M - k, p = at[m], h = find.at(p.x, p.z).filter((o) => bands[o.n].row !== p.b.row && over(bands[o.n], p.b) && Math.abs(o.y - p.y) < ONE).sort((x, y) => Math.abs(x.off) - Math.abs(y.off))[0];
        if (!h) break;
        const o = bands[h.n], g = on(o, h.k * o.step), side = Math.sign(h.off - g.c), way = Math.sign(p.dx * g.dx + p.dz * g.dz), edge = p.c - side * way * (p.b.lanes * p.w) / 2, x = p.x - p.dz * edge, z = p.z + p.dx * edge;
        const q = find.at(x, z).find((f) => f.n === h.n), gap = q ? (q.off - g.c) * side - (o.lanes * g.w) / 2 : Infinity;
        if (gap > WEDGE.wide || (begun >= 0 && Math.abs(m - begun) > WEDGE.long)) break;
        if (gap < 0.4) continue;
        if (begun < 0) begun = m;
        if (m % 2) continue;
        // (from the ramp's edge back to the main line's, as far as it is wide)
        const f = on(o, q!.k * o.step - way * dir * gap), a = f.c + (side * o.lanes * f.w) / 2, to = new Set([...floorAt(ways, p.S), ...floorAt(floors(o).map(([a, b, floor]) => ({ a, b, floor })), q!.k * o.step)]);
        // (its square ends stay inside the two lines)
        const x0 = f.x - f.dz * a, z0 = f.z + f.dx * a, long = Math.hypot(x - x0, z - z0) || 1, u = Math.min(0.3, 0.16 / long);
        for (const floor of to) put('wedges', [x0 + (x - x0) * u, z0 + (z - z0) * u, x - (x - x0) * u, z - (z - z0) * u], STRIPE, 0, floor, p.b.e.level < 0);
        if (gap > 2.2) tip = { x: (f.x - f.dz * a + x) / 2, z: (f.z + f.dx * a + z) / 2, dx: p.dx, dz: p.dz, floor: [...to][0] };
      }
      // (a ramp that leaves, not one that joins)
      if (dir > 0 && tip) noses.push(tip);
    }
  }
  log(`the expressway: ${row.size} rows of ${bands.length} ways; painted ${Object.entries(total).map(([k, v]) => `${k} ${(v / 1000).toFixed(1)} km`).join(', ')}`);
  return noses;
}
const floorAt = (ways: { a: number; b: number; floor: number }[], S: number) => ways.filter((w) => w.a - 1 <= S && w.b + 1 >= S).map((w) => w.floor);
