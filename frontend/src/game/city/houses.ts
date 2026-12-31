// Buildings from their survey: outline, height, storeys, use and what every wall looks at. Walls are single faces that
// carry the building's grid of bays and storeys along; the windows, their frames, rooms and lights are drawn into them
// by the facade's shader (`facade.ts`). What stands out from a wall or on a roof (balconies, parapets, plant, roofs of
// houses) is built here, near the player only. DOM-free, runs in the city's workers.
import { USE, type Building, type Wall } from './format';
import { CLAD, TOWER, TOWERS, cladOf, coverOf, plainClad, sideOf, towerKey, type Clad } from './cladding';
import { addRoof } from './squares';
import { STATIONS } from './stations';
import type { StreetOut } from './street';
import { FRONT, GALLERY, HAS, SHEETING, SKIN } from './fronts';
import type { Heights } from './ground';
import type { Drape } from './glazing';
import { Dice, Floats, Fours, Ints, STUFF, Solids, area2, ears, hash, linear, paint, small, type Buffers, type Paint, type V3 } from './mesh';
import { plainService } from './doorThresholds';
import { relieve, ageOf } from './relief/relieve';
import type { Relief } from './relief/parts';
import { coping, guardrail, eaves, rooftop, type Pitch } from './relief/roofs';
import { buried, dress, groundUnits, homely, machineAt, planHome, vending, type HomeOut, type Land, type Side } from './homes';
import { addMasts } from './redlamps';
import { addHalc } from './halc';
import { escapeLanding } from './halcService';
import { isHalc } from './halcPlan';
import { addLTower } from './lTower';
import { isLTower } from './lTowerPlan';
import { addNomura } from './nomura';
import { isNomura } from './nomuraPlan';
import { addSompo } from './sompo';
import { isSompo } from './sompoPlan';
import { isCocoon } from './cocoonShape';
import { addCocoon } from './cocoon';
import { addTochoDeck } from './tochoDeck';
import { isTochoDeck } from './tochoLink';
import { eastLink } from './eastLinkPlan';
import { addEastLink } from './eastLinks';
import { assemblyHall } from './tochoPlan';
import { addAssembly } from './tochoAssembly';
import { isKeio, keioScreen, keioWing, oldKeio } from './keioPlan';
import { addKeioWing } from './keioWing';
import { addKeioScreen } from './keioPortico';
import { addKeio } from './keio';
import { addWing, wingOf } from './tochoWings';
import { addChuoWall, chuoTower } from './chuo';
import { addPavilionEaves, isChuoPavilion, pavilionPane, pavilionRoof } from './chuoPavilion';
import { crown, glassStrip, seenFrom, sideBoard } from './bigBoards';
import { eastFacade, eastStair } from './eastStation';
import { southFacade, southOpening } from './southStation';
import { addWestStation, isWestStation, WEST_SIDES } from './westStation';
import { addWestLink, LINK_SOFFIT, westLink } from './westStationLink';
import { addWestStore } from './westStore';
import { isWestStore, STORE_CLAD, storeEnd, STORE_SIDES } from './westStorePlan';
import { cinemaFront, displayTower, hasDisplay, RECESS } from './cinema';
import { addYasukuni, arcadeDeck, distantSigns, yasukuniLot } from './yasukuni';
import { addDepartment, departmentSide, departmentStands, isDepartment } from './department';
import { addHut, hutOf } from './huts';
import { addMarue, marueLot } from './marue';
import { addSoutheast, southeastFaces } from './southeast';
import { addCornerStore, isCornerStore } from './oiwake';
import { addCentre } from './gyoen';
import { gyoenCentre } from './gyoenLot';
import { addGyoenCrossing, gyoenCrossing } from './gyoenCrossing';
import { addNarukoFront } from './narukoFront';
import { isNarukoFront } from './narukoFrontPlan';
import { addFrontTower } from './frontTower';
import { isFrontTower } from './frontTowerPlan';
import { addGrandTower } from './grandTower';
import { grandLot } from './grandTowerPlan';
import { addNichome } from './nichome';
import { nichome } from './nichomeLot';
import { addYotsuya } from './yotsuya';
import { yotsuya } from './yotsuyaLot';
import { addFireMuseum } from './fireMuseum';
import { fireMuseum } from './fireMuseumLot';
import { boxOf, openRoof, roofPlan, type RoofPart } from './roofPlan';
import { CASE, MAKE } from './signs';
import { guardWest } from './guardWest';
import { entranceShops } from './omoidePlan';
import { firstCounter } from './omoideShops';
import { Plane, frontSigns, hasFront, streetFront, type FrontOut } from './shops';
import type { Spots } from './things/spots';

