// Step 8: what stands along the streets: signals, lamps, poles and their wires, trees, guard pipes and hedges, signs,
// bus stops, stairs to the underground, mirrors. What the surveys know stands where they say (OpenStreetMap's trees,
// lamps, bus stops and entrances, PLATEAU's furniture round the station); the rest is placed by the rules such things
// follow in Japan, and only where stand.ts finds room for it. Also the names for the map and the blue guide signs.
//   CITY_WORK=… CITY_SRC=… npx tsx tools/city/props.ts → props.ndjson, places.json, guides.json, crossings.json (reads sights.json too:
//   guides.ts says where it comes from)
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PROP, RUN, SIGN, STAIRS, TREE, signalP, type Run } from '../../src/game/city/format';
import { cut, thin } from './arcs';
import { AREA, TILE } from './area';
import { rankAt, runs, streetsOf, type Hold, type Mouth, type Zebra } from './crossings';
import { crossingNames, guides, places } from './guides';
import { readOsm } from './osm';
import type { Furniture } from './plateau';
import { stand, type Face, type Side, type Thing } from './stand';
import { even, nearest, spot, stretches, without, type Strand } from './strands';
import { TX, TZ, cellOf, hash, log, src, work } from './streets';

const base = streetsOf(), { c, courses, js, net, zebras, holds, byStrand, halts, mouths, gates } = base;
const S = stand(c, net), { put, roadside, beside, kerb, near, firm, over, built } = S;
const misc = readOsm(path.join(src, 'osm/b_misc.json'));
log('ground, buildings and the map\'s things read');
const count: Record<string, number> = {}, note = (what: string, o: unknown) => (o ? (count[what] = (count[what] ?? 0) + 1) : 0, o);
/** the side on which the traffic that runs `dir` has its kerb */
const left = (dir: 1 | -1) => -dir as Side;
const width = (st: Strand, i: number) => st.l[i] + st.r[i];
const against = (dir: 1 | -1): Face => (q) => [-q.dx * dir, -q.dz * dir];
/** towards the road, away from it */
const inwards: Face = (q) => [-q.ox, -q.oz], outwards: Face = (q) => [q.ox, q.oz];
const walkway = (st: Strand, i: number, side: Side) => (side < 0 ? st.pl[i] : st.pr[i]);
const hasKerb = (st: Strand, i: number, side: Side) => (side < 0 ? st.kl[i] : st.kr[i]) === 1;
const meets = (st: Strand, i: number, side: Side) => (side < 0 ? st.ml[i] : st.mr[i]) === 1;
/** a number in 0 … 1 that belongs to a street (by its name, else by where it begins) */
const styles = new Map<string, number>();
const style = (st: Strand, what: string) => {
  const p = st.parts.reduce((a, b) => (b.q.e.name && b.q.e.length > a.q.e.length ? b : a), st.parts[0]), key = `${what}|${p.q.e.name || `${Math.round(st.x[0])},${Math.round(st.z[0])}`}`;
  return styles.get(key) ?? styles.set(key, hash(key)).get(key)!;
};
const nameAt = (st: Strand, i: number) => st.parts[st.part[i]].q.e.name;
/** metres to the nearest crossing's edge (negative inside it) */
const toZebra = (st: Strand, s: number) => (byStrand.get(st) ?? []).reduce((d, z) => Math.min(d, Math.abs(z.S - s) - z.l / 2), Infinity);

// ---- the quarter a place lies in, from the buildings round it
const quarter = (() => {
  const G = 64, votes = new Map<number, Map<string, number>>(), key = (x: number, z: number) => Math.floor((z - AREA.z0) / G) * 1024 + Math.floor((x - AREA.x0) / G);
  for (const m of readFileSync(path.join(work, 'buildings.ndjson'), 'utf8').matchAll(/"ring":\[(-?[\d.]+),(-?[\d.]+)[^\n]*?"town":"([^"]*)"/g)) {
    const v = votes.get(key(+m[1], +m[2])) ?? votes.set(key(+m[1], +m[2]), new Map()).get(key(+m[1], +m[2]))!;
    v.set(m[3], (v.get(m[3]) ?? 0) + 1);
  }
  return (x: number, z: number) => {
    let best = '', most = 0;
    for (const [d, w] of [[0, 4], [G, 1], [-G, 1]]) for (const [a, b] of d ? [[d, 0], [0, d]] : [[0, 0]]) for (const [n, k] of votes.get(key(x + a, z + b)) ?? []) if (k * w > most) (most = k * w), (best = n);
    return best;
  };
})();
/** quarters and streets whose cables lie under ground */
const BURIED = /西新宿[一二]丁目|霞ヶ丘町|内藤町|西新宿六丁目/, BUSY = /歌舞伎町一丁目|新宿三丁目|新宿四丁目|西新宿七丁目/;
const NO_POLES = /神楽坂通り|早大通り|区役所通り|セントラルロード|コズミック通り|御苑通り|西武新宿駅前通り|新宿通り|靖国通り|中央通り|スタジアム通り|花道通り|一番街通り|さくら通り/;
/** does this street have its cables on poles? */
const wired = (st: Strand, i: number) => {
  const W = width(st, i), rank = rankAt(st, i);
  if (rank > 3 || W >= 12 || st.lv[i] !== 0 || Math.max(st.pl[i], st.pr[i]) >= 4 || NO_POLES.test(nameAt(st, i))) return false;
  const q = quarter(st.x[i], st.z[i]);
  return !BURIED.test(q) && !(BUSY.test(q) && W >= 6.5);
};

// ---- stairs to the underground: they lie along the pavement, where all of one is free, from the step before its mouth to
// its far end (two that are mapped side by side do not go down into each other: the later one goes the other way or stays away)
let shut = 0;
for (const n of misc.nodes) if (n.tags.railway === 'subway_entrance') {
  const at = net.near(n.x, n.z, 26)[0];
  if (!at || at.st.lv[at.i] !== 0) continue;
  const { st, i } = at, side: Side = at.o > (st.r[i] - st.l[i]) / 2 ? 1 : -1, first = hash('stairs', Math.round(n.x), Math.round(n.z)) < 0.5 ? 1 : -1;
  // (as far from the kerb as mapped, but clear of it and of the wall)
  const lat = Math.max(0, Math.abs(at.o) - kerb(st, i, side));
  const go = () => {
    for (const slide of [0, 1.5, -1.5, 3, -3, 5, -5]) for (const d of [Math.max(1.9, lat), 1.9, 2.4, 3, 3.6]) for (const sign of [first, -first]) {
      const q = beside(st, st.s[i] + slide, side, d), dx = st.dx[i] * sign, dz = st.dz[i] * sign, spot = (u: number, v = 0): [number, number] => [q.x + dx * u - dz * v, q.z + dz * u + dx * v];
      if (Math.hypot(q.x - n.x, q.z - n.z) > 9) continue;
      let ok = [1.6, 3.2, 4.8].every((u) => S.empty(...spot(u), 0, 1.5, 1) && S.over(...spot(u)) > 3);
      for (let u = -0.9; u <= STAIRS.long + 0.3 && ok; u += 0.3) for (const v of [-1.5, -0.75, 0, 0.75, 1.5]) if (!firm(...spot(u, v), 0)) ok = false;
      const o = ok && put(PROP.subway, q.x, q.z, dx, dz, 0, { gap: 1.2 });
      if (!o) continue;
      for (const u of [1.6, 3.2, 4.8, 5.5]) S.block(...spot(u), 1.5);
      return o;
    }
    return null;
  };
  const o = go();
  if (o) note('stairs to the underground', o);
  else shut++;
}
log(`stairs to the underground: ${shut} mapped ones have no room on a pavement`);

