// What lies over and under the ground, as the light in the streets needs to know it (`light.ts`; DOM-free: the city's
// workers run it): a bridge keeps the sky and the sun from what is under it, an open cut lets them down to its road, a lamp
// on a deck lights that deck and not the street below. Read from the lattices of the tiles' floors, two metres apart, once
// per sheet.
import { FLOOR, NONE, PER, SHEET, SIDE_POINTS as P, TILE, type Sheet } from './format';
import { isDeck, type Floors } from './floors';
import { hasLDeck, lDeckAt } from './lDeckPlan';
import { halcAt, hasHalcWalk } from './lDeckFrontPlan';

/** m a cell, cells along a sheet's side and along a tile's */
const CELL = 2, N = SHEET / CELL, T = TILE / CELL;
const sin2 = (tan: number) => (tan * tan) / (1 + tan * tan);

/** the plane of the floor under a lamp that hangs over a bridge or in a tunnel: its height there (m over the sea) and how it rises per metre east and south */
export interface Foot {
  y: number;
  gx: number;
  gz: number;
  /** set for one in a tunnel */
  hall?: Hall;
}
/** the walls a tunnel's lamp hangs between: the way they run, how far the one on its left and the one on its right are from it (m) */
export interface Hall {
  dx: number;
  dz: number;
  left: number;
  right: number;
}

export class Covers {
  /** per cell the lowest deck over it, and the road of an open cut in it (m over the sea, 0: none) */
  private readonly deck: Float32Array | null = null;
  private readonly cut: Float32Array | null = null;
  constructor(private readonly sheet: Sheet) {
    for (const [k, t] of sheet.tiles.entries()) for (const f of t?.floors ?? []) {
      if (f.t === FLOOR.tunnel) continue;
      const deck = isDeck(f.t), a = deck ? (this.deck ??= new Float32Array(N * N)) : (this.cut ??= new Float32Array(N * N)), i0 = (k % PER) * T, j0 = Math.floor(k / PER) * T;
      // (a floor's lattice is told up to two points beyond its edge: a cell is in it when the points round it are all told)
      const bad = new Uint16Array((P + 1) * (P + 1));
      for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) bad[(j + 1) * (P + 1) + i + 1] = bad[j * (P + 1) + i + 1] + bad[(j + 1) * (P + 1) + i] - bad[j * (P + 1) + i] + (f.y[j * P + i] === NONE ? 1 : 0);
      for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
        const x0 = Math.max(0, i - 1), z0 = Math.max(0, j - 1), x1 = Math.min(P, i + 3), z1 = Math.min(P, j + 3);
        if (bad[z1 * (P + 1) + x1] - bad[z0 * (P + 1) + x1] - bad[z1 * (P + 1) + x0] + bad[z0 * (P + 1) + x0]) continue;
        const q = j * P + i, y = (f.y[q] + f.y[q + 1] + f.y[q + P] + f.y[q + P + 1]) / 400, o = (j0 + j) * N + i0 + i;
        a[o] = a[o] && deck ? Math.min(a[o], y) : y;
      }
    }
    // A pedestrian crossing on posts, with no drivable upper floor.
    const west = sheet.i === -3 && sheet.j === 1 && sheet.tiles[11];
    const east = sheet.i === -2 && sheet.j === 1 && sheet.tiles[8];
    if ((west && hasLDeck(-1152, 768, west)) || (east && hasHalcWalk(-1024, 768, east))) {
      const deck = this.deck ??= new Float32Array(N * N);
      for (let j = 29; j < 53; j++) for (let i = west ? 26 : T; i < (west ? T : T + 23); i++) {
        const px = (i + .5) * CELL, pz = (j + .5) * CELL;
        const y = lDeckAt(px, pz) || halcAt(px, pz);
        if (!y) continue;
        const at = (2 * T + j) * N + (west ? 3 * T : -T) + i;
        deck[at] = deck[at] ? Math.min(deck[at], y) : y;
      }
    }
  }
  private static of(a: Float32Array | null, x: number, z: number) {
    if (!a) return 0;
    const i = Math.min(N - 1, Math.max(0, Math.floor(x / CELL))), j = Math.min(N - 1, Math.max(0, Math.floor(z / CELL)));
    return a[j * N + i];
  }
  get decks() {
    return this.deck !== null;
  }
  get cuts() {
    return this.cut !== null;
  }
  /** the lowest deck at a place of the sheet (m from its corner; beyond its side as at the side), 0: none */
  deckAt(x: number, z: number) {
    return Covers.of(this.deck, x, z);
  }
  /** does a deck lie over a place between these (m, as `deckAt`)? */
  deckIn(x0: number, z0: number, x1: number, z1: number) {
    if (!this.deck) return false;
    const cell = (v: number) => Math.min(N - 1, Math.max(0, Math.floor(v / CELL))), i0 = cell(x0), i1 = cell(x1);
    for (let j = cell(z0); j <= cell(z1); j++) for (let i = i0; i <= i1; i++) if (this.deck[j * N + i]) return true;
    return false;
  }
  /** the road of an open cut there, 0: the ground is whole */
  cutAt(x: number, z: number) {
    return Covers.of(this.cut, x, z);
  }
  /** do roads run under this tile of the sheet, or under one beside it? */
  under(k: number) {
    const a = k % PER, b = Math.floor(k / PER);
    for (let j = Math.max(0, b - 1); j <= Math.min(PER - 1, b + 1); j++) for (let i = Math.max(0, a - 1); i <= Math.min(PER - 1, a + 1); i++) if (this.sheet.tiles[j * PER + i]?.floors.some((f) => !isDeck(f.t))) return true;
    return false;
  }
  /** is there a floor within `most` m of a height at a place of the sheet? Beyond its side nobody knows: null */
  near(x: number, z: number, y: number, most: number): boolean | null {
    if (x < 0 || z < 0 || x >= SHEET || z >= SHEET) return null;
    const a = Math.floor(x / TILE), b = Math.floor(z / TILE), q = Math.round((z - b * TILE) / CELL) * P + Math.round((x - a * TILE) / CELL);
    for (const f of this.sheet.tiles[b * PER + a]?.floors ?? []) if (f.y[q] !== NONE && Math.abs(f.y[q] / 100 - y) < most) return true;
    return false;
  }
}
const known = new WeakMap<Sheet, Covers>();
export const coversOf = (sheet: Sheet): Covers => known.get(sheet) ?? known.set(sheet, new Covers(sheet)).get(sheet)!;

