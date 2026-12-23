// The junctions as a driver sees them: nodes that lie inside one another's mouths are one junction, a junction has
// arms, some have signals. The map's signals, crossings and stop signs are found on their streets, signals that stand
// together get one controller, and every arm gets its phase: 0 the bigger street, 1 the one across it.
import path from 'node:path';
import { RANK, type Edge } from './network';
import { readOsm, type OsmNode } from './osm';
import { hash, osmRoads, src, tileOf, type City, type Course } from './streets';

export interface Arm {
  edge: number;
  /** 0: the junction is at the edge's `a`, 1: at its `b` */
  end: 0 | 1;
  /** outwards, a few metres from the mouth */
  dx: number;
  dz: number;
  rank: number;
  /** carriageway (m) */
  width: number;
  /** traffic comes in here, goes out here */
  into: boolean;
  away: boolean;
  phase: 0 | 1;
}
export interface Core {
  id: number;
  /** junctions of the map (indices) */
  nodes: number[];
  x: number;
  z: number;
  arms: Arm[];
  /** controller, 0 = no signals */
  signal: number;
  name: string;
  /** the biggest arm's rank */
  rank: number;
  /** the bigger street's axis */
  ax: number;
  az: number;
}
export interface Control {
  x: number;
  z: number;
  cycle: number;
  offset: number;
  split: number;
  /** what it belongs to: a junction, or a crossing between junctions */
  core: number;
}
export interface Crossing {
  edge: number;
  /** along the edge (m) */
  s: number;
  /** controller, 0 = none */
  signal: number;
  /** the vehicles' phase there */
  phase: 0 | 1;
  /** the junction whose mouth it lies at (−1 = between junctions), and which end of the edge that is */
  core: number;
  end: 0 | 1;
  /** made by rule, not mapped */
  made: boolean;
}
export interface Stop {
  edge: number;
  s: number;
  /** 1: for traffic with the line, −1: against it */
  dir: 1 | -1;
  /** made by rule, not mapped */
  made: boolean;
}
export interface Streets {
  cores: Core[];
  /** core of a junction (index), −1 = none (a street that only goes on, a dead end) */
  coreOf: Int32Array;
  controls: Control[];
  crossings: Crossing[];
  stops: Stop[];
  /** where a street crosses a railway track on the ground */
  rails: { edge: number; s: number }[];
}

const key = (x: number, z: number) => `${Math.round(Math.round(x * 1000) / 10)},${Math.round(Math.round(z * 1000) / 10)}`;

/** Where the map's nodes lie on the streets. */
export function onStreets(courses: (Course | null)[]) {
  const at = new Map<string, { edge: number; s: number }[]>();
  for (const q of courses) {
    if (!q) continue;
    const l = q.e.line;
    for (let i = 0, s = 0; i < l.length; i += 2) {
      if (i) s += Math.hypot(l[i] - l[i - 2], l[i + 1] - l[i - 1]);
      const k = key(l[i], l[i + 1]);
      (at.get(k) ?? at.set(k, []).get(k)!).push({ edge: q.e.id, s });
    }
  }
  return (n: OsmNode) => at.get(key(n.x, n.z)) ?? [];
}

