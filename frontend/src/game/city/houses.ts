// Buildings from their survey: outline, height, storeys, use and what every wall looks at. Walls are single faces that
// carry the building's grid of bays and storeys along; the windows, their frames, rooms and lights are drawn into them
// by the facade's shader (`facade.ts`). What stands out from a wall or on a roof (balconies, parapets, plant, roofs of
// houses) is built here, near the player only. DOM-free, runs in the city's workers.
import { USE, type Building, type Wall } from './format';
import { FRONT, HAS, SHEETING, SKIN } from './fronts';
import type { Heights } from './ground';
import { Dice, Floats, Fours, Ints, STUFF, Solids, area2, ears, hash, linear, paint, small, type Buffers, type Paint, type V3 } from './mesh';
import { relieve, ageOf } from './relief/relieve';
import type { Relief } from './relief/parts';
import { coping, eaves, rooftop, type Pitch } from './relief/roofs';
import { buried, dress, homely, machineAt, planHome, vending, type Land, type Side } from './homes';
import { Plane, frontSigns, hasFront, streetFront } from './shops';
import type { Spots } from './things/spots';

export class Walls {
  readonly pos = new Floats(1 << 14);
  private readonly nor = new Fours(Int8Array, 1 << 14);
  /** u, v (m), the wall's length and height */
  readonly wall = new Floats(1 << 14);
  /** front, seed (0 … 4095), bays, storeys */
  readonly face = new Floats(1 << 14);
  /** height of the ground floor and of the others (m), HAS bits, colour packed 5:6:5 */
  readonly grid = new Floats(1 << 14);
  readonly index = new Ints(1 << 13);
  get count() {
    return this.pos.n / 3;
  }
  /** a wall from a to b (outside on the left), between two heights at either end; `v0` = the storeys' zero */
  add(ax: number, az: number, bx: number, bz: number, y0: number, y1a: number, y1b: number, zero: number, u0: number, L: number, f: Face) {
    const l = Math.hypot(bx - ax, bz - az);
    if (l < 0.05 || (y1a <= y0 && y1b <= y0)) return;
    const nx = (bz - az) / l, nz = -(bx - ax) / l, o = this.count, H = Math.max(y1a, y1b) - zero;
    // (seen from outside b is on the left: u runs from b to a)
    const ub = u0, ua = u0 + l;
    this.pos.push3(bx, y0, bz), this.pos.push3(ax, y0, az), this.pos.push3(ax, y1a, az), this.pos.push3(bx, y1b, bz);
    this.wall.push4(ub, y0 - zero, L, H), this.wall.push4(ua, y0 - zero, L, H), this.wall.push4(ua, y1a - zero, L, H), this.wall.push4(ub, y1b - zero, L, H);
    for (let i = 0; i < 4; i++) {
      this.nor.push(Math.round(127 * nx), 0, Math.round(127 * nz), 0);
      this.face.push4(f.front, f.seed, f.bays, f.storeys);
      this.grid.push4(f.ground, f.storey, f.has, f.colour);
    }
    this.index.push3(o, o + 1, o + 2);
    this.index.push3(o, o + 2, o + 3);
  }
  /** a flat face of another kind, its corners from the bottom left as seen from the front */
  private plate(p: readonly V3[], wall: readonly number[][], face: readonly number[], grid: readonly number[]) {
    const [a, b, , d] = p, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1, o = this.count;
    for (let i = 0; i < 4; i++) {
      this.pos.push3(p[i][0], p[i][1], p[i][2]), this.nor.push(Math.round((127 * nx) / l), Math.round((127 * ny) / l), Math.round((127 * nz) / l), 0);
      this.wall.push4(wall[i][0], wall[i][1], wall[i][2], wall[i][3]), this.face.push4(face[0], face[1], face[2], face[3]), this.grid.push4(grid[0], grid[1], grid[2], grid[3]);
    }
    this.index.push3(o, o + 1, o + 2), this.index.push3(o, o + 2, o + 3);
  }
  /** a cell (u0, v0, u1, v1) of the signs' picture, lit from within by `lit` */
  board(a: V3, b: V3, c: V3, d: V3, [u0, v0, u1, v1]: readonly [number, number, number, number], lit: number) {
    this.plate([a, b, c, d], [[u0, v0, 0, 0], [u1, v0, 0, 0], [u1, v1, 0, 0], [u0, v1, 0, 0]], [FRONT.board, 0, lit, 0], [1, 1, 0, 0]);
  }
  /**
   * A painted plate that sends headlights back to them, cut to an outline: its points (m) with their places in the
   * pictures, counter-clockwise as seen from the front, all facing (nx, 0, nz).
   */
  sheet(pts: readonly V3[], uv: readonly (readonly [number, number])[], nx: number, nz: number) {
    const o = this.count, n = pts.length;
    for (let i = 0; i < n; i++) {
      this.pos.push3(pts[i][0], pts[i][1], pts[i][2]), this.nor.push(Math.round(127 * nx), 0, Math.round(127 * nz), 0);
      this.wall.push4(uv[i][0], uv[i][1], 0, 0), this.face.push4(FRONT.board, 0, SHEETING, 0), this.grid.push4(1, 1, 0, 0);
    }
    for (let i = 1; i + 1 < n; i++) this.index.push3(o, o + i, o + i + 1);
  }
  /** a front of glass, `w` × `h` m, with room `cell` of the rooms' picture behind it, made as `pane` says (`PANE`) */
  pane(a: V3, b: V3, c: V3, d: V3, w: number, h: number, seed: number, cell: number, pane: number, light: number) {
    this.plate([a, b, c, d], [[0, 0, w, h], [w, 0, w, h], [w, h, w, h], [0, h, w, h]], [FRONT.pane, seed, cell, pane], [light, 1, 0, 0]);
  }
  buffers(): Buffers {
    return {
      attributes: {
        position: { array: this.pos.out, size: 3 }, normal: { array: this.nor.out, size: 4, normalized: true }, wall: { array: this.wall.out, size: 4 }, face: { array: this.face.out, size: 4 }, grid: { array: this.grid.out, size: 4 },
      },
      index: small(this.index.out, this.count),
    };
  }
}
export interface Face {
  front: number;
  seed: number;
  bays: number;
  storeys: number;
  ground: number;
  storey: number;
  has: number;
  colour: number;
}
export const pack565 = (hex: string) => {
  const v = parseInt(hex.slice(1), 16);
  return ((v >> 19) << 11) | (((v >> 10) & 63) << 5) | ((v >> 3) & 31);
};

