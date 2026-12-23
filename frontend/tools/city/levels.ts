// Step 3: how high everything lies. The elevation model is a survey of the bare ground on a 5 m grid: it has no bridges,
// smears retaining walls and carries a decimetre of noise. A road has none of that: every street gets a long profile
// of its own (the model's heights across its middle, smoothed along the network; bridges, tunnels and the metres next
// to them are left open and follow from both ends), and the ground's lattice takes the road's height on the road and
// the model's beside it.
//   CITY_SRC=… CITY_WORK=… npx tsx tools/city/levels.ts   → height.bin (int16, cm, a 2 m lattice), profiles.json,
//                                                            deck.bin (0.5 m: which bridge a road cell belongs to)
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { AREA } from './area';
import { RANK, UNDERPASS, readRails, samples, type Edge, type Junction, type Rail } from './network';
import { Grid, blur, distance } from './raster';

const src = process.env.CITY_SRC ?? '.', work = process.env.CITY_WORK ?? '.';
const t0 = performance.now(), log = (s: string) => console.log(((performance.now() - t0) / 1000).toFixed(1).padStart(6), s);
const CELL = 0.5, nx = (AREA.x1 - AREA.x0) / CELL, nz = (AREA.z1 - AREA.z0) / CELL;
const net = JSON.parse(readFileSync(path.join(work, 'network.json'), 'utf8')) as { edges: Edge[]; junctions: Junction[] };
const label = new Uint8Array(readFileSync(path.join(work, 'ground.bin')));
const whole = new Grid(AREA.x0, AREA.z0, CELL, nx, nz, new Uint8Array(readFileSync(path.join(work, 'whole.bin'))));
const meta = JSON.parse(readFileSync(path.join(work, 'dem.json'), 'utf8')) as { x0: number; z0: number; cell: number; nx: number; nz: number };
const dem = new Float32Array(new Uint8Array(readFileSync(path.join(work, 'dem.f32'))).buffer);
const bilinear = (g: Float32Array, w: number, h: number, u: number, v: number) => {
  const i = Math.min(w - 2, Math.max(0, Math.floor(u))), j = Math.min(h - 2, Math.max(0, Math.floor(v)));
  const a = Math.min(1, Math.max(0, u - i)), b = Math.min(1, Math.max(0, v - j)), k = j * w + i;
  return (g[k] * (1 - a) + g[k + 1] * a) * (1 - b) + (g[k + w] * (1 - a) + g[k + w + 1] * a) * b;
};
const ground = (x: number, z: number) => bilinear(dem, meta.nx, meta.nz, (x - meta.x0) / meta.cell, (z - meta.z0) / meta.cell);
const median = (v: number[]) => v.slice().sort((a, b) => a - b)[Math.floor(v.length / 2)];
const inRoad = (x: number, z: number) => whole.at(x, z) >= 128;
const cast = (x: number, z: number, dx: number, dz: number, max: number) => {
  let last = 0;
  for (let t = 0; t <= max; t += 0.5) {
    if (inRoad(x + dx * t, z + dz * t)) last = t;
    else if (t - last > 0.8) break;
  }
  return last;
};

