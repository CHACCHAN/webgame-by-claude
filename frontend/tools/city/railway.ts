// What makes a railway of the town's tracks: the rails, the overhead line with its masts and beams, the platforms, the
// mouths of its tunnels. The tracks and their heights are the network's (`levels.ts`); every mast is held against the
// ground like a bridge's columns (`Under`): none stands on a street, in a house or in the way of another track.
import path from 'node:path';
import { KIND, PART, type Building } from '../../src/game/city/format';
import { AREA, TILE } from './area';
import type { Pieces, Under } from './bearings';
import { samples, type Rail } from './network';
import { readOsm } from './osm';
import { SPAN, type Strips } from './spans';
import { turn } from './streets';

/** the contact wire over the rails, and the messenger wire over that at a mast (m); a tram has the contact wire alone */
const CONTACT = 5.1, TRAM = 5, HANGS = 0.95, LEAST = 0.18;
/** masts stand so far apart where the track is straight, at most, and at least (m) */
const STEP = 45, MOST = 62, FEWEST = 20;
/** tracks farther apart than this do not share a beam (m) */
const APART = 14;
/** half a train's room in a tunnel's mouth; tracks nearer to each other than this share an opening (m) */
const ROOM = 2.15, SHARED = 4.9;
/** no mast nearer than this to the middle of any track (m) */
const BESIDE = 2;
/** a platform's top over the rails, a tram's; how far its edge stays from the track's middle (m) */
const PLATFORM = 1.1, LOW = 0.78, EDGE = 1.6;

export type Line = Rail & { y: number[] };
/** tracks that go on into each other, as one line (m), and how far along it each point is */
export interface Chain { x: number[]; z: number[]; y: number[]; s: number[]; tram: boolean; main: boolean; level: number[]; ends: [number, number] }
/** where a chain crosses a line across: how far along the chain, how far to the right of the way (m) */
export interface Crossing { c: number; s: number; o: number; x: number; z: number; y: number }

export function chains(rails: readonly Line[]): Chain[] {
  const at = new Map<number, number[]>(), used = new Uint8Array(rails.length), out: Chain[] = [];
  rails.forEach((r, i) => { if (r.level >= 0) for (const n of [r.a, r.b]) (at.get(n) ?? at.set(n, []).get(n)!).push(i); });
  /** the way into a track at one of its ends */
  const into = (r: Line, end: 0 | 1): [number, number] => {
    const l = r.line, n = l.length, [ax, az, bx, bz] = end ? [l[n - 2], l[n - 1], l[n - 4], l[n - 3]] : [l[0], l[1], l[2], l[3]], d = Math.hypot(bx - ax, bz - az) || 1;
    return [(bx - ax) / d, (bz - az) / d];
  };
  const onward = (i: number, end: 0 | 1): { i: number; end: 0 | 1 } | null => {
    const r = rails[i], [ex, ez] = into(r, end), n = end ? r.b : r.a;
    let best = 0.97, to: { i: number; end: 0 | 1 } | null = null;
    for (const j of at.get(n) ?? []) {
      if (used[j] || j === i || rails[j].tram !== r.tram) continue;
      const q = rails[j], e = q.a === n ? 0 : 1, [fx, fz] = into(q, e), cos = -(ex * fx + ez * fz) + (q.main === r.main ? 0.02 : 0);
      if (cos > best) (best = cos), (to = { i: j, end: e });
    }
    return to;
  };
  for (const first of rails.map((_, i) => i).filter((i) => rails[i].level >= 0).sort((a, b) => +rails[b].main - +rails[a].main || rails[b].length - rails[a].length)) {
    if (used[first]) continue;
    used[first] = 1;
    // (each track with the end it is entered at)
    const list: { i: number; end: 0 | 1 }[] = [{ i: first, end: 0 }];
    for (let n = onward(first, 1); n; n = onward(n.i, n.end ? 0 : 1)) list.push(n), (used[n.i] = 1);
    for (let n = onward(first, 0); n; n = onward(n.i, n.end ? 0 : 1)) list.unshift({ i: n.i, end: n.end ? 0 : 1 }), (used[n.i] = 1);
    const c: Chain = { x: [], z: [], y: [], s: [], tram: rails[first].tram, main: rails[first].main, level: [], ends: [0, 0] };
    for (const { i, end } of list) {
      const r = rails[i], p = samples(r.line, 4).map((q, k) => ({ x: q.x, z: q.z, y: r.y[k] / 100 }));
      if (end) p.reverse();
      for (const q of p) {
        const n = c.x.length, d = n ? Math.hypot(q.x - c.x[n - 1], q.z - c.z[n - 1]) : 0;
        if (n && d < 0.05) continue;
        c.x.push(q.x), c.z.push(q.z), c.y.push(q.y), c.s.push(n ? c.s[n - 1] + d : 0), c.level.push(r.level);
      }
    }
    const a = list[0], b = list[list.length - 1];
    c.ends = [a.end ? rails[a.i].b : rails[a.i].a, b.end ? rails[b.i].a : rails[b.i].b];
    if (c.x.length > 1) out.push(c);
  }
  return out;
}

