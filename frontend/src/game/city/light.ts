// The light and the shade in the streets, worked out per tile on its way in (DOM-free: the city's workers run it):
// what the shops and signs throw on the pavement and the houses opposite, how much of the sky a place sees between the
// houses, and up to what height the sun or the moon stands behind them. `CityLight` puts the tiles together in the
// texture the materials read, `render/cityLight.ts` reads it.
import { BOUNCE_MOST, LAMP_LIGHT_DROP, LAMP_REACH, LAMP_TILE } from '../render/lampFacts';
import { coversOf, hiddenByDecks, type Foot } from './covers';
import { PER, SHEET, TILE, TOP_STEP, USE, fill, type Sheet, type Tops } from './format';
import type { Heights } from './ground';
import { GLOW } from './shops';
import { isOpenRoof } from './roofPlan';
import { COCOON, cocoonTops, isCocoon } from './cocoonShape';
import { LAMP } from './street';
import { halcTops, isHalc } from './halcPlan';
import { hasHalcWalk } from './lDeckFrontPlan';
import { kitaRoof, kitaTower } from './kitaPlan';
import { CANOPY, isLTower, L_TOWER, lTowerCanopy } from './lTowerPlan';
import { isNomura, nomuraTops } from './nomuraPlan';
import { isSompo, sompoTops } from './sompoPlan';
import { assemblyLightRoofs } from './tochoPlan';
import { isKeio, keioLightRoofs } from './keioPlan';

/** m a cell of the glow and the sky's share; of the shade, the ground's height and the houses' */
export const FINE = 2, COARSE = 4;
/** cells along a tile's side, and how far its light reaches into its neighbours */
export const CELLS = TILE / FINE, MARGIN = 10, WIDE = CELLS + 2 * MARGIN, SHADES = TILE / COARSE;
/** what one step of `glow` stands for */
export const GLOW_STEP = 1 / 4096;

export interface TileLight {
  /** WIDE² × 3, in steps of GLOW_STEP: light on level ground from this tile's own shops and signs */
  glow: Uint16Array;
  /** CELLS²: the share of the sky a place on the ground sees (255 = all of it) */
  sky: Uint8Array;
  /** SHADES²: the ground's height over the sea (GROUND_STEP); in an open cut its road's */
  ground: Uint8Array;
  /** SHADES²: how high the houses round a place stand over it (m) */
  walls: Uint8Array;
  /**
   * 2 × SHADES²: the height over the ground (m) under which the key light is hidden; then the light that lit walls
   * throw on level ground there (√ of a share of `BOUNCE_MOST`, for walls that send back all they get)
   */
  shade: Uint8Array;
}

const N = SHEET / FINE;
/** the height (m over the sea) of the roof over each 2 m of a sheet, 0 = open: once per sheet */
const rasters = [new WeakMap<Sheet, Float32Array>(), new WeakMap<Sheet, Float32Array>()];
/** `bare`: without the roofs on posts, as a lamp that hangs under one sees the street */
export function rasterOf(sheet: Sheet, bare = false): Float32Array {
  const known = rasters[+bare];
  let r = known.get(sheet);
  if (r) return r;
  r = new Float32Array(N * N);
  for (const [k, t] of sheet.tiles.entries()) {
    if (!t) continue;
    const ox = (k % PER) * TILE, oz = Math.floor(k / PER) * TILE;
    // The building belongs to -3_1. Its eastern 42 m would have no
    // roof in this grid, even for a light directly under the tower.
    const east = sheet.i === -2 && sheet.j === 1 && k === 8 && hasHalcWalk(-1024, 768, t);
    if (east || (sheet.i === -3 && sheet.j === 1 && k === 11 && t.buildings.some(isHalc))) {
      halcTops((ring, height) => fill(ring, FINE, N, N, (i, j) => {
        r![j * N + i] = Math.max(r![j * N + i], height);
      }, 1, east ? -TILE : ox, oz), east);
    }
    const corner = sheet.i === -3 && sheet.j === 1 && k === 9 ? [sheet.i * SHEET + ox, sheet.j * SHEET + oz] as const : undefined;
    for (const b of t.buildings) {
      if (b.build === 3 || (bare && isOpenRoof(b))) continue;
      const put = (h: number) => (i: number, j: number) => (r![j * N + i] = Math.max(r![j * N + i], (b.base + h) / 10));
      if (corner && b.use === USE.other && !b.roofs.length) {
        const tower = kitaTower(corner, b.ring.map(x => x / 100), b.base / 10, b.height / 10);
        if (tower) {
          fill(b.ring, FINE, N, N, (i, j) => {
            const roof = kitaRoof(tower, (i + .5) * FINE - ox, (j + .5) * FINE - oz);
            r![j * N + i] = Math.max(r![j * N + i], roof);
          }, .01, ox, oz);
          continue;
        }
      }
      if (isNomura(b)) {
        nomuraTops(b, (ring, height) => fill(ring, FINE, N, N, put(height), 0.01, ox, oz));
        continue;
      }
      if (isSompo(b)) {
        sompoTops(b, (ring, height) => fill(ring, FINE, N, N, put(height), 0.01, ox, oz));
        continue;
      }
      if (isCocoon(b)) {
        fill(b.ring, FINE, N, N, put(COCOON.deck * 10), 0.01, ox, oz);
        cocoonTops((ring, h) => fill(ring, FINE, N, N, put(h * 10), 0.01, ox, oz));
        continue;
      }
      // The L Tower's two outer strips have no surveyed cap. Their
      // continuous terrace stands at 44.3 m, above the usual fallback.
      if (isLTower(b)) {
        fill(b.ring, FINE, N, N, put(L_TOWER.terrace * 10 - b.base), 0.01, ox, oz);
        fill(lTowerCanopy(b), FINE, N, N, put(CANOPY.top * 10 - b.base), 0.01, ox, oz);
      } else fill(b.ring, FINE, N, N, put(b.roofs.length ? 25 : b.height), 0.01, ox, oz);
      const roofs = isKeio(b) ? keioLightRoofs(b) : assemblyLightRoofs(b);
      for (const p of roofs) fill(p.ring, FINE, N, N, put(p.y.reduce((s, v) => s + v, 0) / p.y.length), 0.01, ox, oz);
    }
  }
  known.set(sheet, r);
  return r;
}

