// What gives a block's front its depth over the ground floor: a ledge at every floor, piers between its bays, or both. A
// building has one way of it on all its open sides; the signs that hang on it interrupt them. DOM-free, in the city's workers.
import { FRONT, FRONTS, HAS } from '../fronts';
import { floorOf, storeysUnder, type HomeOut, type Side } from '../homes';
import type { Face, Look } from '../houses';
import { STUFF, hash, paint, type Solids } from '../mesh';
import type { Plane } from '../shops';
import { STAIN, type Relief } from './parts';

/** a stretch of a wall something is on: from, to along it, from, to over its foot (m) */
export type Rect = [number, number, number, number];

export interface Ribs {
  /** how far they stand out (m); 0: there are none */
  ledge: number;
  pier: number;
  /** half a pier's width */
  half: number;
  /** a pier every so many bays */
  every: number;
}
const NONE: Ribs = { ledge: 0, pier: 0, half: 0, every: 1 };

/** how a building's fronts are ribbed, by its front and its own dice */
export function ribsOf(l: Look): Ribs {
  const r = hash(l.seed, 84), a = hash(l.seed, 85), b = hash(l.seed, 86), [m] = FRONTS[l.front];
  if (l.storeys < 3 || l.storeys > 20) return NONE;
  const [ledges, piers] = l.front === FRONT.office ? [0.3, 0.55] : l.front === FRONT.mixed ? [0.32, 0.5] : l.front === FRONT.ribbon ? [0.55, 0] : l.front === FRONT.hotel ? [0.22, 0.4] : l.front === FRONT.school ? [0.45, 0.8] : [0, 0];
  const half = Math.min(m[0], m[1]) - 0.13, pier = r >= ledges * 0.6 && r < ledges * 0.6 + piers && half > 0.11;
  return { ledge: r < ledges ? 0.16 + 0.34 * a * a : 0, pier: pier ? 0.12 + 0.24 * b : 0, half: Math.min(half, 0.12 + 0.2 * a), every: l.front === FRONT.mixed && b > 0.6 ? 2 : 1 };
}

/** what is left of a … b beside the stretches `off`, at least `least` long */
function rest(a: number, b: number, off: readonly (readonly [number, number])[], least: number): [number, number][] {
  const out: [number, number][] = [];
  for (const [p, q] of [...off].sort((x, y) => x[0] - y[0])) {
    if (p - a > least) out.push([a, Math.min(p, b)]);
    a = Math.max(a, q);
    if (a >= b) return out;
  }
  if (b - a > least) out.push([a, b]);
  return out;
}

/** how far a ledge `o` deep runs on past either end of a wall to meet the one round the corner */
export function turns(sides: readonly Side[], i: number, o: number): [number, number] {
  const { f } = sides[i], past = (end: boolean) => {
    const u = end ? f.L : 0, x = f.x(u), z = f.z(u);
    for (const [j, { f: q, face, w }] of sides.entries()) {
      const c = end ? 0 : q.L;
      if (j === i || Math.hypot(q.x(c) - x, q.z(c) - z) > 0.04 || w.gap < 2 || face.front === FRONT.blank || face.has & HAS.balcony || q.L < 3) continue;
      // (it goes back from this wall's face: an outer corner)
      const turn = Math.acos(Math.min(1, Math.max(-1, f.nx * q.nx + f.nz * q.nz)));
      if ((q.x(q.L - c) - x) * f.nx + (q.z(q.L - c) - z) * f.nz < -0.1 && turn < 1.9) return o * Math.tan(turn / 2);
    }
    return 0;
  };
  return o ? [past(false), past(true)] : [0, 0];
}