export class Walls {
  readonly pos = new Floats(1 << 14);
  private readonly nor = new Fours(Int8Array, 1 << 14);
  /** u, v (m), the wall's length and its height there (its top may slope) */
  readonly wall = new Floats(1 << 14);
  /** front, seed (0 … 4095), bays and cladding, storeys and what else the wall is like (`packed`) */
  readonly face = new Floats(1 << 14);
  /** height of the ground floor and of the others (m), HAS bits, colour packed 5:6:5 */
  readonly grid = new Floats(1 << 14);
  readonly index = new Ints(1 << 13);
  /** what rooms lie behind its fronts of glass (`rooms/fronts.ts` `FRONT_NUMBERS`) */
  readonly fronts: number[] = [];
  get count() {
    return this.pos.n / 3;
  }
  /** a wall from a to b (outside on the left), between two heights at either end; `v0` = the storeys' zero */
  add(ax: number, az: number, bx: number, bz: number, y0: number, y1a: number, y1b: number, zero: number, u0: number, L: number, f: Face) {
    const l = Math.hypot(bx - ax, bz - az), lift = f.lift && f.has & HAS.home ? f.lift : 0;
    if (l < 0.05 || (y1a <= y0 && y1b <= y0)) return;
    zero += lift;
    const nx = (bz - az) / l, nz = -(bx - ax) / l, o = this.count, Ha = y1a - zero, Hb = y1b - zero;
    // (seen from outside b is on the left: u runs from b to a)
    const ub = u0, ua = u0 + l, [bays, storeys] = packed(f);
    this.pos.push3(bx, y0, bz), this.pos.push3(ax, y0, az), this.pos.push3(ax, y1a, az), this.pos.push3(bx, y1b, bz);
    this.wall.push4(ub, y0 - zero, L, Hb), this.wall.push4(ua, y0 - zero, L, Ha), this.wall.push4(ua, Ha, L, Ha), this.wall.push4(ub, Hb, L, Hb);
    for (let i = 0; i < 4; i++) {
      this.nor.push(Math.round(127 * nx), 0, Math.round(127 * nz), 0);
      this.face.push4(f.front, f.seed, bays, storeys);
      this.grid.push4(f.ground - lift, f.storey, f.has, f.colour);
    }
    this.index.push3(o, o + 1, o + 2);
    this.index.push3(o, o + 2, o + 3);
  }
  /** the underside of a gallery's floor along the wall `f`, from u0 to u1, `deep` m out of it */
  ceiling(f: Plane, u0: number, u1: number, y: number, deep: number, face: Face) {
    const [bays, storeys] = packed(face);
    this.plate([f.p(u0, y, deep), f.p(u1, y, deep), f.p(u1, y, 0), f.p(u0, y, 0)], [[u0, deep, f.L, 0], [u1, deep, f.L, 0], [u1, 0, f.L, 0], [u0, 0, f.L, 0]], [FRONT.gallery, face.seed, bays, storeys], [face.ground, face.storey, 0, pack565('#c3c0b8')]);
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
  /** a wall that leans back: any flat outline (x, z in `Q`, heights in `y`) in triangles `t`, looking along (nx, ny, nz); bays and storeys run over it as over the others */
  lean(Q: readonly number[], y: readonly number[], t: readonly number[], [nx, ny, nz]: V3, zero: number, bay: number, f: Face) {
    const l = Math.hypot(nx, nz), n = Q.length / 2, o = this.count, along = Array.from({ length: n }, (_, i) => (Q[2 * i] * nz - Q[2 * i + 1] * nx) / l), from = Math.min(...along), L = Math.max(...along) - from, H = Math.max(...y) - zero, [bays, storeys] = packed({ ...f, bays: Math.max(1, Math.round(L / bay)), corners: 0 });
    for (let i = 0; i < n; i++) {
      this.pos.push3(Q[2 * i], y[i], Q[2 * i + 1]), this.nor.push(Math.round(127 * nx), Math.round(127 * ny), Math.round(127 * nz), 0);
      this.wall.push4(along[i] - from, y[i] - zero, L, H), this.face.push4(f.front, f.seed, bays, storeys), this.grid.push4(f.ground, f.storey, f.has, f.colour);
    }
    for (let q = 0; q < t.length; q += 3) this.index.push3(o + t[q], o + t[q + 2], o + t[q + 1]);
  }
  /** A panel on a curved wall. Keep the bays and the storeys of the
   * whole wall across changes of normal between adjoining panels. */
  panel(p: readonly V3[], u0: number, v0: number, u1: number, v1: number, L: number, H: number, f: Face) {
    const [bays, storeys] = packed(f);
    this.plate(p, [[u0, v0, L, H], [u1, v0, L, H], [u1, v1, L, H], [u0, v1, L, H]], [f.front, f.seed, bays, storeys], [f.ground, f.storey, f.has, f.colour]);
  }
  /** a cell (u0, v0, u1, v1) of the signs' pictures, lit by `lit`, built as `s` says (`boardLook.ts` draws it) */
  board(a: V3, b: V3, c: V3, d: V3, [u0, v0, u1, v1]: readonly [number, number, number, number], lit: number, s: Board = {}) {
    // (its size and the place on it in metres: a sign may be put together from several of these)
    const w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]), x0 = s.x0 ?? 0, x1 = x0 + w;
    this.plate([a, b, c, d], [[u0, v0, x0, 0], [u1, v0, x1, 0], [u1, v1, x1, h], [u0, v1, x0, h]], [FRONT.board, s.seed ?? 0, lit, (s.make ?? (lit > 0 ? MAKE.box : MAKE.plate)) + 8 * (s.box ?? CASE.dark)], [s.W ?? w, h, s.wear ?? 0.4, s.tint ?? 0]);
  }
  /** a scrap of paper or tape: four corners, each with its place in the signs' pictures */
  scrap(p: readonly V3[], uv: readonly (readonly [number, number])[], seed: number, wear: number) {
    this.plate(p, uv.map(([u, v], i) => [u, v, i === 1 || i === 2 ? 0.2 : 0, i > 1 ? 0.2 : 0]), [FRONT.board, seed, 0, MAKE.vinyl + 8 * CASE.white], [0.2, 0.2, wear, 0]);
  }
  /**
   * A painted plate that sends headlights back to them, cut to an outline: its points (m) with their places in the
   * pictures, counter-clockwise as seen from the front, all facing (nx, 0, nz).
   */
  sheet(pts: readonly V3[], uv: readonly (readonly [number, number])[], nx: number, nz: number) {
    const o = this.count, n = pts.length;
    for (let i = 0; i < n; i++) {
      this.pos.push3(pts[i][0], pts[i][1], pts[i][2]), this.nor.push(Math.round(127 * nx), 0, Math.round(127 * nz), 0);
      this.wall.push4(uv[i][0], uv[i][1], 0, 0), this.face.push4(FRONT.board, 0, SHEETING, MAKE.sheet), this.grid.push4(1, 1, 0, 0);
    }
    for (let i = 1; i + 1 < n; i++) this.index.push3(o, o + i, o + i + 1);
  }
  /**
   * A piece of a shop's front, `w` × `h` m in all from the pavement to the lintel: glass from (u0, v0) to (u1, v1) on it, room `cell`
   * behind it, made as `pane` says (`glazing.ts` `PANE`); `door`: the way in: its middle and width (m), 1 where it stands open.
   */
  pane(a: V3, b: V3, c: V3, d: V3, [u0, v0, u1, v1]: readonly [number, number, number, number], w: number, h: number, seed: number, cell: number, pane: number, light: number, door: readonly [number, number, number] = [0, 0, 0]) {
    this.plate([a, b, c, d], [[u0, v0, w, h], [u1, v0, w, h], [u1, v1, w, h], [u0, v1, w, h]], [FRONT.pane, seed, cell, pane], [light, ...door]);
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
/** how a sign is built: `MAKE`, `CASE`; a number for its accidents, how weathered it is (0 … 1); the whole sign's width and where this piece of it begins (m) */
export interface Board {
  make?: number;
  box?: number;
  seed?: number;
  wear?: number;
  W?: number;
  x0?: number;
  /** its colouring (`signs.ts` `TINT`) */
  tint?: number;
}
export interface Face {
  /** m the ground before this wall lies over the house's zero, where its windows down there are the lower for it (`buried`) */
  lift?: number;
  front: number;
  seed: number;
  bays: number;
  storeys: number;
  ground: number;
  storey: number;
  has: number;
  colour: number;
  /** its cladding (`cladding.ts`; none said: the front's usual one), its ground floor's and that one's colour (`UNDER` + 1; 0: as over it) */
  clad?: number;
  under?: number;
  tone?: number;
  /** how far the next house is (`Wall.gap`), how old it looks (0 … 7) */
  gap?: number;
  age?: number;
  /** where another wall meets it at an inner corner: 1 at its left end as seen from outside, 2 at its right */
  corners?: number;
  /** a roof stands out over it: no rain comes down from its top */
  eaves?: boolean;
}
/** bays + 512·(cladding + 32·the ground floor's); storeys + 128·(gap + 8·(corners + 4·(age + 8·(tone + 32·eaves)))): `unpack` in `wallFace.ts` */
export function packed(f: Face): [number, number] {
  const clad = f.clad ?? plainClad(f.front, f.has), under = f.under ?? clad;
  return [Math.min(511, f.bays) + 512 * (clad + 32 * under), Math.min(127, f.storeys) + 128 * ((f.gap ?? 5) + 8 * ((f.corners ?? 0) + 4 * ((f.age ?? 3) + 8 * ((f.tone ?? 0) + (f.eaves ? 32 : 0)))))];
}
export const pack565 = (hex: string) => {
  const v = parseInt(hex.slice(1), 16);
  return ((v >> 19) << 11) | (((v >> 10) & 63) << 5) | ((v >> 3) & 31);
};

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
  /** what its walls are clad with (`colour` is this one's), how old it looks (0 … 7) */
  clad: Clad;
  age: number;
  /** over `TOWER` m */
  high: boolean;
}

/** What a building looks like: from its use, height, storeys, size and quarter. */
export function lookOf(b: Building, seed: number, life: number, A: number): Look {
  // (the surveyed height is a middle one: a tower on a wide podium has roofs far over it)
  const d = new Dice(seed), H = Math.max(b.height, ...b.roofs.map((r) => Math.max(...r.y))) / 10, tall = H > 45;
  let n = b.storeys || Math.max(1, Math.round(H / (b.use === USE.house ? 2.9 : 3.5)));
  // (a storey between 2.5 and 5.5 m: what the survey counts and measures do not always agree)
  if (H / n > 5.5) n = Math.max(1, Math.round(H / 4.4));
  if (H / n < 2.5) n = Math.max(1, Math.floor(H / 2.8));
  let front: number, bay = 3.2, balcony = false, extra = 0.6;
  switch (b.use) {
    case USE.house:
      front = b.build === 0 && d.chance(0.45) ? FRONT.mortar : n <= 3 ? FRONT.siding : FRONT.small;
      bay = d.range(2.3, 3.1), extra = 0;
      break;
    case USE.flats:
      front = b.build === 0 || (n <= 2 && A < 260) ? (d.chance(0.35) ? FRONT.mortar : FRONT.siding) : d.chance(0.16) ? FRONT.small : FRONT.flats;
      // (a wing of a storey or two at the foot of a block, which the survey counts as high as the block: of the block's own kind, no cottage)
      if (b.storeys > 3 && n <= 2 && b.build !== 0 && front !== FRONT.flats) front = FRONT.small;
      balcony = front === FRONT.flats, bay = balcony ? d.range(5.6, 7.2) / 2 : 2.9, extra = 0.2;
      break;
    case USE.mixed:
      front = n <= 2 && b.build !== 2 ? FRONT.mortar : n >= 5 && d.chance(0.45) ? FRONT.flats : FRONT.mixed;
      balcony = front === FRONT.flats, bay = balcony ? 3.1 : d.range(2.2, 3.4), extra = 0.7;
      break;
    case USE.hotel:
      front = FRONT.hotel, bay = d.range(2.6, 3.3), extra = 1.2;
      break;
    case USE.shop:
      front = A > 900 && n >= 5 ? FRONT.store : FRONT.mixed, bay = d.range(2.4, 4.2), extra = 0.8;
      break;
    case USE.school: case USE.public:
      // (a hospital's wing, a ward's office, a university's house of laboratories are office houses as often as not; a school is a school)
      front = b.use === USE.public && n > 6 ? FRONT.office : n >= 3 && hash(seed, 78) < (b.use === USE.public ? 0.55 : n >= 5 ? 0.45 : 0.12) ? (hash(seed, 79) < 0.3 ? FRONT.ribbon : hash(seed, 79) < 0.75 ? FRONT.office : FRONT.mixed) : FRONT.school, bay = d.range(2.8, 3.8), extra = 0.3;
      break;
    case USE.factory: case USE.works: case USE.transport:
      front = b.use === USE.transport && A > 1500 ? FRONT.concrete : FRONT.works, bay = d.range(3.4, 5);
      break;
    case USE.office:
      front = tall ? (d.chance(0.7) ? FRONT.curtain : FRONT.office) : n >= 8 && A > 500 ? d.pick([FRONT.curtain, FRONT.ribbon, FRONT.office, FRONT.ribbon]) : d.pick([FRONT.ribbon, FRONT.office, FRONT.office, FRONT.mixed]);
      bay = tall ? 1.6 : d.range(1.8, 3.4), extra = tall ? 2 : 0.6;
      break;
    default:
      // (nobody knows what it is; what is larger than a house, or stands in the middle of the town, is no cottage)
      front = tall ? FRONT.curtain : n <= 2 ? (A > (life > 0.45 ? 120 : 260) ? FRONT.works : FRONT.siding) : FRONT.mixed;
  }
  const own = Math.floor(hash(seed, 77) * 4096), high = H > TOWER, known = high ? TOWERS[towerKey(H, A)] : undefined;
  // (at that height nothing has the front of a school, a car park or a small house)
  if (known) (front = known.front), (bay = known.bay);
  else if (high && front !== FRONT.curtain && front !== FRONT.hotel) b.use === USE.flats || b.use === USE.house ? ((front = FRONT.flats), (bay = Math.max(2.8, Math.min(3.6, bay)))) : ((front = d.pick([FRONT.office, FRONT.ribbon, FRONT.curtain])), (bay = front === FRONT.office ? d.pick([1.6, 2.2, 2.9]) : 1.6));
  if (high) (extra = Math.max(extra, 1.5)), (balcony = front === FRONT.flats);
  // (over the front of a shop of one storey there is room for its beam)
  const storey = Math.max(2.5, (H - extra) / n), ground = n === 1 && trades(b) ? H - 0.42 : Math.min(H, storey + extra);
  const clad: Clad = known ? { clad: known.clad, colour: known.colour, under: CLAD.granite, tone: 9 + (own & 3) } : cladOf(front, b.use, n, own, high), r = hash(own, 208);
  // (towers are washed and new; a house of mortar has stood there since the sixties)
  const age = Math.min(7, Math.floor(8 * (tall ? 0.35 * r : front === FRONT.mortar ? 0.45 + 0.55 * r : front === FRONT.siding ? 0.05 + 0.7 * r : 0.12 + 0.85 * r)));
  return { front, storeys: n, storey: n > 1 ? (H - ground) / (n - 1) : storey, ground, colour: clad.colour, life, bay, seed: own, balcony, clad, age, high };
}

