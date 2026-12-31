// The city's data as it travels: what `tools/city/pack.ts` writes and the streaming workers read, in one place so the
// two cannot drift apart. The city is cut into sheets of 512 m (a file each, gzipped), a sheet into 4 × 4 tiles of
// 128 m, which are what is built and thrown away while driving. Everything in a sheet is survey data (outlines,
// heights, kinds of ground, lines on the road, places of things): the looks are made from it on the player's machine.
//
// Lengths are whole centimetres (decimetres where said), places are measured from their tile's north-west corner
// (+x east, +z south, as everywhere in the game).
import { fitEastRoads } from './eastRoads';
import { fitHatsudai } from './hatsudai';
import { fitNarukoRoads } from './narukoRoads';
import { fitNishiMerge } from './nishiJct';
import { fitNishiSplit } from './nishiJctSplit';

/**
 * The number the pack carries (`index.json` and the first byte of every file). One more with every pack that a game of
 * before would misread, or whose files do not belong to the index of the one before: a page left open while the game
 * is updated then reads nothing of it (`OTHER_FORMAT`), and is loaded anew.
 */
export const FORMAT = 4;
/** what is thrown over data of another `FORMAT` */
export const OTHER_FORMAT = 'the city\'s data is of another version';
export const TILE = 128;
export const SHEET = 512;
/** tiles along a sheet's side */
export const PER = SHEET / TILE;
/** the height lattice's step (m) and its points along a sheet's side */
export const LATTICE = 2;
export const POINTS = SHEET / LATTICE + 1;
/** one step of a stored height (cm) */
const STEP_Y = 2;

/**
 * What the ground is made of. `wall`: the top of a wall between two streets or tracks at different heights; `void`:
 * open over an underpass; `air`: where a deck ends over what lies below it, `void` there: where it meets the ground
 */
export const KIND = { road: 0, pavement: 1, island: 2, lot: 3, green: 4, wood: 5, dirt: 6, gravel: 7, ballast: 8, water: 9, void: 10, tarred: 11, site: 12, tiled: 13, earth: 14, air: 15, wall: 17 } as const;
/** the ground round the buildings, by what covers it: concrete, asphalt, slabs or tiles, earth and gravel */
export const isLot = (kind: number) => kind === KIND.lot || kind === KIND.tarred || kind === KIND.tiled || kind === KIND.earth;

export interface Border {
  left: number;
  right: number;
  closed: boolean;
  /** x, z (cm) */
  pts: number[];
  /**
   * Where the ground steps, or lies too near a step for the lattice to say how high it is: the height of what lies on
   * the left and on the right at each point (cm over the sea, without what the kinds stand above the land)
   */
  y?: number[];
}

/** one wall of a building, by the outline's points i → i + 1 */
export const GAP = [0.35, 0.8, 1.6, 3, 6, 12, 24];
export const STREET = [0, 4.2, 6.5, 9, 14, 22, 35];
export interface Wall {
  /** how far the next building stands off it: class 0 (touching, < 0.35 m) … 7 (24 m and more), see GAP */
  gap: number;
  /** the street it looks on: 0 none, else 1 (alley, under 4.2 m) … 7 (35 m and more), see STREET */
  street: number;
  /** how far that street is: 0 (within 1.2 m), 1 (3 m), 2 (7 m), 3 (20 m) */
  set: number;
}

export interface Building {
  /** the outline (cm), clockwise on a map with north up: outside is on the left of the way round */
  ring: number[];
  /** ground at the building, height of the roof above it (dm) */
  base: number;
  height: number;
  storeys: number;
  /** USE */
  use: number;
  /** 0 timber, 1 quasi-fireproof, 2 fireproof (steel, concrete), 3 stands over a street: open up to 5 m */
  build: number;
  /** its quarter: index into the city's list of names */
  town: number;
  walls: Wall[];
  /** a surveyed roof: pieces of it (cm), each with its height above `base` (dm): one if it lies level, else one per point */
  roofs: { ring: number[]; y: number[] }[];
  /** one of the small houses on a lane of bars, and how many of these have a closed door instead of a window (0 … 1; `stations.ts` `LANES`; not in the pack) */
  lane?: number;
}
export const USE = { office: 0, shop: 1, hotel: 2, house: 3, flats: 4, mixed: 5, works: 6, public: 7, school: 8, transport: 9, factory: 10, other: 11 } as const;

/** where a line or a thing stands: on the ground, on a bridge's deck, in an underpass */
export const LEVEL = { ground: 0, deck: 1, under: 2 } as const;

/** a painted line along a road */
export interface Line {
  /** 0 white, 1 yellow */
  colour: number;
  /** width (cm) */
  width: number;
  /** 0 solid, else painted `on` m, open `off` m (dm), begun `phase` (dm) into the pattern */
  on: number;
  off: number;
  phase: number;
  level: number;
  pts: number[];
}
/** a zebra crossing (`w` m across the road, `l` m along it) or a stop line (`l` thick): its middle and the road's heading */
export interface Bar {
  zebra: boolean;
  x: number;
  z: number;
  /** heading of the traffic (0 = +z, a quarter turn = +x; 1/256 turns) */
  a: number;
  /** cm */
  w: number;
  l: number;
  level: number;
}
/** writing on the road, `GLYPH` */
export interface Glyph {
  g: number;
  x: number;
  z: number;
  a: number;
  level: number;
}
export const GLYPH = {
  stop: 0, limit20: 1, limit30: 2, limit40: 3, limit50: 4, limit60: 5, ahead: 6, left: 7, right: 8, aheadLeft: 9, aheadRight: 10, leftRight: 11,
  diamond: 12, cross: 13, tee: 14, bus: 15, school: 16, all: 17, bicycle: 18, taxi: 19, slow: 20,
} as const;
/**
 * How big each is on the road: across and along (m), by GLYPH. `a` is the heading of whoever reads it: its foot is
 * towards them, x, z its middle. The foot of a `tee` is the street that ends there. Speed limits are yellow (道路標示
 * 105), the rest is white.
 */
