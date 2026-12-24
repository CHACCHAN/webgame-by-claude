// Where a thing may stand: on firm ground beside the carriageway, clear of walls and water and of everything placed
// before it, and nothing tall under a bridge, a flyover or the railway.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PROP, type Prop } from '../../src/game/city/format';
import { AREA, TILE } from './area';
import { samples, type Rail } from './network';
import { nearest, spot, type Net, type Strand } from './strands';
import { TX, cellOf, json, tileOf, turn, work, type City } from './streets';

/** a street's left (−1) or right (1) side, seen along its strand */
export type Side = -1 | 1;

/** a place beside a street (m): the street's direction there and the way out, away from it */
export interface Beside { x: number; z: number; dx: number; dz: number; ox: number; oz: number }
export type Face = (q: Beside) => [number, number];

export interface Thing extends Prop {
  /** where it stands in the city (m); `x`, `z` are those of its tile (cm) */
  X: number;
  Z: number;
  /** the space it takes (m, a circle) */
  r: number;
}

/** how much room each kind takes and how high it is (m) */
const SIZE: Record<number, [number, number]> = {
  [PROP.signal]: [0.2, 6.8], [PROP.walkSignal]: [0.2, 3.6], [PROP.lamp]: [0.2, 8.8], [PROP.pole]: [0.2, 11.5], [PROP.tree]: [0.4, 9], [PROP.sign]: [0.1, 3.2],
  [PROP.busStop]: [0.3, 2.8], [PROP.subway]: [1.3, 3], [PROP.piece]: [0.3, 2.6], [PROP.guide]: [0.25, 7.6], [PROP.gate]: [0.25, 3.8],
};
/** kinds of ground (tiles.ts) that carry things: pavement, island, yard, green, wood, dirt, gravel, plaza */
const FIRM = new Uint8Array(16);
for (const k of [1, 2, 3, 4, 5, 6, 7, 11]) FIRM[k] = 1;