// ---- what the survey found round the station
const surveyed: Furniture[] = readFileSync(path.join(work, 'furniture.ndjson'), 'utf8').trim().split('\n').filter((l) => /"kind":(4200|5200|8010|8030|8040|8160)\b/.test(l)).map((l) => JSON.parse(l) as Furniture);
const PIECE = { bollard: 0, post: 1, hydrant: 2, cabinet: 3, rack: 4, bench: 5, mirror: 6, phone: 7, planter: 8 } as const;
/** the way from a place to the nearest street's middle, and along that street */
const toRoad = (x: number, z: number, reach = 30) => {
  const n = net.near(x, z, reach)[0];
  if (!n) return null;
  const { st, i, o } = n, side: Side = o > (st.r[i] - st.l[i]) / 2 ? 1 : -1;
  return { st, i, side, S: st.s[i], out: Math.abs(o) - kerb(st, i, side), ix: st.dz[i] * side, iz: -st.dx[i] * side, dx: st.dx[i], dz: st.dz[i], d: n.d };
};
for (const f of surveyed) {
  const x = (f.min[0] + f.max[0]) / 2, z = (f.min[2] + f.max[2]) / 2, h = f.max[1] - f.min[1], r = toRoad(x, z), [fx, fz] = r ? [r.ix, r.iz] : [0, 1];
  if (f.kind === 4200 && h >= 5 && !near(x, z, 6).some((o) => o.t === PROP.lamp)) note('lamps as surveyed', put(PROP.lamp, x, z, fx, fz, h > 9 ? 1 : 0, { h }));
  if (f.kind === 5200) note('cabinets as surveyed', put(PROP.piece, x, z, -fx, -fz, PIECE.cabinet, { r: 0.5 }));
  if (f.kind === 8030) note('post boxes', put(PROP.piece, x, z, -fx, -fz, PIECE.post, { r: 0.35 }));
  if (f.kind === 8040) note('phone boxes', put(PROP.piece, x, z, fx, fz, PIECE.phone, { r: 0.6 }));
  if (f.kind === 8160) note('benches', put(PROP.piece, x, z, fx, fz, PIECE.bench, { r: 0.7 }));
}

// ---- signals
/** the far side of a junction: where the street goes on beyond it, else what stands opposite */
function beyond(h: Hold): Thing | null {
  const { st, dir } = h, side = left(dir), i = nearest(st, h.S), n = (dir > 0 ? st.parts[st.part[i]].nf : st.parts[st.part[i]].nb) || 1, reach = n > 2 ? 4.4 : n > 1 ? 3.2 : 1.7;
  const face: Face = () => [-h.dx, -h.dz], p = (arm: number) => signalP(h.signal, h.phase, Math.min(7, Math.round(arm)));
  const m = (mouths.get(st) ?? []).filter((k) => k.dir !== dir && (k.S - h.S) * dir > 4 && (k.S - h.S) * dir < 75).sort((a, b) => (a.S - b.S) * dir)[0];
  if (m) {
    const k = nearest(st, m.S), z = (byStrand.get(st) ?? []).find((o) => (o.S - m.S) * dir > -6 && (o.S - m.S) * dir < 9), from = z ? z.S + dir * (z.l / 2 + 0.9) : m.S + dir * 0.6;
    if (Math.abs(st.dx[k] * dir * h.dx + st.dz[k] * dir * h.dz) > 0.6) for (const [a, d] of [[from, 0.6], [z ? z.S - dir * (z.l / 2 + 0.7) : from, 0.6], [from + dir * 3, 0.6], [from + dir * 6, 0.6]]) {
      const o = roadside(PROP.signal, st, a, side, d, p(d + reach), face, { slides: [0, dir, -dir, 2 * dir] });
      if (o) return o;
    }
  }
  // straight ahead across the street that ends the way
  for (const lat of [0, 1.5, -1.5, 3, -3]) {
    const x0 = h.x - h.dz * lat, z0 = h.z + h.dx * lat;
    for (let t = 9, was = false; t < 62; t += 0.5) {
      const x = x0 + h.dx * t, z = z0 + h.dz * t, k = cellOf(x, z);
      if (k < 0) break;
      const road = c.surface[k] === 0;
      if (!road && was && c.surface[k] !== 2) {
        for (const d of [0.6, 0.9, 1.3]) {
          const o = put(PROP.signal, x + h.dx * d, z + h.dz * d, -h.dx, -h.dz, p(0));
          if (o) return o;
        }
        break;
      }
      was = road;
    }
  }
  return null;
}
for (const h of holds) if (h.kind === 'signal' && h.level < 2) {
  const { st, dir } = h, i = nearest(st, h.S), part = st.parts[st.part[i]], n = (dir > 0 ? part.nf : part.nb) || 1, reach = n > 2 ? 4.4 : n > 1 ? 3.2 : 1.7;
  const face: Face = () => [-h.dx, -h.dz], ahead = h.zebra ? h.zebra.S + (dir * h.zebra.l) / 2 : h.S;
  const pole = (s: number, slides: number[]) => {
    for (const d of [0.6, 0.9, 1.3, 1.8]) {
      const o = roadside(PROP.signal, st, s, left(dir), d, signalP(h.signal, h.phase, Math.min(7, Math.round(d + reach))), face, { slides, outs: [0] });
      if (o) return o;
    }
    return null;
  };
  // between junctions one beyond the crossing is enough, on the big roads a second before it
  const alone = h.core < 0;
  if (alone) note('signals', pole(ahead + dir * 0.8, [0, dir, 2 * dir, 3 * dir]));
  if (!alone || rankAt(st, i) >= 5) note('signals', pole(h.S + dir * 0.9, [0, -dir, dir * 0.5, -2 * dir, -3 * dir, -4.5 * dir, -6 * dir]));
  if (!alone && !note('signals on the far side', beyond(h))) note('no place on the far side', true);
}
/** the ends of a crossing: a place on the kerb there, `out` metres beyond the crossing's end and `along` it the street */
const ends = (z: Zebra) => ([-1, 1] as const).flatMap((side) => {
  const i = nearest(z.st, z.S);
  if (meets(z.st, i, side)) return [];
  const ex = -z.dz * side, ez = z.dx * side;
  return [{ side, ex, ez, at: (out: number, along: number) => [z.x + ex * (z.w / 2 + out) + z.dx * along, z.z + ez * (z.w / 2 + out) + z.dz * along] as [number, number] }];
});
for (const z of zebras) if (z.signal) for (const e of ends(z)) {
  // (on the side away from the junction, where one waits)
  const away = z.blank ? (z.blank[1] > z.S ? -1 : 1) : 1;
  let o: Thing | null = null;
  for (const out of [0.7, 1, 1.4, 0.4, 1.9, 2.5]) for (const along of [away, -away]) for (const more of [0.45, 0.9]) if (!o) {
    const [x, zz] = e.at(out, along * (z.l / 2 + more));
    o = put(PROP.walkSignal, x, zz, -e.ex, -e.ez, signalP(z.signal, z.phase ? 0 : 1), { level: z.level });
  }
  note('signals for people', o), o ?? note('no place for one for people', true);
}

