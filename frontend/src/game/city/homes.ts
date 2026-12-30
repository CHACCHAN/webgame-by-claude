// What makes a house a home, seen from the street: its door with a step, a lamp and eaves over it, the windows' shutter
// cases, rails and gratings, condensers with their ducts, downpipes, a balcony for the washing, the wall round the front
// yard with its gate, pots of plants; the gallery and the stairs of an apartment house; and what hangs on the flanks of
// the taller blocks. Near the player only. A window is where the facade's shader draws one: the same dice are thrown
// here (`windows`). DOM-free, runs in the city's workers.
import { KIND, USE, isLot, type Building, type Wall } from './format';
import { opening, openingsOf } from './cladding';
import { BARE, FRONT, FRONTS, HAS, ORDER, STAIRS, bayKind, orderOf, sideWindow } from './fronts';
import { machine } from './furniture';
import type { Face, Look, Walls } from './houses';
import { Dice, STUFF, hash, outer, paint, type Paint, type Solids } from './mesh';
import { noticeBoard, wallPlate } from './notices';
import { bar } from './shapes';
import { Plane, glow, wash } from './shops';
import type { Spots } from './things/spots';

/** the ground round a house (m, from the tile's corner): what kind it is (−1: another tile's), how high */
export interface Land {
  kind(x: number, z: number): number;
  y(x: number, z: number): number;
}
export interface HomeOut {
  walls: Walls;
  /** seen from everywhere near, and from close by only */
  solids: Solids;
  low: Solids;
  /** A replacement skin can retain the outside stair and its stop. */
  escape?: Pick<HomeOut, 'solids' | 'low'> & { landing?(wall: Plane, start: number, floor: number): void };
  stops: number[];
  glows: number[];
  /** where loose things may stand before it (`things/`): there the pots are among them */
  spots?: Spots;
}
export interface Plan {
  /** the wall with the door, where along it (m), how far the street is from it (m; 0: not known) */
  wall: number;
  u: number;
  yard: number;
  /** nothing stands between the door and the street */
  open: boolean;
}
/** one upright side of a building: the wall of the outline it belongs to, what the shader draws on it, its top (m over the zero) */
export interface Side {
  f: Plane;
  w: Wall;
  face: Face;
  /** the ground floor is a shop's */
  shop: boolean;
  top: number;
  /** a place in the sheet of the signs that stand out from it over the street: x, z (m) */
  mast?: readonly [number, number];
  /** what else hangs on it over the ground floor: from, to along it, from, to over its foot (m) */
  signs?: readonly [number, number, number, number][];
}
interface Window {
  col: number;
  row: number;
  u0: number;
  u1: number;
  y0: number;
  y1: number;
}

const ALU = paint('#8f9496', STUFF.metal), BRONZE = paint('#3b3531', STUFF.metal), BLACK = paint('#1c1e20', STUFF.paint), IVORY = paint('#d8d5c8', STUFF.paint), WHITE = paint('#e4e3dd', STUFF.paint), GREY = paint('#8c9091', STUFF.paint), DARK = paint('#2a2c2e', STUFF.paint);
const BROWN = paint('#5b4c40', STUFF.paint), CONCRETE = paint('#a9a59b', STUFF.concrete), STEEL = paint('#7f8688', STUFF.metal), GLASS = paint('#1b2226', STUFF.glass);
export const LEAF = ['#33491f', '#42592b', '#2c4322', '#566a34'].map((c) => paint(c, STUFF.leaf));
/** a porch lamp's globe; a tube under a gallery's roof */
const WARM: Paint = [1, 0.74, 0.44, STUFF.lamp], COOL: Paint = [0.93, 0.98, 1, STUFF.lamp];
const DOORS = ['#4a3222', '#5f432c', '#26282a', '#3a2a22', '#777c7e', '#6b4a30', '#343f38'];

/** is it somebody's home, with a door of its own to the street? */
export const homely = (b: Building, l: Look) => (b.use === USE.house || b.use === USE.flats) && !b.roofs.length && b.build !== 3 && l.storeys <= 4 && (l.front === FRONT.siding || l.front === FRONT.mortar || l.front === FRONT.small);

export const floorOf = (l: Look, row: number) => (row ? l.ground + (row - 1) * l.storey : 0);
/** the storeys a wall of height `H` has room for (a surveyed roof may end some walls far under the building's own height) */
export const storeysUnder = (l: Look, H: number) => Math.max(1, Math.min(l.storeys, 1 + Math.floor((H + 0.5 - l.ground) / l.storey)));
/** the windows the shader draws into a wall of height `H`, from storey `from` up */
export function windows(l: Look, f: Plane, face: Face, from: number, H: number): Window[] {
  const [m, , , last] = FRONTS[face.front], bw = f.L / face.bays, kind = openingsOf(face.front), column = (orderOf(face.front) & ORDER.column) !== 0, out: Window[] = [];
  if (kind < 0 && face.front !== FRONT.blank && bw - m[0] - m[1] < 0.5) return out;
  for (let row = from; row < face.storeys; row++) for (let col = 0; col < face.bays; col++) {
    const cell = face.seed * 97 + col, is = bayKind(face.front, face.seed, face.bays, face.storeys, col, row);
    if (hash(cell, column ? 0 : row, 11) > last[3] || is === 1 || is === 3) continue;
    const lift = row ? 0 : (face.lift ?? 0), y = floorOf(l, row) + lift, h = (row ? l.storey : l.ground) - lift;
    if (kind >= 0) {
      // (a home's: each its own size)
      const o = opening(kind, face.seed, col, row, bw, h);
      if (o && y + o.y1 < H - 0.1) out.push({ col, row, u0: col * bw + o.u0, u1: col * bw + o.u1, y0: y + o.y0, y1: y + o.y1 });
      continue;
    }
    if (is === 2 || face.front === FRONT.blank) {
      const [half, y0, y1] = is === 2 ? [STAIRS.half, STAIRS.foot, Math.min(h - 0.35, STAIRS.top)] : sideWindow(cell, bw, h);
      if (half >= 0.2 && y + y1 < H - 0.1) out.push({ col, row, u0: (col + 0.5) * bw - half, u1: (col + 0.5) * bw + half, y0: y + y0, y1: y + y1 });
      continue;
    }
    const y1 = y + h - m[3];
    if (face.front === FRONT.flats && !(face.has & HAS.balcony)) {
      const half = Math.min(BARE.half, bw / 2 - m[0]), top = Math.min(y1, y + BARE.head);
      if (top < H - 0.1 && top - BARE.foot - y > 0.3) out.push({ col, row, u0: (col + 0.5) * bw - half, u1: (col + 0.5) * bw + half, y0: y + BARE.foot, y1: top });
      continue;
    }
    if (y1 < H - 0.1) out.push({ col, row, u0: col * bw + m[0], u1: (col + 1) * bw - m[1], y0: y + m[2], y1 });
  }
  return out;
}

