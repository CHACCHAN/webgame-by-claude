// How light travels through the streets, worked out per tile by the city's workers (quality ultra on WebGPU; DOM-free).
// The town's shop fronts, signs and lamps are what lights it by night, the sky and the sunlit walls by day; this says
// how much of all that comes to a place, from which side and in which colour, after it has gone round corners by the
// walls it met on its way. `TownLight` puts the tiles into the texture, `render/townLight.ts` reads it for every material.
//
//  - The town is a relief of 2 m cells for it: the ground, the roofs over it, a bridge's deck. Its light is known at
//    `LEVELS` heights over the ground of each cell (`HEIGHTS`: close together where people and cars are, far apart up
//    the walls), as the light that arrives there from everywhere: per colour its mean and the side most of it comes
//    from (spherical harmonics of the first order), and the share of the sky that is open there.
//  - What shines is an upright rectangle where it is drawn (`shops.ts`, GLOW: a shop's glass, a sign's face). Near it
//    (`nearRange`) each pixel works its light out itself, from the rectangle's real shape, so a pavement has the edge
//    of the shop front and the shade between two of them: `lists` says which rectangles a cell sees, and how much of
//    each from its four corners. Further off (the share `farShare` leaves) it is part of the light in the cells.
//  - The light that comes back from pavements and walls: every way out of a cell (`AZ` × `EL`) is followed to what it
//    meets; twice, so that a lane round the corner has some. Lamps come in here only: what they give directly is
//    theirs (`lampField.ts`).
import { lampOnGround } from '../render/lampFacts';
import { coversOf } from './covers';
import { KIND, PER, SHEET, TILE, fill, type Sheet } from './format';
import type { Heights } from './ground';
import { lampLevel, skyLevel, shineOf } from './lampLevel';
import { rasterOf as roofsOf } from './light';
import { GLOW } from './shops';

/** m a cell; cells along a tile's side */
export const STEP = 2, CELLS = TILE / STEP;
export const LEVELS = 8;
/** m over the ground: 0.3, 1.3, 2.9, 5.3, 8.9, 14.3, 22.6, 35 (the shader works the level out from the height: `RISE`) */
export const RISE = 0.6, FOOT = 0.3;
export const HEIGHTS = Array.from({ length: LEVELS }, (_, k) => 2 * (2 ** (RISE * k) - 1) + FOOT);
/** a rectangle that shines, in a tile's list: middle x, y, z (y over the sea), the way it faces (x, z), half its width and height, r, g, b (what it is drawn with by night), and what it is (`BURNS`) */
export const RECT = 11;
/** what shines: its share by day is another one for each */
export const BURNS = { glass: 0, sign: 1, lamp: 2 } as const;
/** how many of them a tile's table holds and a cell's list */
export const RECTS = 1023, LISTED = 16;
/** words of 32 bits a rectangle has in the table */
export const RECT_WORDS = 4;
/** nothing stands there */
const NONE = -32768;

/** what the light of a tile and of those round it needs to know of a tile: made with it (`buildNear`) */
export interface LightFacts {
  /** CELLS²: the roof over a cell, the ground (in an open cut its road), the deck over it (cm over the sea; `NONE`) */
  roof: Int16Array;
  ground: Int16Array;
  deck: Int16Array;
  /** CELLS² × 4: how much of each colour a wall there sends back (255 = all); how brightly its windows burn by night (255 = `ROOMS`) */
  skin: Uint8Array;
  /** CELLS²: how much its ground sends back (255 = all) */
  floor: Uint8Array;
  /** `RECT` numbers each, m from the tile's corner */
  rects: Float32Array;
  /** as `NearTile.lamps` */
  lamps: Float32Array;
  /** what its shops shine, for how bright those burn (`lampLevel.ts`) */
  shine: Float32Array;
}
/** the mean light of a wall whose windows are all lit, seen from the street */
const ROOMS = 0.12;

export interface TransportAsk {
  /** the tile and the eight round it, row by row; null: nothing is built there */
  facts: (LightFacts | null)[];
  /** per tile up to which height over its ground the key light is hidden (`TileLight.shade`'s first half, every 4 m) */
  shade: (Uint8Array | null)[];
  /** the sky as it is drawn: SKY_WIDE × SKY_HIGH × rgb, from +x round by +z, from the horizon up in even steps of the height */
  sky: Float32Array;
  /** the way to the sun, and its light on a face turned to it (0: none) */
  key: readonly number[];
  sun: readonly number[];
  /** how brightly glass, signs and rooms burn (1: as by night), and the lamps */
  burn: { glass: number; sign: number; rooms: number; lamps: number };
}
export const SKY_WIDE = 32, SKY_HIGH = 16;

export interface TileTransport {
  /** LEVELS × CELLS² × 4 words: the light (`packLight`) */
  volume: Uint32Array;
  /** (2 CELLS)² × 4 words: LISTED rectangles a cell (number + 1 in the low half, how much of it each corner sees, 4 bits each, above) */
  lists: Uint32Array;
  /** RECT_WORDS each */
  rects: Uint32Array;
  /** ms, by part (for a probe) */
  took: number[];
}

/** how much light the ground of each kind sends back */
const PALE: Partial<Record<number, number>> = { [KIND.road]: 0.1, [KIND.tarred]: 0.13, [KIND.void]: 0.1, [KIND.green]: 0.05, [KIND.wood]: 0.05, [KIND.dirt]: 0.16, [KIND.earth]: 0.16, [KIND.gravel]: 0.2, [KIND.ballast]: 0.12, [KIND.water]: 0.03 };
const paleOf = (kind: number) => PALE[kind] ?? 0.22;

