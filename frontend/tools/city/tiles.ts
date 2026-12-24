// Step 5: the ground as it goes into the pack: per 128 m tile the borders between its kinds of ground, each once, cut
// at the tile's sides so that neighbours meet; and the openings the underpasses need, the tunnels' mouths and what a
// ramp or an abutment stands on. (What lies in them and over them: `floors.ts`.)
//   CITY_WORK=… npx tsx tools/city/tiles.ts → tiles.ndjson   (runs itself in parallel shards)
import { spawn } from 'node:child_process';
import { closeSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { despeckle, tidy, trace } from './arcs';
import { AREA, TILE } from './area';
import { Joints, jointsOf, jointsUnder, pieces, steps, type Piece } from './cliffs';
import { Files, boxOf, cover } from './cover';
import { Ends, GX, GZ, Owners, Sides, WALL, capOf, readLows } from './land';
import { RANK, samples, type Edge, type Rail } from './network';
import { plots, plotOf, PLOT, type Plot } from './parcels';
import { Pit } from './pit';
import type { RawBuilding } from './plateau';
import { Grid } from './raster';
import { Lines, Strips, groundNodes, mouths, readSpans } from './spans';
import { mouthsOf, portals } from './tunnels';
import { openings, type Underpass } from './under';
import { untangle } from './untangle';
import type { Border } from '../../src/game/city/format';

const work = process.env.CITY_WORK ?? '.';
const t0 = performance.now(), log = (s: string) => console.log(((performance.now() - t0) / 1000).toFixed(1).padStart(6), s);
const CELL = 0.5, nx = (AREA.x1 - AREA.x0) / CELL, nz = (AREA.z1 - AREA.z0) / CELL;
const TX = (AREA.x1 - AREA.x0) / TILE, TZ = (AREA.z1 - AREA.z0) / TILE;
/** how far beyond the ward's border the city is built in full (m) */
const BEYOND = 330;
/** m of a street along the edge of these tiles from which on the tile beside it is built too */
const ALONG = 25;
export const LOT = 3, VOID = 10, PLAZA = 11;
/** what a bank in an open yard is: planted (`yards.ts`) */
const GREEN = 4;

export interface TileGround {
  i: number;
  j: number;
  /** the kind in the tile's middle (what an empty tile is made of) */
  mid: number;
  /** in centimetres from the tile's corner; heights over the sea */
  arcs: Border[];
}

/**
 * Of borders given in two versions, the coarse one wherever it meets no other border: a strip narrower than what the
 * thinning moves would else be crossed by its own far side. Returns the versions taken.
 */
export function apart(coarse: number[][], fine: number[][]): { lines: number[][]; kept: number } {
  const lines = coarse.map((l, k) => (l === fine[k] ? l : l.slice()));
  let kept = 0;
  for (let round = 0; round < 6; round++) {
    // (every segment by the squares of 4 m its box touches)
    const by = new Map<number, number[]>(), segs: number[] = [], S = 4;
    lines.forEach((l, a) => {
      for (let q = 0; q + 3 < l.length; q += 2) {
        const n = segs.length;
        segs.push(l[q], l[q + 1], l[q + 2], l[q + 3], a, q >> 1);
        for (let i = Math.floor(Math.min(l[q], l[q + 2]) / S); i <= Math.floor(Math.max(l[q], l[q + 2]) / S); i++) for (let j = Math.floor(Math.min(l[q + 1], l[q + 3]) / S); j <= Math.floor(Math.max(l[q + 1], l[q + 3]) / S); j++) {
          const k = (i + 5000) * 16384 + j + 5000;
          (by.get(k) ?? by.set(k, []).get(k)!).push(n);
        }
      }
    });
    const bad = new Set<number>(), side = (ax: number, az: number, bx: number, bz: number, x: number, z: number) => (bx - ax) * (z - az) - (bz - az) * (x - ax);
    for (const cell of by.values()) for (let u = 0; u < cell.length; u++) for (let v = u + 1; v < cell.length; v++) {
      const p = cell[u], q = cell[v], a = segs[p + 4], b = segs[q + 4];
      const ca = lines[a] !== fine[a], cb = lines[b] !== fine[b];
      if ((!ca && !cb) || (a === b && Math.abs(segs[p + 5] - segs[q + 5]) < 2)) continue;
      const [ax, az, bx, bz] = segs.slice(p, p + 4), [cx, cz, dx, dz] = segs.slice(q, q + 4);
      // (borders that end at one place touch there; anything past it is a crossing)
      const e = 1e-6, s1 = side(ax, az, bx, bz, cx, cz), s2 = side(ax, az, bx, bz, dx, dz), s3 = side(cx, cz, dx, dz, ax, az), s4 = side(cx, cz, dx, dz, bx, bz);
      if (!(((s1 > e && s2 < -e) || (s1 < -e && s2 > e)) && ((s3 > e && s4 < -e) || (s3 < -e && s4 > e)))) continue;
      if (ca) bad.add(a);
      if (cb) bad.add(b);
    }
    if (!bad.size) break;
    for (const a of bad) (lines[a] = fine[a]), kept++;
  }
  return { lines, kept };
}

/** what is built in full besides (m: x0, z0, x1, z1) */
const WHOLE = [[-1280, 2048, -768, 2304]];
/** the tiles that are built in full */
export function zone(): Uint8Array {
  const W = (AREA.x1 - AREA.x0) / 8, ward = readFileSync(path.join(work, 'ward.bin')), on = new Uint8Array(TX * TZ);
  const r = Math.ceil(BEYOND / 8), H = (AREA.z1 - AREA.z0) / 8;
  // (a square ring round the ward's cells is near enough: tiles are squares too)
  const row = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0, last = -1e9; i < W; i++) {
    if (ward[j * W + i] >= 128) last = i;
    if (i - last <= r) row[j * W + i] = 1;
  }
  for (let j = 0; j < H; j++) for (let i = W - 1, last = 1e9; i >= 0; i--) {
    if (ward[j * W + i] >= 128) last = i;
    if (last - i <= r) row[j * W + i] = 1;
  }
  const n = TILE / 8;
  // (the expressway 4号 leaves the zone at 初台 and comes back: it is built whole)
  for (const [x0, z0, x1, z1] of WHOLE) for (let j = (z0 - AREA.z0) / TILE; j < (z1 - AREA.z0) / TILE; j++) for (let i = (x0 - AREA.x0) / TILE; i < (x1 - AREA.x0) / TILE; i++) on[j * TX + i] = 1;
  for (let i = 0; i < W; i++) {
    let last = -1e9;
    const mark = (j: number) => (on[Math.floor(j / n) * TX + Math.floor(i / n)] = 1);
    for (let j = 0; j < H; j++) (row[j * W + i] ? (last = j) : 0), j - last <= r && mark(j);
    last = 1e9;
    for (let j = H - 1; j >= 0; j--) (row[j * W + i] ? (last = j) : 0), last - j <= r && mark(j);
  }
  // (a street along the edge is there with both its sides)
  const beside = new Uint16Array(TX * TZ);
  for (const e of (JSON.parse(readFileSync(path.join(work, 'network.json'), 'utf8')) as { edges: Edge[] }).edges) {
    if (RANK[e.cls] < RANK.street || e.level) continue;
    const half = Math.max(5, (e.fwd + e.back) * 1.7 + 3);
    for (const p of samples(e.line, 1)) {
      const x = p.x - AREA.x0, z = p.z - AREA.z0, i = Math.floor(x / TILE), j = Math.floor(z / TILE), u = x - i * TILE, v = z - j * TILE;
      if (i < 0 || j < 0 || i >= TX || j >= TZ) continue;
      for (const [a, b, d, way] of [[-1, 0, u, p.dz], [1, 0, TILE - u, p.dz], [0, -1, v, p.dx], [0, 1, TILE - v, p.dx]]) {
        const k = j * TX + i, q = (j + b) * TX + i + a;
        if (d > half || Math.abs(way) < 0.8 || i + a < 0 || j + b < 0 || i + a >= TX || j + b >= TZ || on[k] === on[q]) continue;
        beside[on[k] ? q : k]++;
      }
    }
  }
  beside.forEach((m, k) => m > ALONG && (on[k] = 1));
  return on;
}

