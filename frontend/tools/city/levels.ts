// Step 3: how high every street, track and motorway lies: a long profile each. The elevation model is a survey of the
// bare ground on a 5 m grid: it has no bridges, smears retaining walls and carries a decimetre of noise. A road has none
// of that, so its profile is the model's heights across its middle, smoothed along the network. On a bridge the
// surveyed deck counts where there is one (`bridges.ts`); without it the profile follows from both ends (the metres
// beside a bridge where the model has begun to fall into what is crossed are left out) and from the room that what
// passes below needs. The motorways are solved after the streets, by themselves.
//   CITY_SRC=… CITY_WORK=… npx tsx tools/city/levels.ts   → profiles.json, spans.json (every bridge, viaduct and tube as a
//                                                            strip), deck.bin (0.5 m: which bridge a road cell belongs to)
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { AREA } from './area';
import { Survey } from './bridges';
import { RANK, SLIM, STRAIGHT, TUBES, UNDERPASS, readRails, samples, type Edge, type Junction, type Rail } from './network';
import { Grid } from './raster';
import { Rows, System } from './solve';
import { SPAN, cuts, lay, outline, smoothed, type Cut, type Span } from './spans';

const src = process.env.CITY_SRC ?? '.', work = process.env.CITY_WORK ?? '.';
const t0 = performance.now(), log = (s: string) => console.log(((performance.now() - t0) / 1000).toFixed(1).padStart(6), s);
const CELL = 0.5, nx = (AREA.x1 - AREA.x0) / CELL, nz = (AREA.z1 - AREA.z0) / CELL;
const net = JSON.parse(readFileSync(path.join(work, 'network.json'), 'utf8')) as { edges: Edge[]; junctions: Junction[] };
const [whole, bridge, up] = ['whole.bin', 'bridge.bin', 'up.bin'].map((f) => new Grid(AREA.x0, AREA.z0, CELL, nx, nz, new Uint8Array(readFileSync(path.join(work, f)))));
const meta = JSON.parse(readFileSync(path.join(work, 'dem.json'), 'utf8')) as { x0: number; z0: number; cell: number; nx: number; nz: number };
const dem = new Float32Array(new Uint8Array(readFileSync(path.join(work, 'dem.f32'))).buffer);
const survey = Survey.load(work);
const bilinear = (g: Float32Array, w: number, h: number, u: number, v: number) => {
  const i = Math.min(w - 2, Math.max(0, Math.floor(u))), j = Math.min(h - 2, Math.max(0, Math.floor(v)));
  const a = Math.min(1, Math.max(0, u - i)), b = Math.min(1, Math.max(0, v - j)), k = j * w + i;
  return (g[k] * (1 - a) + g[k + 1] * a) * (1 - b) + (g[k + w] * (1 - a) + g[k + w + 1] * a) * b;
};
const ground = (x: number, z: number) => bilinear(dem, meta.nx, meta.nz, (x - meta.x0) / meta.cell, (z - meta.z0) / meta.cell);
const median = (v: number[]) => v.slice().sort((a, b) => a - b)[Math.floor(v.length / 2)];
/** how far an area reaches from a place in a direction (m) */
const cast = (g: Grid, x: number, z: number, dx: number, dz: number, max: number, step = 0.5) => {
  let last = 0;
  for (let t = 0; t <= max; t += step) {
    if (g.at(x + dx * t, z + dz * t) >= 128) last = t;
    else if (t - last > 0.8) break;
  }
  return last;
};

// ---- unknowns: one height every ~4 m of every street, one for all who meet at a junction
const STEP = 4;
/** the streets, and after them the railway's tracks (their junctions are nodes of their own) */
const streets = net.edges.length, rails: Rail[] = readRails(src);
const edges = [...net.edges, ...rails.map((r) => ({ ...r, id: streets + r.id, a: -r.a, b: -r.b, cls: 'rail' as const, way: 0, link: false, oneway: 0 as const, fwd: 0, back: 0, limit: 0 }))] as (Omit<Edge, 'cls'> & { cls: Edge['cls'] | 'rail'; tram?: boolean })[];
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
  else if (e.level === 0) for (const p of at) l.push(cast(whole, p.x, p.z, p.dz, -p.dx, 28)), r.push(cast(whole, p.x, p.z, -p.dz, p.dx, 28));
  profile.push({ i, at, l: l.length ? median(l) : 4, r: r.length ? median(r) : 4 });
}
/**
 * The strip of a bridge, a viaduct, a railway bridge or a tube, per sample: how far it reaches to the left and right (m),
 * by the survey's outline of it; and the samples between which there is no outline (there the strip is all there is).
 */