const COLOURS: Record<string, string[]> = {
  tower: ['#8d9498', '#a9a59c', '#6d757b', '#b9b7b0', '#7f7468', '#5f676d'],
  office: ['#b9b4aa', '#9c9a96', '#c9c5bb', '#8a8077', '#7a7d7f', '#d3d0c8', '#a38f7c', '#8b9498', '#c2b7a5', '#97816d'],
  flats: ['#d8d0c2', '#c7b8a2', '#b49a80', '#e2ddd3', '#9d8570', '#cfc8bd', '#a7a29b', '#8f6f5c', '#e8e4dc', '#bfa995', '#d9d4ca'],
  house: ['#e4dfd4', '#cfc6b8', '#c2b49e', '#a59b8c', '#f0ece4', '#8a8782', '#b6a893', '#6e6259', '#dcd6ca', '#d5c7b0'],
  mortar: ['#d9d2c2', '#c4b9a4', '#b3a68f', '#cdbfa9', '#a99a83', '#bdb5a5'],
  mixed: ['#c9c2b4', '#a69e92', '#8c857c', '#d6d1c6', '#b7a48c', '#777a7b', '#9a7f69', '#e0dbd0', '#857060'],
  school: ['#d5cfc0', '#cbc5b9', '#bdb6a8', '#dcd8cd'],
  works: ['#a9aeb0', '#8f979b', '#c0c1bd', '#7d8a86', '#b5ad9d'],
};
/** what the sides of a block are painted with, by what they are made of; mortar takes the house's own colour */
const SIDES: Record<number, string[]> = {
  [SKIN.panels]: ['#cdc8bd', '#bfbcb4', '#d6d1c5', '#b4afa5', '#c9c0ae', '#dad7cf'],
  [SKIN.sprayed]: ['#cfc5b3', '#b8ad9b', '#d8d0c2', '#c2b8a8', '#a99f90'],
  [SKIN.cast]: ['#a3a19b', '#97958f', '#adaba4'],
  [SKIN.sheets]: ['#8b9196', '#7d6c5a', '#97a09a', '#b3ad9e', '#66747d'],
};
const ROOFS = ['#3c4046', '#4b4a4c', '#5a4a42', '#39424d', '#6a5a50', '#474c44', '#2f3338'];

export interface Look {
  front: number;
  storeys: number;
  storey: number;
  ground: number;
  colour: string;
  /** how busy its quarter is by night, 0 … 1 */
  life: number;
  bay: number;
  seed: number;
  balcony: boolean;
}