// ---- the railway's gates
for (const g of gates) {
  const { st, dir } = g, i = nearest(st, g.S), W = width(st, i), wide = W >= 6.5, face = against(dir), w = { slides: [0, -dir, -2 * dir, dir * 0.8], outs: [0, 0.3, 0.6, 1] };
  note('gates', roadside(PROP.gate, st, g.S, left(dir), 0.45, Math.round((wide ? W / 2 : W) * 10) * 2, face, w));
  if (wide) note('gates', roadside(PROP.gate, st, g.S, -left(dir) as Side, 0.45, Math.round((W / 2) * 10) * 2 + 1, face, w));
}

// ---- signs. A sign faces the traffic it is for, at its left kerb unless said otherwise
const sign = (what: string, p: number, st: Strand, s: number, dir: 1 | -1, side: Side = left(dir), slides = [0, -dir, dir * 0.7, -2 * dir, -3 * dir], face = against(dir)) =>
  note(what, roadside(PROP.sign, st, s, side, 0.66, p, face, { slides, outs: [0, 0.2, -0.25, 0.45, 0.8, 1.3] }));
for (const h of holds) if (h.kind === 'stop' && !h.rail) sign('signs 止まれ', SIGN.stop, h.st, h.S + h.dir * 0.3, h.dir) ?? sign('signs 止まれ', SIGN.stop, h.st, h.S, h.dir, -left(h.dir) as Side);
// a crossing without signals: the sign stands at it, for either direction
for (const z of zebras) if (!z.signal) for (const dir of [1, -1] as const) if (runs(z.st, nearest(z.st, z.S), dir) && rankAt(z.st, nearest(z.st, z.S)) >= 2)
  sign('signs for crossings', SIGN.crossing, z.st, z.S - dir * (z.l / 2 + 0.5), dir, left(dir), [0, -dir, dir * (z.l + 1), -2 * dir]);
// one-way streets: at the mouth where they begin the arrow for those who pass it, at the other end no entry
for (const k of js.cores) for (const a of k.arms) {
  const q = courses[a.edge]!, m = net.on(a.edge, a.end ? q.e.length - q.mb : q.ma);
  if (!m || q.inner || a.rank < 2 || a.rank > 3 || a.into === a.away) continue;
  const { st } = m, W = q.wl + q.wr, dir: 1 | -1 = (a.end === 1) === !m.back ? -1 : 1;
  // (`dir`: from the junction into the street)
  if (a.rank === 3 && st.parts[st.part[nearest(st, m.S)]].tags.dual_carriageway) continue;
  if (a.away) {
    // (on the left corner it faces those who come from the right, for whom the street goes off to the right; and the other
    // way round: only where somebody may come from that side)
    const from = (sideways: 1 | -1) => k.arms.some((b) => b !== a && b.into && (b.dx * a.dz - b.dz * a.dx) * sideways < -0.4);
    if (from(1)) sign('signs one way', SIGN.oneWayRight, st, m.S + dir * 0.8, dir, left(dir), [0, dir, 2 * dir, 3 * dir], inwards);
    if (from(-1)) sign('signs one way', SIGN.oneWay, st, m.S + dir * 0.8, dir, -left(dir) as Side, [0, dir, 2 * dir, 3 * dir], inwards);
  } else {
    // (seen by whoever comes out of the junction: on their left, on a wider street on both sides)
    sign('signs no entry', SIGN.noEntry, st, m.S + dir * 1.2, dir, left(dir), [0, dir, 2 * dir, 3 * dir, 4 * dir]);
    if (W >= 5.5) sign('signs no entry', SIGN.noEntry, st, m.S + dir * 1.2, dir, -left(dir) as Side, [0, dir, 2 * dir, 3 * dir, 4 * dir]);
  }
}
// where people walk no vehicle enters
for (const k of js.cores) for (const n of k.nodes) for (const id of c.junctions[n].edges) {
  const e = c.edges[id], q = courses[id];
  if (e.cls !== 'walk' || e.level !== 0 || e.length < 12 || !q || q.bare) continue;
  const s0 = c.joint.get(e.a) === n ? 1 : -1, at = s0 > 0 ? Math.min(q.n - 1, Math.ceil(q.ma) + 2) : Math.max(0, q.n - 1 - Math.ceil(q.mb) - 2), dx = q.dx[at] * s0, dz = q.dz[at] * s0;
  for (const o of [q.l[at] + 0.3, q.l[at] - 0.4, q.l[at] + 0.9]) {
    const x = q.x[at] + q.dz[at] * o * s0, z = q.z[at] - q.dx[at] * o * s0;
    if (o > 0.6 && note('signs no vehicles', put(PROP.sign, x, z, -dx, -dz, SIGN.noVehicles))) break;
  }
}
// ways that the junction ahead does not offer
for (const h of holds) if (h.kind === 'signal' && h.core >= 0 && rankAt(h.st, nearest(h.st, h.S)) >= 3) {
  const k = js.cores[h.core];
  // 1 left, 2 ahead, 4 right: which streets lead away; the same for all streets there are
  let out = 0, all = 0;
  for (const a of k.arms) if (a.rank >= 2) {
    const f = a.dx * h.dx + a.dz * h.dz, r = -a.dx * h.dz + a.dz * h.dx, bit = f > 0.75 ? 2 : f > -0.8 ? (r > 0 ? 4 : 1) : 0;
    (all |= bit), a.away && (out |= bit);
  }
  const shut = all & ~out;
  if (!shut || !(out & 2)) continue;
  sign('signs for the ways allowed', out === 2 ? SIGN.aheadOnly : shut & 4 ? SIGN.noRight : SIGN.noLeft, h.st, h.S - h.dir * 9, h.dir, left(h.dir), [0, -h.dir * 2, -h.dir * 4, h.dir * 2]);
}
const LIMIT: Record<string, number> = { 20: SIGN.limit20, 30: SIGN.limit30, 40: SIGN.limit40, 50: SIGN.limit50, 60: SIGN.limit60 };
for (const st of net.strands) for (const dir of [1, -1] as const) for (const [a, b] of stretches(st, (i) => !!st.open[i] && runs(st, i, dir) && st.lv[i] !== 2 && hasKerb(st, i, left(dir)))) {
  const rank = rankAt(st, nearest(st, (a + b) / 2)), h = hash('signs', Math.round(st.x[0]), Math.round(st.z[0]), Math.round(a), dir), slides = [0, 3, -3, 6, -6];
  if (b - a < 40) continue;
  const at = (d: number) => (dir > 0 ? a + d : b - d);
  for (let d = 14; d < b - a - 20; d += rank >= 3 ? 300 : 1e9) {
    const g = LIMIT[st.parts[st.part[nearest(st, at(d))]].tags.maxspeed ?? ''];
    if (g !== undefined && (rank >= 3 || h < 0.35)) sign('signs for the speed', g, st, at(d), dir, left(dir), slides);
  }
  for (let d = 30 + 40 * h; d < b - a - 12; d += rank >= 3 ? 150 : 220) if (rank >= 3 || h > 0.4) sign('signs no parking', SIGN.noParking, st, at(d), dir, left(dir), slides);
}

