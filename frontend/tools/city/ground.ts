// Step 2: what the ground is, on a 0.5 m grid over the whole area: carriageway, pavement, islands.
// Where PLATEAU surveyed the parts of the road (LOD2: the quarters round Shinjuku, Takadanobaba, Shin-Okubo, Iidabashi,
// Yotsuya) its areas are used as they are. Elsewhere only the whole road's outline is known: there every way's
// cross-section is measured on it, the pavements are taken off the sides by the road's width and lanes as Tokyo builds
// them, and the corners get their fillets by closing the shape.
//   CITY_SRC=… CITY_WORK=… npx tsx tools/city/ground.ts     → ground.bin (one byte a cell: LABEL), share.bin, all.bin,
//   whole.bin, up.bin (the expressway's viaducts), bridge.bin (the surveyed outlines of other bridges), network.json
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { AREA } from './area';
import { chains, runs } from './edges';
import { layMedians, medians } from './medians';
import { RANK, readNetwork, samples, type Edge } from './network';
import type { RawBuilding, RoadArea } from './plateau';
import { Grid, distance } from './raster';

export const CELL = 0.5;
export const LABEL = { lot: 0, road: 1, pavement: 2, island: 3 } as const;

const src = process.env.CITY_SRC ?? '.', work = process.env.CITY_WORK ?? '.';
const nx = (AREA.x1 - AREA.x0) / CELL, nz = (AREA.z1 - AREA.z0) / CELL;
const grid = () => new Grid(AREA.x0, AREA.z0, CELL, nx, nz);
const lines = function* <T>(f: string) {
  const b = readFileSync(path.join(work, f));
  let i = 0;
  while (i < b.length) {
    let j = b.indexOf(10, i);
    if (j < 0) j = b.length;
    if (j > i) yield JSON.parse(b.toString('utf8', i, j)) as T;
    i = j + 1;
  }
};
const t0 = performance.now(), log = (s: string) => console.log(((performance.now() - t0) / 1000).toFixed(1).padStart(6), s);

// ---- the survey
const whole = grid(), road = grid(), pavement = grid(), island = grid(), bridge = grid(), fast: RoadArea[] = [];
/** which grid a part of a road belongs to, by the survey's codes */
const partOf = (kind: number) => (kind === 2000 || kind === 2010 || kind === 2020 ? pavement : kind >= 3000 && kind < 6000 ? island : road);
for (const a of lines<RoadArea>('roadareas.ndjson')) {
  if (a.express) fast.push(a);
  else if (a.lod === 1) {
    whole.fill(a.ring, a.holes);
    // (what the survey calls a bridge or a viaduct: the outline of its deck)
    if (a.built === 2 || a.built === 3 || a.built === 7) bridge.fill(a.ring, a.holes);
  } else if (a.lod === 2) partOf(a.kind).fill(a.ring, a.holes);
}
log('survey filled');
const { edges, junctions } = readNetwork(src);
log(`${edges.length} edges, ${junctions.size} junctions`);
// The survey draws the expressway as a road like any other, wherever it runs. What of it stands on piers or runs in a tube
// (it says which: `built` 6) is not the ground: there the land (or the river, or the street the survey left out below) goes on. Its outline is kept:
// it says how wide the viaducts and their ramps are.
const up = grid();
{
  const S = 32, cells = new Map<number, { x: number; z: number; level: number }[]>(), key = (x: number, z: number) => Math.floor(z / S) * 4096 + Math.floor(x / S);
  for (const e of edges) if (e.cls === 'motorway' && e.level >= 0) for (const p of samples(e.line, 3)) (cells.get(key(p.x, p.z)) ?? cells.set(key(p.x, p.z), []).get(key(p.x, p.z))!).push({ x: p.x, z: p.z, level: e.level });
  const levelAt = (x: number, z: number) => {
    let best = 48 * 48, level = 1;
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) for (const q of cells.get(key(x + a * S, z + b * S)) ?? []) {
      const d = (q.x - x) ** 2 + (q.z - z) ** 2;
      if (d < best) (best = d), (level = q.level);
    }
    return level;
  };
  const known = new Map<number, number>(), count = [0, 0];
  for (const a of fast) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let q = 0; q < a.ring.length; q += 2) (x0 = Math.min(x0, a.ring[q])), (x1 = Math.max(x1, a.ring[q])), (z0 = Math.min(z0, a.ring[q + 1])), (z1 = Math.max(z1, a.ring[q + 1]));
    const i0 = Math.max(0, Math.floor((x0 - AREA.x0) / CELL)), i1 = Math.min(nx - 1, Math.floor((x1 - AREA.x0) / CELL)), j0 = Math.max(0, Math.floor((z0 - AREA.z0) / CELL)), j1 = Math.min(nz - 1, Math.floor((z1 - AREA.z0) / CELL));
    if (i1 < i0 || j1 < j0 || a.lod === 3 || a.built === 5 || a.built === 6) continue;
    const g = new Grid(AREA.x0 + i0 * CELL, AREA.z0 + j0 * CELL, CELL, i1 - i0 + 1, j1 - j0 + 1);
    g.fill(a.ring, a.holes);
    for (let j = 0, q = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++, q++) {
      if (!g.data[q]) continue;
      const k = (j0 + j) * nx + i0 + i;
      let level = known.get(k);
      if (level === undefined) known.set(k, (level = levelAt(g.x0 + (i + 0.5) * CELL, g.z0 + (j + 0.5) * CELL)));
      if (a.lod === 1) count[level ? 1 : 0] += g.data[q] / 255;
      const to = level === 0 ? (a.lod === 1 ? whole : partOf(a.kind)) : a.lod === 1 ? up : null;
      if (to) to.data[k] = Math.min(255, to.data[k] + g.data[q]);
    }
  }
  log(`the expressway: ${(count[0] / 4).toFixed(0)} m² on the ground, ${(count[1] / 4).toFixed(0)} m² on viaducts`);
}

