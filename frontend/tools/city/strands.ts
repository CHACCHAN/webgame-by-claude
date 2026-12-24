// Streets that run on into each other, as one: what is painted along a road does not know where the map cuts its lines.
// A strand has a sample every metre with the carriageway's edges as a kerb would run on past the side streets, its
// lanes, and where the lines between lanes are broken by a junction.
import type { Core, Streets } from './junctions';
import { RANK } from './network';
import { PASS, abreast, fewer, lasts, room } from './narrow';
import { cellOf, osmRoads, type City, type Course, type Lv } from './streets';
import { AREA } from './area';

export interface Part {
  q: Course;
  /** run against the edge's own direction */
  back: boolean;
  /** its samples: from … to (the first one is the last of the part before), and where it begins (m along the strand) */
  from: number;
  to: number;
  s0: number;
  /** marked lanes with the strand and against it (0 and 0: none are marked) */
  nf: number;
  nb: number;
  tags: Record<string, string>;
  /** its road is too narrow for two cars to pass each other */
  tight?: boolean;
}

/** how the lanes lie across the carriageway: offsets to the right of the line (m) */
export interface Lanes {
  /** the line between the two directions (two-way streets only; without marked lanes simply the middle) */
  mid: number;
  /** width of a lane, and where the outermost ones begin */
  w: number;
  left: number;
  right: number;
}

export interface Strand {
  id: number;
  parts: Part[];
  n: number;
  s: Float32Array;
  x: Float64Array;
  z: Float64Array;
  dx: Float32Array;
  dz: Float32Array;
  /** the kerbs' distance left and right, smoothed and carried over the gaps */
  l: Float32Array;
  r: Float32Array;
  /** as measured */
  l0: Float32Array;
  r0: Float32Array;
  /** 1 where there is a kerb (or a wall) on that side, 0 where it is open */
  kl: Uint8Array;
  kr: Uint8Array;
  /** how wide the pavement beside it is (m) */
  pl: Float32Array;
  pr: Float32Array;
  ml: Uint8Array;
  mr: Uint8Array;
  lv: Uint8Array;
  /** 1 on a bridge whose carriageway is taken from the streets before and after it */
  ruled: Uint8Array;
  /** which part a sample belongs to */
  part: Uint16Array;
  /** 1 where the lines between lanes run: not inside a junction that breaks them */
  open: Uint8Array;
  lanes: Lanes[];
}

export interface Net {
  strands: Strand[];
  /** where a place of an edge lies on its strand; null = the edge is on none */
  on: (edge: number, s: number) => { st: Strand; S: number; back: boolean } | null;
  /** the streets round a place, nearest first: `o` = how far the place is to the right of the street's line */
  near: (x: number, z: number, reach: number) => { st: Strand; i: number; o: number; d: number }[];
}

/** Windowed means that keep a line's ends where they are. */
export function even(v: Float32Array, R: number, passes = 2): Float32Array {
  let a = v;
  const n = v.length;
  for (let p = 0; p < passes; p++) {
    const sum = new Float64Array(n + 1), b = new Float32Array(n);
    for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + a[i];
    for (let i = 0; i < n; i++) {
      const w = Math.min(R, i, n - 1 - i);
      b[i] = (sum[i + w + 1] - sum[i - w]) / (2 * w + 1);
    }
    a = b;
  }
  return a;
}
function middle(v: Float32Array, R: number): Float32Array {
  const n = v.length, out = new Float32Array(n), w: number[] = [];
  for (let i = 0; i < n; i++) {
    w.length = 0;
    for (let k = Math.max(0, i - R); k <= Math.min(n - 1, i + R); k++) w.push(v[k]);
    w.sort((a, b) => a - b);
    out[i] = w[w.length >> 1];
  }
  return out;
}

