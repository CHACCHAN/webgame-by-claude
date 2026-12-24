// The road network: OpenStreetMap's ways cut at their junctions, with what a street needs to be drawn and driven:
// lanes, directions, level (bridge / tunnel), and its cross-section measured on the survey's road areas.
import path from 'node:path';
import { AREA } from './area';
import { bendWays } from './curves';
import { readOsm, type OsmNode, type OsmWay } from './osm';

export type RoadClass = 'motorway' | 'trunk' | 'primary' | 'secondary' | 'tertiary' | 'street' | 'lane' | 'walk';
/** how big a road is, for who gives way and what is drawn on the map */
export const RANK: Record<RoadClass, number> = { motorway: 7, trunk: 6, primary: 5, secondary: 4, tertiary: 3, street: 2, lane: 1, walk: 0 };

export interface Edge {
  id: number;
  way: number;
  cls: RoadClass;
  /** the class's slip road */
  link: boolean;
  a: number;
  b: number;
  line: number[];
  length: number;
  name: string;
  /** 1: only from a to b; 0: both ways */
  oneway: 0 | 1;
  /** lanes with the line (all of them on a one-way road) and against it; 0 = no marked lanes */
  fwd: number;
  back: number;
  /** 0 on the ground, > 0 a bridge, < 0 a tunnel */
  level: number;
  /** km/h */
  limit: number;
  turn?: string;
  sidewalk?: string;
  surface?: string;
  /** the clearance signed over it (m) */
  height?: number;
}

export interface Junction {
  id: number;
  x: number;
  z: number;
  edges: number[];
  tags: Record<string, string>;
}

const CLASS: Record<string, RoadClass> = {
  motorway: 'motorway', trunk: 'trunk', primary: 'primary', secondary: 'secondary', tertiary: 'tertiary', unclassified: 'street', residential: 'street',
  living_street: 'street', road: 'street', service: 'lane', pedestrian: 'walk',
};
/**
 * Ways the map calls tunnels that only pass under a bridge or a terrace: they are streets on the ground here, open to
 * the sky on both sides (ふれあい通り under the terrace of the metropolitan government; two streets of 千駄ヶ谷 under the
 * 中央線's viaduct).
 */
const ON_THE_GROUND = new Set([60719573, 60719576, 214116577, 214108460]);
/** the lower 中央通り: the two carriageways from its cut to the loop at the bottom of the pit before the station's west side */
export const CHUO = new Set([230395551, 26959788, 264976793, 230395552]);
/** … and that loop, on the ground there: the survey takes the pit for a yard */
export const PIT = new Set([264976789, 1365718073]);
/** how far such a street reaches to either side of its line (m): the pit's floor beside it is no street */
export const pitStrip = (e: Pick<Edge, 'fwd' | 'back'>) => Math.max(1, e.fwd + e.back) * 1.6 + 0.6;
/** halfway up the pit's walls, over its streets (m): what the elevation model has lower is its floor */
export const PIT_WALL = 3.3;
/** the streets at the pit's bottom, how high they lie (m; `y`: the profiles, cm), and what lies within 45 m of them */
export function pitOf(edges: Edge[], y: number[][]) {
  const streets = edges.filter((e) => PIT.has(e.way) && e.level === 0), x = streets.flatMap((e) => e.line.filter((_, i) => !(i & 1))), z = streets.flatMap((e) => e.line.filter((_, i) => i & 1)), R = 45;
  if (!streets.length) return null;
  return { streets, y: streets.reduce((s, e) => s + y[e.id][0] / 100, 0) / streets.length, box: [Math.min(...x) - R, Math.min(...z) - R, Math.max(...x) + R, Math.max(...z) + R] as [number, number, number, number] };
}
/**
 * The underpasses that can be driven: 新宿御苑トンネル, 諏訪通りトンネル, 新目白通り under 山手通り, 千駄ヶ谷トンネル, 甲州街道 under
 * 山手通り at 初台, 明治通り's bypass beside 新宿御苑, 中央通り; every other way under ground is closed
 */
