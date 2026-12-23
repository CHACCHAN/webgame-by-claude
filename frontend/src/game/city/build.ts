// One tile, one sheet or the far view of the city as arrays for the graphics card and the physics (DOM-free: this is
// what the city's workers run, and what the tools measure).
import { KIND, LATTICE, LEVEL, PER, POINTS, PROP, SHEET, TILE, type Border, type Prop, type Sheet, type Tile, type Tops } from './format';
import { addLandmarks, screened } from './landmarks';
import { lampDepths, lampSights, tileLight, type TileLight } from './light';
import { KERB, RAISE, groundMesh, tileOf, triangulate, upAt, type Mesh2, type Relief } from './ground';
import { Walls, addBuilding, type HouseOut } from './houses';
import { Layer, covers, kerbs, paintRoad, tactile } from './paving';
import { Solids, small, type Buffers } from './mesh';
import type { Boards } from './signs';
import { addRun, addThing, type StreetOut } from './street';

/** cells of the ground's raster along a tile's side (50 cm each) */
export const RASTER = 256;
/** a bit in its kinds: the ground steps at this cell or near it (`standing`) */
export const STEPS = 128;

export interface NearTile {
  ground: Buffers;
  walls: Buffers;
  solids: Buffers;
  /** x0, z0, x1, z1, y0, y1 per wall one can run into (m from the tile's corner) */
  stops: Float32Array;
  /** KIND (and STEPS) and how far the ground stands above the lattice (cm), every 50 cm */
  kinds: Uint8Array;
  raise: Int16Array;
  /** lamps, poles, signals …; what only matters close by: guard pipes, hedges, wires */
  tall: Buffers;
  little: Buffers;
  /** lamps, LAMP numbers each (`street.ts`); x, z, radius, height of what stops a vehicle */
  lamps: Float32Array;
  posts: Float32Array;
  /** what is drawn from models (trees), THING numbers each: PROP, x, y, z (m), the way it faces (rad), its own number */
  things: Float32Array;
  /** the light and the shade in its streets; per lamp the cells it sees and what stands in its light (`light.ts`) */
  light: TileLight;
  sights: Uint8Array;
  depths: Uint8Array | null;
  /** the ground alone, without what is laid on it: so many indices and points of `ground` */
  solid: number;
  points: number;
  /** the lowest and highest point (m) */
  low: number;
  high: number;
}

export const THING = 6;

/** 0 … 1 how lively the quarter of a building is by night, by its town's index */
export type Life = (town: number) => number;

/** what the light needs: the roofs of the whole city, the way to the sun or the moon, whether the lamps throw shadows */
export interface Lighting {
  tops: Tops | null;
  key: readonly number[];
  depths: boolean;
}