// ---- unknowns: one height every ~4 m of every street, one for all who meet at a junction
const STEP = 4;
/** the streets, and after them the railway's tracks (their junctions are nodes of their own) */
const streets = net.edges.length, rails: Rail[] = readRails(src);
const edges = [...net.edges, ...rails.map((r) => ({ ...r, id: streets + r.id, a: -r.a, b: -r.b, cls: 'rail' as const, way: 0, link: false, oneway: 0 as const, fwd: 0, back: 0, limit: 0 }))] as (Omit<Edge, 'cls'> & { cls: Edge['cls'] | 'rail' })[];
const rank = (e: { cls: Edge['cls'] | 'rail' }) => (e.cls === 'rail' ? -1 : RANK[e.cls]);
const nodeOf = new Map<number, number>(), px: number[] = [], pz: number[] = [];
const profile: { i: Int32Array; at: ReturnType<typeof samples>; l: number; r: number }[] = [];
const joint = (id: number, x: number, z: number) => {
  let n = nodeOf.get(id);
  if (n === undefined) nodeOf.set(id, (n = px.length)), px.push(x), pz.push(z);
  return n;
};
for (const e of edges) {
  const at = samples(e.line, STEP), i = new Int32Array(at.length);
  at.forEach((p, k) => {
    if (k === 0) i[k] = joint(e.a, p.x, p.z);
    else if (k === at.length - 1) i[k] = joint(e.b, p.x, p.z);
    else (i[k] = px.length), px.push(p.x), pz.push(p.z);
  });
  const l: number[] = [], r: number[] = [];
  if (e.cls === 'rail') l.push(1.6), r.push(1.6);
  else if (e.level >= 0) for (const p of at) l.push(cast(p.x, p.z, p.dz, -p.dx, 28)), r.push(cast(p.x, p.z, -p.dz, p.dx, 28));
  profile.push({ i, at, l: l.length ? median(l) : 4, r: r.length ? median(r) : 4 });
}
const N = px.length;
log(`${N} heights to find`);

// ---- what the elevation model says for them, and how far it can be believed
const want = new Float64Array(N), weight = new Float64Array(N);
const bridgeEnds = new Set<number>(), tunnelEnds = new Set<number>();
for (const e of edges) if (e.level) for (const n of [nodeOf.get(e.a)!, nodeOf.get(e.b)!]) (e.level > 0 ? bridgeEnds : tunnelEnds).add(n);
for (const e of edges) {
  const { i, at, l, r } = profile[e.id];
  const L = e.length;
  for (let k = 0; k < i.length; k++) {
    const p = at[k], v: number[] = [];
    for (const f of [-0.6, -0.3, 0, 0.3, 0.6]) {
      const o = f > 0 ? Math.min(f * r, 9) : Math.max(f * l, -9);
      v.push(ground(p.x - p.dz * o, p.z + p.dx * o));
    }
    const d = median(v);
    if (e.level < 0) {
      // a road under ground: its roof and what covers it are 6.2 m, a street on a short bridge over it 5.3; passages for
      // walkers less. What lies over it is read beside it too: in an open cut the model shows the cut
      const cover = e.cls === 'walk' ? 3.6 : L < 40 ? 5.3 : 6.2, deep = Math.min(p.s, L - p.s) > 9 || L < 40;
      const over = Math.max(d, (ground(p.x - p.dz * 12, p.z + p.dx * 12) + ground(p.x + p.dz * 12, p.z - p.dx * 12)) / 2);
      if (deep) (want[i[k]] = over - cover), (weight[i[k]] = Math.max(weight[i[k]], 0.35));
      continue;
    }
    if (e.level > 0) continue;
    // next to a bridge the model has already begun to fall into what the bridge crosses
    let w = 1;
    if (bridgeEnds.has(i[0])) w = Math.min(w, p.s < 10 ? 0.004 : 1);
    if (bridgeEnds.has(i.at(-1)!)) w = Math.min(w, L - p.s < 10 ? 0.004 : 1);
    if (w > weight[i[k]]) (want[i[k]] = d), (weight[i[k]] = w);
    else if (w === weight[i[k]] && k !== 0 && k !== i.length - 1) want[i[k]] = d;
  }
}
// the ramps down to a tunnel: open the model's word for the stretch it takes to get there
type Any = (typeof edges)[number];
const at = new Map<number, Any[]>();
for (const e of edges) for (const j of [e.a, e.b]) {
  let l = at.get(j);
  if (!l) at.set(j, (l = []));
  l.push(e);
}
const RAMP = 95;
/** the streets that go down to an underpass: like it, structures of their own in an opening of the ground */
const ramps = new Set<number>();
for (const t of edges) {
  if (t.level >= 0 || !UNDERPASS.has(t.way)) continue;
  for (const end of [t.a, t.b]) {
    if (at.get(end)!.every((e) => e.level < 0)) continue;
    const inner = profile[t.id].i[Math.floor(profile[t.id].i.length / 2)], here = nodeOf.get(end)!;
    const drop = ground(px[here], pz[here]) - want[inner];
    if (drop < 1.5) continue;
    let from = end, last: Any = t, run = 0;
    while (run < RAMP) {
      const dir = (e: Any) => {
        const l = e.line, a = e.a === from;
        const v = a ? [l[2] - l[0], l[3] - l[1]] : [l.at(-4)! - l.at(-2)!, l.at(-3)! - l.at(-1)!], n = Math.hypot(v[0], v[1]) || 1;
        return [v[0] / n, v[1] / n];
      };
      const back = dir(last);
      let next: Any | undefined, best = -0.9;
      for (const e of at.get(from)!) {
        if (e === last || e.level || rank(e) < 3) continue;
        const d = dir(e), c = d[0] * back[0] + d[1] * back[1];
        if (c < best) (best = c), (next = e);
      }
      if (!next) break;
      const p = profile[next.id], fwd = next.a === from;
      for (let k = 0; k < p.i.length; k++) {
        const s = run + (fwd ? p.at[k].s : next.length - p.at[k].s);
        if (s < RAMP) weight[p.i[k]] = 0.03;
      }
      ramps.add(next.id);
      run += next.length;
      from = fwd ? next.b : next.a;
      last = next;
    }
  }
}
log(`${ramps.size} edges are tunnel ramps`);