// ---- cross-sections, on the ground only
const N = nx * nz;
const detailed = new Uint8Array(N);
for (let k = 0; k < N; k++) detailed[k] = road.data[k] + pavement.data[k] + island.data[k] >= 128 ? 1 : 0;
const inside = (x: number, z: number) => whole.at(x, z) >= 128;
const index = (x: number, z: number) => Math.min(nz - 1, Math.max(0, Math.floor((z - AREA.z0) / CELL))) * nx + Math.min(nx - 1, Math.max(0, Math.floor((x - AREA.x0) / CELL)));
const cast = (x: number, z: number, dx: number, dz: number, max: number) => {
  let last = 0;
  for (let t = 0; t <= max; t += 0.25) {
    if (inside(x + dx * t, z + dz * t)) last = t;
    else if (t - last > 0.8) break;
  }
  return last;
};

/** the other carriageway of a divided road: how far to the right its line runs (m), if there is one */
const byCell = new Map<number, { x: number; z: number; dx: number; dz: number; e: Edge }[]>();
const bucket = (x: number, z: number) => Math.floor((x - AREA.x0) / 32) * 4096 + Math.floor((z - AREA.z0) / 32);
for (const e of edges) if (e.oneway && !e.level && RANK[e.cls] >= 3) for (const p of samples(e.line, 8)) {
  const k = bucket(p.x, p.z);
  let l = byCell.get(k);
  if (!l) byCell.set(k, (l = []));
  l.push({ ...p, e });
}
const opposite = (e: Edge, p: { x: number; z: number; dx: number; dz: number }) => {
  if (!e.oneway || RANK[e.cls] < 3) return 0;
  let best = Infinity;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of byCell.get(bucket(p.x + a * 32, p.z + b * 32)) ?? []) {
    if (q.e === e || q.dx * p.dx + q.dz * p.dz > -0.8 || q.e.name !== e.name) continue;
    const rx = q.x - p.x, rz = q.z - p.z, along = rx * p.dx + rz * p.dz, right = rx * -p.dz + rz * p.dx;
    if (Math.abs(along) < 6 && right > 1.5 && right < 36) best = Math.min(best, right);
  }
  return best === Infinity ? 0 : best;
};
const median = (v: number[]) => (v.length ? v.slice().sort((a, b) => a - b)[Math.floor(v.length / 2)] : 0);

// ---- buildings on the same grid (for lots, props, what stands in the way)
const built = grid();
for (const b of lines<RawBuilding>('buildings.ndjson')) built.fill(b.ring, b.holes);