/** where along a wall the stairs for a fire begin (m): at its one end or the other, moved so far that the door at each landing, 0.14 m on, stands on the pier between two windows where there is one */
export function stairsFrom(l: Look, f: Plane, face: Face, H: number, end: boolean): number {
  const first = end ? f.L - 3.9 : 0.4, panes = windows(l, f, face, 1, H).filter((q) => q.row === 1);
  let best = first, least = Infinity;
  for (let k = 0; k < 11; k++) {
    const a = first + (end ? -0.25 : 0.25) * k, over = panes.reduce((n, q) => n + Math.max(0, Math.min(q.u1, a + 0.62) - Math.max(q.u0, a - 0.34)), 0) + 0.01 * k;
    if (a < 0.4 || a > f.L - 3.9) break;
    if (over < least) (least = over), (best = a);
  }
  return best;
}

/**
 * A wall whose ground lies over the building's own level: its windows on the ground floor begin over the earth and are the lower for it, as where a house is built into
 * a slope; where not half a metre of them is left there are none. (Until 12-26 there were none from half a metre on: more than a third of all the higher houses' walls
 * stood on a bare ground floor.) Changes `faces`.
 */
export function buried(planes: Plane[], faces: Face[], land: Land) {
  for (const [i, f] of planes.entries()) {
    const face = faces[i];
    if (!(face.has & HAS.home)) continue;
    const up = Math.max(...[0.05, 0.3, 0.55, 0.8, 0.95].map((k) => land.y(f.x(f.L * k, 0.4), f.z(f.L * k, 0.4)))) - f.zero, [m] = FRONTS[face.front];
    if (up <= (m[2] > 0.6 ? 0.45 : 0.2)) continue;
    const room = face.ground - up - (openingsOf(face.front) >= 0 ? 1.55 : m[2] + m[3]);
    faces[i] = face.front === FRONT.gallery || face.has & HAS.balcony || room < 0.5 ? (up > 0.5 ? { ...face, has: face.has & ~HAS.home } : face) : { ...face, lift: up };
  }
}

/** Before the walls are made: where a home's door goes. Changes `faces` (no window where the door is). */
export function planHome(b: Building, l: Look, planes: Plane[], faces: Face[], land: Land): Plan | null {
  let wall = -1, best = 0, yard = 0;
  for (const [i, f] of planes.entries()) {
    const w = b.walls[i], off = Math.abs(land.y(f.x(f.L / 2, 0.5), f.z(f.L / 2, 0.5)) - f.zero);
    if (f.L < 2 || off > 0.9 || (w.gap < 3 && !(w.street && w.set === 0))) continue;
    const score = (w.street && w.set <= 2 ? 20 - 3 * w.set : 0) + Math.min(f.L, 9);
    if (score > best) (best = score), (wall = i);
  }
  if (wall < 0) return null;
  const f = planes[wall], face = faces[wall], d = new Dice(l.seed + 311);
  let u: number;
  if (face.bays >= 2 && f.L >= 4.2) u = (d.chance(0.5) ? 1 : face.bays - 1) * (f.L / face.bays);
  else (u = f.L * d.range(0.4, 0.6)), (faces[wall] = { ...face, has: face.has & ~HAS.home });
  // how far the street's edge is, if it runs along the wall
  const D = [0.08, 0.3, 0.5, 0.7, 0.92].map((k) => {
    for (let o = 0.25; o < 8; o += 0.25) {
      const kind = land.kind(f.x(f.L * k, o), f.z(f.L * k, o));
      if (kind < 0) return Infinity;
      if (kind === KIND.road || kind === KIND.pavement) return o;
    }
    return Infinity;
  });
  const near = Math.min(...D), far = Math.max(...D), clear = [0, 0.35, 0.8, 1.6, 3, 6, 12, 24][b.walls[wall].gap];
  if (far - near < 0.6 && near < Math.max(clear, 1)) yard = near;
  return { wall, u, yard, open: yard < 0.7 || d.chance(0.3) };
}

/** a condenser before the wall, its fan to the street; `hung`: on a bracket, which hides its feet's sides (what no eye reaches is not built: there are hundreds to a tile) */
export function condenser(s: Solids, f: Plane, u: number, y: number, o: number, hung = false) {
  f.box(s, u - 0.39, u + 0.39, y + 0.06, y + 0.62, o, o + 0.28, IVORY);
  const k = s.count, r = 0.235;
  for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    const q = f.p(u - 0.1 + r * (2 * a - 1), y + 0.34 + r * (2 * b - 1), o + 0.287);
    s.vertex(q[0], q[1], q[2], f.nx, 0, f.nz, [a, b, 0, STUFF.fan]);
  }
  s.index.push3(k, k + 1, k + 2), s.index.push3(k, k + 2, k + 3);
  for (const q of [-0.28, 0.28]) f.box(s, u + q - 0.04, u + q + 0.04, y, y + 0.06, o, o + 0.3, DARK, hung ? 8 : 11);
}

/** leaves: a ball that is not round */
export function bush(s: Solids, x: number, y: number, z: number, r: number, h: number, c: Paint) {
  // (twice: the body, and over it its outermost leaves, cut out one by one)
  const rings = 5, n = 9, key = s.count;
  for (const more of [0, 0.03]) {
    const o = s.count, R = r + more, H = h / 2 + more, col = more ? outer(c) : c;
    for (let j = 0; j <= rings; j++) {
      const a = (j / rings) * Math.PI, w = Math.sin(a), v = -Math.cos(a);
      for (let i = 0; i <= n; i++) {
        const t = ((i % n) / n) * Math.PI * 2 + j * 0.35, k = 0.84 + 0.32 * hash(key, j, i % n), l = Math.hypot(w / R, v / H);
        s.vertex(x + Math.cos(t) * w * R * k, y + h / 2 + v * H * k, z + Math.sin(t) * w * R * k, (Math.cos(t) * w) / R / l, v / H / l, (Math.sin(t) * w) / R / l, col);
      }
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < n; i++) {
      const p = o + j * (n + 1) + i, q = p + n + 1;
      if (j) s.index.push3(p, q, p + 1);
      if (j < rings - 1) s.index.push3(p + 1, q, q + 1);
    }
  }
}
const POTS = ['#8a4a2f', '#d6d2c6', '#3a3c3e', '#6f5a48', '#5d6b70'].map((c) => paint(c, STUFF.plaster));
/** a pot before a wall: one of the loose things where the tile has them, made here where it has not */
export function potted(out: HomeOut, f: Plane, u: number, o: number, floor: (u: number, o: number) => number, d: Dice) {
  if (!out.spots) return pot(out.low, f.x(u, o), f.zero + floor(u, o), f.z(u, o), d);
  out.spots.pots.push({ f, u, o });
  // (what else the house throws stays the same: `pot` takes six)
  for (let i = 0; i < 6; i++) d.next();
}
function pot(s: Solids, x: number, y: number, z: number, d: Dice) {
  const r = d.range(0.11, 0.2), h = r * d.range(1.3, 2);
  s.tube(x, z, y, y + h, r * 0.75, r, 8, d.pick(POTS), false);
  bush(s, x, y + h * 0.8, z, r * d.range(1.1, 1.7), d.range(0.25, 0.85), d.pick(LEAF));
}

