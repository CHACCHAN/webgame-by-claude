// Step 6: the streets as a network for the map, the way there and the traffic: every street that touches the built
// zone with its lanes, its measured cross-section, its heights where it leaves the ground, the signals' controllers and
// the places where vehicles halt.
//   CITY_WORK=… CITY_SRC=… npx tsx tools/city/roads.ts → roads.bin, roadindex.json, deckways.json
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROAD, HOLD, readRoadSurvey, encodeRoads, type Roads, type Street } from '../../src/game/city/format';
import { Files } from './cover';
import { streetsOf } from './crossings';
import { bandsOf } from './express';
import { readStock } from './floors';
import { arrows } from './lanes';
import { streetName } from './names';
import { noon, oneWay } from './narrow';
import { RANK, TUBES, pitOf, samples, type Edge, type Rail } from './network';
import { SPAN, Strips, place, readSpans } from './spans';
import { edgeAt, nearest } from './strands';
import { cellOf, json, log, median, tileOf, work } from './streets';

const { c, courses, js, net, holds } = streetsOf(), { edges, junctions } = c;
const sections = json<Record<string, { l: number[]; r: number[]; pl: number[]; pr: number[] }>>('sections.json');
const tubes = new Set<number>();
for (const u of c.under) for (const i of u.edges) tubes.add(i < 0 ? -1 - i : i);
for (const e of edges) if (e.level < 0 && TUBES.has(e.way)) tubes.add(e.id);
/** the streets at the bottom of the station's plaza: they lie on the land, but their ends run in under the street above, whose height one would get from the land there */
const sunk = new Set(pitOf(edges, c.y)?.streets.map((e) => e.id));