const seedOf = (b: Building) => Math.imul(b.ring[0] + 7919 * b.ring[1], 31) + b.height;
/** … by itself, as `addBuilding` builds it */
export const lookFor = (b: Building, life: number) => lookOf(b, seedOf(b), life, Math.abs(area2(b.ring.map((v) => v / 100))) / 2);

/** how many of a kind of front are lit from outside by night, on a wide street in a quarter that lives by night */
const WASHED: Partial<Record<number, number>> = { [FRONT.store]: 1.2, [FRONT.hotel]: 0.6, [FRONT.office]: 0.24, [FRONT.ribbon]: 0.24, [FRONT.mixed]: 0.2, [FRONT.curtain]: 0.12 };
/** may have shops along the street */
const trades = (b: Building) => b.use === USE.shop || b.use === USE.mixed || b.use === USE.office || b.use === USE.hotel;
/** what one wall of it shows */
function faceOf(l: Look, w: Wall, L: number, b: Building, corners = 0): Face {
  const seed = l.seed;
  let has = l.life > 0.45 ? HAS.lively : 0, front = l.front;
  const seen = w.gap >= 3, street = w.street >= 1 && w.set <= 2;
  if (w.gap <= 1) front = FRONT.blank, has |= HAS.blank;
  else if (!seen && !street && !(l.storeys >= 8 && L > 10)) {
    // a gap one can hardly walk through: concrete with a few small windows (the long side of a high block has its windows whatever stands at its foot)
    if (front !== FRONT.siding && front !== FRONT.mortar && front !== FRONT.curtain) front = FRONT.blank;
  }
  // (a wall lower than a shop's door has windows)
  const shop = l.ground > 2.5 && trades(b) && !(b.use === USE.office && l.life <= 0.3) && !(b.use === USE.hotel && l.life <= 0.5);
  if (street && w.street >= 1 && L > 2.2 && shop && front !== FRONT.blank) has |= hash(seed, 5) < 0.14 && l.life < 0.7 ? HAS.shutter : HAS.shop;
  else if (street && L > 6 && (b.use === USE.office || b.use === USE.hotel || b.use === USE.flats) && l.storeys > (front === FRONT.flats ? 2 : 3) && front !== FRONT.blank) has |= HAS.lobby;
  if (l.balcony && L > 5 && w.gap >= 3) has |= HAS.balcony;
  if (seen && !(has & (HAS.shop | HAS.shutter | HAS.lobby)) && b.build !== 3) has |= HAS.home;
  if (street && l.storeys > 2 && b.use !== USE.house && b.use !== USE.flats) has |= HAS.street;
  // (who wants to be seen across a wide street has his front lit: a department store and a hotel as a rule, an office house now and then)
  const from = street ? seenFrom(w) : 0;
  if (from >= 4 && L > 5 && front !== FRONT.blank && !l.balcony && hash(seed, 93) < (WASHED[front] ?? 0) * (0.3 + l.life) * (from >= 5 ? 1 : 0.6)) has |= HAS.washed;
  // (an office house has its tenant's name over the door and nothing on its panes: taverns and schools take the floors over shops)
  if (has & HAS.shop && l.storeys <= 11 && (b.use !== USE.office || hash(seed, 94) < 0.4)) has |= HAS.trade;
  let clad = l.clad;
  if (front === FRONT.blank) {
    const skin = skinOf(b, l);
    has |= skin * HAS.skin, (clad = sideOf(skin, l.clad, seed));
  }
  return { front, seed, bays: Math.max(1, Math.round(L / (front === FRONT.blank ? Math.min(3, l.bay) : l.bay))), storeys: l.storeys, ground: l.ground, storey: l.storey, has, ...cladded(clad), gap: w.gap, age: l.age, corners };
}
/**
 * Which walls of a block of flats have the balconies: its long side to the south or to the street, and what looks the same way. Behind it is, in most, the open gallery
 * its doors are on (`FRONT.gallery`); the narrow ends have a few small windows. Changes `faces`.
 */
function flatsWalls(b: Building, l: Look, P: readonly number[], len: readonly number[], faces: Face[]) {
  if (!l.balcony || b.roofs.length) return;
  const n = len.length, nx = (i: number) => (P[2 * ((i + 1) % n) + 1] - P[2 * i + 1]) / len[i], nz = (i: number) => -(P[2 * ((i + 1) % n)] - P[2 * i]) / len[i];
  let main = -1, best = 0;
  for (let i = 0; i < n; i++) {
    const w = b.walls[i], score = faces[i].has & HAS.balcony ? Math.min(len[i], 30) * (1 + 0.35 * nz(i)) + (w.street ? 5 : 0) + (w.gap >= 4 ? 3 : 0) : 0;
    if (score > best) (best = score), (main = i);
  }
  if (main < 0) return;
  const open = l.storeys >= 3 && hash(l.seed, 81) < 0.72;
  for (let i = 0; i < n; i++) {
    if (i === main || !(faces[i].has & HAS.balcony)) continue;
    const same = nx(i) * nx(main) + nz(i) * nz(main), L = len[i], face = faces[i];
    if (same > 0.5 || (Math.abs(same) <= 0.5 && L > 13 && hash(l.seed, 82) < 0.6)) continue;
    if (same < -0.7 && L > 7 && L > len[main] * 0.45) {
      if (open) faces[i] = { ...face, front: FRONT.gallery, bays: Math.max(1, Math.round(L / Math.max(2.9, l.bay))), has: face.has & ~HAS.balcony };
      continue;
    }
    // (tiles go round the corner in half of them)
    faces[i] = { ...face, front: FRONT.blank, bays: Math.max(1, Math.round(L / Math.min(3, l.bay))), has: (face.has & ~HAS.balcony & (HAS.skin - 1)) | (skinOf(b, l) * HAS.skin), ...(hash(l.seed, 83) < 0.5 ? {} : cladded(sideOf(skinOf(b, l), l.clad, l.seed))) };
  }
}
/** what a wall towards the next house is made of */
function skinOf(b: Building, l: Look) {
  const r = hash(l.seed, 9);
  return b.build === 0 ? (l.storeys <= 3 && r < 0.4 ? SKIN.sheets : SKIN.mortar) : r < 0.42 ? SKIN.panels : r < 0.74 ? SKIN.sprayed : r < 0.86 ? SKIN.cast : SKIN.mortar;
}
const cladded = (c: Clad) => ({ clad: c.clad, under: c.under, tone: c.tone, colour: pack565(c.colour) });
/**
 * A big house that stands back from its streets, on a square of its own as the towers do: the survey knows no street its walls look on, yet at its foot
 * is the hall one enters by. An office and a hotel have it on every side with room before it, a house of flats on its longest.
 */