export const GLYPH_SIZE: readonly (readonly [number, number])[] = [
  [1.4, 4.2], [1.5, 3.5], [1.5, 3.5], [1.5, 3.5], [1.5, 3.5], [1.5, 3.5], [0.9, 5], [1.2, 5], [1.2, 5], [1.2, 5], [1.2, 5], [1.6, 5],
  [1.5, 5], [1.3, 1.3], [1.3, 1.3], [1.8, 5], [1.9, 5], [1.8, 5], [0.75, 2.4], [1.8, 5], [1.9, 3.5],
];

/** things that stand somewhere */
export interface Prop {
  t: number;
  x: number;
  z: number;
  /** the way it faces (1/256 turns, 0 = +z) */
  a: number;
  /** by kind: see PROP */
  p: number;
  level: number;
  /** Only after unpacking. Keep a prop's seed when removing a neighbour, and mark the four junction lamps carrying the sign ring. */
  slot?: number;
  ring?: true;
}
/** the stairs down to the underground, from their mouth (`PROP.subway`): how long and how wide (m) */
export const STAIRS = { long: 6.4, wide: 2.7 };
export const PROP = {
  /**
   * a vehicle signal on a pole at the kerb, its lamps towards `a` (the traffic it is for drives against `a`);
   * p = controller · 16 + phase · 8 + arm: how far (m, 0–7) the lamps hang out over the road, to the left of `a`;
   * `signalP`, `signalOf`; what it shows and when: signals.ts
   */
  signal: 0,
  /** pedestrian signal at the end of a crossing, facing `a` (across the road, at those who wait on the other side); p as signal, arm 0; the phase is the one in which people walk */
  walkSignal: 1,
  /** street lamp, its arm towards `a` (the road); p: 0 slim LED on a tapered pole (8 m), 1 tall (10 m), 2 double arm on an island, 3 low post in a park or a lane, 4 the strong one at a junction's corner (11 m) */
  lamp: 2,
  /** utility pole, `a` towards the road (its lamp hangs that way, its cross-arms lie along the road); p bit 0: a lamp on it, bit 1: a transformer */
  pole: 3,
  /** a street tree, `a` any way round; p = species (TREE) · 8 + size (0–7: about 5 + size metres high) */
  tree: 4,
  /** a traffic sign facing `a` (whoever reads it comes from there); p = SIGN */
  sign: 5,
  /** bus stop facing the road (`a`): a post 0.75 m behind the kerb; p = 1 with a shelter, 4 m along the kerb, x, z the middle of its posts' row 1.55 m behind it, the roof out over the pavement towards the road */
  busStop: 6,
  /** stairs down to the underground, along the pavement: x, z the middle of their mouth, from which they go down towards `a` (`STAIRS`) */
  subway: 7,
  /**
   * p = 0 bollard, 1 post box, 2 hydrant sign, 3 control cabinet, 4 bicycle rack (1.8 m), 5 bench (1.4 m), 6 traffic mirror,
   * 7 phone box, 8 planter. They stand at the kerb; box, cabinet and rack face the pavement (`a` away from the road), the
   * bench and the phone box the road, the hydrant sign the traffic, a mirror the street that ends before it
   */
  piece: 8,
  /** a blue guide sign (108) over the road facing `a`: its pole stands at the kerb, its arm reaches to the left of `a`; p = index into the city's list of guide signs */
  guide: 9,
  /** a level crossing's post at the kerb: the yellow and black cross, two red lamps and the gate, facing `a` (whoever waits); p = the gate's length (dm) · 2 + (1 = it comes down to the right of `a`, 0 = to the left) */
  gate: 10,
} as const;
/** the phase's bit in a signal's p */
export const PHASE = 8;
export const signalP = (controller: number, phase: 0 | 1, arm = 0) => controller * 16 + phase * PHASE + arm;
export const signalOf = (p: number) => ({ controller: p >> 4, phase: (p & PHASE ? 1 : 0) as 0 | 1, arm: p & 7 });
export const TREE = { ginkgo: 0, zelkova: 1, plane: 2, cherry: 3, camphor: 4, evergreen: 5, shrub: 6 } as const;
/**
 * the signs by the order on road signs (道路標識令), as whoever reads them sees them: 330 止まれ (red triangle on its
 * tip), 323 speed limits, 316 駐車禁止, 303 車両進入禁止, 326-A 一方通行 (`oneWay` its arrow to the left, `oneWayRight` to the
 * right), 407-A 横断歩道, 302 車両通行止め, 325の3 自転車歩行者専用 (`bicycle`: a pavement where bicycles may ride), 311 指定方向外
 * 進行禁止 (white arrows on blue for what is allowed: `noRight` ahead and left, `noLeft` ahead and right, `aheadOnly`
 * ahead), 208 学校あり. Their middle hangs 1.8 to 2.5 m up; two of them may stand less than a metre apart
 */