/** `houses`: each building's outline with its wall's colour (linear) and how much of it is lit by night (0 … 1) */
export function lightFacts(sheet: Sheet, k: number, h: Heights, kinds: Uint8Array, raster: number, glows: readonly number[], lamps: readonly number[], houses: readonly { ring: ArrayLike<number>; colour: readonly number[]; lit: number }[]): LightFacts {
  const n = CELLS * CELLS, roofs = roofsOf(sheet), covers = coversOf(sheet), i0 = (k % PER) * CELLS, j0 = Math.floor(k / PER) * CELLS, wide = SHEET / STEP;
  const out: LightFacts = { roof: new Int16Array(n), ground: new Int16Array(n), deck: new Int16Array(n), skin: new Uint8Array(4 * n), floor: new Uint8Array(n), rects: new Float32Array(0), lamps: Float32Array.from(lamps), shine: shineOf(glows) };
  const cm = (y: number) => Math.max(NONE + 1, Math.min(32767, Math.round(y * 100)));
  for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
    const o = j * CELLS + i, x = (i + 0.5) * STEP, z = (j + 0.5) * STEP, roof = roofs[(j0 + j) * wide + i0 + i], cut = covers.cutAt(x + i0 * STEP, z + j0 * STEP), deck = covers.deckAt(x + i0 * STEP, z + j0 * STEP);
    out.ground[o] = cm(cut || h.at(x * 100, z * 100) / 100);
    (out.roof[o] = roof > 0 ? cm(roof) : NONE), (out.deck[o] = deck ? cm(deck) : NONE);
    out.floor[o] = Math.round(255 * paleOf(kinds[Math.min(raster - 1, Math.floor((z * raster) / TILE)) * raster + Math.min(raster - 1, Math.floor((x * raster) / TILE))] & 127));
    (out.skin[4 * o] = 70), (out.skin[4 * o + 1] = 67), (out.skin[4 * o + 2] = 62);
  }
  // (a third of a wall is windows: a frame, a curtain, a mirror image of the street, all of it grey, so no wall is as red as its bricks)
  for (const { ring, colour, lit } of houses) fill(ring, STEP, CELLS, CELLS, (i, j) => {
    const o = 4 * (j * CELLS + i);
    for (let c = 0; c < 3; c++) out.skin[o + c] = Math.round(255 * Math.min(0.75, colour[c] * 0.66 + 0.045));
    out.skin[o + 3] = Math.round(255 * Math.min(1, lit));
  }, 0.01);
  const rects: number[] = [];
  for (let g = 0; g < glows.length; g += GLOW) if (glows[g + 10] > 0) rects.push(glows[g], glows[g + 9], glows[g + 1], glows[g + 2], glows[g + 3], glows[g + 4], glows[g + 10], glows[g + 11], glows[g + 12], glows[g + 13], glows[g + 14]);
  out.rects = Float32Array.from(rects);
  return out;
}

// ---- what the shader does too (`render/townLight.ts`): change both
/**
 * how far (m) a rectangle's light is worked out by the pixel: `power` = its area × its brightest colour. Further off the cells have it
 * whole (within a tenth of a stop); half as far again is twice as many rectangles for every pixel.
 */