// ---- bus stops: on the pavement they serve, with a shelter where it is wide
const buses = new Map<Strand, { S: number; side: Side }[]>();
for (const n of misc.nodes) if (n.tags.highway === 'bus_stop') {
  const at = net.near(n.x, n.z, 22).filter((k) => rankAt(k.st, k.i) >= 2 && k.st.lv[k.i] < 2).sort((p, q) => p.d - 3 * rankAt(p.st, p.i) - (q.d - 3 * rankAt(q.st, q.i)))[0];
  if (!at) continue;
  const { st, i } = at, one = st.parts[st.part[i]].q.e.oneway === 1, side: Side = one ? left(runs(st, i, 1) ? 1 : -1) : at.o > (st.r[i] - st.l[i]) / 2 ? 1 : -1;
  if (meets(st, i, side) || near(n.x, n.z, 60).some((o) => o.t === PROP.busStop && Math.hypot(o.X - n.x, o.Z - n.z) < 14 && toRoad(o.X, o.Z)?.side === side)) continue;
  const wide = walkway(st, i, side) >= 3.8 && hash('shelter', Math.round(n.x), Math.round(n.z)) < 0.65, slides = [0, 2, -2, 4, -4, 7, -7];
  // (a roof four metres long, all of it on the pavement)
  const long = (s: number) => [-2, -1, 0, 1, 2].every((u) => [0.8, 2.3].every((d) => {
    const q = beside(st, s + u, side, d);
    return firm(q.x, q.z, st.lv[i]) && S.empty(q.x, q.z, st.lv[i], 0.3, 0.2);
  }));
  const roof = wide ? roadside(PROP.busStop, st, st.s[i], side, 1.55, 1, inwards, { r: 0.8, slides: slides.filter((d) => long(st.s[i] + d)), gap: 0.5, outs: [0] }) : null;
  if (roof) for (const u of [-1.5, 1.5]) S.block(roof.X + st.dx[i] * u, roof.Z + st.dz[i] * u, 0.8, roof.level);
  const o = roof ?? roadside(PROP.busStop, st, st.s[i], side, 0.75, 0, inwards, { slides });
  if (note('bus stops', o)) (buses.get(st) ?? buses.set(st, []).get(st)!).push({ S: st.s[i], side });
}

// ---- the blue signs over the road, and names for the map
const signs = guides(base, S);
for (const g of signs.list) note('guide signs', g);
writeFileSync(path.join(work, 'guides.json'), JSON.stringify(signs.texts, null, 0));
writeFileSync(path.join(work, 'crossings.json'), JSON.stringify(crossingNames(base), null, 0));
const named = places(base, misc, readOsm(path.join(src, 'osm/sights.json')));
writeFileSync(path.join(work, 'places.json'), JSON.stringify(named, null, 0));

// ---- trees and lamps as mapped
const KINDS: [RegExp, number][] = [[/ginkgo|イチョウ|銀杏/i, TREE.ginkgo], [/zel[ck]ova|ケヤキ|ハルニレ|ムクノキ|カツラ/i, TREE.zelkova], [/platanus|liriodendron|liquidambar|acer|ユリノキ/i, TREE.plane], [/cerasus|prunus|malus|cherry|サクラ|桜|吉野|ウメ/i, TREE.cherry],
  [/cinnamomum|castanopsis|lithocarpus|quercus|ilex|olea|クスノキ|スダジイ|タイサンボク/i, TREE.camphor], [/pin(us|e)|picea|cedr|needle|スギ|メタセコイア/i, TREE.evergreen], [/cornus|lagerstroemia|シャリンバイ|ソヨゴ|wisteria/i, TREE.shrub]];
/** species along a street: one for all of it (names of which something is known, else its own by chance) */
const AVENUE: [RegExp, number][] = [[/甲州街道|靖国通り|山手通り|コズミック通り|中央通り|公園通り/, TREE.zelkova], [/青梅街道|税務署通り|新目白通り|早大通り|安藤坂/, TREE.ginkgo], [/明治通り|新宿通り|外苑東通り|職安通り|目白通り/, TREE.plane], [/外苑西通り|大久保通り|早稲田通り/, TREE.camphor], [/ソフィア通り|中野通り/, TREE.cherry]];
const speciesOf = (t: Record<string, string>) => {
  const v = `${t['species:ja'] ?? ''} ${t.genus ?? ''} ${t.species ?? ''} ${t.leaf_type ?? ''} ${t['genus:ja'] ?? ''}`;
  return KINDS.find(([r]) => r.test(v))?.[1];
};
const along = (st: Strand, i: number) => {
  const n = nameAt(st, i), known = n && AVENUE.find(([r]) => r.test(n))?.[1];
  if (known !== undefined && known !== '') return known;
  const v = style(st, 'trees');
  return v < 0.22 ? TREE.ginkgo : v < 0.42 ? TREE.zelkova : v < 0.6 ? TREE.plane : v < 0.72 ? TREE.cherry : v < 0.92 ? TREE.camphor : TREE.shrub;
};
const treeAt = (x: number, z: number, species: number, size: number, level = 0, gap = 0.6) => put(PROP.tree, x, z, Math.sin(6.28 * hash('t', Math.round(x * 10), Math.round(z * 10))), Math.cos(6.28 * hash('t', Math.round(x * 10), Math.round(z * 10))), species * 8 + Math.max(0, Math.min(7, Math.round(size))), { level, gap, h: 5 + size });
const mapped = (x: number, z: number, tags: Record<string, string>) => {
  const r = toRoad(x, z, 22), here = r && r.out > -1 && r.out < 6 ? along(r.st, r.i) : [TREE.zelkova, TREE.camphor, TREE.cherry, TREE.zelkova][Math.floor(4 * hash('own', Math.round(x / 40), Math.round(z / 40)))];
  if (r && r.out < 0.4 && r.out > -1.2) {
    // (drawn on the carriageway's edge: onto the pavement with it)
    const q = beside(r.st, r.S, r.side, 0.9);
    (x = q.x), (z = q.z);
  }
  if (near(x, z, 3.5).some((o) => o.t === PROP.tree)) return;
  note('trees as mapped', treeAt(x, z, speciesOf(tags) ?? here, 3 + 3 * hash('size', Math.round(x), Math.round(z))));
};
for (const n of misc.nodes) if (n.tags.natural === 'tree' && !n.tags.min_height && n.tags.location !== 'roof') mapped(n.x, n.z, n.tags);
for (const w of misc.ways) if (w.tags.natural === 'tree_row') {
  let rest = 2;
  for (let i = 2; i < w.line.length; i += 2) {
    const dx = w.line[i] - w.line[i - 2], dz = w.line[i + 1] - w.line[i - 1], L = Math.hypot(dx, dz);
    for (; rest < L; rest += 8.5) mapped(w.line[i - 2] + (dx * rest) / L, w.line[i - 1] + (dz * rest) / L, w.tags);
    rest -= L;
  }
}
for (const n of misc.nodes) if (n.tags.highway === 'street_lamp') {
  const r = toRoad(n.x, n.z, 40), big = r && r.d < 24 && rankAt(r.st, r.i) >= 3;
  if (big && r.out > -1.5 && r.out < 1.5) note('lamps as mapped', roadside(PROP.lamp, r.st, r.S, r.side, 0.7, 0, inwards, { slides: [0, 1, -1] }));
  else if (!near(n.x, n.z, 5).some((o) => o.t === PROP.lamp)) note('lamps as mapped', put(PROP.lamp, n.x, n.z, r ? r.ix : 0, r ? r.iz : 1, big ? 0 : 3, { h: big ? 8.8 : 4 }));
}