export const SIGN = {
  stop: 0, limit20: 1, limit30: 2, limit40: 3, limit50: 4, limit60: 5, noParking: 6, noEntry: 7, oneWay: 8, crossing: 9, noVehicles: 10, oneWayRight: 11,
  bicycle: 12, noRight: 13, noLeft: 14, aheadOnly: 15, school: 16,
} as const;

/** things that run along something */
export interface Run {
  t: number;
  /** by kind: see RUN */
  p: number;
  level: number;
  pts: number[];
}
export const RUN = {
  /** guard pipe along a kerb (0.42 m behind it); p: 0 white pipe, 1 brown, 2 rail with a net */
  guard: 0,
  /** hedge in a planting strip along a kerb; p = width (dm) */
  hedge: 1,
  /**
   * wires from pole to pole (points = poles); p = how many bundles: 3 along a bigger street, 2 along a small one, 1 from
   * one street's row to another's. A run is in the tile of its first pole, its last point may lie beyond that tile
   */
  wires: 2,
  /** a wall or fence as mapped, at the edge of a lot or a park; p: 0 blocks, 1 railings, 2 hedge, 3 mesh */
  fence: 3,
} as const;

/** a lattice point where a floor is not */
export const NONE = -32768;
/** the points of a tile's height lattice along its side */
export const SIDE_POINTS = TILE / LATTICE + 1;
/** what a floor is: a street's bridge, the expressway's viaduct, a railway bridge, a road in an open cut, one in a tunnel */
export const FLOOR = { street: 0, viaduct: 1, rail: 2, open: 3, tunnel: 4 } as const;
/**
 * A second ground over or under the first: a bridge's deck, an underpass' road. Made like the ground itself, from
 * borders between kinds (`air` round its edge, `void` where it meets the ground or another floor: both carry the same
 * heights there) and a lattice of heights.
 */
export interface Floor {
  /** FLOOR */
  t: number;
  /** its number in the city: the same in every tile it runs through */
  id: number;
  mid: number;
  borders: Border[];
  /** painted on this floor alone (the expressway's lines) */
  lines: Line[];
  /** SIDE_POINTS² heights (cm), NONE where it does not reach */
  y: Int16Array;
}
/**
 * A piece of a bridge, a tunnel or a railway: `p` its numbers, `pts` its points x, z, y (cm; y over the sea). It is in
 * the tile of its first point (long ones are cut at the tiles' sides), its other points may lie beyond.
 */
export interface Part {
  t: number;
  p: number[];
  pts: number[];
}
export const PART = {
  /** a column from its foot to its head (two points); p = heading (1/256 turns), 0 round or 1 square, its width across the road and along it (dm), 0 concrete or 1 in a jacket of steel, 1 = it stands on the asphalt, on a base of its own */
  pier: 0,
  /** the beam on top of columns, from end to end along its upper edge; p = its width (dm), its depth at the ends and where it is deepest (dm), where that is (0 … 255 along it), 0 concrete or 1 steel */
  beam: 1,
  /** a girder along a deck, its line the upper edge; p = 0 steel box, 1 steel plate, 2 concrete, 3 a truss' or trough's side plate, its width and depth (dm), its paint (GIRDER_PAINT) */
  girder: 2,
  /** a lamp; p = heading of its arm, 0 on a viaduct's edge; or, over the middle of a tunnel's road: heading of the road, 1, half that road's width (dm), known to the tiles beside its own too */
  lamp: 3,
  /** an expansion joint across a floor, from edge to edge; p = the floor's id */
  joint: 4,
  /** a barrier between the two directions; p = 0 concrete, 1 a steel rail; its height (dm) */
  barrier: 5,
  /**
   * the front of a tunnel, or of two side by side: the middle between its outer walls at the mouths' line; p = heading
   * into the tunnel, how deep the portal is (dm; 0: it stands right under the edge of the street above), then per opening
   * from where to where it goes to the right of that middle (dm) and how much higher its road lies than the point (cm).
   * Known to every tile some of its daylight reaches
   */
  portal: 6,
  /** a sign with the clearance over the road, its middle; p = heading (it faces that way), the clearance (dm) */
  clearance: 7,
  /** a track's rails, the points their upper edge between them; p = gauge (cm), 1 = on a bridge */
  rails: 8,
  /** a mast of the overhead line, foot; p = heading across the tracks, its height (dm), 0 a pole, 1 a lattice */
  mast: 9,
  /** what holds the wires over the tracks, from end to end: p = 0 a tube between two masts, 1 a lattice, 2 the bracket of a single mast (its first point); then per wire where it hangs (0 … 255 along it), how far below it the contact wire is (1/20 m) and how far over that the messenger wire (cm) */
  span: 10,
  /** overhead wire along a track: the contact wire's points; p = 1 with a messenger wire: then per point how far over it that is (cm); 0 the contact wire alone (a tram's) */
  wire: 11,
  /** a platform: rows across it, each its left and its right edge; p = 1 where a track runs along the left edges, the right ones, 1 with a roof, the platform's whole length (dm), then per row how far along it is (dm) */
  platform: 12,
  /** where a road ends at a tunnel that is not open: its middle; p = heading of the way out (what closes it faces that way), half the road's width (dm), the height of the wall behind (dm; 0: none, there it is barriers only) */
  closed: 13,
  /**
   * where a ramp comes down its sides are walls: the line of its middle from the wall across its open end to where it
   * lies on the ground; p = the floor's id, how far it reaches left and right of that way (dm), 1 = with the wall across
   */
  bank: 14,
  /** how a bridge's edges are closed (EDGE); p = the floor's id, which; its point says nothing */
  edge: 15,
  /** noise panels on the wall along a viaduct's edge (the deck on the left of the line); p = their height over the road (dm), 1 = the topmost metre lets the light through */
  screen: 16,
  /** the drums before the nose of a ramp; p = heading of the traffic that comes towards them */
  nose: 17,
  /** a sign over the expressway's lanes, its post at the deck's edge; p = heading it faces, index into the city's guide signs, 0 the whole board of that cell, 1 its upper one, 2 its lower one */
  guide: 18,
  /** where tracks go into a tunnel: the middle of its front, at the rails' height; p = heading into it, then per opening from where to where it goes to the right of that middle (dm) and how much higher its rails lie than the point (cm) */
  burrow: 19,
} as const;
/** what closes the edges of a bridge: a wall with a rail on it, railings, a wall with a net on it (over tracks) */
export const EDGE = { wall: 0, railings: 1, net: 2 } as const;