const strips = new Map<number, { l: number[]; r: number[]; free: [number, number][] }>();
const lanesOf = (e: { fwd: number; back: number }) => Math.max(1, e.fwd + e.back);
for (const e of edges) {
  const { at } = profile[e.id], even = (w: number) => ({ l: at.map(() => w), r: at.map(() => w), free: [] as [number, number][] });
  if (e.cls === 'rail') {
    if (e.level > 0) strips.set(e.id, even(2.2));
    continue;
  }
  if (e.level < 0 && TUBES.has(e.way)) strips.set(e.id, even(Math.max(3.85, lanesOf(e) * 1.625 + 0.6)));
  if (e.level <= 0 || e.cls === 'walk') continue;
  const fast = e.cls === 'motorway', half = fast ? lanesOf(e) * 1.625 + 1.35 : lanesOf(e) * 1.625 + (e.cls === 'lane' ? 0.4 : RANK[e.cls] >= 3 && !e.link ? 2.6 : 1), most = fast ? half + 3 : SLIM.has(e.way) ? half + 1 : 28;
  const found = at.map((p) => {
    for (const g of fast ? [up] : [bridge, whole]) if (g.at(p.x, p.z) >= 128 || (fast && g.at(p.x + p.dz, p.z - p.dx) >= 128 && g.at(p.x - p.dz, p.z + p.dx) >= 128)) return [cast(g, p.x, p.z, p.dz, -p.dx, most, 0.25), cast(g, p.x, p.z, -p.dz, p.dx, most, 0.25)];
    return null;
  });
  // (a side street's mouth, another bridge's outline beside it: what jumps off its usual width does not count)
  const side = (q: 0 | 1) => {
    const v = found.map((f) => (f ? f[q] : NaN)), known = v.filter((u) => !Number.isNaN(u)), m = known.length ? median(known) : half;
    return smoothed(v.map((u) => (Math.abs(u - m) > (fast ? 2.2 : 2) ? NaN : Math.max(u, fast ? half - 1 : 1.4))));
  };
  const l = side(0) ?? at.map(() => half), r = side(1) ?? at.map(() => half), free: [number, number][] = [];
  if (!fast) found.forEach((f, k) => {
    if (f) return;
    if (free.at(-1)?.[1] === k - 1) free.at(-1)![1] = k;
    else free.push([k, k]);
  });
  strips.set(e.id, { l, r, free });
  (profile[e.id].l = median(l)), (profile[e.id].r = median(r));
}
const N = px.length;
log(`${N} heights to find`);

// ---- what the elevation model says for them, and how far it can be believed
const want = new Float64Array(N), weight = new Float64Array(N), said = new Float64Array(N);
const bridgeEnds = new Set<number>(), tunnelEnds = new Set<number>();
for (const e of edges) if (e.level) for (const n of [nodeOf.get(e.a)!, nodeOf.get(e.b)!]) (e.level > 0 || STRAIGHT.has(e.way) ? bridgeEnds : tunnelEnds).add(n);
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
    said[i[k]] = d;
    if (e.cls === 'motorway') continue;
    if (e.level < 0) {
      // a road under ground: its roof and what covers it are 6.2 m, a street on a short bridge over it 5.3; passages for
      // walkers less. What lies over it is read beside it too: in an open cut the model shows the cut
      const cover = e.cls === 'walk' ? 3.6 : L < 40 ? 5.3 : 6.2, deep = Math.min(p.s, L - p.s) > 9 || L < 40;
      const over = Math.max(d, (ground(p.x - p.dz * 12, p.z + p.dx * 12) + ground(p.x + p.dz * 12, p.z - p.dx * 12)) / 2);
      if (deep) (want[i[k]] = over - cover), (weight[i[k]] = Math.max(weight[i[k]], 0.35));
      continue;
    }
    if (e.level > 0) continue;
    // next to a bridge the model has already begun to fall into what the bridge crosses (or to rise to the bridge)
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
  if (t.level >= 0 || !UNDERPASS.has(t.way) || STRAIGHT.has(t.way)) continue;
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

// ---- where a bridge ends the model has begun to fall into what the bridge crosses, over 10 to 40 m. Going away from
// the bridge its word counts from where it no longer climbs faster than a street does (where a street goes straight on
// under one: from where it no longer falls so fast)
type Way = { e: Any; fwd: boolean };
/** the way straight on from a junction, away from edge `last`, `reach` m far, over edges `ok` */
const onward = (last: Any, from: number, reach: number, ok: (e: Any) => boolean): Way[] => {
  const out: Way[] = [];
  let run = 0;
  const dir = (e: Any, j: number) => {
    const l = e.line, v = e.a === j ? [l[2] - l[0], l[3] - l[1]] : [l.at(-4)! - l.at(-2)!, l.at(-3)! - l.at(-1)!], n = Math.hypot(v[0], v[1]) || 1;
    return [v[0] / n, v[1] / n];
  };
  while (run < reach) {
    const back = dir(last, from);
    let next: Any | undefined, best = -0.75;
    for (const e of at.get(from)!) {
      if (e === last || !ok(e) || out.some((w) => w.e === e)) continue;
      const d = dir(e, from), c = d[0] * back[0] + d[1] * back[1];
      if (c < best) (best = c), (next = e);
    }
    if (!next) break;
    const fwd = next.a === from;
    out.push({ e: next, fwd });
    run += next.length;
    from = fwd ? next.b : next.a;
    last = next;
  }
  return out;
};
let dropped = 0;
for (const u of edges) {
  if ((u.level <= 0 && !STRAIGHT.has(u.way)) || u.cls === 'motorway' || u.cls === 'walk') continue;
  const way = u.level > 0 ? 1 : -1;
  for (const end of [u.a, u.b]) {
    // (a short bridge smears over less)
    const reach = Math.min(45, 14 + u.length), s: number[] = [], y: number[] = [], node: number[] = [];
    let run = 0;
    for (const { e, fwd } of onward(u, end, reach + 16, (e) => e.level === 0 && (e.cls === 'rail') === (u.cls === 'rail') && e.cls !== 'motorway')) {
      const p = profile[e.id];
      for (let q = 0; q < p.i.length; q++) {
        const k = fwd ? q : p.i.length - 1 - q;
        if (q === 0 && s.length) continue;
        s.push(run + (fwd ? p.at[k].s : e.length - p.at[k].s)), y.push(said[p.i[k]]), node.push(p.i[k]);
      }
      run += e.length;
    }
    let last = -1;
    for (let k = 0; k < s.length && s[k] <= reach; k++) {
      let m = k;
      while (m + 1 < s.length && s[m + 1] - s[k] <= 12.5) m++;
      if (s[m] - s[k] > 7 && (way * (y[m] - y[k])) / (s[m] - s[k]) > 0.1) last = s[k] + 5;
    }
    for (let k = 0; k < s.length; k++) if (s[k] <= last && weight[node[k]] > 0.004) (weight[node[k]] = 0.002), dropped++;
  }
}
log(`${dropped} heights beside bridges left out`);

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
        // (not to one that goes over it: the outline of the road holds both a bridge's end and the street below)
        if (weight[j[q]] < 0.01 || weight[j[q + 1]] < 0.01 || Math.abs(said[i[k]] - said[j[q]] * (1 - t) - said[j[q + 1]] * t) > 1.4) continue;
        (best = R), (near = d), (tie = [j[q], j[q + 1], t]);
      }
      if (tie) tk.push(i[k]), tp.push(tie[0]), tq.push(tie[1]), tt.push(tie[2]);
    }
  }
}
log(`${tk.length} heights tied to a bigger street's`);