// ---- street lamps by rule
const lampNear = (x: number, z: number, reach: number) => near(x, z, reach).some((o) => o.t === PROP.lamp);
const SLIDES = [0, 1.5, -1.5, 3, -3, 5, -5, 7, -7];
/** an island beside the kerb with the other carriageway beyond it: its width, else 0 */
const median = (st: Strand, i: number, side: Side) => {
  if (st.lv[i] !== 0 || !hasKerb(st, i, side)) return 0;
  const k = kerb(st, i, side);
  let w = 0;
  for (let t = 0.25; t < 10; t += 0.25) {
    const q = cellOf(st.x[i] - st.dz[i] * side * (k + t), st.z[i] + st.dx[i] * side * (k + t)), v = q < 0 ? 0 : c.surface[q];
    if (v === 0) return t > 0.75 ? w : 0;
    if (v !== 2 && v !== 4) return 0;
    w = t;
  }
  return 0;
};
// at a junction with signals on a bigger street every corner has a stronger one, its arm towards the middle: what the rules
// for road lighting ask for, and the brightest place of the street by night
const opens = new Map<number, { st: Strand; m: Mouth }[]>();
for (const [st, list] of mouths) for (const m of list) (opens.get(m.core) ?? opens.set(m.core, []).get(m.core)!).push({ st, m });
for (const k of js.cores) if (k.signal && k.rank >= 3) for (const { st, m } of opens.get(k.id) ?? []) for (const side of [-1, 1] as const) {
  const i = nearest(st, m.S), q = beside(st, m.S, side, 0.9);
  if (m.arm.rank < 2 || st.lv[i] !== 0 || meets(st, i, side) || lampNear(q.x, q.z, 13)) continue;
  const slides = [0, 0.8, 1.6, 2.4, 3.2, 4, 5, 6, 7, 8.5, 10].map((d) => -m.dir * d).filter((d) => toZebra(st, m.S + d) > 0.5);
  note('lamps at junctions', roadside(PROP.lamp, st, m.S, side, 0.9, 4, (b) => [k.x - b.x, k.z - b.z], { slides, h: 11.4 }));
}
for (const st of net.strands) for (const side of [-1, 1] as const) {
  const mid = new Float32Array(st.n);
  for (let i = 0; i < st.n; i++) if (rankAt(st, i) >= 3) mid[i] = median(st, i, side);
  // on the median: two arms on one pole
  for (const [a, b] of stretches(st, (i) => mid[i] >= 1.2)) for (let s = (Math.floor(a / 36) + 0.5) * 36; s < b - 2; s += 36) {
    if (s < a + 2) continue;
    const q = beside(st, s, side, mid[nearest(st, s)] / 2);
    if (lampNear(q.x, q.z, 20) || toZebra(st, s) < 1.5) continue;
    note('lamps on medians', put(PROP.lamp, q.x, q.z, -q.ox, -q.oz, 2, { h: 10.8 }));
  }
  const lit = (i: number) => {
    const rank = rankAt(st, i), W = width(st, i);
    if (mid[i] > 0 || meets(st, i, side) || !hasKerb(st, i, side) || st.lv[i] === 2 || walkway(st, i, side) < 0.8 || wired(st, i)) return false;
    // both sides where it is wide, else the one side of the street
    return rank >= 3 || W >= 3.6 ? W >= 12 || meets(st, i, -side as Side) || side === (style(st, 'lamps') < 0.5 ? -1 : 1) || st.parts[st.part[i]].q.e.oneway === 1 && rank >= 4 && side === left(runs(st, i, 1) ? 1 : -1) : false;
  };
  for (const [a, b] of stretches(st, lit)) for (let s = (Math.floor(a / 32) + (side < 0 ? 0.25 : 0.75)) * 32; s < b - 1; s += 32) {
    if (s < a + 1) continue;
    const i = nearest(st, s), rank = rankAt(st, i), tall = rank >= 5 || width(st, i) >= 16, q = beside(st, s, side, 0.7);
    if (lampNear(q.x, q.z, 19)) continue;
    const slides = SLIDES.filter((d) => toZebra(st, s + d) > 0.8 && s + d > a && s + d < b);
    note('lamps', roadside(PROP.lamp, st, s, side, 0.7, tall ? 1 : 0, inwards, { slides, h: tall ? 10.8 : 8.8 }));
  }
}
// and no stretch of a big street lies in the dark: where the openings and crossings left a gap, one stands as near to it as
// there is room
for (const st of net.strands) for (let i = 1; i < st.n - 1; i += 2) {
  if (rankAt(st, i) < 4 || st.lv[i] !== 0) continue;
  const o = (st.r[i] - st.l[i]) / 2;
  if (lampNear(st.x[i] - st.dz[i] * o, st.z[i] + st.dx[i] * o, 23)) continue;
  const slides = [0, 2, -2, 4, -4, 6, -6, 8, -8, 10, -10].filter((d) => toZebra(st, st.s[i] + d) > 0.8);
  for (const side of [left(runs(st, i, 1) ? 1 : -1), -left(runs(st, i, 1) ? 1 : -1) as Side]) if (note('lamps in gaps', roadside(PROP.lamp, st, st.s[i], side, 0.7, 1, inwards, { slides, h: 10.8 }))) break;
}