/** the roofs round one tile: `at(x, z)` in m from its corner (0 = open ground) */
class Roofs {
  private readonly a: Float32Array;
  private readonly ox: number;
  private readonly oz: number;
  private readonly tx: number;
  private readonly tz: number;
  /** `under`: the lamp that hangs under a roof on posts, m over the sea: such roofs are left out (beyond the sheet, where nobody knows whose a height is, whatever ends a man's height over it) */
  constructor(sheet: Sheet, k: number, private readonly tops: Tops | null, private readonly under = -Infinity) {
    this.a = rasterOf(sheet, under > -Infinity);
    (this.ox = (k % PER) * TILE), (this.oz = Math.floor(k / PER) * TILE);
    (this.tx = sheet.i * SHEET + this.ox - (tops?.x0 ?? 0)), (this.tz = sheet.j * SHEET + this.oz - (tops?.z0 ?? 0));
  }
  at(x: number, z: number): number {
    const i = Math.floor((x + this.ox) / FINE), j = Math.floor((z + this.oz) / FINE);
    if (i >= 0 && j >= 0 && i < N && j < N) return this.a[j * N + i];
    return this.far(x, z);
  }
  /** from the coarse grid of the whole city */
  far(x: number, z: number): number {
    const t = this.tops;
    if (!t) return 0;
    const i = Math.floor((x + this.tx) / t.cell), j = Math.floor((z + this.tz) / t.cell);
    const top = i < 0 || j < 0 || i >= t.nx || j >= t.nz ? 0 : t.a[j * t.nx + i] * TOP_STEP;
    return top < this.under + 1.8 ? 0 : top;
  }
}

/** how high the houses stand round a tile: m over the sea at (x, z), m from its corner (0: open ground) */
export function roofsRound(sheet: Sheet, k: number, tops: Tops | null): (x: number, z: number) => number {
  const roofs = new Roofs(sheet, k, tops);
  return (x, z) => roofs.at(x, z);
}

/** a height over the sea where 0 says that nothing is there: nothing hides nothing, on ground under the sea's height too (the river's bed at 飯田橋) */
const peak = (y: number) => (y ? y : -1e6);

/** how much of the whole light of a source of flux 1 falls on level ground `front` m before it, `side` m beside it */
export const onGround = (front: number, side: number, y: number) => {
  const r = front * front + side * side + y * y + 0.4;
  return (front * y) / (r * r);
};