export interface Tile {
  /** the kind of ground in its middle: what a tile without borders is made of */
  mid: number;
  borders: Border[];
  buildings: Building[];
  lines: Line[];
  bars: Bar[];
  glyphs: Glyph[];
  props: Prop[];
  runs: Run[];
  floors: Floor[];
  parts: Part[];
  /** the ways through its parks (cm; not in the sheet's file: `parks.ts` puts them in) */
  ways?: { kind: number; wide: number; pts: number[] }[];
}
export const emptyTile = (mid = KIND.lot as number): Tile => ({ mid, borders: [], buildings: [], lines: [], bars: [], glyphs: [], props: [], runs: [], floors: [], parts: [] });

export interface Sheet {
  i: number;
  j: number;
  /** POINTS × POINTS heights (cm), row by row from the north-west corner */
  y: Int16Array;
  /** PER × PER tiles, row by row; null = nothing is known there (outside the built zone) */
  tiles: (Tile | null)[];
}

// ---- bytes
export class Writer {
  private buf = new Uint8Array(1 << 16);
  private n = 0;
  private room(k: number) {
    if (this.n + k <= this.buf.length) return;
    const b = new Uint8Array(Math.max(this.buf.length * 2, this.n + k));
    b.set(this.buf);
    this.buf = b;
  }
  u8(v: number) {
    this.room(1);
    this.buf[this.n++] = v;
  }
  /** a whole number ≥ 0, seven bits a byte */
  u(v: number) {
    this.room(8);
    if (v < 0 || !Number.isInteger(v)) throw new Error(`not a whole number ≥ 0: ${v}`);
    while (v > 127) (this.buf[this.n++] = (v % 128) + 128), (v = Math.floor(v / 128));
    this.buf[this.n++] = v;
  }
  /** a whole number with a sign */
  s(v: number) {
    this.u(v < 0 ? -2 * v - 1 : 2 * v);
  }
  text(t: string) {
    const b = new TextEncoder().encode(t);
    this.u(b.length);
    this.room(b.length);
    this.buf.set(b, this.n);
    this.n += b.length;
  }
  /** points x, z as steps from the one before */
  points(p: number[], from: [number, number] = [0, 0]) {
    let [x, z] = from;
    this.u(p.length / 2);
    for (let i = 0; i < p.length; i += 2) this.s(p[i] - x), this.s(p[i + 1] - z), (x = p[i]), (z = p[i + 1]);
  }
  /** bytes as they are */
  put(b: Uint8Array) {
    this.room(b.length);
    this.buf.set(b, this.n);
    this.n += b.length;
  }
  get bytes() {
    return this.buf.slice(0, this.n);
  }
}
export class Reader {
  private n = 0;
  constructor(private readonly buf: Uint8Array) {}
  u8() {
    return this.buf[this.n++];
  }
  u() {
    let v = 0, k = 1;
    for (;;) {
      // (a file of another version must not send a reader round and round)
      if (this.n >= this.buf.length) throw new Error('the city\'s data ends too early');
      const b = this.buf[this.n++];
      v += (b & 127) * k;
      if (b < 128) return v;
      k *= 128;
    }
  }
  s() {
    const v = this.u();
    return v & 1 ? -(v + 1) / 2 : v / 2;
  }
  text() {
    const n = this.u();
    return new TextDecoder().decode(this.buf.subarray(this.n, (this.n += n)));
  }
  points(from: [number, number] = [0, 0]) {
    const n = this.u(), p = new Array<number>(2 * n);
    let [x, z] = from;
    for (let i = 0; i < n; i++) (p[2 * i] = x += this.s()), (p[2 * i + 1] = z += this.s());
    return p;
  }
  take(n: number) {
    return this.buf.slice(this.n, (this.n += n));
  }
  get done() {
    return this.n >= this.buf.length;
  }
}