// ---- min Σ w (h − want)² + λ Σ (second differences)² + ties + what bounds demand: conjugate gradients.
// (a way under ground that is closed is not built: it does not pull at the street above that leads to it)
const closed = (e: Any) => e.level < 0 && e.cls !== 'rail' && !UNDERPASS.has(e.way) && !TUBES.has(e.way);
const smooth = (e: Any) => (e.cls === 'motorway' ? 5000 : e.cls === 'rail' ? 2500 : rank(e) >= 4 ? 260 : rank(e) === 3 ? 110 : 40);
/** second differences along edges and straight on over their junctions (with their real lengths, scaled to STEP) */
function bending(ok: (e: Any) => boolean) {
  const out = new Rows();
  const put = (a: number, b: number, c: number, l: number) => {
    const u = Math.max(0.8, Math.hypot(px[a] - px[b], pz[a] - pz[b])), v = Math.max(0.8, Math.hypot(px[c] - px[b], pz[c] - pz[b])), m = (u + v) / 2, ka = (STEP / u) * (STEP / m), kc = (STEP / v) * (STEP / m);
    out.put([a, b, c], [ka, -ka - kc, kc], 0, l);
  };
  for (const e of edges) if (ok(e)) for (let k = 1, { i } = profile[e.id]; k + 1 < i.length; k++) put(i[k - 1], i[k], i[k + 1], smooth(e));
  for (const [j, all] of at) {
    const c = nodeOf.get(j)!, list = all.filter(ok);
    for (let p = 0; p < list.length; p++) for (let q = p + 1; q < list.length; q++) {
      const e = list[p], f = list[q], pi = profile[e.id].i, qi = profile[f.id].i, a = e.a === j ? pi[1] : pi[pi.length - 2], b = f.a === j ? qi[1] : qi[qi.length - 2];
      const ux = px[a] - px[c], uz = pz[a] - pz[c], vx = px[b] - px[c], vz = pz[b] - pz[c], n = Math.hypot(ux, uz) * Math.hypot(vx, vz) || 1;
      if ((ux * vx + uz * vz) / n < -0.85) put(a, c, b, Math.min(smooth(e), smooth(f)));
    }
  }
  return out;
}
// ---- what passes over what
interface Cross {
  over: number;
  under: number;
  /** the samples before the crossing on both, and how far on it is */
  p: number;
  u: number;
  q: number;
  v: number;
  x: number;
  z: number;
}
const crossings: Cross[] = [];
{
  const S = 24, W = 1024, cells = new Map<number, [number, number][]>();
  const each = (e: Any, k: number, f: (c: number) => void) => {
    const { at: p } = profile[e.id], a = p[k], b = p[k + 1];
    for (let j = Math.floor(Math.min(a.z, b.z) / S); j <= Math.floor(Math.max(a.z, b.z) / S); j++) for (let i = Math.floor(Math.min(a.x, b.x) / S); i <= Math.floor(Math.max(a.x, b.x) / S); i++) f((j + 400) * W + i + 400);
  };
  const usable = (e: Any) => !closed(e) && !(e.cls === 'rail' && e.level < 0);
  for (const e of edges) if (usable(e)) for (let k = 0; k + 1 < profile[e.id].i.length; k++) each(e, k, (c) => void (cells.get(c) ?? cells.set(c, []).get(c)!).push([e.id, k]));
  const seen = new Set<string>();
  for (const e of edges) if (usable(e)) for (let k = 0; k + 1 < profile[e.id].i.length; k++) each(e, k, (c) => {
    const a = profile[e.id].at[k], b = profile[e.id].at[k + 1], ax = b.x - a.x, az = b.z - a.z;
    for (const [f, q] of cells.get(c)!) {
      const o = edges[f];
      if (o.level > e.level || (o.level === e.level && (o.cls === 'rail') === (e.cls === 'rail')) || (o.level === e.level && o.cls === 'rail')) continue;
      const s = profile[f].at[q], t = profile[f].at[q + 1], bx = t.x - s.x, bz = t.z - s.z, D = ax * bz - az * bx;
      if (Math.abs(D) < 1e-6) continue;
      const u = ((s.x - a.x) * bz - (s.z - a.z) * bx) / D, v = ((s.x - a.x) * az - (s.z - a.z) * ax) / D;
      if (u < 0 || u > 1 || v < 0 || v > 1 || seen.has(`${e.id}/${k}/${f}/${q}`)) continue;
      seen.add(`${e.id}/${k}/${f}/${q}`);
      // (a bridge's own end is no crossing)
      const cx = a.x + ax * u, cz = a.z + az * u, met = e.a === o.a || e.a === o.b ? nodeOf.get(e.a) : undefined, met2 = e.b === o.a || e.b === o.b ? nodeOf.get(e.b) : undefined;
      if ([met, met2].some((j) => j !== undefined && Math.hypot(px[j] - cx, pz[j] - cz) < 12)) continue;
      crossings.push({ over: e.id, p: k, u, under: f, q, v, x: a.x + ax * u, z: a.z + az * u });
    }
  });
}
const ends = (c: Cross) => {
  const o = profile[c.over].i, w = profile[c.under].i;
  return { n: [o[c.p], o[c.p + 1], w[c.q], w[c.q + 1]], c: [1 - c.u, c.u, c.v - 1, -c.v] };
};
/** the least difference between the road or rail above and the one below (m): what drives there and what carries the upper one */
const room = (o: Any, w: Any) => {
  if (w.cls === 'rail') return (o.cls === 'motorway' ? 7.6 : o.cls === 'rail' ? 6.4 : o.cls === 'walk' ? 5.6 : 5.9) - (w.tram ? 0.6 : 0);
  const tall = Math.min(4.8, w.height ?? (rank(w) >= 3 ? 4.7 : w.cls === 'street' ? 4.2 : w.cls === 'lane' ? 3.2 : 2.6));
  return tall + (o.cls === 'motorway' ? 2.3 : o.cls === 'rail' ? 1 : o.cls === 'walk' ? 0.5 : o.length > 60 ? 1.1 : 0.8);
};