function halls(b: Building, l: Look, faces: Face[], len: number[]) {
  if (l.storeys < 8 || b.build === 3 || (b.use !== USE.office && b.use !== USE.hotel && b.use !== USE.flats) || faces.some((f) => f.has & (HAS.shop | HAS.shutter | HAS.lobby))) return;
  const open = faces.map((_, i) => i).filter((i) => b.walls[i].gap >= 5 && len[i] > 8 && faces[i].front !== FRONT.blank && faces[i].front !== FRONT.gallery), one = b.use === USE.flats ? open.reduce((p, i) => (p < 0 || len[i] > len[p] ? i : p), -1) : -1;
  for (const i of open) if (one < 0 || i === one) faces[i].has = (faces[i].has & ~HAS.home) | HAS.lobby;
}
/** A house has one way in, on the wall that lies best to a street (a tower a second one across from it); its other walls have windows down there. Changes `faces`. */
function wayIn(b: Building, l: Look, faces: Face[], len: number[]) {
  const list = faces.map((_, i) => i).filter((i) => faces[i].has & HAS.lobby), good = (i: number) => (b.walls[i].set <= 2 ? 12 * b.walls[i].street : 0) + 3 * b.walls[i].gap + Math.min(len[i], 24);
  // (in a block of a few storeys with open galleries one walks up to one's own door, on the ground floor as over it)
  if (l.storeys <= 5) for (const i of list.filter((i) => faces[i].front === FRONT.gallery)) (faces[i].has = (faces[i].has & ~HAS.lobby) | HAS.home), list.splice(list.indexOf(i), 1);
  if (list.length < 2) return;
  list.sort((p, q) => good(q) - good(p));
  for (const i of list.slice(l.storeys >= 20 && b.use !== USE.flats ? 2 : 1)) faces[i].has = (faces[i].has & ~HAS.lobby) | HAS.home;
}
/** a wall that is as the building's front after all */
const asFront = (face: Face, l: Look) => {
  face.front = l.front, face.has &= ~HAS.blank & (HAS.skin - 1), Object.assign(face, cladded(l.clad));
};

export interface HouseOut {
  /** The public footbridge meets the terrace in this tile. */
  lDeck?: true;
  walls: Walls;
  solids: Solids;
  /** small parts that matter close by only */
  low: Solids;
  /** x0, z0, x1, z1, y0, y1 of every wall one can run into (m, from the tile's corner; outside on the left) */
  stops: number[];
  /** the light its shops and signs throw on the street (`shops.ts`, GLOW numbers each) */
  glows: number[];
  names: Map<string, number[]>;
  /** The tile's original shop-name slots still count when bespoke
   * cladding replaces a whole wall of posters. Reuse the small set of
   * temporary streams on those few tiles only. */
  replaced?: FrontOut;
  corner?: readonly [number, number];
  /** how high the houses round it stand (m over the sea; 0: open) */
  roof?: (x: number, z: number) => number;
  /** a great screen hangs on this wall: no other signs there */
  taken?: (f: Plane) => boolean;
  /** where loose things may stand before it (`things/`) */
  spots?: Spots;
  drape?: Drape;
  /** the parts that stick out of the houses go here (`relief/`), not as plain boxes into `solids` and `low`; where a wire may take hold */
  relief?: Relief;
  hooks?: number[];
  /** where cables that cross a lane from wall to wall take hold (`TIE` numbers each: `relief/lines.ts`) */
  ties?: number[];
  /** the street's own streams (a roof on posts has its lamps, and what stands under it) */
  street?: StreetOut;
  /** A stairwell inside the surveyed outline. Applied after the streets
   * have taken their samples from the uncut survey. */
  well?: (ground: Buffers) => void;
  /** Exposed passages whose ceilings keep rain off the road. */
  covers?: number[];
}

// Count the original draws in shopNames. Replacing even a single sign
// without reserving its slot changes the names of shops on other blocks.
function reserve(o: HouseOut): FrontOut {
  return o.replaced ??= { walls: new Walls(), solids: new Solids(true), low: new Solids(true),
    glows: [], names: o.names, corner: o.corner, spots: o.spots, drape: o.drape };
}

/**
 * One building into the streams. With the ground round it (`near`): everything that stands out, too; else the bare
 * body, without the walls nobody can see from further off.
 */
export function addBuilding(out: HouseOut, b: Building, h: Heights, life: number, near: Land | null) {
  const P = b.ring.map((v) => v / 100);
  if (out.corner?.[0] === -1152 && out.corner[1] === 768 && isHalc(b)) {
    if (near) {
      // Retain the mapped stops and the names and street slots drawn
      // by this shop. Only replace the proxy walls, signs and rooms.
      const main: FrontOut = out;
      const old: HouseOut & FrontOut & HomeOut = { ...reserve(out), fronts: main.fronts, taken: out.taken,
        stops: out.stops, roof: out.roof,
        escape: { solids: out.solids, low: out.low, landing: (f, u, y) => escapeLanding(out, f, u, y) } };
      house(old, b, P, h, life, near);
      main.fronts = old.fronts;
    }
    return addHalc(out, b, P, near !== null, pack565);
  }
  const annex = keioWing(b), hotel = isKeio(b);
  if (hotel || annex || keioScreen(b)) {
    // The original podium had several shop signs. Run just that
    // building's old draws off-screen to leave the next lots' names and
    // window choices independent of the hotel.
    if (near) {
      const main: FrontOut = out;
      const old: HouseOut & FrontOut = { ...reserve(out), fronts: main.fronts, taken: out.taken,
        spots: undefined, drape: undefined, stops: [] };
      const source = hotel ? oldKeio(b) : b;
      house(old, source, source.ring.map(v => v / 100), h, life, near);
      main.fronts = old.fronts;
    }
    if (annex) return addKeioWing(annex, out, b, P, near !== null, pack565, h);
    return (hotel ? addKeio : addKeioScreen)(out, b, P, near !== null, pack565);
  }
  const link = eastLink(b);
  if (link) {
    if (near && b.use === USE.shop) {
      // Both former 'shops' took two name slots. Run their old draws in
      // isolation so subsequent shops keep their names and room choices.
      // Nothing from either shop can spill onto the newly opened road.
      const main: FrontOut = out;
      const old: HouseOut & FrontOut = { ...reserve(out), fronts: main.fronts, taken: out.taken,
        spots: undefined, drape: undefined, stops: [] };
      house(old, { ...b, build: 1 }, P, h, life, near);
      main.fronts = old.fronts;
    }
    return addEastLink(out.solids, link, P, near !== null, near ? out.covers ??= [] : undefined);
  }
  house(out, b, P, h, life, near);
}