/** a machine selling drinks (`furniture.ts`), the light it throws, the room it takes */
export function vending(o: HomeOut, f: Plane, u: number, y: number, back: number, d: Dice) {
  if (o.spots) o.spots.machines.push({ f, u }), o.spots.keep(f, u - 0.52, u + 0.52, 1.4);
  const front = machine(o, f, u, y, back, d), W = 0.5;
  glow(o.glows, f, u, 0.45, y + 1.25, front, [0.9, 0.97, 1.05], 1.25, 0.5, 2.3);
  o.stops.push(f.x(u + W, front), f.z(u + W, front), f.x(u - W, front), f.z(u - W, front), f.zero + y, f.zero + y + 1.8);
}

/** a sloped slab from (u0, y0) to (u1, y1), between two distances from the wall */
function ramp(s: Solids, f: Plane, u0: number, y0: number, u1: number, y1: number, o0: number, o1: number, t: number, c: Paint) {
  if (u0 > u1) [u0, y0, u1, y1] = [u1, y1, u0, y0];
  s.quad(f.p(u0, y0, o1), f.p(u1, y1, o1), f.p(u1, y1, o0), f.p(u0, y0, o0), c), s.quad(f.p(u0, y0 - t, o0), f.p(u1, y1 - t, o0), f.p(u1, y1 - t, o1), f.p(u0, y0 - t, o1), c);
  s.quad(f.p(u0, y0 - t, o1), f.p(u1, y1 - t, o1), f.p(u1, y1, o1), f.p(u0, y0, o1), c), s.quad(f.p(u1, y1 - t, o0), f.p(u0, y0 - t, o0), f.p(u0, y0, o0), f.p(u1, y1, o0), c);
}
/** a flight of steel stairs with its rails */
function flight(s: Solids, f: Plane, u0: number, y0: number, u1: number, y1: number, o0: number, o1: number, c: Paint) {
  const n = Math.max(3, Math.round((y1 - y0) / 0.19));
  for (let i = 0; i < n; i++) {
    const a = u0 + ((u1 - u0) * i) / n, b = u0 + ((u1 - u0) * (i + 1)) / n, y = y0 + ((y1 - y0) * (i + 1)) / n;
    f.box(s, Math.min(a, b), Math.max(a, b), y - 0.035, y, o0 + 0.03, o1 - 0.03, c, 51);
  }
  for (const o of [o0, o1]) {
    ramp(s, f, u0, y0 + 0.12, u1, y1 + 0.12, o - 0.02, o + 0.02, 0.26, c);
    for (const h of [0.55, 1]) bar(s, f.p(u0, y0 + 0.1 + h, o), f.p(u1, y1 + 0.1 + h, o), 0.02, 0.02, 4, c);
    for (const k of [0, 0.5, 1]) bar(s, f.p(u0 + (u1 - u0) * k, y0 + (y1 - y0) * k, o), f.p(u0 + (u1 - u0) * k, y0 + (y1 - y0) * k + 1.1, o), 0.02, 0.02, 4, c);
  }
}
/** a rail along u: posts, a hand rail, bars between or a sheet */
function rail(s: Solids, f: Plane, u0: number, u1: number, y: number, o: number, h: number, c: Paint, sheet: Paint | null) {
  f.box(s, u0, u1, y + h - 0.05, y + h, o - 0.03, o + 0.03, c, 63);
  if (sheet) return f.box(s, u0, u1, y + 0.08, y + h - 0.08, o - 0.015, o + 0.015, sheet, 63);
  f.box(s, u0, u1, y + 0.08, y + 0.11, o - 0.015, o + 0.015, c, 63);
  for (let n = Math.max(1, Math.round((u1 - u0) / 0.13)), i = 0; i <= n; i++) {
    const u = u0 + ((u1 - u0) * i) / n, w = i % 9 ? 0.009 : 0.022;
    f.box(s, u - w, u + w, y + 0.1, y + h - 0.04, o - w, o + w, c, 11);
  }
}