/** how many cells it is from each to the nearest that is built, the way a king goes (at most 15; 0: it is one) */
export function clearance(built: Uint8Array, wide: number): Uint8Array {
  const d = new Uint8Array(built.length);
  for (let i = 0; i < d.length; i++) d[i] = built[i] ? 0 : 15;
  const near = (o: number, a: number, c: number, i: number, j: number) => {
    if (i + a >= 0 && i + a < wide && j + c >= 0 && j + c < wide) d[o] = Math.min(d[o], d[o + c * wide + a] + 1);
  };
  for (let j = 0; j < wide; j++) for (let i = 0; i < wide; i++) {
    const o = j * wide + i;
    if (d[o]) near(o, -1, 0, i, j), near(o, -1, -1, i, j), near(o, 0, -1, i, j), near(o, 1, -1, i, j);
  }
  for (let j = wide - 1; j >= 0; j--) for (let i = wide - 1; i >= 0; i--) {
    const o = j * wide + i;
    if (d[o]) near(o, 1, 0, i, j), near(o, 1, 1, i, j), near(o, 0, 1, i, j), near(o, -1, 1, i, j);
  }
  return d;
}
/** … → after how many steps of 1.4 m a way can first come upon it (so many less one of `FINE` m are clear for sure) */
const LEAP = Uint8Array.from({ length: 16 }, (_, d) => Math.max(1, Math.ceil((FINE * (d - 1)) / 1.4)));