export const UNDERPASS = new Set([24053389, 59339165, 1044092714, 1225125326, 101995426, 190617336, 161682828, 893372314, 893332469, 822778173, ...CHUO]);
/** … and those of them that go straight on over the ground while the other street comes up to a bridge over them: no ramps lead down to them */
export const STRAIGHT = new Set([101995426, 190617336, 161682828, ...CHUO]);
/** the expressway's four short tunnels between 千駄ヶ谷 and 赤坂見附, both ways: driven through too */
export const TUBES = new Set([165913317, 165913327, 165913329, 24636426, 816254801, 816254800, 372483363, 372483362, 23594607]);
/** a yard's way over the expressway's cut at 赤坂, which the survey outlines as a lid 40 m wide: built as wide as the way is */
export const SLIM = new Set([816254805]);
/** the Yamanote's four tracks under 目白通り and its station: a street's bridge over a cutting */
const OPEN_TRACKS = new Set([709822633, 709822634, 709822728, 709822731]);
/** passages for a lane through the embankments of the 中央線, where the map draws the tracks as lying on the ground: a bridge each */
const PASSAGES = new Set([98726946, 169674703, 169674711]);
/** … and how high the first of them is (m) */
const LOW: Record<number, number> = { 98726946: 2.8 };
/**
 * The two carriageways of 抜弁天通り where a street passes under them: the map calls the one a bridge from end to end of its
 * bank, the other only for half the width. Both are one between the same two places (x, z, x, z)
 */
const BANKS: Record<number, [number, number, number, number]> = { 154125435: [135.6, 251, 157.5, 251], 255280988: [157.5, 259, 148.56, 260.4] };
/** a drive on the upper level of 都庁通り that the map draws without its bridge */
const ON_THE_DECK = new Map([[384908616, 1]]);
/** a yard's way on a deck inside 新宿駅: nothing drives there */
const INDOORS = new Set([1214841279]);
const LIMIT: Record<RoadClass, number> = { motorway: 60, trunk: 50, primary: 50, secondary: 40, tertiary: 40, street: 30, lane: 20, walk: 10 };

export const lengthOf = (l: number[]) => {
  let s = 0;
  for (let i = 2; i < l.length; i += 2) s += Math.hypot(l[i] - l[i - 2], l[i + 1] - l[i - 1]);
  return s;
};

/** a way cut in three (or two, where the bridge begins or ends with it): a bridge only between two places on it */
function banked(w: OsmWay, [ax, az, bx, bz]: [number, number, number, number]): OsmWay[] {
  const n = w.nodes.length, at = (x: number, z: number) => {
    let best = Infinity, s = 0;
    for (let i = 0, run = 0; i + 1 < n; i++) {
      const px = w.line[2 * i], pz = w.line[2 * i + 1], dx = w.line[2 * i + 2] - px, dz = w.line[2 * i + 3] - pz, l = Math.hypot(dx, dz), t = Math.min(1, Math.max(0, ((x - px) * dx + (z - pz) * dz) / (l * l || 1))), d = Math.hypot(px + dx * t - x, pz + dz * t - z);
      if (d < best) (best = d), (s = run + t * l);
      run += l;
    }
    return s;
  };
  const L = lengthOf(w.line), [s0, s1] = [at(ax, az), at(bx, bz)].sort((p, q) => p - q), a = s0 < 0.5 ? 0 : s0, b = L - s1 < 0.5 ? L : s1, cut = [0, a, b, L], run = [0];
  const ends = [w.nodes[0], a ? 2e13 + 2 * (w.id % 1e9) : w.nodes[0], b < L ? 2e13 + 2 * (w.id % 1e9) + 1 : w.nodes[n - 1], w.nodes[n - 1]];
  for (let i = 1; i < n; i++) run.push(run[i - 1] + Math.hypot(w.line[2 * i] - w.line[2 * i - 2], w.line[2 * i + 1] - w.line[2 * i - 1]));
  return [0, 1, 2].filter((k) => cut[k + 1] > cut[k]).map((k) => {
    const inner = w.nodes.map((_, i) => i).filter((i) => run[i] > cut[k] + 0.01 && run[i] < cut[k + 1] - 0.01), line = cutLine(w.line, cut[k], cut[k + 1]), { bridge, layer, ...plain } = w.tags;
    return { ...w, nodes: [ends[k], ...inner.map((i) => w.nodes[i]), ends[k + 1]], line: [line[0], line[1], ...inner.flatMap((i) => [w.line[2 * i], w.line[2 * i + 1]]), line.at(-2)!, line.at(-1)!], tags: k === 1 ? { ...plain, bridge: bridge ?? 'yes', layer: layer ?? '1' } : plain };
  });
}

