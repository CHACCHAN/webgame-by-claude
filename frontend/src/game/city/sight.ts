// What the houses and the bridges of the town hide from each other: whether a lamp shines on a place, or its image can
// lie on the wet road there (`render/wetRoad.ts`). A line in space against the walls of the near tiles (`NearTile.stops`,
// the same ones a vehicle runs into) and the decks over the street. No renderer here.
import type { NearTile } from './build';
import { cellHeight, isDeck, type FloorCells } from './floors';
import { TILE } from './format';

/** a tile as this needs it (`CityStream.ts` `Near`) */
export interface SightTile { x: number; z: number; data: Pick<NearTile, 'stops' | 'floors'> }
export interface Spot { x: number; y: number; z: number }

/** the walls of a tile by cells of so many metres; a tile's side has so many of them */
const CELL = 8, SIDE = TILE / CELL;
/** half the height over which the top of a wall counts as an edge (m): a lamp goes under behind it, it does not go out */
const SOFT = 0.4;
/** the last piece before the lamp is not looked at (m): it may hang on the wall itself */
const HANGS = 0.4;
/** a deck reaches from its girders' foot to its kerbs (m from its road); it is looked for every so many metres */
const FOOT = -1.3, KERB = 0.3, PACE = 2, FLOOR_CELL = 0.5;

interface Stand { t: SightTile; decks: FloorCells[]; start: Uint32Array | null; list: Uint32Array }
const key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;

export class CitySight {
  private readonly tiles = new Map<number, Stand>();

  add(t: SightTile) {
    this.tiles.set(key(Math.round(t.x / TILE), Math.round(t.z / TILE)), { t, decks: t.data.floors.filter((f) => isDeck(f.t)), start: null, list: new Uint32Array(0) });
  }
  remove(t: SightTile) {
    this.tiles.delete(key(Math.round(t.x / TILE), Math.round(t.z / TILE)));
  }

  /** the walls by their cells: made when they are first asked for (no wet road at night, no need) */
  private sort(s: Stand) {
    const { stops } = s.t.data, n = stops.length / 6, start = (s.start = new Uint32Array(SIDE * SIDE + 1));
    const over = (i: number, put: (c: number) => void) => {
      const o = 6 * i, at = (v: number) => Math.min(SIDE - 1, Math.max(0, Math.floor(v / CELL)));
      const i0 = at(Math.min(stops[o], stops[o + 2])), i1 = at(Math.max(stops[o], stops[o + 2])), j0 = at(Math.min(stops[o + 1], stops[o + 3])), j1 = at(Math.max(stops[o + 1], stops[o + 3]));
      for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) put(j * SIDE + k);
    };
    for (let i = 0; i < n; i++) over(i, (c) => start[c + 1]++);
    for (let c = 0; c < SIDE * SIDE; c++) start[c + 1] += start[c];
    const next = start.slice(), list = (s.list = new Uint32Array(start[SIDE * SIDE]));
    for (let i = 0; i < n; i++) over(i, (c) => (list[next[c]++] = i));
  }

  /**
   * How much of the lamp `to` is seen from `from`: 1 all of it, 0 nothing; between the two only where the line just
   * passes the top of a wall. Where no near tile stands nothing hides anything.
   */
  clear(from: Spot, to: Spot): number {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, far = Math.hypot(dx, dz);
    if (far < HANGS * 2) return 1;
    const end = 1 - HANGS / far;
    let seen = 1;
    // the walls: cell by cell along the line, so that the first house in the way ends it
    let i = Math.floor(from.x / CELL), j = Math.floor(from.z / CELL);
    const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1, ti = Math.abs(CELL / dx), tj = Math.abs(CELL / dz);
    let a = dx ? ((i + (dx > 0 ? 1 : 0)) * CELL - from.x) / dx : Infinity, b = dz ? ((j + (dz > 0 ? 1 : 0)) * CELL - from.z) / dz : Infinity;
    for (let t = 0; t < end; ) {
      const s = this.tiles.get(key(Math.floor(i / SIDE), Math.floor(j / SIDE)));
      if (s) {
        if (!s.start) this.sort(s);
        const c = (j - Math.floor(j / SIDE) * SIDE) * SIDE + i - Math.floor(i / SIDE) * SIDE, { stops } = s.t.data, x = from.x - s.t.x, z = from.z - s.t.z;
        for (let q = s.start![c]; q < s.start![c + 1]; q++) {
          const o = 6 * s.list[q], ex = stops[o + 2] - stops[o], ez = stops[o + 3] - stops[o + 1], den = dx * ez - dz * ex;
          if (Math.abs(den) < 1e-9) continue;
          const wx = stops[o] - x, wz = stops[o + 1] - z, u = (wx * ez - wz * ex) / den, v = (wx * dz - wz * dx) / den;
          if (u <= 0 || u >= end || v < 0 || v > 1) continue;
          const y = from.y + dy * u;
          if (y < stops[o + 4]) continue;
          const over = (y - stops[o + 5] + SOFT) / (2 * SOFT);
          if (over <= 0) return 0;
          if (over < seen) seen = over;
        }
      }
      if (a < b) (t = a), (a += ti), (i += si);
      else (t = b), (b += tj), (j += sj);
    }
    return this.decked(from, dx, dy, dz, far, end) ? 0 : seen;
  }

  /** a deck over the street lies across the line (one stands on the deck itself: that hides nothing) */
  private decked(from: Spot, dx: number, dy: number, dz: number, far: number, end: number) {
    let s: Stand | undefined, at = NaN, side = 0;
    for (let d = PACE / 2; d < end * far; d += PACE) {
      const t = d / far, x = from.x + dx * t, z = from.z + dz * t, k = key(Math.floor(x / TILE), Math.floor(z / TILE));
      if (k !== at) (s = this.tiles.get(k)), (at = k);
      let now = 0;
      if (s) for (const f of s.decks) {
        const deck = cellHeight(f, Math.floor((x - s.t.x) / FLOOR_CELL), Math.floor((z - s.t.z) / FLOOR_CELL));
        if (!(deck + FOOT > from.y + 1)) continue;
        const y = from.y + dy * t;
        if (y > deck + FOOT && y < deck + KERB) return true;
        // (a steep line goes through it between two looks)
        now = y >= deck + KERB ? 1 : -1;
        if (now * side < 0) return true;
      }
      side = now;
    }
    return false;
  }
}

const _at = { x: 0, y: 0, z: 0 };
/**
 * Where the image of a lamp at `lamp` lies for an eye at `eye` over level ground at `ground` (what is wet lies nearly
 * level round a vehicle); null where that ground cannot show it: the lamp stands no higher.
 */
export function imageAt(eye: Spot, lamp: Spot, ground: number): Spot | null {
  const a = eye.y - ground, b = lamp.y - ground;
  if (a <= 0 || b <= 0.05) return null;
  const t = a / (a + b);
  (_at.x = eye.x + (lamp.x - eye.x) * t), (_at.y = ground + 0.05), (_at.z = eye.z + (lamp.z - eye.z) * t);
  return _at;
}