const CELL = 12, key = (i: number, j: number) => (j + 1024) * 4096 + i + 1024;
/** finds the tracks near a place */
export class Tracks {
  private readonly cells = new Map<number, number[]>();
  constructor(readonly list: readonly Chain[]) {
    list.forEach((c, n) => {
      for (let k = 0; k + 1 < c.x.length; k++) {
        const q = key(Math.floor((c.x[k] + c.x[k + 1]) / 2 / CELL), Math.floor((c.z[k] + c.z[k + 1]) / 2 / CELL));
        (this.cells.get(q) ?? this.cells.set(q, []).get(q)!).push(n, k);
      }
    });
  }
  /** the place `s` m along a chain, and the way there */
  on(n: number, s: number) {
    const c = this.list[n];
    let a = 0, b = c.s.length - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (c.s[m] > s) b = m;
      else a = m;
    }
    const l = c.s[b] - c.s[a], t = Math.min(1, Math.max(0, (s - c.s[a]) / l)), dx = c.x[b] - c.x[a], dz = c.z[b] - c.z[a], d = Math.hypot(dx, dz);
    return { x: c.x[a] + dx * t, z: c.z[a] + dz * t, y: c.y[a] + (c.y[b] - c.y[a]) * t, dx: dx / d, dz: dz / d, level: c.level[b] };
  }
  /** the tracks that cross a line through (x, z) at right angles to (dx, dz), as far as `reach` to either side, from left to right */
  across(x: number, z: number, dx: number, dz: number, reach: number, cos = 0.94): Crossing[] {
    const seen = new Set<number>(), out: Crossing[] = [];
    for (let o = -reach; o <= reach; o += CELL / 2) {
      const i = Math.floor((x - dz * o) / CELL), j = Math.floor((z + dx * o) / CELL);
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const q = key(i + a, j + b);
        if (seen.has(q)) continue;
        seen.add(q);
        const l = this.cells.get(q);
        if (l) for (let e = 0; e < l.length; e += 2) {
          const c = this.list[l[e]], k = l[e + 1], ex = c.x[k + 1] - c.x[k], ez = c.z[k + 1] - c.z[k], D = ex * dx + ez * dz, L = Math.hypot(ex, ez);
          if (Math.abs(D) < cos * L) continue;
          const t = ((x - c.x[k]) * dx + (z - c.z[k]) * dz) / D;
          if (t < 0 || t >= 1) continue;
          const X = c.x[k] + ex * t, Z = c.z[k] + ez * t, u = (Z - z) * dx - (X - x) * dz;
          if (Math.abs(u) <= reach) out.push({ c: l[e], s: c.s[k] + L * t, o: u, x: X, z: Z, y: c.y[k] + (c.y[k + 1] - c.y[k]) * t });
        }
      }
    }
    return out.sort((a, b) => a.o - b.o);
  }
  /** how far the nearest track is of those a mast would meet that stands at a place with its foot at the height `y` (m) */
  room(x: number, z: number, y: number): number {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    let best = Infinity;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const l = this.cells.get(key(i + a, j + b)) ?? [];
      for (let e = 0; e < l.length; e += 2) {
        const c = this.list[l[e]], k = l[e + 1];
        if (c.y[k] < y - 8 || c.y[k] > y + 8) continue;
        const dx = c.x[k + 1] - c.x[k], dz = c.z[k + 1] - c.z[k], t = Math.min(1, Math.max(0, ((x - c.x[k]) * dx + (z - c.z[k]) * dz) / (dx * dx + dz * dz || 1)));
        best = Math.min(best, Math.hypot(c.x[k] + dx * t - x, c.z[k] + dz * t - z));
      }
    }
    return best;
  }
}