export function buildNear(sheet: Sheet, k: number, life: Life, lit: Lighting = { tops: null, key: [0, 1, 0], depths: false }, boards: Boards = { guides: [], plates: [] }): NearTile | null {
  const { tile, h } = tileOf(sheet, k);
  if (!tile) return null;
  const seed = Math.imul(sheet.i * 4096 + sheet.j * 64 + k, 0x9e3779b1);
  const corner: [number, number] = [sheet.i * SHEET + (k % PER) * TILE, sheet.j * SHEET + Math.floor(k / PER) * TILE];
  const m = triangulate(tile, h), g = groundMesh(m, h, false, corner), n = g.kind.length, { kinds, raise } = rasterOf(m, h);
  const layer = new Layer(m, (x, z) => upAt(h, x, z)), cell = (TILE * 100) / RASTER;
  covers(layer, tile, seed);
  kerbs(layer, tile.borders, seed);
  const kindAt = (x: number, z: number) => (x < 0 || z < 0 || x >= TILE * 100 || z >= TILE * 100 ? -1 : kinds[Math.floor(z / cell) * RASTER + Math.floor(x / cell)] & 127);
  tactile(layer, tile, kindAt);
  paintRoad(layer, tile);
  const extra = layer.pos.length / 3, total = n + extra;
  const position = new Float32Array(total * 3), normal = new Float32Array(total * 3), area = new Uint8Array(total * 4), at = new Float32Array(total * 2);
  position.set(g.position), normal.set(g.normal);
  position.set(layer.pos, n * 3), normal.set(layer.nor, n * 3), at.set(g.way), at.set(layer.at, n * 2);
  for (let i = 0; i < n; i++) area[4 * i] = g.kind[i];
  for (let i = 0; i < extra; i++) (area[4 * (n + i)] = layer.area[4 * i]), (area[4 * (n + i) + 1] = layer.area[4 * i + 1]), (area[4 * (n + i) + 2] = Math.round(layer.area[4 * i + 2] * 255));
  const index = new Uint32Array(g.index.length + layer.index.length);
  index.set(g.index);
  for (let i = 0; i < layer.index.length; i++) index[g.index.length + i] = layer.index[i] + n;

  const over = (x: number, z: number) => {
    const X = x * 100, Z = z * 100;
    if (kindAt(X, Z) < 0) return h.at(X, Z) / 100;
    const i = Math.floor(X / cell), j = Math.floor(Z / cell), q = j * RASTER + i;
    // (beside a step the lattice is a slope: there the cell's middle says how high it is)
    return ((kinds[q] & STEPS ? h.at((i + 0.5) * cell, (j + 0.5) * cell) : h.at(X, Z)) + raise[q]) / 100;
  };
  const things: number[] = [], walls = new Walls(), street: StreetOut = { tall: new Solids(), low: new Solids(), faces: walls, boards, lamps: [], posts: [] };
  const out: HouseOut = { walls, solids: new Solids(), low: street.low, stops: [], glows: [], names: new Map(), taken: boards.marks && ((f) => screened(boards.marks!, corner[0], corner[1], f)) }, land = { kind: (x: number, z: number) => kindAt(x * 100, z * 100), y: over };
  for (const b of tile.buildings) addBuilding(out, b, h, life(b.town), land);
  const alive = tile.buildings.length ? tile.buildings.reduce((n, b) => n + life(b.town), 0) / tile.buildings.length : 0.2;
  for (const [i, p] of (tile.props.length ? tile.props : standIns(tile, kindAt)).entries()) {
    if (p.level !== LEVEL.ground) continue;
    const x = p.x / 100, z = p.z / 100, y = over(x, z), a = (p.a / 128) * Math.PI;
    if (p.t === PROP.tree) things.push(p.t, x, y, z, a, p.p);
    else addThing(street, { t: p.t, x, y, z, a, p: p.p }, seed ^ (i * 7919), alive);
  }
  for (const [i, r] of tile.runs.entries()) addRun(street, r, over, seed ^ (i * 104729));
  walled(tile.borders, out.stops);
  if (boards.marks) addLandmarks(street, out.glows, boards.marks, corner[0], corner[1], TILE, over);
  let low = Infinity, high = -Infinity;
  for (let i = 1; i < position.length; i += 3) (low = Math.min(low, position[i])), (high = Math.max(high, position[i]));
  for (const p of [out.walls.pos, out.solids.pos, street.tall.pos]) for (let i = 1; i < p.n; i += 3) (low = Math.min(low, p.a[i])), (high = Math.max(high, p.a[i]));
  return {
    light: tileLight(sheet, k, h, out.glows, lit.tops, lit.key), sights: lampSights(sheet, k, h, lit.tops, street.lamps), depths: lit.depths ? lampDepths(sheet, k, street.lamps) : null,
    ground: { attributes: { position: { array: position, size: 3 }, normal: { array: normal, size: 3 }, area: { array: area, size: 4, normalized: true }, at: { array: at, size: 2 } }, index: small(index, total) },
    walls: out.walls.buffers(), solids: out.solids.buffers(), stops: Float32Array.from(out.stops), kinds, raise, tall: street.tall.buffers(), little: street.low.buffers(), lamps: Float32Array.from(street.lamps), posts: Float32Array.from(street.posts), things: Float32Array.from(things), solid: g.lying, points: n, low, high,
  };
}