const many = <T>(r: Reader, f: () => T): T[] => {
  const n = r.u(), out = new Array<T>(n);
  for (let i = 0; i < n; i++) out[i] = f();
  return out;
};
function writeBorder(w: Writer, b: Border) {
  w.u8(b.left | (b.closed ? 64 : 0) | (b.y ? 128 : 0)), w.u8(b.right), w.points(b.pts);
  if (!b.y) return;
  // (the left side from point to point, the right one as its step from the left)
  for (let i = 0, last = 0, step = 0; i < b.y.length; i += 2) w.s(b.y[i] - last), w.s(b.y[i + 1] - b.y[i] - step), (last = b.y[i]), (step = b.y[i + 1] - b.y[i]);
}
function readBorder(r: Reader): Border {
  const k = r.u8(), right = r.u8(), pts = r.points(), b: Border = { left: k & 63, right, closed: (k & 64) !== 0, pts };
  if (!(k & 128)) return b;
  b.y = new Array<number>(pts.length);
  for (let i = 0, l = 0, step = 0; i < pts.length; i += 2) (b.y[i] = l += r.s()), (b.y[i + 1] = l + (step += r.s()));
  return b;
}

// ---- a sheet
function writeTile(w: Writer, t: Tile) {
  w.u8(t.mid);
  w.u(t.borders.length);
  for (const b of t.borders) writeBorder(w, b);
  w.u(t.buildings.length);
  for (const b of t.buildings) {
    w.u8((b.use << 4) | (b.build << 1) | (b.roofs.length ? 1 : 0));
    w.u(b.storeys), w.s(b.base), w.u(b.height), w.u(b.town), w.points(b.ring);
    for (const q of b.walls) w.u8(q.gap | (q.street << 3) | (q.set << 6));
    if (!b.roofs.length) continue;
    w.u(b.roofs.length);
    for (const r of b.roofs) {
      w.points(r.ring, [b.ring[0], b.ring[1]]);
      w.u8(r.y.length > 1 ? 1 : 0);
      let y = b.height;
      for (const v of r.y) w.s(v - y), (y = v);
    }
  }
  writeLines(w, t.lines);
  w.u(t.bars.length);
  for (const b of t.bars) w.u8((b.zebra ? 1 : 0) | (b.level << 1)), w.s(b.x), w.s(b.z), w.u8(b.a), w.u(b.w), w.u(b.l);
  w.u(t.glyphs.length);
  for (const g of t.glyphs) w.u8(g.g), w.u8(g.level), w.s(g.x), w.s(g.z), w.u8(g.a);
  w.u(t.props.length);
  for (const p of t.props) w.u8((p.t << 2) | p.level), w.s(p.x), w.s(p.z), w.u8(p.a), w.u(p.p);
  w.u(t.runs.length);
  for (const r of t.runs) w.u8((r.t << 2) | r.level), w.u(r.p), w.points(r.pts);
  w.u(t.floors.length);
  for (const f of t.floors) {
    w.u8(f.t), w.u(f.id), w.u8(f.mid), w.u(f.borders.length);
    for (const b of f.borders) writeBorder(w, b);
    writeLines(w, f.lines);
    // (runs without heights and with them in turn; a height as its step from what its neighbours before make likely)
    const n = SIDE_POINTS, { y } = f;
    for (let k = 0, on = false; k < y.length; on = !on) {
      let e = k;
      while (e < y.length && (y[e] !== NONE) === on) e++;
      w.u(e - k);
      if (on) for (let q = k; q < e; q++) w.s(y[q] - guess(y, q, n));
      k = e;
    }
  }
  w.u(t.parts.length);
  for (const p of t.parts) {
    w.u8(p.t), w.u(p.p.length);
    for (const v of p.p) w.s(v);
    w.u(p.pts.length / 3);
    for (let i = 0; i < p.pts.length; i++) w.s(p.pts[i] - (i > 2 ? p.pts[i - 3] : 0));
  }
}
function writeLines(w: Writer, lines: Line[]) {
  w.u(lines.length);
  for (const l of lines) {
    w.u8(l.colour | (l.level << 1) | (l.on ? 8 : 0)), w.u(l.width);
    if (l.on) w.u(l.on), w.u(l.off), w.u(l.phase);
    w.points(l.pts);
  }
}
const readLines = (r: Reader): Line[] => many(r, () => {
  const k = r.u8(), width = r.u(), dash = (k & 8) !== 0;
  const on = dash ? r.u() : 0, off = dash ? r.u() : 0, phase = dash ? r.u() : 0;
  return { colour: k & 1, width, on, off, phase, level: (k >> 1) & 3, pts: r.points() };
});
/** a floor's height as the ones before it make it likely: the plane through three of them, else the nearest */
const guess = (y: Int16Array, k: number, n: number) => {
  const l = k % n ? y[k - 1] : NONE, u = k >= n ? y[k - n] : NONE, c = k % n && k >= n ? y[k - n - 1] : NONE;
  return l !== NONE && u !== NONE && c !== NONE ? l + u - c : l !== NONE ? l : u !== NONE ? u : 0;
};
/**
 * A wall the survey calls shut (`gap` 0, 1: its rays started in the house's own cells) though it stands on a street: where no other house lies within 1.5 m of it, it looks as far as that street is
 * wide. (Some forty-five walls in the whole town; one of them was nine metres of plaster along the lane of the small bars.)
 */