// ---- a street begins in the middle of the bigger one it leaves: as far as it runs on that one's carriageway it has
// that one's height (its own fall, to a parking garage or a side slope, would press a dent into the big road)
const tk: number[] = [], tp: number[] = [], tq: number[] = [], tt: number[] = [], TIE = 12;
{
  const S = 32, cells = new Map<number, [number, number][]>(), W = Math.ceil((AREA.x1 - AREA.x0) / S) + 8;
  const cellAt = (x: number, z: number) => (Math.floor((z - AREA.z0) / S) + 4) * W + Math.floor((x - AREA.x0) / S) + 4;
  const surface = (e: Any) => e.level === 0 && e.cls !== 'rail' && e.cls !== 'motorway' && e.cls !== 'walk' && !ramps.has(e.id);
  for (const e of edges) {
    if (!surface(e) || rank(e) < 2) continue;
    const { at: p, l, r } = profile[e.id], m = Math.max(l, r);
    for (let k = 0; k + 1 < p.length; k++) {
      const x0 = Math.min(p[k].x, p[k + 1].x) - m, x1 = Math.max(p[k].x, p[k + 1].x) + m, z0 = Math.min(p[k].z, p[k + 1].z) - m, z1 = Math.max(p[k].z, p[k + 1].z) + m;
      for (let z = Math.floor(z0 / S); z <= Math.floor(z1 / S); z++) for (let x = Math.floor(x0 / S); x <= Math.floor(x1 / S); x++) {
        const c = cellAt((x + 0.5) * S, (z + 0.5) * S);
        (cells.get(c) ?? cells.set(c, []).get(c)!).push([e.id, k]);
      }
    }
  }
  for (const e of edges) {
    if (!surface(e)) continue;
    const { i, at: p } = profile[e.id];
    for (let k = 0; k < i.length; k++) {
      let best = 0, near = Infinity, tie: [number, number, number] | null = null;
      for (const [f, q] of cells.get(cellAt(p[k].x, p[k].z)) ?? []) {
        const o = edges[f], R = rank(o);
        if (R <= rank(e) || R < best) continue;
        const { i: j, at: s, l, r } = profile[f], dx = s[q + 1].x - s[q].x, dz = s[q + 1].z - s[q].z, L2 = dx * dx + dz * dz || 1, t = Math.min(1, Math.max(0, ((p[k].x - s[q].x) * dx + (p[k].z - s[q].z) * dz) / L2));
        const ox = p[k].x - s[q].x - t * dx, oz = p[k].z - s[q].z - t * dz, d = Math.hypot(ox, oz), side = ox * -dz + oz * dx > 0 ? r : l;
        if (d > side || j[q] === i[k] || j[q + 1] === i[k] || (R === best && d >= near)) continue;
        (best = R), (near = d), (tie = [j[q], j[q + 1], t]);
      }
      if (tie) tk.push(i[k]), tp.push(tie[0]), tq.push(tie[1]), tt.push(tie[2]);
    }
  }
}
log(`${tk.length} heights tied to a bigger street's`);