export function tileLight(sheet: Sheet, k: number, h: Heights, glows: readonly number[], tops: Tops | null, key: readonly number[]): TileLight {
  const roofs = new Roofs(sheet, k, tops), glow = new Float32Array(WIDE * WIDE * 3), built = new Uint8Array(WIDE * WIDE);
  const covers = coversOf(sheet), ox = (k % PER) * TILE, oz = Math.floor(k / PER) * TILE, land = (x: number, z: number) => h.at(x * 100, z * 100) / 100, ground = (x: number, z: number) => covers.cutAt(x + ox, z + oz) || land(x, z), mid = land(TILE / 2, TILE / 2);
  for (let j = 0; j < WIDE; j++) for (let i = 0; i < WIDE; i++) built[j * WIDE + i] = roofs.at((i - MARGIN + 0.5) * FINE, (j - MARGIN + 0.5) * FINE) > 0 ? 1 : 0;
  const cellOf = (v: number) => Math.floor(v / FINE) + MARGIN, open = clearance(built, WIDE);
  for (let g = 0; g < glows.length; g += GLOW) {
    const x = glows[g], z = glows[g + 1], nx = glows[g + 2], nz = glows[g + 3], half = glows[g + 4], y = glows[g + 5], r = glows[g + 6], gr = glows[g + 7], b = glows[g + 8], most = Math.max(r, gr, b), least = (2 * GLOW_STEP) / most;
    // (as far as it still shows)
    const reach = Math.min(MARGIN * FINE, 3 + Math.sqrt(most) * 5 + half), i0 = Math.max(0, cellOf(x - reach)), i1 = Math.min(WIDE - 1, cellOf(x + reach)), j1 = Math.min(WIDE - 1, cellOf(z + reach));
    for (let j = Math.max(0, cellOf(z - reach)); j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (built[j * WIDE + i]) continue;
      const dx = (i - MARGIN + 0.5) * FINE - x, dz = (j - MARGIN + 0.5) * FINE - z, front = dx * nx + dz * nz;
      if (front < 0.15) continue;
      const side = Math.max(0, Math.abs(dx * nz - dz * nx) - half), e = onGround(front, side, y);
      if (e < least) continue;
      // a house between them (looked for every 1.4 m, but not where none is near)
      const far = Math.sqrt(dx * dx + dz * dz), end = far - 1;
      let free = true;
      for (let t = 2.4; t < end; ) {
        const a = cellOf(x + (dx * t) / far), c = cellOf(z + (dz * t) / far), clear = a >= 0 && c >= 0 && a < WIDE && c < WIDE ? open[c * WIDE + a] : 1;
        if (!clear) {
          free = false;
          break;
        }
        t += 1.4 * LEAP[clear];
      }
      if (!free) continue;
      const o = 3 * (j * WIDE + i);
      (glow[o] += r * e), (glow[o + 1] += gr * e), (glow[o + 2] += b * e);
    }
  }
  // (a cell right at a wall has its middle behind the glass that lights it: the open cells are blended with their
  // neighbours once)
  {
    const from = glow.slice();
    for (let j = 1; j < WIDE - 1; j++) for (let i = 1; i < WIDE - 1; i++) {
      if (built[j * WIDE + i]) continue;
      let n = 0, r = 0, g = 0, b = 0;
      for (let c = -1; c <= 1; c++) for (let a = -1; a <= 1; a++) {
        const o = (j + c) * WIDE + i + a, w = built[o] ? 0 : (2 - Math.abs(c)) * (2 - Math.abs(a));
        (n += w), (r += w * from[3 * o]), (g += w * from[3 * o + 1]), (b += w * from[3 * o + 2]);
      }
      const o = 3 * (j * WIDE + i);
      (glow[o] = Math.max(from[o] * 0.8, r / n)), (glow[o + 1] = Math.max(from[o + 1] * 0.8, g / n)), (glow[o + 2] = Math.max(from[o + 2] * 0.8, b / n));
    }
  }
  // under the houses' edges the light of the open cells beside them: a wall stands between two cells, and the shader
  // blends four
  for (let pass = 0; pass < 2; pass++) {
    const from = glow.slice(), was = built.slice();
    for (let j = 0; j < WIDE; j++) for (let i = 0; i < WIDE; i++) {
      if (!was[j * WIDE + i]) continue;
      let n = 0, r = 0, g = 0, b = 0;
      for (let c = Math.max(0, j - 1); c <= Math.min(WIDE - 1, j + 1); c++) for (let a = Math.max(0, i - 1); a <= Math.min(WIDE - 1, i + 1); a++) {
        const o = c * WIDE + a;
        if (!was[o]) n++, (r += from[3 * o]), (g += from[3 * o + 1]), (b += from[3 * o + 2]);
      }
      if (n) (glow[3 * (j * WIDE + i)] = r / n), (glow[3 * (j * WIDE + i) + 1] = g / n), (glow[3 * (j * WIDE + i) + 2] = b / n), (built[j * WIDE + i] = 0);
    }
  }
  const out: TileLight = { glow: new Uint16Array(glow.length), sky: new Uint8Array(CELLS * CELLS), ground: new Uint8Array(SHADES * SHADES), walls: new Uint8Array(SHADES * SHADES), shade: tileShade(sheet, k, h, tops, key) };
  for (let i = 0; i < glow.length; i++) out.glow[i] = Math.min(65535, Math.round(glow[i] / GLOW_STEP));

  // ---- the sky between the houses: the horizon in twelve directions
  const ways = 12, dist = [2, 4, 6, 8.5, 12, 17, 24, 34, 48, 68, 96], seen = new Float32Array(CELLS * CELLS), high = new Float32Array(CELLS * CELLS), dirs = Array.from({ length: ways }, (_, w) => [Math.cos(((w + 0.5) / ways) * 2 * Math.PI), Math.sin(((w + 0.5) / ways) * 2 * Math.PI)]);
  const far = dist[dist.length - 1], decks = covers.deckIn(ox - far, oz - far, ox + TILE + far, oz + TILE + far);
  for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
    const x = (i + 0.5) * FINE, z = (j + 0.5) * FINE, o = j * CELLS + i;
    if (roofs.at(x, z) > 0) {
      seen[o] = -1;
      continue;
    }
    const cut = covers.cutAt(x + ox, z + oz), y = cut || land(x, z), lid = peak(covers.deckAt(x + ox, z + oz)) - y;
    let s = 0, up = 0;
    for (const [a, b] of dirs) {
      let tan = 0, over = 0;
      for (const d of dist) {
        let t = peak(d < 34 ? roofs.at(x + a * d, z + b * d) : roofs.far(x + a * d, z + b * d)) - y;
        // (the walls of an open cut)
        if (cut && d < 34 && !covers.cutAt(x + ox + a * d, z + oz + b * d)) t = Math.max(t, land(x + a * d, z + b * d) - y);
        if (t > tan * d) (tan = t / d), (over = t);
      }
      s += 1 / (1 + tan * tan);
      if (decks) s -= hiddenByDecks(dist, (d) => peak(covers.deckAt(x + ox + a * d, z + oz + b * d)) - y, tan);
      up += Math.min(60, over);
    }
    // (on a deck over the place the sky is open again; under one some of the day comes in from its sides, from one pale
    // face to the next, the more the higher it lies)
    (seen[o] = Math.max(lid > 1.5 ? Math.min(0.2, 0.025 * lid) * ways : 0, s) / ways), (high[o] = lid > 1.5 ? Math.min(up / ways, lid + 3) : up / ways);
  }
  for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
    let v = seen[j * CELLS + i];
    if (v < 0) {
      // (as above: the open cells beside it, else as open as a roof)
      let n = 0, s = 0;
      for (let c = Math.max(0, j - 2); c <= Math.min(CELLS - 1, j + 2); c++) for (let a = Math.max(0, i - 2); a <= Math.min(CELLS - 1, i + 2); a++) if (seen[c * CELLS + a] >= 0) n++, (s += seen[c * CELLS + a]);
      v = n ? s / n : 1;
    }
    out.sky[j * CELLS + i] = Math.round(255 * v);
  }
  for (let j = 0; j < SHADES; j++) for (let i = 0; i < SHADES; i++) {
    out.ground[j * SHADES + i] = Math.min(255, Math.max(0, Math.round(ground((i + 0.5) * COARSE, (j + 0.5) * COARSE) / 0.25)));
    let v = 0;
    for (let c = 0; c < 2; c++) for (let a = 0; a < 2; a++) {
      const o = (2 * j + c) * CELLS + 2 * i + a, r = seen[o] < 0 ? roofs.at((2 * i + a + 0.5) * FINE, (2 * j + c + 0.5) * FINE) - mid : high[o];
      v = Math.max(v, r);
    }
    out.walls[j * SHADES + i] = Math.min(255, Math.max(3, Math.round(v)));
  }
  return out;
}

