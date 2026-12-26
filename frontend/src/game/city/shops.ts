// The ground floors along the streets and what hangs on the fronts: glass set back between pillars, the sign box over
// it, shutters, awnings, lanterns, the way up to the other floors with its tenants' plates, projecting signs, boards on
// roofs. Built near the player only. What of it is lit also says so to the light on the street (`glows`). DOM-free.
import { USE, type Building, type Wall } from './format';
import { FRONT, HAS } from './fronts';
import { machine } from './furniture';
import { crown, frontBoards, glassStrip, roofBoard } from './bigBoards';
import { PANE, frontRoom, glaze, type Drape } from './glazing';
import type { Board, Face, Look, Walls } from './houses';
import { Dice, STUFF, hash, linear, paint, type Paint, type Solids, type V3 } from './mesh';
import { dressing, passage, pasted } from './papers';
import { coatOf, lightOf, outOf } from './rooms/fronts';
import { bar } from './shapes';
import { BLADES, CASE, HALL, MAKE, SHOP, SQUARE, TENANTS, UPSTAIRS, burns, fascia, signCell, signUv, type Region } from './signs';
import type { Spots } from './things/spots';
import stands from './things/stands.json';

export interface FrontOut {
  walls: Walls;
  solids: Solids;
  /** what matters close by only; its lamps shine */
  low: Solids;
  /** GLOW numbers per source of light on the street */
  glows: number[];
  /** what hangs where already (region and cell → x, z …): the same shop does not stand twice in one view */
  names: Map<string, number[]>;
  /** where loose things may stand before it (`things/`): there the lit stands are among them */
  spots?: Spots;
  /** what lies flat on the paving (a door's mat) */
  drape?: Drape;
}
/** the first of a few draws that does not hang within `r` m of here yet */
function fresh(out: FrontOut, region: Region | 'over' | 'stand', f: Plane, u: number, r: number, draw: () => number): number {
  const x = f.x(u), z = f.z(u);
  let best = 0, far = -1;
  for (let k = 0; k < 9; k++) {
    const i = draw(), at = out.names.get(region + i);
    let d = 1e12;
    if (at) for (let j = 0; j < at.length; j += 2) {
      const a = at[j] - x, b = at[j + 1] - z, e = a * a + b * b;
      if (e < d) d = e;
    }
    if (d > far) (best = i), (far = d);
    if (far > r * r) break;
  }
  const key = region + best, at = out.names.get(key);
  at ? at.push(x, z) : out.names.set(key, [x, z]);
  return best;
}
/** m: how far apart two shops of a kind stand at least (nobody opens a chemist's beside a chemist's; bars and noodle shops seek each other's company), and who moves in where one would be too many */
const APART: Record<number, number> = { [SHOP.store]: 130, [SHOP.drugs]: 130, [SHOP.bank]: 160, [SHOP.parlour]: 120, [SHOP.arcade]: 110, [SHOP.electronics]: 90, [SHOP.books]: 90, [SHOP.flowers]: 90, [SHOP.bakery]: 70, [SHOP.salon]: 45, [SHOP.cafe]: 45, [SHOP.clothes]: 28, [SHOP.ramen]: 32, [SHOP.izakaya]: 18 };
const INSTEAD = [SHOP.izakaya, SHOP.cafe, SHOP.clothes, SHOP.ramen, SHOP.salon, SHOP.bakery, SHOP.books, SHOP.clothes, SHOP.electronics, SHOP.flowers];
/** `cell` (2 × kind + which of two), or another kind where one of its kind stands too near */
export function apart(names: FrontOut['names'], x: number, z: number, cell: number, seed: number): number {
  let best = cell, far = -1;
  for (let k = 0; k < 9 && far < 1; k++) {
    const c = k ? 2 * INSTEAD[Math.floor(hash(seed, 40 + k) * INSTEAD.length)] + (cell & 1) : cell, at = names.get(`kind${c >> 1}`), least = APART[c >> 1] ?? 0;
    let d = 1e9;
    if (at) for (let j = 0; j < at.length; j += 2) d = Math.min(d, Math.hypot(at[j] - x, at[j + 1] - z));
    if (d / Math.max(least, 1e-6) > far) (best = c), (far = d / Math.max(least, 1e-6));
  }
  const key = `kind${best >> 1}`, at = names.get(key);
  at ? at.push(x, z) : names.set(key, [x, z]);
  return best;
}
/** the number a room behind glass is laid out by (its paint, which lamps are on: `rooms/fronts.ts`): `seed`, or one of seven others where a room of that look is near already */
export function roomOf(names: FrontOut['names'], x: number, z: number, cell: number, seed: number): number {
  let best = seed, far = -1;
  for (let k = 0; k < 8 && far < 60; k++) {
    const n = (seed + 512 * k) % 4096, at = names.get(`room${cell}/${coatOf(n, cell)}/${outOf(n, cell)}`);
    let d = 1e9;
    if (at) for (let j = 0; j < at.length; j += 2) d = Math.min(d, Math.hypot(at[j] - x, at[j + 1] - z));
    if (d > far) (best = n), (far = d);
  }
  const key = `room${cell}/${coatOf(best, cell)}/${outOf(best, cell)}`, at = names.get(key);
  at ? at.push(x, z) : names.set(key, [x, z]);
  return best;
}
/** `n` tenants of a house of so many floors, none twice, the lowest first: plates of N */
function tenants(out: FrontOut, f: Plane, u: number, d: Dice, n: number, storeys: number, life: number): number[] {
  const top = Math.min(9, storeys), list: number[] = [];
  for (let k = 0; k < n; k++) {
    const pool = TENANTS[d.chance(life > 0.55 ? 0.8 : 0.12 + life * 0.4) ? 'night' : 'day'][top], i = fresh(out, 'N', f, u, 60, () => d.pick(pool));
    if (!list.includes(i)) list.push(i);
  }
  return list.sort((a, b) => signCell('N', a).floor! - signCell('N', b).floor!);
}
/**
 * x, z (m from the tile's corner), the way it faces (x, z), its half width, its middle's height over the street, r, g, b ×
 * area; then as what is drawn there (`transport.ts`): its middle's height over the sea, half its height (0: nothing of its
 * own), r, g, b as by night, what it is (`BURNS`)
 */
export const GLOW = 15;
/** how brightly a sign is drawn by night, beside its picture (`FACADE.sign`); and what comes out of a shop beside its `glow` (its lamps hang over the glass: the pavement sees them, the street does not) */
const SIGN = 2.2, INSIDE = 1.5;