/** What a building looks like: from its use, height, storeys, size and quarter. */
export function lookOf(b: Building, seed: number, life: number, A: number): Look {
  // (the surveyed height is a middle one: a tower on a wide podium has roofs far over it)
  const d = new Dice(seed), H = Math.max(b.height, ...b.roofs.map((r) => Math.max(...r.y))) / 10, tall = H > 45;
  let n = b.storeys || Math.max(1, Math.round(H / (b.use === USE.house ? 2.9 : 3.5)));
  // (a storey between 2.5 and 5.5 m: what the survey counts and measures do not always agree)
  if (H / n > 5.5) n = Math.max(1, Math.round(H / 4.4));
  if (H / n < 2.5) n = Math.max(1, Math.floor(H / 2.8));
  let front: number, colours = COLOURS.office, bay = 3.2, balcony = false, extra = 0.6;
  switch (b.use) {
    case USE.house:
      front = b.build === 0 && d.chance(0.45) ? FRONT.mortar : n <= 3 ? FRONT.siding : FRONT.small;
      colours = front === FRONT.mortar ? COLOURS.mortar : COLOURS.house;
      bay = d.range(2.3, 3.1), extra = 0;
      break;
    case USE.flats:
      front = b.build === 0 || (n <= 2 && A < 260) ? (d.chance(0.35) ? FRONT.mortar : FRONT.siding) : d.chance(0.16) ? FRONT.small : FRONT.flats;
      colours = front === FRONT.siding ? COLOURS.house : front === FRONT.mortar ? COLOURS.mortar : COLOURS.flats;
      balcony = front === FRONT.flats, bay = balcony ? d.range(5.6, 7.2) / 2 : 2.9, extra = 0.2;
      break;
    case USE.mixed:
      front = n <= 2 && b.build !== 2 ? FRONT.mortar : n >= 5 && d.chance(0.45) ? FRONT.flats : FRONT.mixed;
      colours = front === FRONT.flats ? COLOURS.flats : COLOURS.mixed;
      balcony = front === FRONT.flats, bay = balcony ? 3.1 : d.range(2.2, 3.4), extra = 0.7;
      break;
    case USE.hotel:
      front = FRONT.hotel, colours = COLOURS.flats, bay = d.range(2.6, 3.3), extra = 1.2;
      break;
    case USE.shop:
      front = A > 900 && n >= 5 ? FRONT.store : FRONT.mixed, colours = COLOURS.mixed, bay = d.range(2.4, 4.2), extra = 0.8;
      break;
    case USE.school: case USE.public:
      front = b.use === USE.public && n > 6 ? FRONT.office : FRONT.school, colours = COLOURS.school, bay = d.range(2.8, 3.8), extra = 0.3;
      break;
    case USE.factory: case USE.works: case USE.transport:
      front = b.use === USE.transport && A > 1500 ? FRONT.concrete : FRONT.works, colours = COLOURS.works, bay = d.range(3.4, 5);
      break;
    case USE.office:
      front = tall ? (d.chance(0.7) ? FRONT.curtain : FRONT.office) : n >= 8 && A > 500 ? d.pick([FRONT.curtain, FRONT.ribbon, FRONT.office, FRONT.ribbon]) : d.pick([FRONT.ribbon, FRONT.office, FRONT.office, FRONT.mixed]);
      colours = tall ? COLOURS.tower : COLOURS.office, bay = tall ? 1.6 : d.range(1.8, 3.4), extra = tall ? 2 : 0.6;
      break;
    default:
      front = tall ? FRONT.curtain : n <= 2 ? FRONT.siding : FRONT.mixed, colours = tall ? COLOURS.tower : COLOURS.mixed;
  }
  const storey = Math.max(2.5, (H - extra) / n), ground = Math.min(H, storey + extra);
  return { front, storeys: n, storey: n > 1 ? (H - ground) / (n - 1) : storey, ground, colour: d.pick(colours), life, bay, seed: Math.floor(hash(seed, 77) * 4096), balcony };
}

/** what one wall of it shows */
function faceOf(l: Look, w: Wall, L: number, b: Building): Face {
  const seed = l.seed;
  let has = l.life > 0.45 ? HAS.lively : 0, front = l.front;
  const seen = w.gap >= 3, street = w.street >= 1 && w.set <= 2;
  if (w.gap <= 1) front = FRONT.blank, has |= HAS.blank;
  else if (!seen && !street) {
    // a gap one can hardly walk through: concrete with a few small windows
    if (front !== FRONT.siding && front !== FRONT.mortar && front !== FRONT.curtain) front = FRONT.blank;
  }
  const shop = b.use === USE.shop || b.use === USE.mixed || (b.use === USE.office && l.life > 0.3) || (b.use === USE.hotel && l.life > 0.5);
  if (street && w.street >= 1 && L > 2.2 && shop && front !== FRONT.blank) has |= hash(seed, 5) < 0.14 && l.life < 0.7 ? HAS.shutter : HAS.shop;
  else if (street && L > 6 && (b.use === USE.office || b.use === USE.hotel || b.use === USE.flats) && l.storeys > (front === FRONT.flats ? 2 : 3) && front !== FRONT.blank) has |= HAS.lobby;
  if (l.balcony && L > 5 && w.gap >= 3) has |= HAS.balcony;
  if (seen && !(has & (HAS.shop | HAS.shutter | HAS.lobby)) && b.build !== 3) has |= HAS.home;
  if (street && l.storeys > 2 && b.use !== USE.house && b.use !== USE.flats) has |= HAS.street;
  let colour = l.colour;
  if (front === FRONT.blank) {
    const r = hash(seed, 9), skin = b.build === 0 ? (l.storeys <= 3 && r < 0.4 ? SKIN.sheets : SKIN.mortar) : r < 0.42 ? SKIN.panels : r < 0.74 ? SKIN.sprayed : r < 0.86 ? SKIN.cast : SKIN.mortar;
    if (skin !== SKIN.mortar) (has |= skin * HAS.skin), (colour = SIDES[skin][Math.floor(hash(seed, 10) * SIDES[skin].length)]);
  }
  return { front, seed, bays: Math.max(1, Math.round(L / l.bay)), storeys: l.storeys, ground: l.ground, storey: l.storey, has, colour: pack565(colour) };
}
/** a wall that is as the building's front after all */
const asFront = (face: Face, l: Look) => {
  face.front = l.front, face.has &= ~HAS.blank & (HAS.skin - 1), face.colour = pack565(l.colour);
};

export interface HouseOut {
  walls: Walls;
  solids: Solids;
  /** small parts that matter close by only */
  low: Solids;
  /** x0, z0, x1, z1, y0, y1 of every wall one can run into (m, from the tile's corner; outside on the left) */
  stops: number[];
  /** the light its shops and signs throw on the street (`shops.ts`, GLOW numbers each) */
  glows: number[];
  names: Map<string, number[]>;
  /** a great screen hangs on this wall: no other signs there */
  taken?: (f: Plane) => boolean;
  /** where loose things may stand before it (`things/`) */
  spots?: Spots;
  /** the parts that stick out of the houses go here (`relief/`), not as plain boxes into `solids` and `low`; where a wire may take hold */
  relief?: Relief;
  hooks?: number[];
}