/** the ways a place looks for lit walls, how far (m), and the cells round a tile that takes */
const WAYS = Array.from({ length: 16 }, (_, w) => [Math.cos((w / 8) * Math.PI), Math.sin((w / 8) * Math.PI)]), OUT = [2.5, 4.5, 7, 10, 13.5, 18, 24, 32], ROUND = 9;
/** (the sine squared of a slope) */
const sin2 = (tan: number) => (tan * tan) / (1 + tan * tan);

/**
 * How high over the ground the light from `key` (a unit vector towards it) is hidden, every 4 m; and what comes down
 * there from the walls it falls on: by day the shaded side of a street is lit by the houses in the sun opposite as much
 * as by the strip of sky over it. (A wall is taken to look back at the place that sees it.)
 */
export function tileShade(sheet: Sheet, k: number, h: Heights, tops: Tops | null, key: readonly number[]): Uint8Array {
  const n = SHADES * SHADES, out = new Uint8Array(2 * n), [kx, ky, kz] = key, flat = Math.hypot(kx, kz);
  if (flat < 0.05 || ky < 0.02) return out.fill(ky < 0.02 ? 255 : 0, 0, n);
  const roofs = new Roofs(sheet, k, tops), ax = kx / flat, az = kz / flat, rise = ky / flat, reach = Math.min(420, 250 / rise);
  // (up to which height over the sea, the cells round the tile too)
  const W = SHADES + 2 * ROUND, hidden = new Float32Array(W * W), cell = (v: number) => Math.min(W - 1, Math.max(0, Math.floor(v / COARSE) + ROUND));
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const x = (i - ROUND + 0.5) * COARSE, z = (j - ROUND + 0.5) * COARSE;
    let up = peak(0);
    // (its own house does not hide its walls: those face the light or turn away from it by themselves)
    let d = roofs.at(x, z) > 0 ? 6 : 3;
    while (d < reach) {
      const t = peak(d < 40 ? roofs.at(x + ax * d, z + az * d) : roofs.far(x + ax * d, z + az * d)) - d * rise;
      if (t > up) up = t;
      d += d < 40 ? 2.5 : 4;
    }
    hidden[j * W + i] = up;
  }
  const covers = coversOf(sheet), ox = (k % PER) * TILE, oz = Math.floor(k / PER) * TILE;
  // (the deck the light would have to come through to a place at the height y, 0: none is in its way. Its light comes in
  // from the side under a high one)
  const lid = (x: number, z: number, y: number) => {
    for (let d = 1; d < 90 && d * rise < 40; d += 2) {
      const deck = covers.deckAt(x + ox + ax * d, z + oz + az * d), ray = y + d * rise;
      if (deck && ray > deck - 1.6 && ray - 2 * rise < deck + 0.5) return deck;
    }
    return 0;
  };
  const decks = covers.deckIn(ox - 90, oz - 90, ox + TILE + 90, oz + TILE + 90), lit = WAYS.map(([a, b]) => [a, b, -(a * kx + b * kz)]).filter((w) => w[2] > 0.05), back = new Float32Array(n);
  for (let j = 0; j < SHADES; j++) for (let i = 0; i < SHADES; i++) {
    const x = (i + 0.5) * COARSE, z = (j + 0.5) * COARSE, y = covers.cutAt(x + ox, z + oz) || h.at(x * 100, z * 100) / 100, o = j * SHADES + i;
    out[o] = Math.min(255, Math.max(0, Math.round(Math.max(hidden[(j + ROUND) * W + i + ROUND], decks ? peak(lid(x, z, y)) - 2.5 : peak(0)) - y)));
    if (roofs.at(x, z) > 0) {
      back[o] = -1;
      continue;
    }
    let sum = 0;
    for (const [a, b, facing] of lit) {
      let horizon = 0, px = x, pz = z;
      for (const d of OUT) {
        const qx = x + a * d, qz = z + b * d, tan = (peak(roofs.at(qx, qz)) - y) / d;
        if (tan > horizon) {
          const low = Math.max(horizon, (hidden[cell(pz) * W + cell(px)] - y) / d);
          if (tan > low) sum += facing * (sin2(tan) - sin2(low));
          horizon = tan;
        }
        (px = qx), (pz = qz);
      }
    }
    // (each way stands for 2π / 16 of the round, a wall sends its light evenly: / π, ∫ sin · cos = ½ sin²)
    back[o] = sum / WAYS.length;
  }
  for (let j = 0; j < SHADES; j++) for (let i = 0; i < SHADES; i++) {
    let v = back[j * SHADES + i];
    if (v < 0) {
      // (as with the sky's share: the open cells beside it)
      let m = 0, s = 0;
      for (let c = Math.max(0, j - 1); c <= Math.min(SHADES - 1, j + 1); c++) for (let a = Math.max(0, i - 1); a <= Math.min(SHADES - 1, i + 1); a++) if (back[c * SHADES + a] >= 0) m++, (s += back[c * SHADES + a]);
      v = m ? s / m : 0;
    }
    out[n + j * SHADES + i] = Math.round(255 * Math.sqrt(Math.min(1, v / BOUNCE_MOST)));
  }
  return out;
}

