// The houses' upper edges and what stands on their roofs, near the player at quality ultra: tiles and gutters along the
// eaves, ridges, barge boards; copings that stand over a parapet; tanks, cooling towers, rows of units, transformers,
// aerials, a telephone company's mast. DOM-free, runs in the city's workers.
import { USE, type Building } from '../format';
import type { Look } from '../houses';
import { Dice, STUFF, hash, paint, type Paint, type Solids } from '../mesh';
import { Plane } from '../shops';
import { PART, type Relief } from './parts';

/** how `houses.ts` has laid a pitched roof: its box, half its size with the eaves, the eaves' and the ridge's height (m) */
export interface Pitch {
  x: number;
  z: number;
  dx: number;
  dz: number;
  W: number;
  D: number;
  y: number;
  ridge: number;
  hip: boolean;
  /** half the ridge's length */
  R: number;
  /** what lies on it (`STUFF`): only tiles have a row of rounds at the eaves */
  stuff: number;
  colour: string;
  /** of a wing that runs into another roof at its end −u: where its eaves begin there and its ridge ends (m from the middle) */
  inner?: readonly [number, number];
}
/** heading at which a part's x runs along (dx, dz) */
const along = (dx: number, dz: number) => Math.atan2(-dz, dx);

/** gutters, the lowest row of tiles, ridges and barge boards of a pitched roof */
export function eaves(r: Relief, s: Solids, g: Pitch, l: Look, age: number) {
  const e = new Dice(l.seed * 389 + 3), gutter = e.pick(['#5b4c40', '#dcdad2', '#8c9091', '#3f3a37']), p = (u: number, v: number) => [g.x + g.dx * u - g.dz * v, g.z + g.dz * u + g.dx * v] as const, tint = g.colour, dirt = age * 0.6, tiled = g.stuff === STUFF.roofTile;
  /** an edge of the roof from a to b (outside on the left), as a wall */
  const edge = (a: readonly [number, number], b: readonly [number, number]) => new Plane(a[0], a[1], b[0], b[1], g.y, Math.hypot(b[0] - a[0], b[1] - a[1]));
  const [I, R0] = g.inner ?? [g.W, g.R], ends = g.inner ? [1] : [1, -1], wet = [edge(p(g.W, g.D), p(-I, g.D)), edge(p(-I, -g.D), p(g.W, -g.D))];
  if (g.hip) for (const q of ends) wet.push(edge(p(q * g.W, -q * g.D), p(q * g.W, q * g.D)));
  for (const f of wet) {
    // (over a hip's corner the gutters of its two sides run on into one another)
    const corner = (u: number) => (g.hip && !(g.inner && [1, -1].some((j) => Math.hypot(f.x(u, 0) - p(-I, j * g.D)[0], f.z(u, 0) - p(-I, j * g.D)[1]) < 0.05)) ? 0.115 : 0);
    const n = Math.max(1, Math.round(f.L / 1.06)), w = f.L / n, a = -corner(0), z = f.L + corner(f.L), m = Math.max(1, Math.round(z - a)), q = (z - a) / m;
    // (close behind the tiles' waves the eaves are closed, or one looks up through them from along the wall)
    if (tiled) f.box(s, 0, f.L, -0.05, 0.012, -0.05, 0.022, paint(tint, g.stuff, 0.8), 63);
    if (tiled) for (let k = 0; k < n; k++) r.on(f, 'tiles', (k + 0.5) * w, 0.015, 0.02, { sx: w / 1.06, tint, dirt });
    else f.box(s, 0, f.L, -0.05, 0.012, -0.12, 0.012, paint(tint, g.stuff, 1.4), 63);
    for (let k = 0; k < m; k++) r.on(f, 'gutter', a + (k + 0.5) * q, -0.045, 0.012, { sx: q, tint: gutter, dirt });
  }
  const ridge = (a: readonly [number, number], ya: number, b: readonly [number, number], yb: number) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L)), h = along((b[0] - a[0]) / L, (b[1] - a[1]) / L), size = Math.hypot(L, yb - ya) / n;
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      r.put(PART.ridge, a[0] + (b[0] - a[0]) * t, ya + (yb - ya) * t - 0.02, a[1] + (b[1] - a[1]) * t, h, { sx: size, sy: tiled ? 1 : 0.45, sz: tiled ? 1 : 0.9, lean: Math.atan2(yb - ya, L), tint, dirt });
    }
  };
  ridge(p(-R0, 0), g.ridge, p(g.R, 0), g.ridge);
  if (g.hip) for (const i of ends) for (const j of [1, -1]) ridge(p(i * g.W, j * g.D), g.y + 0.02, p(i * g.R, 0), g.ridge);
  else for (const i of ends) {
    // the barge boards, a hand wide, before the roof's cut end, and the tiles' edge over them
    const f = i > 0 ? edge(p(g.W, -g.D), p(g.W, g.D)) : edge(p(-g.W, g.D), p(-g.W, -g.D)), c = paint(e.chance(0.5) ? '#5b4c40' : '#cfcabc', STUFF.paint), rise = g.ridge - g.y;
    for (const [u0, u1, y0, y1] of [[0, f.L / 2, 0, rise], [f.L / 2, f.L, rise, 0]]) {
      sloped(s, f, u0, y0 - 0.02, u1, y1 - 0.02, -0.03, 0.025, 0.2, c), sloped(s, f, u0, y0 + 0.03, u1, y1 + 0.03, -0.14, 0.05, 0.05, paint(tint, g.stuff, 1.4));
    }
  }
}
/** a sloped slab from (u0, y0) to (u1, y1), between two distances from the wall, `t` thick */
function sloped(s: Solids, f: Plane, u0: number, y0: number, u1: number, y1: number, o0: number, o1: number, t: number, c: Paint) {
  s.quad(f.p(u0, y0, o1), f.p(u1, y1, o1), f.p(u1, y1, o0), f.p(u0, y0, o0), c), s.quad(f.p(u0, y0 - t, o0), f.p(u1, y1 - t, o0), f.p(u1, y1 - t, o1), f.p(u0, y0 - t, o1), c);
  s.quad(f.p(u0, y0 - t, o1), f.p(u1, y1 - t, o1), f.p(u1, y1, o1), f.p(u0, y0, o1), c), s.quad(f.p(u1, y1 - t, o0), f.p(u0, y0 - t, o0), f.p(u0, y0, o0), f.p(u1, y1, o0), c);
}

