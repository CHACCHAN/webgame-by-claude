// Step 5: the ground as it goes into the pack: per 128 m tile the borders between its kinds of ground, each once, cut
// at the tile's sides so that neighbours meet; and the openings the underpasses need. (The bridges' decks: `decks.ts`.)
//   CITY_WORK=… npx tsx tools/city/tiles.ts → tiles.ndjson, under.json   (runs itself in parallel shards)
import { spawn } from 'node:child_process';
import { closeSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { despeckle, tidy, trace } from './arcs';
import { AREA, TILE } from './area';
import { Joints, jointsOf, pieces, steps } from './cliffs';
import { Owners, Sides, WALL } from './land';
import type { Edge, Rail } from './network';
import { Grid } from './raster';
import { openings, underpasses, type Underpass } from './under';
import type { Border } from '../../src/game/city/format';

const work = process.env.CITY_WORK ?? '.';
const t0 = performance.now(), log = (s: string) => console.log(((performance.now() - t0) / 1000).toFixed(1).padStart(6), s);
const CELL = 0.5, nx = (AREA.x1 - AREA.x0) / CELL, nz = (AREA.z1 - AREA.z0) / CELL;
const TX = (AREA.x1 - AREA.x0) / TILE, TZ = (AREA.z1 - AREA.z0) / TILE;
/** how far beyond the ward's border the city is built in full (m) */
const BEYOND = 330;
export const LOT = 3, VOID = 10, PLAZA = 11;

export interface TileGround {
  i: number;
  j: number;
  /** the kind in the tile's middle (what an empty tile is made of) */
  mid: number;
  /** in centimetres from the tile's corner; heights over the sea */
  arcs: Border[];
}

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
  for (let i = 0; i < W; i++) {
    let last = -1e9;
    const mark = (j: number) => (on[Math.floor(j / n) * TX + Math.floor(i / n)] = 1);
    for (let j = 0; j < H; j++) (row[j * W + i] ? (last = j) : 0), j - last <= r && mark(j);
    last = 1e9;
    for (let j = H - 1; j >= 0; j--) (row[j * W + i] ? (last = j) : 0), last - j <= r && mark(j);
  }
  return on;
}

const BLOCK = 1024, MARGIN = 40;
const blocks = () => {
  const on = zone(), out: [number, number][] = [], n = BLOCK / TILE;
  for (let b = 0; b < TZ / n; b++) for (let a = 0; a < TX / n; a++) {
    let any = false;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) any ||= !!on[(b * n + j) * TX + a * n + i];
    if (any) out.push([a, b]);
  }
  return out;
};

const lattice = () => {
  const h = new Int16Array(new Uint8Array(readFileSync(path.join(work, 'height.bin'))).buffer), gx = (AREA.x1 - AREA.x0) / 2 + 1;
  return (x: number, z: number) => {
    const u = (x - AREA.x0) / 2, v = (z - AREA.z0) / 2, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * gx + i;
    return ((h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + gx] * (1 - a) + h[k + gx + 1] * a) * b) / 100;
  };
};

interface Profiles { decks: number[]; ramps: number[]; y: number[][]; half: [number, number][]; rails: (Rail & { y: number[] })[] }
const read = () => ({ edges: (JSON.parse(readFileSync(path.join(work, 'network.json'), 'utf8')) as { edges: Edge[] }).edges, prof: JSON.parse(readFileSync(path.join(work, 'profiles.json'), 'utf8')) as Profiles });