/** The sample at or before a place, and the share of the way to the next. */
export function find(st: Strand, S: number): [number, number] {
  let a = 0, b = st.n - 1;
  if (S <= 0) return [0, 0];
  if (S >= st.s[b]) return [Math.max(0, b - 1), b ? 1 : 0];
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (st.s[m] <= S) a = m;
    else b = m;
  }
  return [a, (S - st.s[a]) / (st.s[b] - st.s[a] || 1)];
}
export const nearest = (st: Strand, S: number) => {
  const [i, f] = find(st, S);
  return Math.min(st.n - 1, f > 0.5 ? i + 1 : i);
};
/** A place `S` along a strand and `o` to its right. */
export function spot(st: Strand, S: number, o = 0) {
  const [i, f] = find(st, S), k = Math.min(st.n - 1, i + 1), g = 1 - f;
  let dx = st.dx[i] * g + st.dx[k] * f, dz = st.dz[i] * g + st.dz[k] * f;
  const m = Math.hypot(dx, dz) || 1;
  (dx /= m), (dz /= m);
  return { x: st.x[i] * g + st.x[k] * f - dz * o, z: st.z[i] * g + st.z[k] * f + dx * o, dx, dz, i: f > 0.5 ? k : i };
}
/** The edge a place on a strand belongs to, and how far along that edge it is. */
export function edgeAt(st: Strand, S: number) {
  const p = st.parts[st.part[nearest(st, S)]], u = Math.min(p.q.e.length, Math.max(0, S - p.s0));
  return { edge: p.q.e.id, s: p.back ? p.q.e.length - u : u, back: p.back, part: p };
}

/** Marked lanes: as mapped, and where the map says nothing as many as a road of that width and class has. */
function lanesOf(q: Course, tags: Record<string, string>, js: Streets, c: City): [number, number] {
  const e = q.e, rank = RANK[e.cls], W = q.wl + q.wr, tagged = +(tags.lanes ?? 0) || 0;
  if (rank < 2 || tags.lane_markings === 'no') return [0, 0];
  if (e.oneway) {
    let n = tagged || (rank >= 3 ? Math.min(4, Math.max(1, Math.floor((W - 0.8) / 3))) : 1);
    while (n > 1 && (W - 0.5) / n < 2.5) n--;
    return [n, 0];
  }
  if (tagged === 1) return [0, 0];
  let f = e.fwd, b = e.back;
  if (!tagged) {
    if (rank === 2) return W >= 6.8 ? [1, 1] : [0, 0];
    if (W < 5.4) return [0, 0];
    f = b = Math.min(3, Math.max(1, Math.round((W - 1) / 3.3 / 2)));
  } else if (f !== b && !tags['lanes:forward']) {
    // (an odd lane belongs to those who come up to the nearer signals: they turn right from it)
    const at = (id: number) => {
      const k = js.coreOf[c.joint.get(id)!];
      return k >= 0 && js.cores[k].signal > 0;
    };
    if (at(e.a) && !at(e.b)) [f, b] = [Math.min(f, b), Math.max(f, b)];
    else [f, b] = [Math.max(f, b), Math.min(f, b)];
  }
  while (f + b > 2 && (W - 0.4) / (f + b) < 2.5) f > b ? f-- : b > 1 ? b-- : f--;
  return (W - 0.2) / (f + b) < 2.3 ? [0, 0] : [f, b];
}

/** Where the lanes lie between the kerbs at `l` and `r`. */
function lay(l: number, r: number, nf: number, nb: number, ml: boolean, mr: boolean): Lanes {
  const W = l + r;
  if (!nf && !nb) return { mid: (r - l) / 2, w: W / 2, left: -l, right: r };
  if (nf && nb) {
    const w = Math.min(3.5, Math.max(2.4, (W - 1) / (nf + nb))), edge = Math.max(0.1, (W - w * (nf + nb)) / 2);
    return { mid: -l + edge + nf * w, w, left: -l + edge, right: r - edge };
  }
  // one way: the lanes lie against the median, what is left over lies along the kerb
  const n = nf + nb, far = nf ? mr : ml, inner = far ? 0.3 : 0.45, w = Math.min(3.5, Math.max(2.4, (W - inner - 0.45) / n)), rest = Math.max(0.1, W - inner - n * w);
  // (where the road is wider still than a bay for buses beyond them this is an open place, a junction over a tunnel's mouth, a
  // forecourt: there the lanes come over to the map's line, which is drawn down their middle)
  const over = Math.min(1, Math.max(0, (rest - 8) / 4)), to = (edge: number, line: number) => edge + over * (line - edge);
  if (nf) {
    const right = to(r - inner, Math.max((n * w) / 2, n * w + 0.45 - l));
    return { mid: right + inner, w, left: right - n * w, right };
  }
  const left = to(-l + inner, Math.min((-n * w) / 2, r - 0.45 - n * w));
  return { mid: left - inner, w, left, right: left + n * w };
}