/** the middles of the steps between the distances at which a place looks round itself */
const steps = (dist: readonly number[]) => (dist === last.dist ? last.at : ((last = { dist, at: [0, ...dist.slice(1).map((d, i) => (d + dist[i]) / 2), dist[dist.length - 1] * 1.2] }), last.at));
let last: { dist: readonly number[]; at: number[] } = { dist: [], at: [] };
/**
 * How much of the sky in one direction the decks over a place hide (a share of the whole, as level ground gets it):
 * `over(d)` = how high a deck lies over the place `d` m that way (0: none); `houses`: the tangent up to which the houses hide it.
 */
export function hiddenByDecks(dist: readonly number[], over: (d: number) => number, houses: number): number {
  let hidden = 0;
  const at = steps(dist), least = sin2(houses);
  for (let i = 0; i < dist.length; i++) {
    const c = over(dist[i]);
    if (c > 1.5) hidden += Math.max(0, (at[i] ? sin2(c / at[i]) : 1) - Math.max(least, sin2(c / at[i + 1])));
  }
  return hidden;
}

/** The planes of the floors that some lamps hang over (`which`; `size` numbers a lamp, the last: how high it hangs over its floor). */
export function feetOf(lamps: readonly number[], size: number, which: readonly number[], floors: Floors): Map<number, Foot> {
  const out = new Map<number, Foot>();
  for (const l of which) {
    const x = lamps[l * size], z = lamps[l * size + 2], y = lamps[l * size + 1] - lamps[l * size + size - 1], own = (x: number, z: number, near: number) => {
      let best: number | null = null;
      for (const v of floors.at(x, z)) if (Math.abs(v - near) < 1 && (best === null || Math.abs(v - near) < Math.abs(best - near))) best = v;
      return best;
    };
    // (how it rises: from 3 m on this side to 3 m on the other, as far as it reaches)
    const mid = own(x, z, y) ?? y, rise = (dx: number, dz: number) => {
      const a = own(x - dx, z - dz, mid), b = own(x + dx, z + dz, mid), d = (a === null ? 0 : 3) + (b === null ? 0 : 3);
      return d ? ((b ?? mid) - (a ?? mid)) / d : 0;
    };
    out.set(l, { y: mid, gx: rise(3, 0), gz: rise(0, 3) });
  }
  return out;
}