/** Everything that stands out from a building's walls (`plan`: its door, of a home whose sides are the outline's own). */
export function dress(out: HomeOut, b: Building, l: Look, sides: Side[], plan: Plan | null, land: Land) {
  const d = new Dice(l.seed * 7919 + 13), { low } = out;
  const frame = d.pick([ALU, BRONZE, BRONZE, BLACK, WHITE]), pipe = d.pick([WHITE, BROWN, GREY, IVORY]), old = l.front === FRONT.mortar;
  const cases = d.chance(old ? 0.2 : 0.45), hoods = old && d.chance(0.6), rails = d.chance(0.35), gratings = d.chance(0.5), cooled = plan ? d.range(0.2, 0.6) : l.front === FRONT.small || l.front === FRONT.mixed ? d.range(0.05, 0.4) : 0;
  const gallery = plan && b.use === USE.flats && l.storeys <= 3 && sides[plan.wall].f.L > 6.5 && (b.walls[plan.wall].gap >= 4 || plan.yard >= 1.6) ? plan.wall : -1;
  let balcony = -1;
  if (plan && b.use === USE.house && l.storeys >= 2 && l.storeys <= 3 && d.chance(0.6)) {
    // the washing hangs to the south, where there is room; else over the door
    let best = 0.3;
    for (const [i, { f, w }] of sides.entries()) if (w.gap >= 4 && f.L >= 3 && f.nz > best) (best = f.nz), (balcony = i);
    if (balcony < 0 && b.walls[plan.wall].gap >= 4 && sides[plan.wall].f.L >= 3) balcony = plan.wall;
  }
  // one side at most gets the stairs for a fire: the longest that is open to the air and away from the street
  let stairs = -1;
  if (!plan && l.storeys >= 4 && l.storeys <= 12 && d.chance(0.45)) for (const [i, { f, w, shop, top: H }] of sides.entries()) if (!shop && !w.street && w.gap >= 4 && f.L > 5.5 && storeysUnder(l, H) >= 4 && (stairs < 0 || f.L > sides[stairs].f.L)) stairs = i;
  for (const [i, { f, w, face, shop, top: H }] of sides.entries()) {
    const floor = (u: number, o: number) => land.y(f.x(u, o), f.z(u, o)) - f.zero;
    if (w.gap < 2 || f.L < 1.3) continue;
    const busy: [number, number][] = [], free = (a: number, e: number) => a > 0.05 && e < f.L - 0.05 && busy.every(([p, q]) => e < p || a > q);
    if (plan?.wall === i) busy.push([plan.u - 0.95, plan.u + 0.95]);
    // ---- downpipes at the corners, from the gutter to the ground
    if (f.L > 2.5) for (const u of [0.1, f.L - 0.1]) if (d.chance(plan ? 0.55 : 0.4)) {
      const y0 = shop ? l.ground + 0.1 : floor(u, 0.1) - 0.1;
      if (H - y0 > 1.5) low.tube(f.x(u, 0.07), f.z(u, 0.07), f.zero + y0, f.zero + H - 0.1, 0.038, 0.038, 6, pipe, false);
    }
    if (i === gallery) {
      galleryOf(out, l, f, plan!, d, floor, H);
      continue;
    }
    const list = windows(l, f, face, (face.has & HAS.home) !== 0 ? 0 : 1, H), hung = l.front === FRONT.small || l.front === FRONT.mixed;
    if (i === balcony) balconyOf(out, l, f, face, d);
    for (const q of list) {
      let boxed = false;
      if (plan) {
        const wide = q.u1 - q.u0, under = i === balcony && q.row === 1;
        if (cases) f.box(low, q.u0 - 0.06, q.u1 + 0.06, q.y1 + 0.01, q.y1 + 0.22, 0, 0.15, frame);
        else if (old && q.u1 + 0.45 < (q.col + 1) * (f.L / face.bays) + 0.05 && d.chance(0.7)) boxed = true, f.box(low, q.u1 + 0.02, q.u1 + 0.42, q.y0 - 0.04, q.y1 + 0.04, 0, 0.11, paint('#6d5947', STUFF.wood));
        if (hoods && !under) f.box(low, q.u0 - 0.14, q.u1 + 0.14, q.y1 + 0.24, q.y1 + 0.28, 0, 0.36, frame, 63);
        f.box(low, q.u0 - 0.05, q.u1 + 0.05, q.y0 - 0.045, q.y0, 0, 0.06, frame, 27);
        if (gratings && q.row === 0 && wide < 2.4 && d.chance(0.6)) {
          for (let k = 1, n = Math.round(wide / 0.13); k < n; k++) f.box(low, q.u0 + (wide * k) / n - 0.012, q.u0 + (wide * k) / n + 0.012, q.y0 + 0.02, q.y1 - 0.02, 0.05, 0.075, frame, 11);
          for (const y of [q.y0 + 0.05, q.y1 - 0.07]) f.box(low, q.u0, q.u1, y, y + 0.03, 0.045, 0.08, frame, 56);
        } else if (rails && q.row > 0 && !under) {
          for (const y of [0.18, 0.36, 0.54]) f.box(low, q.u0 + 0.02, q.u1 - 0.02, q.y0 + y, q.y0 + y + 0.028, 0.1, 0.13, frame, 56);
          for (const u of [q.u0 + 0.02, q.u1 - 0.05]) f.box(low, u, u + 0.03, q.y0 + 0.02, q.y0 + 0.58, 0.02, 0.13, frame, 43);
        }
      }
      // ---- the room's condenser: on the ground with its duct up the wall, or hung under the window
      if (q.row === 0 || !d.chance(cooled)) continue;
      if (hung || w.gap < 3 || shop) {
        if (q.row > 11 || q.y0 - floorOf(l, q.row) < 0.72 || (shop && q.row === 1)) continue;
        const u = q.u0 + 0.45 + d.next() * Math.max(0, q.u1 - q.u0 - 0.9), y = q.y0 - 0.74;
        condenser(low, f, u, y, 0.08, true), f.box(low, u - 0.4, u + 0.4, y - 0.03, y, 0, 0.36, GREY, 43), f.box(low, u + 0.41, u + 0.47, y + 0.2, q.y0 + 0.35, 0, 0.06, IVORY, 11);
        continue;
      }
      const stand = groundUnit(list, q, f, boxed ? 0.52 : 0.17);
      if (!stand) continue;
      const { pipe: u, at } = stand, y = floor(at, 0.3);
      if (!free(Math.min(u, at) - 0.33, Math.max(u, at) + 0.33) || q.y1 - y < 2) continue;
      busy.push([Math.min(u - 0.12, at - 0.43), Math.max(u + 0.12, at + 0.43)]);
      f.box(low, u - 0.036, u + 0.036, y + 0.35, q.y1 - 0.12, 0, 0.065, IVORY), f.box(low, u - 0.06, u + 0.06, q.y1 - 0.14, q.y1 - 0.02, 0, 0.09, IVORY);
      condenser(low, f, at, y, 0.1);
    }
    if (plan) {
      // the meters by the corner (their pipe goes up the wall, not over a window), a hood over a fan's mouth
      if (d.chance(0.5) && free(f.L - 0.6, f.L - 0.25) && !list.some((q) => q.u1 > f.L - 0.6)) f.box(low, f.L - 0.55, f.L - 0.31, 1.55, 1.85, 0, 0.13, GREY), low.tube(f.x(f.L - 0.43, 0.05), f.z(f.L - 0.43, 0.05), f.zero + 1.85, f.zero + H - 0.3, 0.018, 0.018, 5, GREY, false);
      if (d.chance(0.6)) f.box(low, 0.42, 0.62, l.ground - 0.42, l.ground - 0.2, 0, 0.12, STEEL, 63);
      if (i === plan.wall) entrance(out, l, f, plan, d, floor, (u, room = 0.09) => list.some((q) => q.row === 0 && q.u0 < u + room && q.u1 > u - room));
      else if (w.gap >= 3 && d.chance(0.3)) {
        // the water heater on its flank
        const u = f.L * d.range(0.3, 0.7), y = floor(u, 0.3) + 0.9;
        if (free(u - 0.3, u + 0.3) && !list.some((q) => q.row === 0 && q.u0 < u + 0.3 && q.u1 > u - 0.3)) f.box(low, u - 0.18, u + 0.18, y, y + 0.62, 0.02, 0.24, IVORY), f.box(low, u - 0.05, u + 0.05, y + 0.48, y + 0.55, 0.24, 0.27, DARK), f.box(low, u - 0.1, u - 0.07, y - 0.7, y, 0.05, 0.08, GREY, 11), f.box(low, u + 0.05, u + 0.08, y - 0.7, y, 0.05, 0.08, GREY, 11);
      }
    } else flank(out, b, l, f, w, face, d, shop, H, i === stairs, floor);
    for (const { u } of laneStands(b, l, f, w, shop, plan?.wall === i ? plan.u : null)) out.spots?.keep(f, u - 0.42, u + 0.42, 0.5);
    for (const [p, q] of busy) out.spots?.keep(f, p, q, 0.5);
  }
}