export function strands(c: City, courses: (Course | null)[], js: Streets): Net {
  const { edges, junctions: J } = c;
  const tags = new Map(osmRoads().ways.map((w) => [w.id, w.tags]));
  const good = (id: number) => {
    const q = courses[id];
    return q && !q.bare && RANK[q.e.cls] >= 2 && q.e.cls !== 'motorway' ? q : null;
  };
  // ---- which street goes on into which: by direction, then by name, class and the way the traffic runs
  const next = new Int32Array(2 * edges.length).fill(-1);
  for (const j of J) {
    const ends: { code: number; dx: number; dz: number; rank: number; name: string; link: boolean; into: boolean; away: boolean; both: boolean }[] = [];
    for (const id of new Set(j.edges)) {
      const q = good(id);
      if (!q) continue;
      const e = q.e, k = Math.min(q.n - 1, Math.max(1, Math.round((7 * (q.n - 1)) / Math.max(1, e.length))));
      for (const end of [0, 1] as const) {
        if ((end ? e.b : e.a) !== j.id) continue;
        const o = end ? q.n - 1 : 0, t = end ? q.n - 1 - k : k, dx = q.x[t] - q.x[o], dz = q.z[t] - q.z[o], m = Math.hypot(dx, dz) || 1;
        ends.push({ code: 2 * id + end, dx: dx / m, dz: dz / m, rank: RANK[e.cls], name: e.name, link: e.link, into: !e.oneway || end === 1, away: !e.oneway || end === 0, both: !e.oneway });
      }
    }
    const pairs: { a: number; b: number; cost: number }[] = [];
    for (let a = 0; a < ends.length; a++) for (let b = a + 1; b < ends.length; b++) {
      const p = ends[a], q = ends[b], cos = p.dx * q.dx + p.dz * q.dz;
      if (cos > (ends.length === 2 ? 0.35 : -0.6) || !((p.into && q.away) || (q.into && p.away)) || p.code >> 1 === q.code >> 1) continue;
      pairs.push({ a, b, cost: 1 + cos + 0.08 * Math.abs(p.rank - q.rank) - (p.name && p.name === q.name ? 0.15 : 0) + (p.both !== q.both ? 0.12 : 0) + (p.link !== q.link ? 0.05 : 0) });
    }
    pairs.sort((p, q) => p.cost - q.cost);
    for (const { a, b } of pairs) {
      const p = ends[a].code, q = ends[b].code;
      if (next[p] >= 0 || next[q] >= 0) continue;
      (next[p] = q), (next[q] = p);
    }
  }
  // ---- chains
  const seen = new Uint8Array(edges.length), list: Strand[] = [], of = new Map<number, { st: Strand; part: number }>();
  for (const e of edges) {
    if (seen[e.id] || !good(e.id)) continue;
    // back to where it begins (or once round)
    let id = e.id, end: 0 | 1 = 0;
    for (;;) {
      const p: number = next[2 * id + end];
      if (p < 0 || p >> 1 === e.id) break;
      (id = p >> 1), (end = p & 1 ? 0 : 1);
    }
    const chain: { id: number; back: boolean }[] = [];
    for (let at = id, from: number = end; ; ) {
      if (seen[at]) break;
      seen[at] = 1;
      chain.push({ id: at, back: from === 1 });
      const p = next[2 * at + (from ? 0 : 1)];
      if (p < 0) break;
      (at = p >> 1), (from = p & 1);
    }
    // (with the traffic, where all of it is one way)
    if (chain.some((k) => edges[k.id].oneway && k.back) && !chain.some((k) => edges[k.id].oneway && !k.back)) {
      chain.reverse();
      for (const k of chain) k.back = !k.back;
    }
    list.push(build(chain, list.length));
  }
  /** the ground beside a kerb as far as people walk there: pavement, its planting strips, a forecourt on the same level */
  function pavement(st: Strand, i: number, from: number, side: 1 | -1) {
    let last = 0;
    for (let t = 0.4; t < 14; t += 0.25) {
      const o = (from + t) * side, k = cellOf(st.x[i] - st.dz[i] * o, st.z[i] + st.dx[i] * o);
      if (k < 0) break;
      const v = st.lv[i] === 1 && c.deck[k] ? (c.label[k] === 2 ? 1 : 0) : c.surface[k];
      if (v === 1) last = t;
      else if (v !== 4 && v !== 11 && v !== 2) break;
      else if (t - last > 2.5) break;
    }
    return last;
  }
  /** the stretches of road (m) across a street between its kerbs, from the left */
  function across(st: Strand, i: number) {
    const out: number[] = [];
    let run = 0;
    for (let o = -st.l[i] + 0.12; ; o += 0.25) {
      const k = o < st.r[i] ? cellOf(st.x[i] - st.dz[i] * o, st.z[i] + st.dx[i] * o) : -1;
      if (k >= 0 && c.surface[k] === 0) run += 0.25;
      else if (run) out.push(run), (run = 0);
      if (o >= st.r[i]) return out;
    }
  }
  function build(chain: { id: number; back: boolean }[], number: number): Strand {
    let n = 1;
    for (const k of chain) n += courses[k.id]!.n - 1;
    const f = () => new Float32Array(n), b = () => new Uint8Array(n);
    const st: Strand = { id: number, parts: [], n, s: f(), x: new Float64Array(n), z: new Float64Array(n), dx: f(), dz: f(), l: f(), r: f(), l0: f(), r0: f(), kl: b(), kr: b(), pl: f(), pr: f(), ml: b(), mr: b(), lv: b(), ruled: b(), part: new Uint16Array(n), open: b(), lanes: [] };
    let at = 0, s0 = 0;
    const sure = [b(), b()], mine = new Set(chain.map((k) => k.id));
    for (const { id, back } of chain) {
      const q = courses[id]!, e = q.e, t = tags.get(e.way) ?? {}, [nf, nb] = lanesOf(q, t, js, c), sign = back ? -1 : 1, p = st.parts.length;
      st.parts.push({ q, back, from: at, to: at + q.n - 1, s0, nf: back ? nb : nf, nb: back ? nf : nb, tags: t });
      of.set(id, { st, part: p });
      const cut = [e.a, e.b].map((v) => {
        const k = js.coreOf[c.joint.get(v)!];
        return k >= 0 && breaks(js.cores[k], mine, RANK[e.cls]);
      }), k0 = js.coreOf[c.joint.get(e.a)!], within = k0 >= 0 && k0 === js.coreOf[c.joint.get(e.b)!] && e.length < 60;
      for (let i = p ? 1 : 0; i < q.n; i++) {
        const k = back ? q.n - 1 - i : i, o = at + i;
        st.s[o] = s0 + (back ? e.length - q.s[k] : q.s[k]);
        (st.x[o] = q.x[k]), (st.z[o] = q.z[k]), (st.dx[o] = q.dx[k] * sign), (st.dz[o] = q.dz[k] * sign), (st.lv[o] = q.lv[k]), (st.ruled[o] = q.ruled ? 1 : 0), (st.part[o] = p);
        const L = back ? q.r[k] : q.l[k], R = back ? q.l[k] : q.r[k], KL = back ? q.kr[k] : q.kl[k], KR = back ? q.kl[k] : q.kr[k];
        (st.l0[o] = L), (st.r0[o] = R), (st.kl[o] = KL), (st.kr[o] = KR), (st.ml[o] = back ? q.mr[k] : q.ml[k]), (st.mr[o] = back ? q.ml[k] : q.mr[k]);
        if (!q.inner) (sure[0][o] = KL && L > 0 ? 1 : 0), (sure[1][o] = KR && R > 0 ? 1 : 0);
        const d = q.s[k];
        st.open[o] = (cut[0] && (q.inner || within || d < q.ma)) || (cut[1] && (q.inner || within || d > e.length - q.mb)) ? 0 : 1;
      }
      (at += q.n - 1), (s0 += e.length);
    }
    // (a piece inside a junction has the junction's width: its lanes are those of the street before or after it)
    st.parts.forEach((p, i) => {
      if (!p.q.inner || p.tags.lanes) return;
      const sure = (o: Part | undefined) => !!o && (!o.q.inner || !!o.tags.lanes) && o.q.e.oneway === p.q.e.oneway;
      const o = [1, 2, 3].flatMap((d) => [st.parts[i - d], st.parts[i + d]]).find(sure);
      (p.nf = o?.nf ?? 0), (p.nb = o?.nb ?? 0);
    });
    // directions over the joints
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 2), z = Math.min(n - 1, i + 2), dx = st.x[z] - st.x[a], dz = st.z[z] - st.z[a], m = Math.hypot(dx, dz);
      if (m > 0.5) (st.dx[i] = dx / m), (st.dz[i] = dz / m);
    }
    for (const [w, raw, ok, k, meets] of [[st.l, st.l0, sure[0], st.kl, st.ml], [st.r, st.r0, sure[1], st.kr, st.mr]] as const) {
      let last = -1;
      // between the islands of a median the lanes keep to the islands' line, they do not swing into every gap
      for (const step of [1, -1]) for (let i = step > 0 ? 0 : n - 1, since = 1e9; i >= 0 && i < n; i += step) {
        if (meets[i]) since < 50 && (ok[i] = 0);
        else if (ok[i]) since = 0;
        since++;
      }
      // a bridge is as wide as the street that leads onto it: the survey does not always tell its carriageway from its pavements
      for (let i = 0; i < n; i++) if (st.lv[i] === 1 && (!i || st.lv[i - 1] !== 1)) {
        let a = i - 1, z = i;
        while (z < n && st.lv[z] === 1) z++;
        const to = z;
        while (a >= 0 && !ok[a] && i - a < 40) a--;
        while (z < n && !ok[z] && z - to < 40) z++;
        // what is known for sure: the edge on either bank, and on the bridge wherever a pavement or an island lies beyond it
        const known = a >= 0 && ok[a] ? [a] : [];
        for (let u = i; u < to; u++) {
          const o = (raw[u] + 0.8) * (w === st.l ? -1 : 1), at = cellOf(st.x[u] - st.dz[u] * o, st.z[u] + st.dx[u] * o);
          if (ok[u] && !meets[u] && at >= 0 && c.deck[at] && (c.label[at] === 2 || c.label[at] === 3)) known.push(u);
        }
        if (z < n && ok[z]) known.push(z);
        if (!known.length) continue;
        for (let u = i, g = 0; u < to; u++) {
          while (g < known.length && known[g] < u) g++;
          if (known[g] === u) continue;
          const f = known[g - 1] ?? known[g], h = known[g] ?? f, v = h > f ? raw[f] + ((raw[h] - raw[f]) * (u - f)) / (h - f) : raw[f];
          // (a side street over a big road's bridge has no edges there)
          if (raw[u] > v + 5.5 && RANK[st.parts[st.part[u]].q.e.cls] < 3) (ok[u] = k[u] = 0), (st.ruled[u] = 1);
          else if (Math.abs(raw[u] - v) > 0.9 || !ok[u]) (raw[u] = v), (ok[u] = k[u] = 1), (st.ruled[u] = 1);
        }
      }
      for (let i = 0; i < n; i++) {
        if (!ok[i]) continue;
        w[i] = raw[i];
        for (let u = last + 1; u < i; u++) w[u] = last < 0 ? raw[i] : raw[last] + ((raw[i] - raw[last]) * (u - last)) / (i - last);
        last = i;
      }
      if (last < 0) for (let i = 0; i < n; i++) w[i] = raw === st.l0 ? st.parts[st.part[i]].q.wl : st.parts[st.part[i]].q.wr;
      else for (let u = last + 1; u < n; u++) w[u] = raw[last];
      w.set(even(middle(w, 3), 4));
      // (what stands apart from the run of the kerb is not it)
      for (let i = 0; i < n; i++) if (Math.abs(raw[i] - w[i]) > 0.6) k[i] = 0;
    }
    // where neither side has a kerb for longer than a side street is wide, this is the middle of a big junction (longer
    // still, and it runs beside another carriageway: in the open cut of an underpass, along a ramp)
    for (let i = 0, from = 0; i <= n; i++) {
      if (i < n && !(st.kl[i] && !st.ml[i]) && !(st.kr[i] && !st.mr[i]) && st.lv[i] !== 2) continue;
      const bare = i > from ? st.s[i - 1] - st.s[from] : 0;
      if (bare > 17 && bare < 75) st.open.fill(0, from, i);
      from = i + 1;
    }
    // no more lanes than lie side by side on the road there is
    for (const p of st.parts) {
      const at: number[] = [], step: number[] = [], roads: number[][] = [];
      for (let i = p.from; i <= p.to; i++) if (st.open[i] && !st.lv[i]) at.push(i), step.push((st.s[Math.min(p.to, i + 1)] - st.s[Math.max(p.from, i - 1)]) / 2), roads.push(across(st, i));
      const e = p.q.e, wide = roads.map((l) => Math.max(0, ...l)), n = p.nf + p.nb;
      if (!at.length || p.q.inner) continue;
      if (n > 1) [p.nf, p.nb] = fewer(p.nf, p.nb, room(n, roads.map(abreast), step, e.length, e.link));
      p.tight = !e.oneway && lasts((i) => wide[i] < PASS, step, e.length, false);
    }
    for (const [p, raw, k, side] of [[st.pl, st.l0, st.kl, -1], [st.pr, st.r0, st.kr, 1]] as const) for (let i = 0; i < n; i++) if (k[i] && st.lv[i] !== 2) p[i] = pavement(st, i, raw[i], side);
    const mid = f(), wide = f(), left = f(), right = f();
    for (let i = 0; i < n; i++) {
      const p = st.parts[st.part[i]], a = lay(st.l[i], st.r[i], p.nf, p.nb, !!st.ml[i], !!st.mr[i]);
      (mid[i] = a.mid), (wide[i] = a.w), (left[i] = a.left), (right[i] = a.right);
    }
    // where the lanes change in number the lines run over in a taper, not in a step
    const m = even(mid, 9), w = even(wide, 5), l = even(left, 7), r = even(right, 7);
    for (let i = 0; i < n; i++) st.lanes.push({ mid: m[i], w: w[i], left: l[i], right: r[i] });
    return st;
  }
  // ---- by place
  const G = 16, W = Math.ceil((AREA.x1 - AREA.x0) / G) + 40, cells = new Map<number, number[]>(), cell = (x: number, z: number) => (Math.floor((z - AREA.z0) / G) + 20) * W + Math.floor((x - AREA.x0) / G) + 20;
  for (const st of list) for (let i = 0; i < st.n; i++) {
    const k = cell(st.x[i], st.z[i]);
    (cells.get(k) ?? cells.set(k, []).get(k)!).push(st.id, i);
  }
  return {
    strands: list,
    near: (x, z, reach) => {
      const best = new Map<number, { st: Strand; i: number; o: number; d: number }>(), R = Math.ceil(reach / G);
      for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) {
        const l = cells.get(cell(x + a * G, z + b * G));
        if (l) for (let u = 0; u < l.length; u += 2) {
          const st = list[l[u]], i = l[u + 1], rx = x - st.x[i], rz = z - st.z[i], d = Math.hypot(rx, rz);
          if (d > reach || d >= (best.get(st.id)?.d ?? Infinity)) continue;
          best.set(st.id, { st, i, o: rz * st.dx[i] - rx * st.dz[i], d });
        }
      }
      return [...best.values()].sort((p, q) => p.d - q.d);
    },
    on: (edge, s) => {
      const o = of.get(edge);
      if (!o) return null;
      const p = o.st.parts[o.part];
      return { st: o.st, S: p.s0 + (p.back ? p.q.e.length - s : s), back: p.back };
    },
  };
}