/**
 * One building into the streams. With the ground round it (`near`): everything that stands out, too; else the bare
 * body, without the walls nobody can see from further off.
 */
export function addBuilding(out: HouseOut, b: Building, h: Heights, life: number, near: Land | null) {
  const n = b.ring.length / 2, P = b.ring.map((v) => v / 100), A = Math.abs(area2(P)) / 2;
  const seed = Math.imul(b.ring[0] + 7919 * b.ring[1], 31) + b.height, l = lookOf(b, seed, life, A);
  const zero = b.base / 10, top = zero + b.height / 10, d = new Dice(seed ^ 0x51ed);
  const over = b.build === 3, foot = over ? zero + 5 : zero - 1.2;
  const pitched = !b.roofs.length && l.storeys <= 3 && b.height < 115 && (l.front === FRONT.siding || l.front === FRONT.mortar);
  const parapet = pitched || b.roofs.length ? 0 : l.storeys <= 2 ? 0.35 : 0.9;
  const faces: Face[] = [], len: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, L = Math.hypot(P[2 * j] - P[2 * i], P[2 * j + 1] - P[2 * i + 1]);
    len.push(L);
    faces.push(faceOf(l, b.walls[i], L, b));
  }
  // near the player the ground floors along the streets are built, not drawn: the wall starts over them
  const starts: number[] = Array(n).fill(foot), planes: Plane[] = [], shops: boolean[] = Array(n).fill(false), tops = near ? wallTops(b, P, len, zero, top) : [], masts: Side['mast'][] = [];
  if (near) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, f = new Plane(P[2 * i], P[2 * i + 1], P[2 * j], P[2 * j + 1], zero, Math.max(0.01, len[i]));
    planes.push(f);
    if (!hasFront(b, l, b.walls[i], len[i], faces[i]) || tops[i] - zero < l.ground + 0.4) continue;
    shops[i] = true;
    streetFront(out, f, b, l, b.walls[i], faces[i], foot - zero, (x, z) => h.at(x * 100, z * 100) / 100 + 0.15);
    const o = out.walls.count;
    if (!out.taken?.(f)) frontSigns(out, f, l, b.walls[i], tops[i] - zero, A);
    if (out.relief) masts[i] = standsOut(out.walls, o, f);
    // (roof pieces do not quite follow the outline: a ledge closes the slit between the two)
    if (b.roofs.length) f.box(out.solids, 0, len[i], l.ground - 0.04, l.ground + 0.1, -0.7, 0.06, paint(l.colour, STUFF.concrete, 0.8), 63);
    starts[i] = zero + l.ground, faces[i] = { ...faces[i], has: faces[i].has & ~(HAS.shop | HAS.shutter | HAS.lobby) };
  }
  if (near) buried(planes, faces, near);
  const plan = near && homely(b, l) ? planHome(b, l, planes, faces, near) : null, sides: Side[] = [];
  const relief = near ? out.relief : undefined, age = ageOf(b, l);
  let pitch: Pitch | null = null;
  if (b.roofs.length) pieces(out, b, P, faces, len, zero, starts, near !== null, l, shops, sides, masts);
  else {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (!near && hidden(b, i)) continue;
      out.walls.add(P[2 * i], P[2 * i + 1], P[2 * j], P[2 * j + 1], starts[i], top + parapet, top + parapet, zero, 0, len[i], faces[i]);
    }
    const box = pitched ? boxOf(P, A) : null;
    if (box) pitch = gable(out.solids, box, top, l, d, near !== null);
    else flatRoof(out.solids, P, top, parapet, l, near !== null, A, d, relief && !over ? { r: relief, b, age, H: top - zero } : undefined);
    if (pitch && relief) eaves(relief, out.solids, pitch, l, age);
  }
  if (over) underside(out.solids, P, foot);
  if (!near) return;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = P[2 * i], az = P[2 * i + 1], bx = P[2 * j], bz = P[2 * j + 1];
    if (!over) out.stops.push(ax, az, bx, bz, zero - 1.2, top);
    if (b.roofs.length === 0 && faces[i].has & HAS.balcony && !relief) balconies(out.solids, ax, az, bx, bz, len[i], zero, l, d, b.walls[i]);
  }
  if (!b.roofs.length) for (let i = 0; i < n; i++) sides.push({ f: planes[i], w: b.walls[i], face: faces[i], shop: shops[i], top: top - zero, mast: masts[i] });
  if (!over && relief) {
    const g = pitch;
    relieve({ ...out, relief, hooks: out.hooks ?? [] }, b, l, sides, plan, near, g && { eave: -0.15, long: (f) => {
      const v = -(f.x(f.L / 2) - g.x) * g.dz + (f.z(f.L / 2) - g.z) * g.dx, u = (f.x(f.L / 2) - g.x) * g.dx + (f.z(f.L / 2) - g.z) * g.dz, k = Math.abs(-f.nx * g.dz + f.nz * g.dx);
      return k > 0.9 ? Math.abs(v) > g.D - 0.65 : g.hip && k < 0.4 && Math.abs(u) > g.W - 0.65;
    } });
  } else if (!over) dress(out, b, l, sides, plan, near);
  const m = machineAt(b, l, planes, shops, plan, near);
  if (m) vending(out, m.f, m.u, m.y, 0.05, new Dice(seed ^ 0x77));
  if (!over) out.spots?.houses.push({ b, l, planes, shops, plan });
}

