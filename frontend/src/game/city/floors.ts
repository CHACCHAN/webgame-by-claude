// The floors over and under a tile's ground: bridges' decks, the expressway, the roads in cuts and tunnels (DOM-free: the
// city's workers). Each is a second ground made by the same code as the first (`ground.ts`, `paving.ts`) and lies in the
// same mesh, so its asphalt, kerbs and paint are the ground's own. What holds and closes them: `structures.ts`.
import { FLOOR, KIND, LATTICE, LEVEL, NONE, SIDE_POINTS, TILE, type Floor, type Tile } from './format';
import { groundMesh, overCells, standing, triangulate, upAt, type GroundMesh, type GroundOptions, type Mesh2, type Relief } from './ground';
import { Layer, kerbs, paintRoad, tactile } from './paving';
import { nishiRampDeck } from './nishiJctPaint';
import { busLanes, southDeck } from './southPaving';
import { yamateWall } from './yamateRamp';

const CM = LATTICE * 100, N = SIDE_POINTS - 1;
/** cells of a floor's raster along a tile's side: the ground's (`RASTER`) */
const FINE = 256, STEP = TILE / FINE;

/** is it a floor over the ground, or one under it? */
export const isDeck = (t: number) => t <= FLOOR.rail;

/** the heights of a floor, held beyond its edge as they are at the edge */
export class FloorRelief implements Relief {
  private readonly y = new Float32Array(SIDE_POINTS * SIDE_POINTS);
  private readonly known = new Uint8Array(SIDE_POINTS * SIDE_POINTS);
  constructor(floor: Pick<Floor, 'y'>) {
    const { y, known } = this, seen = new Uint8Array(y.length), front: number[] = [];
    for (let q = 0; q < y.length; q++) if (floor.y[q] !== NONE) (y[q] = floor.y[q]), (known[q] = seen[q] = 1), front.push(q);
    for (let k = 0; k < front.length; k++) {
      const q = front[k], i = q % SIDE_POINTS, j = (q - i) / SIDE_POINTS;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const o = q + b * SIDE_POINTS + a;
        if (i + a < 0 || i + a > N || j + b < 0 || j + b > N || seen[o]) continue;
        (y[o] = y[q]), (seen[o] = 1), front.push(o);
      }
    }
  }
  p(i: number, j: number) {
    return this.y[j * SIDE_POINTS + i];
  }
  has(i: number, j: number) {
    return this.known[j * SIDE_POINTS + i] === 1;
  }
  at(x: number, z: number) {
    const u = Math.min(N, Math.max(0, x / CM)), v = Math.min(N, Math.max(0, z / CM)), i = Math.min(N - 1, Math.floor(u)), j = Math.min(N - 1, Math.floor(v)), a = u - i, b = v - j, k = j * SIDE_POINTS + i, { y } = this;
    return (y[k] * (1 - a) + y[k + 1] * a) * (1 - b) + (y[k + SIDE_POINTS] * (1 - a) + y[k + SIDE_POINTS + 1] * a) * b;
  }
}

/** where a floor is and how high, every 50 cm: what the wheels ask */
export interface FloorCells {
  /** FLOOR, and the floor's number in the city */
  t: number;
  id: number;
  /** its first column and row, and how many there are */
  i0: number;
  j0: number;
  w: number;
  h: number;
  /** m over the sea, NaN where it is not */
  y: Float32Array;
}
export const cellHeight = (c: FloorCells, i: number, j: number) => (i < c.i0 || j < c.j0 || i >= c.i0 + c.w || j >= c.j0 + c.h ? NaN : c.y[(j - c.j0) * c.w + i - c.i0]);
/** cells nearer to each other than this in height are one surface (m) */
const SAME = 0.4;
/** the height of a floor at a place of its tile (m), eased between the cells; null beside it */
export function floorAt(c: FloorCells, x: number, z: number): number | null {
  const u = x / STEP, v = z / STEP, own = cellHeight(c, Math.floor(u), Math.floor(v));
  if (Number.isNaN(own)) return null;
  const i = Math.floor(u - 0.5), j = Math.floor(v - 0.5), a = u - 0.5 - i, b = v - 0.5 - j;
  const at = (p: number, q: number) => {
    const y = cellHeight(c, p, q);
    return Math.abs(y - own) < SAME ? y : own;
  };
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
}

/** a floor made: its triangles, its mesh, what is laid on it, where the wheels find it */
export interface Storey {
  floor: Floor;
  h: FloorRelief;
  m: Mesh2;
  g: GroundMesh;
  layer: Layer | null;
  cells: FloorCells;
}

