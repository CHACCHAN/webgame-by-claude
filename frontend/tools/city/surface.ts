// Step 4: what every half metre of ground is made of (SURFACE), what lies under the bridges, and each street's measured
// cross-section (where its kerbs are, every 4 m), which the markings, the lamps, the parked cars and the traffic use.
//   CITY_SRC=… CITY_WORK=… npx tsx tools/city/surface.ts → surface.bin (0.5 m, one byte), sections.json, ward.json
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { AREA } from './area';
import { despeckle, tidy } from './arcs';
import { CHUO, PIT, RANK, UNDERPASS, pitStrip, samples, type Edge, type Junction, type Rail } from './network';
import { Pit } from './pit';
import { pitMouths } from './under';
import { asked, away, cutsOf, place, type Side, type Walk } from './walks';
import { isClosed, readOsm, type OsmArea } from './osm';
import type { RawBuilding, Ring } from './plateau';
import { Grid, area } from './raster';
import { Lines, SPAN, lay as laid, outline, type Cut, type Span } from './spans';

export const CELL = 0.5;
/** what the ground is: written into the pack as they are (src/game/city/format.ts has the same list) */
export const SURFACE = { road: 0, pavement: 1, island: 2, yard: 3, green: 4, wood: 5, dirt: 6, gravel: 7, ballast: 8, water: 9, void: 10, plaza: 11, site: 12 } as const;
const S = SURFACE;

const src = process.env.CITY_SRC ?? '.', work = process.env.CITY_WORK ?? '.';
const t0 = performance.now(), log = (s: string) => console.log(((performance.now() - t0) / 1000).toFixed(1).padStart(6), s);
const nx = (AREA.x1 - AREA.x0) / CELL, nz = (AREA.z1 - AREA.z0) / CELL, N = nx * nz;
const net = JSON.parse(readFileSync(path.join(work, 'network.json'), 'utf8')) as { edges: Edge[]; junctions: Junction[] };
const profiles = JSON.parse(readFileSync(path.join(work, 'profiles.json'), 'utf8')) as { decks: number[]; ramps: number[]; y: number[][]; half: [number, number][]; rails: (Rail & { y: number[] })[] };
const label = new Uint8Array(readFileSync(path.join(work, 'ground.bin')));
const deck = new Uint16Array(new Uint8Array(readFileSync(path.join(work, 'deck.bin'))).buffer), up = readFileSync(path.join(work, 'up.bin'));
/** a bridge or the expressway over it: the survey knows only that */
const over = (k: number) => deck[k] > 0 || up[k] >= 128;
const misc = readOsm(path.join(src, 'osm/b_misc.json'));
const index = (x: number, z: number) => {
  const i = Math.floor((x - AREA.x0) / CELL), j = Math.floor((z - AREA.z0) / CELL);
  return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i;
};