const BLOCK = 1024, MARGIN = 48;
const blocks = () => {
  const on = zone(), out: [number, number][] = [], n = BLOCK / TILE;
  for (let b = 0; b < TZ / n; b++) for (let a = 0; a < TX / n; a++) {
    let any = false;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) any ||= !!on[(b * n + j) * TX + a * n + i];
    if (any) out.push([a, b]);
  }
  return out;
};

interface Profiles { decks: number[]; ramps: number[]; y: number[][]; half: [number, number][]; rails: (Rail & { y: number[] })[] }
const read = () => ({ edges: (JSON.parse(readFileSync(path.join(work, 'network.json'), 'utf8')) as { edges: Edge[] }).edges, prof: JSON.parse(readFileSync(path.join(work, 'profiles.json'), 'utf8')) as Profiles });

function shard(k: number, n: number) {
  const on = zone(), mine = blocks().filter((_, i) => i % n === k), [file, shares, alls] = ['surface.bin', 'share.bin', 'all.bin'].map((f) => openSync(path.join(work, f), 'r'));
  const { edges, prof } = read(), spans = readSpans(work, edges, prof.rails), lows = readLows(), files = new Files(work);
  const under = JSON.parse(readFileSync(path.join(work, 'under.json'), 'utf8')) as Underpass[], bridges = jointsOf(spans, groundNodes(edges, prof.rails, spans)), meets = [...bridges, ...jointsUnder(under)], joints = new Joints(meets);
  // (a tunnel's mouth: the ground over it leaves off as deep as its portal is)
  const voids = [...under.flatMap((u) => openings(u)), ...portals(mouthsOf(spans, under))];
  const banks = readFileSync(path.join(work, 'banks.bin')), falls = (i: number, j: number) => {
    const u = (i + 0.5) / 4, v = (j + 0.5) / 4, a = Math.min(GX - 2, Math.floor(u)), b = Math.min(GZ - 2, Math.floor(v)), k = b * GX + a, s = u - a, t = v - b;
    return (banks[k] * (1 - s) + banks[k + 1] * s) * (1 - t) + (banks[k + GX] * (1 - s) + banks[k + GX + 1] * s) * t > 127;
  };
  const tops = new Uint32Array(new Uint8Array(readFileSync(path.join(work, 'walls.bin'))).buffer);
  let view: { g: Uint8Array; i0: number; j0: number; w: number; h: number } | null = null;
  const sides = new Sides((x, z) => {
    const { g, i0, j0, w, h } = view!, i = Math.floor((x - AREA.x0) / CELL) - i0, j = Math.floor((z - AREA.z0) / CELL) - j0;
    return i < 0 || j < 0 || i >= w || j >= h ? LOT : g[j * w + i];
  }, new Owners(edges, prof.y, prof.ramps, prof.rails, new Lines([...spans, ...mouths(edges)]), new Joints(bridges), Pit.read()), new Ends(meets, spans, edges, prof.y, prof.rails, under), capOf(new Strips(spans), lows));
  // the buildings of these blocks (a line's first corner says whether it is worth reading)
  const boxes = mine.map(([a, b]) => [AREA.x0 + a * BLOCK - 200, AREA.z0 + b * BLOCK - 200]), houses: Plot[] = [];
  for (const line of readFileSync(path.join(work, 'buildings.ndjson'), 'utf8').split('\n')) {
    const m = /"ring":\[(-?[\d.]+),(-?[\d.]+)/.exec(line);
    if (m && boxes.some(([x, z]) => +m[1] > x && +m[1] < x + BLOCK + 400 && +m[2] > z && +m[2] < z + BLOCK + 400)) houses.push(plotOf(JSON.parse(line) as RawBuilding));
  }
  const out: string[] = [];
  let narrow = 0, knots = 0;
  for (const [a, b] of mine) {
    const i0 = Math.max(0, (a * BLOCK - MARGIN) / CELL), i1 = Math.min(nx, ((a + 1) * BLOCK + MARGIN) / CELL), j0 = Math.max(0, (b * BLOCK - MARGIN) / CELL), j1 = Math.min(nz, ((b + 1) * BLOCK + MARGIN) / CELL);
    const w = i1 - i0, h = j1 - j0;
    const window = (f: number) => {
      const g = new Uint8Array(w * h);
      for (let j = 0; j < h; j++) readSync(f, g, j * w, w, (j0 + j) * nx + i0);
      return g;
    };
    const g = window(file), road = window(shares), all = window(alls);
    for (let q = 0; q < g.length; q++) if (g[q] === PLAZA) g[q] = LOT;
    plots(g, w, h, AREA.x0 + i0 * CELL, AREA.z0 + j0 * CELL, CELL, houses, LOT, (kind) => kind <= 2, PLOT.tarred);
    for (let q = 0; q < g.length; q++) if (g[q] === PLOT.tarred && falls(i0 + (q % w), j0 + Math.floor(q / w))) g[q] = GREEN;
    const v = new Grid(AREA.x0 + i0 * CELL, AREA.z0 + j0 * CELL, CELL, w, h);
    for (const r of voids) v.fill(r);
    // what ramps and abutments stand on
    const feet = lows.filter(({ span }) => {
      const [x0, z0, x1, z1] = boxOf(spans[span]);
      return x1 > v.x0 && z1 > v.z0 && x0 < v.x0 + w * CELL && z0 < v.z0 + h * CELL;
    });
    if (feet.length) cover(files, feet.map((l) => ({ s: spans[l.span], from: l.from, to: l.to })), { i0, j0, w, h }).forEach((c, q) => (v.data[q] = Math.max(v.data[q], c)));
    tidy(g, w, h);
    for (const t of tops) {
      const i = (t % nx) - i0, j = Math.floor(t / nx) - j0;
      if (i >= 0 && j >= 0 && i < w && j < h) g[j * w + i] = WALL;
    }
    despeckle(g, w, h, 12);
    view = { g: g.slice(), i0, j0, w, h };
    for (let q = 0; q < g.length; q++) if (v.data[q] >= 128) g[q] = VOID;
    const X0 = AREA.x0 + i0 * CELL, Z0 = AREA.z0 + j0 * CELL, tiles = new Map<number, TileGround>();
    const parts = new Map<number, { left: number; right: number; c: Piece }[]>();
    const T = BLOCK / TILE;
    for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
      const ti = a * T + i, tj = b * T + j;
      if (!on[tj * TX + ti]) continue;
      const mx = Math.round(((ti + 0.5) * TILE) / CELL) - i0, mz = Math.round(((tj + 0.5) * TILE) / CELL) - j0;
      tiles.set(tj * TX + ti, { i: ti, j: tj, mid: g[mz * w + mx], arcs: [] });
      parts.set(tj * TX + ti, []);
    }
    // (a kerb or a gutter, else the pavement's outer edge: where in its cells it runs is known)
    const known = (l: number, r: number) => (l === VOID || r === VOID ? v.data : l === WALL || r === WALL ? null : l === 0 || r === 0 ? road : l === 1 || r === 1 ? all : null);
    const arcs = trace(g, w, h, known).map((arc) => {
      const pts = new Array<number>(arc.pts.length);
      for (let q = 0; q < pts.length; q += 2) (pts[q] = X0 + arc.pts[q] * CELL), (pts[q + 1] = Z0 + arc.pts[q + 1] * CELL);
      // (whatever ends at a joint is moved with it)
      return { left: arc.left, right: arc.right, closed: arc.closed, on: joints.snap(pts, arc.closed), pts };
    }).filter(({ pts: p }) => {
      for (let q = 0; q < p.length; q += 2) if (tiles.has(Math.floor((p[q + 1] - AREA.z0) / TILE) * TX + Math.floor((p[q] - AREA.x0) / TILE))) return true;
      return false;
    });
    for (const s of steps(arcs, sides)) for (const c of pieces(s, TILE, AREA.x0, AREA.z0)) parts.get(c.j * TX + c.i)?.push({ left: s.left, right: s.right, c });
    for (const [k, t] of tiles) {
      const list = parts.get(k)!, whole = (c: Piece) => {
        const p = c.x.flatMap((x, q) => [x, c.z[q]]);
        return c.closed ? [...p, p[0], p[1]] : p;
      };
      // (a patch so small that nothing but a line there and back would be left keeps its shape)
      const fine = list.map(({ c }) => whole(c)), { lines, kept } = apart(list.map(({ c }, n) => (c.coarse && !(c.closed && c.coarse.length < 8) ? c.coarse : fine[n])), fine);
      narrow += kept;
      const ox = AREA.x0 + t.i * TILE, oz = AREA.z0 + t.j * TILE, cm = (v: number) => Math.min(TILE * 100, Math.max(0, Math.round(v * 100)));
      list.forEach(({ left, right, c }, n) => {
        const l = c.closed ? lines[n].slice(0, -2) : lines[n], e: Border = { left, right, closed: c.closed, pts: [] }, y: number[] = [];
        for (let q = 0; q < l.length; q += 2) {
          const x = cm(l[q] - ox), z = cm(l[q + 1] - oz), m = e.pts.length;
          if (m && x === e.pts[m - 2] && z === e.pts[m - 1]) continue;
          e.pts.push(x, z);
          if (c.l && c.r) y.push(Math.round(c.l[q >> 1] * 100), Math.round(c.r[q >> 1] * 100));
        }
        if (e.pts.length < 4) return;
        if (y.length) e.y = y;
        t.arcs.push(e);
      });
      const free = untangle(t.arcs);
      (t.arcs = free.borders), (knots += free.cut);
      out.push(JSON.stringify(t));
    }
  }
  for (const f of [file, shares, alls]) closeSync(f);
  writeFileSync(path.join(work, `tiles.${k}.ndjson`), out.join('\n') + '\n');
  log(`part ${k}: ${narrow} borders left fine beside a narrow strip, ${knots} points put in where two met`);
}