/** strips: the carriageways; walks: pavements beside them; rests: the foot of the lots where a street has none; more: carriageway beyond the outline */
const strips = grid(), walks = grid(), rests = grid(), more = grid();
/** a point of a street's line: where, the unit direction, the edge and the metres along it; what the outline leaves on either side */
interface Point { x: number; z: number; dx: number; dz: number; k: number; l: number; r: number; far: number; known: boolean }
/** how far from its run a point may well lie: beside a pavement a kerb runs straighter than the lots behind it (m) */
const LOOSE = 0.45, TIGHT = 0.2, PRICE = 13, STEP = 2;
let measured = 0, steps = 0, metres = 0;
for (const chain of chains(edges.filter((e) => !e.level && e.cls !== 'motorway'))) {
  const P: Point[] = [], from: number[] = [];
  for (const [k, { e, back }] of chain.entries()) {
    from.push(P.length);
    const at = samples(e.line, STEP);
    if (back) at.reverse();
    for (const q of at) {
      // (left of the way it runs: +z down, +x right → (dz, −dx))
      const p = back ? { ...q, dx: -q.dx, dz: -q.dz } : q, far = opposite(e, q) * (back ? -1 : 1), known = detailed[index(p.x, p.z)] === 1;
      P.push({ x: p.x, z: p.z, dx: p.dx, dz: p.dz, k, l: cast(p.x, p.z, p.dz, -p.dx, 40), r: cast(p.x, p.z, -p.dz, p.dx, 40), far, known });
    }
  }
  from.push(P.length);
  // the other carriageway of a divided road begins at the middle between the two lines
  for (const p of P) if (p.far > 0) p.r = Math.max(0, Math.min(p.r, p.far / 2 - 0.6));
  else if (p.far < 0) p.l = Math.max(0, Math.min(p.l, -p.far / 2 - 0.6));
  // the line's bends, taken over a few metres
  const D = P.map((p, i) => {
    let x = 0, z = 0;
    for (let q = Math.max(0, i - 2); q <= Math.min(P.length - 1, i + 2); q++) (x += P[q].dx), (z += P[q].dz);
    const l = Math.hypot(x, z) || 1;
    return l > 1 ? [x / l, z / l] : [p.dx, p.dz];
  });
  // ---- per edge: how wide it is, and what of that is pavement
  const like = (a: Edge, b: Edge) => a.cls === b.cls && a.oneway === b.oneway;
  const plan = chain.map(({ e }, k) => {
    // (with what lies within 50 m of it on the same street: a pavement does not come and go with the map's cuts)
    const [a, b] = [Math.max(0, from[k] - 25), Math.min(P.length, from[k + 1] + 25)], l: number[] = [], r: number[] = [], own: Point[] = P.slice(from[k], from[k + 1]);
    for (let i = a; i < b; i++) if (like(chain[P[i].k].e, e)) l.push(P[i].l), r.push(P[i].r);
    const lm = median(l), rm = median(r), total = lm + rm, divided = e.oneway === 1 && own.some((p) => p.far !== 0), side = own.some((p) => p.far > 0) ? 1 : -1;
    let lanes = e.fwd + e.back;
    for (let d = 1; !lanes && d < 6; d++) for (const q of [k - d, k + d]) if (!lanes && chain[q] && like(chain[q].e, e)) lanes = chain[q].e.fwd + chain[q].e.back;
    const need = lanes ? lanes * 3.15 + (divided ? 0.9 : 1.2) : 5.4, back = chain[k].back;
    // the pavements: what is left over the lanes, from the width at which Tokyo builds them on
    let sl = 0, sr = 0;
    if (e.cls !== 'walk' && e.cls !== 'lane') {
      if (divided) {
        const w = total - need > 1.4 ? Math.min(8, total - need) : 0;
        side > 0 ? (sl = w) : (sr = w);
      } else if (total >= 9) sl = sr = Math.min(7, Math.max(1.5, (total - need) / 2));
      else if (e.sidewalk && e.sidewalk !== 'no' && e.sidewalk !== 'none' && total > 6.5) {
        const [one, two] = back ? ['left', 'right'] : ['right', 'left'];
        (sl = e.sidewalk === one ? 0 : 1.5), (sr = e.sidewalk === two ? 0 : 1.5);
      }
    }
    const outside = own.filter((p) => !inside(p.x, p.z)).length;
    return { lm, rm, sl, sr, divided, side, off: outside > own.length * (e.cls === 'lane' || e.cls === 'walk' ? 0.4 : 0.85) };
  });
  // ---- the runs of either side
  const edge = (side: 1 | -1) => {
    const n = P.length, x = new Float64Array(n), z = new Float64Array(n), w = new Float64Array(n), tight = new Float64Array(n);
    const m = P.map((p) => (side < 0 ? plan[p.k].lm : plan[p.k].rm)), v = P.map((p) => (side < 0 ? p.l : p.r));
    const nx = D.map((d) => -d[1] * side), nz = D.map((d) => d[0] * side);
    const lone = v.filter((q, i) => q > 0.3 && Math.abs(q - m[i]) < 2.5).length < 3;
    for (let i = 0; i < n; i++) {
      const ok = lone || (v[i] > 0.3 && Math.abs(v[i] - m[i]) < 2.5), q = ok && !lone ? v[i] : m[i], pl = plan[P[i].k];
      (x[i] = P[i].x + nx[i] * q), (z[i] = P[i].z + nz[i] * q), (w[i] = ok && !(i && P[i].k !== P[i - 1].k) ? 1 : 0);
      tight[i] = (side < 0 ? pl.sl : pl.sr) > 0 || pl.divided ? LOOSE : TIGHT;
    }
    let list = runs(x, z, w, tight, PRICE);
    // (once more without what lies far off its run: a recess, a corner that is cut)
    let odd = 0;
    for (const r of list) for (let i = r.from; i <= r.to; i++) if (w[i] && Math.abs(r.nx * x[i] + r.nz * z[i] - r.c) > 3 * tight[i]) (w[i] = 0), odd++;
    if (odd) list = runs(x, z, w, tight, PRICE);
    steps += list.length - 1;
    const out = new Float64Array(n);
    for (const r of list) for (let i = r.from; i <= r.to; i++) {
      const d = r.nx * nx[i] + r.nz * nz[i], t = (r.c - r.nx * P[i].x - r.nz * P[i].z) / (Math.abs(d) < 0.3 ? Infinity : d);
      out[i] = Math.abs(t - m[i]) < 3 && t > 0 ? t : m[i];
    }
    // the pavement's width changes over a few metres, not at the map's cut
    const s = P.map((p) => (side < 0 ? plan[p.k].sl : plan[p.k].sr)), walk = s.map((q, i) => {
      if (!q) return 0;
      let a = 0, b = 0;
      for (let j = Math.max(0, i - 4); j <= Math.min(n - 1, i + 4); j++) if (s[j]) (a += s[j]), b++;
      return a / b;
    });
    return { at: (i: number, t: number): [number, number] => [P[i].x + nx[i] * t, P[i].z + nz[i] * t], out, walk };
  };
  const L = edge(-1), R = edge(1), kerb = (s: typeof L, i: number) => Math.max(1.2, s.out[i] - s.walk[i]);
  for (let k = 0; k < chain.length; k++) {
    if (plan[k].off) continue;
    measured++, (metres += chain[k].e.length);
    for (let i = from[k]; i + 1 < from[k + 1]; i++) {
      // (run on a little past the ends so that crossing roads meet)
      const j = i + 1, a = i === from[k] ? -0.6 : 0, b = j === from[k + 1] - 1 ? 0.6 : 0, on = (p: [number, number], q: number, o: number): [number, number] => [p[0] + D[q][0] * o, p[1] + D[q][1] * o];
      const quad = (g: Grid, s: typeof L, i0: number, i1: number, j0: number, j1: number) => {
        const c = [on(s.at(i, i0), i, a), on(s.at(j, j0), j, b), on(s.at(j, j1), j, b), on(s.at(i, i1), i, a)];
        g.fill(c.flat());
      };
      const open = !P[i].known && !P[j].known;
      for (const s of [L, R]) {
        const ki = kerb(s, i), kj = kerb(s, j);
        quad(strips, s, 0, ki, 0, kj);
        if (!open) continue;
        quad(more, s, 0, ki, 0, kj);
        // (a pavement that ends or begins within these two metres: whichever is there)
        if (s.walk[i] && s.walk[j]) quad(walks, s, ki, s.out[i] + 1.2, kj, s.out[j] + 1.2);
        else if (!s.walk[i] && !s.walk[j]) quad(rests, s, ki, ki + 1.3, kj, kj + 1.3);
      }
    }
  }
}
log(`${measured} cross-sections over ${(metres / 1000).toFixed(1)} km, ${steps} steps and bends in their edges`);

