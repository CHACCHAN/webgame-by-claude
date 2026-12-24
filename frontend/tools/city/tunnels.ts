// A tunnel's mouths and lights, and what closes a street that runs into a way under the ground that is not built.
// `tiles.ts` asks where the ground is open for a portal, `floors.ts` has the pieces laid when its floors are.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { FLOOR, PART } from '../../src/game/city/format';
import type { Pieces } from './bearings';
import type { Group, Lattice, Stock } from './floors';
import { TUBES, UNDERPASS } from './network';
import { SPAN, outline, place, type Laid } from './spans';
import type { Underpass } from './under';

/** a light every so many metres along a carriageway, and how far from a mouth the first one hangs (m) */
const EVERY = 12, FIRST = 4;
/** nearer to a light of another way than this none is hung (m) */
const TWICE = 5;
/** how deep a tunnel's portal is where the road runs into it on the ground (m): so far the land over it leaves off, and the portal's own roof lies there */
export const PORTAL = 3;
/** two mouths side by side nearer to each other than this are one front (m), if neither lies further back than the other by more than `FLUSH` */
const FRONT = 15, FLUSH = 2;
/** so far into a tunnel some daylight is seen on its walls and its road (m): as far its mouths are told to the tiles beside theirs */
const DAYLIGHT = 44;
/** what is left open on either side of a tunnel's walls (m) */
const WALL = 0.45;

/** a tunnel's mouth: the middle of the road at its line, the way in (a unit step), how far it reaches to the left and right of that way, the road's height, how deep its portal is (0: in an open cut, right under the edge of the street above), and that portal's outline */
export interface Mouth { x: number; z: number; dx: number; dz: number; l: number; r: number; y: number; deep: number; ring: number[] }

/** the mouths of the expressway's tunnels (`spans`) and of the underpasses */
export function mouthsOf(spans: readonly Laid[], under: readonly Pick<Underpass, 'pts' | 'half' | 'roof' | 'body'>[]): Mouth[] {
  const out: Mouth[] = [], tubes = spans.filter((s) => s.t === SPAN.tube);
  for (const s of tubes) for (const end of [0, 1] as const) {
    const n = s.at.length - 1, node = end ? s.b : s.a, p = place(s, end ? n : 0), o = end ? -1 : 1, d = PORTAL / s.at[1].s;
    // (where another tunnel goes on from there nothing is seen of the sky)
    if (tubes.some((q) => q !== s && ((q.a === node && end) || (q.b === node && !end)))) continue;
    out.push({ x: p.x, z: p.z, dx: p.dx * o, dz: p.dz * o, l: end ? p.r : p.l, r: end ? p.l : p.r, y: p.y, deep: PORTAL, ring: end ? outline(s, n - d, n, WALL) : outline(s, 0, d, WALL) });
  }
  for (const { pts, half, roof, body } of under) for (const [a, b] of roof) for (const end of [0, 1] as const) {
    // (a short piece of open road before the roof is the portal's own depth)
    const k = end ? b : a, open = end ? body[1] - b : a - body[0], q = open <= 3 ? (end ? body[1] : body[0]) : k, n = pts.length / 3 - 1, i = Math.max(0, q - 1), j = Math.min(n, q + 1), l = Math.hypot(pts[3 * j] - pts[3 * i], pts[3 * j + 1] - pts[3 * i + 1]) || 1, o = (end ? -1 : 1) / l;
    const x = pts[3 * q], z = pts[3 * q + 1], dx = (pts[3 * j] - pts[3 * i]) * o, dz = (pts[3 * j + 1] - pts[3 * i + 1]) * o, w = half + WALL, X = pts[3 * k], Z = pts[3 * k + 1];
    out.push({ x, z, dx, dz, l: half, r: half, y: pts[3 * q + 2], deep: q === k ? 0 : Math.hypot(X - x, Z - z), ring: [x + dz * w, z - dx * w, X + dz * w, Z - dx * w, X - dz * w, Z + dx * w, x - dz * w, z + dx * w] });
  }
  return out;
}