/** cells of `SIGHT` m round a lamp that its light reaches past the houses: a bit each, row by row */
export const SIGHT = 4, SIGHTS = 22, SIGHT_BYTES = Math.ceil((SIGHTS * SIGHTS) / 8);
/** the first of a lamp's cells, by its place (m from the city's origin) */
export const sightFrom = (v: number) => Math.floor(v / SIGHT) - SIGHTS / 2 + 1;
/** a tunnel's lamp lights its road so far along it (m), and out of its mouth */
const ALONG = 21;
/** `feet`: the lamps that hang over a bridge: they light its deck, and what stands higher than that beside it; or in a tunnel */
export function lampSights(sheet: Sheet, k: number, h: Heights, tops: Tops | null, lamps: readonly number[], feet?: ReadonlyMap<number, Foot>): Uint8Array {
  const n = lamps.length / LAMP, out = new Uint8Array(n * SIGHT_BYTES), all = new Roofs(sheet, k, tops), ox = (k % PER) * TILE, oz = Math.floor(k / PER) * TILE, X = sheet.i * SHEET + ox, Z = sheet.j * SHEET + oz, covers = coversOf(sheet);
  for (let l = 0; l < n; l++) {
    const x = lamps[l * LAMP], y = lamps[l * LAMP + 1], z = lamps[l * LAMP + 2], i0 = sightFrom(x + X), j0 = sightFrom(z + Z), foot = feet?.get(l), floor = foot?.y ?? h.at(x * 100, z * 100) / 100;
    // (what hangs as low as under a roof on posts sees out below it and below the next one)
    const roofs = y - floor < 3.7 ? new Roofs(sheet, k, tops, y) : all;
    for (let j = 0; j < SIGHTS; j++) for (let i = 0; i < SIGHTS; i++) {
      // (any of five places in the cell will do: what is cut to the pixel is the lamp's own depth map)
      let see = false;
      for (let q = 0; q < 5 && !see; q++) {
        const cx = (i0 + i + [0.5, 0.05, 0.95, 0.05, 0.95][q]) * SIGHT - X, cz = (j0 + j + [0.5, 0.05, 0.05, 0.95, 0.95][q]) * SIGHT - Z, dx = cx - x, dz = cz - z, far = Math.hypot(dx, dz);
        if (far > LAMP_REACH) continue;
        const base = foot ? foot.y + foot.gx * dx + foot.gz * dz : floor;
        if (foot?.hall) {
          const { dx: ax, dz: az, left, right } = foot.hall, side = dz * ax - dx * az;
          see = side > -left - 2 && side < right + 2 && Math.abs(dx * ax + dz * az) < ALONG && (covers.near(cx + ox, cz + oz, base, 2.5) !== false || Math.abs((covers.cutAt(cx + ox, cz + oz) || h.at(cx * 100, cz * 100) / 100) - base) < 1.5);
          continue;
        }
        // (what lies lower than its deck beside it stays dark; beyond the sheet the deck is taken to go on a little)
        if (foot && !(covers.near(cx + ox, cz + oz, base, 2.5) ?? far < 24) && roofs.at(cx, cz) < base + 0.5) continue;
        see = true;
        for (let t = 2; t < far - 2.2; t += 2) if (roofs.at(x + (dx * t) / far, z + (dz * t) / far) > y + ((base - y) * t) / far + 0.5) {
          see = false;
          break;
        }
      }
      if (see) out[l * SIGHT_BYTES + ((j * SIGHTS + i) >> 3)] |= 1 << ((j * SIGHTS + i) & 7);
    }
  }
  return out;
}