function cellsOf(f: Floor, m: Mesh2, h: Relief, west?: (z: number) => number): FloorCells {
  const y = new Float32Array(FINE * FINE).fill(NaN), box = [FINE, FINE, -1, -1];
  for (let t = 0; t < m.kind.length; t++) {
    if (m.kind[t] === KIND.air || m.kind[t] === KIND.void) continue;
    const s = standing(m, h, t);
    overCells(m, t, FINE, (q, x, z, u, v) => {
      const i = q % FINE, j = (q - i) / FINE;
      y[q] = (h.at(x, z) + s.up(u, v) + s.off(x, z, u, v)) / 100;
      (box[0] = Math.min(box[0], i)), (box[1] = Math.min(box[1], j)), (box[2] = Math.max(box[2], i)), (box[3] = Math.max(box[3], j));
    });
  }
  if (box[2] < 0) return { t: f.t, id: f.id, i0: 0, j0: 0, w: 0, h: 0, y: new Float32Array(0) };
  // (one cell more all round: a wheel on its very edge still stands on it, and nothing gapes where it meets the ground)
  const i0 = Math.max(0, box[0] - 1), j0 = Math.max(0, box[1] - 1), w = Math.min(FINE - 1, box[2] + 1) - i0 + 1, d = Math.min(FINE - 1, box[3] + 1) - j0 + 1, out = new Float32Array(w * d);
  for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
    const q = (j + j0) * FINE + i + i0;
    let v = y[q];
    if (Number.isNaN(v) && (!west || (i + i0 + .5) * STEP * 100 >= west((j + j0 + .5) * STEP * 100))) {
      let s = 0, n = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const p = i + i0 + a, r = j + j0 + b, o = p < 0 || r < 0 || p >= FINE || r >= FINE ? NaN : y[r * FINE + p];
        if (!Number.isNaN(o)) (s += o), n++;
      }
      v = n ? s / n : NaN;
    }
    out[j * w + i] = v;
  }
  return { t: f.t, id: f.id, i0, j0, w, h: d, y: out };
}

/** the floors of a tile. `corner`: the tile's in the city (m); `far`: plain ones, without what is laid on them */
export function storeys(tile: Tile, corner: [number, number], seed: number, far?: GroundOptions): Storey[] {
  return tile.floors.map((floor) => {
    const h = new FloorRelief(floor), m = triangulate(floor, h, far), g = groundMesh(m, h, !!far, corner), cells = cellsOf(floor, m, h, yamateWall(corner, floor));
    if (far) return { floor, h, m, g, layer: null, cells };
    const layer = new Layer(m, (x, z) => upAt(h, x, z)), level = isDeck(floor.t) ? LEVEL.deck : LEVEL.under;
    if (floor.t === FLOOR.street) {
      const kinds = new Uint8Array(FINE * FINE).fill(KIND.air);
      for (let t = 0; t < m.kind.length; t++) if (m.kind[t] !== KIND.air) overCells(m, t, FINE, (q) => (kinds[q] = m.kind[t]));
      const kindAt = (x: number, z: number) => (x < 0 || z < 0 || x >= TILE * 100 || z >= TILE * 100 ? -1 : kinds[Math.floor(z / STEP / 100) * FINE + Math.floor(x / STEP / 100)]);
      if (southDeck(corner, floor.t, floor.id)) busLanes(layer, tile.lines);
      kerbs(layer, floor.borders, seed ^ floor.id);
      tactile(layer, { borders: floor.borders, bars: tile.bars }, kindAt, level);
    }
    if (floor.t !== FLOOR.rail) paintRoad(layer, tile, level);
    paintRoad(layer, { lines: nishiRampDeck(layer, floor, corner), bars: [], glyphs: [] }, level);
    return { floor, h, m, g, layer, cells };
  });
}

/** what lies over and under a place among a tile's floors (m) */
export class Floors {
  constructor(readonly list: readonly { cells: FloorCells }[]) {}
  /** the heights of the floors there that `of` lets through */
  *at(x: number, z: number, of: (t: number, id: number) => boolean = () => true) {
    for (const { cells } of this.list) {
      if (!of(cells.t, cells.id)) continue;
      const y = floorAt(cells, x, z);
      if (y !== null) yield y;
    }
  }
  /** the lowest floor over `y`, or null */
  above(x: number, z: number, y: number, of?: (t: number, id: number) => boolean): number | null {
    let best = Infinity;
    for (const v of this.at(x, z, of)) if (v > y && v < best) best = v;
    return best < Infinity ? best : null;
  }
  /** the highest floor under `y`, or null */
  below(x: number, z: number, y: number, of?: (t: number, id: number) => boolean): number | null {
    let best = -Infinity;
    for (const v of this.at(x, z, of)) if (v < y && v > best) best = v;
    return best > -Infinity ? best : null;
  }
  /** a street's thing stands on a bridge or in an underpass: how high the road is there; null = there is none */
  standing(level: number, x: number, z: number): number | null {
    return level === LEVEL.deck ? this.below(x, z, Infinity, (t) => t === FLOOR.street) ?? this.below(x, z, Infinity, isDeck) : this.above(x, z, -Infinity, (t) => !isDeck(t));
  }
}