/** street lamps along the kerbs, for a pack made without the furniture's step */
function standIns(tile: Tile, kindAt: (x: number, z: number) => number): Prop[] {
  const out: Prop[] = [];
  for (const b of tile.borders) {
    if ((b.left === KIND.road) === (b.right === KIND.road) || (b.left !== KIND.pavement && b.right !== KIND.pavement)) continue;
    const s = b.left === KIND.pavement ? 1 : -1, n = b.pts.length / 2;
    let run = 1200;
    for (let i = 0; i + 1 < n; i++) {
      const ax = b.pts[2 * i], az = b.pts[2 * i + 1], ex = b.pts[2 * i + 2] - ax, ez = b.pts[2 * i + 3] - az, L = Math.hypot(ex, ez);
      if (L < 1) continue;
      for (let u = 2800 - run; u < L; u += 2800) {
        const nx = (ez / L) * s, nz = (-ex / L) * s, x = Math.round(ax + (ex / L) * u + nx * 55), z = Math.round(az + (ez / L) * u + nz * 55);
        if (kindAt(x, z) === KIND.pavement) out.push({ t: PROP.lamp, x, z, a: Math.round((Math.atan2(-nx, -nz) / Math.PI) * 128 + 256) & 255, p: 0, level: 0 });
      }
      run = (run + L) % 2800;
    }
  }
  return out;
}

/** the walls where the ground steps, as what a body runs into: a hand over the upper side */
function walled(borders: readonly Border[], stops: number[]) {
  for (const { pts, y, closed } of borders) {
    const n = pts.length / 2;
    if (y) for (let i = 0; i + 1 < n + (closed ? 1 : 0); i++) {
      const j = (i + 1) % n, low = Math.min(y[2 * i], y[2 * i + 1], y[2 * j], y[2 * j + 1]), high = Math.max(Math.min(y[2 * i], y[2 * j]), Math.min(y[2 * i + 1], y[2 * j + 1]));
      if (Math.max(Math.abs(y[2 * i] - y[2 * i + 1]), Math.abs(y[2 * j] - y[2 * j + 1])) < 35) continue;
      stops.push(pts[2 * i] / 100, pts[2 * i + 1] / 100, pts[2 * j] / 100, pts[2 * j + 1] / 100, low / 100 - 0.3, high / 100 + 0.1);
    }
  }
}

/** the kinds of ground on a raster of 50 cm, and how far each stands above the land's lattice */
export function rasterOf(m: Mesh2, h: Relief): { kinds: Uint8Array; raise: Int16Array } {
  const kinds = new Uint8Array(RASTER * RASTER).fill(KIND.lot), raise = new Int16Array(RASTER * RASTER), step = (TILE * 100) / RASTER, near: number[] = [];
  for (let t = 0; t < m.kind.length; t++) {
    const k = m.kind[t], a = m.tri[3 * t], b = m.tri[3 * t + 1], c = m.tri[3 * t + 2];
    const ax = m.x[a], az = m.z[a], bx = m.x[b], bz = m.z[b], cx = m.x[c], cz = m.z[c], D = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    if (!D) continue;
    // (beside a step what is asked for is the triangle's own height: the lattice under it bends)
    const own = m.own[a] | m.own[b] | m.own[c], ra = m.raise(a, k) + (own ? m.y[a] : 0), rb = m.raise(b, k) + (own ? m.y[b] : 0), rc = m.raise(c, k) + (own ? m.y[c] : 0);
    const j0 = Math.max(0, Math.ceil(Math.min(az, bz, cz) / step - 0.5)), j1 = Math.min(RASTER - 1, Math.floor(Math.max(az, bz, cz) / step - 0.5));
    for (let j = j0; j <= j1; j++) {
      const z = (j + 0.5) * step;
      // the stretch of this row inside the triangle
      let x0 = Infinity, x1 = -Infinity;
      for (const [px, pz, qx, qz] of [[ax, az, bx, bz], [bx, bz, cx, cz], [cx, cz, ax, az]]) {
        if (pz === qz || z < Math.min(pz, qz) || z > Math.max(pz, qz)) continue;
        const x = px + ((qx - px) * (z - pz)) / (qz - pz);
        (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x));
      }
      for (let i = Math.max(0, Math.ceil(x0 / step - 0.5)); i <= Math.min(RASTER - 1, Math.floor(x1 / step - 0.5)); i++) {
        const x = (i + 0.5) * step, u = ((x - ax) * (cz - az) - (z - az) * (cx - ax)) / D, v = ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / D;
        kinds[j * RASTER + i] = k;
        raise[j * RASTER + i] = Math.round(ra + (rb - ra) * u + (rc - ra) * v - (own ? h.at(x, z) : 0));
        if (own) near.push(j * RASTER + i);
      }
    }
  }
  for (const q of near) for (const o of [0, 1, -1, RASTER, -RASTER, RASTER + 1, RASTER - 1, 1 - RASTER, -1 - RASTER]) if (q + o >= 0 && q + o < kinds.length) kinds[q + o] |= STEPS;
  return { kinds, raise };
}