if (process.argv[2] === 'shard') shard(+process.argv[3], +process.argv[4]);
else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const n = +(process.env.CITY_WORKERS || Math.min(8, Math.max(2, Math.floor(cpus().length / 2))));
  const jobs = Array.from({ length: n }, (_, k) => new Promise<void>((ok, bad) => {
    const c = spawn(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), 'shard', `${k}`, `${n}`], { stdio: 'inherit' });
    c.on('exit', (code) => (code ? bad(new Error(`shard ${k}: ${code}`)) : ok()));
  }));
  await Promise.all(jobs);
  const all = Array.from({ length: n }, (_, k) => readFileSync(path.join(work, `tiles.${k}.ndjson`), 'utf8')).join('');
  writeFileSync(path.join(work, 'tiles.ndjson'), all);
  let arcs = 0, pts = 0, tiles = 0, most = 0, told = 0, walls = 0;
  for (const l of all.trim().split('\n')) {
    const t = JSON.parse(l) as TileGround, p = t.arcs.reduce((s, a) => s + a.pts.length / 2, 0);
    (arcs += t.arcs.length), (pts += p), tiles++, (most = Math.max(most, p));
    for (const a of t.arcs) if (a.y) {
      told += a.pts.length / 2;
      for (let q = 2; q < a.pts.length; q += 2) if (Math.abs(a.y[q] - a.y[q + 1]) >= 35 && Math.abs(a.y[q - 2] - a.y[q - 1]) >= 35) walls += Math.hypot(a.pts[q] - a.pts[q - 2], a.pts[q + 1] - a.pts[q - 1]) / 100;
    }
  }
  log(`${tiles} tiles, ${arcs} borders, ${pts} points (at most ${most} in one); ${(walls / 1000).toFixed(1)} km of them step, ${told} points with heights of their own`);
}
