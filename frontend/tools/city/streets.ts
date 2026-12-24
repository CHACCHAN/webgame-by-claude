// What the steps for the network, the paint and the things along the streets share: the ground read back, every
// street's carriageway measured metre by metre, where it opens into a junction, which streets run on into each other,
// and which junctions have signals.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { AREA, TILE } from './area';
import { RANK, samples, type Edge, type Junction } from './network';
import { readOsm } from './osm';
import { Grid } from './raster';
import { openings, type Underpass } from './under';

export const work = process.env.CITY_WORK ?? '.', src = process.env.CITY_SRC ?? '.';
export const CELL = 0.5, nx = (AREA.x1 - AREA.x0) / CELL, nz = (AREA.z1 - AREA.z0) / CELL;
export const TX = (AREA.x1 - AREA.x0) / TILE, TZ = (AREA.z1 - AREA.z0) / TILE;
const t0 = performance.now();
export const log = (s: string) => console.log(((performance.now() - t0) / 1000).toFixed(1).padStart(6), s);
export const json = <T>(f: string) => JSON.parse(readFileSync(path.join(work, f), 'utf8')) as T;
export const cellOf = (x: number, z: number) => {
  const i = Math.floor((x - AREA.x0) / CELL), j = Math.floor((z - AREA.z0) / CELL);
  return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i;
};
export const tileOf = (x: number, z: number) => {
  const i = Math.floor((x - AREA.x0) / TILE), j = Math.floor((z - AREA.z0) / TILE);
  return i < 0 || j < 0 || i >= TX || j >= TZ ? -1 : j * TX + i;
};
export const median = (v: number[]) => (v.length ? v.slice().sort((a, b) => a - b)[Math.floor(v.length / 2)] : 0);
/** a number in 0 … 1 that belongs to a place or a name and never changes */
export const hash = (...v: (number | string)[]) => {
  let h = 2166136261;
  for (const c of v.join('|')) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
};
/** heading in 1/256 turns (0 = +z, a quarter turn = +x) */
export const turn = (dx: number, dz: number) => (Math.round((Math.atan2(dx, dz) / (2 * Math.PI)) * 256) + 512) % 256;

export interface City {
  edges: Edge[];
  junctions: Junction[];
  /** index into `junctions` by the map's node */
  joint: Map<number, number>;
  /** the tiles that are built in full */
  zone: Uint8Array;
  surface: Uint8Array;
  label: Uint8Array;
  deck: Uint16Array;
  decks: number[];
  y: number[][];
  under: Underpass[];
  /** the ground's openings for the underpasses */
  hole: (x: number, z: number) => boolean;
}

let mapped: ReturnType<typeof readOsm> | null = null;
/** the map's ways, read once */
export const osmRoads = () => (mapped ??= readOsm(path.join(src, 'osm/b_roads.json')));