function openToStreet(all: Building[]) {
  for (const b of all) for (const [i, w] of b.walls.entries()) {
    if (!w.street || w.gap > 1 || w.set) continue;
    const q = b.ring, j = (2 * i + 2) % q.length, dx = q[j] - q[2 * i], dz = q[j + 1] - q[2 * i + 1], L = Math.hypot(dx, dz);
    if (L < 160) continue;
    let free = 0;
    for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) if ([50, 100, 150].every((o) => !all.some((h) => inRing(h.ring, q[2 * i] + dx * t + (dz / L) * o, q[2 * i + 1] + dz * t - (dx / L) * o)))) free++;
    if (free > 3) w.gap = Math.min(6, w.street + 2);
  }
}
function inRing(q: number[], x: number, z: number) {
  let odd = false;
  for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) if (q[i + 1] > z !== q[j + 1] > z && x < ((q[j] - q[i]) * (z - q[i + 1])) / (q[j + 1] - q[i + 1]) + q[i]) odd = !odd;
  return odd;
}
function readTile(r: Reader): Tile {
  const mid = r.u8();
  const borders = many(r, () => readBorder(r));
  const buildings = many(r, () => {
    const k = r.u8(), storeys = r.u(), base = r.s(), height = r.u(), town = r.u(), ring = r.points(), walls: Wall[] = [];
    for (let i = 0; i < ring.length / 2; i++) {
      const q = r.u8();
      walls.push({ gap: q & 7, street: (q >> 3) & 7, set: q >> 6 });
    }
    const roofs = k & 1 ? many(r, () => {
      const p = r.points([ring[0], ring[1]]), n = r.u8() ? p.length / 2 : 1, y: number[] = [];
      for (let i = 0, v = height; i < n; i++) y.push((v += r.s()));
      return { ring: p, y };
    }) : [];
    return { ring, base, height, storeys, use: k >> 4, build: (k >> 1) & 3, town, walls, roofs };
  });
  openToStreet(buildings);
  const lines = readLines(r);
  const bars = many(r, () => {
    const k = r.u8();
    return { zebra: (k & 1) === 1, x: r.s(), z: r.s(), a: r.u8(), w: r.u(), l: r.u(), level: k >> 1 };
  });
  const glyphs = many(r, () => {
    const g = r.u8(), level = r.u8();
    return { g, x: r.s(), z: r.s(), a: r.u8(), level };
  });
  const props = many(r, () => {
    const k = r.u8();
    return { t: k >> 2, x: r.s(), z: r.s(), a: r.u8(), p: r.u(), level: k & 3 };
  });
  const runs = many(r, () => {
    const k = r.u8(), p = r.u();
    return { t: k >> 2, p, level: k & 3, pts: r.points() };
  });
  const floors = many(r, (): Floor => {
    const t = r.u8(), id = r.u(), mid = r.u8(), borders = many(r, () => readBorder(r)), lines = readLines(r), n = SIDE_POINTS, y = new Int16Array(n * n).fill(NONE);
    for (let k = 0, on = false; k < y.length; on = !on) {
      const e = k + r.u();
      if (e > y.length) throw new Error('a floor reaches beyond its tile');
      if (on) for (; k < e; k++) y[k] = r.s() + guess(y, k, n);
      k = e;
    }
    return { t, id, mid, borders, lines, y };
  });
  const parts = many(r, (): Part => {
    const t = r.u8(), p = many(r, () => r.s()), pts = new Array<number>(3 * r.u());
    for (let i = 0; i < pts.length; i++) pts[i] = r.s() + (i > 2 ? pts[i - 3] : 0);
    return { t, p, pts };
  });
  return { mid, borders, buildings, lines, bars, glyphs, props, runs, floors, parts };
}

export function encodeSheet(s: Sheet): Uint8Array {
  const w = new Writer();
  w.u8(FORMAT), w.s(s.i), w.s(s.j);
  // heights as what is left when the plane through the three neighbours before is taken off
  const q = (k: number) => Math.round(s.y[k] / STEP_Y), n = POINTS;
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++)
    w.s(q(k) - (i && j ? q(k - 1) + q(k - n) - q(k - n - 1) : i ? q(k - 1) : j ? q(k - n) : 0));
  for (const t of s.tiles) {
    w.u8(t ? 1 : 0);
    if (t) writeTile(w, t);
  }
  return w.bytes;
}

export function decodeSheet(b: Uint8Array): Sheet {
  const r = new Reader(b);
  if (r.u8() !== FORMAT) throw new Error(OTHER_FORMAT);
  const i0 = r.s(), j0 = r.s(), n = POINTS, y = new Int16Array(n * n);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) y[k] = r.s() + (i && j ? y[k - 1] + y[k - n] - y[k - n - 1] : i ? y[k - 1] : j ? y[k - n] : 0);
  for (let k = 0; k < y.length; k++) y[k] *= STEP_Y;
  const tiles: (Tile | null)[] = [];
  for (let k = 0; k < PER * PER; k++) tiles.push(r.u8() ? readTile(r) : null);
  return { i: i0, j: j0, y, tiles };
}