/** a wall as one stands before it: u from its left end, y over the building's zero, `o` out of the wall towards the street */
export class Plane {
  readonly rx: number;
  readonly rz: number;
  readonly nx: number;
  readonly nz: number;
  constructor(readonly ax: number, readonly az: number, readonly bx: number, readonly bz: number, readonly zero: number, readonly L: number) {
    (this.rx = (ax - bx) / L), (this.rz = (az - bz) / L), (this.nx = -this.rz), (this.nz = this.rx);
  }
  x(u: number, o = 0) {
    return this.bx + this.rx * u + this.nx * o;
  }
  z(u: number, o = 0) {
    return this.bz + this.rz * u + this.nz * o;
  }
  p(u: number, y: number, o: number): V3 {
    return [this.x(u, o), this.zero + y, this.z(u, o)];
  }
  /** an upright box on the wall; `faces` as in `Solids.box` (4 = its back) */
  box(s: Solids, u0: number, u1: number, y0: number, y1: number, o0: number, o1: number, c: Paint, faces = 59) {
    const u = (u0 + u1) / 2, o = (o0 + o1) / 2;
    s.box(this.x(u, o), this.z(u, o), this.zero + y0, this.zero + y1, u1 - u0, o1 - o0, this.rx, this.rz, c, faces);
  }
  /** a cell of the signs' pictures, facing the street */
  board(w: Walls, r: Region, i: number, u0: number, u1: number, y0: number, y1: number, o: number, lit = signCell(r, i).lit, s: Board = {}) {
    const [a, b, c, d] = signUv(r, i), i0 = 0.0012;
    w.board(this.p(u0, y0, o), this.p(u1, y0, o), this.p(u1, y1, o), this.p(u0, y1, o), [a + i0, b + i0, c - i0, d - i0], lit, { make: signCell(r, i).make, ...s });
  }
}
/** what a sign's case is painted with, by `CASE` */
export const CASES: Paint[] = [paint('#a4a8aa', STUFF.metal), paint('#d6d4cc', STUFF.paint), paint('#242628', STUFF.paint), paint('#54453a', STUFF.paint)];
/** a sign's own number, its case, how weathered it is and how strongly it burns: drawn once for the whole of it */
function sort(d: Dice, dark: boolean, wear = 1): { s: Board; case: Paint; burn: number } {
  const box = dark ? d.pick([CASE.dark, CASE.dark, CASE.bronze, CASE.alu]) : d.pick([CASE.alu, CASE.alu, CASE.white, CASE.white, CASE.dark, CASE.bronze]), old = d.next();
  return { s: { seed: d.int(4096), box, wear: Math.min(1, (0.15 + 0.85 * old * old) * wear + 0.05) }, case: CASES[box], burn: burns(d.next(), d.next()) };
}
/** lamps on arms over a painted board: from its upper edge out and down on it, one every 1.3 m */
function armLamps(s: Solids, f: Plane, u0: number, u1: number, y: number, o: number) {
  const n = Math.max(1, Math.round((u1 - u0) / 1.3));
  for (let i = 0; i < n; i++) {
    const u = u0 + ((i + 0.5) * (u1 - u0)) / n;
    bar(s, f.p(u, y - 0.04, o), f.p(u, y + 0.16, o + 0.16), 0.009, 0.009, 3, DARK), bar(s, f.p(u, y + 0.16, o + 0.16), f.p(u, y + 0.13, o + 0.36), 0.009, 0.009, 3, DARK);
    bar(s, f.p(u, y + 0.15, o + 0.42), f.p(u, y + 0.04, o + 0.35), 0.03, 0.062, 6, DARK);
    // (its light, looked at from below: across the shade's mouth, whose axis leans back to the board)
    const q = (a: number, b: number): V3 => f.p(u + a, y + 0.05 - b * 0.54, o + 0.356 + b * 0.84), e = 0.046;
    s.quad(q(-e, -e), q(e, -e), q(e, e), q(-e, e), LENS);
  }
}

/** a cell on both sides of a sign that stands out of the wall at `u`, `e` thick to either side, from `o0` to `o1` out of it */
function blade(w: Walls, f: Plane, r: Region, i: number, u: number, e: number, y0: number, y1: number, o0: number, o1: number, lit: number, s: Board) {
  const [a, b, c, d] = signUv(r, i), uv: [number, number, number, number] = [a + 0.001, b + 0.001, c - 0.001, d - 0.001], q = u - e - 0.004, p = u + e + 0.004, look = { make: signCell(r, i).make, ...s };
  w.board(f.p(q, y0, o0), f.p(q, y0, o1), f.p(q, y1, o1), f.p(q, y1, o0), uv, lit, look), w.board(f.p(p, y0, o1), f.p(p, y0, o0), f.p(p, y1, o0), f.p(p, y1, o1), uv, lit, look);
}
/** a paper lantern (B) hung at `u`, `o` out of the wall, its foot at `y`: `R` its girth's radius, `H` its height; what is written on it, on two sides */
function lantern(out: FrontOut, f: Plane, u: number, y: number, o: number, R: number, H: number, i: number, lit: number, d: Dice) {
  const seed = d.int(4096), turn = d.range(-0.7, 0.7) + (d.chance(0.4) ? 1.3 : 0), [s0, t0, s1, t1] = signUv('B', i), N = R > 0.15 ? 8 : 6, at = (k: number, r: number, h: number): V3 => { const a = turn + (k / N) * 2 * Math.PI; return f.p(u + r * Math.cos(a), y + h * H, o - r * Math.sin(a)); };
  const rings = [[0, 0.62], [0.2, 0.97], [0.8, 0.97], [1, 0.62]] as const;
  for (let j = 0; j < 3; j++) for (let k = 0; k < N; k++) {
    const a = ((k % (N / 2)) / (N / 2)) * (s1 - s0) + s0, b = a + (s1 - s0) / (N / 2), [h0, r0] = rings[j], [h1, r1] = rings[j + 1];
    // (its width tells the shader how far up the lantern this ring begins, its age how high the ring is)
    out.walls.board(at(k, r0 * R, h0), at(k + 1, r0 * R, h0), at(k + 1, r1 * R, h1), at(k, r1 * R, h1), [Math.max(a, s0 + 0.0012), t0 + 0.001 + h0 * (t1 - t0 - 0.002), Math.min(b, s1 - 0.0012), t0 + 0.001 + h1 * (t1 - t0 - 0.002)], lit, { make: MAKE.vinyl, box: CASE.bronze, seed, W: h0, wear: h1 - h0 });
  }
  const x = f.x(u, o), z = f.z(u, o), q = f.zero + y;
  out.low.tube(x, z, q - 0.035, q + 0.012, R * 0.6, R * 0.66, N, DARK, false), out.low.tube(x, z, q + H - 0.012, q + H + 0.035, R * 0.66, R * 0.6, N, DARK, false);
  if (N > 6) out.low.tube(x, z, q + H + 0.03, q + H + 0.2, 0.006, 0.006, 3, DARK, false);
}

const ALU = paint('#8f9496', STUFF.metal), DARK = paint('#26282a', STUFF.paint), WOOD = paint('#4a2f1c', STUFF.wood), STEEL = paint('#5d6264', STUFF.metal), WHITE = paint('#d9d8d2', STUFF.paint), LENS: Paint = [1, 0.97, 0.9, STUFF.lamp];

