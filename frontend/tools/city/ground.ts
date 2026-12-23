// Step 2: what the ground is, on a 0.5 m grid over the whole area: carriageway, pavement, islands.
// Where PLATEAU surveyed the parts of the road (LOD2: the quarters round Shinjuku, Takadanobaba, Shin-Okubo, Iidabashi,
// Yotsuya) its areas are used as they are. Elsewhere only the whole road's outline is known: there every way's
// cross-section is measured on it, the pavements are taken off the sides by the road's width and lanes as Tokyo builds
// them, and the corners get their fillets by closing the shape.
//   CITY_SRC=… CITY_WORK=… npx tsx tools/city/ground.ts     → ground.bin (one byte a cell: LABEL), network.json
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { AREA } from './area';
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
const whole = grid(), road = grid(), pavement = grid(), island = grid();
for (const a of lines<RoadArea>('roadareas.ndjson')) {
  if (a.lod === 1) whole.fill(a.ring, a.holes);
  else if (a.lod === 2) (a.kind === 2000 || a.kind === 2010 || a.kind === 2020 ? pavement : a.kind >= 3000 && a.kind < 6000 ? island : road).fill(a.ring, a.holes);
}
log('survey filled');
const { edges, junctions } = readNetwork(src);
log(`${edges.length} edges, ${junctions.size} junctions`);

// ---- cross-sections, on the ground only
const N = nx * nz;
const detailed = new Uint8Array(N);
for (let k = 0; k < N; k++) detailed[k] = road.data[k] + pavement.data[k] + island.data[k] >= 128 ? 1 : 0;
const inside = (x: number, z: number) => whole.at(x, z) >= 128;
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
const median = (v: number[]) => v.slice().sort((a, b) => a - b)[Math.floor(v.length / 2)];
const steady = (v: number[], r: number) => {
  const m = v.map((_, i) => median(v.slice(Math.max(0, i - r), i + r + 1)));
  return m.map((_, i) => {
    const w = m.slice(Math.max(0, i - 1), i + 2);
    return w.reduce((a, b) => a + b, 0) / w.length;
  });
};

const strips = grid(), known = grid();
let measured = 0;
for (const e of edges) {
  if (e.level || e.cls === 'motorway') continue;
  const at = samples(e.line, 4), left: number[] = [], right: number[] = [];
  let out = 0;
  for (const p of at) {
    if (!inside(p.x, p.z)) out++;
    // (left of the direction of travel: +z down, +x right → (dz, −dx))
    const l = cast(p.x, p.z, p.dz, -p.dx, 30), far = opposite(e, p);
    const r = Math.min(cast(p.x, p.z, -p.dz, p.dx, 40), far ? far / 2 - 0.6 : 40);
    left.push(l), right.push(Math.max(0, r));
  }
  if (out > at.length * (e.cls === 'lane' || e.cls === 'walk' ? 0.4 : 0.85)) continue;
  const lm = median(left), rm = median(right), total = lm + rm, divided = e.oneway && at.some((p) => opposite(e, p) > 0);
  const lanes = e.fwd + e.back, need = lanes ? lanes * 3.15 + (divided ? 0.9 : 1.2) : 5.4;
  // the pavements: what is left over the lanes, from the width at which Tokyo builds them on
  let sl = 0, sr = 0;
  if (e.cls !== 'walk' && e.cls !== 'lane') {
    if (divided) sl = total - need > 1.4 ? Math.min(8, total - need) : 0;
    else if (total >= 9) sl = sr = Math.min(7, Math.max(1.5, (total - need) / 2));
    else if (e.sidewalk && e.sidewalk !== 'no' && e.sidewalk !== 'none' && total > 6.5) (sl = e.sidewalk === 'right' ? 0 : 1.5), (sr = e.sidewalk === 'left' ? 0 : 1.5);
  }
  const L = steady(left.map((v) => (v > lm + 2.5 ? lm : v)), 3).map((v) => Math.max(1.2, v - sl) + (sl ? 0 : 0.4));
  const R = steady(right.map((v) => (v > rm + 2.5 ? rm : v)), 3).map((v) => Math.max(1.2, v - sr) + (sr || divided ? 0 : 0.4));
  const ring: number[] = [];
  // (run on a little past the ends so that crossing roads meet)
  at.forEach((p, i) => {
    const o = i === 0 ? -0.6 : i === at.length - 1 ? 0.6 : 0;
    ring.push(p.x + p.dx * o + p.dz * L[i], p.z + p.dz * o - p.dx * L[i]);
  });
  for (let i = at.length - 1; i >= 0; i--) {
    const p = at[i], o = i === 0 ? -0.6 : i === at.length - 1 ? 0.6 : 0;
    ring.push(p.x + p.dx * o - p.dz * R[i], p.z + p.dz * o + p.dx * R[i]);
  }
  strips.fill(ring);
  // the whole width it answers for: road areas no way runs through stay as they are (squares, turning places)
  const cover: number[] = [];
  at.forEach((p, i) => cover.push(p.x + p.dz * (Math.max(left[i], lm) + 1), p.z - p.dx * (Math.max(left[i], lm) + 1)));
  for (let i = at.length - 1; i >= 0; i--) cover.push(at[i].x - at[i].dz * (Math.max(right[i], rm) + 1), at[i].z + at[i].dx * (Math.max(right[i], rm) + 1));
  known.fill(cover);
  measured++;
}
log(`${measured} cross-sections`);

// ---- fillets: close the carriageway's shape (grow by R, shrink by R) where no survey says better, block by block
const FILLET = 4, B = 1024, M = 32;
const label = new Uint8Array(N);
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
    if (detailed[k]) label[k] = road.data[k] >= Math.max(pavement.data[k], island.data[k]) ? LABEL.road : island.data[k] > pavement.data[k] ? LABEL.island : LABEL.pavement;
    else if (whole.data[k] >= 128) label[k] = !known.data[k] || s[q] >= 128 || (closed && closed[q] > FILLET - 0.05) ? LABEL.road : LABEL.pavement;
  }
}
log('labels');
writeFileSync(path.join(work, 'ground.bin'), label);
writeFileSync(path.join(work, 'whole.bin'), whole.data);
writeFileSync(path.join(work, 'network.json'), JSON.stringify({ edges, junctions: [...junctions.values()] }));

// ---- buildings on the same grid (for lots, props, what stands in the way)
const built = grid();
for (const b of lines<RawBuilding>('buildings.ndjson')) built.fill(b.ring, b.holes);
writeFileSync(path.join(work, 'built.bin'), built.data);
const count = [0, 0, 0, 0];
for (let k = 0; k < N; k++) count[label[k]]++;
log(`road ${(count[1] * CELL * CELL / 1e6).toFixed(2)} km², pavement ${(count[2] * CELL * CELL / 1e6).toFixed(2)}, islands ${(count[3] * CELL * CELL / 1e6).toFixed(2)}`);