export function readNetwork(src: string) {
  const { ways } = readOsm(path.join(src, 'osm/b_roads.json'));
  const misc = readOsm(path.join(src, 'osm/b_misc.json'));
  const inArea = (x: number, z: number) => x > AREA.x0 - 60 && x < AREA.x1 + 60 && z > AREA.z0 - 60 && z < AREA.z1 + 60;
  const picked: { w: OsmWay; cls: RoadClass; link: boolean }[] = [];
  for (const w of ways) {
    const h = w.tags.highway, link = h.endsWith('_link'), cls = CLASS[link ? h.slice(0, -5) : h];
    // (closed but for some hours of the week: MOA番街's streets)
    if (!cls || w.tags.area === 'yes' || w.tags.indoor === 'yes' || (w.tags.access === 'no' && !w.tags['motor_vehicle:conditional'])) continue;
    if (cls === 'lane' && (w.tags.service === 'parking_aisle' || w.tags.service === 'driveway' || w.tags.service === 'drive-through' || w.tags.covered === 'yes')) continue;
    if (cls === 'walk' && w.nodes[0] === w.nodes.at(-1)) continue;
    let any = false;
    for (let i = 0; i < w.line.length && !any; i += 2) any = inArea(w.line[i], w.line[i + 1]);
    if (any) for (const part of w.id in BANKS ? banked(w, BANKS[w.id]) : [w]) picked.push({ w: part, cls: INDOORS.has(w.id) ? 'walk' : cls, link });
  }
  const uses = new Map<number, number>();
  for (const { w } of picked) w.nodes.forEach((n, i) => uses.set(n, (uses.get(n) ?? 0) + (i === 0 || i === w.nodes.length - 1 ? 2 : 1)));
  const tagged = new Map<number, OsmNode>(misc.nodes.map((n) => [n.id, n]));
  const edges: Edge[] = [], junctions = new Map<number, Junction>();
  const joint = (id: number, x: number, z: number, e: number) => {
    let j = junctions.get(id);
    if (!j) junctions.set(id, (j = { id, x, z, edges: [], tags: tagged.get(id)?.tags ?? {} }));
    j.edges.push(e);
  };
  for (const { w, cls, link } of picked) {
    const t = w.tags, reverse = t.oneway === '-1', oneway = t.oneway === 'yes' || reverse || cls === 'motorway' || (t.junction === 'roundabout' && t.oneway !== 'no') ? 1 : 0;
    const lanes = +(t.lanes ?? 0) || 0;
    const level = ON_THE_GROUND.has(w.id) ? 0 : ON_THE_DECK.has(w.id) ? ON_THE_DECK.get(w.id)! : t.tunnel && t.tunnel !== 'no' && t.tunnel !== 'building_passage' ? Math.min(-1, +(t.layer ?? -1) || -1) : t.bridge && t.bridge !== 'no' ? Math.max(1, +(t.layer ?? 1) || 1) : 0;
    const nodes = reverse ? w.nodes.slice().reverse() : w.nodes;
    const line: number[] = [];
    for (let i = 0; i < w.nodes.length; i++) {
      const k = reverse ? w.nodes.length - 1 - i : i;
      line.push(w.line[2 * k], w.line[2 * k + 1]);
    }
    let from = 0;
    for (let i = 1; i < nodes.length; i++) {
      if (i < nodes.length - 1 && uses.get(nodes[i])! < 2) continue;
      const part = line.slice(2 * from, 2 * i + 2), length = lengthOf(part);
      if (length > 0.3) {
        const fwdTag = +(t['lanes:forward'] ?? 0) || 0, backTag = +(t['lanes:backward'] ?? 0) || 0;
        const both = lanes || (cls === 'trunk' || cls === 'primary' || cls === 'secondary' ? 2 : 0);
        const e: Edge = {
          id: edges.length, way: w.id, cls, link, a: nodes[from], b: nodes[i], line: part, length, name: t.name ?? '', oneway,
          fwd: oneway ? lanes || (RANK[cls] >= 4 ? 2 : 1) : fwdTag || Math.ceil(both / 2), back: oneway ? 0 : backTag || Math.floor(both / 2), level,
          limit: +(t.maxspeed ?? 0) || LIMIT[cls],
        };
        const turn = t['turn:lanes'] ?? t['turn:lanes:forward'];
        if (turn) e.turn = turn;
        if (t.sidewalk) e.sidewalk = t.sidewalk;
        if (t.surface) e.surface = t.surface;
        if (+(t.maxheight ?? 0) || LOW[w.id]) e.height = +(t.maxheight ?? 0) || LOW[w.id];
        edges.push(e);
        joint(e.a, part[0], part[1], e.id);
        joint(e.b, part.at(-2)!, part.at(-1)!, e.id);
      }
      from = i;
    }
  }
  bendWays(edges);
  alignMouths(edges, junctions);
  for (const e of edges) if (e.cls === 'motorway') e.length = lengthOf(e.line);
  return { edges, junctions, misc, ways };
}