/** the way in: door, step, lamp and eaves; what stands before it; the yard with its wall and gate */
function entrance(out: HomeOut, l: Look, f: Plane, plan: Plan, d: Dice, floor: (u: number, o: number) => number, glazed: (u: number, room?: number) => boolean) {
  const { low, solids, glows } = out, u = plan.u, g = floor(u, 0.6), y = Math.max(0, g) + (d.chance(0.5) ? 0.17 : 0.32), D = plan.yard, tall = 2.08, frame = d.pick([ALU, BRONZE, BLACK]);
  out.spots?.keep(f, u - 0.8, u + 0.8, D ? D + 1 : 1.5);
  if (y + tall + 0.3 > l.ground + 0.25) return;
  const door = paint(d.pick(DOORS), STUFF.paint), reach = D ? Math.min(0.95, D - 0.1) : 0.8;
  f.box(solids, u - 0.51, u + 0.51, y, y + tall + 0.07, 0, 0.05, frame), f.box(low, u - 0.43, u + 0.43, y + 0.02, y + tall, 0.05, 0.075, door);
  // a slit of the hall's light in the leaf, its handle, the letter box and the bell beside it
  const q = d.chance(0.5) ? 0.24 : -0.24;
  f.box(low, u + q - 0.035, u + q + 0.035, y + 0.5, y + 1.8, 0.075, 0.08, [0.32, 0.2, 0.1, STUFF.lamp], 8), f.box(low, u - q * 1.4 - 0.015, u - q * 1.4 + 0.015, y + 0.8, y + 1.25, 0.075, 0.13, STEEL);
  // (on the wall, not on a pane)
  const ring = [0.65, -0.65, 0.95, -0.95].find((o) => !glazed(u + o));
  if (ring) f.box(low, u + ring - 0.05, u + ring + 0.05, y + 1.25, y + 1.4, 0, 0.03, WHITE);
  if (reach > 0.3) f.box(solids, u - 0.72, u + 0.72, g - 0.25, y, 0, reach, CONCRETE);
  if (reach > 0.45) f.box(solids, u - 0.8, u + 0.8, y + tall + 0.2, y + tall + 0.28, 0, Math.min(0.85, reach + 0.05), d.chance(0.5) ? frame : paint(l.colour, STUFF.plaster, 0.9), 63);
  const side = plan.u < f.L / 2 ? 0.66 : -0.66;
  // the lamp beside the door, clear of a window's shutter case; with a window on both sides a flat one under the eaves
  const lamp = d.chance(0.8) ? WARM : COOL, by = [side, -side].find((o) => u + o > 0.1 && u + o < f.L - 0.1 && !glazed(u + o, 0.14));
  if (by) f.box(low, u + by - 0.05, u + by + 0.05, y + 1.72, y + 1.95, 0, 0.11, lamp);
  else f.box(low, u - 0.09, u + 0.09, y + tall + 0.12, y + tall + 0.18, 0.04, 0.2, lamp);
  const shine: [number, number, number] = lamp === WARM ? [1, 0.72, 0.42] : [0.93, 0.98, 1], at = by ? u + by : u;
  glow(glows, f, at, 0.15, y + 1.85, 0.1, shine, 0.28), wash(glows, f, at, by ? y + 1.85 : y + tall + 0.15, by ? 0 : 0.1, shine, 0.28);
  // ---- between the house and the street
  if (D < 0.7) {
    // nothing but pots along the wall
    if (D > 0.3 || !D) for (let k = 0, n = d.chance(0.5) ? 2 + d.int(4) : 0, a = u + (side > 0 ? 1.2 : -1.2); k < n; k++, a += side > 0 ? 0.42 : -0.42) if (a > 0.2 && a < f.L - 0.2) potted(out, f, a, 0.24, floor, d);
    return;
  }
  yard(out, l, f, plan, d, floor);
}