// ---- min Σ w (h − want)² + λ Σ (second differences)² + ties: conjugate gradients
// (a way under ground that is closed is not built: it does not pull at the street above that leads to it)
const closed = (e: Any) => e.level < 0 && e.cls !== 'rail' && !UNDERPASS.has(e.way);
const ta: number[] = [], tb: number[] = [], tc: number[] = [], tl: number[] = [];
const smooth = (e: Any) => (e.cls === 'rail' ? 2500 : rank(e) >= 4 ? 260 : rank(e) === 3 ? 110 : 40);
for (const e of edges) {
  if (closed(e)) continue;
  const { i } = profile[e.id], l = smooth(e);
  for (let k = 1; k + 1 < i.length; k++) ta.push(i[k - 1]), tb.push(i[k]), tc.push(i[k + 1]), tl.push(l);
}
for (const [j, list] of at) {
  const c = nodeOf.get(j)!;
  for (let p = 0; p < list.length; p++) for (let q = p + 1; q < list.length; q++) {
    const e = list[p], f = list[q], pi = profile[e.id].i, qi = profile[f.id].i;
    if (closed(e) || closed(f)) continue;
    const a = e.a === j ? pi[1] : pi[pi.length - 2], b = f.a === j ? qi[1] : qi[qi.length - 2];
    const ux = px[a] - px[c], uz = pz[a] - pz[c], vx = px[b] - px[c], vz = pz[b] - pz[c], n = Math.hypot(ux, uz) * Math.hypot(vx, vz) || 1;
    if ((ux * vx + uz * vz) / n < -0.85) ta.push(a), tb.push(c), tc.push(b), tl.push(Math.min(smooth(e), smooth(f)));
  }
}
const A = Int32Array.from(ta), B = Int32Array.from(tb), C = Int32Array.from(tc), T = Float64Array.from(tl);
// (segments beside each other differ in length: the second difference is taken with their real lengths, scaled to STEP)
const ka = new Float64Array(A.length), kc = new Float64Array(A.length);
for (let q = 0; q < A.length; q++) {
  const u = Math.max(0.8, Math.hypot(px[A[q]] - px[B[q]], pz[A[q]] - pz[B[q]])), v = Math.max(0.8, Math.hypot(px[C[q]] - px[B[q]], pz[C[q]] - pz[B[q]])), m = (u + v) / 2;
  (ka[q] = STEP / u * (STEP / m)), (kc[q] = STEP / v * (STEP / m));
}
const mul = (x: Float64Array, out: Float64Array) => {
  for (let n = 0; n < N; n++) out[n] = weight[n] * x[n] + 1e-7 * x[n];
  for (let q = 0; q < A.length; q++) {
    const s = T[q] * (ka[q] * x[A[q]] - (ka[q] + kc[q]) * x[B[q]] + kc[q] * x[C[q]]);
    (out[A[q]] += ka[q] * s), (out[B[q]] -= (ka[q] + kc[q]) * s), (out[C[q]] += kc[q] * s);
  }
  for (let q = 0; q < tk.length; q++) {
    const t = tt[q], s = TIE * (x[tk[q]] - (1 - t) * x[tp[q]] - t * x[tq[q]]);
    (out[tk[q]] += s), (out[tp[q]] -= (1 - t) * s), (out[tq[q]] -= t * s);
  }
};
const h = new Float64Array(N), diag = new Float64Array(N), r = new Float64Array(N), z = new Float64Array(N), p = new Float64Array(N), Ap = new Float64Array(N);
for (let n = 0; n < N; n++) (h[n] = weight[n] > 0.01 ? want[n] : ground(px[n], pz[n])), (diag[n] = weight[n] + 1e-7);
for (let q = 0; q < A.length; q++) (diag[A[q]] += T[q] * ka[q] ** 2), (diag[B[q]] += T[q] * (ka[q] + kc[q]) ** 2), (diag[C[q]] += T[q] * kc[q] ** 2);
for (let q = 0; q < tk.length; q++) (diag[tk[q]] += TIE), (diag[tp[q]] += TIE * (1 - tt[q]) ** 2), (diag[tq[q]] += TIE * tt[q] ** 2);
mul(h, Ap);
let rz = 0;
for (let n = 0; n < N; n++) (r[n] = weight[n] * want[n] + 1e-7 * ground(px[n], pz[n]) - Ap[n]), (z[n] = r[n] / diag[n]), (p[n] = z[n]), (rz += r[n] * z[n]);
const rz0 = rz;
let it = 0;
for (; it < 1500 && rz > rz0 * 1e-10; it++) {
  mul(p, Ap);
  let pAp = 0;
  for (let n = 0; n < N; n++) pAp += p[n] * Ap[n];
  const a = rz / pAp;
  let s = 0;
  for (let n = 0; n < N; n++) (h[n] += a * p[n]), (r[n] -= a * Ap[n]), (z[n] = r[n] / diag[n]), (s += r[n] * z[n]);
  const b = s / rz;
  rz = s;
  for (let n = 0; n < N; n++) p[n] = z[n] + b * p[n];
}
log(`profiles solved in ${it} rounds`);