function house(out: HouseOut, b: Building, P: number[], h: Heights, life: number, near: Land | null) {
  const n = P.length / 2, A = Math.abs(area2(P)) / 2, posts = openRoof(b, P, A);
  if (b.build === 3 && isTochoDeck(b)) return addTochoDeck(out.solids, P);
  if (assemblyHall(b)) return addAssembly(out, b, P, near !== null, pack565);
  const wing = wingOf(b);
  if (wing) return addWing(wing, out, P, near !== null, pack565);
  if (isNomura(b)) return addNomura(out, b, P, near !== null, pack565);
  if (isSompo(b)) return addSompo(out, b, P, near !== null, pack565);
  if (isCocoon(b)) return addCocoon(out, b, P, near !== null, pack565);
  if (near && eastStair(out, P, b.base / 10, b.height / 10, near.y)) return;
  if (posts) return addRoof(out, b, posts, b.base / 10, near !== null);
  if (gyoenCentre(out.corner, b)) return addCentre(out, P, b.base / 10, near !== null);
  const seed = seedOf(b), l = lookOf(b, seed, life, A);
  const crossing = gyoenCrossing(out.corner, b);
  if (crossing) return addGyoenCrossing(out, crossing, P, b, l, near !== null);
  const zero = b.base / 10, top = zero + b.height / 10, d = new Dice(seed ^ 0x51ed);
  // (what is no house: a shaft, a shed, a pump room …)
  const hut = hutOf(b, A, b.height / 10, seed);
  if (hut) {
    const wide = b.walls.map((_, i) => Math.hypot(P[2 * ((i + 1) % n)] - P[2 * i], P[2 * ((i + 1) % n) + 1] - P[2 * i + 1])), at = (i: number) => new Plane(P[2 * i], P[2 * i + 1], P[2 * ((i + 1) % n)], P[2 * ((i + 1) % n) + 1], zero, Math.max(0.01, wide[i]));
    return addHut(out, hut, P, wide, b.walls, near ? b.walls.map((_, i) => at(i)) : [], zero, b.height / 10, seed, b.walls.map((w) => w.gap));
  }
  const over = b.build === 3, foot = over ? zero + 5 : zero - 1.2;
  // (a gable makes a cottage of what stands by itself on a square: that is a kiosk, a police box, a room for machines)
  const alone = b.use !== USE.house && A < 90 && b.walls.every((w) => w.gap >= 5);
  const pitched = !alone && !b.roofs.length && l.storeys <= 3 && b.height < 115 && (l.front === FRONT.siding || l.front === FRONT.mortar);
  const parapet = pitched || b.roofs.length ? 0 : l.storeys <= 2 ? 0.35 : 0.9;
  const cinema = l.high && hasDisplay(b, A);
  if (cinema) displayTower(out, new Plane(RECESS.ax, RECESS.az, RECESS.bx, RECESS.bz, zero, RECESS.w));
  const lTower = isLTower(b), west = guardWest(out, b, P, l, near !== null, lTower);
  const faces: Face[] = [], len: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, L = Math.hypot(P[2 * j] - P[2 * i], P[2 * j + 1] - P[2 * i + 1]);
    len.push(L);
    faces.push(faceOf(l, b.walls[i], L, b, corners(P, i)));
    if (pitched) faces[i].eaves = true;
  }
  flatsWalls(b, l, P, len, faces);
  halls(b, l, faces, len), wayIn(b, l, faces, len);
  // a station's building has shops all along its foot, on the square too, whatever the survey says it is used for
  const station = near && out.corner && l.ground > 2.5 ? P.findIndex((_, k) => !(k & 1) && len[k / 2] > 8 && STATIONS.some((s) => footAt(P, k / 2, s.x - out.corner![0], s.z - out.corner![1]))) / 2 : -1;
  if (station >= 0) for (let i = 0; i < n; i++) if (i === station || (b.walls[i].street >= 1 && b.walls[i].set <= 2 && b.walls[i].gap >= 2 && len[i] > 6)) faces[i].has = (faces[i].has & ~(HAS.home | HAS.shutter | HAS.lobby)) | HAS.shop;
  // near the player the ground floors along the streets are built, not drawn: the wall starts over them
  const starts: number[] = Array(n).fill(foot), planes: Plane[] = [], shops: boolean[] = Array(n).fill(false), tops = near ? wallTops(b, P, len, zero, top) : [], masts: Side['mast'][] = [], signs: Side['signs'][] = [];
  const lot = yasukuniLot(out.corner, b), department = isDepartment(out.corner, b), cornerStore = isCornerStore(out.corner, b);
  let southGate = -1;
  const southwest = marueLot(out.corner, b), southeast = southeastFaces(out.corner, b);
  const westStation = isWestStation(out.corner, b);
  const westStore = isWestStore(out.corner, b);
  const cafe = nichome(out.corner, b), civic = yotsuya(out.corner, b), museum = fireMuseum(out.corner, b);
  const tower = out.corner?.[0] === -2048 && out.corner[1] === 384 && isNarukoFront(b);
  const frontTower = out.corner?.[0] === -1920 && out.corner[1] === 384 && isFrontTower(b);
  const grand = grandLot(out.corner,b);
  const tailored = tower || frontTower || grand || cafe || civic || museum ? b.walls.map((_, i) => i) : southwest?.faces ?? southeast ?? (westStation ? WEST_SIDES : westStore ? STORE_SIDES : null);
  if (near) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, f = new Plane(P[2 * i], P[2 * i + 1], P[2 * j], P[2 * j + 1], zero, Math.max(0.01, len[i]));
    planes.push(f);
    const south = f.L > 120 && southFacade(out, f, tops[i]);
    if (south && f.rx > 0) southGate = i;
    const signed = south || west?.includes(i) || (i === station && eastFacade(out, f, tops[i] - zero)) || (cinema && cinemaFront(out, f));
    // (a hall on a square: where the square is level with its floor)
    if (faces[i].has & HAS.lobby && !(b.walls[i].street && b.walls[i].set <= 2) && [0.1, 0.5, 0.9].some((k) => Math.abs(near.y(f.x(f.L * k, 0.4), f.z(f.L * k, 0.4)) - zero) > 1)) faces[i] = { ...faces[i], has: (faces[i].has & ~HAS.lobby) | HAS.home };
    if (!hasFront(b, l, i === station ? { ...b.walls[i], street: 6, set: 0 } : b.walls[i], len[i], faces[i])) continue;
    // (where the wall is too low for a shop there are windows)
    if (tops[i] - zero < l.ground + 0.4) {
      faces[i] = { ...faces[i], has: (faces[i].has & ~(HAS.shop | HAS.shutter | HAS.lobby)) | HAS.home };
      continue;
    }
    shops[i] = true;
    const row = (i === 4 || i === 0) && entranceShops(b) ? firstCounter(out, f, i, l.ground, foot - zero) : f;
    const shop: FrontOut = (department && departmentSide(i)) || (cornerStore && i < 3) || tailored?.includes(i) ? reserve(out) : out;
    const main: FrontOut = out;
    if (shop !== out) shop.fronts = main.fronts;
    streetFront(shop, row, b, l, b.walls[i], faces[i], foot - zero, (x, z) => h.at(x * 100, z * 100) / 100 + 0.15, near.y);
    if (shop !== out) main.fronts = shop.fronts;
    const o = out.walls.count;
    if (!signed && b.walls[i].street && b.walls[i].set <= 2 && !out.taken?.(f)) {
      if (shop !== out || lot?.faces.includes(i)) {
        const reserved = reserve(out);
        reserved.fronts = main.fronts;
        frontSigns(reserved, f, l, b.walls[i], tops[i] - zero, A);
        main.fronts = reserved.fronts;
      } else frontSigns(out, f, l, b.walls[i], tops[i] - zero, A);
    }
    if (out.relief) (masts[i] = standsOut(out.walls, o, f)), (signs[i] = hangs(out.walls, o, f));
    // (roof pieces do not quite follow the outline: a ledge closes the slit between the two)
    // (its part inside the house ends before the flanks: it lay in their plane, a black bar seventy centimetres long on every side wall)
    if (shop === out && b.roofs.length) {
      const c = paint(l.colour, STUFF.concrete, 0.8), y0 = l.ground - 0.04, y1 = l.ground + 0.1;
      f.box(out.solids, 0, len[i], y0, y1, 0, 0.06, c), f.box(out.solids, 0.02, len[i] - 0.02, y0, y1, -0.7, 0, c, 48);
    }
    starts[i] = zero + l.ground, faces[i] = { ...faces[i], has: faces[i].has & ~(HAS.shop | HAS.shutter | HAS.lobby) };
  }
  if (near) buried(planes, faces, near);
  if (tower || frontTower || grand || cafe || civic || museum) {
    // Keep the survey's contacts and the next shop's name and street
    // furniture in their original order. Model the complete envelopes.
    if (tower) addNarukoFront(out, P, near !== null);
    else if (frontTower) addFrontTower(out, near !== null);
    else if (grand) addGrandTower(out, grand, P, near !== null);
    else if (cafe) addNichome(out, cafe, P, zero, near !== null);
    else if (museum) addFireMuseum(out, b, P, near !== null);
    else addYotsuya(out, P, zero, near !== null);
    if (near) {
      for (const f of planes) out.stops.push(f.ax, f.az, f.bx, f.bz, foot, top);
      // The walk signal stands just 36 cm from the chamfer. Leave the
      // paving clear from there to the double door, as before.
      if (cafe === 'chamfer') out.spots?.keep(planes[1], 0, planes[1].L, 1.25);
      // The north plant room still has its three clear servicing bays.
      if (grand === 'tower' && out.spots) for (const u of groundUnits(b,l,planes[10],b.walls[10],shops[10]))
        out.spots.keep(planes[10],u-.6,u+.6,.7);
      if (museum) for (const i of [0, 1, 10, 11, 12, 13, 14, 15, 16]) out.spots?.keep(planes[i], 0, planes[i].L, 1.25);
      out.spots?.houses.push({ b, l, planes, shops, plan: null });
    }
    return;
  }
  // (what a side wall shows over the neighbour's roof, seen along the avenue)
  if (near && !over && !pitched && out.roof) for (let i = 0; i < n; i++) {
    if (lot?.faces.includes(i) || west?.includes(i) || (department && departmentSide(i)) || (cornerStore && i < 3) || tailored?.includes(i)) continue;
    const w = b.walls[i];
    if (!shops[i] && w.gap >= 5 && (faces[i].front === FRONT.blank || faces[i].front === FRONT.store)) {
      const o = out.walls.count;
      const used: number[][] = [], take = (...r: number[]) => void used.push(r);
      crown(out, planes[i], l, w, tops[i] - zero, take);
      glassStrip(out, planes[i], l, w, tops[i] - zero, (a, c, y, z) => used.every(([p, q, r, s]) => c < p || a > q || z < r || y > s), take);
      if (out.relief && out.walls.count > o) signs[i] = [...(signs[i] ?? []), ...hangs(out.walls, o, planes[i])];
      continue;
    }
    if (w.gap > 4 || w.street > 2 || len[i] < 3.4 || (faces[i].front !== FRONT.blank && w.gap > 2)) continue;
    const after = b.walls[(i + 1) % n], before = b.walls[(i + n - 1) % n], street = Math.max(after.set <= 2 ? after.street : 0, before.set <= 2 ? before.street : 0);
    if (street < 3) continue;
    const f = planes[i], o = out.walls.count;
    sideBoard(out, f, l, street, tops[i] - zero, (after.set <= 2 ? after.street : 0) >= (before.set <= 2 ? before.street : 0), (u) => Math.max(...[1, 2.6, 5].map((q) => out.roof!(f.x(u, q), f.z(u, q)))) - zero);
    if (out.relief && out.walls.count > o) signs[i] = [...(signs[i] ?? []), ...hangs(out.walls, o, f)];
  }
  const plan = near && homely(b, l) ? planHome(b, l, planes, faces, near) : null, sides: Side[] = [];
  const relief = near ? out.relief : undefined, age = ageOf(b, l);
  const pitches: Pitch[] = [];
  if (lot) {
    if (near) addYasukuni(out, lot.front, planes);
    else distantSigns(out, lot.front, P);
  }
  // The old shops still reserve their names. Keep their signs,
  // crates and trolleys away from the new full-length displays.
  if (near && tailored && out.spots) {
    const displays = out.spots.displays ??= [];
    for (const i of tailored) displays.push(planes[i]);
  }
  if (southwest) addMarue(out, southwest, P, zero, near !== null);
  if (westStation) addWestStation(out, P, zero, near !== null);
  if (westStore) addWestStore(out, P, zero, near !== null);
  if (southeast) {
    // Close the masonry above the inset doors, under their cornice.
    if (near) for (const i of southeast) starts[i] = zero + 3.59;
    addSoutheast(out, P, zero, near !== null);
  }
  if (cornerStore) addCornerStore(out, P, zero, near !== null);
  if (department) {
    addDepartment(out, P, zero, near !== null);
    if (near) departmentStands(out, planes);
  }
  if (lTower) addLTower(out, b, P, starts, near !== null, pack565);
  else if (b.roofs.length) pieces(out, lot?.front === 'arcade' ? arcadeDeck(b) : b, P, faces, len, zero, starts, near !== null, l, shops, sides, masts, southGate);
  else {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (!near && hidden(b, i)) continue;
      out.walls.add(P[2 * i], P[2 * i + 1], P[2 * j], P[2 * j + 1], starts[i], top + parapet, top + parapet, zero, 0, len[i], faces[i]);
    }
    const roofs = pitched ? roofPlan(P, A) : null;
    if (roofs) {
      const alike = roofing(d), [main] = roofs, whole = alike.hip && Math.max(main.w, main.d) > Math.min(main.w, main.d) * 1.15;
      // (against a hipped end a wing runs up as against the long slopes)
      for (const r of roofs) {
        const pitch = gable(out, r.wing === 'gable' && whole ? { ...r, wing: 'slope' } : r, zero, top, l, { ...alike, hip: whole }, near !== null, !!relief);
        pitches.push(pitch);
        if (relief) eaves(relief, out.solids, pitch, l, age);
      }
    } else flatRoof(out.solids, P, top, parapet, l, near !== null, A, d, relief && !over ? { r: relief, b, age, H: top - zero } : undefined);
  }
  if (over) underside(out.solids, P, foot);
  if (!over && l.high) addMasts(out.solids, b);
  if (!near) return;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = P[2 * i], az = P[2 * i + 1], bx = P[2 * j], bz = P[2 * j + 1];
    if (!over) out.stops.push(ax, az, bx, bz, zero - 1.2, top);
    if (b.roofs.length === 0 && (faces[i].has & HAS.balcony || faces[i].front === FRONT.gallery) && !relief) balconies(out, planes[i], zero, l, d, b.walls[i], faces[i]);
  }
  if (!b.roofs.length) for (let i = 0; i < n; i++) sides.push({ f: planes[i], w: b.walls[i], face: faces[i], shop: shops[i], top: top - zero, mast: masts[i], signs: signs[i] });
  // (nothing loose before the doors of the ground floor's flats, at any quality)
  for (const { f, face } of sides) if (face.front === FRONT.gallery && face.has & HAS.home) for (let k = 0; k < face.bays; k++) out.spots?.keep(f, (k * f.L) / face.bays + GALLERY.door - 0.55, (k * f.L) / face.bays + GALLERY.door + 0.55, 1.2);
  // Do not pass generic balconies, signs or air-conditioning pipes
  // through the added glass and advertising panels.
  // At the chamfered exchange the same side list also reserves the
  // paving by a service door. Leave it and mount the glass farther out.
  const covered = tailored ?? (cornerStore ? [0, 1, 2] : lot && lot.front !== 'exchange' ? lot.faces : null);
  if (covered && !plan) for (let i = sides.length - 1; i >= 0; i--) {
    if (covered.some((j) => sides[i].w === b.walls[j])) sides.splice(i, 1);
  }
  if (!over && relief) {
    relieve({ ...out, relief, hooks: out.hooks ?? [], ties: out.ties ?? [] }, b, l, sides, plan, near, pitches.length ? { eave: -0.15, long: (f) => pitches.some((g) => {
      const v = -(f.x(f.L / 2) - g.x) * g.dz + (f.z(f.L / 2) - g.z) * g.dx, u = (f.x(f.L / 2) - g.x) * g.dx + (f.z(f.L / 2) - g.z) * g.dz, k = Math.abs(-f.nx * g.dz + f.nz * g.dx);
      return Math.abs(v) < g.D + 0.3 && Math.abs(u) < g.W + 0.3 && (k > 0.9 ? Math.abs(v) > g.D - 0.65 : g.hip && k < 0.4 && Math.abs(u) > g.W - 0.65);
    }) } : null);
  } else if (!over) {
    dress(out, b, l, sides, plan, near);
    plainService(out, planes[0]);
  }
  const m = machineAt(b, l, planes, shops, plan, near);
  if (m) vending(out, m.f, m.u, m.y, 0.05, new Dice(seed ^ 0x77));
  if (!over) out.spots?.houses.push({ b, l, planes, shops, plan });
}