/** the front yard: a wall of blocks, a fence on its foot, a rendered wall or a hedge along the street, the gate, room for a car */
function yard(out: HomeOut, l: Look, f: Plane, plan: Plan, d: Dice, floor: (u: number, o: number) => number) {
  const { low, solids, stops } = out, D = plan.yard, u = plan.u, L = f.L, o = D - 0.13, kind = d.next();
  const pots = (n: number, from: number, to: number, at: number) => {
    for (let k = 0; k < n; k++) {
      const a = d.range(from, to);
      potted(out, f, a, at, floor, d);
    }
  };
  if (plan.open) out.spots?.yards.set(f, { f, deep: D, car: null, open: true });
  if (plan.open) return pots(2 + d.int(4), 0.3, L - 0.3, Math.min(0.35, D - 0.2));
  const car = D >= 2.3 && L > 6 && d.chance(0.6), left = u < L / 2, a0 = car && !left ? 3 : 0, a1 = car && left ? L - 3 : L, gate = 0.62;
  if (out.spots) out.spots.yards.set(f, { f, deep: D, car: car ? (left ? [a1, L] : [0, a0]) : null, open: false }), car && out.spots.keep(f, left ? a1 : 0, left ? L : a0, D + 6, D - 0.3);
  const wall = (d.chance(0.5) ? paint(d.pick(['#a7a59d', '#9a948a', '#b8b2a5']), STUFF.block) : paint(d.chance(0.5) ? l.colour : '#cfc9bc', STUFF.plaster)), cope = paint('#96938b', STUFF.concrete), leaf = d.pick(LEAF), high = kind < 0.4 ? 1.4 : kind < 0.75 ? 0.62 : 1.25;
  const stretch = (p: number, q: number, along: boolean, at: number) => {
    // (level pieces of up to 2 m, each on its own ground)
    const n = Math.max(1, Math.ceil((q - p) / 2));
    for (let k = 0; k < n; k++) {
      const s = p + ((q - p) * k) / n, e = p + ((q - p) * (k + 1)) / n, ys = along ? floor(s, o) : floor(at, s), ye = along ? floor(e, o) : floor(at, e), lo = Math.min(ys, ye) - 0.25, hi = Math.max(ys, ye);
      const put = (t: Solids, y0: number, y1: number, w: number, c: Paint, on = 0) => (along ? f.box(t, s - on, e + on, y0, y1, o - w / 2, o + w / 2, c) : f.box(t, at - w / 2, at + w / 2, y0, y1, s - on, e + on, c));
      if (kind >= 0.75) {
        const top = hi + high * d.range(0.93, 1.06);
        put(solids, lo, top, 0.5, leaf), put(low, lo, top + 0.035, 0.57, outer(leaf), 0.035);
      }
      else {
        put(solids, lo, hi + high, 0.12, wall), put(solids, hi + high, hi + high + 0.05, 0.16, cope);
        if (kind >= 0.4 && along) rail(low, f, s, e, hi + high + 0.05, o, 0.72, d.chance(0.5) ? BRONZE : STEEL, null);
      }
      if (along) stops.push(f.x(e, o), f.z(e, o), f.x(s, o), f.z(s, o), f.zero + lo, f.zero + hi + high);
      else stops.push(f.x(at, s), f.z(at, s), f.x(at, e), f.z(at, e), f.zero + lo, f.zero + hi + high);
    }
  };
  if (u - gate - a0 > 0.4) stretch(a0, u - gate - 0.28, true, 0);
  if (a1 - u - gate > 0.4) stretch(u + gate + 0.28, a1, true, 0);
  if (D > 1.2) {
    if (a0 === 0) stretch(0.05, o - 0.1, false, 0.08);
    if (a1 === L) stretch(0.05, o - 0.1, false, L - 0.08);
  }
  if (kind < 0.75) {
    // what the neighbours have put up along it: a board before a high wall, plates on it (dice of their own: nothing else moves)
    const e = new Dice(l.seed * 53 + Math.round(L * 100) + 19), [p, q] = u - gate - a0 > a1 - u - gate ? [a0, u - gate - 0.3] : [u + gate + 0.3, a1], board = q - p > 2.3 && e.chance(0.12), at = board ? e.range(p + 1, q - 1) : e.range(p + 0.4, q - 0.4), g = floor(at, o + 0.12);
    if (board) noticeBoard(out, f, at, g, o + 0.09, e), out.spots?.keep(f, at - 1, at + 1, o + 0.45, o);
    else if (q - p > 1.2 && e.chance(0.45)) wallPlate(out, f, at, g, o + (kind < 0.4 ? 0.06 : 0.02), e, kind < 0.4 ? 0.95 : 0.85);
  }
  // ---- the gate between its posts, the letter box and the bell in one of them
  const y = floor(u, o), post = paint(d.pick(['#8a7f72', '#d3cdc0', '#5c5650', '#b7a48c']), STUFF.tile);
  for (const q of [u - gate - 0.14, u + gate + 0.14]) f.box(solids, q - 0.15, q + 0.15, y - 0.25, y + 1.42, o - 0.15, o + 0.15, post), f.box(solids, q - 0.17, q + 0.17, y + 1.42, y + 1.48, o - 0.17, o + 0.17, cope);
  const q = u + gate + 0.14;
  f.box(low, q - 0.11, q + 0.11, y + 1.18, y + 1.27, o + 0.15, o + 0.165, WHITE, 11), f.box(low, q - 0.12, q + 0.12, y + 0.86, y + 0.98, o + 0.15, o + 0.17, STEEL, 11), f.box(low, q - 0.04, q + 0.04, y + 1.02, y + 1.13, o + 0.15, o + 0.17, DARK, 11);
  if (d.chance(0.35)) f.box(low, q - 0.07, q + 0.07, y + 1.48, y + 1.66, o - 0.07, o + 0.07, WARM), glow(out.glows, f, q, 0.12, y + 1.55, o, [1, 0.74, 0.46], 0.22);
  if (d.chance(0.75)) rail(low, f, u - gate, u + gate, y + 0.04, o, 1.08, d.chance(0.6) ? BRONZE : STEEL, null), stops.push(f.x(u + gate, o), f.z(u + gate, o), f.x(u - gate, o), f.z(u - gate, o), f.zero + y - 0.2, f.zero + y + 1.2);
  if (D > 1) for (let k = 0, n = 1 + d.int(3); k < n; k++) {
    // what grows behind it
    const a = d.range(a0 + 0.5, a1 - 0.5);
    if (Math.abs(a - u) > 1.1) bush(low, f.x(a, o - 0.45), f.zero + floor(a, o - 0.45) - 0.1, f.z(a, o - 0.45), d.range(0.3, 0.55), d.range(0.8, 2.1), d.pick(LEAF));
  }
  if (car) pots(d.int(3), left ? L - 2.8 : 0.3, left ? L - 0.4 : 2.6, 0.3);
}

/** a balcony before the upper rooms of a house */
function balconyOf(out: HomeOut, l: Look, f: Plane, face: Face, d: Dice) {
  const bw = f.L / face.bays, n = Math.max(1, Math.round(face.bays * d.range(0.5, 1))), a = d.int(face.bays - n + 1), u0 = Math.max(0.05, a * bw + 0.12), u1 = Math.min(f.L - 0.05, (a + n) * bw - 0.12), deep = d.range(0.85, 1.15), y = l.ground - 0.05, solid = d.chance(0.6);
  const c = solid ? paint(d.chance(0.6) ? l.colour : '#ded9cd', STUFF.siding) : null, m = d.pick([BRONZE, ALU, WHITE]);
  f.box(out.solids, u0, u1, y - 0.17, y, 0, deep, c ?? CONCRETE, 59 | 32);
  if (c) {
    f.box(out.solids, u0, u1, y, y + 1, deep - 0.09, deep, c), f.box(out.solids, u0, u0 + 0.09, y, y + 1, 0, deep - 0.09, c), f.box(out.solids, u1 - 0.09, u1, y, y + 1, 0, deep - 0.09, c);
    f.box(out.solids, u0 - 0.02, u1 + 0.02, y + 1, y + 1.05, deep - 0.12, deep + 0.02, m, 63);
    // (its back wall, seen from above)
    f.box(out.solids, u0 + 0.09, u1 - 0.09, y, y + 1, deep - 0.1, deep - 0.09, c, 4);
  } else {
    rail(out.low, f, u0, u1, y, deep - 0.04, 1.08, m, null);
    for (const u of [u0 + 0.03, u1 - 0.03]) f.box(out.solids, u - 0.02, u + 0.02, y + 1.03, y + 1.08, 0, deep, m, 63), f.box(out.solids, u - 0.015, u + 0.015, y + 0.1, y + 1.03, 0, deep - 0.06, GLASS, 63);
  }
  // the pole for the washing
  for (const u of [u0 + 0.5, u1 - 0.5]) f.box(out.low, u - 0.015, u + 0.015, y + 1.62, y + 1.66, 0, deep - 0.25, STEEL, 63);
  bar(out.low, f.p(u0 + 0.3, y + 1.68, deep - 0.3), f.p(u1 - 0.3, y + 1.68, deep - 0.3), 0.016, 0.016, 5, STEEL);
}