export function stand(c: City, net: Net) {
  const built = new Uint8Array(readFileSync(path.join(work, 'built.bin')));
  const lattice = new Int16Array(new Uint8Array(readFileSync(path.join(work, 'height.bin'))).buffer), gx = (AREA.x1 - AREA.x0) / 2 + 1;
  /** the ground's height (m) */
  const height = (x: number, z: number) => lattice[Math.min((AREA.z1 - AREA.z0) / 2, Math.max(0, Math.round((z - AREA.z0) / 2))) * gx + Math.min(gx - 1, Math.max(0, Math.round((x - AREA.x0) / 2)))] / 100;
  // ---- what passes overhead: the bridges' decks and the railway's
  const decks = c.decks.map((id) => samples(c.edges[id].line, 4).map((p, k) => ({ x: p.x, z: p.z, y: (c.y[id][k] ?? 0) / 100 })));
  const rails = new Map<number, number>(), key = (x: number, z: number) => Math.floor(z - AREA.z0) * 9000 + Math.floor(x - AREA.x0);
  for (const r of json<{ rails: (Rail & { y: number[] })[] }>('profiles.json').rails) if (r.level > 0) {
    const at = samples(r.line, 1), n = r.y.length - 1;
    for (const p of at) {
      const f = (p.s / r.length) * n, k = Math.min(n, Math.floor(f)), y = (r.y[k] * (1 - (f - k)) + (r.y[k + 1] ?? r.y[k]) * (f - k)) / 100;
      for (let o = -2.5; o <= 2.5; o += 0.5) {
        const q = key(p.x - p.dz * o, p.z + p.dx * o);
        rails.set(q, Math.min(rails.get(q) ?? Infinity, y));
      }
    }
  }
  /** free height over the ground there (m), Infinity under the open sky */
  const over = (x: number, z: number) => {
    let h = Infinity;
    const k = cellOf(x, z), d = k < 0 ? 0 : c.deck[k], g = height(x, z);
    if (d) {
      let best = Infinity;
      for (const p of decks[d - 1]) {
        const v = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (v < best) (best = v), (h = p.y - g - 1.5);
      }
    }
    const r = rails.get(key(x, z));
    return r === undefined ? h : Math.min(h, r - g - 1.4);
  };
  /** firm ground: 0 = on the ground, 1 = on a bridge's pavement */
  const firm = (x: number, z: number, level: number) => {
    const k = cellOf(x, z), t = tileOf(x, z);
    if (k < 0 || t < 0 || !c.zone[t]) return false;
    if (level === 1) {
      if (!c.deck[k] || (c.label[k] !== 2 && c.label[k] !== 3)) return false;
      // (where the labels call a bridge's carriageway a pavement, the streets on it know better)
      return !net.near(x, z, 18).some((n) => n.st.lv[n.i] === 1 && n.o > -n.st.l[n.i] - 0.1 && n.o < n.st.r[n.i] + 0.1);
    }
    return level === 0 && FIRM[c.surface[k]] === 1 && built[k] < 100 && !c.hole(x, z);
  };
  // ---- what stands there already
  const G = 4, cells = new Map<number, Thing[]>(), cell = (x: number, z: number) => Math.floor((z - AREA.z0) / G) * 4096 + Math.floor((x - AREA.x0) / G);
  const things: Thing[] = [];
  const near = (x: number, z: number, reach: number) => {
    const out: Thing[] = [], R = Math.ceil(reach / G);
    for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) for (const o of cells.get(cell(x + a * G, z + b * G)) ?? []) if (Math.hypot(o.X - x, o.Z - z) <= reach) out.push(o);
    return out;
  };
  /** nothing else within a circle there */
  const empty = (x: number, z: number, level: number, r: number, gap = 0.3) => !near(x, z, r + 1.6 + gap).some((o) => o.level === level && Math.hypot(o.X - x, o.Z - z) < r + o.r + gap);
  /** room for something of this size: firm under it and round it, the sky above it, nothing else in its place */
  const room = (x: number, z: number, level: number, r: number, h: number, gap = 0.3) => {
    if (!firm(x, z, level)) return false;
    // (the foot of the thinnest pole takes a hand's breadth too)
    const foot = Math.max(r, 0.2);
    for (let k = 0; k < 24; k++) {
      const a = (k * Math.PI) / 8, d = k < 16 ? foot : foot * 0.6;
      if (!firm(x + d * Math.cos(k < 16 ? a : 2 * a), z + d * Math.sin(k < 16 ? a : 2 * a), level)) return false;
    }
    if (level === 0 && h > 2.6) for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (over(x + a, z + b) < h) return false;
    return empty(x, z, level, r, gap);
  };
  const add = (o: Thing) => {
    const k = cell(o.X, o.Z);
    (cells.get(k) ?? cells.set(k, []).get(k)!).push(o);
    return o;
  };
  interface Want { r?: number; h?: number; gap?: number; level?: number }
  /** Puts a thing at a place if there is room for it; `dx`, `dz` is where it faces. */
  const put = (t: number, x: number, z: number, dx: number, dz: number, p: number, w: Want = {}): Thing | null => {
    const r = w.r ?? SIZE[t][0], level = w.level ?? 0;
    if (!room(x, z, level, r, w.h ?? SIZE[t][1], w.gap)) return null;
    const i = Math.floor((x - AREA.x0) / TILE), j = Math.floor((z - AREA.z0) / TILE);
    const cm = (v: number) => Math.min(TILE * 100 - 1, Math.round(v * 100));
    const o: Thing = { t, x: cm(x - AREA.x0 - i * TILE), z: cm(z - AREA.z0 - j * TILE), a: turn(dx, dz), p, level, X: x, Z: z, r };
    things.push(o);
    return add(o);
  };
  /** Keeps a place free that belongs to a thing put elsewhere (the far end of a long one). */
  const block = (x: number, z: number, r: number, level = 0) => add({ t: -1, x: 0, z: 0, a: 0, p: 0, level, X: x, Z: z, r });
  /** the kerb's distance from the line on one side */
  const kerb = (st: Strand, i: number, side: Side) => (side < 0 ? (st.kl[i] && st.l0[i] ? st.l0[i] : st.l[i]) : st.kr[i] && st.r0[i] ? st.r0[i] : st.r[i]);
  /** a place `d` beyond the kerb; its `ox`, `oz` point away from the road */
  const beside = (st: Strand, S: number, side: Side, d: number) => {
    const i = nearest(st, S), p = spot(st, S, side * (kerb(st, i, side) + d));
    return { ...p, ox: -p.dz * side, oz: p.dx * side };
  };
  /**
   * Puts a thing beside a street, as near to `S` and to the distance `d` from the kerb as there is room: `slides` along
   * the street, `outs` away from it. `face` makes the way it faces from the street's direction and the way out.
   */
  const roadside = (t: number, st: Strand, S: number, side: Side, d: number, p: number, face: Face, w: Want & { slides?: number[]; outs?: number[] } = {}) => {
    for (const out of w.outs ?? [0, 0.25, 0.5, 0.8]) for (const slide of w.slides ?? [0]) {
      const at = S + slide;
      if (at < 0 || at > st.s[st.n - 1]) continue;
      const i = nearest(st, at);
      if (st.lv[i] === 2) continue;
      const q = beside(st, at, side, d + out), [fx, fz] = face(q), o = put(t, q.x, q.z, fx, fz, p, { ...w, level: st.lv[i] });
      if (o) return o;
    }
    return null;
  };
  return { things, put, block, near, empty, room, firm, over, kerb, beside, roadside, built, tile: (o: Thing) => Math.floor((o.Z - AREA.z0) / TILE) * TX + Math.floor((o.X - AREA.x0) / TILE) };
}
export type Stand = ReturnType<typeof stand>;