// ---- what stands in each lamp's light: the same maps a course's lamps have (`render/lampDepth.ts`: the lower half of
// an octahedron on a square, a byte a direction), from the houses' outlines
const HALF = LAMP_TILE / 2, BINS = 512;
/** so far under the floor it falls on a lamp's light ends (m) */
const UNDER = 1.2;
export const DEPTHS = LAMP_TILE * LAMP_TILE;
/** the way each texel looks: its compass bin and direction, how steeply down (per metre along the ground) and metres of ray per metre along the ground */
const LOOK = (() => {
  const bin = new Uint16Array(DEPTHS), fall = new Float32Array(DEPTHS), long = new Float32Array(DEPTHS), ux = new Float32Array(DEPTHS), uz = new Float32Array(DEPTHS);
  for (let y = 0; y < LAMP_TILE; y++) for (let x = 0; x < LAMP_TILE; x++) {
    const u = (x + 0.5) / HALF - 1, v = (y + 0.5) / HALF - 1, dx = (u - v) / 2, dz = (u + v) / 2, dy = 1 - Math.max(Math.abs(u), Math.abs(v)), flat = Math.max(1e-4, Math.hypot(dx, dz)), o = y * LAMP_TILE + x;
    bin[o] = Math.floor(((Math.atan2(dz, dx) / (2 * Math.PI) + 1) % 1) * BINS) % BINS;
    fall[o] = dy / flat;
    long[o] = Math.hypot(dx, dy, dz) / flat;
    (ux[o] = dx / flat), (uz[o] = dz / flat);
  }
  return { bin, fall, long, ux, uz };
})();