export interface FarSheet {
  ground: Buffers;
  walls: Buffers;
  solids: Buffers;
  low: number;
  high: number;
}

/** a whole sheet, plain: bare bodies on a coarse ground; every vertex says which of the 16 tiles it belongs to */
export function buildFar(sheet: Sheet, life: Life): FarSheet {
  const parts: { ground: ReturnType<typeof groundMesh>; out: HouseOut; k: number }[] = [];
  let low = Infinity, high = -Infinity;
  for (let k = 0; k < PER * PER; k++) {
    const { tile, h } = tileOf(sheet, k);
    if (!tile) continue;
    const m = triangulate(tile, h, { fine: 14, coarse: 30, flat: true }), out: HouseOut = { walls: new Walls(), solids: new Solids(), low: new Solids(), stops: [], glows: [], names: new Map() };
    for (const b of tile.buildings) addBuilding(out, b, h, life(b.town), null);
    parts.push({ ground: groundMesh(m, h, true), out, k });
  }
  const shift = (k: number) => [(k % PER) * TILE, Math.floor(k / PER) * TILE];
  const merge = (of: (p: (typeof parts)[0]) => Buffers): Buffers => {
    const list = parts.map((p) => ({ b: of(p), k: p.k })), n = list.reduce((s, l) => s + l.b.attributes.position.array.length / 3, 0), attributes: Buffers['attributes'] = {};
    if (!list.length) return { attributes: { position: { array: new Float32Array(0), size: 3 } }, index: new Uint16Array(0) };
    for (const [name, a] of Object.entries(list[0].b.attributes)) attributes[name] = { array: new (a.array.constructor as new (n: number) => Float32Array)(n * a.size), size: a.size, normalized: a.normalized };
    const tile = new Uint8Array(n * 4), index = new Uint32Array(list.reduce((s, l) => s + l.b.index.length, 0));
    let o = 0, q = 0;
    for (const { b, k } of list) {
      const m = b.attributes.position.array.length / 3, [dx, dz] = shift(k);
      for (const [name, a] of Object.entries(b.attributes)) (attributes[name].array as Float32Array).set(a.array as Float32Array, o * a.size);
      const p = attributes.position.array;
      for (let i = o; i < o + m; i++) (p[3 * i] += dx), (p[3 * i + 2] += dz), (tile[4 * i] = k), (low = Math.min(low, p[3 * i + 1])), (high = Math.max(high, p[3 * i + 1]));
      for (let i = 0; i < b.index.length; i++) index[q++] = b.index[i] + o;
      o += m;
    }
    attributes.tile = { array: tile, size: 4, normalized: true };
    return { attributes, index: small(index, n) };
  };
  const ground = merge(({ ground: g }) => {
    const n = g.kind.length, area = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) area[4 * i] = g.kind[i];
    return { attributes: { position: { array: g.position, size: 3 }, normal: { array: g.normal, size: 3 }, area: { array: area, size: 4, normalized: true } }, index: g.index };
  });
  return { ground, walls: merge((p) => p.out.walls.buffers()), solids: merge((p) => p.out.solids.buffers()), low, high };
}

/** the height of the ground's lattice at a place of a sheet (m from the sheet's corner → m) */
export function latticeAt(y: Int16Array, x: number, z: number) {
  const n = POINTS - 1, u = Math.min(n, Math.max(0, x / LATTICE)), v = Math.min(n, Math.max(0, z / LATTICE)), i = Math.min(n - 1, Math.floor(u)), j = Math.min(n - 1, Math.floor(v)), a = u - i, b = v - j, k = j * POINTS + i;
  return ((y[k] * (1 - a) + y[k + 1] * a) * (1 - b) + (y[k + POINTS] * (1 - a) + y[k + POINTS + 1] * a) * b) / 100;
}
export { KERB, RAISE };