export const nearRange = (power: number) => Math.round(4 * Math.min(10, Math.max(3.25, 2 * Math.sqrt(power)))) / 4;
/** … and the share of it that is, `d2` m² from its middle */
export const nearShare = (d2: number, range: number) => {
  const t = Math.max(0, 1 - (d2 / (range * range)) ** 2);
  return t * t;
};

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
/** a number as the 16 bits of a half float */
export function half(v: number): number {
  f32[0] = v;
  const x = u32[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112, m = x & 0x7fffff;
  if (e <= 0) return e < -10 ? s : s | (((m | 0x800000) >> (14 - e)) & 0x3ff);
  return e >= 31 ? s | 0x7bff : s | (e << 10) | (m >> 13);
}
const clip = (v: number, most: number) => Math.min(most, Math.max(0, Math.round(v)));
/**
 * A rectangle in one texel (two were half of what the shader reads): its middle, m from the tile's corner (x and z to 3 mm, the height
 * to 2 cm), the way it looks (a 4096th of a turn), how far it is worked out (¼ m), its colour, half its width and height.
 */
export function packRect(out: Uint32Array, o: number, [x, y, z, nx, nz, w, h, r, g, b, range]: readonly number[]) {
  out[o] = (clip((x + 32) * 341, 65535) | (clip((z + 32) * 341, 65535) << 16)) >>> 0;
  out[o + 1] = (clip((y + 20) * 50, 16383) | ((clip((Math.atan2(nz, nx) / (2 * Math.PI) + 1) * 4096, 8192) & 4095) << 14) | (clip(range * 4, 63) << 26)) >>> 0;
  out[o + 2] = shared(r, g, b);
  out[o + 3] = (half(w) | (half(h) << 16)) >>> 0;
}
/** three colours that share an exponent (`rgb9e5ufloat`) */
export function shared(r: number, g: number, b: number): number {
  const most = Math.max(r, g, b);
  if (!(most > 1e-6)) return 0;
  let e = Math.max(-16, Math.floor(Math.log2(most))) + 16, s = 2 ** (e - 24);
  if (Math.round(most / s) > 511) e++, (s *= 2);
  return ((e << 27) | (Math.min(511, Math.round(b / s)) << 18) | (Math.min(511, Math.round(g / s)) << 9) | Math.min(511, Math.round(r / s))) >>> 0;
}
const signed = (v: number) => Math.round((Math.min(1, Math.max(-1, v)) * 0.5 + 0.5) * 1023);
/**
 * The light at a place in four words, from the twelve numbers `a[o …]` (r, g, b of its mean, then of its x, y and z):
 * the mean; then per axis how far each colour leans that way (a share of its mean, 10 bits); in the spare bits the sky.
 */
export function packLight(out: Uint32Array, q: number, a: ArrayLike<number>, o: number, sky: number) {
  const open = Math.round(63 * Math.min(1, Math.max(0, sky)));
  out[q] = shared(a[o], a[o + 1], a[o + 2]);
  for (let e = 0; e < 3; e++) {
    let w = ((open >> (2 * e)) & 3) << 30;
    for (let c = 0; c < 3; c++) w |= signed(a[o + c] > 1e-7 ? a[o + 3 + 3 * e + c] / a[o + c] : 0) << (10 * c);
    out[q + 1 + e] = w >>> 0;
  }
}

// ---- the relief round a tile: three tiles by three
const G = 3 * CELLS, OPEN = -1e6;
/** cells round the tile whose own light is known (what they send back comes into it), and the first of them in the relief */
const RING = 14, R = CELLS + 2 * RING, R0 = CELLS - RING;
/** cells round the tile that the last round covers (they are blended with) */
const EDGE = 2, CORE = RING - EDGE, B = CELLS + 2 * EDGE;
/** the ways out of a cell, and how far along them it looks (m; from the ring’s outermost cell that is just inside the three tiles) */
const AZ = 16, LOOKS = [1.2, 2.6, 4, 5.6, 7.4, 9.4, 11.6, 14, 17, 20.5, 25, 31, 39, 50, 64, 82, 100], FAR = LOOKS.length;
/** … and where what it meets there begins, on the average: half way from the look before */
const MEETS = LOOKS.map((d, l) => (l ? (LOOKS[l - 1] + d) / 2 : 1));
/** the slopes of the ways, a sixth … of the round each: the sine's middle and its share of the whole sphere */
const EL = [[-0.8, 0.4], [-0.42, 0.36], [-0.12, 0.24], [0.12, 0.24], [0.42, 0.36], [0.8, 0.4]].map(([s, w]) => ({ s, c: Math.sqrt(1 - s * s), tan: s / Math.sqrt(1 - s * s), w: w / 2 / AZ }));
const SIN = Float64Array.from(EL, (e) => e.s), COS = Float64Array.from(EL, (e) => e.c), TAN = Float64Array.from(EL, (e) => e.tan), SHARE = Float64Array.from(EL, (e) => e.w);
const WAYS = Array.from({ length: AZ }, (_, a) => [Math.cos(((a + 0.5) / AZ) * 2 * Math.PI), Math.sin(((a + 0.5) / AZ) * 2 * Math.PI)]);
const STEPS_UP = 32;

const roof = new Float32Array(G * G), floor = new Float32Array(G * G), deck = new Float32Array(G * G), hidden = new Float32Array(G * G), skin = new Float32Array(G * G * 4), pale = new Float32Array(G * G);
/**
 * The light that comes straight (`direct`), of that what the pixels do not work out (`outer`), the sky's (`above`), what comes
 * back at first (`back`) and after another round (`last`, evened out `calm`), `N` numbers a place: r, g, b of the mean, of x, y
 * and z; the open sky (`above`); from `LANDS` on r, g, b of what lands on level ground and on the wall beside it (`beside`), as
 * the cosine counts: what comes from behind is not taken off
 */
const N = 19, LANDS = 13, WALL = 16;
const direct = new Float32Array(R * R * LEVELS * N), outer = new Float32Array(CELLS * CELLS * LEVELS * N), above = new Float32Array(R * R * LEVELS * N), back = new Float32Array(R * R * LEVELS * N), last = new Float32Array(R * R * LEVELS * N), calm = new Float32Array(CELLS * CELLS * LEVELS * N);
/** the way the wall beside a cell looks, the same for two by two of them (0, 0: none, or one on either side) */
const beside = new Float32Array(G * G * 2);
/** what the walls (per level), the ground and the roofs send out */
const walls = new Float32Array(G * G * LEVELS * 3), glazed = new Float32Array(G * G * LEVELS), lies = new Float32Array(G * G * 3), tops = new Float32Array(G * G * 3), face = new Float32Array(G * G * 2);
/** per way, height of the horizon and colour: what the sky gives from there up: its mean, x, y, z; and how much of it is left */
const domes = new Float32Array(AZ * (STEPS_UP + 1) * 13);

/** the light on level ground under the whole sky */
const zenith = [0, 0, 0];
/** the sky over a horizon, once per sky */
let domeOf: Float32Array | null = null;
function dome(sky: Float32Array) {
  if (domeOf === sky) return;
  domeOf = sky;
  zenith.fill(0);
  for (let a = 0; a < AZ; a++) {
    const [x, z] = WAYS[a], u = ((a + 0.5) / AZ) * SKY_WIDE, at = a * (STEPS_UP + 1) * 13;
    for (let q = 0; q < 13; q++) domes[at + STEPS_UP * 13 + q] = 0;
    for (let s = STEPS_UP - 1; s >= 0; s--) {
      const up = (s + 0.5) / STEPS_UP, flat = Math.sqrt(1 - up * up), v = Math.min(SKY_HIGH - 1, Math.floor(up * SKY_HIGH)), o = at + s * 13, w = 1 / (2 * AZ * STEPS_UP);
      const i = Math.floor(u - 0.5 + SKY_WIDE) % SKY_WIDE, j = (i + 1) % SKY_WIDE;
      for (let q = 0; q < 13; q++) domes[o + q] = domes[o + 13 + q];
      for (let c = 0; c < 3; c++) {
        const l = w * 0.5 * (sky[3 * (v * SKY_WIDE + i) + c] + sky[3 * (v * SKY_WIDE + j) + c]);
        (domes[o + c] += l), (domes[o + 3 + c] += l * flat * x), (domes[o + 6 + c] += l * up), (domes[o + 9 + c] += l * flat * z);
      }
      domes[o + 12] += 1 / (AZ * STEPS_UP);
    }
    for (let c = 0; c < 3; c++) zenith[c] += domes[at + c] + 2 * domes[at + 6 + c];
  }
}

const levelOf = (over: number) => Math.min(LEVELS - 1, Math.max(0, Math.log2(Math.max(1, (over - FOOT) / 2 + 1)) / RISE));

/**
 * Up to which height a house on the way from (x, y, z) to (tx, tz) hides it there: a line between them goes over a roof
 * of the height r, the share t along, when it ends over y + (r − y) / t. `skip`: m at either end that are not looked at.
 */
function hides(x: number, y: number, z: number, tx: number, tz: number, skip: number): number {
  const dx = tx - x, dz = tz - z, far = Math.hypot(dx, dz);
  let least = OPEN;
  for (let d = skip; d < far - skip; d += 1.5) {
    const t = d / far, r = roof[Math.floor((z + dz * t) / STEP) * G + Math.floor((x + dx * t) / STEP)];
    if (r > OPEN) least = Math.max(least, y + (r - y) / t);
  }
  return least;
}

export function transport(ask: TransportAsk): TileTransport {
  const took: number[] = [];
  let clock = performance.now();
  const lap = () => {
    const now = performance.now();
    took.push(now - clock), (clock = now);
  };
  dome(ask.sky);
  // ---- the relief
  const mid = ask.facts[4]!, low = mid.ground[(CELLS / 2) * CELLS + CELLS / 2] / 100;
  for (let t = 0; t < 9; t++) {
    const f = ask.facts[t], s = ask.shade[t], i0 = (t % 3) * CELLS, j0 = Math.floor(t / 3) * CELLS;
    for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
      const o = (j0 + j) * G + i0 + i, q = j * CELLS + i;
      roof[o] = f && f.roof[q] > NONE ? f.roof[q] / 100 : OPEN, floor[o] = f ? f.ground[q] / 100 : low, deck[o] = f && f.deck[q] > NONE ? f.deck[q] / 100 : OPEN;
      hidden[o] = s ? floor[o] + s[(j >> 1) * (CELLS / 2) + (i >> 1)] : OPEN;
      for (let c = 0; c < 4; c++) skin[4 * o + c] = f ? f.skin[4 * q + c] / 255 : 0.25;
      pale[o] = f ? f.floor[q] / 255 : 0.15;
    }
  }
  for (const [o, r] of roof.entries()) if (r > OPEN && r < floor[o] + 0.6) roof[o] = OPEN;
  // (which way a wall looks: away from the houses round its cell)
  for (let j = 1; j < G - 1; j++) for (let i = 1; i < G - 1; i++) {
    const o = j * G + i;
    if (roof[o] === OPEN) continue;
    let x = 0, z = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (roof[o + b * G + a] < roof[o] - 1.5) (x += a / (a * a + b * b || 1)), (z += b / (a * a + b * b || 1));
    const l = Math.hypot(x, z);
    (face[2 * o] = l ? x / l : 0), (face[2 * o + 1] = l ? z / l : 0);
  }
  for (let j = 2; j < G - 2; j += 2) for (let i = 2; i < G - 2; i += 2) {
    let x = 0, z = 0, n = 0;
    for (let b = -1; b <= 2; b++) for (let a = -1; a <= 2; a++) {
      const o = 2 * ((j + b) * G + i + a), l = roof[o / 2] === OPEN ? 0 : Math.hypot(face[o], face[o + 1]);
      if (l) (x += face[o]), (z += face[o + 1]), n++;
    }
    const l = Math.hypot(x, z), one = l > 0.7 * n ? 1 / l : 0;
    for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) (beside[2 * ((j + b) * G + i + a)] = x * one), (beside[2 * ((j + b) * G + i + a) + 1] = z * one);
  }
  lap();

  // ---- what shines, straight
  const shining = (i: number, j: number) => (i < 0 || j < 0 || i > 2 || j > 2 ? null : ask.facts[3 * j + i]?.shine);
  direct.fill(0), outer.fill(0), glazed.fill(0);
  const { glass, sign, lamps: lampsOn } = ask.burn, burns = [glass, sign, Math.max(sign, lampsOn)], near: number[] = [];
  for (let t = 0; t < 9; t++) {
    const f = ask.facts[t];
    if (!f) continue;
    const ox = (t % 3) * TILE, oz = Math.floor(t / 3) * TILE;
    for (let q = 0; q < f.rects.length; q += RECT) {
      const x = f.rects[q] + ox, y = f.rects[q + 1], z = f.rects[q + 2] + oz, nx = f.rects[q + 3], nz = f.rects[q + 4], w = f.rects[q + 5], h = f.rects[q + 6], burn = burns[f.rects[q + 10]], r = f.rects[q + 7] * burn, g = f.rects[q + 8] * burn, b = f.rects[q + 9] * burn;
      const most = Math.max(r, g, b), area = 4 * w * h, power = area * most;
      if (power < 0.01) continue;
      const range = nearRange(power), reach = Math.min(44, 7 * Math.sqrt(power));
      if (x > TILE - range && x < 2 * TILE + range && z > TILE - range && z < 2 * TILE + range) near.push(x, y, z, nx, nz, w, h, r, g, b, range, t === 4 ? 0 : 1);
      shine(x, y, z, nx, nz, w, area, r, g, b, reach, range);
      cover(x, y, z, nx, nz, w, h);
    }
    if (lampsOn > 0) for (let q = 0; q < f.lamps.length; q += 6) {
      const x = f.lamps[q] + ox, z = f.lamps[q + 2] + oz;
      // (it lights none of the cells asked for)
      if (Math.min(x, z) < TILE - OUT || Math.max(x, z) > 2 * TILE + OUT) continue;
      hang(x, f.lamps[q + 1], z, f.lamps[q + 4] * lampsOn * lampLevel(x, z, shining), f.lamps[q + 3] ? COOL : WARM);
    }
  }
  lap();

  // ---- the sky over the roofs' edges
  nightly = lampsOn > 0 ? (x, z) => skyLevel(x, z, shining) : null;
  const core = (i: number, j: number) => i >= CORE && j >= CORE && i < CORE + B && j < CORE + B;
  for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) if (core(i, j)) overhead(i, j);
  coarsely((i, j) => !core(i, j), overhead, above);
  lap();

  // ---- what comes back: from the walls and the ground as the first light finds them, then as that has lit them again
  leave(ask, false);
  coarsely(() => true, (i, j) => gather(i, j, back, (j * R + i) * LEVELS * N), back);
  lap();
  leave(ask, true);
  coarsely(core, (i, j) => gather(i, j, last, (j * R + i) * LEVELS * N), last);
  lap();

  const out: TileTransport = { volume: new Uint32Array(LEVELS * CELLS * CELLS * 4), lists: new Uint32Array(4 * CELLS * CELLS * 4), rects: new Uint32Array(0), took };
  whole(out.volume);
  lap();
  list(near, out);
  lap();
  return out;
}