// ---- how high the houses stand, coarsely and for the whole city: what shades a place (`light.ts`)
export interface Tops {
  x0: number;
  z0: number;
  /** m */
  cell: number;
  nx: number;
  nz: number;
  /** the height above the sea of the roof over each cell's middle, in steps of `TOP_STEP`; 0 = open */
  a: Uint8Array;
}
/** m */
export const TOP_STEP = 1.25;
export function encodeTops(t: Tops): Uint8Array {
  const w = new Writer();
  w.u8(FORMAT), w.s(t.x0), w.s(t.z0), w.u(t.cell), w.u(t.nx), w.u(t.nz), w.put(t.a);
  return w.bytes;
}
export function decodeTops(b: Uint8Array): Tops {
  const r = new Reader(b);
  if (r.u8() !== FORMAT) throw new Error(OTHER_FORMAT);
  const x0 = r.s(), z0 = r.s(), cell = r.u(), nx = r.u(), nz = r.u();
  return { x0, z0, cell, nx, nz, a: r.take(nx * nz) };
}
/** calls `put` for every cell of a grid (its corner at 0, `cell` wide) whose middle lies inside an outline */
export function fill(ring: ArrayLike<number>, cell: number, nx: number, nz: number, put: (i: number, j: number) => void, k = 1, ox = 0, oz = 0) {
  const n = ring.length / 2;
  let z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) (z0 = Math.min(z0, ring[2 * i + 1])), (z1 = Math.max(z1, ring[2 * i + 1]));
  const cut: number[] = [];
  for (let j = Math.max(0, Math.ceil((z0 * k + oz) / cell - 0.5)); j <= Math.min(nz - 1, Math.floor((z1 * k + oz) / cell - 0.5)); j++) {
    const z = (j + 0.5) * cell;
    cut.length = 0;
    for (let i = 0; i < n; i++) {
      const q = (i + 1) % n, az = ring[2 * i + 1] * k + oz, bz = ring[2 * q + 1] * k + oz;
      if (az <= z === bz <= z) continue;
      const ax = ring[2 * i] * k + ox, bx = ring[2 * q] * k + ox;
      cut.push(ax + ((bx - ax) * (z - az)) / (bz - az));
    }
    cut.sort((a, b) => a - b);
    for (let c = 0; c + 1 < cut.length; c += 2) for (let i = Math.max(0, Math.ceil(cut[c] / cell - 0.5)); i <= Math.min(nx - 1, Math.floor(cut[c + 1] / cell - 0.5)); i++) put(i, j);
  }
}

// ---- the streets as a network: the map, the way there, the traffic
export const ROAD = { lane: 1, street: 2, tertiary: 3, secondary: 4, primary: 5, trunk: 6, motorway: 7, walk: 0 } as const;
export interface Street {
  /** nodes it runs between */
  a: number;
  b: number;
  /** ROAD */
  cls: number;
  link: boolean;
  /** only from a to b */
  oneway: boolean;
  /** lanes with the line and against it (0 and 0: a street without lines, both ways share it) */
  fwd: number;
  back: number;
  /** 0 ground, 1 … bridge, −1 … under ground (−1 of an underpass that can be driven, others are not in the list) */
  level: number;
  /** km/h */
  limit: number;
  /** index into the names, 0 = none */
  name: number;
  /** x, z (dm, from the city's origin) */
  line: number[];
  /** the carriageway's edges left and right of the line, the pavements beside it (dm, medians) */
  l: number;
  r: number;
  pl: number;
  pr: number;
  /** where the open street begins and ends: its distance from either node (dm) */
  ma: number;
  mb: number;
  /** heights (cm) every ~4 m, for bridges, underpasses and the open ramps that lead into them only */
  y: number[];
  /**
   * the arrows on the lanes: one GLYPH per lane with the line, from its left, then on a two-way street one per lane
   * against it, from that traffic's left (255 = no arrow; [] = none are painted)
   */
  turn: number[];
  /** where vehicles halt on it, in the order of the line */
  holds: Hold[];
}
/** a stop line: vehicles wait here for a signal, halt for 止まれ, or give way to people on a crossing without signals */
export interface Hold {
  /** its place along the line, from `a` (dm) */
  at: number;
  /** for the traffic against the line */
  back: boolean;
  /** HOLD */
  kind: number;
  /** for a signal: its controller and the phase in which this traffic has green */
  signal: number;
  phase: 0 | 1;
}
export const HOLD = { signal: 0, stop: 1, yield: 2 } as const;
export interface Node {
  /** dm */
  x: number;
  z: number;
  /** its signals' controller (0 = none) */
  signal: number;
}
/** a set of signals that change together */
export interface Controller {
  /** s, for the whole round and where in it this one is */
  cycle: number;
  offset: number;
  /** the share of the round that belongs to phase 0 (the bigger street) */
  split: number;
}
export interface Roads {
  names: string[];
  nodes: Node[];
  streets: Street[];
  /** index 0 is not used */
  controllers: Controller[];
}