interface Trade {
  pane: number;
  /** the base under the glass (m) */
  base: number;
  frame: Paint;
  /** what shines through its glass onto the pavement */
  glow: [number, number, number];
  awning?: string[];
}
const TRADES: Record<number, Trade> = {
  [SHOP.store]: { pane: PANE.doors, base: 0.1, frame: ALU, glow: [1.25, 1.25, 1.2] },
  [SHOP.drugs]: { pane: PANE.open, base: 0.08, frame: ALU, glow: [1.4, 1.38, 1.3] },
  [SHOP.ramen]: { pane: PANE.lattice, base: 0.55, frame: WOOD, glow: [0.85, 0.58, 0.32] },
  [SHOP.izakaya]: { pane: PANE.lattice, base: 0.7, frame: WOOD, glow: [0.8, 0.46, 0.2] },
  [SHOP.cafe]: { pane: PANE.lattice, base: 0.45, frame: DARK, glow: [0.65, 0.45, 0.28], awning: ['#5a2f22', '#5a2f22'] },
  [SHOP.clothes]: { pane: PANE.hall, base: 0.1, frame: DARK, glow: [1, 0.86, 0.68] },
  [SHOP.books]: { pane: PANE.doors, base: 0.15, frame: ALU, glow: [1, 0.93, 0.8], awning: ['#1f5a42', '#1f5a42'] },
  [SHOP.salon]: { pane: PANE.hall, base: 0.12, frame: WHITE, glow: [1, 0.92, 0.82] },
  [SHOP.bank]: { pane: PANE.doors, base: 0.12, frame: ALU, glow: [0.95, 1, 1.02] },
  [SHOP.flowers]: { pane: PANE.open, base: 0.1, frame: WHITE, glow: [0.95, 0.88, 0.7], awning: ['#2f6b3a', '#e9e4d4'] },
  [SHOP.bakery]: { pane: PANE.lattice, base: 0.5, frame: WHITE, glow: [0.95, 0.7, 0.42], awning: ['#a3482a', '#efe6d2'] },
  [SHOP.electronics]: { pane: PANE.open, base: 0.08, frame: ALU, glow: [1.3, 1.32, 1.35] },
  [SHOP.arcade]: { pane: PANE.open, base: 0.05, frame: DARK, glow: [0.95, 0.85, 1.3] },
  [SHOP.parlour]: { pane: PANE.doors, base: 0.08, frame: STEEL, glow: [1.7, 1.4, 1.1] },
  [SHOP.reception]: { pane: PANE.hall, base: 0.08, frame: DARK, glow: [0.7, 0.5, 0.3] },
  [SHOP.lobby]: { pane: PANE.hall, base: 0.06, frame: STEEL, glow: [0.5, 0.43, 0.33] },
};
/**
 * The halls behind the glass of houses, by what a house is and how high: the big one with its gates only where thousands go to work. A house has one hall;
 * a front too long for it goes on with others that belong to such a house. Each: how much of a big hall's light comes out of it.
 */
const HALLS: Record<number, number> = { [SHOP.lobby]: 1, [SHOP.reception]: 1, [HALL.entry]: 0.65, [HALL.flats]: 0.5, [HALL.late]: 0.18, [HALL.clinic]: 1.3, [HALL.inn]: 0.75, [HALL.stone]: 0.4, [HALL.stair]: 0.6, [HALL.garden]: 0.45 };
const BIG = [SHOP.lobby, HALL.stone, HALL.late, SHOP.lobby, HALL.garden, HALL.stone], MIDDLING = [HALL.entry, HALL.stone, HALL.late, HALL.entry, HALL.clinic], SMALL = [HALL.entry, HALL.stair, HALL.clinic, HALL.entry, HALL.late];
const GOOD = [HALL.garden, HALL.flats, HALL.stone, HALL.flats], PLAIN = [HALL.flats, HALL.stair, HALL.entry, HALL.flats, HALL.stair], BESIDE = [HALL.stone, HALL.late, HALL.garden];
/** what is behind the narrow way in beside the shops: mostly the stair, else the few steps to a lift */
const WAYS_UP = [HALL.stair, HALL.stair, HALL.entry, HALL.stair, HALL.late, HALL.stair, HALL.flats];
export function hallOf(use: number, storeys: number, seed: number, aside: number): number {
  const r = hash(seed, 91), of = (list: readonly number[], x = r) => list[Math.floor(x * list.length)];
  if (use === USE.hotel) return aside ? of([HALL.inn, HALL.stone, HALL.garden], (r + 0.37 * Math.abs(aside)) % 1) : storeys > 7 && r < 0.6 ? SHOP.reception : HALL.inn;
  const main = use === USE.flats ? of(storeys > 8 ? GOOD : PLAIN) : of(storeys > 10 ? BIG : storeys > 5 ? MIDDLING : SMALL);
  if (!aside) return main;
  const rest = BESIDE.filter((h) => h !== main);
  return rest[(Math.floor(r * 7) + Math.abs(aside)) % rest.length];
}
const NIGHT = [SHOP.izakaya, SHOP.izakaya, SHOP.izakaya, SHOP.ramen, SHOP.ramen, SHOP.reception, SHOP.reception, SHOP.arcade, SHOP.parlour, SHOP.store, SHOP.drugs, SHOP.cafe, SHOP.electronics, SHOP.clothes, SHOP.izakaya];
const DAY = [SHOP.store, SHOP.drugs, SHOP.cafe, SHOP.clothes, SHOP.books, SHOP.salon, SHOP.salon, SHOP.bank, SHOP.flowers, SHOP.bakery, SHOP.ramen, SHOP.izakaya, SHOP.electronics];

/** how high over a house's zero the shops' own signs may reach: where the streets live by night they cover the wall up to the windows' sills */
const overShops = (G: number, life: number) => G + 0.35 + 0.4 * Math.max(0, life - 0.5);

/** a number of `fresh` for a fascia → its kind of shop, which of the four */
const split = (n: number): [number, number] => [n >> 2, n & 3];

/** does this wall get a front to the street? */
export function hasFront(b: Building, l: Look, w: Wall, L: number, face: Face) {
  // (a hall may look on a square: `halls`, houses.ts)
  return b.build !== 3 && ((w.street >= 1 && w.set <= 2) || (face.has & HAS.lobby) !== 0) && w.gap >= 2 && L > 2.2 && (face.has & (HAS.shop | HAS.shutter | HAS.lobby)) !== 0 && l.ground > 2.5;
}

/**
 * The ground floor of one wall, from `foot` up to the first storey (`l.ground`): shops between pillars, or a hall.
 * `floorAt(x, z)`: the street's height there (m).
 */
export function streetFront(out: FrontOut, f: Plane, b: Building, l: Look, w: Wall, face: Face, foot: number, floorAt: (x: number, z: number) => number, street?: (x: number, z: number) => number) {
  const d = new Dice(face.seed * 977 + Math.round(f.L * 100)), { walls } = out, L = f.L, G = l.ground, plain: Face = { ...face, has: face.has & ~(HAS.shop | HAS.shutter | HAS.lobby) };
  const lively = l.life, office = (face.has & HAS.lobby) !== 0;
  const wall = (u0: number, u1: number, y0: number, y1: number) => {
    if (u1 - u0 > 0.02 && y1 > y0) walls.add(f.x(u1), f.z(u1), f.x(u0), f.z(u0), f.zero + y0, f.zero + y1, f.zero + y1, f.zero, u0, L, plain);
  };
  // ---- what stands along it: pillars, the way up, shops
  const edge = Math.min(0.35, L * 0.06), up = !office && l.storeys >= 3 && L > 5.2, wayUp = up ? 1.5 : 0, upLeft = d.chance(0.5), room = L - 2 * edge - (up ? wayUp + 0.3 : 0);
  // (a hall the whole front long is a big office house's or a hotel's; the others have a door in a bay or two of theirs, and beside it what the wall has up there)
  if (office && !(l.storeys > 10 ? b.use === USE.office || b.use === USE.hotel : b.use === USE.hotel && l.storeys > 5)) return entry(out, f, b, l, face, plain, foot, floorAt, d, wall, street);
  const wide = office ? 7.5 : lively > 0.6 ? d.range(4.2, 6.2) : d.range(4.6, 7), n = Math.max(1, Math.round(room / wide)), pillar = 0.28, unit = (room - pillar * (n - 1)) / n;
  const spans: { u0: number; u1: number; up: boolean }[] = [];
  let u = edge;
  if (up && upLeft) spans.push({ u0: u, u1: u + wayUp, up: true }), (u += wayUp + 0.3);
  for (let k = 0; k < n; k++) spans.push({ u0: u, u1: u + unit, up: false }), (u += unit + pillar);
  if (up && !upLeft) spans.push({ u0: L - edge - wayUp, u1: L - edge, up: true });
  spans.sort((p, q) => p.u0 - q.u0);
  let last = 0;
  for (const [k, s] of spans.entries()) {
    wall(last, s.u0, foot, G);
    last = s.u1;
    const mid = (s.u0 + s.u1) / 2, width = s.u1 - s.u0, y0 = Math.min(1.2, Math.max(-0.7, floorAt(f.x(mid, 0.4), f.z(mid, 0.4)) - f.zero)) + 0.02, head = Math.min(G - 0.35, y0 + (office ? Math.min(G - y0 - 0.5, 3.4) : 2.65));
    if (head - y0 < 1.9 || width < 0.9) {
      wall(s.u0, s.u1, foot, G);
      continue;
    }
    if (s.up) stairs(out, f, b, l, s.u0, s.u1, y0, Math.min(head, y0 + 2.4), d, wall, foot, G);
    else shop(out, f, b, l, s.u0, s.u1, y0, head, d, wall, foot, G, office ? hallOf(b.use, l.storeys, l.seed, k - (spans.length >> 1)) : 0, k, street);
  }
  wall(last, L, foot, G);
  void w;
}