// ---- the land's use, coarse first
const out = new Uint8Array(N).fill(S.yard);
/** paints `kind` over whatever polygons cover (at least half a cell), where `on` lets it */
const paint = (rings: { ring: Ring; holes?: Ring[] }[], kind: number, on: (now: number) => boolean = () => true) => {
  for (const { ring, holes = [] } of rings) {
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (let i = 0; i < ring.length; i += 2) (a = Math.min(a, ring[i])), (b = Math.max(b, ring[i])), (c = Math.min(c, ring[i + 1])), (d = Math.max(d, ring[i + 1]));
    const i0 = Math.max(0, Math.floor((a - AREA.x0) / CELL)), i1 = Math.min(nx - 1, Math.floor((b - AREA.x0) / CELL)), j0 = Math.max(0, Math.floor((c - AREA.z0) / CELL)), j1 = Math.min(nz - 1, Math.floor((d - AREA.z0) / CELL));
    if (i1 < i0 || j1 < j0) continue;
    const g = new Grid(AREA.x0 + i0 * CELL, AREA.z0 + j0 * CELL, CELL, i1 - i0 + 1, j1 - j0 + 1);
    g.fill(ring, holes);
    for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) if (g.data[j * g.nx + i] >= 128) {
      const k = (j0 + j) * nx + i0 + i;
      if (on(out[k])) out[k] = kind;
    }
  }
};
const areas = (f: (t: Record<string, string>) => boolean) => {
  const l: { ring: Ring; holes?: Ring[] }[] = [];
  for (const w of misc.ways) if (isClosed(w) && f(w.tags)) l.push({ ring: w.line.slice(0, -2) });
  for (const a of misc.areas as OsmArea[]) if (f(a.tags)) for (const ring of a.outer) l.push({ ring, holes: a.inner });
  return l;
};
{
  // round shops, offices and flats the open ground is paved; round houses it is a yard
  const homes: { ring: Ring }[] = [], works: { ring: Ring }[] = [];
  const wide = (r: Ring, by: number): Ring => {
    // (each corner pushed out from the middle of the building: near enough for a yard)
    const n = r.length / 2, s = area(r) > 0 ? 1 : -1, o: Ring = [];
    for (let i = 0; i < n; i++) {
      const a = (i + n - 1) % n, b = (i + 1) % n;
      let ux = r[2 * i] - r[2 * a], uz = r[2 * i + 1] - r[2 * a + 1], vx = r[2 * b] - r[2 * i], vz = r[2 * b + 1] - r[2 * i + 1];
      const l = Math.hypot(ux, uz) || 1, m = Math.hypot(vx, vz) || 1;
      (ux /= l), (uz /= l), (vx /= m), (vz /= m);
      const mx = uz + vz, mz = -ux - vx, k = Math.max(0.5, (mx * mx + mz * mz) / 2);
      o.push(r[2 * i] + (s * by * mx) / k, r[2 * i + 1] + (s * by * mz) / k);
    }
    return o;
  };
  for (const line of readFileSync(path.join(work, 'buildings.ndjson'), 'utf8').trim().split('\n')) {
    const b = JSON.parse(line) as RawBuilding, small = b.usage === 411 || (b.top - b.base < 10 && Math.abs(area(b.ring)) < 160);
    (small ? homes : works).push({ ring: wide(b.ring, small ? 2 : 7) });
  }
  paint(works, S.plaza);
  paint(homes, S.yard);
}
log('yards and forecourts');
paint(areas((t) => t.landuse === 'religious' || t.landuse === 'cemetery'), S.gravel);
paint(areas((t) => t.landuse === 'construction' || t.landuse === 'brownfield'), S.site);
paint(areas((t) => t.leisure === 'park' || t.leisure === 'garden' || t.landuse === 'grass' || t.landuse === 'flowerbed' || t.landuse === 'recreation_ground' || t.landuse === 'farmland' || t.landuse === 'greenfield'), S.green);
paint(areas((t) => t.landuse === 'forest' || t.natural === 'wood' || t.natural === 'scrub'), S.wood);
paint(areas((t) => t.leisure === 'pitch' || t.leisure === 'playground' || t.leisure === 'track'), S.dirt);
paint(areas((t) => (t.leisure === 'pitch' || t.leisure === 'track') && /grass|turf/.test(t.surface ?? '')), S.green);
paint(areas((t) => t.landuse === 'railway'), S.ballast);
{
  // (a track's bed ends where its bridge begins, along the bridge's own line)
  const lines = new Lines(JSON.parse(readFileSync(path.join(work, 'spans.json'), 'utf8')) as Span[]);
  paint(profiles.rails.filter((r) => r.level === 0).map((r) => {
    const at = samples(r.line, 4), w = at.map(() => (r.tram ? 16 : 23)), back = lines.ends(`r${r.a}`, `r${r.b}`, at).map((c) => c && { ...c, dx: -c.dx, dz: -c.dz }) as [Cut | null, Cut | null];
    return { ring: outline(laid({ t: SPAN.rail, edge: r.id, level: 0, a: r.a, b: r.b, y: w, l: w, r: w, cut: back }, r.line)) };
  }), S.ballast);
}
paint(areas((t) => t.natural === 'water' || t.waterway === 'riverbank'), S.water);
// (a railway bridge over water or a street carries no ballast on the ground)
log('land use');