/** the samples along an edge and what goes on from it, within `reach` of sample `k` */
const around = (e: Any, k: number, reach: number) => {
  const out: [Any, number][] = [], s = profile[e.id].at[k].s;
  profile[e.id].at.forEach((p, q) => Math.abs(p.s - s) <= reach && out.push([e, q]));
  for (const [j, left] of [[e.a, reach - s], [e.b, reach - e.length + s]]) if (left > 0) for (const w of onward(e, j, left, (f) => f.level === e.level && (f.cls === 'rail') === (e.cls === 'rail')).slice(0, 4)) {
    profile[w.e.id].at.forEach((p, q) => (w.fwd ? p.s : w.e.length - p.s) <= left && out.push([w.e, q]));
  }
  return out;
};

/**
 * What lies side by side on one deck: for the samples of the edges `ok`, the nearest other one of them that runs along
 * with it so close that their strips touch (`gap` m apart at most); with `all` every such one. `side`: on which side of
 * the edge it lies (0 left, 1 right), `own` and `other`: how far either strip reaches towards the other's line
 */
const besides = (ok: (e: Any) => boolean, same: (a: Any, b: Any) => boolean, gap: number, all = false) => {
  const S = 32, cells = new Map<number, [number, number][]>(), key = (x: number, z: number) => (Math.floor(z / S) + 512) * 1024 + Math.floor(x / S) + 512, out: { n: number; a: number; b: number; t: number; e: Any; f: Any; k: number; d: number; side: 0 | 1; own: number; other: number }[] = [];
  const list = edges.filter(ok);
  for (const e of list) profile[e.id].at.forEach((p, k) => k + 1 < profile[e.id].at.length && (cells.get(key(p.x, p.z)) ?? cells.set(key(p.x, p.z), []).get(key(p.x, p.z))!).push([e.id, k]));
  for (const e of list) profile[e.id].at.forEach((p, k) => {
    const best = new Map<number, { q: number; t: number; d: number; side: 0 | 1; own: number; other: number }>();
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) for (const [f, q] of cells.get(key(p.x + a * S, p.z + b * S)) ?? []) {
      if (f === e.id || !same(e, edges[f])) continue;
      const A = profile[f].at[q], B = profile[f].at[q + 1], dx = B.x - A.x, dz = B.z - A.z, l2 = dx * dx + dz * dz || 1, t = ((p.x - A.x) * dx + (p.z - A.z) * dz) / l2;
      if (t < -0.01 || t > 1.01 || Math.abs(dx * p.dx + dz * p.dz) / Math.sqrt(l2) < 0.85) continue;
      const off = (A.x + dx * t - p.x) * -p.dz + (A.z + dz * t - p.z) * p.dx, s = strips.get(e.id)!, o = strips.get(f)!, back = dx * p.dx + dz * p.dz < 0 ? -1 : 1;
      const own = off > 0 ? s.r[k] : s.l[k], other = off * back > 0 ? o.l[q] : o.r[q];
      if (Math.abs(off) - own - other > gap) continue;
      if (!best.has(f) || best.get(f)!.d > Math.abs(off)) best.set(f, { q, t, d: Math.abs(off), side: off > 0 ? 1 : 0, own, other });
    }
    for (const [f, m] of [...best].sort((a, b) => a[1].d - b[1].d).slice(0, all ? undefined : 1)) out.push({ n: profile[e.id].i[k], a: profile[f].i[m.q], b: profile[f].i[m.q + 1], t: m.t, e, f: edges[f], k, d: m.d, side: m.side, own: m.own, other: m.other });
  });
  return out;
};
const apartBy = (p: { n: number; a: number; b: number; t: number }) => Math.abs(h[p.n] - h[p.a] * (1 - p.t) - h[p.b] * p.t);