export function encodeRoads(g: Roads): Uint8Array {
  const w = new Writer();
  w.u8(FORMAT);
  w.u(g.names.length);
  for (const n of g.names) w.text(n);
  w.u(g.nodes.length);
  let x = 0, z = 0;
  for (const n of g.nodes) w.s(n.x - x), w.s(n.z - z), w.u(n.signal), (x = n.x), (z = n.z);
  w.u(g.controllers.length);
  for (const c of g.controllers) w.u(c.cycle), w.u(c.offset), w.u8(Math.round(c.split * 200));
  w.u(g.streets.length);
  for (const s of g.streets) {
    w.u(s.a), w.u(s.b), w.u8(s.cls | (s.link ? 8 : 0) | (s.oneway ? 16 : 0) | (s.y.length ? 32 : 0) | (s.turn.length ? 64 : 0) | (s.holds.length ? 128 : 0)), w.u8((s.fwd << 4) | s.back);
    w.s(s.level), w.u(s.limit), w.u(s.name), w.u(s.l), w.u(s.r), w.u(s.pl), w.u(s.pr), w.u(s.ma), w.u(s.mb);
    w.points(s.line, [g.nodes[s.a].x, g.nodes[s.a].z]);
    if (s.y.length) {
      w.u(s.y.length);
      let y = 0;
      for (const v of s.y) w.s(v - y), (y = v);
    }
    if (s.turn.length) {
      w.u(s.turn.length);
      for (const t of s.turn) w.u8(t);
    }
    if (s.holds.length) {
      w.u(s.holds.length);
      for (const h of s.holds) {
        w.u(h.at), w.u8((h.back ? 1 : 0) | (h.phase << 1) | (h.kind << 2));
        if (h.kind === HOLD.signal) w.u(h.signal);
      }
    }
  }
  return w.bytes;
}

/** The map used by the town and all its workers, with local junction corrections. */
export function decodeRoads(b: Uint8Array): Roads {
  const roads = readRoadSurvey(b);
  fitEastRoads(roads);
  fitHatsudai(roads);
  fitNishiMerge(roads);
  fitNishiSplit(roads);
  fitNarukoRoads(roads);
  return roads;
}

/** The network as stored. The packer and the round-trip check need the original lines. */
export function readRoadSurvey(b: Uint8Array): Roads {
  const r = new Reader(b);
  if (r.u8() !== FORMAT) throw new Error(OTHER_FORMAT);
  const names = many(r, () => r.text());
  let x = 0, z = 0;
  const nodes = many(r, () => ({ x: (x += r.s()), z: (z += r.s()), signal: r.u() }));
  const controllers = many(r, () => ({ cycle: r.u(), offset: r.u(), split: r.u8() / 200 }));
  const streets = many(r, () => {
    const a = r.u(), b2 = r.u(), k = r.u8(), lanes = r.u8(), level = r.s(), limit = r.u(), name = r.u(), l = r.u(), rr = r.u(), pl = r.u(), pr = r.u(), ma = r.u(), mb = r.u();
    const line = r.points([nodes[a].x, nodes[a].z]), y: number[] = [], turn: number[] = [], holds: Hold[] = [];
    if (k & 32) for (let i = 0, n = r.u(), v = 0; i < n; i++) y.push((v += r.s()));
    if (k & 64) for (let i = 0, n = r.u(); i < n; i++) turn.push(r.u8());
    if (k & 128) for (let i = 0, n = r.u(); i < n; i++) {
      const at = r.u(), q = r.u8(), kind = q >> 2;
      holds.push({ at, back: (q & 1) !== 0, kind, signal: kind === HOLD.signal ? r.u() : 0, phase: (q & 2 ? 1 : 0) as 0 | 1 });
    }
    return { a, b: b2, cls: k & 7, link: (k & 8) !== 0, oneway: (k & 16) !== 0, fwd: lanes >> 4, back: lanes & 15, level, limit, name, line, l, r: rr, pl, pr, ma, mb, y, turn, holds };
  });
  return { names, nodes, streets, controllers };
}

export interface Under {
  name: string;
  /** x, z, y (m) every 2 m */
  pts: number[];
  half: number;
  fwd: number;
  back: number;
  roof: [number, number][];
  body: [number, number];
}
export interface Track {
  /** x, z, y (m) */
  pts: number[];
  /** 0 on the ground, > 0 on a bridge */
  level: number;
  /** a running line (else a siding) */
  main: boolean;
  name: number;
}
/** the city's index: small enough to be plain JSON */
export interface CityIndex {
  format: number;
  /** sheets there are, as "i_j" */
  sheets: string[];
  /** quarters: the name, its middle (m), its size (m) */
  towns: { name: string; x: number; z: number; r: number }[];
  /** the ward's border (m) */
  border: number[][];
  under: Under[];
  tracks: Track[];
  lines: string[];
  /** guide signs over the road: the place each way out leads to, the number of the road ahead (国道20, 都道305), the junction's name */
  guides: {
    ahead?: string;
    left?: string;
    right?: string;
    route?: string;
    name?: string;
    /** an expressway's, white on green; none: the board as above, two: two low boards in one cell ("name|what|how far or an arrow") */
    fast?: string[];
  }[];
  /** the junctions with a name on their signals: the controllers (`Roads.controllers`) of each */
  crossings: Record<string, number[]>;
  /** stations, parks, shrines, public buildings, streets: names for the map and for finding (m; a long street has more than one) */
  places: { name: string; kind: 'station' | 'park' | 'sight' | 'public' | 'street'; x: number; z: number }[];
  /** the stamp of the parks' ways (`parks.bin`, written by `tools/city/parks.ts` after the pack); none: the parks have none */
  parks?: string;
}