// ---- the road's own parts over it; a bridge's stay with the bridge
let bridged = 0;
for (let k = 0; k < N; k++) {
  if (deck[k]) bridged++;
  else if (label[k]) out[k] = label[k] === 1 ? S.road : label[k] === 2 ? S.pavement : S.island;
}
log(`${(bridged / 4).toFixed(0)} m² of bridges`);
{
  // where a track runs there is its bed, whatever the survey calls the place: from above it sees what passes over the
  // tracks, and a station's forecourt. Only what crosses them on the ground keeps its own
  const S1 = 32, cells = new Map<number, [Edge, number][]>(), key = (i: number, j: number) => j * 1024 + i;
  for (const e of net.edges) if (e.level === 0 && e.cls !== 'motorway') for (let i = 0; i + 3 < e.line.length; i += 2) {
    const [ax, az, bx, bz] = e.line.slice(i, i + 4), c = (v: number, o: number) => Math.floor((v - o) / S1);
    for (let v = c(Math.min(az, bz), AREA.z0); v <= c(Math.max(az, bz), AREA.z0); v++) for (let u = c(Math.min(ax, bx), AREA.x0); u <= c(Math.max(ax, bx), AREA.x0); u++) (cells.get(key(u, v)) ?? cells.set(key(u, v), []).get(key(u, v))!).push([e, i]);
  }
  let beds = 0;
  for (const r of profiles.rails) {
    if (r.level) continue;
    // (from … to along the track what crosses it, with its kerbs)
    const gaps: [number, number][] = [], half = r.tram ? 1.3 : 1.8;
    let run = 0;
    for (let i = 0; i + 3 < r.line.length; i += 2) {
      const ax = r.line[i], az = r.line[i + 1], dx = r.line[i + 2] - ax, dz = r.line[i + 3] - az, L = Math.hypot(dx, dz), seen = new Set<string>();
      for (let s = 0; s <= L + S1; s += S1 / 2) for (const [e, q] of cells.get(key(Math.floor((ax + (dx * Math.min(s, L)) / (L || 1) - AREA.x0) / S1), Math.floor((az + (dz * Math.min(s, L)) / (L || 1) - AREA.z0) / S1))) ?? []) {
        if (seen.has(`${e.id}/${q}`)) continue;
        seen.add(`${e.id}/${q}`);
        const ex = e.line[q + 2] - e.line[q], ez = e.line[q + 3] - e.line[q + 1], D = dx * ez - dz * ex, u = ((e.line[q] - ax) * ez - (e.line[q + 1] - az) * ex) / D, v = ((e.line[q] - ax) * dz - (e.line[q + 1] - az) * dx) / D;
        if (!D || u < 0 || u > 1 || v < 0 || v > 1) continue;
        const sin = Math.max(0.35, Math.abs(D) / (L * Math.hypot(ex, ez))), w = ((e.cls === 'walk' ? 1.4 : Math.min(12, Math.max(...profiles.half[e.id]) / 10) + 1.2) + half * Math.sqrt(1 - sin * sin)) / sin;
        gaps.push([run + u * L - w, run + u * L + w]);
      }
      run += L;
    }
    for (const p of samples(r.line, 0.5)) {
      if (gaps.some(([a, b]) => p.s > a && p.s < b)) continue;
      for (let o = -half; o <= half + 0.01; o += 0.3) {
        const k = index(p.x - p.dz * o, p.z + p.dx * o);
        if (k >= 0 && !deck[k] && out[k] <= S.island) (out[k] = S.ballast), beds++;
      }
    }
  }
  log(`${(beds / 4).toFixed(0)} m² of tracks the survey shows as streets`);
}
{
  // where a motorway lies on the ground (a ramp's foot, the open pit between two tunnels) the survey may know nothing of
  // it: its own strip, from the line where its bridge or its tunnel ends to the next one
  const lines = new Lines(JSON.parse(readFileSync(path.join(work, 'spans.json'), 'utf8')) as Span[]), was = out.slice();
  paint(net.edges.filter((e) => e.cls === 'motorway' && e.level === 0).map((e) => {
    const at = samples(e.line, 4), [l, r] = profiles.half[e.id].map((v) => Math.min(v, 47)), back = lines.ends(`${e.a}`, `${e.b}`, at).map((c) => c && { ...c, dx: -c.dx, dz: -c.dz }) as [Cut | null, Cut | null];
    return { ring: outline(laid({ t: SPAN.viaduct, edge: e.id, level: 0, a: e.a, b: e.b, y: at.map(() => 0), l: at.map(() => l), r: at.map(() => r), cut: back }, e.line)) };
  }), S.road, (now) => now !== S.water);
  paint(net.edges.filter((e) => PIT.has(e.way) && e.level === 0).map((e) => {
    const at = samples(e.line, 4), half = at.map(() => pitStrip(e) * 10);
    return { ring: outline(laid({ t: SPAN.viaduct, edge: e.id, level: 0, a: e.a, b: e.b, y: at.map(() => 0), l: half, r: half, cut: [null, null] }, e.line)) };
  }), S.road, (now) => now !== S.water);
  let more = 0;
  for (let k = 0; k < N; k++) if (was[k] !== out[k]) more++;
  log(`${(more / 4).toFixed(0)} m² of motorways on the ground that the survey does not show`);
}