export function junctions(c: City, courses: (Course | null)[]): Streets {
  const { edges, junctions: J, joint } = c;
  const misc = readOsm(path.join(src, 'osm/b_misc.json')), find = onStreets(courses);
  // ---- nodes inside one another's mouths
  const up = J.map((_, i) => i), root = (i: number) => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  const drives = (e: Edge) => e.cls !== 'walk' && e.cls !== 'motorway';
  for (const q of courses) if (q?.inner && drives(q.e) && RANK[q.e.cls] >= 2 && q.e.length < 60) up[root(joint.get(q.e.b)!)] = root(joint.get(q.e.a)!);
  const groups = new Map<number, number[]>();
  J.forEach((_, i) => (groups.get(root(i)) ?? groups.set(root(i), []).get(root(i))!).push(i));
  const cores: Core[] = [], coreOf = new Int32Array(J.length).fill(-1);
  for (const nodes of groups.values()) {
    const arms: Arm[] = [], inside = new Set(nodes);
    for (const n of nodes) for (const id of J[n].edges) {
      const e = edges[id], q = courses[id];
      if (!q || !drives(e)) continue;
      const a = joint.get(e.a)!, b = joint.get(e.b)!;
      if (inside.has(a) && inside.has(b) && q.inner) continue;
      const end = a === n ? 0 : 1;
      if (a === b && arms.some((r) => r.edge === id)) continue;
      const m = Math.min(q.n - 1, Math.round(((end ? q.mb : q.ma) + 4) * ((q.n - 1) / Math.max(1, e.length)))), i = end ? q.n - 1 - m : m, sign = end ? -1 : 1;
      arms.push({ edge: id, end, dx: q.dx[i] * sign, dz: q.dz[i] * sign, rank: RANK[e.cls], width: q.wl + q.wr, into: !e.oneway || end === 1, away: !e.oneway || end === 0, phase: 0 });
    }
    if (arms.length < 3) continue;
    const x = nodes.reduce((s, n) => s + J[n].x, 0) / nodes.length, z = nodes.reduce((s, n) => s + J[n].z, 0) / nodes.length;
    const id = cores.length;
    for (const n of nodes) coreOf[n] = id;
    cores.push({ id, nodes, x, z, arms, signal: 0, name: '', rank: Math.max(...arms.map((a) => a.rank)), ax: 0, az: 1 });
  }

  // ---- signals: on a junction's node, on one of its arms close to it, or alone at a crossing
  const lone: { x: number; z: number; edge: number; s: number }[] = [], lit = new Set<number>(), names = new Map<number, string>();
  /** the junction an arm's place belongs to: the one whose mouth is within `reach` */
  const near = (edge: number, s: number, reach: number): { core: number; end: 0 | 1 } | null => {
    const q = courses[edge]!, a = coreOf[joint.get(q.e.a)!], b = coreOf[joint.get(q.e.b)!], da = s - q.ma, db = q.e.length - q.mb - s;
    const best: { core: number; end: 0 | 1; d: number }[] = [];
    if (a >= 0 && da < reach) best.push({ core: a, end: 0, d: da });
    if (b >= 0 && db < reach) best.push({ core: b, end: 1, d: db });
    // (between two junctions close together a crossing belongs to the one with signals)
    best.sort((p, r) => (cores[r.core].signal ? 20 : 0) - (cores[p.core].signal ? 20 : 0) + p.d - r.d);
    return best[0] ?? null;
  };
  const signalled = (t: Record<string, string>) => t.highway === 'traffic_signals' || (t.highway === 'crossing' && (/traffic_signals/.test(t.crossing ?? '') || t['crossing:signals'] === 'yes'));
  for (const n of misc.nodes) {
    if (!signalled(n.tags)) continue;
    const t = tileOf(n.x, n.z);
    if (t < 0 || !c.zone[t]) continue;
    const j = joint.get(n.id), here = j === undefined ? -1 : coreOf[j];
    const label = n.tags.highway === 'traffic_signals' ? (n.tags['name:ja'] ?? n.tags.name ?? '') : '';
    if (here >= 0 && cores[here].arms.filter((a) => a.rank >= 2).length >= 3) {
      lit.add(here);
      if (label) names.set(here, label);
      continue;
    }
    for (const p of find(n)) {
      const e = edges[p.edge];
      if (!drives(e) || !courses[p.edge]) continue;
      const m = near(p.edge, p.s, n.tags.highway === 'traffic_signals' ? 24 : 14);
      if (m && cores[m.core].arms.filter((a) => a.rank >= 2).length >= 3) {
        lit.add(m.core);
        if (label && !names.has(m.core)) names.set(m.core, label);
      } else lone.push({ x: n.x, z: n.z, edge: p.edge, s: p.s });
    }
  }
  // junctions with signals that stand close together change together
  const controls: Control[] = [{ x: 0, z: 0, cycle: 0, offset: 0, split: 0, core: -1 }];
  const list = [...lit], cu = list.map((_, i) => i), cr = (i: number): number => (cu[i] === i ? i : (cu[i] = cr(cu[i])));
  for (let i = 0; i < list.length; i++) for (let k = i + 1; k < list.length; k++) if (Math.hypot(cores[list[i]].x - cores[list[k]].x, cores[list[i]].z - cores[list[k]].z) < 36) cu[cr(k)] = cr(i);
  const control = new Map<number, number>();
  const make = (x: number, z: number, core: number, size: number, split: number) => {
    // 90 s for a small one, 140 s for the biggest, in steps of ten as they are set
    const cycle = Math.min(140, 90 + 10 * Math.round(size));
    controls.push({ x, z, core, cycle, offset: Math.floor(hash('offset', Math.round(x), Math.round(z)) * cycle), split });
    return controls.length - 1;
  };
  for (let i = 0; i < list.length; i++) {
    const r = cr(i), all = list.filter((_, k) => cr(k) === r), arms = all.flatMap((k) => cores[k].arms);
    // the main axis: of all the arms' directions (a line, not a way) the one the big ones agree on
    let cx = 0, cz = 0;
    for (const a of arms) {
      const w = a.width * (1 + a.rank) ** 2, two = 2 * Math.atan2(a.dz, a.dx), top = a.rank === Math.max(...arms.map((b) => b.rank));
      if (!top) continue;
      (cx += w * Math.cos(two)), (cz += w * Math.sin(two));
    }
    if (Math.hypot(cx, cz) < 1e-6 * arms.length) {
      const a = arms.reduce((p, q) => (q.width > p.width ? q : p));
      (cx = Math.cos(2 * Math.atan2(a.dz, a.dx))), (cz = Math.sin(2 * Math.atan2(a.dz, a.dx)));
    }
    let half = Math.atan2(cz, cx) / 2;
    // (two big streets that cross as equals pull the mean between them: take the bigger arm's own line then)
    const fits = arms.filter((a) => Math.abs(a.dx * Math.cos(half) + a.dz * Math.sin(half)) > 0.9).length;
    if (fits < 2) {
      const a = arms.reduce((p, q) => (q.rank * 100 + q.width > p.rank * 100 + p.width ? q : p));
      half = Math.atan2(a.dz, a.dx);
    }
    const ax = Math.cos(half), az = Math.sin(half);
    for (const k of all) {
      (cores[k].ax = ax), (cores[k].az = az);
      for (const a of cores[k].arms) a.phase = Math.abs(a.dx * ax + a.dz * az) >= Math.SQRT1_2 ? 0 : 1;
    }
    let n = control.get(r);
    if (n === undefined) {
      const main = arms.filter((a) => a.phase === 0), side = arms.filter((a) => a.phase === 1), top = (l: Arm[]) => Math.max(0, ...l.map((a) => a.rank + a.width / 12));
      const p = top(main), q = top(side), rank = Math.max(...arms.map((a) => a.rank));
      n = make(all.reduce((s, k) => s + cores[k].x, 0) / all.length, all.reduce((s, k) => s + cores[k].z, 0) / all.length, all[0], (rank - 2) * 0.8 + arms.length * 0.3, Math.min(0.66, Math.max(0.5, 0.5 + (p - q) * 0.05)));
      control.set(r, n);
    }
    cores[list[i]].signal = n;
    cores[list[i]].name = names.get(list[i]) ?? '';
  }
  // crossings with signals between junctions: one controller for both halves of a divided road
  const loneOf = new Map<string, number>(), left = lone.slice();
  while (left.length) {
    const g = [left.pop()!];
    for (let i = 0; i < g.length; i++) for (let k = left.length - 1; k >= 0; k--) if (Math.hypot(left[k].x - g[i].x, left[k].z - g[i].z) < 30) g.push(...left.splice(k, 1));
    const x = g.reduce((s, p) => s + p.x, 0) / g.length, z = g.reduce((s, p) => s + p.z, 0) / g.length;
    const n = make(x, z, -1, Math.max(...g.map((p) => RANK[edges[p.edge].cls])) - 2, 0.6);
    for (const p of g) loneOf.set(`${p.edge}|${p.s.toFixed(1)}`, n);
  }

  // ---- crossings: where the map has them, and at the mouths of the bigger streets where there are signals
  const crossings: Crossing[] = [];
  const add = (x: Crossing) => {
    if (crossings.some((o) => o.edge === x.edge && Math.abs(o.s - x.s) < 7)) return;
    crossings.push(x);
  };
  for (const n of misc.nodes) {
    const t = n.tags;
    if (t.highway !== 'crossing' && !(t.highway === 'traffic_signals' && (t.crossing === 'traffic_signals' || t.crossing_ref === 'zebra'))) continue;
    const tile = tileOf(n.x, n.z);
    if (tile < 0 || !c.zone[tile]) continue;
    if (t.crossing === 'unmarked' || t.crossing === 'no' || t['crossing:markings'] === 'no') continue;
    const known = !!(t.crossing || t['crossing:markings'] || t.crossing_ref || t['crossing:signals']);
    for (const p of find(n)) {
      const q = courses[p.edge], e = edges[p.edge];
      if (!q || !drives(e) || q.lv[Math.min(q.n - 1, Math.round(p.s))] === 2) continue;
      // (a node that says nothing: only where a zebra would be, on a street with a kerb or some width)
      if (!known && RANK[e.cls] < 3 && q.wl + q.wr < 5) continue;
      if (e.cls === 'lane' && !known) continue;
      const m = near(p.edge, p.s, 16), core = m ? cores[m.core] : null, on = signalled(t);
      const arm = core?.arms.find((a) => a.edge === p.edge && a.end === m!.end);
      const own = loneOf.get(`${p.edge}|${p.s.toFixed(1)}`) ?? 0;
      const signal = core?.signal && (on || RANK[e.cls] >= 3 || !own) ? core.signal : on ? own : 0;
      add({ edge: p.edge, s: p.s, signal, phase: core?.signal === signal && arm ? arm.phase : 0, core: m ? m.core : -1, end: m ? m.end : 0, made: false });
    }
  }
  // (a junction the map knows its crossings of has no others; nor has one that a footbridge leads over)
  const bridges = osmRoads().ways.filter((w) => /footway|pedestrian|path/.test(w.tags.highway) && w.tags.bridge && w.tags.bridge !== 'no').map((w) => w.line);
  const place = (edge: number, s: number) => {
    const q = courses[edge]!, i = Math.min(q.n - 1, Math.round((s / Math.max(1, q.e.length)) * (q.n - 1)));
    return [q.x[i], q.z[i]] as const;
  };
  for (const k of cores) if (k.signal) {
    const mapped = crossings.filter((x) => x.core === k.id && !x.made).map((x) => place(x.edge, x.s));
    if (mapped.length > 2 || bridges.some((l) => l.some((_, i) => i % 2 === 0 && Math.hypot(l[i] - k.x, l[i + 1] - k.z) < 35))) continue;
    for (const a of k.arms) {
      const q = courses[a.edge]!;
      if (a.rank < 3 || q.inner || coreOf[joint.get(q.e.a)!] === coreOf[joint.get(q.e.b)!]) continue;
      const s = a.end ? q.e.length - q.mb - 2.6 : q.ma + 2.6;
      if (s < 3 || s > q.e.length - 3 || q.lv[Math.min(q.n - 1, Math.round(s))] === 2 || crossings.some((x) => x.edge === a.edge && !x.made && Math.abs(x.s - s) < 28)) continue;
      // (its own may lie farther in, on the piece between a side street and the junction proper)
      const [x, z] = place(a.edge, s);
      if (mapped.some(([u, v]) => (x - u) * a.dx + (z - v) * a.dz > -8 && (x - u) * a.dx + (z - v) * a.dz < 60 && Math.abs((x - u) * a.dz - (z - v) * a.dx) < a.width / 2 + 9)) continue;
      add({ edge: a.edge, s, signal: k.signal, phase: a.phase, core: k.id, end: a.end, made: true });
    }
  }

  // ---- stops: where the map has the sign, and where a small street meets a bigger one without signals
  const stops: Stop[] = [];
  const halt = (x: Stop) => {
    if (!stops.some((o) => o.edge === x.edge && o.dir === x.dir && Math.abs(o.s - x.s) < 9)) stops.push(x);
  };
  for (const n of misc.nodes) if (n.tags.highway === 'stop') for (const p of find(n)) {
    const q = courses[p.edge], e = edges[p.edge];
    if (!q || !drives(e)) continue;
    // (the sign stands on the way to the nearer junction; the map says so by the way's direction, which `reverse` turned)
    const m = near(p.edge, p.s, 30);
    if (!m || cores[m.core].signal) continue;
    const dir = m.end ? 1 : -1;
    if (e.oneway && dir < 0) continue;
    halt({ edge: p.edge, s: m.end ? Math.max(p.s, e.length - q.mb - 1.2) : Math.min(p.s, q.ma + 1.2), dir, made: false });
  }
  for (const k of cores) {
    if (k.signal) continue;
    const arms = k.arms.filter((a) => a.rank >= 2);
    if (arms.length < 3) continue;
    const top = Math.max(...arms.map((a) => a.rank));
    for (const a of arms) {
      if (!a.into || a.width < 3.2 || courses[a.edge]!.inner) continue;
      const q = courses[a.edge]!, s = a.end ? q.e.length - q.mb - 1.2 : q.ma + 1.2;
      if (stops.some((o) => o.edge === a.edge && o.dir === (a.end ? 1 : -1))) continue;
      // the arm that goes straight on
      const on = arms.filter((b) => b !== a && b.dx * a.dx + b.dz * a.dz < -0.8);
      const across = arms.filter((b) => b !== a && Math.abs(b.dx * a.dx + b.dz * a.dz) < 0.75);
      const bigger = across.some((b) => b.rank > a.rank) && a.rank < top;
      // among equals the narrower gives way, at every second such junction; a stem always meets a street that goes on
      const equal = !bigger && across.length >= 2 && across.every((b) => b.rank >= a.rank && b.width > a.width + (on.length ? 0.9 : -0.4)) && hash('stop', Math.round(k.x), Math.round(k.z)) < (on.length ? 0.5 : 0.4);
      if (bigger || equal) halt({ edge: a.edge, s, dir: a.end ? 1 : -1, made: true });
    }
  }
  const rails = misc.nodes.filter((n) => n.tags.railway === 'level_crossing').flatMap((n) => find(n).filter((p) => courses[p.edge] && drives(edges[p.edge]) && edges[p.edge].level === 0));
  return { cores, coreOf, controls, crossings, stops, rails };
}