// ---- poles and wires
const poles: { /** wires along it: 3 on a bigger street, 2 */ p: number; list: Thing[] }[] = [];
/** may wires hang between two poles: not over roofs, tracks or bridges */
const clear = (p: Thing, q: Thing) => {
  const L = Math.hypot(q.X - p.X, q.Z - p.Z), n = Math.ceil(L / 0.25);
  if (L > 52 || L < 4) return false;
  let in_ = 0;
  for (let k = 1; k < n; k++) {
    const u = cellOf(p.X + ((q.X - p.X) * k) / n, p.Z + ((q.Z - p.Z) * k) / n);
    if (u < 0 || c.deck[u] || c.surface[u] === 8) return false;
    if (built[u] > 128 && ++in_ > 3) return false;
  }
  return true;
};
for (const st of net.strands) {
  const main: Side = style(st, 'poles') < 0.5 ? -1 : 1, list: Thing[] = [];
  const flush = () => (list.length > 1 && poles.push({ p: rankAt(st, Math.floor(st.n / 2)) >= 3 ? 3 : 2, list: list.slice() }), (list.length = 0));
  for (const [a, b] of stretches(st, (i) => wired(st, i) && st.lv[i] === 0)) {
    flush();
    if (b - a < 12) continue;
    const step = 27 + 5 * hash('step', st.id, Math.round(a)), n = Math.max(1, Math.round((b - a - 6) / step));
    for (let k = 0; k <= n; k++) {
      const s = a + 3 + ((b - a - 6) * k) / n, i = nearest(st, s), rank = rankAt(st, i), p = (rank < 3 && k % 3 === 2 ? 0 : 1) | (hash('trafo', Math.round(st.x[i]), Math.round(st.z[i])) < 0.3 ? 2 : 0);
      let o: Thing | null = null;
      for (const side of [main, -main] as Side[]) if (!o) {
        const slides = [0, 1.5, -1.5, 3, -3, 5, -5, 7, -7].filter((d) => s + d > a && s + d < b && toZebra(st, s + d) > 0.6 && !(halts.get(st) ?? []).some((h) => Math.abs(h.S - s - d) < 0.8));
        o = roadside(PROP.pole, st, s, side, 0.3, p, inwards, { slides, outs: [0, 0.2, 0.4, 0.7] });
      }
      note('poles', o);
      if (o) {
        if (list.length && !clear(list[list.length - 1], o)) flush();
        list.push(o);
      }
    }
  }
  flush();
}
// the alleys (the map's service roads, which are on no strand): a pole with a lamp every thirty metres, on whichever side
// there is room for one; where the cables lie under ground a low lamp instead
for (const q of courses) {
  if (!q || q.bare || q.e.cls !== 'lane' || q.e.level || q.e.length < 14) continue;
  const n = Math.max(1, Math.round(q.e.length / 29)), main: Side = hash('alley', q.e.way) < 0.5 ? -1 : 1, list: Thing[] = [];
  for (let k = 0; k < n; k++) {
    let o: Thing | null = null;
    for (const side of [main, -main] as Side[]) for (const out of [0.3, 0.5, 0.75, 1.1]) for (const slide of [0, 2, -2, 4, -4, 6, -6]) {
      if (o) continue;
      const i = Math.round((((k + 0.5) / n) * q.e.length + slide) / (q.e.length / (q.n - 1)));
      if (i < 1 || i > q.n - 2 || q.lv[i] !== 0 || (side < 0 ? q.ml[i] : q.mr[i])) continue;
      const d = (side < 0 ? q.l[i] : q.r[i]) + out, x = q.x[i] - q.dz[i] * side * d, z = q.z[i] + q.dx[i] * side * d, cell = cellOf(x, z), buried = BURIED.test(quarter(x, z));
      if (cell < 0 || (c.surface[cell] !== 3 && c.surface[cell] !== 11 && c.surface[cell] !== 1) || lampNear(x, z, 17) || near(x, z, 14).some((t) => t.t === PROP.pole)) continue;
      o = put(buried ? PROP.lamp : PROP.pole, x, z, q.dz[i] * side, -q.dx[i] * side, buried ? 3 : 1, { h: buried ? 4 : 11.5 });
    }
    note('poles and lamps in alleys', o);
    if (o?.t === PROP.pole) {
      if (list.length && !clear(list[list.length - 1], o)) poles.push({ p: 2, list: list.splice(0) });
      list.push(o);
    }
  }
  if (list.length) poles.push({ p: 2, list });
}
const tiles = new Map<number, { i: number; j: number; props: Thing[]; runs: Run[] }>();
for (let j = 0; j < TZ; j++) for (let i = 0; i < TX; i++) if (c.zone[j * TX + i]) tiles.set(j * TX + i, { i, j, props: [], runs: [] });
const total: Record<string, number> = {};
const string = (list: Thing[], p: number) => {
  // (a span belongs to the tile its first pole stands in: the points of a run may lie beyond that tile)
  for (let k = 0; k + 1 < list.length; ) {
    const t = S.tile(list[k]);
    let e = k + 1;
    while (e + 1 < list.length && S.tile(list[e]) === t) e++;
    const tile = tiles.get(t)!, pts = list.slice(k, e + 1).flatMap((o) => [Math.round((o.X - AREA.x0 - tile.i * TILE) * 100), Math.round((o.Z - AREA.z0 - tile.j * TILE) * 100)]);
    tile.runs.push({ t: RUN.wires, p, level: 0, pts });
    for (let u = k; u < e; u++) total.wires = (total.wires ?? 0) + Math.hypot(list[u + 1].X - list[u].X, list[u + 1].Z - list[u].Z);
    k = e;
  }
};
for (const { p, list } of poles) string(list, p);
// from street to street: a line's end is tied to the nearest pole of another
{
  const of = new Map<Thing, number>();
  poles.forEach((q, i) => q.list.forEach((o) => of.set(o, i)));
  const tied = new Set<string>();
  poles.forEach((q, i) => {
    for (const end of [q.list[0], q.list[q.list.length - 1]]) {
      const to = near(end.X, end.Z, 40).filter((o) => o.t === PROP.pole && of.has(o) && of.get(o) !== i).sort((u, v) => Math.hypot(u.X - end.X, u.Z - end.Z) - Math.hypot(v.X - end.X, v.Z - end.Z)).find((o) => clear(end, o));
      if (!to) continue;
      const k = [S.things.indexOf(end), S.things.indexOf(to)].sort((u, v) => u - v).join();
      if (!tied.has(k)) tied.add(k), string([end, to], 1);
    }
  });
}

// ---- avenue trees
for (const st of net.strands) for (const side of [-1, 1] as const) {
  const space = 8 + 2 * style(st, 'space');
  const green = (i: number) => rankAt(st, i) >= (walkway(st, i, side) >= 3.6 ? 2 : 3) && hasKerb(st, i, side) && !meets(st, i, side) && walkway(st, i, side) >= 3 && st.lv[i] === 0;
  for (const [a, b] of stretches(st, green)) for (let s = a + 8; s < b - 8; s += space) {
    const i = nearest(st, s);
    if (toZebra(st, s) < 8 || !st.open[i]) continue;
    const q = beside(st, s, side, 0.95);
    if (near(q.x, q.z, 8).some((o) => o.t === PROP.signal || o.t === PROP.walkSignal || (o.t === PROP.tree && Math.hypot(o.X - q.x, o.Z - q.z) < 6))) continue;
    // (nothing hides a sign from those who come towards it)
    if (near(q.x, q.z, 3).some((o) => o.t === PROP.sign || o.t === PROP.lamp || o.t === PROP.guide)) continue;
    const wide = walkway(st, i, side);
    note('trees along the streets', treeAt(q.x, q.z, along(st, i), (wide >= 5 ? 4 : 2.6) + 2 * hash('tall', Math.round(q.x), Math.round(q.z))));
  }
  // and on the medians that are wide enough
  for (const [a, b] of stretches(st, (i) => rankAt(st, i) >= 4 && median(st, i, side) >= 2.2)) for (let s = a + 5; s < b - 5; s += space) {
    const i = nearest(st, s), q = beside(st, s, side, median(st, i, side) / 2);
    if (toZebra(st, s) < 6 || near(q.x, q.z, 6).some((o) => o.t === PROP.tree || o.t === PROP.lamp || o.t === PROP.signal)) continue;
    note('trees along the streets', treeAt(q.x, q.z, along(st, i), 2 + 2 * hash('tall', Math.round(q.x), Math.round(q.z))));
  }
}