{
  // over an underpass' tunnel the survey shows the carriageway that runs below: what lies there is none, unless a street
  // of the ground runs there too. It is what lies beside it
  const m = JSON.parse(readFileSync(path.join(work, 'dem.json'), 'utf8')) as { x0: number; z0: number; cell: number; nx: number; nz: number }, dem = new Float32Array(new Uint8Array(readFileSync(path.join(work, 'dem.f32'))).buffer), ramps = new Set(profiles.ramps);
  /** the lowest the land lies within a step or two (the model runs the two levels at a tunnel's mouth into each other) */
  const low = (x: number, z: number) => {
    const i = Math.round((x - m.x0) / m.cell), j = Math.round((z - m.z0) / m.cell);
    let y = Infinity;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) y = Math.min(y, dem[(j + b) * m.nx + i + a]);
    return y;
  };
  const far = (l: number[], x: number, z: number) => {
    let d = Infinity;
    for (let i = 0; i + 3 < l.length; i += 2) {
      const dx = l[i + 2] - l[i], dz = l[i + 3] - l[i + 1], t = Math.min(1, Math.max(0, ((x - l[i]) * dx + (z - l[i + 1]) * dz) / (dx * dx + dz * dz || 1)));
      d = Math.min(d, Math.hypot(l[i] + dx * t - x, l[i + 1] + dz * t - z));
    }
    return d;
  };
  const wrong = new Set<number>(), R = 16;
  // (over 中央通り runs another street with its pavements: there the survey shows that one)
  for (const e of net.edges) if (e.level < 0 && UNDERPASS.has(e.way) && !CHUO.has(e.way)) {
    const at = samples(e.line, 4), x0 = Math.min(...at.map((p) => p.x)) - R - 20, x1 = Math.max(...at.map((p) => p.x)) + R + 20, z0 = Math.min(...at.map((p) => p.z)) - R - 20, z1 = Math.max(...at.map((p) => p.z)) + R + 20;
    const streets = net.edges.filter((o) => o.level === 0 && o.cls !== 'walk' && !ramps.has(o.id) && o.line.some((v, i) => !(i & 1) && v > x0 && v < x1 && o.line[i + 1] > z0 && o.line[i + 1] < z1)).map((o) => ({ line: o.line, w: Math.min(Math.max(...profiles.half[o.id]) / 10, (o.fwd + o.back) * 1.75 + 2) + 1.5 }));
    at.forEach((p, n) => {
      const y = profiles.y[e.id][n] / 100;
      for (let j = Math.floor((p.z - R - AREA.z0) / CELL); j <= (p.z + R - AREA.z0) / CELL; j++) for (let i = Math.floor((p.x - R - AREA.x0) / CELL); i <= (p.x + R - AREA.x0) / CELL; i++) {
        const k = j * nx + i, x = AREA.x0 + (i + 0.5) * CELL, z = AREA.z0 + (j + 0.5) * CELL;
        if (out[k] > S.island || deck[k] || wrong.has(k) || Math.hypot(x - p.x, z - p.z) > R || low(x, z) - y < 2.6 || streets.some((o) => far(o.line, x, z) < o.w)) continue;
        wrong.add(k);
      }
    });
  }
  let front = [...wrong], left = front.length;
  const turned = new Map<number, number>();
  while (left > 0) {
    const next: number[] = [], now = new Map<number, number>();
    for (const k of front) {
      const o = [1, -1, nx, -nx].map((d) => k + d).find((q) => (wrong.has(q) ? turned.has(q) : out[q] > S.island && out[q] !== S.water));
      if (o === undefined) next.push(k);
      else now.set(k, turned.get(o) ?? out[o]);
    }
    if (!now.size) break;
    for (const [k, v] of now) turned.set(k, v);
    (front = next), (left = front.length);
  }
  for (const k of wrong) out[k] = turned.get(k) ?? S.plaza;
  // (and the way down to it is one, whatever the survey shows of its mouth)
  for (const id of ramps) for (const p of samples(net.edges[id].line, 1)) for (let o = -3.4; o <= 3.4; o += 0.4) {
    const k = Math.floor((p.z + p.dx * o - AREA.z0) / CELL) * nx + Math.floor((p.x - p.dz * o - AREA.x0) / CELL);
    if (!deck[k] && out[k] !== S.water) out[k] = S.road;
  }
  log(`${(wrong.size / 4).toFixed(0)} m² over tunnels that are no street`);

  // the open pit before the station's west exit (pit.ts): what lies down there and is not the loop's road is a yard, so
  // that the pit has walls
  const pit = Pit.find(net.edges, profiles.y, { data: dem, ...m }, pitMouths(net.edges, profiles.ramps, profiles.y));
  if (pit) {
    pit.write();
    const roads = net.edges.filter((e) => PIT.has(e.way) && e.level === 0);
    let floor = 0;
    for (let j = 0; j < pit.h; j++) for (let i = 0; i < pit.w; i++) {
      const k = (pit.j0 + j) * nx + pit.i0 + i, x = AREA.x0 + (pit.i0 + i + 0.5) * CELL, z = AREA.z0 + (pit.j0 + j + 0.5) * CELL;
      if (!pit.low[j * pit.w + i] || out[k] === S.water || deck[k]) continue;
      if (roads.some((e) => far(e.line, x, z) < pitStrip(e))) (out[k] = S.road), (label[k] = 1);
      else if (out[k] <= S.island) (out[k] = S.plaza), (label[k] = 0), floor++;
    }
    log(`${(floor / 4).toFixed(0)} m² of the station's pit that are no street`);
  }
}