/** the coping of a parapet: folded sheet that stands over the wall on both sides and turns down */
export function coping(s: Solids, f: Plane, y: number, c: Paint, deep = 0.2) {
  if (f.L < 0.3) return;
  f.box(s, -0.03, f.L + 0.03, y - 0.055, y + 0.018, -deep - 0.03, 0.03, c, 63);
}
/** a rail on it, galvanised or painted, as a third of the higher blocks have: `high` m over the street */
export function guardrail(r: Relief, f: Plane, y: number, l: Look, high: number, age: number) {
  if (high < 9 || f.L < 1.2 || hash(l.seed, 87) > 0.34) return;
  const n = Math.max(1, Math.round((f.L - 0.2) / 1.25)), w = (f.L - 0.2) / n, tint = hash(l.seed, 88) < 0.6 ? '#a9afb0' : hash(l.seed, 88) < 0.8 ? '#5b5148' : '#dcdad2';
  for (let k = 0; k < n; k++) r.on(f, 'halfrail', 0.1 + (k + 0.5) * w, y + 0.018, -0.1, { sx: w, sy: 1.5, tint, dirt: age * 0.7 });
}

/**
 * What stands on a flat roof: the head of the stairs with its door, a tank on it, units in rows on their beams, a cooling
 * tower or a transformer on the bigger ones, exhausts, an aerial, a rod. `y`: the roof; `rim`: how high its parapet is (m).
 */