// ---- bridges: the road cells they carry (0.5 m), taken out of the ground
const deck = new Uint16Array(nx * nz), decks: number[] = [];
{
  const one = whole.like();
  for (const e of edges) {
    if (e.level <= 0 || e.cls === 'motorway' || e.cls === 'walk' || e.cls === 'rail') continue;
    const { at, l, r } = profile[e.id];
    const L = Math.min(l, 22) + 0.4, R = Math.min(r, 22) + 0.4, ring: number[] = [];
    for (const q of at) ring.push(q.x + q.dz * L, q.z - q.dx * L);
    for (const q of at.slice().reverse()) ring.push(q.x - q.dz * R, q.z + q.dx * R);
    let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity;
    for (let k = 0; k < ring.length; k += 2) (i0 = Math.min(i0, ring[k])), (i1 = Math.max(i1, ring[k])), (j0 = Math.min(j0, ring[k + 1])), (j1 = Math.max(j1, ring[k + 1]));
    const c0 = Math.max(0, Math.floor((i0 - AREA.x0) / CELL)), c1 = Math.min(nx - 1, Math.ceil((i1 - AREA.x0) / CELL)), d0 = Math.max(0, Math.floor((j0 - AREA.z0) / CELL)), d1 = Math.min(nz - 1, Math.ceil((j1 - AREA.z0) / CELL));
    if (c1 < c0 || d1 < d0) continue;
    one.fill(ring);
    decks.push(e.id);
    for (let j = d0; j <= d1; j++) for (let i = c0; i <= c1; i++) {
      const k = j * nx + i;
      if (one.data[k] >= 128 && whole.data[k] >= 128) deck[k] = decks.length;
      one.data[k] = 0;
    }
  }
}
log(`${decks.length} bridge edges`);