export function lampDepths(sheet: Sheet, k: number, h: Heights, lamps: readonly number[], feet?: ReadonlyMap<number, Foot>): Uint8Array {
  const n = lamps.length / LAMP, out = new Uint8Array(n * DEPTHS).fill(255), covers = coversOf(sheet), hollow = covers.under(k), ox = (k % PER) * TILE, oz = Math.floor(k / PER) * TILE;
  if (!n) return out;
  // the houses of this tile and of those round it (in this sheet), in metres from this tile's corner
  const houses: { ring: Float32Array; top: number; x: number; z: number; r: number; open: boolean }[] = [], ki = k % PER, kj = Math.floor(k / PER);
  for (let j = Math.max(0, kj - 1); j <= Math.min(PER - 1, kj + 1); j++) for (let i = Math.max(0, ki - 1); i <= Math.min(PER - 1, ki + 1); i++) for (const b of sheet.tiles[j * PER + i]?.buildings ?? []) {
    if (b.build === 3) continue;
    const ring = new Float32Array(b.ring.length), m = ring.length / 2;
    let x = 0, z = 0, r = 0;
    for (let q = 0; q < m; q++) (x += ring[2 * q] = b.ring[2 * q] / 100 + (i - ki) * TILE), (z += ring[2 * q + 1] = b.ring[2 * q + 1] / 100 + (j - kj) * TILE);
    (x /= m), (z /= m);
    for (let q = 0; q < m; q++) r = Math.max(r, Math.hypot(ring[2 * q] - x, ring[2 * q + 1] - z));
    houses.push({ ring, top: (b.base + Math.max(b.height, ...b.roofs.map((p) => Math.max(...p.y)))) / 10, x, z, r, open: isOpenRoof(b) });
  }
  // per compass bin the three nearest houses: where the ray goes in, where it comes out, how high they are
  const enter = new Float32Array(BINS * 3), leave = new Float32Array(BINS * 3), top = new Float32Array(BINS * 3), a = new Float32Array(BINS), b2 = new Float32Array(BINS);
  for (let l = 0; l < n; l++) {
    const X = lamps[l * LAMP], Y = lamps[l * LAMP + 1] - LAMP_LIGHT_DROP, Z = lamps[l * LAMP + 2], foot = feet?.get(l);
    if (foot?.hall) {
      // in a tunnel its light ends behind the walls and under the road
      const { dx, dz, left, right } = foot.hall, { fall, long, ux, uz } = LOOK;
      for (let p = 0; p < DEPTHS; p++) {
        const side = uz[p] * dx - ux[p] * dz, slope = fall[p] + foot.gx * ux[p] + foot.gz * uz[p], t = Math.min(Math.abs(side) > 0.01 ? ((side > 0 ? right : left) + 1) / Math.abs(side) : Infinity, slope > 0.02 ? (Y - foot.y + UNDER) / slope : Infinity);
        out[l * DEPTHS + p] = Math.min(255, Math.round((t * long[p] * 255) / LAMP_REACH));
      }
      continue;
    }
    enter.fill(Infinity);
    for (const h of houses) {
      const dx = h.x - X, dz = h.z - Z, d = Math.hypot(dx, dz);
      // (a roof on posts stands in the way of what hangs over it only)
      if (d - h.r > LAMP_REACH || (h.open && Y < h.top)) continue;
      // the bins this house can lie in
      const mid = (Math.atan2(dz, dx) / (2 * Math.PI)) * BINS, wide = d > h.r ? (Math.asin(h.r / d) / (2 * Math.PI)) * BINS + 1 : BINS / 2, from = Math.floor(mid - wide), to = Math.min(from + BINS - 1, Math.ceil(mid + wide));
      a.fill(Infinity), b2.fill(Infinity);
      const m = h.ring.length / 2;
      for (let q = 0; q < m; q++) {
        const ax = h.ring[2 * q] - X, az = h.ring[2 * q + 1] - Z, r = (q + 1) % m, bx = h.ring[2 * r] - X, bz = h.ring[2 * r + 1] - Z;
        let t0 = (Math.atan2(az, ax) / (2 * Math.PI)) * BINS, t1 = (Math.atan2(bz, bx) / (2 * Math.PI)) * BINS;
        if (t1 - t0 > BINS / 2) t1 -= BINS;
        else if (t0 - t1 > BINS / 2) t0 -= BINS;
        if (t0 > t1) [t0, t1] = [t1, t0];
        const cross = ax * bz - az * bx;
        for (let c = Math.ceil(t0 - 0.5); c + 0.5 <= t1; c++) {
          const w = ((c % BINS) + BINS) % BINS, ang = ((w + 0.5) / BINS) * 2 * Math.PI, ux = Math.cos(ang), uz = Math.sin(ang), den = ux * (bz - az) - uz * (bx - ax);
          if (Math.abs(den) < 1e-6) continue;
          const t = cross / den;
          if (t <= 0.05) continue;
          if (t < a[w]) (b2[w] = a[w]), (a[w] = t);
          else if (t < b2[w]) b2[w] = t;
        }
      }
      for (let c = from; c <= to; c++) {
        const w = ((c % BINS) + BINS) % BINS, t = a[w];
        if (!(t < LAMP_REACH) || t >= enter[3 * w + 2]) continue;
        const e = b2[w] < Infinity ? b2[w] : t + 6;
        let s = 2;
        while (s > 0 && enter[3 * w + s - 1] > t) (enter[3 * w + s] = enter[3 * w + s - 1]), (leave[3 * w + s] = leave[3 * w + s - 1]), (top[3 * w + s] = top[3 * w + s - 1]), s--;
        (enter[3 * w + s] = t), (leave[3 * w + s] = e), (top[3 * w + s] = h.top);
      }
    }
    const o = l * DEPTHS;
    for (let p = 0; p < DEPTHS; p++) {
      const w = LOOK.bin[p] * 3, fall = LOOK.fall[p];
      for (let s = 0; s < 3; s++) {
        const t = enter[w + s];
        if (t === Infinity) break;
        const e = leave[w + s], over = Y - top[w + s];
        // (over the roof all the way)
        if (over > 0 && fall * e < over) continue;
        const hit = over > 0 ? Math.max(t, over / fall) : t;
        // (the shade begins a step behind the wall that throws it: the wall itself is lit, however flat the light
        // falls along it and however coarse the map is there)
        const d = (hit + Math.min(2.2, 0.5 * (e - t) + 0.3)) * LOOK.long[p];
        if (d < LAMP_REACH) out[o + p] = Math.round((d * 255) / LAMP_REACH);
        break;
      }
    }
    // a bridge's lamp lights nothing under its deck, one in the street nothing in the tunnel below it: the light ends a
    // good step under the floor it falls on
    if (!foot && !hollow) continue;
    for (let p = 0; p < DEPTHS; p++) {
      const { fall, long, ux, uz } = LOOK, down = fall[p];
      let t = 0;
      if (foot) {
        const slope = down + foot.gx * ux[p] + foot.gz * uz[p];
        if (slope < 0.02) continue;
        t = (Y - foot.y + UNDER) / slope;
      } else {
        // (the ground is no plane: from where the last guess came out)
        t = (Y - h.at(X * 100, Z * 100) / 100 + UNDER) / down;
        for (let q = 0; q < 2 && t < LAMP_REACH; q++) t = Math.max(0.5, (Y - h.at((X + ux[p] * t) * 100, (Z + uz[p] * t) * 100) / 100 + UNDER) / down);
        // (into an open cut it falls)
        if (t < LAMP_REACH && covers.cutAt(X + ox + ux[p] * t, Z + oz + uz[p] * t)) continue;
      }
      const d = Math.round((t * long[p] * 255) / LAMP_REACH);
      if (d < out[o + p]) out[o + p] = d;
    }
  }
  return out;
}