// ---- cross-sections, on the labels: where the carriageway a line runs in begins and ends, and the pavements beside it
export interface Section {
  /** per sample (4 m): the carriageway's edges left and right of the line, in decimetres (left positive to the left) */
  l: number[];
  r: number[];
  /** pavement widths there (dm, 0 = none) */
  pl: number[];
  pr: number[];
}
const kindAt = (x: number, z: number, onDeck: boolean) => {
  const k = index(x, z);
  return k < 0 ? 0 : !!deck[k] === onDeck || onDeck ? label[k] : 0;
};
const byCell = new Map<number, { x: number; z: number; dx: number; dz: number; e: Edge }[]>();
const bucket = (x: number, z: number) => Math.floor((x - AREA.x0) / 32) * 4096 + Math.floor((z - AREA.z0) / 32);
for (const e of net.edges) if (e.cls !== 'walk' && RANK[e.cls] >= 3) for (const p of samples(e.line, 6)) {
  const k = bucket(p.x, p.z);
  let l = byCell.get(k);
  if (!l) byCell.set(k, (l = []));
  l.push({ ...p, e });
}
/** the nearest other carriageway beside a line, on its right (+1) or left (−1): its distance (m) */
const beside = (e: Edge, p: { x: number; z: number; dx: number; dz: number }, side: 1 | -1) => {
  let best = Infinity;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of byCell.get(bucket(p.x + a * 32, p.z + b * 32)) ?? []) {
    if (q.e === e || q.e.level !== e.level || Math.abs(q.dx * p.dx + q.dz * p.dz) < 0.9) continue;
    const rx = q.x - p.x, rz = q.z - p.z, along = rx * p.dx + rz * p.dz, off = (rx * -p.dz + rz * p.dx) * side;
    if (Math.abs(along) < 4 && off > 2.2 && off < 40) best = Math.min(best, off);
  }
  return best;
};
const section = (e: Edge): Section => {
  const s: Section = { l: [], r: [], pl: [], pr: [] };
  if (e.level < 0 || e.cls === 'motorway') return s;
  for (const p of samples(e.line, 4)) {
    const cast = (side: 1 | -1) => {
      const ox = -p.dz * side, oz = p.dx * side, onDeck = e.level > 0;
      const max = Math.min(30, RANK[e.cls] >= 3 ? beside(e, p, side) / 2 + 0.25 : 30);
      let t = 0, road = 0;
      // (a line that lies on an island or a kerb: the carriageway may begin a little beside it)
      while (t < 2 && kindAt(p.x + ox * t, p.z + oz * t, onDeck) !== 1) t += 0.25;
      if (t >= 2) return [0, 0];
      for (; t < max; t += 0.25) {
        if (kindAt(p.x + ox * t, p.z + oz * t, onDeck) === 1) road = t;
        else if (t - road > 0.6) break;
      }
      let walk = 0;
      if (road < max - 0.5) for (let u = road + 0.25; u < road + 14; u += 0.25) {
        if (kindAt(p.x + ox * u, p.z + oz * u, onDeck) === 2) walk = u - road;
        else if (u - road - walk > 0.8) break;
      }
      return [road, walk];
    };
    const L = cast(-1), R = cast(1);
    s.l.push(Math.round(L[0] * 10)), s.r.push(Math.round(R[0] * 10)), s.pl.push(Math.round(L[1] * 10)), s.pr.push(Math.round(R[1] * 10));
  }
  return s;
};
{
  // ---- first the pavements the survey does not tell from the carriageway (walks.ts)
  const built = readFileSync(path.join(work, 'built.bin')), jobs: { e: Edge; cuts: Walk[] }[] = [];
  let bare = 0, laid = 0, km = 0;
  for (const e of net.edges) {
    if (!asked(e)) continue;
    const s = section(e), at = samples(e.line, 4), side = (o: 1 | -1): Side => {
      const w = Float32Array.from(o < 0 ? s.l : s.r, (v) => v / 10), walk = o < 0 ? s.pl : s.pr;
      return { w, bare: Uint8Array.from(at, (p, i) => {
        if (!w[i] || walk[i] >= 10) return 0;
        for (let u = 0.25; u <= 2.5; u += 0.5) if (built[Math.max(0, index(p.x - p.dz * o * (w[i] + u), p.z + p.dx * o * (w[i] + u)))] > 127) return 1;
        return 0;
      }) };
    }, l = side(-1), r = side(1), cuts = cutsOf(l, r, e.fwd + e.back, !!e.oneway);
    for (const o of [l, r]) for (const v of o.bare) bare += v * 4;
    if (cuts.length) jobs.push({ e, cuts });
  }
  // (another street's lanes stay free: where one comes in the pavement leaves off)
  const near = new Map<number, Edge[]>(), block = (x: number, z: number) => Math.floor((x - AREA.x0) / 32) * 4096 + Math.floor((z - AREA.z0) / 32);
  for (const e of net.edges) if (e.level === 0 && e.cls !== 'walk') {
    const mine = new Set<number>();
    for (const p of samples(e.line, 8)) for (const a of [-12, 12]) for (const b of [-12, 12]) mine.add(block(p.x + a, p.z + b));
    for (const k of mine) (near.get(k) ?? near.set(k, []).get(k)!).push(e);
  }
  const turned = new Set<number>();
  for (const { e, cuts } of jobs) for (const c of cuts) {
    km += (c.to - c.from) * 4;
    place(e, c, (x, z) => {
      const k = index(x, z);
      if (k < 0 || label[k] !== 1 || deck[k] || out[k] > S.island || turned.has(k)) return;
      if (near.get(block(x, z))?.some((o) => o !== e && away(o.line, x, z) < Math.max(2, (o.fwd + o.back) * 1.65 + 0.4))) return;
      turned.add(k);
    });
  }
  for (const k of turned) (out[k] = S.pavement), (label[k] = 2), laid++;
  log(`pavements where the survey has houses straight on a big street's kerb (${(bare / 1000).toFixed(1)} km of sides): ${(laid / 4).toFixed(0)} m² along ${(km / 1000).toFixed(1)} km`);
}
const sections: Section[] = net.edges.map(section);
log('cross-sections');

