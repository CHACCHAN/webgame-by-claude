// For the tests and `tools/city/crosswalks.ts`: the ward's crossings with a light, and which vehicles drive under them while
// their people have green.
import type { Roads, Sheet } from '../format';
import { SHEET } from '../format';
import { light, walk } from '../signals';
import { CLOSED } from '../traffic/fleet';
import { TURN, courseOf, placeOn, weave, type Web } from '../traffic/paths';
import { Ground, RIM, Streets } from './ground';
import { TILE } from '../format';
import { LINK, Ways } from './ways';

type Spot = [number, number];
/** a crossing from kerb to kerb, and its parts with a light of their own (signal · 2 + phase of the vehicles its people walk with) */
export interface Lit {
  a: Spot;
  b: Spot;
  parts: { a: Spot; b: Spot; light: number; of: Lit }[];
}
/** The crossings with a light on some sheets (`shut`: those that are left out). */
export function lit(names: readonly string[], sheet: (i: number, j: number) => Sheet | null, roads: Roads, shut?: readonly number[]): Lit[] {
  const streets = new Streets(roads), out: Lit[] = [], m = RIM * TILE;
  for (const name of names) {
    const [i, j] = name.split('_').map(Number), g = new Ground(i, j, sheet, streets), ways = new Ways(g, streets, shut);
    for (const l of ways.links) {
      const x = (l.ax + l.bx) / 2 - m, z = (l.az + l.bz) / 2 - m, len = Math.hypot(l.bx - l.ax, l.bz - l.az);
      if (l.kind !== LINK.zebra || l.signal < 0 || x < 0 || z < 0 || x >= SHEET || z >= SHEET) continue;
      const at = (d: number): Spot => [l.ax + g.x0 + ((l.bx - l.ax) * d) / len, l.az + g.z0 + ((l.bz - l.az) * d) / len], one: Lit = { a: at(0), b: at(len), parts: [] };
      for (const [s, from, to] of l.then ? [[l.signal, 0, l.then.from], [l.then.signal, l.then.to, len]] : [[l.signal, 0, len]]) one.parts.push({ a: at(from), b: at(to), light: s, of: one });
      out.push(one);
    }
  }
  return out;
}

const side = (p: Spot, q: Spot, r: Spot) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
const cross = (a: Spot, b: Spot, c: Spot, d: Spot) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
/**
 * The parts of crossings under which vehicles that go straight on (`turned`: that turn off) have green at the same time, and
 * do not let the people over first: with which light, and for how much of the time.
 */
export function clashes(roads: Roads, all: readonly Lit[], crosswalks: readonly number[], turned = false, web: Web = weave(roads, { closed: CLOSED, walkers: true, crosswalks })) {
  const cells = new Map<number, number[]>(), key = (x: number, z: number) => (Math.floor(z / 32) + 512) * 1024 + Math.floor(x / 32) + 512, courses = new Map<number, ReturnType<typeof courseOf>>(), lines: { light: number; pts: Spot[] }[] = [];
  const place = (r: Web['runs'][0], s: number, beside = 0): Spot => {
    let p = r.pieces[0];
    for (const q of r.pieces) if (q.at <= s) p = q;
    let c = courses.get(p.street);
    if (!c) courses.set(p.street, (c = courseOf(roads.streets[p.street])));
    const o = placeOn(c, p, Math.min(Math.max(s - p.at, 0), p.length));
    return [o[0] - o[3] * beside, o[1] + o[2] * beside];
  };
  // how far beside the street's middle a way begins or ends
  const lane = (r: Web['runs'][0], s: number, x: number, z: number) => {
    const o = place(r, s), n = place(r, s, 1);
    return (x - o[0]) * (n[0] - o[0]) + (z - o[1]) * (n[1] - o[1]);
  };
  for (let w = web.lanes; w < web.n; w++) {
    if (!web.light[w] || web.zebra[w] > 0 || (web.moves.turn[web.moveOf[w]] === TURN.ahead) === turned) continue;
    // (from its stop line to 24 m behind the junction)
    const from = web.runs[web.runOf[web.from[w]]], to = web.runs[web.runOf[web.to[w]]], pts: Spot[] = [], seen = new Set<number>();
    const u0 = web.way.at[w], u1 = web.way.at[w + 1] - 1, into = lane(from, from.length, web.way.x[u0], web.way.z[u0]), out = lane(to, 0, web.way.x[u1], web.way.z[u1]);
    for (let s = from.length - web.ahead[w] - 1; s < from.length; s += 2) pts.push(place(from, s, into));
    for (let u = u0; u <= u1; u++) pts.push([web.way.x[u], web.way.z[u]]);
    for (let s = 0; s <= Math.min(24, to.length); s += 2) pts.push(place(to, s, out));
    const k = lines.push({ light: web.light[w], pts }) - 1;
    for (const p of pts) seen.add(key(p[0], p[1]));
    for (const c of seen) cells.get(c)?.push(k) ?? cells.set(c, [k]);
  }
  const out: { part: Lit['parts'][0]; light: number; share: number }[] = [];
  for (const { parts } of all) for (const part of parts) {
    const { a, b } = part, near = new Set<number>(), lights = new Set<number>();
    for (const [x, z] of [a, b, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]]) for (let q = -1; q <= 1; q++) for (let r = -1; r <= 1; r++) for (const k of cells.get(key(x + 32 * r, z + 32 * q)) ?? []) near.add(k);
    for (const k of near) if (!lights.has(lines[k].light) && lines[k].pts.some((p, u) => u > 0 && cross(lines[k].pts[u - 1], p, a, b))) lights.add(lines[k].light);
    let worst = { part, light: 0, share: 0 };
    for (const l of lights) {
      let both = 0;
      for (let t = 0; t < 1200; t++) if (walk(roads.controllers[part.light >> 1], (part.light & 1) as 0 | 1, t) !== 'stop' && light(roads.controllers[l >> 1], (l & 1) as 0 | 1, t) === 'green') both++;
      if (both > 1200 * worst.share) worst = { part, light: l, share: both / 1200 };
    }
    // (some seconds in an hour nobody sees)
    if (worst.share > 0.01) out.push(worst);
  }
  return out;
}