export function rooftop(r: Relief, s: Solids, P: number[], y: number, rim: number, b: Building, l: Look, A: number, age: number, box: { x: number; z: number; w: number; d: number; dx: number; dz: number }, within: (P: number[], x: number, z: number) => boolean, H: number) {
  const e = new Dice(Math.round(l.seed * 733 + P[0] * 10 + P[1] * 3)), { x, z, w, d: depth, dx, dz } = box, m = Math.min(w, depth), h0 = along(dx, dz), dirt = age * 0.8, taken: number[][] = [];
  if (m < 3.4) return;
  /** room for a × b m (with a way round it) at a place of the roof's box; `edge`: how near the rim */
  const place = (a: number, d: number, gap = 0.45, reach = 1): [number, number, number, number] | null => {
    for (let go = 0; go < 9; go++) {
      const u = e.range(-reach, reach) * Math.max(0, w / 2 - a / 2 - 0.55), v = e.range(-reach, reach) * Math.max(0, depth / 2 - d / 2 - 0.55), px = x + dx * u - dz * v, pz = z + dz * u + dx * v;
      if (taken.some(([tu, tv, ta, td]) => Math.abs(u - tu) < (a + ta) / 2 + gap && Math.abs(v - tv) < (d + td) / 2 + gap)) continue;
      if (![[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 1], [0, -1], [1, 0], [-1, 0]].every(([i, j]) => within(P, px + dx * i * (a / 2 + 0.35) - dz * j * (d / 2 + 0.35), pz + dz * i * (a / 2 + 0.35) + dx * j * (d / 2 + 0.35)))) continue;
      taken.push([u, v, a, d]);
      return [px, pz, u, v];
    }
    return null;
  };
  const body = paint(l.colour, STUFF.plaster, 0.92), cope = paint('#a3a6a6', STUFF.metal), office = b.use === USE.office || b.use === USE.shop || b.use === USE.hotel || b.use === USE.mixed;
  let top: [number, number, number, number, number] | null = null;
  if (l.storeys >= 3 && m > 4.4) {
    // ---- where the stairs come out, with the lift's machine over it in the taller ones
    const a = Math.min(l.storeys > 5 ? 5.2 : 3.4, m * 0.5), d = Math.min(3, m * 0.42), high = l.storeys > 5 ? e.range(3, 4.4) : e.range(2.4, 2.8), q = place(a, d, 0.5);
    if (q) {
      s.box(q[0], q[1], y, y + high, a, d, dx, dz, body), s.box(q[0], q[1], y + high - 0.04, y + high + 0.05, a + 0.12, d + 0.12, dx, dz, cope, 63);
      const f = new Plane(q[0] + (dx * a) / 2 - (dz * -d) / 2, q[1] + (dz * a) / 2 + (dx * -d) / 2, q[0] - (dx * a) / 2 - (dz * -d) / 2, q[1] - (dz * a) / 2 + (dx * -d) / 2, y, a);
      r.on(f, 'door3', a * 0.3, 0.1, 0, { tint: '#9a9d98', dirt }), r.on(f, 'canopy', a * 0.3, 2.2, 0, { sx: 0.8, sz: 0.7, dirt });
      r.on(f, 'lamp', a * 0.3 + 0.75, 1.95, 0), r.on(f, 'grate', a * 0.75, 1.3, 0, { sx: 0.6, sy: 0.6, dirt });
      for (let k = 0; k < 2; k++) r.stain(f, STAIN_DRIP, a * e.next(), high - 0.7, 1, 1.3, age * 0.8);
      top = [q[0], q[1], y + high + 0.05, a, d];
    }
  }
  if (l.storeys >= 4 && l.storeys < 16 && e.chance(0.62)) {
    // the water: on the stairs' head, or beside it on a frame of its own
    const round = e.chance(0.4), high = top && top[4] > 1.9 && e.chance(0.7) ? top : null, q = high ? null : place(2.3, 1.8, 0.4);
    if (high) r.put(round ? PART.tankr : PART.tank, high[0], high[2], high[1], h0, { sx: Math.min(1, (high[3] - 0.2) / 2.3), dirt });
    else if (q) r.put(round ? PART.tankr : PART.tank, q[0], y, q[1], h0 + (e.chance(0.5) ? 0 : Math.PI), { dirt });
  }
  if (office && A > 260 && l.storeys >= 5) for (let k = 0, n = Math.min(3, 1 + e.int(1 + Math.floor(A / 400))); k < n; k++) if (e.chance(0.45)) {
    const q = place(2.4, 2, 0.5);
    if (q) r.put(PART.tower, q[0], y, q[1], h0 + (e.int(4) * Math.PI) / 2, { sx: 1.15, sy: 1.15, sz: 1.15, dirt });
  }
  if (office && A > 180 && l.storeys >= 4 && e.chance(0.6)) {
    const q = place(2.3, 1.6, 0.6);
    if (q) s.box(q[0], q[1], y, y + 0.14, 2.3, 1.6, dx, dz, paint('#a9a59b', STUFF.concrete)), r.put(PART.cubicle, q[0], y + 0.14, q[1], h0 + (e.chance(0.5) ? 0 : Math.PI), { dirt });
  }
  // ---- units side by side on two beams
  for (let k = 0, n = Math.min(5, Math.round((A / 90) * (office ? 1 : 0.35) * e.range(0.5, 1.4))); k < n; k++) {
    const big = office && e.chance(0.65), many = 1 + e.int(big ? 5 : 3), one = big ? 1.36 : 1.16, a = many * one, q = place(a, big ? 1 : 0.6, 0.55);
    if (!q) continue;
    const turn = e.chance(0.5) ? 0 : Math.PI, d = big ? 0.32 : 0.2;
    for (const j of [-d, d]) s.box(q[0] - dz * j, q[1] + dx * j, y, y + 0.14, a, 0.1, dx, dz, paint('#8d9395', STUFF.metal));
    for (let i = 0; i < many; i++) {
      const u = (i + 0.5 - many / 2) * one, tint = '#f2efe6';
      if (big) r.put(PART.vrf, q[0] + dx * u, y + 0.14, q[1] + dz * u, h0 + turn, { tint, dirt: dirt * e.range(0.7, 1) });
      else r.put(PART.ac2, q[0] + dx * u - Math.sin(h0 + turn) * 0.16, y + 0.14, q[1] + dz * u - Math.cos(h0 + turn) * 0.16, h0 + turn, { tint, dirt: dirt * e.range(0.7, 1) });
    }
  }
  for (let k = 0, n = Math.min(8, Math.round((A / 70) * e.range(0.2, 1))); k < n; k++) {
    const q = place(0.5, 0.5, 0.2);
    if (q) r.put(PART.mushroom, q[0], y, q[1], e.range(0, 6), { sy: e.range(0.8, 1.6), dirt });
  }
  // ---- what stands high: seen from the street over the edge
  const at = top ?? null;
  if (l.storeys <= 5 ? e.chance(0.45) : e.chance(0.3)) {
    const q = at ? ([at[0] + dx * (at[3] / 2 - 0.4), at[1] + dz * (at[3] / 2 - 0.4), at[2]] as const) : null, p = q ? null : place(1, 1, 0.1);
    if (q) r.put(PART.aerial, q[0], q[2], q[1], e.range(-0.6, 0.2) - 2.2, { dirt });
    else if (p) r.put(PART.aerial, p[0], y, p[1], e.range(-0.6, 0.2) - 2.2, { sy: 1.2, dirt });
  }
  if (H > 20 && at) r.put(PART.rod, at[0] - dx * (at[3] / 2 - 0.25), at[2], at[1] - dz * (at[3] / 2 - 0.25), 0, { sy: 1.1 });
  if (l.storeys >= 6 && l.storeys <= 15 && e.chance(0.14)) {
    const q = at ?? null, p = q ? null : place(1.2, 1.2, 0.3);
    if (q) r.put(PART.cell, q[0], q[2], q[1], e.range(0, 6), { dirt });
    else if (p) r.put(PART.cell, p[0], y, p[1], e.range(0, 6), { dirt });
  }
  void rim;
}
const STAIN_DRIP = 192;