/** whether the wall `i` of an outline runs through a place (within a metre) */
function footAt(P: readonly number[], i: number, x: number, z: number): boolean {
  const j = (i + 1) % (P.length / 2), ax = P[2 * i], az = P[2 * i + 1], ex = P[2 * j] - ax, ez = P[2 * j + 1] - az, L = Math.hypot(ex, ez), t = ((x - ax) * ex + (z - az) * ez) / L;
  return t > 0 && t < L && Math.abs((x - ax) * ez - (z - az) * ex) / L < 1;
}
/** where the wall `i` of an outline has an inner corner (`Face.corners`) */
function corners(P: readonly number[], i: number): number {
  const n = P.length / 2, at = (k: number) => 2 * ((k + n) % n), way = (a: number, b: number) => {
    const x = P[b] - P[a], z = P[b + 1] - P[a + 1], l = Math.hypot(x, z) || 1;
    return [x / l, z / l];
  };
  // (the outside is on the left of a → b: along (z, −x))
  const [x, z] = way(at(i), at(i + 1)), [px, pz] = way(at(i - 1), at(i)), [qx, qz] = way(at(i + 1), at(i + 2));
  return (qx * z - qz * x > 0.2 ? 1 : 0) + (px * z - pz * x < -0.2 ? 2 : 0);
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
function pieces(out: HouseOut, b: Building, P: number[], faces: Face[], len: number[], zero: number, starts: number[], near: boolean, l: Look, shops: boolean[], sides: Side[], masts: Side['mast'][], southGate: number) {
  const n = P.length / 2, area = Math.abs(area2(P)) / 2, key = (x: number, z: number) => Math.round(x) * 20011 + Math.round(z);
  const pavilion = isChuoPavilion(b), westStore = isWestStore(out.corner, b);
  const link = westLink(out.corner,b);
  if (link) {
    underside(out.solids, link.upper.ring.map(v=>v/100), zero+LINK_SOFFIT);
    addWestLink(out,P,zero,near);
  }
  if (pavilion) addPavilionEaves(out.solids, P, zero);
  const chuo = l.high ? chuoTower(b) : null;
  if (chuo) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, f = new Plane(P[2 * i], P[2 * i + 1], P[2 * j], P[2 * j + 1], zero, len[i]);
    addChuoWall(chuo, { out, f, side: i, start: starts[i] - zero, near, code: pack565 });
  }
  const edges = new Map<string, number>();
  const heightAt = (r: { ring: number[]; y: number[] }, i: number) => zero + (r.y.length > 1 ? r.y[i] : r.y[0]) / 10;
  for (const r of b.roofs) for (let i = 0, m = r.ring.length / 2; i < m; i++) {
    const j = (i + 1) % m;
    edges.set(key(r.ring[2 * j], r.ring[2 * j + 1]) + ':' + key(r.ring[2 * i], r.ring[2 * i + 1]), Math.min(heightAt(r, i), heightAt(r, j)));
  }
  // (a sloping piece of a house is covered as houses are, a bigger building's with sheets)
  const top = paint(...(l.front === FRONT.siding || l.front === FRONT.mortar || hash(l.seed, 4) < 0.3 ? coverOf(hash(l.seed, 3), hash(l.seed, 5)) : ([COATS[Math.floor(hash(l.seed, 3) * COATS.length)], STUFF.seam] as [string, number]))), flat = paint(COATS[Math.floor(hash(l.seed, 6) * COATS.length)], STUFF.membrane, 0.95);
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
        const t = Math.min(1, Math.max(0, ((mx - P[2 * k]) * ex + (mz - P[2 * k + 1]) * ez) / el / el)), px = P[2 * k] + ex * t - mx, pz = P[2 * k + 1] + ez * t - mz, dist = Math.sqrt(px * px + pz * pz) - dot;
        if (dist < best) (best = dist), (f = k);
      }
      if (!near && hidden(b, f) && beside === undefined) continue;
      const face = { ...faces[f], bays: Math.max(1, Math.round(L / l.bay)), corners: L > len[f] * 0.9 ? faces[f].corners : 0 };
      // (a wall set back from the outline has no shop in it)
      if (best > 0.6) face.has &= ~(HAS.shop | HAS.lobby | HAS.shutter), face.front === FRONT.blank && L > 4 && asFront(face, l);
      // (a tower has windows on every side, whatever stands at its foot)
      if (y[i] - zero > 45 && L > 4) asFront(face, l);
      // (what stands on a roof, the head of the stairs, the lifts' machines, the plant of a tower, has walls and no windows)
      if (beside !== undefined && wide < Math.max(45, 0.16 * area) && wide < 700 && y[i] - beside < 13 && l.storeys >= 3 && y[i] - zero > l.ground + 2 * l.storey) {
        Object.assign(face, { storeys: 0, has: 0 }, l.high ? cladded({ clad: CLAD.rib, colour: '#a7abac', under: CLAD.rib, tone: 0 }) : cladded({ ...l.clad, under: l.clad.clad, tone: 0 }));
      }
      const rim = level && wide > 12 ? 0.5 : 0;
      if (near && out.relief && rim && y[i] - zero < 120) {
        const edge = new Plane(Q[2 * i], Q[2 * i + 1], Q[2 * j], Q[2 * j + 1], 0, L);
        coping(out.solids, edge, y[i] + rim, COPE, 0.22), guardrail(out.relief, edge, y[i] + rim, l, y[i] - zero, ageOf(b, l));
      }
      if (pavilion && beside === undefined) pavilionPane(face, pack565);
      if (near && !pavilion && beside === undefined && best < 0.6 && L > 1.3) sides.push({ f: new Plane(Q[2 * i], Q[2 * i + 1], Q[2 * j], Q[2 * j + 1], zero, L), w: b.walls[f], face, shop: shops[f], top: Math.min(y[i], y[j]) - zero, mast: masts[f] });
      // (a big house's upper part without windows carries boards towards the square before it)
      if (near && beside !== undefined && level && !face.storeys && !l.high && L > 14 && y[i] - beside > 5.5 && b.walls[f].gap >= 5) crown(isDepartment(out.corner, b) || marueLot(out.corner, b) || isWestStore(out.corner, b) ? reserve(out) : out, new Plane(Q[2 * i], Q[2 * i + 1], Q[2 * j], Q[2 * j + 1], zero, L), l, b.walls[f], y[i] - zero, undefined, beside - zero + 0.5);
      if (f === southGate && beside === undefined && level && Math.abs(L - 77.16) < 0.12 && Math.abs(y[i] - 55.7) < 0.12) {
        const front = new Plane(Q[2 * i], Q[2 * i + 1], Q[2 * j], Q[2 * j + 1], zero, L);
        southOpening(out.walls, front, starts[f], y[i] + rim, face);
        continue;
      }
      if (chuo && beside === undefined) continue;
      // Four edges on the lower piece coincide with the upper walls.
      if (link?.lower === r && i < 4) continue;
      const bottom = link && (link.upper === r || link.lower === r) ? zero + LINK_SOFFIT :
        beside !== undefined ? beside - 0.1 : best > 0.6 && b.build !== 3 ? zero - 1.2 : starts[f];
      // The roof pieces reach up to 7 cm over the outline the west store's new fronts are laid on: behind those the
      // surveyed wall steps back, or it stands before the stone here and fights with it there. Over them it stays.
      // (the lower part reaches up behind the upper one, or a corner lets one see in between them)
      if (westStore && beside === undefined) {
        const clad = zero + STORE_CLAD, high = Math.min(y[i], y[j]), g = new Plane(Q[2 * i], Q[2 * i + 1], Q[2 * j], Q[2 * j + 1], zero, L);
        if (best < 0.6 && STORE_SIDES.some((k) => k === f) && high > clad + 0.4) {
          // (the outline's corner by the station is an acute one: there the wall would come out through the next)
          const n0 = (f + 1) % n, e = f === 4 && Math.hypot(Q[2 * j] - P[2 * n0], Q[2 * j + 1] - P[2 * n0 + 1]) < 0.1 ? 0.06 : 0, D = -0.15;
          out.walls.add(g.x(L, D), g.z(L, D), g.x(e, D), g.z(e, D), bottom, clad + 0.4, clad + 0.4, zero, e, L, face);
          out.walls.add(Q[2 * i], Q[2 * i + 1], Q[2 * j], Q[2 * j + 1], clad - 0.1, y[i] + rim, y[j] + rim, zero, 0, L, face);
          continue;
        }
        // … and so does the end of a wall that runs inwards from there
        const e0 = best > 0.6 ? storeEnd(P, Q[2 * j], Q[2 * j + 1], dx, dz) : 0, e1 = best > 0.6 ? storeEnd(P, Q[2 * i], Q[2 * i + 1], -dx, -dz) : 0;
        if ((e0 || e1) && L > e0 + e1 + 0.05) {
          const over = high > clad + 0.4, h = over ? clad + 0.4 : 0;
          out.walls.add(g.x(L - e1), g.z(L - e1), g.x(e0), g.z(e0), bottom, h || y[i] + rim, h || y[j] + rim, zero, e0, L, face);
          if (over) out.walls.add(Q[2 * i], Q[2 * i + 1], Q[2 * j], Q[2 * j + 1], clad - 0.1, y[i] + rim, y[j] + rim, zero, 0, L, face);
          continue;
        }
      }
      out.walls.add(Q[2 * i], Q[2 * i + 1], Q[2 * j], Q[2 * j + 1], bottom, y[i] + rim, y[j] + rim, zero, 0, L, face);
    }
    if (near && out.relief && level && wide > 40 && b.build !== 3) {
      const box = boxOf(Q, wide, 0.5), own = Math.max(1, Math.round((y[0] - zero) / l.storey));
      if (box) rooftop(out.relief, out.solids, Q, y[0], 0.5, b, { ...l, storeys: Math.min(own, l.storeys) }, wide, ageOf(b, l), box, within, y[0] - zero);
    }
    const t = ears(Q), o = out.solids.count, c = level ? flat : pavilion ? pavilionRoof : top;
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
    // (what stands steeper than 60° on a big building is no roof, but a wall that leans: a tower that spreads at its foot)
    if (!level && ny < 0.5 && wide / Math.max(ny, 0.05) > 60 && l.storeys >= 8 && t.length) {
      const face: Face = { ...faces[0], has: faces[0].has & ~(HAS.shop | HAS.lobby | HAS.shutter) };
      asFront(face, l), out.walls.lean(Q, y, t, [nx, ny, nz], zero, l.bay, face);
      continue;
    }
    for (let i = 0; i < m; i++) out.solids.vertex(Q[2 * i], y[i], Q[2 * i + 1], nx, ny, nz, c);
    for (let q = 0; q < t.length; q += 3) out.solids.index.push3(o + t[q], o + t[q + 2], o + t[q + 1]);
  }
}