/** They on one side of it; `past`: `turns`; `but`: what is on the wall already. Returns where the piers stand. */
export function ribs(out: HomeOut & { relief: Relief }, l: Look, { f, face, shop, top: H, signs = [] }: Side, how: Ribs, past: readonly [number, number], age: number, but: readonly Rect[]): Rect[] {
  const { walls, solids, relief: r } = out, bw = f.L / face.bays, first = shop ? l.ground + 0.62 : 0, stands: Rect[] = [];
  if (face.front === FRONT.blank || face.has & HAS.balcony || f.L < 3 || (!how.ledge && !how.pier)) return stands;
  const shell: Face = { ...face, storeys: 0, has: HAS.blank }, tone = paint(l.colour, STUFF.concrete, 0.94);
  if (how.pier) for (let k = 0; k <= face.bays; k++) {
    // (the corners' are half as wide)
    const end = k === 0 || k === face.bays;
    if (!end && k % how.every) continue;
    const u = k * bw, u0 = Math.max(0, u - how.half), u1 = Math.min(f.L, u + how.half);
    if (but.some(([p, q]) => q > u0 - 0.05 && p < u1 + 0.05)) continue;
    for (const [y0, y1] of rest(first, H - 0.02, signs.filter(([p, q]) => q > u0 - 0.02 && p < u1 + 0.02).map(([, , a, b]) => [a - 0.05, b + 0.05] as const), 1.2)) {
      const o = how.pier, foot = y0 > 0 ? y0 : -1, add = (ua: number, oa: number, ub: number, ob: number, at: number) => walls.add(f.x(ua, oa), f.z(ua, oa), f.x(ub, ob), f.z(ub, ob), f.zero + foot, f.zero + y1, f.zero + y1, f.zero, at, f.L, shell);
      add(u1, o, u0, o, u0), add(u0, o, u0, 0, u0), add(u1, 0, u1, o, u1);
      f.box(solids, u0, u1, y1 - 0.004, y1 + 0.02, 0, o + 0.01, tone, 59);
      stands.push([u0, u1, foot, y1]);
    }
  }
  if (how.ledge) for (let row = shop ? 2 : 1, n = storeysUnder(l, H); row < n; row++) {
    const y = floorOf(l, row) - 0.1, tall = 0.13 + how.ledge * 0.12, off = signs.filter(([, , a, b]) => b > y - 0.1 && a < y + tall + 0.1).map(([p, q]) => [p - 0.02, q + 0.02] as const);
    for (const [u0, u1] of rest(-0.0, f.L, off, 0.8)) {
      ledge(solids, f, u0 < 0.001 ? -past[0] : u0, u1 > f.L - 0.001 ? f.L + past[1] : u1, y, tall, how.ledge + (how.pier ? how.pier : 0), tone);
      for (let u = u0 + 0.6; u < u1 - 0.6; u += 1.3 + 2.4 * hash(l.seed, row, Math.round(u * 10))) if (hash(l.seed + 7, row, Math.round(u * 10)) < 0.25 + age * 0.6) r.stain(f, hash(l.seed + 3, row, Math.round(u * 10)) < 0.5 ? STAIN.drip : STAIN.drip2, u, y + tall / 2, 0.9, tall * 1.1, age * 0.8, how.ledge + (how.pier ? how.pier : 0) + 0.003);
    }
  }
  return stands;
}

/** one: its top falls outward, so that the rain runs off, over a sharp nose */
function ledge(s: Solids, f: Plane, u0: number, u1: number, y: number, tall: number, o: number, c: ReturnType<typeof paint>) {
  const p = (u: number, h: number, k: number) => f.p(u, y + h, k), e = tall - Math.min(0.05, o * 0.12);
  s.quad(p(u0, 0, o), p(u1, 0, o), p(u1, e, o), p(u0, e, o), c), s.quad(p(u0, e, o), p(u1, e, o), p(u1, tall, 0), p(u0, tall, 0), c), s.quad(p(u0, 0, 0), p(u1, 0, 0), p(u1, 0, o), p(u0, 0, o), c);
  s.quad(p(u1, 0, o), p(u1, 0, 0), p(u1, tall, 0), p(u1, e, o), c), s.quad(p(u0, 0, 0), p(u0, 0, o), p(u0, e, o), p(u0, tall, 0), c);
}