/** in the list: whatever touches the built zone and can be driven on: no way under ground but the underpasses and the expressway's tunnels */
const wanted = (e: Edge) => (e.level >= 0 || tubes.has(e.id)) && samples(e.line, 16).some((p) => {
  const t = tileOf(p.x, p.z);
  return t >= 0 && c.zone[t];
});
const dm = (v: number) => Math.max(0, Math.round(v * 10));
/** the expressway's edges left and right of its line (m): on a viaduct and in a tube as wide as that is between its walls */
const fast = new Map<number, [number, number]>();
{
  const own = readSpans(work, edges, json<{ rails: Pick<Rail, 'line'>[] }>('profiles.json').rails).filter((s) => (s.t === SPAN.viaduct || s.t === SPAN.tube) && edges[s.edge].cls === 'motorway'), all = new Strips(own, 0);
  for (const s of own) {
    // as far as one can go to either side at the same height, over the strips beside it too, all along it
    const wide = ([-1, 1] as const).map((side) => {
      const v: number[] = [];
      for (let k = 0.5; k < s.at.length - 1; k++) {
        const p = place(s, k);
        let o = 0.5;
        while (o < 7 && all.at(p.x - p.dz * side * o, p.z + p.dx * side * o).some((h) => Math.abs(h.y - p.y) < 0.3)) o += 0.25;
        v.push(o - 0.25);
      }
      return Math.min(...v) - 0.3;
    });
    fast.set(s.edge, [Math.min(6, wide[0]), Math.min(6, wide[1])]);
  }
  // on the ground: as far as the road goes, or half-way to the carriageway of the other direction
  const ground = edges.filter((e) => e.cls === 'motorway' && e.level === 0).map((e) => ({ e, at: samples(e.line, 2) }));
  for (const { e, at } of ground) {
    const others = ground.filter((o) => o.e !== e).flatMap((o) => o.at), wide = [6, 6];
    for (const p of at) {
      if (Math.min(p.s, e.length - p.s) < Math.min(8, e.length / 3)) continue;
      const near = others.filter((o) => Math.abs(o.x - p.x) < 14 && Math.abs(o.z - p.z) < 14 && o.dx * p.dx + o.dz * p.dz < -0.5);
      ([-1, 1] as const).forEach((side, q) => {
        let o = 0.5;
        for (; o < 6.3; o += 0.25) {
          const x = p.x - p.dz * side * o, z = p.z + p.dx * side * o, k = cellOf(x, z);
          if (k < 0 || c.surface[k] !== 0 || near.some((n) => Math.hypot(n.x - x, n.z - z) < o)) break;
        }
        wide[q] = Math.min(wide[q], o - 0.55);
      });
    }
    fast.set(e.id, [Math.max(1.2, wide[0]), Math.max(1.2, wide[1])]);
  }
  // where its lanes are painted, so that whoever drives by the streets' widths keeps to them (`traffic/paths.ts` leaves
  // 35 cm to the median, 45 to the edge)
  for (const b of bandsOf(readStock(work), new Files(work), (x, z) => c.zone[tileOf(x, z)] > 0).bands) {
    const mid = median([...b.c]), half = (b.lanes * median([...b.w])) / 2;
    fast.set(b.e.id, [Math.max(1.2, half - mid + 0.45), Math.max(1.2, half + mid + 0.35)]);
  }
}
/** where the open street begins at one of its ends when none was seen on the ground: at the edge of the streets it meets */
const mouth = (e: Edge, end: number) => Math.max(0, ...junctions[c.joint.get(end)!].edges.map((i) => (i === e.id || !courses[i] || courses[i]!.bare ? 0 : Math.max(courses[i]!.wl, courses[i]!.wr))));
/** what a street is at least wide (m), where the ground shows less of it */
const LEAST: Record<string, number> = { walk: 1.6, lane: 2.4, street: 3 };
const names = [''], nameOf = new Map<string, number>([['', 0]]), index = new Array<number>(edges.length).fill(-1), node = new Map<number, number>();
const g: Roads = { names, nodes: [], streets: [], controllers: js.controls.map((k) => ({ cycle: k.cycle, offset: k.offset, split: k.split })) };
const at = (id: number) => {
  let n = node.get(id);
  if (n === undefined) {
    const k = c.joint.get(id)!, core = js.coreOf[k];
    node.set(id, (n = g.nodes.length));
    g.nodes.push({ x: Math.round(junctions[k].x * 10), z: Math.round(junctions[k].z * 10), signal: core >= 0 ? js.cores[core].signal : 0 });
  }
  return n;
};
// (streets close to each other stand close to each other in the file: it packs better, and the map draws by place)
const order = edges.filter(wanted).sort((p, q) => tileOf(p.line[0], p.line[1]) - tileOf(q.line[0], q.line[1]) || p.id - q.id);
for (const e of order) {
  const q = courses[e.id], p = net.on(e.id, e.length / 2), part = p && p.st.parts[p.st.part[nearest(p.st, p.S)]], s = sections[e.id];
  const name = streetName(e.name);
  let n = nameOf.get(name);
  if (n === undefined) nameOf.set(name, (n = names.length)), names.push(name);
  const line: number[] = [];
  for (let i = 0; i < e.line.length; i += 2) {
    const x = Math.round(e.line[i] * 10), z = Math.round(e.line[i + 1] * 10), k = line.length;
    if (!k || x !== line[k - 2] || z !== line[k - 1]) line.push(x, z);
  }
  // the lanes as they are painted; on a street that no strand carries, as mapped
  let fwd = e.fwd, back = e.back, pl = median(s.pl) / 10, pr = median(s.pr) / 10;
  if (p && part) {
    [fwd, back] = part.back ? [part.nb, part.nf] : [part.nf, part.nb];
    const walk = (v: Float32Array, k: Uint8Array) => {
      const l: number[] = [];
      for (let i = part.from; i <= part.to; i++) if (k[i]) l.push(v[i]);
      return median(l);
    };
    const L = walk(p.st.pl, p.st.kl), R = walk(p.st.pr, p.st.kr);
    [pl, pr] = part.back ? [R, L] : [L, R];
  }
  if (e.oneway) (fwd = Math.max(1, fwd)), (back = 0);
  const lanes = Math.max(1, fwd + back), wide = e.cls === 'motorway' ? lanes * 1.75 + 1.2 : e.cls === 'walk' && !(q && !q.bare) ? Math.max(3, median(s.l) / 10 + median(s.r) / 10) / 2 : (lanes * 3.1 + 0.8) / 2;
  let [l, r] = fast.get(e.id) ?? (q ? [q.wl, q.wr] : [wide, wide]), ma = q ? q.ma : 0, mb = q ? q.mb : 0;
  // (the expressway's lanes lie where they are painted: a ramp's between parapets that leave them no more)
  const more = fast.has(e.id) ? 0 : (e.cls === 'motorway' ? 1.8 + 3 * lanes : LEAST[e.cls] ?? 5) - l - r;
  if (more > 0) (l += more / 2), (r += more / 2);
  // (a street all of which lies in junctions has no open stretch: its two mouths meet)
  if (ma + mb > e.length && e.length > 20) (ma = Math.min(mouth(e, e.a), 0.45 * e.length)), (mb = Math.min(mouth(e, e.b), 0.45 * e.length));
  if (ma + mb > e.length) (ma = (e.length * ma) / (ma + mb)), (mb = e.length - ma);
  const tube = tubes.has(e.id), street: Street = {
    a: at(e.a), b: at(e.b), cls: ROAD[e.cls], link: e.link, oneway: e.oneway === 1, fwd: Math.min(15, fwd), back: Math.min(15, back),
    level: tube ? (e.level < 0 ? -1 : 0) : Math.max(0, e.level), limit: e.limit, name: n, line, l: dm(l), r: dm(r), pl: dm(pl), pr: dm(pr),
    ma: dm(ma), mb: Math.floor(mb * 10), y: tube || e.level > 0 || sunk.has(e.id) ? c.y[e.id] : [], turn: [], holds: [],
  };
  index[e.id] = g.streets.length;
  g.streets.push(street);
}
// where vehicles halt, and the arrows on the way there
const arrowsOf = new Map<number, { with?: number[]; against?: number[] }>();
let lost = 0;
for (const h of holds) {
  const p = edgeAt(h.st, h.S), i = index[p.edge];
  if (i < 0) {
    lost++;
    continue;
  }
  g.streets[i].holds.push({ at: dm(p.s), back: h.dir < 0 !== p.back, kind: HOLD[h.kind], signal: h.kind === 'signal' ? h.signal : 0, phase: h.phase });
  if (h.kind !== 'signal') continue;
  for (const d of [9, 33, 58]) {
    const S = h.S - h.dir * d, t = arrows(h.st, S, h.dir, h.core >= 0 ? js.cores[h.core] : null), e = S > 0 && S < h.st.s[h.st.n - 1] ? edgeAt(h.st, S) : null;
    if (!e || !t.length) break;
    const o = arrowsOf.get(e.edge) ?? arrowsOf.set(e.edge, {}).get(e.edge)!, list = t.map((v) => (v < 0 ? 255 : v));
    if (h.dir < 0 === e.back) o.with ??= list;
    else o.against ??= list;
  }
}
for (const s of g.streets) s.holds.sort((p, q) => p.at - q.at);
for (const [id, o] of arrowsOf) {
  const s = g.streets[index[id]];
  if (!s) continue;
  const a = o.with?.length === s.fwd ? o.with : new Array<number>(s.fwd).fill(255), b = o.against?.length === s.back ? o.against : new Array<number>(s.back).fill(255);
  if ([...a, ...b].some((v) => v < 255)) s.turn = [...a, ...b];
}
// a street too narrow for two cars to pass each other is driven one way, all of it the same: as the map has it for the
// afternoon, else on from its one-way pieces, else as most of it is drawn (the traffic drives on what is bigger than a
// side street, and on side streets from 6 m on: `traffic/paths.ts`)
let single = 0;
for (const st of net.strands) {
  const tight = st.parts.filter(({ tight, q }) => tight && index[q.e.id] >= 0 && !q.e.level && (RANK[q.e.cls] > RANK.street || q.wl + q.wr >= 6));
  if (!tight.length) continue;
  const vote = st.parts.reduce((v, p) => v + (p.back ? -1 : 1) * p.q.e.length * (p.q.e.oneway ? 1e4 : tight.includes(p) ? 1e3 * noon(p.tags) || 1 : 0), 0);
  for (const { back, q } of tight) {
    const i = index[q.e.id];
    (g.streets[i] = oneWay(g.streets[i], back === vote < 0 ? 1 : -1, Math.round(q.e.length * 10))), (single += q.e.length / 1000);
  }
}
const bytes = encodeRoads(g), same = JSON.stringify(readRoadSurvey(bytes).streets) === JSON.stringify(g.streets);
if (!same) throw new Error('the streets do not come back as they were written');
writeFileSync(path.join(work, 'roads.bin'), bytes);
writeFileSync(path.join(work, 'roadindex.json'), JSON.stringify(index));