// ---- the streets and tracks
const isStreet = (e: Any) => e.cls !== 'motorway' && !closed(e);
const h = new Float64Array(N), rows = bending(isStreet);
for (let q = 0; q < tk.length; q++) rows.put([tk[q], tp[q], tq[q]], [1, tt[q] - 1, -tt[q]], 0, TIE);
for (let n = 0; n < N; n++) h[n] = weight[n] > 0.01 ? want[n] : ground(px[n], pz[n]);
/** a bound: Σ c · h ≥ least, a demand of `to` that weighs nothing until a solution breaks it */
interface Bound {
  to: Rows;
  row: number;
  n: number[];
  c: number[];
  least: number;
  w: number;
}
const bounds: Bound[] = [], limits = new Rows();
const bound = (list: Bound[], to: Rows, n: number[], c: number[], least: number, w: number) => (list.push({ row: to.b.length, to, n, c, least, w }), to.put(n, c, least + 0.02, 0));
const height = (n: number[], c: number[]) => n.reduce((s, k, q) => s + c[q] * h[k], 0);
for (const c of crossings) {
  const o = edges[c.over], w = edges[c.under], { n, c: k } = ends(c);
  if (o.cls !== 'motorway' && w.cls !== 'motorway' && o.level !== w.level) bound(bounds, limits, n, k, room(o, w), 2);
}
// (a deck does not lie under the ground)
for (const e of edges) if (e.level > 0 && e.cls !== 'motorway') for (const n of profile[e.id].i.slice(1, -1)) bound(bounds, limits, [n], [1], said[n] - 0.05, e.cls === 'rail' ? 0.02 : 0.6);
const flat = new Rows(), gates = crossings.filter((c) => edges[c.over].cls !== 'motorway' && edges[c.under].cls !== 'motorway' && edges[c.over].level === edges[c.under].level);
for (const c of gates) flat.put(ends(c).n, ends(c).c, 0, 0);
// (the two carriageways of one bridge)
const halves = new Rows(), pairs = besides((e) => e.level > 0 && e.cls !== 'rail' && strips.has(e.id) && e.cls !== 'motorway', (a, b) => a.level === b.level && a.name === b.name && a.name !== '', 2.5);
for (const p of pairs) halves.put([p.n, p.a, p.b], [1, p.t - 1, -p.t], 0, 0);
// (tracks side by side on one bed)
const beds = new Rows(), abreast: { n: number; a: number; b: number; t: number }[] = [];
{
  const S = 16, cells = new Map<number, [number, number][]>(), key = (x: number, z: number) => (Math.floor(z / S) + 512) * 1024 + Math.floor(x / S) + 512, list = edges.filter((e) => e.cls === 'rail' && e.level === 0);
  for (const e of list) profile[e.id].at.forEach((p, k) => k + 1 < profile[e.id].at.length && (cells.get(key(p.x, p.z)) ?? cells.set(key(p.x, p.z), []).get(key(p.x, p.z))!).push([e.id, k]));
  for (const e of list) profile[e.id].at.forEach((p, k) => {
    for (const side of [1, -1]) {
      let best: (typeof abreast)[number] | null = null, near = 5.6;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) for (const [f, q] of cells.get(key(p.x + a * S, p.z + b * S)) ?? []) {
        if (f === e.id || !!edges[f].tram !== !!e.tram) continue;
        const A = profile[f].at[q], B = profile[f].at[q + 1], dx = B.x - A.x, dz = B.z - A.z, l2 = dx * dx + dz * dz || 1, t = ((p.x - A.x) * dx + (p.z - A.z) * dz) / l2;
        if (t < -0.01 || t > 1.01 || Math.abs(dx * p.dx + dz * p.dz) / Math.sqrt(l2) < 0.97) continue;
        const off = ((A.x + dx * t - p.x) * -p.dz + (A.z + dz * t - p.z) * p.dx) * side;
        if (off > 0.05 && off < near) (near = off), (best = { n: profile[e.id].i[k], a: profile[f].i[q], b: profile[f].i[q + 1], t });
      }
      if (best) abreast.push(best), beds.put([best.n, best.a, best.b], [1, best.t - 1, -best.t], 0, 0);
    }
  });
}
const system = new System([rows, limits, flat, halves, beds], px, pz);
log(`${crossings.length} crossings on two levels; ${(system.size / 1e6).toFixed(1)} million numbers to a solution`);
system.solve(want, weight, h);
{
  // a track climbs far less than the model does where a street's deck, a forecourt or a station lies over it: what the
  // model shows well over the track's own course is none of its ground
  const own = weight.slice(), tracks = edges.filter((e) => e.cls === 'rail' && e.level === 0).flatMap((e) => [...profile[e.id].i]).filter((n) => own[n] > 0.004);
  let left = 0;
  for (let round = 0; round < 5; round++) {
    left = 0;
    for (const n of tracks) (weight[n] = said[n] - h[n] > (round < 2 ? 1 : 0.6) ? 0.002 : own[n]), (left += weight[n] < own[n] ? 1 : 0);
    system.solve(want, weight, h);
  }
  log(`${left} of ${tracks.length} heights along the tracks are of something that lies over them`);
}
let two = 0;
pairs.forEach((p, k) => apartBy(p) < 2 && ((halves.w[k] = TIE), two++));
let level = 0;
abreast.forEach((p, k) => apartBy(p) < 1.3 && ((beds.w[k] = 2), level++));
system.solve(want, weight, h);
log(`profiles solved; ${two} of ${pairs.length} heights tied to the other half of their bridge, ${level} of ${abreast.length} to the track beside`);
// (a bridge that the model does not know as one, over a passage or a covered stream, lies as it says)
for (const e of edges) if (e.level > 0 && e.cls !== 'motorway' && e.cls !== 'rail') {
  const { i } = profile[e.id], near = [...i].filter((n) => Math.abs(said[n] - h[n]) < 0.9);
  if (i.length > 2 && near.length > 0.85 * i.length) for (const n of near) if (weight[n] < 0.5) (want[n] = said[n]), (weight[n] = 0.5);
}
// (the surveyed decks near where the ends of a bridge put it: one further off is another bridge over or under it)
let surveyed = 0;
const believed = new Set<number>();
for (const e of edges) {
  if (e.level <= 0 || e.cls === 'motorway') continue;
  const { i, at: line } = profile[e.id], w = e.cls === 'rail' ? [-1, 0, 1] : e.cls === 'walk' ? [-0.8, 0, 0.8] : [-3, -1.5, 0, 1.5, 3], got: [number, number][] = [];
  for (let k = 0; k < i.length; k++) {
    const v: number[] = [];
    for (const o of w) for (const f of survey.at(line[k].x - line[k].dz * o, line[k].z + line[k].dx * o, (kind) => kind === 'top')) if (Math.abs(f.y - h[i[k]]) < 6) {
      v.push(f.y);
      break;
    }
    if (v.length > w.length / 2) got.push([k, median(v)]);
  }
  if (got.length < 3 || got.length < i.length / 3) continue;
  // (a railway's girders and walls stand a metre or two over its rails: it is asked only where the profile is far off)
  const off = median(got.map(([k, y]) => y - h[i[k]]));
  if (e.cls === 'rail' && Math.abs(off) < 2.4) continue;
  for (const [k, y] of got) {
    const v = e.cls === 'rail' ? y - 0.8 : y;
    // (kerbs and pavements beside the lanes: a few centimetres; one that jumps is a step in the survey)
    (want[i[k]] = v), (weight[i[k]] = Math.max(weight[i[k]], e.cls === 'rail' ? 0.3 : 20)), surveyed++, believed.add(i[k]);
  }
}
system.solve(want, weight, h);
log(`${surveyed} heights from surveyed bridges`);
/** rounds of solving, each with the bounds that the one before broke */
const bounded = (system: System, bounds: Bound[], want: Float64Array, weight: Float64Array) => {
  for (let round = 0; ; round++) {
    let changed = 0, held = 0;
    for (const b of bounds) {
      const on = height(b.n, b.c) < b.least ? b.w : 0;
      if (on !== b.to.w[b.row]) (b.to.w[b.row] = on), changed++;
      if (on) held++;
    }
    if (!changed || round === 14) return `${held} of ${bounds.length} bounds hold after ${round} rounds${changed ? ` (${changed} still changing)` : ''}`;
    system.solve(want, weight, h);
  }
};
{
  let level = 0;
  // under a bridge the model shows what stands beside it, banks and walls: where that leaves no room it does not count
  let masked = 0;
  for (const c of crossings) {
    const o = edges[c.over], w = edges[c.under], { n, c: k } = ends(c);
    if (o.cls === 'motorway' || o.level <= w.level || w.level || height(n, k) > room(o, w) - 0.2) continue;
    const top = height(n.slice(0, 2), k.slice(0, 2)) - room(o, w), reach = profile[c.over].l + profile[c.over].r + 8;
    for (const [e, p] of around(w, c.q, reach)) {
      const j = profile[e.id].i[p];
      if (said[j] > top + 0.2 && weight[j] > 0.004) (weight[j] = 0.003), masked++;
    }
  }
  log(`${masked} heights under bridges left out`);
  system.solve(want, weight, h);
  gates.forEach((c, k) => {
    // a level crossing: the street lies as the rails do (one far over the other: the map does not call it a bridge)
    // (a tram's tracks always lie in the street)
    if (Math.abs(height(ends(c).n, ends(c).c)) < 1.6 || edges[c.over].tram) (flat.w[k] = TIE), level++;
    else console.log(`     no level crossing at (${c.x.toFixed(0)}, ${c.z.toFixed(0)}): ${edges[c.over].name} ${height(ends(c).n, ends(c).c).toFixed(1)} m over ${edges[c.under].name}`);
  });
  for (const b of bounds) if (b.n.length === 1 && believed.has(b.n[0])) b.least = -Infinity;
  log(`${bounded(system, bounds, want, weight)}; ${level} level crossings`);
}
// ---- the motorways: held by the streets they leave and join, by the survey, on the ground by the model; else as high up
// as such a road is built (a second and third level over streets, a first over a valley)
/**
 * Ramps out of a closed tunnel in the middle of a street, on the ground as far as their viaduct: by the model that begins
 * two metres down in their cut, and the ground would lie over it. They are up to the street beside them by there.
 */