// ---- mirrors where a narrow street ends blind at another
for (const k of js.cores) {
  const arms = k.arms.filter((a) => a.rank >= 2);
  if (k.signal || k.rank > 3 || arms.length < 3 || arms.length > 4 || k.nodes.length > 1) continue;
  for (const a of arms) {
    const q = courses[a.edge]!;
    if (a.width > 6.5 || !a.into || q.inner || q.bare) continue;
    const across = arms.filter((b) => b !== a && Math.abs(b.dx * a.dx + b.dz * a.dz) < 0.55), on = arms.some((b) => b !== a && b.dx * a.dx + b.dz * a.dz < -0.8);
    if (across.length < 2 || (on && hash('mirror', Math.round(k.x), Math.round(k.z)) > 0.25)) continue;
    // blind: from two metres before the mouth neither side of the street across is seen
    const m = (a.end ? q.mb : q.ma) + 2, x = k.x + a.dx * m, z = k.z + a.dz * m;
    const hidden = across.every((b) => {
      const fx = k.x + b.dx * 16, fz = k.z + b.dz * 16;
      let walls = 0;
      for (let u = 0.05; u < 1; u += 0.05) {
        const cell = cellOf(x + (fx - x) * u, z + (fz - z) * u);
        if (cell >= 0 && built[cell] > 127) walls++;
      }
      return walls > 1;
    });
    if (!hidden) continue;
    const half = Math.max(...across.map((b) => b.width)) / 2;
    let o: Thing | null = null;
    for (const d of [0.5, 0.8, 1.2, 1.7]) for (const lat of [0, 1.2, -1.2, 2.4, -2.4]) o ??= put(PROP.piece, k.x - a.dx * (half + d) - a.dz * lat, k.z - a.dz * (half + d) + a.dx * lat, a.dx, a.dz, PIECE.mirror, { r: 0.15, h: 3.4 });
    note('mirrors', o);
  }
}

// ---- small things
for (const st of net.strands) for (const side of [-1, 1] as const) for (const [a, b] of stretches(st, (i) => hasKerb(st, i, side) && !meets(st, i, side) && st.lv[i] === 0)) {
  const seed = hash('small', Math.round(st.x[0]), Math.round(st.z[0]), Math.round(a), side), dir: 1 | -1 = side < 0 ? 1 : -1, i0 = nearest(st, (a + b) / 2), rank = rankAt(st, i0);
  const spots = (every: number, first: number, f: (s: number) => void) => {
    for (let s = a + first * every; s < b - 2; s += every) if (toZebra(st, s) > 2.5 && s > a + 2) f(s);
  };
  const wide = (s: number) => walkway(st, nearest(st, s), side);
  // the grey-green boxes that stand where there are no poles
  if (rank >= 3) spots(95, seed, (s) => wide(s) >= 2.4 && !wired(st, nearest(st, s)) && note('cabinets', roadside(PROP.piece, st, s, side, 0.85, PIECE.cabinet, outwards, { r: 0.55, slides: [0, 3, -3, 6, -6], outs: [0, 0.2] })));
  if (rank >= 3) spots(620, 0.1 + 0.8 * hash('post', seed), (s) => wide(s) >= 2.2 && note('post boxes', roadside(PROP.piece, st, s, side, 0.85, PIECE.post, outwards, { r: 0.35, slides: [0, 3, -3, 6, -6] })));
  if (rank >= 2 && rank <= 4) spots(260, 0.1 + 0.8 * hash('fire', seed), (s) => note('hydrant signs', roadside(PROP.piece, st, s, side, 0.66, PIECE.hydrant, against(dir), { r: 0.12, h: 3.2, slides: [0, 3, -3, 6, -6] })));
  if (rank >= 4) spots(260, 0.1 + 0.8 * hash('bike', seed), (s) => wide(s) >= 3 && note('signs for bicycles', roadside(PROP.sign, st, s, side, 0.66, SIGN.bicycle, against(dir), { slides: [0, 3, -3, 6, -6] })));
}
// at the big crossings two posts keep the cars off the lowered kerb
for (const z of zebras) if (z.signal && rankAt(z.st, nearest(z.st, z.S)) >= 4 && hash('bollards', Math.round(z.x), Math.round(z.z)) < 0.6) for (const e of ends(z)) for (const u of [-1.2, 0, 1.2]) {
  const [x, y] = e.at(0.75, u);
  note('bollards', put(PROP.piece, x, y, e.ex, e.ez, PIECE.bollard, { r: 0.1, h: 1, level: z.level }));
}
for (const o of S.things.slice()) if (o.t === PROP.subway) {
  const r = toRoad(o.X, o.Z);
  if (r && hash('rack', Math.round(o.X), Math.round(o.Z)) < 0.5 && walkway(r.st, r.i, r.side) >= 3.6) note('bicycle racks', roadside(PROP.piece, r.st, r.S, r.side, 1.1, PIECE.rack, outwards, { r: 0.95, slides: [7, -7, 10, -10, 13, -13] }));
}
for (const o of S.things.slice()) if (o.t === PROP.busStop && !o.p && hash('bench', Math.round(o.X), Math.round(o.Z)) < 0.5) {
  const r = toRoad(o.X, o.Z);
  if (r && walkway(r.st, r.i, r.side) >= 3) note('benches', roadside(PROP.piece, r.st, r.S, r.side, 1.3, PIECE.bench, inwards, { r: 0.8, slides: [2.5, -2.5, 4, -4], level: o.level }));
}