/** an apartment house: its doors along a gallery on every floor, a lamp by each, the stairs of steel at one end */
function galleryOf(out: HomeOut, l: Look, f: Plane, plan: Plan, d: Dice, floor: (u: number, o: number) => number, H: number) {
  const { low, solids, glows } = out, room = plan.yard ? plan.yard : 3, deep = Math.min(1.15, room - 0.3), units = Math.max(2, Math.round(f.L / 4.2)), step = f.L / units, end = d.chance(0.5), run = 3.7, steel = d.pick([paint('#6b4a3a', STUFF.paint), GREY, paint('#3f5a4d', STUFF.paint), IVORY]), door = paint(d.pick(DOORS), STUFF.paint);
  for (let k = 0; k < units; k++) out.spots?.keep(f, (k + 0.5) * step - 0.6, (k + 0.5) * step + 0.6, deep + 0.9);
  const out1 = room > deep + 1.1, from = out1 ? 0 : end ? 0 : run, to = out1 ? f.L : end ? f.L - run : f.L;
  for (let row = 0; row < l.storeys; row++) {
    const y = floorOf(l, row) + (row ? 0 : Math.max(0.12, floor(f.L / 2, 0.5) + 0.12));
    if (row) {
      f.box(solids, from, to, y - 0.16, y, 0, deep, paint('#b7b3aa', STUFF.concrete), 59 | 32), rail(low, f, from, to, y, deep - 0.04, 1.1, steel, null);
      for (let k = 0; k <= units; k++) if (k * step >= from - 0.1 && k * step <= to + 0.1) f.box(solids, Math.max(0.04, Math.min(f.L - 0.04, k * step)) - 0.04, Math.max(0.04, Math.min(f.L - 0.04, k * step)) + 0.04, floor(k * step, deep), y - 0.16, deep - 0.1, deep - 0.02, steel);
    }
    for (let k = 0; k < units; k++) {
      const u = (k + 0.5) * step;
      if (u < from + 0.4 || u > to - 0.4) continue;
      f.box(solids, u - 0.47, u + 0.47, y, y + 2.02, 0, 0.05, STEEL), f.box(low, u - 0.41, u + 0.41, y + 0.02, y + 1.97, 0.05, 0.07, door), f.box(low, u + 0.28, u + 0.31, y + 0.9, y + 1.1, 0.07, 0.12, ALU);
      f.box(low, u + 0.62, u + 0.9, y + 1.3, y + 1.8, 0, 0.12, GREY), f.box(low, u - 0.85, u - 0.57, y + 0.95, y + 1.2, 0, 0.1, STEEL);
      // the tube by the door: a row of them says „apartments“ from far off
      f.box(low, u + 0.5, u + 0.62, y + 2.02, y + 2.12, 0.02, 0.14, COOL), glow(glows, f, u, 0.3, y + 2, 0.15, [0.93, 0.98, 1], 0.32), wash(glows, f, u + 0.56, y + 2.07, 0, [0.93, 0.98, 1], 0.32);
    }
  }
  // eaves over the top floor
  f.box(solids, from, to, Math.min(H - 0.12, floorOf(l, l.storeys - 1) + 2.45), Math.min(H - 0.05, floorOf(l, l.storeys - 1) + 2.52), 0, deep + 0.15, steel, 63);
  if (l.storeys < 2) return;
  const o0 = out1 ? deep + 0.08 : 0.12, o1 = o0 + 0.9, a = end ? f.L - 0.15 : 0.15, e = end ? a - run + 0.2 : a + run - 0.2, g = floor(a, o1);
  for (let row = 1; row < l.storeys; row++) {
    const y0 = row === 1 ? g : floorOf(l, row - 1), y1 = floorOf(l, row);
    flight(low, f, a, y0, e, y1, o0, o1, steel);
    if (out1) f.box(low, Math.min(e, e + (end ? -0.9 : 0.9)), Math.max(e, e + (end ? -0.9 : 0.9)), y1 - 0.05, y1, deep, o1, steel, 63);
  }
  out.spots?.keep(f, Math.min(a, e) - 0.9, Math.max(a, e) + 0.9, o1 + 0.1, o0 - 0.1);
  out.stops.push(f.x(Math.max(a, e), o1), f.z(Math.max(a, e), o1), f.x(Math.min(a, e), o1), f.z(Math.min(a, e), o1), f.zero + g - 0.2, f.zero + g + 2.2);
}

/**
 * A room's unit that stands on the ground beside or under its window `q`: where its pipes go up the wall (m along it) and
 * where it stands itself; past the windows of the storeys under it, never across one, and not before a pane that reaches
 * down to it. `out`: how far beside the window's right side the pipes may begin (the case of night shutters). Null: nowhere.
 */
export function groundUnit(list: readonly Window[], q: Window, f: Plane, out = 0.17): { pipe: number; at: number } | null {
  for (const [pipe, ways] of [[q.u1 + out, [-1, 1]], [q.u0 - 0.17, [1, -1]]] as const) {
    if (pipe < 0.12 || pipe > f.L - 0.12 || list.some((p) => p.row <= q.row && p !== q && p.u0 < pipe + 0.09 && p.u1 > pipe - 0.09)) continue;
    for (const s of ways) {
      const at = pipe + s * 0.42;
      if (at > 0.47 && at < f.L - 0.47 && !list.some((p) => p.row === 0 && p.y0 < 0.72 && p.u0 < at + 0.42 && p.u1 > at - 0.42)) return { pipe, at };
    }
  }
  return null;
}

/** where along a side a shop's big units may stand on the ground (m): kept free of loose things at every quality, though only `relieve` stands them there */
export function groundUnits(b: Building, l: Look, f: Plane, w: Wall, shop: boolean): number[] {
  const e = new Dice(l.seed * 331 + Math.round(f.L * 100) + 5);
  if (shop || b.use === USE.flats || b.use === USE.house || w.gap < 3 || l.life <= 0.35 || !e.chance(0.5)) return [];
  const u = f.L * e.range(0.15, 0.6);
  return Array.from({ length: 1 + e.int(3) }, (_, k) => u + k * 1.12);
}