const RISING = new Set([190617385, 190617387]);
{
  const want2 = new Float64Array(N), weight2 = new Float64Array(N), fixed = new Set<number>(), high: Bound[] = [], limits2 = new Rows();
  // (the streets lie as they were found, those that only pass below too)
  for (const e of edges) if (isStreet(e)) for (const n of profile[e.id].i) fixed.add(n), (want2[n] = h[n]), (weight2[n] = 1e4);
  const mine = (e: Any) => e.cls === 'motorway' && (e.level >= 0 || TUBES.has(e.way)), UP = [0, 8.5, 11, 17];
  for (const e of edges) {
    if (!mine(e)) continue;
    const { i, at: line } = profile[e.id];
    for (let k = 0; k < i.length; k++) {
      const n = i[k], v: number[] = [], p = line[k], land = ground(p.x, p.z), end = Math.min(p.s, e.length - p.s);
      // (a tube under what the model knows there: 6 m for its roof and the ground over it)
      const guess = e.level < 0 ? land - 6 : land + UP[Math.min(3, e.level)];
      h[n] = fixed.has(n) ? h[n] : guess;
      for (const o of [-3, 0, 3]) for (const f of survey.at(p.x - p.dz * o, p.z + p.dx * o, (kind) => kind === 'top')) if (f.y > land + 3) {
        v.push(f.y);
        break;
      }
      if (fixed.has(n)) continue;
      if (e.level > 0 && v.length > 1) (want2[n] = median(v)), (weight2[n] = 1);
      else if (e.level) weight2[n] < 0.001 && ((want2[n] = guess), (weight2[n] = e.level < 0 && end < 16 ? 0 : 0.0015));
      else if (weight2[n] < 1) (want2[n] = said[n]), (weight2[n] = RISING.has(e.way) ? (k ? 0.0004 : 0.004) : end < 12 ? 0.004 : 1);
    }
  }
  for (const e of edges) if (RISING.has(e.way)) for (const [node, k] of [[e.a, 0], [e.b, profile[e.id].i.length - 1]] as const) {
    if (at.get(node)!.every((o) => o.level < 1)) continue;
    const p = profile[e.id].at[k], n = profile[e.id].i[k];
    let best = 20;
    for (const o of edges) if (isStreet(o) && !o.level) profile[o.id].at.forEach((q, i) => {
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < best) (best = d), (want2[n] = h[profile[o.id].i[i]]), (weight2[n] = 1);
    });
    log(`a ramp out of a tunnel is up to the street by its viaduct: ${want2[n].toFixed(2)} (${p.x.toFixed(0)}, ${p.z.toFixed(0)}), the model says ${said[n].toFixed(2)}`);
  }
  for (const c of crossings) {
    const o = edges[c.over], w = edges[c.under], { n, c: k } = ends(c), all = [...n.slice(0, 2), ...n.slice(2)];
    if (o.level <= w.level || all.every((q) => fixed.has(q))) continue;
    if (o.cls === 'motorway' ? mine(o) && (w.cls !== 'motorway' || mine(w)) : TUBES.has(w.way)) bound(high, limits2, n, k, room(o, w), 2);
  }
  // both ways of it on one viaduct, a ramp as long as it runs beside the road it leaves: at one height
  const close = new Map<number, Set<number>>();
  const meets = (a: Any, b: Any) => {
    let s = close.get(a.id);
    if (!s) {
      s = new Set([a.id]);
      let front = [a];
      for (let round = 0; round < 3; round++) front = front.flatMap((e) => [...at.get(e.a)!, ...at.get(e.b)!]).filter((e) => mine(e) && !s!.has(e.id) && (s!.add(e.id), true));
      close.set(a.id, s);
    }
    return s.has(b.id);
  };
  const beds = new Rows(), pairs2 = besides((e) => mine(e) && e.level > 0, (a, b) => (a.name === b.name && a.name !== '' && !a.link && !b.link) || meets(a, b), 2.5);
  for (const p of pairs2) beds.put([p.n, p.a, p.b], [1, p.t - 1, -p.t], 0, 0);
  const system = new System([bending(mine), limits2, beds], px, pz);
  system.solve(want2, weight2, h);
  bounded(system, high, want2, weight2);
  let tied = 0;
  const far: string[] = [];
  pairs2.forEach((p, k) => {
    if (apartBy(p) < (p.e.name === p.f.name && !p.e.link && !p.f.link ? 8 : 3)) (beds.w[k] = TIE), tied++;
    else if (p.k % 6 === 0) far.push(`${p.e.id}/${p.f.id} ${apartBy(p).toFixed(1)} m (${px[p.n].toFixed(0)}, ${pz[p.n].toFixed(0)})`);
  });
  system.solve(want2, weight2, h);
  log(`motorways: ${bounded(system, high, want2, weight2)}; ${tied} of ${pairs2.length} heights tied to the strip beside; still ${pairs2.filter((p, k) => beds.w[k] && apartBy(p) > 0.3).length} over 0.3 m apart; not tied: ${far.join(', ')}`);
}