type WallPart = (u0: number, u1: number, y0: number, y1: number) => void;

/** The way into an office house of a few storeys, or into a house of flats: one door as wide as that needs, between two of the front's own joints; the ground floor's windows go on beside it. */
function entry(out: FrontOut, f: Plane, b: Building, l: Look, face: Face, plain: Face, foot: number, floorAt: (x: number, z: number) => number, d: Dice, bare: WallPart, street?: (x: number, z: number) => number) {
  const L = f.L, G = l.ground, home = b.use === USE.flats, bw = L / face.bays, W = Math.min(L - 0.7, home ? d.range(1.9, 2.8) : d.range(2.4, 4.2)), m = Math.min(face.bays, Math.max(1, Math.ceil((W + 0.3) / bw)));
  const k = d.chance(0.45) ? Math.floor((face.bays - m) / 2) : d.chance(0.5) ? 0 : face.bays - m, a = k * bw, b1 = a + m * bw, u0 = (a + b1 - W) / 2, u1 = u0 + W, mid = (u0 + u1) / 2;
  const y0 = Math.min(1.2, Math.max(-0.7, floorAt(f.x(mid, 0.4), f.z(mid, 0.4)) - f.zero)) + 0.02, head = Math.min(G - 0.3, y0 + d.range(2.25, home ? 2.5 : 2.9));
  // (no windows where the ground lies over the floor; in every third house of flats only here and there one: bicycles, pumps and bins are behind that wall)
  const level = [0.1, 0.5, 0.9].every((q) => floorAt(f.x(L * q, 0.4), f.z(L * q, 0.4)) - f.zero < 0.7), lit: Face = { ...plain, has: plain.has | HAS.home }, few = home && d.chance(0.5) && d.chance(0.7);
  const piece = (p: number, q: number, open: boolean) => (open ? out.walls.add(f.x(q), f.z(q), f.x(p), f.z(p), f.zero + foot, f.zero + G, f.zero + G, f.zero, p, L, lit) : bare(p, q, foot, G));
  const wall = (p: number, q: number) => {
    if (q - p < 0.02) return;
    if (!level || !few) return piece(p, q, level);
    for (let i = Math.round(p / bw); i < Math.round(q / bw); i++) piece(Math.max(p, i * bw), Math.min(q, (i + 1) * bw), hash(face.seed, i, 87) < 0.4);
  };
  if (head - y0 < 1.9 || W < 1.2) return wall(0, L);
  wall(0, a), bare(a, u0, foot, G), shop(out, f, b, l, u0, u1, y0, head, d, bare, foot, G, hallOf(b.use, l.storeys, l.seed, 0), 0, street), bare(u1, b1, foot, G), wall(b1, L);
}

/** the reveals of an opening set back into the wall, and its glass */
function opening(out: FrontOut, f: Plane, u0: number, u1: number, y0: number, y1: number, deep: number, frame: Paint, seed: number, cell: number, pane: number, light: number) {
  const { walls, solids } = out, o = -deep;
  solids.quad(f.p(u0, y0, 0), f.p(u0, y0, o), f.p(u0, y1, o), f.p(u0, y1, 0), frame), solids.quad(f.p(u1, y0, o), f.p(u1, y0, 0), f.p(u1, y1, 0), f.p(u1, y1, o), frame);
  solids.quad(f.p(u0, y1, o), f.p(u1, y1, o), f.p(u1, y1, 0), f.p(u0, y1, 0), frame), solids.quad(f.p(u0, y0, 0), f.p(u1, y0, 0), f.p(u1, y0, o), f.p(u0, y0, o), frame);
  walls.pane(f.p(u0, y0, o), f.p(u1, y0, o), f.p(u1, y1, o), f.p(u0, y1, o), [0, 0, u1 - u0, y1 - y0], u1 - u0, y1 - y0, seed, cell, pane, light);
  frontRoom(walls, f, u0, y0, o, u1 - u0, y1 - y0, seed, cell, light);
}