export function loadCity(): City {
  const net = json<{ edges: Edge[]; junctions: Junction[] }>('network.json'), p = json<{ decks: number[]; y: number[][] }>('profiles.json');
  // shopping streets that are closed to vehicles for some hours only (新宿三丁目, 歌舞伎町) are streets
  const hours = new Set(osmRoads().ways.filter((w) => w.tags.highway === 'pedestrian' && /^no @/.test(w.tags['motor_vehicle:conditional'] ?? w.tags['access:conditional'] ?? '')).map((w) => w.id));
  for (const e of net.edges) if (e.cls === 'walk' && hours.has(e.way)) e.cls = 'street';
  const zone = new Uint8Array(TX * TZ);
  const text = readFileSync(path.join(work, 'tiles.ndjson'), 'utf8');
  for (const m of text.matchAll(/^\{"i":(\d+),"j":(\d+)/gm)) zone[+m[2] * TX + +m[1]] = 1;
  const under = json<Underpass[]>('under.json');
  const holes: Grid[] = [];
  for (const u of under) for (const r of openings(u)) {
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (let i = 0; i < r.length; i += 2) (a = Math.min(a, r[i])), (b = Math.max(b, r[i])), (c = Math.min(c, r[i + 1])), (d = Math.max(d, r[i + 1]));
    const x0 = Math.floor(a) - 1, z0 = Math.floor(c) - 1, g = new Grid(x0, z0, CELL, Math.ceil((b - x0 + 1) / CELL), Math.ceil((d - z0 + 1) / CELL));
    g.fill(r);
    holes.push(g);
  }
  return {
    edges: net.edges, junctions: net.junctions, joint: new Map(net.junctions.map((j, i) => [j.id, i])), zone,
    surface: new Uint8Array(readFileSync(path.join(work, 'surface.bin'))), label: new Uint8Array(readFileSync(path.join(work, 'ground.bin'))),
    deck: new Uint16Array(new Uint8Array(readFileSync(path.join(work, 'deck.bin'))).buffer), decks: p.decks, y: p.y, under,
    hole: (x, z) => holes.some((g) => g.at(x, z) >= 128),
  };
}

/** where a stretch of street lies: 0 on the ground, 1 on a bridge, 2 in an underpass (LEVEL in the pack's format) */
export type Lv = 0 | 1 | 2;

/** a street measured every metre */
export interface Course {
  e: Edge;
  n: number;
  s: Float32Array;
  x: Float64Array;
  z: Float64Array;
  /** direction of the line */
  dx: Float32Array;
  dz: Float32Array;
  /** the carriageway's edges left and right of the line (m) */
  l: Float32Array;
  r: Float32Array;
  /** 1 where there is a kerb on that side, 0 where the side is open (a street joins, a forecourt) */
  kl: Uint8Array;
  kr: Uint8Array;
  lv: Uint8Array;
  /** 1 where the right (left) side ends at another carriageway's paint, not at a kerb */
  ml: Uint8Array;
  mr: Uint8Array;
  /** from either end to where the street is a street (m): the mouth, and each side's own */
  ma: number;
  mb: number;
  /** typical widths over the open stretch (m) */
  wl: number;
  wr: number;
  /** no open stretch: a piece inside a junction */
  inner: boolean;
  /** the survey has no carriageway here (beyond its edge): the street is known, its ground is not */
  bare: boolean;
  /** a bridge whose carriageway is not told from its pavements in the ground's labels: laid out by its lanes */
  ruled: boolean;
}

/** How high a street lies `s` metres along its line (m), NaN where nothing says it. */
export const heightOn = (c: Pick<City, 'y'>, e: Edge, s: number) => {
  const y = c.y[e.id];
  return y?.length ? y[Math.min(y.length - 1, Math.round((s / Math.max(1, e.length)) * (y.length - 1)))] / 100 : NaN;
};

/** Measures every street that touches the built zone. */
export function measure(c: City): (Course | null)[] {
  const { edges, surface, label, deck, zone } = c, N = edges.length, out: (Course | null)[] = new Array(N).fill(null);
  const wanted = (e: Edge) => {
    if (e.cls === 'motorway') return false;
    for (let i = 0; i < e.line.length; i += 2) {
      const t = tileOf(e.line[i], e.line[i + 1]);
      if (t >= 0 && zone[t]) return true;
    }
    return false;
  };
  // the big roads' lines by place, to tell one carriageway of a divided road from the other
  const byCell = new Map<number, { x: number; z: number; dx: number; dz: number; e: Edge; y: number }[]>();
  const bucket = (x: number, z: number) => Math.floor((x - AREA.x0) / 32) * 4096 + Math.floor((z - AREA.z0) / 32);
  for (const e of edges) if (e.cls !== 'walk' && e.cls !== 'motorway' && RANK[e.cls] >= 3) samples(e.line, 4).forEach((p, i) => {
    const k = bucket(p.x, p.z);
    let l = byCell.get(k);
    if (!l) byCell.set(k, (l = []));
    l.push({ ...p, e, y: heightOn(c, e, 4 * i) });
  });
  const beside = (e: Edge, x: number, z: number, dx: number, dz: number, s: number) => {
    let left = Infinity, right = Infinity;
    const y = heightOn(c, e, s);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of byCell.get(bucket(x + a * 32, z + b * 32)) ?? []) {
      // (on a bridge, and between one and a street on the ground: beside each other where they lie as high. A whole junction
      // may lie on one, over the mouth of a tunnel, and no kerb parts the streets that run into each other there)
      const bridge = e.level > 0 || q.e.level > 0;
      if (q.e === e || ((bridge || Math.sign(q.e.level) !== Math.sign(e.level)) && !(Math.abs(q.y - y) < 1)) || Math.abs(q.dx * dx + q.dz * dz) < (bridge ? 0.7 : 0.9)) continue;
      const rx = q.x - x, rz = q.z - z, along = rx * dx + rz * dz, off = rx * -dz + rz * dx;
      if (Math.abs(along) > 2.6 || Math.abs(off) < 2.2 || Math.abs(off) > 40) continue;
      if (off > 0) right = Math.min(right, off);
      else left = Math.min(left, -off);
    }
    return [left, right];
  };
  // where the expressway lies on the ground a street beside it ends at its barrier: the survey shows one road
  const fast = new Map<number, { x: number; z: number; dx: number; dz: number; half: number }[]>();
  for (const e of edges) if (e.cls === 'motorway' && !e.level) for (const p of samples(e.line, 2)) {
    const k = bucket(p.x, p.z);
    (fast.get(k) ?? fast.set(k, []).get(k)!).push({ ...p, half: (e.fwd + e.back) * 1.625 + 1.35 });
  }
  const barrier = (x: number, z: number, dx: number, dz: number, side: 1 | -1) => {
    let d = Infinity;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of fast.get(bucket(x + a * 32, z + b * 32)) ?? []) {
      const rx = q.x - x, rz = q.z - z, off = (rx * -dz + rz * dx) * side;
      if (Math.abs(rx * dx + rz * dz) < 1.6 && off > q.half + 1 && Math.abs(q.dx * dx + q.dz * dz) > 0.8) d = Math.min(d, off - q.half);
    }
    return d;
  };
  const tubes = new Map<number, Underpass>();
  for (const u of c.under) for (const i of u.edges) tubes.set(i < 0 ? -1 - i : i, u);
  /** the underpass whose mouth reaches into the street before it (`under.ts` ON), at a place on that street's line */
  const mouth = (x: number, z: number) => c.under.find(({ pts }) => [0, pts.length - 24].some((k) => [0, 1, 2, 3, 4, 5, 6, 7].some((i) => Math.hypot(pts[k + 3 * i] - x, pts[k + 3 * i + 1] - z) < 1.3)));
  for (const e of edges) {
    if (!wanted(e)) continue;
    const tube = tubes.get(e.id);
    if (e.level < 0 && !tube) continue;
    const at = samples(e.line, 1), n = at.length, f = () => new Float32Array(n), b = () => new Uint8Array(n);
    const q: Course = { e, n, s: f(), x: new Float64Array(n), z: new Float64Array(n), dx: f(), dz: f(), l: f(), r: f(), kl: b(), kr: b(), lv: b(), ml: b(), mr: b(), ma: 0, mb: 0, wl: 0, wr: 0, inner: false, bare: false, ruled: false };
    out[e.id] = q;
    // directions without the corners of a polyline: over two metres each way
    for (let i = 0; i < n; i++) (q.s[i] = at[i].s), (q.x[i] = at[i].x), (q.z[i] = at[i].z);
    for (let i = 0; i < n; i++) {
      const u = Math.max(0, i - 2), v = Math.min(n - 1, i + 2);
      let dx = q.x[v] - q.x[u], dz = q.z[v] - q.z[u];
      const m = Math.hypot(dx, dz) || 1;
      if (m < 1e-6) (dx = at[i].dx), (dz = at[i].dz);
      (q.dx[i] = dx / m), (q.dz[i] = dz / m);
    }
    const onDeck = e.level > 0;
    // (beside the open ramp of an underpass the carriageway ends at the ramp's wall: the survey, from above, shows one road)
    const ramp = !onDeck && !tube && at.some((p, i) => i % 3 === 0 && [-9, -6, -3, 0, 3, 6, 9].some((o) => c.hole(p.x - p.dz * o, p.z + p.dx * o)));
    const road = (x: number, z: number) => {
      const k = cellOf(x, z);
      return k >= 0 && (onDeck ? deck[k] !== 0 && label[k] === 1 : surface[k] === 0 && !(ramp && c.hole(x, z)));
    };
    for (let i = 0; i < n; i++) {
      const x = q.x[i], z = q.z[i], dx = q.dx[i], dz = q.dz[i];
      const below = e.level < 0 ? tube : !onDeck && c.hole(x, z) ? tube ?? mouth(x, z) : undefined;
      if (below) {
        q.lv[i] = 2;
        q.l[i] = q.r[i] = below.half;
        q.kl[i] = q.kr[i] = 1;
        continue;
      }
      q.lv[i] = onDeck ? 1 : 0;
      const [bl, br] = RANK[e.cls] >= 3 ? beside(e, x, z, dx, dz, q.s[i]) : [Infinity, Infinity];
      const cast = (side: 1 | -1, far: number) => {
        const ox = -dz * side, oz = dx * side, wall = onDeck ? Infinity : barrier(x, z, dx, dz, side), max = Math.min(26, far - 1.4, wall);
        let t = 0, last = 0;
        while (t < 2.2 && !road(x + ox * t, z + oz * t)) t += 0.25;
        if (t >= 2.2) return [0, 0];
        for (; t < max; t += 0.25) {
          if (road(x + ox * t, z + oz * t)) last = t;
          else if (t - last > 0.6) break;
        }
        // (two carriageways that touch, without an island up to the other one's line: they meet in the middle)
        return t >= max && max < 26 ? (max === wall ? [wall, 0] : [far / 2, 1]) : [last + 0.12, 0];
      };
      const L = cast(-1, bl), R = cast(1, br);
      (q.l[i] = L[0]), (q.r[i] = R[0]), (q.ml[i] = L[1]), (q.mr[i] = R[1]);
    }
    let none = 0;
    for (let i = 0; i < n; i++) if (!q.l[i] && !q.r[i]) none++;
    if (onDeck && none > n * 0.4) {
      // the deck's own width, less what the lanes need: the rest is pavement on the outer side
      q.ruled = true;
      none = 0;
      const need = (e.fwd + e.back) * 1.625 + 0.45;
      for (let i = 0; i < n; i++) {
        const x = q.x[i], z = q.z[i], dx = q.dx[i], dz = q.dz[i], [bl, br] = RANK[e.cls] >= 3 ? beside(e, x, z, dx, dz, q.s[i]) : [Infinity, Infinity];
        const cast = (side: 1 | -1, far: number) => {
          let t = 0, last = 0;
          const max = Math.min(26, far / 2 + 0.25);
          for (; t < max; t += 0.25) {
            const k = cellOf(x - dz * side * t, z + dx * side * t);
            if (k >= 0 && deck[k]) last = t;
            else if (t - last > 0.6) break;
          }
          return t >= max && max < 26 ? [far / 2, 1] : [last, 0];
        };
        const L = cast(-1, bl), R = cast(1, br);
        if (!L[0] && !R[0]) none++;
        const lanes = e.fwd + e.back;
        q.l[i] = L[1] ? L[0] : lanes ? Math.min(need, L[0] - 0.3) : Math.max(0, L[0] - 0.3);
        q.r[i] = R[1] ? R[0] : lanes ? Math.min(need, R[0] - 0.3) : Math.max(0, R[0] - 0.3);
        (q.ml[i] = L[1]), (q.mr[i] = R[1]);
      }
    }
    q.bare = none > n * 0.6;
    if (q.bare) {
      // (its width as its class has it, for the map and the way there)
      const lanes = Math.max(e.fwd + e.back, RANK[e.cls] >= 3 ? 2 : 1), w = Math.max(e.cls === 'lane' || e.cls === 'walk' ? 3.2 : 4.6, lanes * 3.1 + 0.8);
      q.wl = q.wr = w / 2;
    } else mouths(q);
    if (onDeck && !q.bare && e.length > 5 && (q.inner || q.ma + q.mb > e.length * 0.5)) {
      // a bridge runs from one bank to the other: where the labels do not show it, it is as wide as what leads onto it (strands.ts)
      (q.ruled = true), (q.inner = false), (q.ma = q.mb = 0);
      q.kl.fill(1), q.kr.fill(1);
    }
  }
  return out;
}