/** a wall against the next house that nobody sees from further off (a high one stands over its neighbour's roof) */
const hidden = (b: Building, wall: number) => b.walls[wall].gap <= 1 && b.height < 120;

/** how high the walls of the outline go: to the lowest of the surveyed roof pieces that end at them, where there are any */
export function wallTops(b: Building, P: number[], len: number[], zero: number, top: number): number[] {
  const n = len.length, out = new Array<number>(n).fill(Infinity);
  if (!b.roofs.length) return out.fill(top);
  let least = Infinity;
  /** from (x, z) to the stretch a → a + (ux, uz)·l */
  const off = (x: number, z: number, ax: number, az: number, ux: number, uz: number, l: number) => {
    const t = Math.min(l, Math.max(0, (x - ax) * ux + (z - az) * uz));
    return Math.hypot(x - ax - ux * t, z - az - uz * t);
  };
  for (const r of b.roofs) for (let i = 0, m = r.ring.length / 2; i < m; i++) {
    const j = (i + 1) % m, ax = r.ring[2 * i] / 100, az = r.ring[2 * i + 1] / 100, bx = r.ring[2 * j] / 100, bz = r.ring[2 * j + 1] / 100, L = Math.hypot(bx - ax, bz - az);
    const y = zero + Math.min(r.y.length > 1 ? r.y[i] : r.y[0], r.y.length > 1 ? r.y[j] : r.y[0]) / 10;
    least = Math.min(least, y);
    for (let k = 0; k < n; k++) {
      // (a step of a few decimetres in the outline is no wall of its own)
      if (y >= out[k] || L < Math.min(1.5, len[k] * 0.3) || len[k] < 0.1) continue;
      const q = (k + 1) % n, ux = (P[2 * q] - P[2 * k]) / len[k], uz = (P[2 * q + 1] - P[2 * k + 1]) / len[k];
      if ((ux * (bx - ax) + uz * (bz - az)) / L < 0.9) continue;
      const wall = off((ax + bx) / 2, (az + bz) / 2, P[2 * k], P[2 * k + 1], ux, uz, len[k]), edge = off((P[2 * k] + P[2 * q]) / 2, (P[2 * k + 1] + P[2 * q + 1]) / 2, ax, az, (bx - ax) / L, (bz - az) / L, L);
      if (Math.min(wall, edge) < 0.6) out[k] = y;
    }
  }
  return out.map((y) => (y === Infinity ? least : y));
}