function shop(out: FrontOut, f: Plane, b: Building, l: Look, u0: number, u1: number, y0: number, head: number, d: Dice, wall: WallPart, foot: number, G: number, office: number, k: number, street?: (x: number, z: number) => number) {
  const { walls, solids, low, glows } = out, seed = Math.floor(d.next() * 4096), life = l.life, w = u1 - u0, mid = (u0 + u1) / 2;
  const big = b.use === USE.hotel ? SHOP.reception : SHOP.lobby;
  const cell = office ? 2 * big + d.int(2) : apart(out.names, f.x(mid), f.z(mid), fresh(out, 'H', f, mid, 75, () => 2 * (life > 0.62 ? d.pick(d.chance(0.72) ? NIGHT : DAY) : d.pick(DAY)) + d.int(2)), seed), kind = cell >> 1, t = TRADES[kind];
  const shut = !office && d.chance(life > 0.8 ? 0.06 : life > 0.5 ? 0.16 : 0.42);
  const told = out.spots?.shop(f, u0, u1, cell, shut, office > 0, life);
  // (its look has dice of its own: which shops there are, and what stands before them, does not change with it)
  const q = new Dice(seed ^ 0x2d35);
  // (of those that are closed some have no shutter down: a dark room behind the glass, a lamp left on far back)
  const dark = shut && t.pane !== PANE.open && q.chance(0.35), pane = shut && !dark ? PANE.shutter : t.pane, light = dark ? q.range(0.012, 0.05) : shut ? 0 : 1, frame = pane === PANE.shutter ? ALU : t.frame;
  wall(u0, u1, head, G);
  const inner = pane === PANE.shutter ? seed : roomOf(out.names, f.x(mid), f.z(mid), office || kind, seed);
  // (over a wall under the windows; at the door it goes down to the threshold)
  let last = u0;
  const under = (a: number, b: number) => (wall(last, a, foot, y0), wall(a, b, foot, y0 + (pane === PANE.shutter ? 0.02 : Math.min(t.base, head - y0 - 1.4))), (last = b));
  const way = glaze(walls, solids, low, f, { u0, u1, y0, head, pane, base: t.base, frame, deep: pane === PANE.open ? 0.3 : 0.16, seed: inner, room: office || kind, light }, q, under, street && ((u, o) => street(f.x(u, o), f.z(u, o)) - f.zero), out.drape);
  wall(last, u1, foot, y0);
  if (told) told.door = way.u;
  // (the pavement gets what its own lamps give: `rooms/fronts.ts` says how many a shop has on, and of which colour)
  const own = lightOf(inner, office || kind), sent = HALLS[office] ?? 1;
  if (!shut) glow(glows, f, mid, w / 2, (y0 + head) / 2, 0, [t.glow[0] * own[0], t.glow[1] * own[1], t.glow[2] * own[2]], w * (head - y0 - t.base) * 0.32 * sent, (head - y0 - t.base) / 2, INSIDE * sent, 0);
  if (office) {
    // a hall has its name on the wall beside it, or nothing
    if (k === 0 && G - head > 0.75) f.board(walls, 'H', 2 * SHOP.lobby + d.int(2), mid - 1.3, mid + 1.3, head + 0.1, head + 0.75, 0.03);
    return;
  }
  // ---- the sign over it, the width of the shop; the picture's own ground runs on beside the name
  const [region, i] = fascia(kind, cell & 1 ? 1 + 2 * q.int(2) : 2 * q.int(2)), c = signCell(region, i), of = sort(q, c.make !== MAKE.box, shut ? 1.5 : 1), painted = c.make === MAKE.panel || c.make === MAKE.plate;
  // (who is open has the sign on, most of them; over a shutter it is off)
  const burn = shut ? (q.chance(0.15) ? 0.3 : 0) : Math.max(of.burn, q.chance(0.9) ? 0.45 : 0), lit = c.lit * burn;
  const room = overShops(G, life) - head - 0.12, h = Math.min(0.95 + 0.5 * life, w / 3.5, Math.max(0.5, room)) * (0.86 + 0.14 * q.next()), y = head + 0.1, deep = painted ? 0.07 : q.pick([0.16, 0.2, 0.24, 0.3]);
  if (room > 0.45) {
    const a0 = u0 - 0.08, a1 = u1 + 0.08, half = Math.min((a1 - a0) / 2, h * 2 * 1.04), [s0, t0, s1, t1] = signUv(region, i), W = a1 - a0, look = { ...of.s, make: c.make, W };
    f.box(solids, a0, a1, y, y + h, 0, deep - 0.004, of.case, 51);
    const strip = (v0: number, v1: number, s: number) => v1 - v0 > 0.02 && walls.board(f.p(v0, y, deep), f.p(v1, y, deep), f.p(v1, y + h, deep), f.p(v0, y + h, deep), [s, t0 + 0.001, s, t1 - 0.001], lit, { ...look, x0: v0 - a0 });
    strip(a0, mid - half, s0 + 0.003), strip(mid + half, a1, s1 - 0.003);
    walls.board(f.p(mid - half, y, deep), f.p(mid + half, y, deep), f.p(mid + half, y + h, deep), f.p(mid - half, y + h, deep), [s0 + 0.0015, t0 + 0.001, s1 - 0.0015, t1 - 0.001], lit, { ...look, x0: mid - half - a0 });
    if (c.make === MAKE.panel) armLamps(low, f, a0, a1, y + h, deep);
    if (lit > 0.1) glow(glows, f, mid, w / 2, y + h / 2, deep, c.mean, lit * (a1 - a0) * h * (painted ? 0.5 : 0.9), h / 2, lit * SIGN * (painted ? 0.5 : 1));
  }
  // ---- a small square one that stands out over the pavement, for whoever comes along it: the same side for a whole house
  const small = q.chance(0.3 + 0.45 * life), number = region === 'H' ? i - 2 * kind : 2 + i - 2 * kind, sq = kind < SHOP.lobby ? SQUARE[kind][number] : -1, at = Math.max(head + 0.02, y0 + 2.5), S = Math.min(q.pick([0.5, 0.56, 0.62]), 3.22 - at);
  // (on the pillar beside the front; an awning would hide it)
  if (small && !shut && sq >= 0 && !(t.awning && w > 2.4) && w > 2 && S > 0.42) {
    const left = (l.seed & 1) === 0, u = left ? u0 - 0.14 : u1 + 0.14, one = sort(q, signCell('S', sq).make !== MAKE.box), lit = signCell('S', sq).lit * Math.max(one.burn, 0.3), o0 = 0.14, e = 0.055;
    blade(walls, f, 'S', sq, u, e, at, at + S, o0, o0 + S, lit, one.s), f.box(solids, u - e, u + e, at - 0.02, at + S + 0.02, o0 - 0.02, o0 + S + 0.02, one.case, 59), f.box(solids, u - 0.02, u + 0.02, at + S * 0.5 - 0.03, at + S * 0.5 + 0.03, 0, o0, STEEL, 51);
    glow(glows, f, u, 0.3, at + S / 2, o0 + S / 2, signCell('S', sq).mean, lit * S * S, 0), sides(glows, f, u, e, at + S / 2, o0, o0 + S, S / 2, signCell('S', sq).mean, lit * SIGN);
  }
  if (pane === PANE.shutter) {
    // (before a shutter that stays down there is room for a machine or two, set back into the front)
    const m = new Dice(seed ^ 0x5a7), n = w > 2.6 && m.chance(0.34) ? (w > 4.4 && m.chance(0.45) ? 2 : 1) : 0, left = m.chance(0.5), wide = n * 1.04 + 0.12;
    for (let i = 0; i < n; i++) {
      const u = left ? u0 + 0.6 + i * 1.04 : u1 - 0.6 - i * 1.04;
      glow(glows, f, u, 0.45, y0 + 1.25, machine(out, f, u, y0, -0.6, m), [0.9, 0.97, 1.05], 0.9, 0.5, 1.5);
    }
    if (n) out.spots?.keep(f, left ? u0 : u1 - wide, left ? u0 + wide : u1, 0.85);
    pasted(out, f, n && left ? u0 + wide : u0, n && !left ? u1 - wide : u1, y0, -0.16, q);
  }
  if (shut) return;
  // ---- what goes with the trade
  dressing(out, f, { u0, u1, y0, head, o: pane === PANE.open ? -0.3 : -0.16, pane }, kind, way, q, life);
  if (t.awning && w > 2.4 && d.chance(0.55)) awning(solids, f, u0, u1, head + 0.08, t.awning);
  if (kind === SHOP.izakaya || kind === SHOP.ramen) {
    d.next(), d.next();
    // paper lanterns: a big one or two by the door with the trade on them, or a row of small ones the front long
    const m = kind === SHOP.izakaya ? 1 + d.int(3) : 1, row = kind === SHOP.izakaya && w > 3 && q.chance(0.4), hang = head - 0.1, big = q.chance(0.5) ? 1 : 0.8;
    if (row) for (let i = 0, n = Math.floor((w - 0.4) / 0.42), i0 = q.pick([5, 11, 13, 14, 15]); i <= n; i++) {
      lantern(out, f, u0 + 0.2 + (i / n) * (w - 0.4), hang - 0.34, 0.3, 0.115, 0.27, i0 === 13 && i & 1 ? 14 : i0, 0.85 + 0.25 * q.next(), q);
    } else if (kind === SHOP.izakaya || q.chance(0.5)) {
      const i0 = kind === SHOP.ramen ? q.pick([0, 0, 8, 9]) : q.pick([1, 1, 2, 3, 4, 5, 6, 7, 10]), side = way.u - u0 > u1 - way.u;
      for (let i = 0; i < m; i++) {
        const u = side ? u0 + 0.32 + i * 0.62 : u1 - 0.32 - i * 0.62;
        if (Math.abs(u - way.u) > 0.75) lantern(out, f, u, hang - 0.72 * big, 0.36, 0.21 * big, 0.62 * big, i0, 0.9 + 0.25 * q.next(), q);
      }
    }
    glow(glows, f, row ? mid : u0 + 0.35, row ? w / 2 : 0.2, head - 0.4, 0.34, [1, 0.25, 0.1], row ? 0.9 : 0.5, 0.25, 1.6);
  }
  if (life > 0.5 && d.chance(0.5) && w > 2.6) {
    // a lit stand before the front, clear of the door
    const side = d.chance(0.5), left = way.u - u0 < 1.4 ? false : u1 - way.u < 1.4 ? true : side, a = left ? u0 + 0.35 : u1 - 0.35, i = standAt(out, f, a, d), y1 = y0 + 0.1, W = 0.42, H = 1.26, o = 0.55;
    if (out.spots) out.spots.lit.push({ f, u: a, o, sign: i });
    else stand(walls, solids, f, a, y1, W, H, o, i);
    glow(glows, f, a, 0.2, 0.8, o, signCell(...onStand(i)).mean, 0.7, 0), sides(glows, f, a, 0.1, y1 + H / 2, o - W / 2, o + W / 2, H / 2, signCell(...onStand(i)).mean, SIGN);
  }
}