// ---- guard pipes and hedges along the kerbs
const LOOSE = new Set<number>([PROP.tree, PROP.lamp]);
/** a run along the line `pts`: broken where it would not stand on firm ground or would go through something, cut at the tiles' sides */
function lay(t: number, p: number, pts: number[], half: number, level = 0) {
  let run: number[] = [];
  const flush = () => {
    let L = 0;
    for (let k = 2; k < run.length; k += 2) L += Math.hypot(run[k] - run[k - 2], run[k + 1] - run[k - 1]);
    if (L >= 1.8) for (const q of cut(thin({ left: 0, right: 0, closed: false, pts: Float64Array.from(run) }, 0.04).pts, TILE, AREA.x0, AREA.z0)) {
      const tile = tiles.get(q.j * TX + q.i), out: number[] = [];
      if (!tile) continue;
      for (let k = 0; k < q.pts.length; k += 2) {
        const x = Math.min(TILE * 100, Math.max(0, Math.round((q.pts[k] - AREA.x0 - q.i * TILE) * 100))), z = Math.min(TILE * 100, Math.max(0, Math.round((q.pts[k + 1] - AREA.z0 - q.j * TILE) * 100))), n = out.length;
        if (!n || x !== out[n - 2] || z !== out[n - 1]) out.push(x, z);
      }
      if (out.length < 4) continue;
      tile.runs.push({ t, p, level, pts: out });
      const name = ['guard pipes', 'hedges', 'wires', 'fences'][t];
      for (let k = 2; k < out.length; k += 2) total[name] = (total[name] ?? 0) + Math.hypot(out[k] - out[k - 2], out[k + 1] - out[k - 1]) / 100;
    }
    run = [];
  };
  const wide = Math.max(half, 0.1), clear = (t === RUN.guard ? 0.04 : 0.2) + half, high = t === RUN.fence ? 2 : 1.1;
  for (let k = 0; k + 3 < pts.length; k += 2) {
    // every hand's breadth of it, on both its sides
    const x = pts[k], z = pts[k + 1], dx = pts[k + 2] - x, dz = pts[k + 3] - z, L = Math.hypot(dx, dz) || 1, n = Math.ceil(L / 0.2), ux = dx / L, uz = dz / L;
    let ok = true;
    for (let u = 0; u <= n && ok; u++) {
      const px = x + (dx * u) / n, pz = z + (dz * u) / n;
      // (nor does one of the ground go through a bridge's deck: what is mapped at its edge is its parapet)
      ok = firm(px, pz, level) && firm(px + uz * wide, pz - ux * wide, level) && firm(px - uz * wide, pz + ux * wide, level) && (level !== 0 || over(px, pz) > high);
    }
    if (ok) for (const o of near(x + dx / 2, z + dz / 2, L / 2 + 3)) if (o.level === level && !(t === RUN.hedge && LOOSE.has(o.t))) {
      const s = Math.max(0, Math.min(L, (o.X - x) * ux + (o.Z - z) * uz));
      if (Math.hypot(o.X - x - ux * s, o.Z - z - uz * s) < o.r + clear) ok = false;
    }
    if (!ok) flush();
    else run.length ? run.push(pts[k + 2], pts[k + 3]) : run.push(x, z, pts[k + 2], pts[k + 3]);
  }
  flush();
}
for (const st of net.strands) for (const side of [-1, 1] as const) {
  const edge = even(Float32Array.from({ length: st.n }, (_, i) => kerb(st, i, side)), 2);
  // where cars drive over the pavement: a gap between the houses behind it
  const drive = new Uint8Array(st.n);
  const line = (a: number, b: number, d: number) => {
    const out: number[] = [];
    for (let s = a; s <= b + 1e-6; s += Math.min(1, Math.max(0.05, b - s) || 1)) {
      const i = nearest(st, s), q = spot(st, s, side * (edge[i] + d));
      out.push(q.x, q.z);
      if (s >= b) break;
    }
    return out;
  };
  for (let i = 0; i < st.n; i++) {
    const w = walkway(st, i, side), q = cellOf(st.x[i] - st.dz[i] * side * (edge[i] + w + 2), st.z[i] + st.dx[i] * side * (edge[i] + w + 2));
    drive[i] = q >= 0 && built[q] < 60 ? 1 : 0;
  }
  const gaps: [number, number][] = [];
  for (const [a, b] of stretches(st, (i) => drive[i] === 1)) if (b - a > 2.5) {
    if (b - a < 9) gaps.push([a - 0.3, b + 0.3]);
    else for (let s = a + 4 + 10 * hash('drive', st.id, Math.round(a), side); s < b - 4; s += 34) gaps.push([s, s + 4.5]);
  }
  const zs = (byStrand.get(st) ?? []).map((z): [number, number] => [z.S - z.l / 2 - 0.9, z.S + z.l / 2 + 0.9]);
  const kerbed = (least: number, rank: number) => stretches(st, (i) => hasKerb(st, i, side) && !meets(st, i, side) && st.lv[i] === 0 && walkway(st, i, side) >= least && rankAt(st, i) >= rank).map(([a, b]): [number, number] => [a + 1, b - 1]);
  const open = [...zs, ...gaps, ...(buses.get(st) ?? []).filter((b) => b.side === side).map((b): [number, number] => [b.S - 9, b.S + 5])];
  for (const [a, b] of without(kerbed(1.4, 3), open)) for (let s = a; b - s > 2; s += 60) {
    const e = b - s < 75 ? b : s + 60, w = walkway(st, nearest(st, (s + e) / 2), side), v = hash('rail', st.id, side, Math.round(s)), kind = style(st, 'rail');
    if (w >= 4 && v < 0.75) lay(RUN.hedge, 8, line(s, e, 0.75), 0.4);
    else if (v < 0.86) lay(RUN.guard, kind < 0.6 ? 0 : kind < 0.85 ? 1 : 2, line(s, e, 0.42), 0.06);
    if (e === b) break;
  }
  // a low hedge on the median
  for (const [a, b] of without(stretches(st, (i) => rankAt(st, i) >= 4 && median(st, i, side) >= 1.6), zs)) {
    const other = net.near(st.x[nearest(st, (a + b) / 2)], st.z[nearest(st, (a + b) / 2)], 30).find((n) => n.st !== st && rankAt(n.st, n.i) >= 4);
    if (b - a < 5 || (other && other.st.id < st.id)) continue;
    const m = median(st, nearest(st, (a + b) / 2), side), w = Math.min(1.4, m - 0.7);
    lay(RUN.hedge, Math.round(w * 10), line(a + 1.5, b - 1.5, m / 2), w / 2);
  }
}
// ---- fences and walls as mapped
for (const w of misc.ways) {
  const b = w.tags.barrier, t = `${w.tags.fence_type ?? ''} ${w.tags.material ?? ''}`;
  if (b !== 'fence' && b !== 'wall' && b !== 'hedge') continue;
  const kind = b === 'wall' ? 0 : b === 'hedge' ? 2 : /chain|wire|net|mesh/.test(t) ? 3 : 1, pts: number[] = [];
  for (let i = 2; i < w.line.length; i += 2) {
    const dx = w.line[i] - w.line[i - 2], dz = w.line[i + 1] - w.line[i - 1], n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.7));
    for (let k = i > 2 ? 1 : 0; k <= n; k++) pts.push(w.line[i - 2] + (dx * k) / n, w.line[i - 1] + (dz * k) / n);
  }
  lay(RUN.fence, kind, pts, b === 'hedge' ? 0.4 : 0.1);
}

for (const o of S.things) tiles.get(S.tile(o))?.props.push(o);
const out = [...tiles.values()].map((t) => JSON.stringify({ i: t.i, j: t.j, props: t.props.map(({ t: k, x, z, a, p, level }) => ({ t: k, x, z, a, p, level })), runs: t.runs }));
writeFileSync(path.join(work, 'props.ndjson'), out.join('\n') + '\n');
log(`${S.things.length} things (at most ${Math.max(...[...tiles.values()].map((t) => t.props.length))} in one tile): ${Object.entries(count).map(([k, v]) => `${k} ${v}`).join(', ')}`);
log(`${[...tiles.values()].reduce((s, t) => s + t.runs.length, 0)} runs: ${Object.entries(total).map(([k, v]) => `${k} ${(v / 1000).toFixed(1)} km`).join(', ')}; ${signs.texts.length} texts on guide signs, ${named.length} places`);