/** surveyed roof pieces: each an upright block; its walls only where the piece beside it is lower or there is none */
function pieces(out: HouseOut, b: Building, P: number[], faces: Face[], len: number[], zero: number, starts: number[], near: boolean, l: Look, shops: boolean[], sides: Side[], masts: Side['mast'][]) {
  const n = P.length / 2, key = (x: number, z: number) => Math.round(x) * 20011 + Math.round(z);
  const edges = new Map<string, number>();
  const heightAt = (r: { ring: number[]; y: number[] }, i: number) => zero + (r.y.length > 1 ? r.y[i] : r.y[0]) / 10;
  for (const r of b.roofs) for (let i = 0, m = r.ring.length / 2; i < m; i++) {
    const j = (i + 1) % m;
    edges.set(key(r.ring[2 * j], r.ring[2 * j + 1]) + ':' + key(r.ring[2 * i], r.ring[2 * i + 1]), Math.min(heightAt(r, i), heightAt(r, j)));
  }
  const top = paint(ROOFS[Math.floor(hash(l.seed, 3) * ROOFS.length)], STUFF.membrane, 1.6), flat = paint('#8b8d8c', STUFF.membrane, 0.9);
  for (const r of b.roofs) {
    const m = r.ring.length / 2, Q = r.ring.map((v) => v / 100), y = Array.from({ length: m }, (_, i) => heightAt(r, i));
    const level = r.y.length === 1, wide = Math.abs(area2(Q)) / 2;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m, L = Math.hypot(Q[2 * j] - Q[2 * i], Q[2 * j + 1] - Q[2 * i + 1]);
      if (L < 0.08) continue;
      const beside = edges.get(key(r.ring[2 * i], r.ring[2 * i + 1]) + ':' + key(r.ring[2 * j], r.ring[2 * j + 1]));
      if (beside !== undefined && beside >= Math.max(y[i], y[j]) - 0.05) continue;
      // which wall of the outline it is: the nearest running the same way
      let f = 0, best = Infinity;
      const mx = (Q[2 * i] + Q[2 * j]) / 2, mz = (Q[2 * i + 1] + Q[2 * j + 1]) / 2, dx = (Q[2 * j] - Q[2 * i]) / L, dz = (Q[2 * j + 1] - Q[2 * i + 1]) / L;
      for (let k = 0; k < n; k++) {
        const q = (k + 1) % n, ex = P[2 * q] - P[2 * k], ez = P[2 * q + 1] - P[2 * k + 1], el = len[k] || 1, dot = (ex * dx + ez * dz) / el;
        if (dot < 0.7) continue;
        const t = Math.min(1, Math.max(0, ((mx - P[2 * k]) * ex + (mz - P[2 * k + 1]) * ez) / el / el)), dist = Math.hypot(P[2 * k] + ex * t - mx, P[2 * k + 1] + ez * t - mz) - dot;
        if (dist < best) (best = dist), (f = k);
      }
      if (!near && hidden(b, f) && beside === undefined) continue;
      const face = { ...faces[f], bays: Math.max(1, Math.round(L / l.bay)) };
      // (a wall set back from the outline has no shop in it)
      if (best > 0.6) face.has &= ~(HAS.shop | HAS.lobby | HAS.shutter), face.front === FRONT.blank && L > 4 && asFront(face, l);
      // (a tower has windows on every side, whatever stands at its foot)
      if (y[i] - zero > 45 && L > 4) asFront(face, l);
      const rim = level && wide > 12 ? 0.5 : 0;
      if (near && out.relief && rim && y[i] - zero < 120) coping(out.solids, new Plane(Q[2 * i], Q[2 * i + 1], Q[2 * j], Q[2 * j + 1], 0, L), y[i] + rim, COPE, 0.22);
      if (near && beside === undefined && best < 0.6 && L > 1.3) sides.push({ f: new Plane(Q[2 * i], Q[2 * i + 1], Q[2 * j], Q[2 * j + 1], zero, L), w: b.walls[f], face, shop: shops[f], top: Math.min(y[i], y[j]) - zero, mast: masts[f] });
      out.walls.add(Q[2 * i], Q[2 * i + 1], Q[2 * j], Q[2 * j + 1], beside !== undefined ? beside - 0.1 : best > 0.6 && b.build !== 3 ? zero - 1.2 : starts[f], y[i] + rim, y[j] + rim, zero, 0, L, face);
    }
    if (near && out.relief && level && wide > 40 && b.build !== 3) {
      const box = boxOf(Q, wide, 0.5), own = Math.max(1, Math.round((y[0] - zero) / l.storey));
      if (box) rooftop(out.relief, out.solids, Q, y[0], 0.5, b, { ...l, storeys: Math.min(own, l.storeys) }, wide, ageOf(b, l), box, within, y[0] - zero);
    }
    const t = ears(Q), o = out.solids.count, c = level ? flat : top;
    // the slope of a piece that does not lie level: from three of its corners
    let nx = 0, ny = 1, nz = 0;
    if (!level && t.length) {
      let size = 0;
      for (let q = 0; q < t.length; q += 3) {
        const [a, e, g] = [t[q], t[q + 1], t[q + 2]];
        const ux = Q[2 * e] - Q[2 * a], uy = y[e] - y[a], uz = Q[2 * e + 1] - Q[2 * a + 1], vx = Q[2 * g] - Q[2 * a], vy = y[g] - y[a], vz = Q[2 * g + 1] - Q[2 * a + 1];
        const x = uy * vz - uz * vy, w = uz * vx - ux * vz, z = ux * vy - uy * vx, len2 = Math.hypot(x, w, z);
        if (len2 > size) (size = len2), (nx = x / len2), (ny = w / len2), (nz = z / len2);
      }
      if (ny < 0) (nx = -nx), (ny = -ny), (nz = -nz);
    }
    for (let i = 0; i < m; i++) out.solids.vertex(Q[2 * i], y[i], Q[2 * i + 1], nx, ny, nz, c);
    for (let q = 0; q < t.length; q += 3) out.solids.index.push3(o + t[q], o + t[q + 2], o + t[q + 1]);
  }
}

const COPE = paint('#a2a5a5', STUFF.metal);
function flatRoof(s: Solids, P: number[], top: number, parapet: number, l: Look, near: boolean, A: number, d: Dice, on?: { r: Relief; b: Building; age: number; H: number }) {
  const t = ears(P), n = P.length / 2, o = s.count, c = paint(d.pick(['#8f918f', '#a3a49f', '#7d8580', '#96948c']), STUFF.membrane);
  for (let i = 0; i < n; i++) s.vertex(P[2 * i], top, P[2 * i + 1], 0, 1, 0, c);
  for (let q = 0; q < t.length; q += 3) s.index.push3(o + t[q], o + t[q + 2], o + t[q + 1]);
  if (!near) return;
  // the parapet's inside and its coping
  const wall = paint(l.colour, STUFF.plaster, 0.8), cope = paint('#8d9092', STUFF.metal), w = 0.2;
  if (parapet > 0) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = P[2 * i], az = P[2 * i + 1], bx = P[2 * j], bz = P[2 * j + 1], L = Math.hypot(bx - ax, bz - az);
    if (L < 0.4) continue;
    // inwards: the right-hand side of a → b
    const ix = (-(bz - az) / L) * w, iz = ((bx - ax) / L) * w, y = top + parapet;
    s.quad([ax + ix, top, az + iz], [bx + ix, top, bz + iz], [bx + ix, y, bz + iz], [ax + ix, y, az + iz], wall);
    if (on) coping(s, new Plane(ax, az, bx, bz, 0, L), y, COPE);
    else s.quad([ax + ix, y, az + iz], [bx + ix, y, bz + iz], [bx, y, bz], [ax, y, az], cope);
  }
  if (on) {
    const box = A > 30 ? boxOf(P, A, 0.5) : null;
    if (box) rooftop(on.r, s, P, top, parapet, on.b, l, A, on.age, box, within, on.H);
    return;
  }
  if (A > 45 && l.storeys >= 3) plant(s, P, top, l, d, A);
}