/** the projecting signs that are also on such a stand, by their numbers in `things/stands.json` */
const STANDS = [0, 1, 2, 3, 6, 7, 9, 10, 11, 12, 13, 14, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26];
const onStand = (i: number) => stands[i] as [Region, number];
/** which of them stands at `u`: one draw, and from there on the first that stands nowhere near */
function standAt(out: FrontOut, f: Plane, u: number, d: Dice): number {
  let n = d.int(STANDS.length);
  return fresh(out, 'stand', f, u, 45, () => STANDS[n++ % STANDS.length]);
}
/** a two-sided lit box standing on the pavement, its faces along the street */
function stand(walls: Walls, solids: Solids, f: Plane, u: number, y: number, W: number, H: number, o: number, i: number) {
  const t = 0.09, [a, b, c, d] = signUv(...onStand(i)), uv: [number, number, number, number] = [a + 0.002, b + 0.002, c - 0.002, d - 0.002], q0 = o - W / 2, q1 = o + W / 2;
  solids.box(f.x(u, o), f.z(u, o), f.zero + y, f.zero + y + H, 2 * t, W, f.rx, f.rz, DARK, 28);
  walls.board(f.p(u - t - 0.005, y, q0), f.p(u - t - 0.005, y, q1), f.p(u - t - 0.005, y + H, q1), f.p(u - t - 0.005, y + H, q0), uv, 1, { make: signCell(...onStand(i)).make, seed: i });
  walls.board(f.p(u + t + 0.005, y, q1), f.p(u + t + 0.005, y, q0), f.p(u + t + 0.005, y + H, q0), f.p(u + t + 0.005, y + H, q1), uv, 1, { make: signCell(...onStand(i)).make, seed: i });
}

/** cloth over a shop's front on a frame that folds: it hangs a little between its arms, the sun has bleached what looks up, its lower edge is cut in waves */
function awning(s: Solids, f: Plane, u0: number, u1: number, y: number, colours: string[]) {
  const n = Math.max(2, Math.round((u1 - u0) / 0.45)), deep = 0.95, drop = 0.42, w = (u1 - u0) / n, flap = 0.2, rows = 3, arms = Math.max(1, Math.round((u1 - u0) / 1.8)), age = hash(Math.round(f.ax * 10), Math.round(u0 * 10));
  const sag = (u: number, t: number) => 0.035 * Math.sin(t * Math.PI) * (0.5 + Math.abs(Math.sin(((u - u0) / (u1 - u0)) * arms * Math.PI)));
  const at = (u: number, t: number): V3 => f.p(u, y - drop * t - sag(u, t), 0.01 + (deep - 0.01) * t);
  // (the dye that is left: least in the middle of the slope; soot near the wall)
  const dyed = (c: Paint, t: number): Paint => { const k = age * 0.5 * (1 - Math.abs(t - 0.55)), g = 0.16 * k; return [c[0] * (1 - k * 0.45) + g, c[1] * (1 - k * 0.4) + g, c[2] * (1 - k * 0.4) + g, c[3]]; };
  for (let i = 0; i < n; i++) {
    const c = paint(colours[i % colours.length], STUFF.plaster), a = u0 + i * w, b = a + w;
    for (const up of [true, false]) for (let r = 0, m = up ? rows : 1; r < m; r++) {
      const t0 = r / m, t1 = (r + 1) / m, o = s.count, l = Math.hypot(drop, deep), k = up ? 1 : -1, shade = (t: number) => (up ? dyed(c, t) : c);
      for (const [u, t] of [[a, t1], [b, t1], [b, t0], [a, t0]]) { const v = at(u, t); s.vertex(v[0], v[1] - (up ? 0 : 0.004), v[2], ((f.nx * drop) / l) * k, (deep / l) * k, ((f.nz * drop) / l) * k, shade(t)); }
      if (up) s.index.push3(o, o + 1, o + 2), s.index.push3(o, o + 2, o + 3);
      else s.index.push3(o, o + 2, o + 1), s.index.push3(o, o + 3, o + 2);
    }
    // the valance: two waves a stripe, blown in or out a little (sewn on a little over the edge: the lit shop shone through the seam as a row of dots)
    const e = dyed(c, 1), top = y - drop;
    for (let j = 0; j < 2; j++) {
      const p = a + (j * w) / 2, q = p + w / 2, m = (p + q) / 2, lean = 0.02 * Math.sin(p * 2.3), v = (u: number, h: number): V3 => f.p(u, top - h, deep + (h / flap) * lean), P = [v(p, -0.003), v(p, flap * 0.86), v(m, flap), v(q, flap * 0.86), v(q, -0.003)];
      s.quad(P[1], P[3], P[4], P[0], e), s.tri(P[1], P[2], P[3], e), s.quad(P[3], P[1], P[0], P[4], c), s.tri(P[3], P[2], P[1], c);
    }
  }
  for (const u of [u0, u1]) {
    const c = dyed(paint(colours[(u === u0 ? 0 : n - 1) % colours.length], STUFF.plaster), 0.6), A = at(u, 0), B = at(u, 1), C = f.p(u, y - drop, 0.01);
    s.tri(A, B, C, c), s.tri(A, C, B, c);
  }
  for (let i = 0; i <= arms; i++) { const u = u0 + 0.05 + ((u1 - u0 - 0.1) * i) / arms; bar(s, f.p(u, y - drop - 0.03, 0.02), f.p(u, y - drop - 0.01, deep - 0.02), 0.012, 0.012, 5, STEEL); }
  bar(s, f.p(u0, y - drop - 0.005, deep - 0.01), f.p(u1, y - drop - 0.005, deep - 0.01), 0.016, 0.016, 6, STEEL);
}

/** m from the wall `f` at `u` straight into the house until its next wall: at a sharp corner a recess would come out on the other street. `ring`: the outline (cm) */
export function depthAt(ring: readonly number[], f: Plane, u0: number, u1 = u0, skip?: (key: string, way: number, deep: number) => boolean): number {
  const n = ring.length / 2, x = f.x(u0), z = f.z(u0), wide = u1 - u0;
  let far = 99;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = ring[2 * i] / 100 - x, az = ring[2 * i + 1] / 100 - z, bx = ring[2 * j] / 100 - x, bz = ring[2 * j + 1] / 100 - z;
    // (along the wall, and how far in: the part of the edge that lies behind `u0` to `u1`)
    const a = ax * f.rx + az * f.rz, b = bx * f.rx + bz * f.rz, p = -(ax * f.nx + az * f.nz), q = -(bx * f.nx + bz * f.nz);
    if (Math.max(a, b) < 0 || Math.min(a, b) > wide || Math.abs(a - b) < 1e-4 || skip?.(edgeOf(ring, j, i), (a - b) / Math.hypot(b - a, q - p), (p + q) / 2)) continue;
    for (const u of [Math.min(wide, Math.max(0, a)), Math.min(wide, Math.max(0, b))]) {
      const t = p + ((q - p) * (u - a)) / (b - a);
      if (t > 0.02) far = Math.min(far, t);
    }
  }
  return far;
}
const edgeOf = (ring: readonly number[], i: number, j: number) => `${ring[2 * i]},${ring[2 * i + 1]},${ring[2 * j]},${ring[2 * j + 1]}`;
/** … and to the walls of the house's own pieces that stand on the ground inside its outline (`pieces` in houses.ts): where no piece lies beside them
 * and they are not the outline's own wall over the shops (`way`: 1 = it runs as the front does) */