// the bridges whose carriageway the ground's labels do not show (they call it pavement): its outline, from the streets
// before and after it; and the stretches (`across`) where what lies across all of a bridge is the pavement or the
// island of the street below
const ways: { edge: number; ring: number[]; across?: 1 }[] = [];
for (const st of net.strands) for (const p of st.parts) {
  if (index[p.q.e.id] < 0 || p.q.e.level <= 0) continue;
  const ring = (from: number, to: number, across?: 1) => {
    const l: number[] = [], r: number[] = [];
    for (let i = from; i <= to; i++) {
      l.push(st.x[i] + st.dz[i] * st.l[i], st.z[i] - st.dx[i] * st.l[i]);
      r.unshift(st.x[i] - st.dz[i] * st.r[i], st.z[i] + st.dx[i] * st.r[i]);
    }
    ways.push({ edge: p.q.e.id, ring: [...l, ...r].map((v) => Math.round(v * 100) / 100), across });
  };
  let wrong = 0, all = 0, from = -1;
  for (let i = p.from; i <= p.to + 1; i++) {
    let w = 0, n = 0;
    for (let o = -st.l[i] + 0.6; i <= p.to && o < st.r[i] - 0.5; o += 0.5) {
      const k = cellOf(st.x[i] - st.dz[i] * o, st.z[i] + st.dx[i] * o);
      if (k < 0 || !c.deck[k]) continue;
      n++;
      if (c.label[k] === 2 || c.label[k] === 3) w++;
    }
    (wrong += w), (all += n);
    if (n && w > 0.4 * n) from = from < 0 ? i : from;
    else if (from >= 0) ring(Math.max(p.from, from - 2), Math.min(p.to, i + 1), 1), (from = -1);
  }
  if (wrong >= 20 && wrong >= 0.12 * all) ring(p.from, p.to);
}
writeFileSync(path.join(work, 'deckways.json'), JSON.stringify(ways));

const count = (f: (s: Street) => boolean) => g.streets.filter(f).length, all = g.streets.flatMap((s) => s.holds);
log(`roads.bin ${(bytes.length / 1024).toFixed(0)} kB: ${g.nodes.length} nodes (${g.nodes.filter((n) => n.signal).length} with signals), ${g.streets.length} streets (${count((s) => s.level > 0)} bridges, ${count((s) => s.level < 0)} under ground, ${count((s) => s.cls === ROAD.motorway)} motorway, ${count((s) => s.cls === ROAD.walk)} for people), ${names.length - 1} names, ${g.controllers.length - 1} controllers`);
log(`${single.toFixed(2)} km of streets too narrow for two cars are driven one way`);
log(`${all.length} halts (${all.filter((h) => h.kind === HOLD.signal).length} at signals, ${all.filter((h) => h.kind === HOLD.stop).length} 止まれ, ${all.filter((h) => h.kind === HOLD.yield).length} at crossings; ${lost} outside), arrows on ${count((s) => s.turn.length > 0)} streets, ${ways.length} bridges in deckways.json`);