const COPE = paint('#a2a5a5', STUFF.metal);
/** a flat roof's coat: urethane in greys and greens, sheets, cement */
const COATS = ['#8f918f', '#a3a49f', '#7d8780', '#96948c', '#74797a', '#87928b', '#b1b0aa'];
function flatRoof(s: Solids, P: number[], top: number, parapet: number, l: Look, near: boolean, A: number, d: Dice, on?: { r: Relief; b: Building; age: number; H: number }) {
  const t = ears(P), n = P.length / 2, o = s.count, c = paint(d.pick(COATS), STUFF.membrane);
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
    if (on) coping(s, new Plane(ax, az, bx, bz, 0, L), y, COPE), guardrail(on.r, new Plane(ax, az, bx, bz, 0, L), y, l, on.H, on.age);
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

/** where signs stand out over the street among the walls' faces from `from` on: x, z (m) */
function standsOut(w: Walls, from: number, f: Plane): Side['mast'] {
  const p = w.pos.a, x0 = f.x(0), z0 = f.z(0);
  let x = 0, z = 0, n = 0;
  for (let i = 3 * from; i < 3 * w.count; i += 3) if ((p[i] - x0) * f.nx + (p[i + 2] - z0) * f.nz > 0.55) (x += p[i]), (z += p[i + 2]), n++;
  return n ? [x / n, z / n] : undefined;
}
/** where the plates written since `from` are on a wall: a box round each, 6 cm wider (a mast's reach a little further along it) */
function hangs(w: Walls, from: number, f: Plane): [number, number, number, number][] {
  const p = w.pos.a, x0 = f.x(0), z0 = f.z(0), out: [number, number, number, number][] = [];
  for (let i = from; i + 3 < w.count; i += 4) {
    const r: [number, number, number, number] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let k = 3 * i; k < 3 * i + 12; k += 3) {
      const u = (p[k] - x0) * f.rx + (p[k + 2] - z0) * f.rz, y = p[k + 1] - f.zero;
      (r[0] = Math.min(r[0], u - 0.06)), (r[1] = Math.max(r[1], u + 0.06)), (r[2] = Math.min(r[2], y - 0.06)), (r[3] = Math.max(r[3], y + 0.06));
    }
    out.push(r);
  }
  return out;
}
/** what the roofs of one house have in common */
interface Roofing {
  slope: number;
  hip: boolean;
  c: Paint;
  colour: string;
  stuff: number;
}
const roofing = (d: Dice): Roofing => {
  const slope = d.range(0.36, 0.52), hip = d.chance(0.4);
  const [colour, stuff] = coverOf(d.next(), d.next());
  return { slope, hip, c: paint(colour, stuff), colour, stuff };
};
/** a house's roof over its box, or over a part of it (`roofPlan.ts`): gable or hip, with eaves */
function gable({ solids: s, walls }: HouseOut, b: RoofPart, zero: number, top: number, l: Look, { slope, hip, c, colour, stuff }: Roofing, near: boolean, relieved = false): Pitch {
  let { w, d: depth, dx, dz } = b;
  if (w < depth && !b.wing) [w, depth, dx, dz] = [depth, w, -dz, dx];
  const e = near ? 0.45 : 0.4, W = w / 2 + e, D = depth / 2 + e, rise = D * slope, y = top - 0.12, ends = b.wing ? [1] : [1, -1];
  const under = paint('#c9c4b8', STUFF.paint);
  const p = (u: number, v: number, q: number): [number, number, number] => [b.x + dx * u - dz * v, q, b.z + dz * u + dx * v];
  // where the ridge ends, short of the eaves over a hip; a wing's runs on into the main roof, its eaves (`I`) end where they meet the other's
  const inset = hip ? Math.min(D, (b.wing ? 2 : 1) * W - 0.3) : 0, R = W - inset, valley = b.wing === 'slope', R0 = b.wing ? w / 2 + (valley ? depth / 2 + 0.05 : 0.02) : R, I = b.wing ? w / 2 - (valley ? e - 0.05 : -0.02) : W, ridge = y + rise;
  // the two long slopes (v < 0 lies on the left of the direction)
  s.quad(p(-I, D, y), p(W, D, y), p(R, 0, ridge), p(-R0, 0, ridge), c);
  s.quad(p(W, -D, y), p(-I, -D, y), p(-R0, 0, ridge), p(R, 0, ridge), c);
  if (hip) for (const q of ends) s.tri(p(q * W, q * D, y), p(q * W, -q * D, y), p(q > 0 ? R : -R0, 0, ridge), c);
  else {
    const g = w / 2 + 0.02, k = depth / 2, up = y + rise * (1 - k / D);
    // gable ends, clad as the walls are, two centimetres before those they reach down over (in the walls' own plane the two showed through each other)
    const face: Face = { front: l.front, seed: l.seed, bays: 1, storeys: 0, ground: l.ground, storey: l.storey, has: 0, ...cladded({ ...l.clad, under: l.clad.clad, tone: 0 }), age: l.age, eaves: true };
    for (const q of ends) for (const [v0, v1] of [[-k, 0], [0, k]]) {
      const a = p(q * g, q * v0, 0), f = p(q * g, q * v1, 0);
      walls.add(a[0], a[2], f[0], f[2], top - 0.3, (v0 ? up : ridge) - 0.03, (v0 ? ridge : up) - 0.03, zero, v0 ? k : 0, depth, face);
    }
  }
  const laid: Pitch = { x: b.x, z: b.z, dx, dz, W, D, y, ridge, hip, R, stuff, colour, ...(b.wing ? { inner: [I, R0] as const } : {}) };
  if (!near) return laid;
  // the eaves' edge and underside
  const r = hash(l.seed, 211), trim = paint(r < 0.45 ? '#d9d6cd' : r < 0.75 ? '#4a3e36' : '#8d8f8f', STUFF.paint), gutter = paint(['#d8d5c8', '#4b4038', '#8c9091'][Math.floor(hash(l.seed, 212) * 3)], STUFF.paint);
  const t = 0.16, ring: [number, number][] = [[-I, D], [W, D], [W, -D], [-I, -D]];
  for (let i = 0; i < 4; i++) {
    if (i % 2 && (!hip || !ends.includes(2 - i))) continue;
    const [au, av] = ring[i], [bu, bv] = ring[(i + 1) % 4], out = 0.055, l0 = Math.hypot(bu - au, bv - av), mu = (au + bu) / 2, mv = (av + bv) / 2;
    s.quad(p(au, av, y - t), p(bu, bv, y - t), p(bu, bv, y), p(au, av, y), trim);
    // (the gutter before it)
    const [gx, , gz] = p(mu + (i % 2 ? Math.sign(mu) * out : 0), mv + (i % 2 ? 0 : Math.sign(mv) * out), 0), [ex, ez] = i % 2 ? [-dz, dx] : [dx, dz];
    if (!relieved) s.box(gx, gz, y - 0.115, y - 0.02, l0, 0.11, ex, ez, gutter, 63);
  }
  if (hip) s.quad(p(-I, -D, y - t), p(W, -D, y - t), p(W, D, y - t), p(-I, D, y - t), under);
  else {
    const g = w / 2, i = b.wing ? I : g;
    // (all of it: a roof may reach over a corner the outline leaves open, and one looks up there)
    s.quad(p(-i, -D, y - t), p(g, -D, y - t), p(g, D, y - t), p(-i, D, y - t), under);
    // the boards along a gable's slopes, their back, and the roof's underside before the gable
    for (const q of ends) for (const e2 of [1, -1]) {
      const a = p(q * W, e2 * D, y - t), f = p(q * W, 0, ridge - t), h = p(q * W, 0, ridge + 0.03), j = p(q * W, e2 * D, y + 0.03), a1 = p(q * g, e2 * D, y - t + 0.05), f1 = p(q * g, 0, ridge - t + 0.05), a2 = p(q * W, e2 * D, y - t + 0.05), f2 = p(q * W, 0, ridge - t + 0.05);
      if (q * e2 > 0) s.quad(a, f, h, j, trim), s.quad(f, a, j, h, trim), s.quad(a1, f1, f2, a2, under);
      else s.quad(f, a, j, h, trim), s.quad(a, f, h, j, trim), s.quad(f1, a1, a2, f2, under);
      // (the end of the boxed eaves, beside the wall's corner: open, one saw the sky through the roof there)
      const k = depth / 2, q0 = p(q * g, e2 * k, y - t), q1 = p(q * g, e2 * D, y - t), q2 = p(q * g, e2 * D, y - t + 0.05), q3 = p(q * g, e2 * k, y - t + 0.05 + (D - k) * slope);
      if (q * e2 > 0) s.quad(q1, q0, q3, q2, under);
      else s.quad(q0, q1, q2, q3, under);
    }
  }
  return laid;
}

