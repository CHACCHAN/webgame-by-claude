// Step 5: the ground as it goes into the pack: per 128 m tile the borders between its kinds of ground, each once, cut
// at the tile's sides so that neighbours meet; and the openings the underpasses need. (The bridges' decks: `decks.ts`.)
//   CITY_WORK=… npx tsx tools/city/tiles.ts → tiles.ndjson, under.json   (runs itself in parallel shards)
import { spawn } from 'node:child_process';
import { closeSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { cut, despeckle, thin, tidy, trace, type Arc } from './arcs';
import { AREA, TILE } from './area';
import type { Edge } from './network';
import { Grid } from './raster';
import { openings, underpasses, type Underpass } from './under';

const work = process.env.CITY_WORK ?? '.';
const t0 = performance.now(), log = (s: string) => console.log(((performance.now() - t0) / 1000).toFixed(1).padStart(6), s);
const CELL = 0.5, nx = (AREA.x1 - AREA.x0) / CELL, nz = (AREA.z1 - AREA.z0) / CELL;
const TX = (AREA.x1 - AREA.x0) / TILE, TZ = (AREA.z1 - AREA.z0) / TILE;
/** how far beyond the ward's border the city is built in full (m) */
const BEYOND = 330;
/** thinning of the borders (m) */
const FINE = 0.11;
export const LOT = 3, VOID = 10, PLAZA = 11;

export interface TileGround {
  i: number;
  j: number;
  /** the kind in the tile's middle (what an empty tile is made of) */
  mid: number;
  /** [left, right, closed, x0, z0, x1, z1, …] in centimetres from the tile's corner */
  arcs: number[][];
}

const pack = (a: Arc, ox: number, oz: number, pts: number[], closed: boolean) => {
  const out = [a.left, a.right, closed ? 1 : 0];
  let lx = NaN, lz = NaN;
  for (let k = 0; k < pts.length; k += 2) {
    const x = Math.min(TILE * 100, Math.max(0, Math.round((pts[k] - ox) * 100))), z = Math.min(TILE * 100, Math.max(0, Math.round((pts[k + 1] - oz) * 100)));
    if (x !== lx || z !== lz) out.push((lx = x), (lz = z));
  }
  return out.length >= 7 ? out : null;
};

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

const BLOCK = 1024, MARGIN = 24;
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

function shard(k: number, n: number) {
  const on = zone(), mine = blocks().filter((_, i) => i % n === k), [file, shares, alls] = ['surface.bin', 'share.bin', 'all.bin'].map((f) => openSync(path.join(work, f), 'r'));
  const voids = (JSON.parse(readFileSync(path.join(work, 'under.json'), 'utf8')) as Underpass[]).flatMap((u) => openings(u));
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
    despeckle(g, w, h, 12);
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
    for (const arc of trace(g, w, h, (l, r) => (l === VOID || r === VOID ? null : l === 0 || r === 0 ? road : l === 1 || r === 1 ? all : null))) {
      const p = arc.pts, m = new Array<number>(p.length);
      for (let q = 0; q < p.length; q += 2) (m[q] = X0 + p[q] * CELL), (m[q + 1] = Z0 + p[q + 1] * CELL);
      for (const c of cut(m, TILE, AREA.x0, AREA.z0, arc.closed)) {
        const t = tiles.get(c.j * TX + c.i);
        if (!t) continue;
        const whole = arc.closed && c.pts.length === m.length + 2, pts = whole ? c.pts.slice(0, -2) : c.pts;
        const s = pack(arc, AREA.x0 + c.i * TILE, AREA.z0 + c.j * TILE, [...thin({ ...arc, closed: whole, pts: Float64Array.from(pts) }, FINE).pts], whole);
        if (s) t.arcs.push(s);
      }
    }
    for (const t of tiles.values()) out.push(JSON.stringify(t));
  }
  for (const f of [file, shares, alls]) closeSync(f);
  writeFileSync(path.join(work, `tiles.${k}.ndjson`), out.join('\n') + '\n');
}

if (process.argv[2] === 'shard') shard(+process.argv[3], +process.argv[4]);
else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const net = JSON.parse(readFileSync(path.join(work, 'network.json'), 'utf8')) as { edges: Edge[] };
  const profiles = JSON.parse(readFileSync(path.join(work, 'profiles.json'), 'utf8')) as { decks: number[]; ramps: number[]; y: number[][] };
  const under = underpasses(net.edges, profiles.ramps, profiles.y, lattice());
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
  let arcs = 0, pts = 0, tiles = 0, most = 0;
  for (const l of all.trim().split('\n')) {
    const t = JSON.parse(l) as TileGround, p = t.arcs.reduce((s, a) => s + (a.length - 3) / 2, 0);
    (arcs += t.arcs.length), (pts += p), tiles++, (most = Math.max(most, p));
  }
  log(`${tiles} tiles, ${arcs} borders, ${pts} points (at most ${most} in one)`);
}