/** every second cell each way is worked out, the open one of four, and stands for the others */
function coarsely(which: (i: number, j: number) => boolean, work: (i: number, j: number) => void, a: Float32Array) {
  const n = LEVELS * N;
  for (let j = 0; j < R; j += 2) for (let i = 0; i < R; i += 2) {
    if (!which(i, j)) continue;
    let from = j * R + i;
    for (const [u, v] of FOUR) if (roof[(R0 + j + v) * G + R0 + i + u] === OPEN) {
      from = (j + v) * R + i + u;
      break;
    }
    work(from % R, Math.floor(from / R));
    for (let v = 0; v < 2; v++) for (let u = 0; u < 2; u++) {
      const to = (j + v) * R + i + u;
      if (to !== from) a.copyWithin(to * n, from * n, (from + 1) * n);
    }
  }
}
const FOUR = [[0, 0], [1, 1], [1, 0], [0, 1]] as const;

/** the two colours of the street lamps (`lamps.ts`), linear */
const WARM = [1, 0.694, 0.423], COOL = [0.922, 0.896, 1];
/** open to the air at a height over the sea, not inside a house */
const free = (o: number, y: number) => y > roof[o];

/** a rectangle's light in the cells before it */
function shine(x: number, y: number, z: number, nx: number, nz: number, w: number, area: number, r: number, g: number, b: number, reach: number, range: number) {
  const i0 = Math.max(R0, Math.floor((x - reach) / STEP)), i1 = Math.min(R0 + R - 1, Math.floor((x + reach) / STEP)), j0 = Math.max(R0, Math.floor((z - reach) / STEP)), j1 = Math.min(R0 + R - 1, Math.floor((z + reach) / STEP));
  const ends = w > 1.2 ? 2 : 1, tx = -nz * w * 0.55, tz = nx * w * 0.55;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const o = j * G + i, px = (i + 0.5) * STEP, pz = (j + 0.5) * STEP, dx = px - x, dz = pz - z, front = dx * nx + dz * nz, flat = dx * dx + dz * dz;
    if (front < 0.25 || flat > reach * reach || !free(o, floor[o] + HEIGHTS[LEVELS - 1])) continue;
    let ha = OPEN, hb = OPEN;
    if (flat > 9) {
      if (ends === 2) (ha = hides(x + tx, y, z + tz, px, pz, 1.7)), (hb = hides(x - tx, y, z - tz, px, pz, 1.7));
      else ha = hb = hides(x, y, z, px, pz, 1.7);
    }
    for (let k = 0; k < LEVELS; k++) {
      const h = floor[o] + HEIGHTS[k];
      if (!free(o, h)) continue;
      const vis = (h > ha ? 0.5 : 0) + (h > hb ? 0.5 : 0);
      if (!vis || (deck[o] > OPEN && (h > deck[o]) !== (y > deck[o]))) continue;
      const dy = h - y, d2 = flat + dy * dy, d = Math.sqrt(d2), a = (area * front) / d, solid = a / (d2 + a / (2 * Math.PI)), s = (vis * solid) / (4 * Math.PI);
      const ux = -dx / d, uy = -dy / d, uz = -dz / d, q = ((j - R0) * R + i - R0) * LEVELS * N + k * N, on = Math.max(0, ux * beside[2 * o] + uz * beside[2 * o + 1]);
      // (the lowest cells speak for the ground under them: a front a man high reaches it a quarter better than it does 0.3 m over it)
      const land = k ? uy : (y - floor[o]) / Math.sqrt(flat + (y - floor[o]) ** 2);
      add(direct, q, r * s, g * s, b * s, ux, uy, uz, on, land);
      if (i >= CELLS && i < 2 * CELLS && j >= CELLS && j < 2 * CELLS) {
        const far = s * (1 - nearShare(d2, range));
        if (far > 0) add(outer, ((j - CELLS) * CELLS + i - CELLS) * LEVELS * N + k * N, r * far, g * far, b * far, ux, uy, uz, on, land);
      }
    }
  }
}
/** where it hangs the wall sends little back: a shop's glass and a sign's face let the light in */
function cover(x: number, y: number, z: number, nx: number, nz: number, w: number, h: number) {
  const n = Math.max(1, Math.round(2 * w));
  for (let e = 0; e < n; e++) {
    const u = ((e + 0.5) / n) * 2 * w - w, i = Math.floor((x - nx * 1.2 - nz * u) / STEP), j = Math.floor((z - nz * 1.2 + nx * u) / STEP), o = j * G + i;
    if (i < 1 || j < 1 || i >= G - 1 || j >= G - 1 || roof[o] === OPEN) continue;
    const under = y - floor[o];
    for (let k = 0; k < LEVELS; k++) {
      const a = k ? (HEIGHTS[k - 1] + HEIGHTS[k]) / 2 : 0, b = k < LEVELS - 1 ? (HEIGHTS[k] + HEIGHTS[k + 1]) / 2 : 60;
      glazed[o * LEVELS + k] += ((2 * w) / n / STEP) * Math.max(0, (Math.min(b, under + h) - Math.max(a, under - h)) / (b - a));
    }
  }
}
/** `on`: the cosine it falls on the wall beside the place with */
function add(a: Float32Array, q: number, r: number, g: number, b: number, x: number, y: number, z: number, on: number, land = y) {
  (a[q] += r), (a[q + 1] += g), (a[q + 2] += b);
  (a[q + 3] += r * x), (a[q + 4] += g * x), (a[q + 5] += b * x);
  (a[q + 6] += r * y), (a[q + 7] += g * y), (a[q + 8] += b * y);
  (a[q + 9] += r * z), (a[q + 10] += g * z), (a[q + 11] += b * z);
  if (land > 0) (a[q + LANDS] += r * land), (a[q + LANDS + 1] += g * land), (a[q + LANDS + 2] += b * land);
  (a[q + WALL] += r * on), (a[q + WALL + 1] += g * on), (a[q + WALL + 2] += b * on);
}
/** a street lamp's light, for what it sends back only */
/** m: so far a lamp's own light is followed here, and so far from the middle tile one still counts */
const HANGS = 26, OUT = RING * STEP + HANGS;
function hang(x: number, y: number, z: number, power: number, colour: readonly number[]) {
  const reach = HANGS, i0 = Math.max(R0, Math.floor((x - reach) / STEP)), i1 = Math.min(R0 + R - 1, Math.floor((x + reach) / STEP)), j0 = Math.max(R0, Math.floor((z - reach) / STEP)), j1 = Math.min(R0 + R - 1, Math.floor((z + reach) / STEP));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const o = j * G + i, px = (i + 0.5) * STEP, pz = (j + 0.5) * STEP, dx = px - x, dz = pz - z, flat = Math.hypot(dx, dz);
    if (flat > reach || !free(o, floor[o] + HEIGHTS[LEVELS - 1])) continue;
    const over = flat > 3 ? hides(x, y, z, px, pz, 1.5) : OPEN;
    for (let k = 0; k < LEVELS; k++) {
      const h = floor[o] + HEIGHTS[k], dy = y - h;
      if (dy < 0.6 || !free(o, h) || h < over || (deck[o] > OPEN && (h > deck[o]) !== (y > deck[o]))) continue;
      const d = Math.hypot(flat, dy), s = (power * lampOnFace(flat, dy)) / (4 * Math.PI);
      add(direct, ((j - R0) * R + i - R0) * LEVELS * N + k * N, colour[0] * s, colour[1] * s, colour[2] * s, -dx / d, dy / d, -dz / d, Math.max(0, -dx * beside[2 * o] - dz * beside[2 * o + 1]) / d);
    }
  }
}
/** what a lamp gives a face turned to it, `d` m from its foot, `high` m under it (`lampOnGround` as the lamp's light itself) */
export const lampOnFace = (d: number, high: number) => (lampOnGround(d, high) * Math.hypot(d, high)) / Math.max(0.5, high);