export function roomBehind(b: Building, f: Plane, u0: number, u1: number): number {
  const all = new Set<string>();
  for (const r of b.roofs) for (let i = 0, n = r.ring.length / 2; i < n; i++) all.add(edgeOf(r.ring, i, (i + 1) % n));
  return b.roofs.reduce((least, r) => Math.min(least, depthAt(r.ring, f, u0, u1, (key, way, deep) => all.has(key) || (way > 0.7 && deep - way < 0.6))), depthAt(b.ring, f, u0, u1));
}

/** the way up to the other floors: a lit recess with a lift's door, the tenants' plates beside it */
function stairs(out: FrontOut, f: Plane, b: Building, l: Look, u0: number, u1: number, y0: number, head: number, d: Dice, wall: WallPart, foot: number, G: number) {
  const { walls, solids, glows } = out, deep = Math.max(0.12, Math.min(1.1, roomBehind(b, f, u0, u1) - 0.1)), lens = [-0.64 * deep, -0.36 * deep];
  out.spots?.keep(f, u0, u1, 1.4);
  wall(u0, u1, foot, y0), wall(u0, u1, head, G);
  const way = WAYS_UP[Math.floor(hash(l.seed, 92) * WAYS_UP.length)], tiles = paint(d.pick(['#a9a397', '#8d8880', '#b9b0a0']), STUFF.tile);
  opening(out, f, u0, u1, y0, head, deep, tiles, roomOf(out.names, f.x((u0 + u1) / 2), f.z((u0 + u1) / 2), way, Math.floor(d.next() * 4096)), way, PANE.hall, 0.8);
  const mid = (u0 + u1) / 2, q = 0.16;
  solids.quad(f.p(mid - q, head - 0.012, lens[0]), f.p(mid + q, head - 0.012, lens[0]), f.p(mid + q, head - 0.012, lens[1]), f.p(mid - q, head - 0.012, lens[1]), LENS);
  glow(glows, f, mid, 0.6, 1.4, 0, [0.9, 0.85, 0.72], 1.1, (head - y0) / 2, 0.9, 0);
  const inside = new Dice(l.seed * 37 + Math.round(mid * 100));
  if (l.life < 0.25) return passage(out, f, u0, u1, y0, head, deep, [], inside);
  // over the way in: the plates side by side, in as many rows as there is room for
  const e = 0.32, wide = 2 * e, across = Math.max(1, Math.floor((u1 - u0) / (wide + 0.03))), rows = Math.min(3, Math.floor((G + 0.2 - head) / (e + 0.03)), Math.ceil((l.storeys - 1) / across));
  if (rows < 1) return passage(out, f, u0, u1, y0, head, deep, [], inside);
  const list = tenants(out, f, mid, d, across * rows, l.storeys, l.life);
  passage(out, f, u0, u1, y0, head, deep, list, inside);
  // (where the bars are, their lit stands crowd beside the way in: one or two on either side)
  if (l.life > 0.55) for (const k of [-1, 1]) for (let i = 0, n = inside.int(3); i < n; i++) {
    const u = (k < 0 ? u0 : u1) + k * (0.2 + 0.34 * i), sign = standAt(out, f, u, inside);
    if (u < 0.2 || u > f.L - 0.2) continue;
    // (one behind another: only as loose things, which look for their own room)
    out.spots?.lit.push({ f, u, o: 0.5, sign });
    glow(glows, f, u, 0.2, 0.8, 0.5, signCell(...onStand(sign)).mean, 0.45);
  }
  const of = sort(d, false);
  f.box(solids, u0, u1, head + 0.06, head + 0.11 + rows * (e + 0.03), 0, 0.1, of.case, 51);
  for (const [k, i] of list.entries()) {
    const a = mid + ((k % across) - (across - 1) / 2) * (wide + 0.03), y = head + 0.1 + Math.floor(k / across) * (e + 0.03);
    f.board(walls, 'N', i, a - e, a + e, y, y + e, 0.105, signCell('N', i).lit * burns(d.next(), d.next()) * 0.9, { ...of.s, seed: d.int(4096) });
  }
}

/** half the height a small lamp counts as (m), when nothing is said of it: as bright as its `area` makes it */
const LAMP_TALL = 0.12;
/** a light on the street: `area` (m²) of `rgb` at (u, y), facing the street; then as it is drawn: half its height, how much brighter than `rgb`, what it is (`GLOW`) */
export function glow(out: number[], f: Plane, u: number, half: number, y: number, o: number, rgb: readonly [number, number, number], area: number, tall = LAMP_TALL, burns = tall === LAMP_TALL ? area / (4 * half * tall) : 1, what = tall === LAMP_TALL ? 2 : 1) {
  // (a sign's mean has its white letters in it: what is seen on the pavement is the colour of its ground)
  const grey = rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11, c = (v: number) => Math.max(0, grey + (v - grey) * 1.6) * area;
  out.push(f.x(u, o), f.z(u, o), f.nx, f.nz, half, Math.max(0.4, y), c(rgb[0]), c(rgb[1]), c(rgb[2]), f.zero + y, tall, rgb[0] * burns, rgb[1] * burns, rgb[2] * burns, what);
}
/** … and the two faces of what hangs or stands out from the wall, `o0` to `o1` from it: told to the finer light only (`transport.ts`) */
export function sides(out: number[], f: Plane, u: number, thick: number, y: number, o0: number, o1: number, tall: number, rgb: readonly [number, number, number], burns: number) {
  for (const s of [-1, 1]) out.push(f.x(u + s * thick, (o0 + o1) / 2), f.z(u + s * thick, (o0 + o1) / 2), f.rx * s, f.rz * s, (o1 - o0) / 2, y, 0, 0, 0, f.zero + y, tall, rgb[0] * burns, rgb[1] * burns, rgb[2] * burns, 1);
}

/**
 * What hangs on a front over the ground floor: signs between the storeys, a mast of projecting signs at one end of the
 * wall, a board on the roof. By the quarter: hardly any between the houses, a wall of them in 歌舞伎町.
 */