/**
 * Where two of the expressway's tunnels open side by side and the map has one of them end a few metres before the other,
 * the longer one is cut to the other's length: one front for both, with no ground left standing between their mouths.
 */
export function alignMouths(edges: Pick<Edge, 'id' | 'way' | 'level' | 'a' | 'b' | 'line'>[], junctions: ReadonlyMap<number, Pick<Junction, 'x' | 'z' | 'edges'>>) {
  const byId = new Map(edges.map((e) => [e.id, e])), tips = edges.filter((e) => e.level < 0 && TUBES.has(e.way)).flatMap((e) => ([0, 1] as const).map((end) => {
    const l = e.line, i = end ? l.length - 2 : 0, j = end ? l.length - 4 : 2, d = Math.hypot(l[i] - l[j], l[i + 1] - l[j + 1]) || 1;
    return { e, end, x: l[i], z: l[i + 1], dx: (l[i] - l[j]) / d, dz: (l[i + 1] - l[j + 1]) / d };
  }));
  for (const [n, p] of tips.entries()) for (const q of tips.slice(n + 1)) {
    const rx = q.x - p.x, rz = q.z - p.z, h = Math.hypot(p.dx + q.dx, p.dz + q.dz) || 1, more = (rx * (p.dx + q.dx) + rz * (p.dz + q.dz)) / h;
    if (p.e === q.e || Math.hypot(rx, rz) > 14 || p.dx * q.dx + p.dz * q.dz < 0.9 || Math.abs(more) < 0.3) continue;
    const { e, end } = more > 0 ? q : p, node = end ? e.b : e.a, j = junctions.get(node), beside = j?.edges.filter((k) => k !== e.id);
    if (!j || beside?.length !== 1) continue;
    const o = byId.get(beside[0])!;
    if (o.level < 0) continue;
    const L = lengthOf(e.line), cut = Math.abs(more), off = end ? cutLine(e.line, L - cut, L) : cutLine(e.line, 0, cut);
    e.line = end ? cutLine(e.line, 0, L - cut) : cutLine(e.line, cut, L);
    // (the open stretch goes on as far as the tunnel no longer does; both run the same way through the node, or not)
    const inwards = end ? off : pairs(off).reverse().flat(), before = pairs(inwards).reverse().flat();
    o.line = o.a === node ? [...inwards.slice(0, -2), ...o.line] : [...o.line, ...before.slice(2)];
    (j.x = inwards[0]), (j.z = inwards[1]);
    for (const t of [p, q]) if (t.e === e && t.end === end) (t.x = j.x), (t.z = j.z);
  }
}
const pairs = (l: readonly number[]) => Array.from({ length: l.length / 2 }, (_, i) => [l[2 * i], l[2 * i + 1]]);

export interface Rail {
  id: number;
  a: number;
  b: number;
  line: number[];
  length: number;
  /** the line's name (山手線 …), '' for sidings */
  name: string;
  level: number;
  /** running line (not a siding, yard track or crossover) */
  main: boolean;
  tram: boolean;
}