/** the sky a cell sees at each height */
function overhead(i: number, j: number) {
  const o = (R0 + j) * G + R0 + i, at = (j * R + i) * LEVELS * N, x = (R0 + i + 0.5) * STEP, z = (R0 + j + 0.5) * STEP, f = floor[o], nx = beside[2 * o], nz = beside[2 * o + 1];
  above.fill(0, at, at + LEVELS * N);
  if (!free(o, f + HEIGHTS[LEVELS - 1])) return;
  const lid = deck[o];
  for (let a = 0; a < AZ; a++) {
    const [ax, az] = WAYS[a], on = Math.max(0, ax * nx + az * nz);
    // (under a deck: how far off its edge is)
    let edge = 0;
    for (let k = 0; k < LEVELS; k++) tan[k] = 0;
    for (let l = 0; l < FAR; l++) {
      const d = LOOKS[l], c = Math.floor((z + az * d) / STEP) * G + Math.floor((x + ax * d) / STEP), t = Math.max(roof[c], floor[c]);
      if (!edge && deck[c] === OPEN) edge = d;
      for (let k = 0; k < LEVELS; k++) {
        const s = (t - f - HEIGHTS[k]) / MEETS[l];
        if (s > tan[k]) tan[k] = s;
      }
    }
    for (let k = 0; k < LEVELS; k++) {
      const h = f + HEIGHTS[k];
      if (!free(o, h)) continue;
      sky(a, tan[k], at + N * k, 1, on);
      // (under a deck the sky comes in below its edge only)
      if (lid > h) sky(a, Math.max(tan[k], (lid - h) / (edge || 150)), at + N * k, -1, on);
    }
  }
  const more = nightly?.(x, z) ?? 1;
  if (more !== 1) for (let k = 0; k < LEVELS; k++) for (let e = 0; e < N; e++) if (e !== 12) above[at + N * k + e] *= more;
}
/** how much of the night sky's light a place gets (by day: as it is) */
let nightly: ((x: number, z: number) => number) | null = null;
const tan = new Float32Array(LEVELS);
/** the sky over a horizon of the slope `rise` one way, into `above`; `on`: the cosine between that way and the one the wall beside it looks */
function sky(a: number, rise: number, p: number, sign: number, on: number) {
  const v = (rise / Math.sqrt(1 + rise * rise)) * STEPS_UP, s = Math.min(STEPS_UP - 1, Math.floor(v)), w = v - s, q = (a * (STEPS_UP + 1) + s) * 13;
  for (let e = 0; e < 13; e++) above[p + e] += sign * (domes[q + e] * (1 - w) + domes[q + 13 + e] * w);
  if (!on) return;
  const [x, z] = WAYS[a], lies = Math.abs(x) > Math.abs(z) ? 3 : 9, by = (sign * on) / (lies === 3 ? x : z);
  for (let c = 0; c < 3; c++) above[p + WALL + c] += by * (domes[q + lies + c] * (1 - w) + domes[q + 13 + lies + c] * w);
}