// ---- the lattice: 2 m, corner to corner of the area
const M = 2, gx = (AREA.x1 - AREA.x0) / M + 1, gz = (AREA.z1 - AREA.z0) / M + 1;
// (a road takes its height from streets only, not from the embankment beside it, and not from a street that ends at the
// bridge over it; a track's bed takes it from the tracks; the rest from whatever is near)
const sum = new Float32Array(gx * gz), wsum = new Float32Array(gx * gz), sumRail = new Float32Array(gx * gz), wrail = new Float32Array(gx * gz), onBed = new Uint8Array(gx * gz);
const open = (id: number) => bridgeEnds.has(nodeOf.get(id)!) || tunnelEnds.has(nodeOf.get(id)!);
for (const e of edges) {
  if (e.level || e.cls === 'motorway' || ramps.has(e.id)) continue;
  const rail = e.cls === 'rail', { i, at, l, r } = profile[e.id], half = rail ? 5 : Math.min(24, Math.max(l, r)) + 7;
  const S = rail ? sumRail : sum, Ws = rail ? wrail : wsum, capA = !open(e.a), capB = !open(e.b);
  for (let k = 0; k + 1 < i.length; k++) {
    const a = at[k], b = at[k + 1], ha = h[i[k]], hb = h[i[k + 1]], dx = b.x - a.x, dz = b.z - a.z, q = dx * dx + dz * dz || 1;
    const u0 = Math.max(0, Math.ceil((Math.min(a.x, b.x) - half - AREA.x0) / M)), u1 = Math.min(gx - 1, Math.floor((Math.max(a.x, b.x) + half - AREA.x0) / M));
    const v0 = Math.max(0, Math.ceil((Math.min(a.z, b.z) - half - AREA.z0) / M)), v1 = Math.min(gz - 1, Math.floor((Math.max(a.z, b.z) + half - AREA.z0) / M));
    for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) {
      const x = AREA.x0 + u * M, z = AREA.z0 + v * M, t = ((x - a.x) * dx + (z - a.z) * dz) / q, c = Math.min(1, Math.max(0, t));
      if ((k === 0 && t < 0 && !capA) || (k + 2 === i.length && t > 1 && !capB)) continue;
      const d2 = (x - a.x - c * dx) ** 2 + (z - a.z - c * dz) ** 2;
      if (d2 > half * half) continue;
      // (sharp: the own street decides, neighbours only where they are as near; one whose own ground ends before here
      // hardly counts beside one whose ground this is)
      const d = Math.sqrt(d2), side = rail ? 5 : (x - a.x) * -dz + (z - a.z) * dx > 0 ? r : l, f = d <= side + 0.5 ? 1 : Math.max(0.004, (1 - (d - side - 0.5) / 3) ** 3);
      const w = f / (0.6 + d2) ** 2.5, n = v * gx + u;
      S[n] += w * (ha + (hb - ha) * c);
      Ws[n] += w;
      if (rail && d2 < 4) onBed[n] = 1;
    }
  }
}
log('streets laid on the lattice');
// (the tracks' bed counts as road here: it lies as the rails do)
const bed = whole.like();
for (const e of edges) if (e.cls === 'rail' && e.level === 0) {
  const { at } = profile[e.id], ring: number[] = [];
  for (const q of at) ring.push(q.x + q.dz * 2, q.z - q.dx * 2);
  for (const q of at.slice().reverse()) ring.push(q.x - q.dz * 2, q.z + q.dx * 2);
  bed.fill(ring);
}
// how far a lattice point is from the road (m), block by block
const away = new Float32Array(gx * gz).fill(1e3);
{
  const Bk = 1024, Mg = 40;
  for (let bz = 0; bz < nz; bz += Bk) for (let bx = 0; bx < nx; bx += Bk) {
    const x0 = Math.max(0, bx - Mg), z0 = Math.max(0, bz - Mg), x1 = Math.min(nx, bx + Bk + Mg), z1 = Math.min(nz, bz + Bk + Mg), w = x1 - x0, hh = z1 - z0;
    const s = new Uint8Array(w * hh);
    for (let j = 0; j < hh; j++) for (let i = 0; i < w; i++) {
      const k = (z0 + j) * nx + x0 + i;
      s[j * w + i] = (label[k] && !deck[k]) || bed.data[k] >= 128 ? 255 : 0;
    }
    const d = distance(s, w, hh, CELL);
    for (let v = Math.ceil(bz / 4); v * 4 <= Math.min(nz, bz + Bk) && v < gz; v++) for (let u = Math.ceil(bx / 4); u * 4 <= Math.min(nx, bx + Bk) && u < gx; u++)
      away[v * gx + u] = d[Math.min(hh - 1, v * 4 - z0) * w + Math.min(w - 1, u * 4 - x0)];
  }
}
const own = new Float32Array(gx * gz);
for (let v = 0; v < gz; v++) for (let u = 0; u < gx; u++) own[v * gx + u] = ground(AREA.x0 + u * M, AREA.z0 + v * M);
const land = blur(own, gx, gz, 1, 2);
const out = new Int16Array(gx * gz), y0 = new Float32Array(gx * gz), paved = new Uint8Array(gx * gz);
let far = 0;
for (let k = 0; k < gx * gz; k++) {
  const cell = Math.min(nz - 1, Math.floor(k / gx) * 4) * nx + Math.min(nx - 1, (k % gx) * 4), street = whole.data[cell] >= 128 && !deck[cell];
  const road = street && wsum[k] > 0 ? sum[k] / wsum[k] : onBed[k] ? sumRail[k] / wrail[k] : wsum[k] + wrail[k] > 0 ? (sum[k] + sumRail[k]) / (wsum[k] + wrail[k]) : land[k];
  // (within 1.5 m of the road its height, from 5.5 m on the land's)
  const t = Math.min(1, Math.max(0, (away[k] - 1.5) / 4)), s = t * t * (3 - 2 * t);
  const y = road + (land[k] - road) * s;
  if (away[k] < 0.5 && Math.abs(road - land[k]) > 0.6) far++;
  (y0[k] = y), (paved[k] = street ? 1 : 0);
}
// what is left of dents where streets of slightly different heights meet: the paved ground is ironed out over a few
// metres; a slope stays as it is, and so does a step between two levels
for (let round = 0; round < 10; round++) {
  const y = y0.slice();
  for (let v = 1; v < gz - 1; v++) for (let u = 1; u < gx - 1; u++) {
    const k = v * gx + u;
    if (!paved[k]) continue;
    let d = 0;
    for (const o of [1, gx]) if (paved[k - o] && paved[k + o] && Math.abs(y[k - o] - y[k]) < 0.45 && Math.abs(y[k + o] - y[k]) < 0.45) d += y[k - o] - 2 * y[k] + y[k + o];
    y0[k] = y[k] + d * 0.2;
  }
}
for (let k = 0; k < gx * gz; k++) out[k] = Math.round(y0[k] * 100);
// ---- the open ramps to the underpasses: where one is still within a hand of the ground beside it the ground takes its
// height (it is one surface there); from where it lies deeper it is a structure of its own in an opening
export const SINK = 0.3;
for (const id of ramps) {
  const { i, at: line } = profile[id];
  for (let k = 0; k + 1 < i.length; k++) {
    const a = line[k], b = line[k + 1], ha = h[i[k]], hb = h[i[k + 1]], dx = b.x - a.x, dz = b.z - a.z, q = dx * dx + dz * dz || 1, half = 6;
    const lat = out[Math.round((a.z - AREA.z0) / M) * gx + Math.round((a.x - AREA.x0) / M)] / 100;
    if (Math.abs(lat - ha) > SINK + 0.35) continue;
    for (let v = Math.ceil((Math.min(a.z, b.z) - half - AREA.z0) / M); v <= Math.floor((Math.max(a.z, b.z) + half - AREA.z0) / M); v++) for (let u = Math.ceil((Math.min(a.x, b.x) - half - AREA.x0) / M); u <= Math.floor((Math.max(a.x, b.x) + half - AREA.x0) / M); u++) {
      const x = AREA.x0 + u * M, z = AREA.z0 + v * M, t = ((x - a.x) * dx + (z - a.z) * dz) / q;
      if (t < 0 || t >= 1) continue;
      const d = Math.abs((x - a.x) * -dz + (z - a.z) * dx) / Math.sqrt(q), s = Math.min(1, Math.max(0, (half - d) / 2));
      out[v * gx + u] += Math.round(((ha + (hb - ha) * t) * 100 - out[v * gx + u]) * s);
    }
  }
}
log(`lattice ${gx} × ${gz}; the road leaves the model by more than 0.6 m on ${((far / gx / gz) * 100).toFixed(2)} % of it`);
writeFileSync(path.join(work, 'height.bin'), Buffer.from(out.buffer));
writeFileSync(path.join(work, 'deck.bin'), Buffer.from(deck.buffer));
writeFileSync(path.join(work, 'profiles.json'), JSON.stringify({
  step: STEP, decks, ramps: [...ramps],
  y: edges.slice(0, streets).map((e) => [...profile[e.id].i].map((n) => Math.round(h[n] * 100))),
  half: edges.slice(0, streets).map((e) => [Math.round(profile[e.id].l * 10), Math.round(profile[e.id].r * 10)]),
  rails: rails.map((r) => ({ ...r, y: [...profile[streets + r.id].i].map((n) => Math.round(h[n] * 100)) })),
}));
{
  // bumps: where the road bends by more than 5 cm over 2 m
  const road = (u: number, v: number) => label[Math.min(nz - 1, v * 4) * nx + Math.min(nx - 1, u * 4)] === 1 && !deck[Math.min(nz - 1, v * 4) * nx + Math.min(nx - 1, u * 4)];
  const found: [number, number, number][] = [];
  let points = 0;
  for (let v = 1; v < gz - 1; v++) for (let u = 1; u < gx - 1; u++) {
    if (!road(u, v)) continue;
    points++;
    const k = v * gx + u;
    let d = 0;
    if (road(u - 1, v) && road(u + 1, v)) d = Math.abs(out[k - 1] - 2 * out[k] + out[k + 1]);
    if (road(u, v - 1) && road(u, v + 1)) d = Math.max(d, Math.abs(out[k - gx] - 2 * out[k] + out[k + gx]));
    if (d > 5) found.push([d, AREA.x0 + u * M, AREA.z0 + v * M]);
  }
  found.sort((a, b) => b[0] - a[0]);
  log(`${found.length} bumps over 5 cm, ${found.filter((f) => f[0] > 10).length} over 10 cm on ${points} points of road`);
  const shown: typeof found = [];
  for (const f of found) if (shown.length < 24 && shown.every((o) => Math.hypot(o[1] - f[1], o[2] - f[2]) > 25)) shown.push(f);
  console.log('   ', shown.map((f) => `${f[0]} cm (${f[1]}, ${f[2]})`).join(' | '));
}
let steep = 0, total = 0;
const worst: [number, string][] = [];
for (const e of edges) {
  if (e.cls === 'motorway' || e.cls === 'walk') continue;
  const { i, at } = profile[e.id];
  for (let k = 0; k + 1 < i.length; k++) {
    const g = Math.abs(h[i[k + 1]] - h[i[k]]) / Math.max(0.5, at[k + 1].s - at[k].s);
    total++;
    if (g > 0.15) steep++;
    if (g > (e.cls === 'rail' ? 0.06 : 0.22) && (e.cls === 'rail' || rank(e) >= 2)) worst.push([g, `${e.cls} ${e.name || '-'} level ${e.level} (${at[k].x.toFixed(0)}, ${at[k].z.toFixed(0)})`]);
  }
}
log(`${((steep / total) * 100).toFixed(2)} % steeper than 15 %`);
for (const [g, s] of worst.sort((a, b) => b[0] - a[0]).slice(0, 25)) console.log('   ', (g * 100).toFixed(0) + ' %', s);