function underside(s: Solids, P: number[], y: number) {
  const t = ears(P), o = s.count, c = paint('#8a8a86', STUFF.concrete, 0.8);
  for (let i = 0; i < P.length / 2; i++) s.vertex(P[2 * i], y, P[2 * i + 1], 0, -1, 0, c);
  for (let q = 0; q < t.length; q += 3) s.index.push3(o + t[q], o + t[q + 1], o + t[q + 2]);
}

/** the balconies of a block of flats along one wall: a slab and a breast wall per storey, screens between the flats */
function balconies({ solids: s, walls }: HouseOut, plane: Plane, zero: number, l: Look, d: Dice, w: Wall, face: Face) {
  const { ax, az, bx, bz, L } = plane, gallery = face.front === FRONT.gallery;
  // (seen from outside, u runs from b to a)
  const dx = (ax - bx) / L, dz = (az - bz) / L, nx = -dz, nz = dx;
  // the outside is on the left of a → b
  const ox = (bz - az) / L, oz = -(bx - ax) / L;
  void nx, void nz;
  const deep = Math.min(1.35, w.gap >= 4 ? 1.35 : 0.9), first = 1, slab = paint('#b7b3aa', STUFF.concrete), solid = d.chance(0.45) || gallery;
  const front = solid ? paint(l.colour, STUFF.tile, 0.95) : paint('#7f8b90', STUFF.glass), rail = paint('#9aa0a2', STUFF.metal), screen = paint('#cfcfc8', STUFF.metal);
  const m = 0.35, len = L - 2 * m;
  for (let f = first; f < l.storeys; f++) {
    const y = zero + l.ground + (f - 1) * l.storey, cx = (ax + bx) / 2 + (ox * deep) / 2, cz = (az + bz) / 2 + (oz * deep) / 2;
    s.box(cx, cz, y - 0.16, y + 0.02, len, deep, dx, dz, slab, gallery ? 0b011111 : 0b111111);
    if (gallery) walls.ceiling(plane, m, L - m, y - 0.16 - zero, deep, face);
    // the breast wall stands on the slab's outer edge
    const fx = (ax + bx) / 2 + ox * (deep - 0.06), fz = (az + bz) / 2 + oz * (deep - 0.06);
    s.box(fx, fz, y + 0.02, y + (solid ? 1.12 : 0.98), len, 0.1, dx, dz, front, 0b011111);
    if (!solid) s.box(fx, fz, y + 1.08, y + 1.14, len, 0.07, dx, dz, rail, 0b111111);
    for (const q of [1, -1]) s.box((ax + bx) / 2 + dx * q * (len / 2 - 0.05) + (ox * deep) / 2, (az + bz) / 2 + dz * q * (len / 2 - 0.05) + (oz * deep) / 2, y + 0.02, y + 1.1, 0.1, deep, dx, dz, front, 0b011111);
    const flats = gallery ? 0 : Math.max(1, Math.round(L / (l.bay * 2)));
    for (let k = 1; k < flats; k++) {
      const u = (k / flats - 0.5) * L;
      s.box((ax + bx) / 2 + dx * u + (ox * deep) / 2, (az + bz) / 2 + dz * u + (oz * deep) / 2, y + 0.02, y + Math.min(2.2, l.storey - 0.4), 0.05, deep - 0.12, dx, dz, screen, 0b000011);
    }
  }
}
export { linear };