/** what everything sends out, from the light it gets: the walls per level, the ground, the roofs */
function leave(ask: TransportAsk, again: boolean) {
  const [kx, ky, kz] = ask.key, [sr, sg, sb] = ask.sun, sun = ask.sun.map((v) => v / Math.PI), lit = sr + sg + sb > 0 && ky > 0, rooms = ask.burn.rooms * ROOMS;
  const light = [0, 0, 0];
  /** the light (÷ π) on a wall at a cell's level: what lands on it, where it is the one beside the cell; else mean + 2 × what leans its way */
  const on = (c: number, k: number, x: number, z: number, o: number) => {
    const q = (c * LEVELS + k) * N, known = x * beside[2 * o] + z * beside[2 * o + 1] > 0.9;
    for (let e = 0; e < 3; e++) {
      if (known) {
        light[e] = 4 * (direct[q + WALL + e] + above[q + WALL + e] + (again ? back[q + WALL + e] : 0));
        continue;
      }
      const m = direct[q + e] + above[q + e] + (again ? back[q + e] : 0), v = m + 2 * (x * (direct[q + 3 + e] + above[q + 3 + e] + (again ? back[q + 3 + e] : 0)) + z * (direct[q + 9 + e] + above[q + 9 + e] + (again ? back[q + 9 + e] : 0)));
      light[e] = Math.max(0.1 * m, v);
    }
  };
  /** … on its ground */
  const under = (c: number) => {
    const q = c * LEVELS * N;
    for (let e = 0; e < 3; e++) light[e] = 4 * (above[q + 6 + e] + direct[q + LANDS + e] + (again ? back[q + LANDS + e] : 0));
  };
  const inner = (i: number, j: number) => i >= R0 && j >= R0 && i < R0 + R && j < R0 + R;
  walls.fill(0), lies.fill(0);
  for (let j = 1; j < G - 1; j++) for (let i = 1; i < G - 1; i++) {
    const o = j * G + i, a = pale[o];
    if (roof[o] === OPEN) {
      if (inner(i, j)) under((j - R0) * R + i - R0), (lies[3 * o] = a * light[0]), (lies[3 * o + 1] = a * light[1]), (lies[3 * o + 2] = a * light[2]);
      if (lit && floor[o] + 0.5 > hidden[o]) for (let e = 0; e < 3; e++) lies[3 * o + e] += a * sun[e] * ky;
      continue;
    }
    // (a roof: grey, under the open sky)
    for (let e = 0; e < 3; e++) tops[3 * o + e] = 0.14 * zenith[e] + (lit ? 0.14 * sun[e] * ky : 0);
    const nx = face[2 * o], nz = face[2 * o + 1];
    if (!nx && !nz) continue;
    // the open cell before it
    let c = -1;
    for (const d of [1, 2]) {
      const q = Math.round(j + nz * d) * G + Math.round(i + nx * d);
      if (roof[q] < roof[o] - 1.5) {
        c = q;
        break;
      }
    }
    if (c < 0) continue;
    const ci = c % G, cj = Math.floor(c / G), known = inner(ci, cj), facing = Math.max(0, nx * kx + nz * kz);
    for (let k = 0; k < LEVELS; k++) {
      const h = floor[c] + HEIGHTS[k], p = 3 * (o * LEVELS + k);
      if (h > roof[o]) break;
      if (known) on((cj - R0) * R + ci - R0, k, nx, nz, c);
      else light[0] = light[1] = light[2] = 0;
      const shines = lit && h > hidden[c], room = k > 2 ? rooms * skin[4 * o + 3] : 0, bare = 1 - 0.8 * Math.min(1, glazed[o * LEVELS + k]);
      for (let e = 0; e < 3; e++) walls[p + e] = bare * skin[4 * o + e] * (light[e] + (shines ? facing * sun[e] : 0)) + room * ROOM[e];
    }
  }
}
const ROOM = [1, 0.86, 0.68];