export function frontSigns(out: FrontOut, f: Plane, l: Look, w: Wall, top: number, wide: number) {
  const { walls, solids, low, glows } = out, d = new Dice(l.seed * 131 + Math.round(f.L * 100) + 7), L = f.L, life = l.life, H = l.storey, n = l.storeys;
  if (life < 0.2 || n < 2 || l.front === FRONT.curtain || l.front === FRONT.siding || l.front === FRONT.school || l.front === FRONT.concrete) return;
  const homes = l.balcony, night = life > 0.55;
  // (what hangs flat on the wall already, and where the masts stand: u, u, y, y)
  const used: number[][] = [], G = overShops(l.ground, life) + 0.05, free = (a: number, b: number, y: number, z: number) => used.every(([p, q, r, s]) => b < p || a > q || z < r || y > s);
  const mast = n >= 3 && L > 3.4 && d.chance(homes ? life * 0.35 : 0.25 + life * 0.7), left = d.chance(0.5), both = mast && night && !homes && L > 8 && d.chance(0.55);
  if (mast) for (const k of both ? [true, false] : [left]) used.push(k ? [0.12, 0.48, 0, 99] : [L - 0.48, L - 0.12, 0, 99]);
  const flat = (r: Region, i: number, a: number, b: number, y: number, h: number, wear = 1) => {
    const c = signCell(r, i), of = sort(d, c.make !== MAKE.box, wear), lit = c.lit * of.burn, painted = c.make === MAKE.panel || c.make === MAKE.plate, o = painted ? 0.06 : 0.16, mid = (a + b) / 2;
    f.box(solids, a, b, y, y + h, 0, o, of.case, 51), f.board(walls, r, i, a, b, y, y + h, o + 0.005, lit, of.s), used.push([a - 0.06, b + 0.06, y - 0.06, y + h + 0.06]);
    if (c.make === MAKE.panel) armLamps(low, f, a, b, y + h, o);
    if (lit > 0.05) glow(glows, f, mid, (b - a) / 2, y + h / 2, 0.16, c.mean, lit * (b - a) * h, h / 2, lit * SIGN);
  };
  const take = (a: number, b: number, y: number, z: number) => void used.push([a - 0.06, b + 0.06, y - 0.06, z + 0.06]);
  crown(out, f, l, w, top, take), glassStrip(out, f, l, w, top, free, take), frontBoards(out, f, l, w, top, free, take);
  if (!homes && life > 0.62 && n >= 3) {
    // ---- a panel that covers a storey, windows and all: who has two floors of tables to fill
    const S = Math.min(3.4, H * 1.02, L * 0.55);
    if (S > 2 && d.chance(0.3 * life)) {
      const k = 2 + d.int(Math.min(2, n - 2)), y = l.ground + (k - 1) * H - 0.5, a = d.chance(0.5) ? 0.55 : L - 0.55 - S;
      if (y > G && y + S < top - 0.3 && free(a, a + S, y, y + S)) flat('P', fresh(out, 'P', f, a, 120, () => d.int(4)), a, a + S, y, S, 0.6);
    }
    // ---- the tenants once more in a row over the way up, each plate under a lamp
    const m = Math.min(6, Math.floor((L - 1.2) / 0.98));
    if (m >= 3 && d.chance(0.36 * life)) {
      const list = tenants(out, f, L / 2, d, 3 + d.int(m - 2), n, life), from = d.chance(0.5) ? 0.6 : L - 0.6 - 0.98 * list.length, y = G + 0.04;
      if (y + 0.62 < l.ground + H - 0.55 && free(from, from + 0.98 * list.length, y, y + 0.46)) {
        for (const [k, i] of list.entries()) {
          const a = from + 0.98 * k, lit = d.chance(0.86) ? 1.25 : 0;
          f.box(solids, a, a + 0.92, y, y + 0.46, 0, 0.05, CASES[CASE.dark], 51), f.board(walls, 'N', i, a, a + 0.92, y, y + 0.46, 0.055, lit, { make: MAKE.panel, box: CASE.dark, seed: d.int(4096), wear: 0.3 }), armLamps(low, f, a, a + 0.92, y + 0.46, 0.05);
          if (lit) glow(glows, f, a + 0.46, 0.4, y + 0.23, 0.2, signCell('N', i).mean, 0.3);
        }
        used.push([from - 0.1, from + 0.98 * list.length, y - 0.05, y + 0.7]);
      }
    }
  }
  // ---- between the storeys (over the ground floor hang the shops' own: `streetFront`)
  if (!homes) for (let k = 2; k < Math.min(n, 8); k++) {
    if (!d.chance(night ? life * (k < 4 ? 0.74 : 0.42) : life * (k < 4 ? 0.5 : 0.28)) || L < 3.2) continue;
    const h = Math.min(night ? 0.92 + 0.36 * d.next() : 0.92, H * 0.38), y = l.ground + (k - 1) * H - 0.36 - h * 0.12, half = Math.min(L / 2 - 0.25, h * 2.05), mid = d.range(half + 0.2, L - half - 0.2);
    // a long sign as over a shop, or a tenant's plate, half as long
    const plate = d.chance(0.4), up = !plate && d.chance(0.45), q = plate ? half / 2 : half;
    if (half < 0.9 || y < G || y + h > top - 0.2 || !free(mid - q, mid + q, y, y + h)) continue;
    if (plate) flat('N', tenants(out, f, mid, d, 1, n, life)[0], mid - q, mid + q, y, h);
    else if (up) flat('F', fresh(out, 'F', f, mid, 55, () => d.pick(UPSTAIRS)), mid - q, mid + q, y, h);
    else flat(...fascia(...split(fresh(out, 'over', f, mid, 55, () => 4 * d.pick(night ? NIGHT : DAY) + d.int(4)))), mid - q, mid + q, y, h);
  }
  // ---- the mast of projecting signs
  if (mast) for (const side of both ? [true, false] : [left]) {
    const u = side ? 0.3 : L - 0.3, W = Math.min(1.15, 0.72 + n * 0.05), t = 0.13, o0 = 0.16, o1 = o0 + W, y0 = Math.max(3.3, l.ground + 0.1), y1 = Math.min(top - 0.4, y0 + (night ? 3 + H * (n - 2) : 2.2 + H * Math.min(2, n - 2)));
    let y = y0;
    // one shop's long sign, two of them, or the house's tenants: a plate or two for every floor that lets
    const titles = d.chance(0.7) ? (night && d.chance(0.22) ? 2 : 1) : 0, squat = d.range(0.47, 0.6);
    const plates = tenants(out, f, u, d, night ? Math.round((n - 1) * d.pick([0.5, 1, 1.5, 2, 2.4])) : d.int(4), n, life);
    let sum = [0, 0, 0], area = 0;
    const of = sort(d, false);
    for (let k = 0; k < titles + plates.length && y < y1 - 0.4; k++) {
      const tall = k < titles && y1 - y > W * 2.6, h = tall ? W * 3 : W * squat;
      if (y + h > y1 + 0.4) break;
      if (k < titles && !tall) continue;
      const list = night ? BLADES.night : BLADES.day, [r, i]: [Region, number] = tall ? list[fresh(out, 'V', f, u, 70, () => d.int(list.length))] : ['N', plates[k - titles]];
      const [a, b, c, e] = signUv(r, i), uv: [number, number, number, number] = [a + 0.001, b + 0.001, c - 0.001, e - 0.001], q = u - t - 0.004, s = u + t + 0.004, sign = signCell(r, i), lit = sign.lit * burns(d.next(), d.next()), look = { ...of.s, make: sign.make, seed: d.int(4096) };
      walls.board(f.p(q, y, o0), f.p(q, y, o1), f.p(q, y + h, o1), f.p(q, y + h, o0), uv, lit, look), walls.board(f.p(s, y, o1), f.p(s, y, o0), f.p(s, y + h, o0), f.p(s, y + h, o1), uv, lit, look);
      for (let j = 0; j < 3; j++) sum[j] += sign.mean[j] * h * W * lit;
      area += h * W;
      y += h + (tall ? 0.05 : 0.025);
    }
    if (area) {
      f.box(solids, u - t, u + t, y0 - 0.05, y, o0 - 0.02, o1 + 0.02, of.case, 59);
      for (let k = y0 + 0.4; k < y; k += 2.4) f.box(solids, u - 0.03, u + 0.03, k, k + 0.06, 0, o0, STEEL, 60);
      glow(glows, f, u, 0.6, Math.min(5, (y0 + y) / 2), (o0 + o1) / 2, [sum[0] / area, sum[1] / area, sum[2] / area], area * 0.6, 0), sides(glows, f, u, t, (y0 + y) / 2, o0, o1, (y - y0) / 2, [sum[0] / area, sum[1] / area, sum[2] / area], SIGN);
    }
  }
  // ---- a board on the roof's edge, over the wide streets
  roofBoard(out, f, l, w, top, wide / L);
  void hash, void linear;
}