// ---- a ramp that has left its viaduct in height but not yet in plan: both strips end between their lines (what lies more
// than a storey over the other crosses it)
{
  const cuts: [number[], number, number][] = [];
  for (const p of besides((e) => strips.has(e.id) && e.level > 0, (a, b) => (a.cls === 'rail') === (b.cls === 'rail') && (a.cls === 'motorway') === (b.cls === 'motorway'), -0.15, true)) {
    const d = apartBy(p), s = strips.get(p.e.id)!;
    if (d >= 0.5 && d < 4.5) cuts.push([p.side ? s.r : s.l, p.k, Math.max(1.2, ((p.d - 0.1) * p.own) / (p.own + p.other))]);
  }
  for (const [side, k, w] of cuts) side[k] = Math.min(side[k], w);
  // (what sticks out for a sample or two is no road: there only no neighbour was found)
  for (const [id, s] of strips) if (edges[id].cls === 'motorway') for (const side of [s.l, s.r]) {
    const n = side.length, was = side.slice(), least = (k: number) => Math.min(was[k], was[k + 1], was[k + 2]);
    if (n > 4) for (let k = 0; k < n; k++) side[k] = Math.max(...[k - 2, k - 1, k].filter((q) => q >= 0 && q + 2 < n).map(least));
  }
  log(`${cuts.length} places where a strip ends at the one beside it, which lies higher or lower`);
}