/** is it a lane's wall: something stands within 6 m before it, and no street wider than that runs there */
export const narrow = (w: Wall) => w.gap <= 4 && w.street <= 2;
export interface LaneStand {
  kind: 'hose' | 'broom' | 'bottles';
  u: number;
}
/** What stands on the ground at a lane's wall (`relief/lane.ts` shows it at the best quality): kept free of loose things at every quality. `door`: the way in, along the wall (m). */
export function laneStands(b: Building, l: Look, f: Plane, w: Wall, shop: boolean, door: number | null): LaneStand[] {
  if (shop || !narrow(w) || w.gap < 3 || f.L < 2.6) return [];
  const e = new Dice(l.seed * 613 + Math.round(f.L * 100) + 17), out: LaneStand[] = [], at = (kind: LaneStand['kind'], u: number, half: number) => {
    if (u > half + 0.08 && u < f.L - half - 0.08 && (door === null || Math.abs(u - door) > half + 0.6) && out.every((q) => Math.abs(q.u - u) > half + 0.5)) out.push({ kind, u });
  };
  const by = (from: number, to: number) => (door === null ? f.L * e.range(0.08, 0.92) : door + (e.chance(0.5) ? 1 : -1) * e.range(from, to));
  if (e.chance(0.5)) at('hose', by(1, 2.4), 0.36);
  if (e.chance(0.4)) at('broom', by(0.95, 1.7), 0.32);
  if (w.gap >= 4 && e.chance(b.use === USE.house || b.use === USE.flats ? 0.12 : l.life > 0.55 ? 0.5 : 0.2)) at('bottles', f.L * e.range(0.1, 0.9), 0.48);
  return out;
}

/** the sides of a taller block: pipes, the kitchens' ducts, the fire stairs */
function flank(out: HomeOut, b: Building, l: Look, f: Plane, w: Wall, face: Face, d: Dice, shop: boolean, H: number, stairs: boolean, floor: (u: number, o: number) => number) {
  const { low, solids } = out, bw = f.L / face.bays, [m] = FRONTS[face.front];
  for (const u of groundUnits(b, l, f, w, shop)) out.spots?.keep(f, u - 0.6, u + 0.6, 0.7);
  if (shop || w.street > 1) return;
  const wall = paint(l.colour, STUFF.plaster, 0.85);
  // (between two windows, never across one)
  const piped = new Set<number>();
  if (f.L > 4 && m[0] + m[1] > 0.28 && face.front !== FRONT.gallery) for (let k = 0, n = d.int(4); k < n; k++) {
    const bay = d.int(face.bays), u = bay * bw + (m[0] - m[1]) / 2 + d.range(-0.04, 0.04);
    if (u < 0.25 || piped.has(bay)) continue;
    piped.add(bay);
    low.tube(f.x(u, 0.08), f.z(u, 0.08), f.zero + floor(u, 0.1) - 0.1, f.zero + H, 0.055, 0.055, 6, k ? GREY : wall, false);
  }
  if (l.life > 0.6 && (b.use === USE.shop || b.use === USE.mixed) && f.L > 3 && face.front !== FRONT.gallery && d.chance(0.4)) {
    // what the kitchens blow out: up the wall in a sheet-iron duct
    // (over the heads of those who pass, however high the ground lies there)
    const u = d.range(1, f.L - 1), s = d.range(0.35, 0.55), y = Math.max(2.4, floor(u, 0.4) + 2.6);
    f.box(solids, u - s / 2, u + s / 2, y, H + 0.9, 0.05, 0.05 + s, STEEL), f.box(solids, u - s / 2 - 0.08, u + s / 2 + 0.08, H + 0.9, H + 1.15, 0.05, 0.6 + s, STEEL, 63), f.box(solids, u - s / 2, u + s / 2, y, y + s, 0, 0.05, STEEL);
  }
  if (stairs) {
    // stairs for a fire: two half flights to a storey, open to the air
    const { low, solids } = out.escape ?? out;
    const c = d.pick([GREY, IVORY, paint('#5d6f66', STUFF.paint), paint('#7a4a38', STUFF.paint)]), end = d.chance(0.5), a = stairsFrom(l, f, face, H, end), e = a + 2.5, g = floor(a, 1);
    const rows = storeysUnder(l, H);
    for (let row = 1; row < rows; row++) {
      const y0 = row === 1 ? g : floorOf(l, row - 1), y1 = floorOf(l, row), m = (y0 + y1) / 2;
      flight(low, f, a, y0, e, m, 1.12, 2, c), flight(low, f, e, m, a, y1, 0.12, 1, c);
      f.box(low, e, e + 0.95, m - 0.05, m, 0.1, 2.02, c, 63), f.box(low, a - 0.35, a, y1 - 0.05, y1, 0.1, 2.02, c, 63);
      out.escape?.landing?.(f, a, y1);
      for (const h of [0.55, 1.05]) bar(low, f.p(e + 0.93, m + h, 0.12), f.p(e + 0.93, m + h, 2), 0.02, 0.02, 4, c);
    }
    for (const u of [a - 0.33, e + 0.93]) for (const o of [0.12, 2]) f.box(solids, u - 0.05, u + 0.05, g - 0.1, floorOf(l, rows - 1) + 1.1, o - 0.05, o + 0.05, c);
    out.spots?.keep(f, a - 1.2, e + 1, 2.2);
    out.stops.push(f.x(e + 0.95, 2.02), f.z(e + 0.95, 2.02), f.x(a - 0.35, 2.02), f.z(a - 0.35, 2.02), f.zero + g - 0.2, f.zero + g + 2.2);
  }
}

/** the corner a drinks machine may stand at: on the lot, its back to the wall, clear of doors */
export function machineAt(b: Building, l: Look, planes: Plane[], shops: boolean[], plan: Plan | null, land: Land): { f: Plane; u: number; y: number } | null {
  const d = new Dice(l.seed * 31 + 5);
  if (!d.chance(0.16) || b.build === 3) return null;
  for (const [i, f] of planes.entries()) {
    const w = b.walls[i];
    if (!w.street || w.set > 1 || w.gap < 3 || shops[i] || f.L < 3) continue;
    const u = d.chance(0.5) ? 0.75 : f.L - 0.75;
    if (plan && plan.wall === i && (!plan.open || Math.abs(plan.u - u) < 1.5)) continue;
    if ([[-0.5, 0.75], [0.5, 0.75], [0, 0.4]].some(([a, o]) => !isLot(land.kind(f.x(u + a, o), f.z(u + a, o))))) continue;
    const y = land.y(f.x(u, 0.4), f.z(u, 0.4)) - f.zero;
    if (Math.abs(y) < 0.7) return { f, u, y };
  }
  return null;
}