/** The tracks above ground and in cuttings, one line per track, cut where tracks meet and where a bridge or tunnel begins. */
export function readRails(src: string): Rail[] {
  const { ways } = readOsm(path.join(src, 'osm/b_misc.json')), lanes = readOsm(path.join(src, 'osm/b_roads.json')).ways.filter((w) => PASSAGES.has(w.id)).map((w) => w.line);
  const picked = ways.filter((w) => w.tags.railway === 'rail' || w.tags.railway === 'tram');
  /** where along it a track crosses one of the passages */
  const passed = (l: number[]) => {
    let run = 0;
    for (let i = 0; i + 3 < l.length; i += 2) {
      const ax = l[i], az = l[i + 1], dx = l[i + 2] - ax, dz = l[i + 3] - az, L = Math.hypot(dx, dz);
      for (const m of lanes) for (let j = 0; j + 3 < m.length; j += 2) {
        const ex = m[j + 2] - m[j], ez = m[j + 3] - m[j + 1], D = dx * ez - dz * ex, u = ((m[j] - ax) * ez - (m[j + 1] - az) * ex) / D, v = ((m[j] - ax) * dz - (m[j + 1] - az) * dx) / D;
        if (D && u >= 0 && u <= 1 && v >= 0 && v <= 1) return run + u * L;
      }
      run += L;
    }
    return null;
  };
  const uses = new Map<number, number>(), out: Rail[] = [];
  for (const w of picked) w.nodes.forEach((n, i) => uses.set(n, (uses.get(n) ?? 0) + (i === 0 || i === w.nodes.length - 1 ? 2 : 1)));
  for (const w of picked) {
    const t = w.tags;
    // (tracks the map calls covered tunnels run on the ground under a street's deck or a terminal: 新宿駅南口, 目白)
    const under = t.tunnel && t.tunnel !== 'no' && t.tunnel !== 'building_passage' && t.covered !== 'yes' && !OPEN_TRACKS.has(w.id);
    const level = under ? Math.min(-1, +(t.layer ?? -1) || -1) : t.bridge && t.bridge !== 'no' ? Math.max(1, +(t.layer ?? 1) || 1) : 0;
    let from = 0;
    for (let i = 1; i < w.nodes.length; i++) {
      if (i < w.nodes.length - 1 && uses.get(w.nodes[i])! < 2) continue;
      const line = w.line.slice(2 * from, 2 * i + 2), length = lengthOf(line);
      const put = (line: number[], level: number, a: number, b: number) => out.push({ id: out.length, a, b, line, length: lengthOf(line), name: t.name ?? '', level, main: !t.service, tram: t.railway === 'tram' });
      if (length > 0.3) {
        // (cut 4 m before and behind the middle of a passage)
        const s = level ? null : passed(line);
        if (s === null) put(line, level, w.nodes[from], w.nodes[i]);
        else {
          const at = [0, Math.max(1, s - 4), Math.min(length - 1, s + 4), length], n = 1e12 + 2 * out.length;
          put(cutLine(line, at[0], at[1]), 0, w.nodes[from], n), put(cutLine(line, at[1], at[2]), 1, n, n + 1), put(cutLine(line, at[2], at[3]), 0, n + 1, w.nodes[i]);
        }
      }
      from = i;
    }
  }
  return out;
}

/** the piece of a line between two distances along it */
export function cutLine(line: number[], from: number, to: number) {
  const out: number[] = [];
  let run = 0;
  for (let i = 0; i + 3 < line.length; i += 2) {
    const dx = line[i + 2] - line[i], dz = line[i + 3] - line[i + 1], L = Math.hypot(dx, dz), a = Math.max(0, from - run), b = Math.min(L, to - run);
    if (L > 0 && a <= b) {
      if (!out.length) out.push(line[i] + (dx * a) / L, line[i + 1] + (dz * a) / L);
      if (b > a) out.push(line[i] + (dx * b) / L, line[i + 1] + (dz * b) / L);
    }
    run += L;
  }
  return out;
}

/** Places every `step` metres along a line: x, z, the unit direction there, and the distance run. */
export function samples(line: number[], step: number) {
  const L = lengthOf(line), n = Math.max(1, Math.round(L / step)), out: { x: number; z: number; dx: number; dz: number; s: number }[] = [];
  let i = 2, run = 0;
  for (let k = 0; k <= n; k++) {
    const s = (L * k) / n;
    let seg = Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]);
    while (run + seg < s - 1e-6 && i + 2 < line.length) {
      run += seg;
      i += 2;
      seg = Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]);
    }
    const t = seg > 0 ? Math.min(1, (s - run) / seg) : 0;
    out.push({ x: line[i - 2] + (line[i] - line[i - 2]) * t, z: line[i - 1] + (line[i + 1] - line[i - 1]) * t, dx: (line[i] - line[i - 2]) / (seg || 1), dz: (line[i + 1] - line[i - 1]) / (seg || 1), s });
  }
  return out;
}