// ---- a street on the ground beside a bridge's end, already lower than it (the survey's outline knows one road there):
// the bridge ends at that street's edge
{
  const S = 32, cells = new Map<number, [Any, number][]>(), key = (x: number, z: number) => (Math.floor(z / S) + 512) * 1024 + Math.floor(x / S) + 512;
  for (const e of edges) if (e.level === 0 && isStreet(e) && e.cls !== 'walk' && e.cls !== 'rail') profile[e.id].at.forEach((p, k) => (cells.get(key(p.x, p.z)) ?? cells.set(key(p.x, p.z), []).get(key(p.x, p.z))!).push([e, k]));
  let n = 0;
  for (const [id, s] of strips) {
    const e = edges[id];
    if (e.level <= 0 || e.cls === 'rail' || e.cls === 'motorway') continue;
    profile[id].at.forEach((p, k) => {
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) for (const [f, q] of cells.get(key(p.x + a * S, p.z + b * S)) ?? []) {
        const o = profile[f.id].at[q], dx = o.x - p.x, dz = o.z - p.z, off = dx * -p.dz + dz * p.dx, dy = Math.abs(h[profile[id].i[k]] - h[profile[f.id].i[q]]), side = off > 0 ? s.r : s.l, w = Math.max(1.2, Math.abs(off) - lanesOf(f) * 1.625 - 0.6);
        if (Math.abs(dx * p.dx + dz * p.dz) > 3 || Math.abs(o.dx * p.dx + o.dz * p.dz) < 0.85 || dy < 0.5 || dy > 4.5 || side[k] <= w) continue;
        (side[k] = w), n++;
      }
    });
  }
  log(`${n} places where a bridge ends at a lower street beside it`);
}

// ---- bridges: the road cells they carry (0.5 m), taken out of the ground
const deck = new Uint16Array(nx * nz), decks: number[] = [], spans: Span[] = [];
for (const [id, { l, r, free }] of strips) {
  const e = edges[id], dm = (v: number[]) => v.map((q) => Math.round(q * 10));
  spans.push({
    t: e.cls === 'rail' ? SPAN.rail : e.level < 0 ? SPAN.tube : e.cls === 'motorway' ? SPAN.viaduct : SPAN.deck, edge: e.cls === 'rail' ? id - streets : id, level: e.level, a: Math.abs(e.a), b: Math.abs(e.b),
    y: [...profile[id].i].map((n) => Math.round(h[n] * 100)), l: dm(l), r: dm(r), ...(free.length ? { free } : {}),
  });
}
{
  const one = whole.like(), laid = spans.map((s) => lay(s, edges[s.t === SPAN.rail ? s.edge + streets : s.edge].line)), mm = (v: number) => Math.round(v * 1e5) / 1e5;
  cuts(laid).forEach((c, k) => (spans[k].cut = laid[k].cut = c.map((q) => ({ x: mm(q.x), z: mm(q.z), dx: mm(q.dx), dz: mm(q.dz), on: q.on })) as [Cut, Cut]));
  for (const s of laid) {
    if (s.t !== SPAN.deck) continue;
    const e = edges[s.edge], ring = outline(s, 0, undefined, 0.6);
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
log(`${decks.length} bridge edges, ${spans.length} spans`);

writeFileSync(path.join(work, 'spans.json'), JSON.stringify(spans));
writeFileSync(path.join(work, 'deck.bin'), Buffer.from(deck.buffer));
writeFileSync(path.join(work, 'profiles.json'), JSON.stringify({
  step: STEP, decks, ramps: [...ramps],
  y: edges.slice(0, streets).map((e) => [...profile[e.id].i].map((n) => Math.round(h[n] * 100))),
  half: edges.slice(0, streets).map((e) => [Math.round(profile[e.id].l * 10), Math.round(profile[e.id].r * 10)]),
  rails: rails.map((r) => ({ ...r, y: [...profile[streets + r.id].i].map((n) => Math.round(h[n] * 100)) })),
  crossings: crossings.map((c) => ({ ...c, over: c.over < streets ? c.over : -1 - edges[c.over].id + streets, under: c.under < streets ? c.under : -1 - edges[c.under].id + streets, room: Math.round(height(ends(c).n, ends(c).c) * 100) })),
}));
let steep = 0, total = 0;
const worst: [number, string][] = [];
for (const e of edges) {
  if (e.cls === 'walk' || closed(e) || (e.cls === 'rail' && e.level < 0)) continue;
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