/** Finds on either side where there is a kerb and where the side opens up, and from that the street's mouths. */
function mouths(q: Course) {
  const { n } = q;
  // from the narrowest place outwards: a taper widens slowly, a junction all at once
  let best = Infinity, from = n >> 1;
  for (let i = Math.floor(n * 0.15); i <= Math.ceil((n - 1) * 0.85); i++) {
    const w = q.l[i] + q.r[i] + (q.l[i] && q.r[i] ? 0 : 60);
    if (w < best - 0.3 || (w < best + 0.3 && Math.abs(i - n / 2) < Math.abs(from - n / 2))) (best = Math.min(best, w)), (from = i);
  }
  // (a side farther off than a street with these lanes can have is no kerb of it: the piece lies in the open of a junction)
  const lanes = q.e.fwd + q.e.back, far = RANK[q.e.cls] >= 3 ? lanes * 3.6 + 5.5 : 9;
  for (const [w, k, m] of [[q.l, q.kl, q.ml], [q.r, q.kr, q.mr]] as const) for (const dir of [1, -1]) {
    let cur = w[from];
    for (let i = from; i >= 0 && i < n; i += dir) {
      // (the paint of the carriageway beside it is as good as a kerb, an island's end there no opening)
      if (q.lv[i] === 2 || (m[i] && w[i] < far)) {
        (k[i] = 1), (cur = w[i]);
        continue;
      }
      const v = w[i], on = v > 0 && v <= cur + 0.8 && v < far;
      k[i] = on ? 1 : 0;
      // (an open side: what lies beyond it is as wide as what lay before, give or take a taper)
      if (on) cur += Math.min(0.12, v - cur);
      else cur += 0.02;
    }
  }
  const run = (k: Uint8Array, end: 0 | 1) => {
    // the mouth ends where five metres of kerb begin (or the street's middle is reached)
    let open = 0;
    for (let i = 0; i < n; i++) {
      const at = end ? n - 1 - i : i;
      if (k[at]) {
        let ok = true;
        for (let u = 1; u < 5 && ok; u++) {
          const v = end ? at - u : at + u;
          if (v >= 0 && v < n && !k[v]) ok = false;
        }
        if (ok) break;
      }
      open = i + 1;
    }
    return open;
  };
  const step = n > 1 ? q.s[n - 1] / (n - 1) : 1;
  q.ma = Math.min(q.e.length, Math.max(run(q.kl, 0), run(q.kr, 0)) * step);
  q.mb = Math.min(q.e.length, Math.max(run(q.kl, 1), run(q.kr, 1)) * step);
  const L: number[] = [], R: number[] = [];
  for (let i = 0; i < n; i++) if (q.s[i] >= q.ma && q.s[i] <= q.e.length - q.mb) {
    if (q.kl[i]) L.push(q.l[i]);
    if (q.kr[i]) R.push(q.r[i]);
  }
  q.inner = q.ma + q.mb > q.e.length - 3;
  q.wl = median(L.length ? L : [...q.l]), (q.wr = median(R.length ? R : [...q.r]));
}