/** what walls, ground and roofs send to a cell, at each height */
function gather(i: number, j: number, to: Float32Array, at: number) {
  const o = (R0 + j) * G + R0 + i, x = (R0 + i + 0.5) * STEP, z = (R0 + j + 0.5) * STEP, f = floor[o], lid = deck[o], nx = beside[2 * o], nz = beside[2 * o + 1];
  to.fill(0, at, at + LEVELS * N);
  if (!free(o, f + HEIGHTS[LEVELS - 1])) return;
  let first = 0;
  while (!free(o, f + HEIGHTS[first])) first++;
  for (let a = 0; a < AZ; a++) {
    const [ax, az] = WAYS[a], on = Math.max(0, ax * nx + az * nz);
    for (let l = 0; l < FAR; l++) (cells[l] = Math.floor((z + az * LOOKS[l]) / STEP) * G + Math.floor((x + ax * LOOKS[l]) / STEP)), (high[l] = Math.max(roof[cells[l]], floor[cells[l]]));
    // (what stands highest from there on: over that a way up is open)
    crest[FAR - 1] = high[FAR - 1];
    for (let l = FAR - 2; l >= 0; l--) crest[l] = Math.max(high[l], crest[l + 1]);
    for (let k = first; k < LEVELS; k++) {
      const y = f + HEIGHTS[k];
      // (the mean, what leans along the way, what leans up: r, g, b each)
      let mr = 0, mg = 0, mb = 0, fr = 0, fg = 0, fb = 0, ur = 0, ug = 0, ub = 0, dr = 0, dg = 0, db = 0;
      for (let e = 0; e < 6; e++) {
        const s = SIN[e], c = COS[e], rise = TAN[e];
        let w = SHARE[e], r = 0, g = 0, b = 0, seen = false;
        // (a deck over it is lit by the ground under it: as pale as the ground there)
        if (rise > 0 && lid > y && lid < y + 60) {
          const d = (lid - y) / rise;
          if (d < 40) {
            let l = 0;
            while (l < FAR && LOOKS[l] < d && y + LOOKS[l] * rise > high[l]) l++;
            if (l >= FAR || LOOKS[l] >= d) {
              const p = 3 * cells[Math.min(FAR - 1, l)];
              (r = 0.9 * lies[p]), (g = 0.9 * lies[p + 1]), (b = 0.9 * lies[p + 2]), (seen = true);
            }
          }
        }
        if (!seen) for (let l = 0; l < FAR; l++) {
          const h = y + MEETS[l] * rise;
          if (h >= high[l]) {
            if (rise > 0 && h >= crest[l]) break;
            continue;
          }
          const t = cells[l];
          if (roof[t] > OPEN && h > floor[t] - 1) {
            if (l > 0 && y + LOOKS[l - 1] * rise > roof[t]) (r = tops[3 * t]), (g = tops[3 * t + 1]), (b = tops[3 * t + 2]);
            else {
              const p = 3 * (t * LEVELS + Math.round(levelOf(h - floor[t])));
              (r = walls[p]), (g = walls[p + 1]), (b = walls[p + 2]);
            }
          } else {
            // where it comes down
            const d = rise < 0 ? Math.min(LOOKS[l], (y - floor[t]) / -rise) : LOOKS[l], p = 3 * (Math.floor((z + az * d) / STEP) * G + Math.floor((x + ax * d) / STEP));
            (r = lies[p]), (g = lies[p + 1]), (b = lies[p + 2]);
          }
          break;
        }
        (r *= w), (g *= w), (b *= w);
        (mr += r), (mg += g), (mb += b), (ur += r * s), (ug += g * s), (ub += b * s), s > 0 && ((dr += r * s), (dg += g * s), (db += b * s)), (w = c), (fr += r * w), (fg += g * w), (fb += b * w);
      }
      const q = at + N * k;
      (to[q] += mr), (to[q + 1] += mg), (to[q + 2] += mb);
      (to[q + 3] += fr * ax), (to[q + 4] += fg * ax), (to[q + 5] += fb * ax);
      (to[q + 6] += ur), (to[q + 7] += ug), (to[q + 8] += ub);
      (to[q + 9] += fr * az), (to[q + 10] += fg * az), (to[q + 11] += fb * az);
      (to[q + LANDS] += dr), (to[q + LANDS + 1] += dg), (to[q + LANDS + 2] += db);
      if (on) (to[q + WALL] += fr * on), (to[q + WALL + 1] += fg * on), (to[q + WALL + 2] += fb * on);
    }
  }
}
const cells = new Int32Array(FAR), high = new Float32Array(FAR), crest = new Float32Array(FAR);

const sum = new Float32Array(CELLS * CELLS * N), open = new Uint8Array(CELLS * CELLS), next = new Uint8Array(CELLS * CELLS);
/** how far the light must lean one way (`flat`: the square of what leans across it) for the shader's sum to give a face turned that way `wanted` */
function leaning(m: number, flat: number, wanted: number): number {
  let a = -0.95 * m, b = 0.95 * m;
  for (let e = 0; e < 6; e++) {
    const y = (a + b) / 2, l = Math.sqrt(flat + y * y) + 1e-9, r = Math.min(0.98, l / m), p = 1 + 2 * r, least = (1 - r) / (1 + r);
    if (m * (least + (1 - least) * (p + 1) * (0.5 + (0.5 * y) / l) ** p) > wanted) b = y;
    else a = y;
  }
  return (a + b) / 2;
}
/**
 * A mean and a side say too little of light that comes in flat from all round, as it does in a street of lit shops, or as
 * a strip of sky over the houses: the sum the shader makes of them gave the ground a third too much, and a wall more of the
 * sky's blue than reaches it. So what leans up is set to what makes that sum right for level ground, and what leans to or
 * from the wall beside the cell to what makes it right for that wall, for each colour.
 */