/** Do a street's lines stop at this junction? With signals, or where a street as big as itself crosses. */
const breaks = (k: Core, mine: Set<number>, rank: number) => k.signal > 0 || k.arms.some((a) => !mine.has(a.edge) && a.rank >= 2 && (a.rank >= rank || a.rank >= 3));

/** Stretches [from, to] (m) over which a flag holds. */
export function stretches(st: Strand, on: (i: number) => boolean): [number, number][] {
  const out: [number, number][] = [];
  let from = -1;
  for (let i = 0; i <= st.n; i++) {
    const o = i < st.n && on(i);
    if (o && from < 0) from = i;
    if (!o && from >= 0) {
      if (i - 1 > from) out.push([st.s[from], st.s[i - 1]]);
      from = -1;
    }
  }
  return out;
}
/** What is left of stretches when others are taken out of them. */
export function without(list: [number, number][], out: [number, number][]): [number, number][] {
  let now = list;
  for (const [a, b] of out) {
    const n: [number, number][] = [];
    for (const [p, q] of now) {
      if (b <= p || a >= q) n.push([p, q]);
      else {
        if (a > p) n.push([p, a]);
        if (b < q) n.push([b, q]);
      }
    }
    now = n;
  }
  return now;
}
/** The level a painted point lies on, −1 = not on a carriageway. */
export function footing(c: City) {
  return (x: number, z: number, lv: Lv, ruled: unknown = false): number => {
    const k = cellOf(x, z);
    if (k < 0) return -1;
    if (lv === 2) return 2;
    if (lv === 1 && c.deck[k]) return ruled || (c.label[k] !== 2 && c.label[k] !== 3) ? 1 : -1;
    return c.surface[k] === 0 && !c.hole(x, z) ? 0 : -1;
  };
}