/** what stands on a flat roof: the stair and lift head, tanks, condensers, an aerial */
function plant(s: Solids, P: number[], top: number, l: Look, d: Dice, A: number) {
  const box = boxOf(P, A, 0.5);
  if (!box) return;
  const { x, z, w, d: depth, dx, dz } = box, grey = paint('#a7abab', STUFF.metal), white = paint('#d5d6d2', STUFF.metal), body = paint(l.colour, STUFF.plaster, 0.92);
  /** a box `a` × `b` × `h` somewhere on the roof: where all of it stands on the outline (an L has an empty corner), or null */
  const put = (reach: number, a: number, b: number, h: number, c: Paint) => {
    for (let go = 0; go < 7; go++) {
      const u = d.range(-reach, reach) * (w / 2 - a / 2 - 0.8), v = d.range(-reach, reach) * (depth / 2 - b / 2 - 0.8), px = x + dx * u - dz * v, pz = z + dz * u + dx * v;
      if (![[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 1], [0, -1], [1, 0], [-1, 0]].every(([i, j]) => within(P, px + dx * i * (a / 2 + 0.4) - dz * j * (b / 2 + 0.4), pz + dz * i * (a / 2 + 0.4) + dx * j * (b / 2 + 0.4)))) continue;
      s.box(px, pz, top, top + h, a, b, dx, dz, c);
      return [px, pz, top + h];
    }
    return null;
  };
  const m = Math.min(w, depth);
  if (m < 4) return;
  const head = put(1, Math.min(4.2, m * 0.5), Math.min(3.2, m * 0.45), d.range(2.4, 3.4), body);
  if (head && l.storeys >= 4 && d.chance(0.6)) {
    // (the water tank, on a low frame on the stair head)
    const r = Math.min(1.3, m * 0.14), y = head[2] + 0.22;
    for (const q of [-0.6, 0.6]) s.box(head[0] - dz * r * q, head[1] + dx * r * q, head[2], y, r * 2, 0.16, dx, dz, grey);
    if (d.chance(0.5)) s.tube(head[0], head[1], y, y + r * 1.7, r, r, 12, paint('#c9cdca', STUFF.metal));
    else s.box(head[0], head[1], y, y + 1.9, r * 2, r * 2, dx, dz, white);
  }
  const units = Math.min(9, Math.floor(A / 60) + (l.life > 0.5 ? 2 : 0));
  for (let i = 0; i < units; i++) put(1, d.range(0.9, 1.6), d.range(0.7, 1), d.range(1, 1.9), d.chance(0.7) ? white : grey);
  if (d.chance(0.35)) {
    const q = put(0.8, 0.3, 0.3, 0.3, grey);
    if (q) s.tube(q[0], q[1], top, top + d.range(3.5, 7), 0.045, 0.03, 5, grey, false);
  }
}
/** whether a place lies in an outline */
const within = (P: number[], x: number, z: number) => {
  let inside = false;
  for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) if (P[i + 1] > z !== P[j + 1] > z && x < ((P[j] - P[i]) * (z - P[i + 1])) / (P[j + 1] - P[i + 1]) + P[i]) inside = !inside;
  return inside;
};

interface Box {
  x: number;
  z: number;
  /** along (dx, dz) and across */
  w: number;
  d: number;
  dx: number;
  dz: number;
  fill: number;
}
/** the smallest box round an outline that lies along one of its walls */
/** where signs stand out over the street among the walls' faces from `from` on: x, z (m) */
function standsOut(w: Walls, from: number, f: Plane): Side['mast'] {
  const p = w.pos.a, x0 = f.x(0), z0 = f.z(0);
  let x = 0, z = 0, n = 0;
  for (let i = 3 * from; i < 3 * w.count; i += 3) if ((p[i] - x0) * f.nx + (p[i + 2] - z0) * f.nz > 0.55) (x += p[i]), (z += p[i + 2]), n++;
  return n ? [x / n, z / n] : undefined;
}
export function boxOf(P: number[], A: number, least = 0.76): Box | null {
  let best: Box | null = null, size = Infinity;
  const n = P.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, L = Math.hypot(P[2 * j] - P[2 * i], P[2 * j + 1] - P[2 * i + 1]);
    if (L < 1.5) continue;
    const dx = (P[2 * j] - P[2 * i]) / L, dz = (P[2 * j + 1] - P[2 * i + 1]) / L;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let k = 0; k < n; k++) {
      const u = P[2 * k] * dx + P[2 * k + 1] * dz, v = -P[2 * k] * dz + P[2 * k + 1] * dx;
      (u0 = Math.min(u0, u)), (u1 = Math.max(u1, u)), (v0 = Math.min(v0, v)), (v1 = Math.max(v1, v));
    }
    const a = (u1 - u0) * (v1 - v0);
    if (a >= size) continue;
    const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
    size = a;
    best = { x: um * dx - vm * dz, z: um * dz + vm * dx, w: u1 - u0, d: v1 - v0, dx, dz, fill: A / a };
  }
  return best && best.fill >= least ? best : null;
}