// ---- under the bridges and viaducts: the streets that pass there go on as wide as they are on either side
const med = (v: number[]) => (v.length ? v.slice().sort((a, b) => a - b)[Math.floor(v.length / 2)] : 0);
let under = 0;
const covered: { e: Edge; l: number; r: number; pl: number; pr: number }[] = [];
const neighbours = new Map<number, Edge[]>();
for (const e of net.edges) for (const j of [e.a, e.b]) (neighbours.get(j) ?? neighbours.set(j, []).get(j)!).push(e);
for (const e of net.edges) {
  if (e.level !== 0 || e.cls === 'walk' || e.cls === 'motorway') continue;
  const at = samples(e.line, 4), below = at.map((p) => over(index(p.x, p.z)));
  if (!below.some(Boolean)) continue;
  // (its own section where it is in the open, else that of the streets it joins)
  const open = [e, ...neighbours.get(e.a)!, ...neighbours.get(e.b)!].filter((q) => q.level === 0 && q.cls === e.cls);
  const v = { l: [] as number[], r: [] as number[], pl: [] as number[], pr: [] as number[] };
  for (const q of open) {
    const s = sections[q.id], same = (q.line.at(-2)! - q.line[0]) * (e.line.at(-2)! - e.line[0]) + (q.line.at(-1)! - q.line[1]) * (e.line.at(-1)! - e.line[1]) > 0;
    samples(q.line, 4).forEach((p, i) => {
      if (over(index(p.x, p.z)) || !s.l[i]) return;
      v.l.push(same ? s.l[i] : s.r[i]), v.r.push(same ? s.r[i] : s.l[i]), v.pl.push(same ? s.pl[i] : s.pr[i]), v.pr.push(same ? s.pr[i] : s.pl[i]);
    });
  }
  covered.push({ e, l: med(v.l) / 10 || 3, r: med(v.r) / 10 || 3, pl: med(v.pl) / 10, pr: med(v.pr) / 10 });
}
const lay = (grow: (c: (typeof covered)[number]) => [number, number], kind: number) => {
  for (const c of covered) {
    const [L, R] = grow(c), at = samples(c.e.line, 4), ring: number[] = [];
    if (L + R <= 0) continue;
    for (const p of at) ring.push(p.x + p.dz * L, p.z - p.dx * L);
    for (const p of at.reverse()) ring.push(p.x - p.dz * R, p.z + p.dx * R);
    const g = grid2(ring);
    if (!g) continue;
    for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) if (g.data[j * g.nx + i] >= 128) {
      const k = Math.round((g.z0 - AREA.z0) / CELL + j) * nx + Math.round((g.x0 - AREA.x0) / CELL + i);
      if (over(k) && out[k] !== S.road) (out[k] = kind), under++;
    }
  }
};
function grid2(ring: Ring) {
  let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
  for (let i = 0; i < ring.length; i += 2) (a = Math.min(a, ring[i])), (b = Math.max(b, ring[i])), (c = Math.min(c, ring[i + 1])), (d = Math.max(d, ring[i + 1]));
  const i0 = Math.max(0, Math.floor((a - AREA.x0) / CELL)), i1 = Math.min(nx - 1, Math.floor((b - AREA.x0) / CELL)), j0 = Math.max(0, Math.floor((c - AREA.z0) / CELL)), j1 = Math.min(nz - 1, Math.floor((d - AREA.z0) / CELL));
  if (i1 < i0 || j1 < j0) return null;
  const g = new Grid(AREA.x0 + i0 * CELL, AREA.z0 + j0 * CELL, CELL, i1 - i0 + 1, j1 - j0 + 1);
  g.fill(ring);
  return g;
}
lay((c) => [c.l, c.r], S.road);
lay((c) => [c.l + c.pl, c.r + c.pr], S.pavement);
log(`${covered.length} streets pass under bridges (${(under / 4).toFixed(0)} m²)`);