/** the place where a chain's wire is held: its height over the sea, how far over it the messenger wire is (m) */
interface Held { s: number; x: number; z: number; wire: number; over: number }
interface Post { o: number; x: number; z: number; y: number }

const STANDS = new Set<number>([KIND.ballast, KIND.green, KIND.wood, KIND.dirt, KIND.gravel, KIND.earth, KIND.lot, KIND.tarred, KIND.tiled, KIND.site]);

/** Returns the houses (tile i, j, number) that are nothing but the sheds of its platforms. */
export function railway(stock: { rails: readonly Line[] }, ground: Under, decks: Strips, out: Pieces, src: string | undefined, houses: () => TileHouses[], log: (s: string) => void): [number, number, number][] {
  const list = chains(stock.rails), tracks = new Tracks(list), held: Held[][] = list.map(() => []), count = { beams: 0, masts: 0, hung: 0 };
  // ---- the rails: every track by itself, its heights every 4 m
  for (const r of stock.rails) {
    if (r.level < 0) continue;
    const at = samples(r.line, 4), y = (x: number, z: number) => {
      let best = Infinity, h = r.y[0];
      for (let k = 0; k + 1 < at.length; k++) {
        const dx = at[k + 1].x - at[k].x, dz = at[k + 1].z - at[k].z, t = Math.min(1, Math.max(0, ((x - at[k].x) * dx + (z - at[k].z) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(at[k].x + dx * t - x, at[k].z + dz * t - z);
        if (d < best) (best = d), (h = r.y[k] + (r.y[k + 1] - r.y[k]) * t);
      }
      return h / 100;
    };
    out.line(PART.rails, [r.tram ? 137 : 107, r.level > 0 ? 1 : 0], r.line, y);
  }

  // ---- the overhead line
  const railDeck = (s: { t: number }) => s.t === SPAN.rail;
  /** where a mast can stand `o` m to the right of a place on the track at the height `y`: its foot */
  const foot = (p: { x: number; z: number; dx: number; dz: number }, o: number, y: number, up: boolean): Post | null => {
    const x = p.x - p.dz * o, z = p.z + p.dx * o, deck = decks.at(x, z, railDeck).find((h) => Math.abs(h.y - y) < 1.5 && h.in > (up ? 0.2 : -2));
    if (tracks.room(x, z, y) < BESIDE) return null;
    if (deck && deck.in > 0.2) return { o, x, z, y: deck.y - 0.25 };
    if (deck || up || ground.built(x, z) || !STANDS.has(ground.kind(x, z)) || ground.clear(x, z) < 0.3 || ground.over(x, z, y) < 7.8) return null;
    const h = ground.height(x, z);
    return h > y + 2.5 || h < y - 5 ? null : { o, x, z, y: h - 0.3 };
  };
  /** … on the wall at a bridge's edge, where there is no room beside the track */
  const ledge = (p: { x: number; z: number; dx: number; dz: number }, o: number, side: 1 | -1, y: number): Post | null => {
    for (let q = 4.4; q >= 1.9; q -= 0.1) {
      const x = p.x - p.dz * (o + side * q), z = p.z + p.dx * (o + side * q), h = decks.at(x, z, railDeck).find((e) => Math.abs(e.y - y) < 1.5 && e.in >= 0);
      if (h && tracks.room(x, z, y) > BESIDE - 0.1) return { o: o + side * (q + 0.05), x: x - p.dz * side * 0.05, z: z + p.dx * side * 0.05, y: h.y + 0.2 };
    }
    return null;
  };
  /** Sets up what holds the wires over the tracks beside the place `s` along chain `c`; false: there is no room for it (`loose`: then they hang from nothing one sees) */
  const support = (c: number, s: number, loose: boolean): boolean => {
    const p = tracks.on(c, s), all = tracks.across(p.x, p.z, p.dx, p.dz, 46), me = all.findIndex((q) => q.c === c && Math.abs(q.s - s) < 1), tram = list[c].tram;
    if (me < 0) return false;
    let a = me, b = me;
    const beside = (q: Crossing, r: Crossing) => Math.abs(q.o - r.o) < APART && Math.abs(q.y - r.y) < 1.6 && list[q.c].tram === tram;
    while (a > 0 && beside(all[a - 1], all[a])) a--;
    while (b + 1 < all.length && beside(all[b + 1], all[b])) b++;
    const taken = (q: Crossing) => held[q.c].some((h) => Math.abs(h.s - q.s) < FEWEST);
    while (a < me && taken(all[a])) a++;
    while (b > me && taken(all[b])) b--;
    const group = all.slice(a, b + 1), mine = group.filter((q) => q === all[me] || !taken(q)), high = Math.max(...group.map((q) => q.y)), clear = Math.min(...mine.map((q) => ground.over(q.x, q.z, q.y))), under = clear < 7.8 || mine.every((q) => ground.built(q.x, q.z));
    const hold = (q: Crossing) => {
      const wire = tram ? TRAM : Math.min(CONTACT, Math.max(4.55, ground.over(q.x, q.z, q.y) - 0.35)), over = tram ? 0 : Math.min(HANGS, Math.max(LEAST, ground.over(q.x, q.z, q.y) - wire - 0.12)), side = held[q.c].length % 2 ? 0.2 : -0.2;
      const e: Held = { s: q.s, x: q.x - p.dz * side, z: q.z + p.dx * side, wire: q.y + wire, over };
      held[q.c].push(e), held[q.c].sort((m, n) => m.s - n.s);
      return e;
    };
    if (under) {
      if (clear < 7.8 || loose) return mine.forEach(hold), count.hung++, true;
      return false;
    }
    const up = p.level > 0, first = group[0], last = group[group.length - 1], posts: Post[] = [];
    const outer = (q: Crossing, side: 1 | -1) => {
      for (const d of [3, 3.3, 2.75, 3.7, 2.5, 4.2]) {
        const f = foot(p, q.o + side * d, q.y, up);
        if (f) return f;
      }
      return up ? ledge(p, q.o, side, q.y) : null;
    };
    const between = () => group.slice(1).flatMap((q, i) => (q.o - group[i].o >= 5 ? [foot(p, (q.o + group[i].o) / 2, q.y, up)] : [])).filter((f): f is Post => !!f);
    const l = outer(first, -1), r = outer(last, 1);
    if (group.length === 1) {
      const one = l && r ? (all[a - 1] && first.o - all[a - 1].o < APART ? r : l) : l ?? r;
      if (one) posts.push(one);
    } else {
      const inner = l && r && r.o - l.o < 30 ? [] : between();
      posts.push(...[l, r, ...inner].filter((f): f is Post => !!f).sort((m, n) => m.o - n.o));
      // (of the masts between the tracks only as many as the beam needs)
      for (let i = 1; i + 1 < posts.length; ) posts[i + 1].o - posts[i - 1].o < 30 ? posts.splice(i, 1) : i++;
    }
    const wide = last.o - first.o;
    if (!posts.length || (posts.length === 1 && wide > 11)) {
      if (!loose) return false;
      if (!posts.length) return mine.forEach(hold), count.hung++, true;
    }
    const top = high + (tram ? 5.9 : 7), from = Math.min(posts[0].o, first.o - 1.3), to = Math.max(posts[posts.length - 1].o, last.o + 1.3), single = group.length === 1, lattice = to - from > 13.5;
    const h = turn(-p.dz, p.dx), end = (o: number): number[] => [p.x - p.dz * o, p.z + p.dx * o, top];
    for (const q of posts) out.put(PART.mast, [h, Math.round((top + 0.5 - q.y) * 10), lattice ? 1 : 0], [q.x, q.z, q.y]), count.masts++;
    const L0 = single ? posts[0].o : from, L1 = single ? first.o + (posts[0].o < first.o ? 0.9 : -0.9) : to, arms: number[] = [];
    for (const q of mine) {
      const e = hold(q);
      arms.push(Math.round((255 * (q.o - L0)) / (L1 - L0)), Math.round((top - e.wire) * 20), Math.round(e.over * 100));
    }
    out.put(PART.span, [single ? 2 : lattice ? 1 : 0, ...arms], [...end(L0), ...end(L1)]), count.beams++;
    return true;
  };
  /** how far on the next mast stands: nearer in a bend, so that the wire stays over the middle of the track */
  const step = (c: number, s: number) => {
    const p = tracks.on(c, s), q = tracks.on(c, s + STEP), bend = Math.acos(Math.min(1, p.dx * q.dx + p.dz * q.dz));
    return Math.max(26, Math.min(STEP, STEP * Math.sqrt(0.36 / Math.max(0.36, (STEP * bend) / 8))));
  };
  /** (beyond the survey nothing is known of the ground) */
  const known = (p: { x: number; z: number }) => p.x > AREA.x0 + 60 && p.x < AREA.x1 - 60 && p.z > AREA.z0 + 60 && p.z < AREA.z1 - 60;
  const order = list.map((_, i) => i).sort((a, b) => +list[b].main - +list[a].main || list[b].s[list[b].s.length - 1] - list[a].s[list[a].s.length - 1]);
  for (const c of order) {
    const L = list[c].s[list[c].s.length - 1];
    if (L < 9) continue;
    let s = -Infinity;
    for (;;) {
      const next = held[c].find((h) => h.s > s + 1), want = s === -Infinity ? Math.min(8, L / 2) : s + step(c, s);
      if (next && next.s <= want + 14) {
        s = next.s;
        continue;
      }
      if (!known(tracks.on(c, want))) {
        if (want >= L) break;
        s = Math.max(want, s + 1);
        continue;
      }
      if (want > L - 5) {
        if ((s !== -Infinity && L - s < 16) || !known(tracks.on(c, L))) break;
        if (!support(c, L - 4, false) && !support(c, L - 8, false)) support(c, L - 4, true);
        break;
      }
      const least = s === -Infinity ? 1 : s + 14, most = Math.min(L - 1, s === -Infinity ? 40 : s + MOST), at = [0, -4, 4, -8, 8, -12, 12, 16].map((d) => want + d).filter((v) => v >= least && v <= most);
      const got = at.find((v) => support(c, v, false)) ?? (support(c, want, true) ? want : null);
      if (got === null) break;
      s = got;
    }
  }
  const tile = (x: number, z: number) => Math.floor((z - AREA.z0) / TILE) * 1024 + Math.floor((x - AREA.x0) / TILE);
  /** a line of points in the tiles where they lie: a piece ends with the first point of the next */
  const share = (t: number, head: number[], pts: readonly { at: number[]; p: number[] }[]) => {
    for (let from = 0, i = 1; i < pts.length; i++) {
      if (i + 1 < pts.length && tile(pts[i].at[0], pts[i].at[1]) === tile(pts[from].at[0], pts[from].at[1])) continue;
      const q = pts.slice(from, i + 1);
      out.put(t, [...head, ...q.flatMap((e) => e.p)], q.flatMap((e) => e.at));
      from = i;
    }
  };
  let wired = 0;
  list.forEach((c, n) => {
    const h = held[n], L = c.s[c.s.length - 1];
    if (!h.length) return;
    // (a branch hangs on the other track's wire at its node; into a tunnel the wire goes on; at a buffer it ends at its mast)
    const joined = (end: 0 | 1) => stock.rails.some((r) => (r.a === c.ends[end] || r.b === c.ends[end]) && (r.level < 0 || !c.ends.every((e) => e === r.a || e === r.b))), ends: Held[] = [];
    for (const end of [0, 1] as const) {
      const s = end ? L : 0, p = tracks.on(n, s), q = end ? h[h.length - 1] : h[0];
      if (Math.abs(q.s - s) > 1.5 && Math.abs(q.s - s) < MOST + 8 && joined(end)) ends.push({ s, x: p.x, z: p.z, wire: p.y + (c.tram ? TRAM : CONTACT), over: c.tram ? 0 : 0.7 });
    }
    const all = [...h, ...ends].sort((a, b) => a.s - b.s);
    for (let i = 0; i + 1 < all.length; i++) {
      const a = all[i], b = all[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z);
      if (l < 1 || l > MOST + 12) continue;
      const N = c.tram ? Math.max(1, Math.round(l / 20)) : Math.max(2, Math.round(l / 5)), low = Math.min(a.over, b.over), sag = Math.max(0, Math.min(low - LEAST, 0.75 * (l / 50) ** 2));
      share(PART.wire, [c.tram ? 0 : 1], Array.from({ length: N + 1 }, (_, k) => {
        const t = k / N;
        return { at: [a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, a.wire + (b.wire - a.wire) * t], p: c.tram ? [] : [Math.round(100 * (a.over + (b.over - a.over) * t - 4 * sag * t * (1 - t)))] };
      }));
      wired += l;
    }
  });
  log(`railway: ${list.length} lines of tracks; ${count.masts} masts under ${count.beams} beams, ${count.hung} places where the wire hangs under a deck or without a mast; ${(wired / 1000).toFixed(1)} km of wire`);

  // ---- the platforms
  const roofed: Row[][] = [];
  if (src) {
    const { ways } = readOsm(path.join(src, 'osm/b_misc.json'));
    let laid = 0, missed = 0, metres = 0;
    for (const w of ways) {
      const t = w.tags, l = w.line, n = l.length;
      if (!(t.railway === 'platform' || (t.public_transport === 'platform' && (t.train === 'yes' || t.tram === 'yes' || t.railway))) || t.bus === 'yes' || +(t.layer ?? 0) < 0 || +(t.level ?? '0').split(';')[0] < 0 || t.location === 'underground' || n < 10 || l[0] !== l[n - 2] || l[1] !== l[n - 1]) continue;
      const rows = platform(l, tracks);
      if (!rows.length) {
        missed++;
        continue;
      }
      for (const run of rows) {
        const length = run.reduce((s, r, i) => (i ? s + Math.hypot(r.l[0] + r.r[0] - run[i - 1].l[0] - run[i - 1].r[0], r.l[1] + r.r[1] - run[i - 1].l[1] - run[i - 1].r[1]) / 2 : 0), 0), some = (of: (r: Row) => boolean) => +(run.filter(of).length > run.length / 2);
        const tram = run[0].tram, roof = !tram && length > 60;
        let s = 0;
        const pts = run.map((r, i) => {
          if (i) s += Math.hypot(r.l[0] + r.r[0] - run[i - 1].l[0] - run[i - 1].r[0], r.l[1] + r.r[1] - run[i - 1].l[1] - run[i - 1].r[1]) / 2;
          // (per row how far along it is, dm; 0 at its beginning, and what is left)
          return { at: [...r.l, ...r.r], p: [Math.round(s * 10)] };
        });
        share(PART.platform, [some((r) => r.lt), some((r) => r.rt), +roof, Math.round(length * 10)], pts);
        if (roof) roofed.push(run);
        laid++, (metres += length);
      }
    }
    log(`railway: ${laid} platforms, ${metres.toFixed(0)} m; ${missed} without a track beside them`);
  }

  // ---- where the tracks go under the ground
  const ends = new Set(stock.rails.filter((r) => r.level >= 0).flatMap((r) => [r.a, r.b])), mouths: { x: number; z: number; dx: number; dz: number; y: number }[] = [];
  for (const r of stock.rails) if (r.level < 0) for (const end of [0, 1] as const) {
    if (!ends.has(end ? r.b : r.a)) continue;
    const at = samples(r.line, 4), n = at.length - 1, k = end ? n : 0, m = end ? Math.max(0, n - 2) : Math.min(n, 2), l = Math.hypot(at[m].x - at[k].x, at[m].z - at[k].z) || 1;
    mouths.push({ x: at[k].x, z: at[k].z, dx: (at[m].x - at[k].x) / l, dz: (at[m].z - at[k].z) / l, y: r.y[k] / 100 });
  }
  let fronts = 0;
  while (mouths.length) {
    const set = [mouths.shift()!], f = set[0];
    for (let k = 0; k < set.length; k++) for (let i = mouths.length - 1; i >= 0; i--) {
      const a = set[k], b = mouths[i], rx = b.x - a.x, rz = b.z - a.z;
      if (Math.hypot(rx, rz) < 15 && a.dx * b.dx + a.dz * b.dz > 0.9 && Math.abs(rx * a.dx + rz * a.dz) < 9) set.push(...mouths.splice(i, 1));
    }
    const u = (m: (typeof set)[0]) => (m.z - f.z) * f.dx - (m.x - f.x) * f.dz, v = (m: (typeof set)[0]) => (m.x - f.x) * f.dx + (m.z - f.z) * f.dz;
    const sorted = set.map((m) => ({ u: u(m), y: m.y })).sort((a, b) => a.u - b.u), open: { from: number; to: number; y: number }[] = [];
    for (const m of sorted) {
      const last = open[open.length - 1];
      if (last && m.u - (last.to - ROOM) < SHARED) (last.to = m.u + ROOM), (last.y = Math.min(last.y, m.y));
      else open.push({ from: m.u - ROOM, to: m.u + ROOM, y: m.y });
    }
    const mid = (open[0].from + open[open.length - 1].to) / 2, back = Math.min(...set.map(v)), low = Math.min(...open.map((o) => o.y));
    out.put(PART.burrow, [turn(f.dx, f.dz), ...open.flatMap((o) => [(o.from - mid) * 10, (o.to - mid) * 10, (o.y - low) * 100])], [f.x - f.dz * mid + f.dx * back, f.z + f.dx * mid + f.dz * back, low]);
    fronts++;
  }
  log(`railway: ${fronts} mouths of its tunnels`);
  const sheds = shedsOf(roofed, roofed.length ? houses() : []);
  log(`railway: ${sheds.length} houses of the survey are the sheds of platforms: those have roofs of their own`);
  return sheds;
}

/** the houses of a tile as `houses.ts` writes them */
export interface TileHouses { i: number; j: number; b: Pick<Building, 'ring' | 'base' | 'height'>[] }
/** so much of a house lies on a platform, and so high over it its roof is at most, if it is that platform's shed (m) */
const ON = 0.75, SHED = 9.6;
/** The survey has a platform's roof as a house with walls down to the ground: which of the houses are such. */
export function shedsOf(platforms: readonly Row[][], houses: readonly TileHouses[]): [number, number, number][] {
  const C = 0.5, W = Math.round((AREA.x1 - AREA.x0) / C), cell = (x: number, z: number) => Math.floor((z - AREA.z0) / C) * W + Math.floor((x - AREA.x0) / C), on = new Map<number, number>(), near = new Set<number>(), block = (x: number, z: number) => Math.floor(z / 32) * 4096 + Math.floor(x / 32);
  for (const run of platforms) for (let k = 0; k + 1 < run.length; k++) {
    const a = run[k], b = run[k + 1], wide = Math.hypot(a.r[0] - a.l[0], a.r[1] - a.l[1]) || 1, long = Math.max(Math.hypot(b.l[0] - a.l[0], b.l[1] - a.l[1]), Math.hypot(b.r[0] - a.r[0], b.r[1] - a.r[1])) || 1;
    for (let u = -1.4 / wide; u <= 1 + 1.4 / wide; u += 0.35 / wide) for (let v = 0; v <= 1; v += 0.35 / long) {
      const [x, z] = [0, 1].map((q) => (a.l[q] + (a.r[q] - a.l[q]) * u) * (1 - v) + (b.l[q] + (b.r[q] - b.l[q]) * u) * v);
      on.set(cell(x, z), a.l[2]), near.add(block(x, z));
    }
  }
  const out: [number, number, number][] = [];
  for (const t of houses) t.b.forEach(({ ring: r, base, height }, n) => {
    const X = AREA.x0 + t.i * TILE, Z = AREA.z0 + t.j * TILE;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, all = 0, share = 0, y = 0;
    for (let i = 0; i < r.length; i += 2) (x0 = Math.min(x0, X + r[i] / 100)), (x1 = Math.max(x1, X + r[i] / 100)), (z0 = Math.min(z0, Z + r[i + 1] / 100)), (z1 = Math.max(z1, Z + r[i + 1] / 100));
    let some = false;
    for (let z = z0; z < z1 + 32 && !some; z += 32) for (let x = x0; x < x1 + 32 && !some; x += 32) some = near.has(block(Math.min(x, x1), Math.min(z, z1)));
    if (!some) return;
    for (let z = z0 + C / 2; z < z1; z += C) for (let x = x0 + C / 2; x < x1; x += C) {
      const px = (x - X) * 100, pz = (z - Z) * 100;
      let inside = false;
      for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > pz !== r[j + 1] > pz && px < ((r[j] - r[i]) * (pz - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) inside = !inside;
      if (!inside) continue;
      const h = on.get(cell(x, z));
      all++;
      if (h !== undefined) share++, (y = Math.max(y, h));
    }
    if (share > ON * all && (base + height) / 10 - y < SHED) out.push([t.i, t.j, n]);
  });
  return out;
}

/** a line across a platform: its left and right end (x, z, y), whether a track runs along each */
export interface Row { l: [number, number, number]; r: [number, number, number]; lt: boolean; rt: boolean; tram: boolean }
/** Cuts a platform's outline (x, z …) into rows across the track it lies along; its edges beside tracks are set to the room a train needs. */
export function platform(ring: readonly number[], tracks: Tracks): Row[][] {
  const n = ring.length / 2 - 1, votes = new Map<number, { n: number; s0: number; s1: number }>();
  for (let i = 0; i < n; i++) {
    const ax = ring[2 * i], az = ring[2 * i + 1], ex = ring[2 * i + 2] - ax, ez = ring[2 * i + 3] - az, L = Math.hypot(ex, ez);
    for (let s = 1; s < L; s += 3) for (const q of tracks.across(ax + (ex * s) / L, az + (ez * s) / L, ex / L, ez / L, 4, 0.9)) {
      const v = votes.get(q.c) ?? votes.set(q.c, { n: 0, s0: Infinity, s1: -Infinity }).get(q.c)!;
      v.n++, (v.s0 = Math.min(v.s0, q.s)), (v.s1 = Math.max(v.s1, q.s));
    }
  }
  const best = [...votes].sort((a, b) => b[1].n - a[1].n)[0];
  if (!best || best[1].n < 2) return [];
  const [c, { s0, s1 }] = best, runs: Row[][] = [[]], L = tracks.list[c].s.at(-1)!;
  for (let s = Math.max(0, s0 - 12); s <= Math.min(L, s1 + 12); s += 2) {
    const p = tracks.on(c, s), cuts: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = (ring[2 * i] - p.x) * p.dx + (ring[2 * i + 1] - p.z) * p.dz, b = (ring[2 * i + 2] - p.x) * p.dx + (ring[2 * i + 3] - p.z) * p.dz;
      if (a > 0 === b > 0) continue;
      const t = a / (a - b), x = ring[2 * i] + (ring[2 * i + 2] - ring[2 * i]) * t, z = ring[2 * i + 1] + (ring[2 * i + 3] - ring[2 * i + 1]) * t;
      cuts.push((z - p.z) * p.dx - (x - p.x) * p.dz);
    }
    cuts.sort((a, b) => a - b);
    let row: Row | null = null, near = 6;
    for (let k = 0; k + 1 < cuts.length; k += 2) {
      let [a, b] = [cuts[k], cuts[k + 1]];
      const d = Math.max(0, a, -b);
      if (d > near) continue;
      const beside = tracks.across(p.x, p.z, p.dx, p.dz, 40, 0.9).filter((q) => Math.abs(q.y - p.y) < 1.5), left = beside.filter((q) => q.o < (a + b) / 2).at(-1), right = beside.find((q) => q.o >= (a + b) / 2);
      const lt = !!left && a - left.o < 3.6, rt = !!right && right.o - b < 3.6;
      if (lt) a = left!.o + EDGE;
      if (rt) b = right!.o - EDGE;
      if (b - a < 1.3 || b - a > 30) continue;
      const y = p.y + (tracks.list[c].tram ? LOW : PLATFORM), at = (o: number): [number, number, number] => [p.x - p.dz * o, p.z + p.dx * o, y];
      (near = d), (row = { l: at(a), r: at(b), lt, rt, tram: tracks.list[c].tram });
    }
    if (row) runs[runs.length - 1].push(row);
    else if (runs[runs.length - 1].length) runs.push([]);
  }
  // (only the rows its bends need, none more than 16 m from the next)
  return runs.filter((r) => r.length > 4).map((r) => {
    const keep = [0], off = (i: number, a: number, b: number) => Math.max(...(['l', 'r'] as const).map((e) => {
      const p = r[a][e], q = r[b][e], m = r[i][e], t = (i - a) / (b - a);
      return Math.hypot(p[0] + (q[0] - p[0]) * t - m[0], p[1] + (q[1] - p[1]) * t - m[1], p[2] + (q[2] - p[2]) * t - m[2]);
    }));
    while (keep.at(-1)! < r.length - 1) {
      const a = keep.at(-1)!;
      let b = a + 1;
      while (b + 1 < r.length && b + 1 - a <= 8 && Array.from({ length: b - a }, (_, k) => off(a + 1 + k, a, b + 1)).every((d) => d < 0.05)) b++;
      keep.push(b);
    }
    return keep.map((i) => r[i]);
  });
}