// ---- fillets: close the carriageway's shape (grow by R, shrink by R) where no survey says better, block by block
const FILLET = 4, B = 1024, M = 32;
const label = new Uint8Array(N);
/** how much of a cell is carriageway, and how much belongs to the road at all (0 … 255): where in the cell a border runs */
const share = new Uint8Array(N), all = new Uint8Array(N);
for (let bz = 0; bz < nz; bz += B) for (let bx = 0; bx < nx; bx += B) {
  const x0 = Math.max(0, bx - M), z0 = Math.max(0, bz - M), x1 = Math.min(nx, bx + B + M), z1 = Math.min(nz, bz + B + M), w = x1 - x0, h = z1 - z0;
  const s = new Uint8Array(w * h);
  let any = 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const v = strips.data[(z0 + j) * nx + x0 + i];
    s[j * w + i] = v;
    any |= v;
  }
  let closed: Float32Array | null = null;
  if (any) {
    const d = distance(s, w, h, CELL), grown = new Uint8Array(w * h);
    for (let k = 0; k < w * h; k++) grown[k] = d[k] <= FILLET ? 255 : 0;
    closed = distance(grown, w, h, CELL, true);
  }
  for (let j = bz; j < Math.min(nz, bz + B); j++) for (let i = bx; i < Math.min(nx, bx + B); i++) {
    const k = j * nx + i, q = (j - z0) * w + i - x0;
    const survey = Math.min(255, road.data[k] + pavement.data[k] + island.data[k]), strip = s[q];
    // (a fillet's edge, as finely as the distances know it)
    const round = closed ? Math.min(255, Math.max(0, Math.round(128 + ((closed[q] - FILLET + 0.05) / CELL) * 255))) : 0;
    let v = 0;
    if (detailed[k]) label[k] = road.data[k] >= Math.max(pavement.data[k], island.data[k]) ? LABEL.road : island.data[k] > pavement.data[k] ? LABEL.island : LABEL.pavement;
    else if (whole.data[k] >= 128) {
      if (strip >= 128 || round > 128) label[k] = LABEL.road;
      else if (walks.data[k] >= 128) label[k] = LABEL.pavement;
      // (what the outline has beyond a street's straight edge belongs to the lots; road areas no way runs through stay as
      // they are: squares, turning places)
      else if (rests.data[k] >= 100) label[k] = LABEL.lot;
      else (label[k] = LABEL.road), (v = whole.data[k]);
    } else if (more.data[k] >= 128 && built.data[k] < 64) label[k] = LABEL.road;
    if (survey) v = road.data[k];
    else if (more.data[k]) v = Math.max(v, strip, round);
    else if (whole.data[k]) v = Math.max(v, Math.min(whole.data[k], Math.max(strip, round)));
    share[k] = label[k] === LABEL.road ? Math.max(128, v) : Math.min(127, v);
    const paved = survey || whole.data[k];
    all[k] = label[k] === LABEL.lot ? Math.min(127, paved) : Math.max(128, paved);
  }
}
log('labels');
{
  const rings = medians(edges, (x, z) => label[Math.floor((z - AREA.z0) / CELL) * nx + Math.floor((x - AREA.x0) / CELL)] === LABEL.road), cells = layMedians(rings, label, share, LABEL);
  log(`${rings.length} medians under the expressway that the survey does not show (${(cells * CELL * CELL).toFixed(0)} m²)`);
}
writeFileSync(path.join(work, 'ground.bin'), label);
writeFileSync(path.join(work, 'share.bin'), share);
writeFileSync(path.join(work, 'all.bin'), all);
writeFileSync(path.join(work, 'whole.bin'), whole.data);
writeFileSync(path.join(work, 'up.bin'), up.data);
writeFileSync(path.join(work, 'bridge.bin'), bridge.data);
writeFileSync(path.join(work, 'network.json'), JSON.stringify({ edges, junctions: [...junctions.values()] }));

writeFileSync(path.join(work, 'built.bin'), built.data);
const count = [0, 0, 0, 0];
for (let k = 0; k < N; k++) count[label[k]]++;
log(`road ${(count[1] * CELL * CELL / 1e6).toFixed(2)} km², pavement ${(count[2] * CELL * CELL / 1e6).toFixed(2)}, islands ${(count[3] * CELL * CELL / 1e6).toFixed(2)}`);