function settle(q: number, nx: number, nz: number) {
  for (let c = q; c < q + 3; c++) {
    const m = sum[c];
    if (!(m > 1e-7)) continue;
    const x = sum[c + 3], z = sum[c + 9];
    if (!nx && !nz) {
      sum[c + 6] = leaning(m, x * x + z * z, 4 * sum[c + LANDS]);
      continue;
    }
    let to = x * nx + z * nz, up = 0;
    const by = z * nx - x * nz;
    for (let e = 0; e < 2; e++) (up = leaning(m, to * to + by * by, 4 * sum[c + LANDS])), (to = leaning(m, up * up + by * by, 4 * sum[c + WALL]));
    (sum[c + 3] = to * nx - by * nz), (sum[c + 6] = up), (sum[c + 9] = to * nz + by * nx);
  }
}
/** all of it together, level by level; what lies in a house takes the light of the street beside it (the shader blends eight places) */
function whole(out: Uint32Array) {
  // (what comes back, blended with that of the open cells round it: 96 ways out are not many)
  for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
    const o = (CELLS + j) * G + CELLS + i, f = floor[o];
    for (let k = 0; k < LEVELS; k++) {
      const to = ((j * CELLS + i) * LEVELS + k) * N, y = f + HEIGHTS[k];
      let n = 0;
      for (let e = 0; e < N; e++) calm[to + e] = 0;
      if (y <= roof[o]) continue;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        if (y <= roof[o + b * G + a]) continue;
        const w = (a ? 1 : 2) * (b ? 1 : 2), from = (((RING + j + b) * R + RING + i + a) * LEVELS + k) * N;
        n += w;
        for (let e = 0; e < N; e++) calm[to + e] += w * last[from + e];
      }
      for (let e = 0; e < N; e++) calm[to + e] /= n;
    }
  }
  for (let k = 0; k < LEVELS; k++) {
    for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
      const c = j * CELLS + i, o = (CELLS + j) * G + CELLS + i, r = (((RING + j) * R + RING + i) * LEVELS + k) * N, q = (c * LEVELS + k) * N, at = N * c;
      open[c] = free(o, floor[o] + HEIGHTS[k]) ? 1 : 0;
      for (let e = 0; e < N; e++) sum[at + e] = open[c] ? outer[q + e] + above[r + e] + calm[q + e] : 0;
      if (!open[c]) continue;
      for (let e = 0; e < 3; e++) sum[at + LANDS + e] += above[r + 6 + e];
      settle(at, beside[2 * o], beside[2 * o + 1]);
    }
    for (let round = 0; round < 3; round++) {
      next.set(open);
      for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
        const c = j * CELLS + i;
        if (open[c]) continue;
        let n = 0;
        for (let b = Math.max(0, j - 1); b <= Math.min(CELLS - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(CELLS - 1, i + 1); a++) {
          const f = b * CELLS + a;
          if (!open[f]) continue;
          const w = a === i || b === j ? 2 : 1;
          n += w;
          for (let e = 0; e < LANDS; e++) sum[N * c + e] += w * sum[N * f + e];
        }
        if (!n) continue;
        for (let e = 0; e < LANDS; e++) sum[N * c + e] /= n;
        next[c] = 1;
      }
      open.set(next);
    }
    for (let c = 0; c < CELLS * CELLS; c++) packLight(out, (k * CELLS * CELLS + c) * 4, sum, N * c, sum[N * c + 12]);
  }
}

/** numbers of `near` */
const NEAR = 12, CORNERS = CELLS + 1;
const sees = new Uint8Array(CORNERS * CORNERS);
/** the rectangles that light a cell by themselves, and how much of each its corners see */
function list(near: number[], out: TileTransport) {
  // (the strongest first, those of the tile itself before others: where a list or the table is full the weak ones are left out)
  let order = Array.from({ length: near.length / NEAR }, (_, i) => i * NEAR).sort((a, b) => near[b + 10] - near[a + 10]);
  if (order.length > RECTS) order = order.slice(0, RECTS);
  const table = (out.rects = new Uint32Array(order.length * RECT_WORDS)), count = new Uint8Array(CELLS * CELLS);
  for (const [n, q] of order.entries()) {
    const x = near[q], y = near[q + 1], z = near[q + 2], nx = near[q + 3], nz = near[q + 4], w = near[q + 5], h = near[q + 6], range = near[q + 10], o = n * RECT_WORDS;
    packRect(table, o, [x - TILE, y, z - TILE, nx, nz, w, h, near[q + 7], near[q + 8], near[q + 9], range]);
    const i0 = Math.max(0, Math.floor((x - range) / STEP) - CELLS), i1 = Math.min(CELLS - 1, Math.floor((x + range) / STEP) - CELLS), j0 = Math.max(0, Math.floor((z - range) / STEP) - CELLS), j1 = Math.min(CELLS - 1, Math.floor((z + range) / STEP) - CELLS);
    if (i1 < i0 || j1 < j0) continue;
    const tx = -nz * w * 0.7, tz = nx * w * 0.7;
    for (let j = j0; j <= j1 + 1; j++) for (let i = i0; i <= i1 + 1; i++) {
      const px = (CELLS + i) * STEP, pz = (CELLS + j) * STEP, front = (px - x) * nx + (pz - z) * nz, c = (CELLS + j) * G + CELLS + i, up = Math.max(Math.min(floor[c], floor[c - 1]), Math.min(floor[c - G], floor[c - G - 1])) + 1.6;
      let v = 0;
      // (a corner behind it, or between houses, says nothing: as its neighbours below)
      if (front < -1.5) v = 255;
      else if (Math.min(roof[c], roof[c - 1], roof[c - G], roof[c - G - 1]) > up) v = 255;
      else for (const [a, share] of [[0, 5], [-1, 5], [1, 5]]) {
        const l = Math.hypot(px - x, pz - z);
        if (l < 4.5 || hides(x + tx * a, y, z + tz * a, px, pz, 2.2) < up) v += share;
      }
      sees[j * CORNERS + i] = v;
    }
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const c = j * CELLS + i, dx = Math.max(0, Math.abs((CELLS + i + 0.5) * STEP - x) - 1), dz = Math.max(0, Math.abs((CELLS + j + 0.5) * STEP - z) - 1);
      if (dx * dx + dz * dz > range * range || count[c] >= LISTED) continue;
      // (behind it altogether)
      if (((CELLS + i + 0.5) * STEP - x) * nx + ((CELLS + j + 0.5) * STEP - z) * nz < -1.5) continue;
      let known = 0, all = 0, word = n + 1;
      for (let e = 0; e < 4; e++) {
        const v = sees[(j + (e >> 1)) * CORNERS + i + (e & 1)];
        if (v !== 255) known++, (all += v);
      }
      if (!all) continue;
      for (let e = 0; e < 4; e++) {
        const v = sees[(j + (e >> 1)) * CORNERS + i + (e & 1)];
        word |= (v === 255 ? Math.round(all / known) : v) << (16 + 4 * e);
      }
      const k = count[c]++;
      // (the cell's four texels: two beside each other, two under them)
      out.lists[4 * ((2 * j + (k >> 3)) * 2 * CELLS + 2 * i + ((k >> 2) & 1)) + (k & 3)] = word >>> 0;
    }
  }
}