/** the mouths that stand side by side, each set the front of one structure */
export function fronts(mouths: readonly Mouth[]): Mouth[][] {
  const left = [...mouths], out: Mouth[][] = [];
  while (left.length) {
    const set = [left.shift()!];
    for (let k = 0; k < set.length; k++) for (let i = left.length - 1; i >= 0; i--) {
      const a = set[k], b = left[i], rx = b.x - a.x, rz = b.z - a.z;
      if (Math.hypot(rx, rz) < FRONT && a.dx * b.dx + a.dz * b.dz > 0.9 && Math.abs(rx * a.dx + rz * a.dz) < FLUSH && a.deep > 0 === b.deep > 0) set.push(...left.splice(i, 1));
    }
    out.push(set);
  }
  return out;
}

/** the smallest outline without a hollow round points (x, z …) */
export function hull(pts: readonly number[]): number[] {
  const p = Array.from({ length: pts.length / 2 }, (_, i) => [pts[2 * i], pts[2 * i + 1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (list: number[][]) => {
    const h: number[][] = [];
    for (const q of list) {
      while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (q[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (q[0] - h[h.length - 2][0]) <= 0) h.pop();
      h.push(q);
    }
    return h.slice(0, -1);
  };
  return [...half(p), ...half([...p].reverse())].flat();
}
/** the openings in the ground for the portals: one for all the mouths of a front, with what stands between them */
export const portals = (mouths: readonly Mouth[]): number[][] => fronts(mouths).filter((f) => f[0].deep > 0).map((f) => (f.length > 1 ? hull(f.flatMap((m) => m.ring)) : f[0].ring));

const turn = (dx: number, dz: number) => (Math.round((Math.atan2(dx, dz) / Math.PI) * 128) + 256) & 255;

/** an end of a street at a way under the ground that nobody can drive: where, the way in, half the road's width (m) */
export interface Closed { x: number; z: number; dx: number; dz: number; half: number; name: string }
export function closedOf({ edges, work }: Pick<Stock, 'edges' | 'work'>, near: (x: number, z: number) => boolean): Closed[] {
  const at = new Map<number, typeof edges>(), out: Closed[] = [], { edges: raw } = JSON.parse(readFileSync(path.join(work, 'network.json'), 'utf8')) as { edges: typeof edges };
  for (const e of raw) if (e.cls !== 'walk') for (const n of [e.a, e.b]) (at.get(n) ?? at.set(n, []).get(n)!).push(e);
  for (const [n, list] of at) {
    // (a lane's end is a yard or the way down into a garage: nothing is closed there)
    const shut = list.filter((e) => e.level < 0 && e.cls !== 'lane' && !UNDERPASS.has(e.way) && !TUBES.has(e.way)), open = list.filter((e) => e.level >= 0);
    if (!shut.length || !open.length) continue;
    for (const e of shut) {
      const first = e.a === n, l = e.line, i = first ? 0 : l.length - 2, j = first ? 2 : l.length - 4, x = l[i], z = l[i + 1], d = Math.hypot(l[j] - x, l[j + 1] - z) || 1;
      if (near(x, z)) out.push({ x, z, dx: (l[j] - x) / d, dz: (l[j + 1] - z) / d, half: Math.max(3, Math.max(1, e.fwd + e.back) * 1.625 + 0.6), name: `${e.cls} ${e.way}` });
    }
  }
  return out;
}

/** the lights along the tunnels, their mouths and the closed ends of streets, as pieces of the tiles they lie in; `ground`: its height, `kind`: what it is */
export function tunnels(stock: Stock, groups: readonly Group[], laid: ReadonlyMap<number, Lattice>, ground: (x: number, z: number) => number, out: Pieces, log: (s: string) => void) {
  let long = 0;
  const lamps: { x: number; z: number; strip: number }[] = [];
  for (const g of groups) {
    if (g.t !== FLOOR.tunnel) continue;
    const l = laid.get(g.id)!;
    for (const { strip, from, to } of g.runs) {
      const { s } = stock.strips[strip], step = s.at[1].s, len = (to - from) * step, n = Math.max(1, Math.round((len - 2 * FIRST) / EVERY) + 1);
      long += len;
      for (let i = 0; i < n; i++) {
        const p = place(s, from + (n > 1 ? FIRST + (i * (len - 2 * FIRST)) / (n - 1) : len / 2) / step), o = (p.r - p.l) / 2, x = p.x - p.dz * o, z = p.z + p.dx * o, y = l.at(x, z);
        // (where two ways run into one another one row is enough)
        if (lamps.some((o) => o.strip !== strip && Math.hypot(o.x - x, o.z - z) < TWICE)) continue;
        // (the walls beside it ask it which way the road runs, in the next tile too)
        out.spread(PART.lamp, [turn(p.dx, p.dz), 1, ((p.l + p.r) / 2) * 10], [x, z, Number.isNaN(y) ? p.y : y], EVERY);
        lamps.push({ x, z, strip });
      }
    }
  }
  const all = fronts(mouthsOf(stock.strips.filter((s) => s.span >= 0).map((s) => s.s), stock.under)), said: string[] = [];
  for (const f of all) {
    let dx = 0, dz = 0;
    for (const m of f) (dx += m.dx), (dz += m.dz);
    const h = Math.hypot(dx, dz), at = f[0], low = Math.min(...f.map((m) => m.y));
    (dx /= h), (dz /= h);
    // (u to the right of the way in; two streets that come out of one mouth have one opening)
    const open = f.map((m) => {
      const c = (m.x - at.x) * -dz + (m.z - at.z) * dx;
      return { from: c - m.l, to: c + m.r, y: m.y };
    }).sort((a, b) => a.from - b.from), one: typeof open = [];
    for (const o of open) {
      const last = one.at(-1);
      if (last && o.from < last.to + 0.2 && Math.abs(o.y - last.y) < 0.8) (last.to = Math.max(last.to, o.to)), (last.y = Math.max(last.y, o.y));
      else one.push({ ...o });
    }
    const c = (one[0].from + one.at(-1)!.to) / 2, v = f.reduce((s, m) => s + ((m.x - at.x) * dx + (m.z - at.z) * dz) / f.length, 0), x = at.x - dz * c + dx * v, z = at.z + dx * c + dz * v;
    out.spread(PART.portal, [turn(dx, dz), Math.max(...f.map((m) => m.deep)) * 10, ...one.flatMap((o) => [(o.from - c) * 10, (o.to - c) * 10, (o.y - low) * 100])], [x, z, low], DAYLIGHT);
    said.push(`(${x.toFixed(0)}, ${z.toFixed(0)}) ${one.map((o) => `${(o.to - o.from).toFixed(1)}`).join(' + ')} m`);
  }
  const shut = closedOf(stock, () => true);
  let walled = 0;
  for (const c of shut) {
    // how high the land stands behind it, and where that wall is
    const y = ground(c.x - c.dx * 2, c.z - c.dz * 2), up = (d: number) => ground(c.x + c.dx * d, c.z + c.dz * d) - y, high = Math.max(up(8), up(10), up(12));
    let d = 0;
    while (d < 9 && up(d) < 0.5) d += 0.25;
    if (high > 2.4) walled++;
    else d = 0;
    out.put(PART.closed, [turn(-c.dx, -c.dz), c.half * 10, high > 2.4 ? Math.min(60, high * 10) : 0], [c.x + c.dx * Math.max(0, d - 0.4), c.z + c.dz * Math.max(0, d - 0.4), y]);
  }
  log(`tunnels: ${long.toFixed(0)} m of road, ${lamps.length} lights, ${all.length} fronts: ${said.join(', ')}; ${shut.length} closed ends, ${walled} of them at a wall`);
}