// ---- the ward
const ward = readOsm(path.join(src, 'osm/bound.json')).areas[0];
const mask = new Grid(AREA.x0, AREA.z0, 8, (AREA.x1 - AREA.x0) / 8, (AREA.z1 - AREA.z0) / 8);
for (const r of ward.outer) mask.fill(r, ward.inner);
writeFileSync(path.join(work, 'ward.json'), JSON.stringify({ outer: ward.outer, inner: ward.inner }));
writeFileSync(path.join(work, 'ward.bin'), mask.data);
{
  // ---- no crumbs: what the tiles leave out when they draw their borders the lattice of heights must not see either
  // (`land.ts` asks here whose height a point has: one cell of yard in a carriageway made a lump of it)
  const B = 2048, G = 16, was = out.slice();
  let less = 0;
  for (let bz = 0; bz < nz; bz += B) for (let bx = 0; bx < nx; bx += B) {
    const x0 = Math.max(0, bx - G), z0 = Math.max(0, bz - G), w = Math.min(nx, bx + B + G) - x0, h = Math.min(nz, bz + B + G) - z0, g = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) g.set(was.subarray((z0 + j) * nx + x0, (z0 + j) * nx + x0 + w), j * w);
    slivers(g, w, h), tidy(g, w, h), despeckle(g, w, h, 12);
    for (let j = bz; j < Math.min(nz, bz + B); j++) out.set(g.subarray((j - z0) * w + bx - x0, (j - z0) * w + Math.min(nx, bx + B) - x0), j * nx + bx);
  }
  for (let k = 0; k < N; k++) if (was[k] !== out[k]) less++;
  log(`${(less / 4).toFixed(0)} m² of crumbs and slivers given to what lies beside them`);
}
/** Strips of open ground (no planting) narrower than a metre and a half go to the street or the tracks beside them, those between tracks when they are narrower than three; slivers of street one cell wide to the ground they lie in. */
function slivers(g: Uint8Array, w: number, h: number) {
  const YARDS = [S.yard, S.dirt, S.gravel, S.plaza, S.site] as number[], street = (v: number) => v <= S.island, open = (v: number) => YARDS.includes(v), land = (v: number) => !street(v) && v !== S.ballast && v !== S.water && v !== S.void;
  /** where everything (or, `any`, something) within `r` cells is in the mask */
  const box = (m: Uint8Array, r: number, any: boolean) => {
    let from = m;
    for (const step of [1, w]) {
      const to = new Uint8Array(w * h), rows = step === 1 ? h : w, n = step === 1 ? w : h, next = step === 1 ? w : 1;
      for (let q = 0; q < rows; q++) {
        let sum = 0;
        const o = q * next, at = (i: number) => (i < 0 || i >= n ? (any ? 0 : 1) : from[o + i * step]);
        for (let i = -r; i < r; i++) sum += at(i);
        for (let i = 0; i < n; i++) (sum += at(i + r)), (to[o + i * step] = any ? +(sum > 0) : +(sum === 2 * r + 1)), (sum -= at(i - r));
      }
      from = to;
    }
    return from;
  };
  const src = g.slice(), is = (f: (v: number) => boolean) => {
    const t = Uint8Array.from({ length: 256 }, (_, v) => +f(v)), m = new Uint8Array(w * h);
    let some = false;
    for (let k = 0; k < m.length; k++) if ((m[k] = t[src[k]])) some = true;
    return some ? m : null;
  };
  /** the kind there is most of round a cell among those that `f` lets */
  const most = (k: number, f: (v: number) => boolean) => {
    let best = -1, n = 0;
    for (let b = -w; b <= w; b += w) for (let a = -1; a <= 1; a++) {
      const v = src[k + a + b];
      if (!f(v)) continue;
      let c = 0;
      for (let d = -w; d <= w; d += w) for (let e = -1; e <= 1; e++) c += +(src[k + e + d] === v);
      if (c > n) (n = c), (best = v);
    }
    return best;
  };
  const beds = is((v) => v === S.ballast), between = beds && box(box(beds, 3, true), 3, false), wide = is(land), kept = wide && box(box(wide, 1, false), 1, true), paved = is(street);
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
    const k = j * w + i, v = src[k];
    if (open(v)) {
      if (between?.[k]) g[k] = S.ballast;
      else if (!kept![k]) {
        const to = most(k, (q) => street(q) || q === S.ballast);
        if (to >= 0) g[k] = to;
      }
    } else if (paved && street(v)) {
      // (no two by two cells of street with this one in it)
      let whole = false;
      for (const [a, b] of [[0, 0], [-1, 0], [0, -w], [-1, -w]]) whole ||= !!(paved[k + a + b] && paved[k + a + b + 1] && paved[k + a + b + w] && paved[k + a + b + w + 1]);
      if (whole) continue;
      const to = most(k, land);
      if (to >= 0) g[k] = to;
    }
  }
}
writeFileSync(path.join(work, 'surface.bin'), out);
writeFileSync(path.join(work, 'sections.json'), JSON.stringify(sections));
const count = new Array(13).fill(0);
for (let k = 0; k < N; k++) count[out[k]]++;
console.log(Object.entries(S).map(([n, i]) => `${n} ${((count[i] * CELL * CELL) / 1e6).toFixed(2)}`).join('  '), 'km²;  ward', (mask.data.reduce((a, v) => a + (v >= 128 ? 64 : 0), 0) / 1e6).toFixed(2), 'km²');