/** a house's roof over the box round it: gable or hip, with eaves */
function gable(s: Solids, b: Box, top: number, l: Look, d: Dice, near: boolean): Pitch {
  let { w, d: depth, dx, dz } = b;
  if (w < depth) [w, depth, dx, dz] = [depth, w, -dz, dx];
  const e = near ? 0.45 : 0.4, W = w / 2 + e, D = depth / 2 + e, slope = d.range(0.36, 0.52), rise = D * slope, y = top - 0.12, hip = d.chance(0.4) && w > depth * 1.15;
  const colour = d.pick(ROOFS), tiled = d.chance(0.55), c = paint(colour, tiled ? STUFF.roofTile : STUFF.metal, 1.5), under = paint('#b9b2a4', STUFF.wood), end = paint(l.colour, STUFF.siding);
  const p = (u: number, v: number, q: number): [number, number, number] => [b.x + dx * u - dz * v, q, b.z + dz * u + dx * v];
  const R = hip ? Math.max(0.3, W - D) : W, ridge = y + rise;
  // the two long slopes (v < 0 lies on the left of the direction)
  s.quad(p(-W, D, y), p(W, D, y), p(R, 0, ridge), p(-R, 0, ridge), c);
  s.quad(p(W, -D, y), p(-W, -D, y), p(-R, 0, ridge), p(R, 0, ridge), c);
  if (hip) {
    s.tri(p(W, D, y), p(W, -D, y), p(R, 0, ridge), c);
    s.tri(p(-W, -D, y), p(-W, D, y), p(-R, 0, ridge), c);
  } else {
    const g = w / 2 + 0.02, k = depth / 2, up = y + rise * (1 - k / D);
    // gable ends, two centimetres before the walls they reach down over (in the walls' own plane the two showed through each other)
    for (const q of [1, -1]) {
      const a = p(q * g, q * k, top - 0.3), f = p(q * g, -q * k, top - 0.3);
      s.quad(a, f, p(q * g, -q * k, up - 0.02), p(q * g, q * k, up - 0.02), end);
      s.tri(p(q * g, q * k, up - 0.02), p(q * g, -q * k, up - 0.02), p(q * g, 0, ridge - 0.03), end);
    }
  }
  const laid: Pitch = { x: b.x, z: b.z, dx, dz, W, D, y, ridge, hip, R, tiled, colour };
  if (!near) return laid;
  // the eaves' edge and underside
  const t = 0.16, ring: [number, number][] = [[-W, D], [W, D], [W, -D], [-W, -D]];
  for (let i = 0; i < 4; i++) {
    if (!hip && i % 2) continue;
    const [au, av] = ring[i], [bu, bv] = ring[(i + 1) % 4];
    s.quad(p(au, av, y - t), p(bu, bv, y - t), p(bu, bv, y), p(au, av, y), c);
  }
  s.quad(p(-W, -D, y - t), p(W, -D, y - t), p(W, D, y - t), p(-W, D, y - t), under);
  return laid;
}

function underside(s: Solids, P: number[], y: number) {
  const t = ears(P), o = s.count, c = paint('#8a8a86', STUFF.concrete, 0.8);
  for (let i = 0; i < P.length / 2; i++) s.vertex(P[2 * i], y, P[2 * i + 1], 0, -1, 0, c);
  for (let q = 0; q < t.length; q += 3) s.index.push3(o + t[q], o + t[q + 1], o + t[q + 2]);
}

/** the balconies of a block of flats along one wall: a slab and a breast wall per storey, screens between the flats */
function balconies(s: Solids, ax: number, az: number, bx: number, bz: number, L: number, zero: number, l: Look, d: Dice, w: Wall) {
  // (seen from outside, u runs from b to a)
  const dx = (ax - bx) / L, dz = (az - bz) / L, nx = -dz, nz = dx;
  // the outside is on the left of a → b
  const ox = (bz - az) / L, oz = -(bx - ax) / L;
  void nx, void nz;
  const deep = Math.min(1.35, w.gap >= 4 ? 1.35 : 0.9), first = 1, slab = paint('#b7b3aa', STUFF.concrete), solid = d.chance(0.45);
  const front = solid ? paint(l.colour, STUFF.tile, 0.95) : paint('#7f8b90', STUFF.glass), rail = paint('#9aa0a2', STUFF.metal), screen = paint('#cfcfc8', STUFF.metal);
  const m = 0.35, len = L - 2 * m;
  for (let f = first; f < l.storeys; f++) {
    const y = zero + l.ground + (f - 1) * l.storey, cx = (ax + bx) / 2 + (ox * deep) / 2, cz = (az + bz) / 2 + (oz * deep) / 2;
    s.box(cx, cz, y - 0.16, y + 0.02, len, deep, dx, dz, slab, 0b111111);
    // the breast wall stands on the slab's outer edge
    const fx = (ax + bx) / 2 + ox * (deep - 0.06), fz = (az + bz) / 2 + oz * (deep - 0.06);
    s.box(fx, fz, y + 0.02, y + (solid ? 1.12 : 0.98), len, 0.1, dx, dz, front, 0b011111);
    if (!solid) s.box(fx, fz, y + 1.08, y + 1.14, len, 0.07, dx, dz, rail, 0b111111);
    for (const q of [1, -1]) s.box((ax + bx) / 2 + dx * q * (len / 2 - 0.05) + (ox * deep) / 2, (az + bz) / 2 + dz * q * (len / 2 - 0.05) + (oz * deep) / 2, y + 0.02, y + 1.1, 0.1, deep, dx, dz, front, 0b011111);
    const flats = Math.max(1, Math.round(L / (l.bay * 2)));
    for (let k = 1; k < flats; k++) {
      const u = (k / flats - 0.5) * L;
      s.box((ax + bx) / 2 + dx * u + (ox * deep) / 2, (az + bz) / 2 + dz * u + (oz * deep) / 2, y + 0.02, y + Math.min(2.2, l.storey - 0.4), 0.05, deep - 0.12, dx, dz, screen, 0b000011);
    }
  }
}
export { linear };