function shard(k: number, n: number) {
  const on = zone(), mine = blocks().filter((_, i) => i % n === k), [file, shares, alls] = ['surface.bin', 'share.bin', 'all.bin'].map((f) => openSync(path.join(work, f), 'r'));
  const voids = (JSON.parse(readFileSync(path.join(work, 'under.json'), 'utf8')) as Underpass[]).flatMap((u) => openings(u));
  const { edges, prof } = read(), joints = new Joints(jointsOf(edges, prof.half, prof.decks)), tops = new Uint32Array(new Uint8Array(readFileSync(path.join(work, 'walls.bin'))).buffer);
  let view: { g: Uint8Array; i0: number; j0: number; w: number; h: number } | null = null;
  const sides = new Sides((x, z) => {
    const { g, i0, j0, w, h } = view!, i = Math.floor((x - AREA.x0) / CELL) - i0, j = Math.floor((z - AREA.z0) / CELL) - j0;
    return i < 0 || j < 0 || i >= w || j >= h ? LOT : g[j * w + i];
  }, new Owners(edges, prof.y, prof.ramps, prof.rails));
  const out: string[] = [];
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
    const v = new Grid(AREA.x0 + i0 * CELL, AREA.z0 + j0 * CELL, CELL, w, h);
    for (const r of voids) v.fill(r);
    tidy(g, w, h);
    for (const t of tops) {
      const i = (t % nx) - i0, j = Math.floor(t / nx) - j0;
      if (i >= 0 && j >= 0 && i < w && j < h) g[j * w + i] = WALL;
    }
    despeckle(g, w, h, 12);
    view = { g: g.slice(), i0, j0, w, h };
    for (let q = 0; q < g.length; q++) if (v.data[q] >= 128) g[q] = VOID;
    const X0 = AREA.x0 + i0 * CELL, Z0 = AREA.z0 + j0 * CELL, tiles = new Map<number, TileGround>();
    const T = BLOCK / TILE;
    for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
      const ti = a * T + i, tj = b * T + j;
      if (!on[tj * TX + ti]) continue;
      const mx = Math.round(((ti + 0.5) * TILE) / CELL) - i0, mz = Math.round(((tj + 0.5) * TILE) / CELL) - j0;
      tiles.set(tj * TX + ti, { i: ti, j: tj, mid: g[mz * w + mx], arcs: [] });
    }
    // (a kerb or a gutter, else the pavement's outer edge: where in its cells it runs is known)
    const known = (l: number, r: number) => (l === VOID || r === VOID || l === WALL || r === WALL ? null : l === 0 || r === 0 ? road : l === 1 || r === 1 ? all : null);
    const arcs = trace(g, w, h, known).map((arc) => {
      const pts = new Array<number>(arc.pts.length);
      for (let q = 0; q < pts.length; q += 2) (pts[q] = X0 + arc.pts[q] * CELL), (pts[q + 1] = Z0 + arc.pts[q + 1] * CELL);
      joints.snap(pts, arc.closed);
      return { left: arc.left, right: arc.right, closed: arc.closed, pts };
    }).filter(({ pts: p }) => {
      for (let q = 0; q < p.length; q += 2) if (tiles.has(Math.floor((p[q + 1] - AREA.z0) / TILE) * TX + Math.floor((p[q] - AREA.x0) / TILE))) return true;
      return false;
    });
    for (const s of steps(arcs, sides)) for (const c of pieces(s, TILE, AREA.x0, AREA.z0)) {
      const t = tiles.get(c.j * TX + c.i), ox = AREA.x0 + c.i * TILE, oz = AREA.z0 + c.j * TILE, cm = (v: number) => Math.min(TILE * 100, Math.max(0, Math.round(v * 100)));
      if (!t) continue;
      const e: Border = { left: s.left, right: s.right, closed: c.closed, pts: [] }, y: number[] = [];
      for (let q = 0; q < c.x.length; q++) {
        const x = cm(c.x[q] - ox), z = cm(c.z[q] - oz), m = e.pts.length;
        if (m && x === e.pts[m - 2] && z === e.pts[m - 1]) continue;
        e.pts.push(x, z);
        if (c.l && c.r) y.push(Math.round(c.l[q] * 100), Math.round(c.r[q] * 100));
      }
      if (e.pts.length < 4) continue;
      if (y.length) e.y = y;
      t.arcs.push(e);
    }
    for (const t of tiles.values()) out.push(JSON.stringify(t));
  }
  for (const f of [file, shares, alls]) closeSync(f);
  writeFileSync(path.join(work, `tiles.${k}.ndjson`), out.join('\n') + '\n');
}

if (process.argv[2] === 'shard') shard(+process.argv[3], +process.argv[4]);
else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { edges, prof } = read(), under = underpasses(edges, prof.ramps, prof.y, lattice());
  writeFileSync(path.join(work, 'under.json'), JSON.stringify(under));
  for (const u of under) log(`${u.name}: ${u.pts.length / 3} samples, structure ${u.body.join('–')}, roofed ${u.roof.map((r) => r.join('–')).join(', ')}, half ${u.half}`);
  const n = Math.min(8, Math.max(2, Math.floor(cpus().length / 2)));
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
