import * as THREE from 'three';
import { SHADE_SIZE, type LightAtlas } from './lightAtlas';

export { SHADE_SIZE };

/**
 * The shadows that the shadow map cannot hold: the sun's / moon's shade far from the camera, and the shade of the
 * land itself anywhere.
 *
 * The shadow map is a square of some hundred metres around the camera; beyond it everything stood in full light, and
 * the land never threw a shadow at all (a ridge between the road and a sun 9° up left the road sunlit). Nothing that
 * matters at that distance moves, so the shade is worked out once per course and light: for every cell of a grid over
 * the course, **how high the shadow reaches there** (the height below which a point does not see the light). One
 * number answers for the ground, a wall, a tree top or a car at that place, and between cells it changes evenly, so
 * the edge of a shadow is as soft as a cell is wide. Per cell:
 *  - `land`: how high the terrain's shadow reaches. Used everywhere, next to the shadow map too (the map has no
 *    terrain in it);
 *  - `all`: the same with the rock sheds' roofs on the land;
 *  - `canopy`: how much light the trees leave on the ground there (0 … 1). Not a height: a crown is no slab, and a
 *    row of trees as solid blocks put the whole road behind it in the dark where the shadow map, next to it, drew
 *    stripes of light and shade. What is kept is the share of light, so that the far road is as bright as the near
 *    one is on the whole.
 * `all` and `canopy` are used where the shadow map ends, faded in at its edge (`render/keyShadow.ts` reads them).
 *
 * Worked out by one sweep from the light's side: the shadow's height at a cell is what the cell before it towards
 * the light holds (its own top, or the shadow already over it), lowered by the light's slope over that step.
 */

// (`SHADE_SIZE` cells along each side: the grid is stretched over the course's near terrain, so a cell is 2–8 m)

/** a tree: a crown of radius `r` (m, as wide as it is on the whole, not at its widest) with its top at `top` */
export interface ShadeCaster {
  x: number;
  z: number;
  r: number;
  top: number;
}

/** the land as the bake needs it (`TerrainData` fits) */
export interface ShadeLand {
  near: { x0: number; z0: number; cell: number; nx: number; nz: number };
  heightAt(x: number, z: number): number;
}

export interface ShadeField {
  /**
   * SHADE_SIZE² × 4 bytes: `land` as 16 bits (high byte first) of (height − base) / range, how far `all` is above
   * it in steps of `ROOF_STEP`, `canopy` as a byte
   */
  data: Uint8Array;
  x0: number;
  z0: number;
  /** a cell's size along x and z (m) */
  cx: number;
  cz: number;
  base: number;
  range: number;
  /** the height the light loses over one cell (m): how soft a shadow's edge is */
  soft: number;
}

export interface ShadeScene {
  /** per cell: the land's height, the same with the roofs on it, the share of the cell under crowns and their top */
  land: Float32Array;
  all: Float32Array;
  cover: Float32Array;
  crown: Float32Array;
  x0: number;
  z0: number;
  cx: number;
  cz: number;
  lo: number;
  hi: number;
  heightAt(x: number, z: number): number;
}

/**
 * What shades, as heights per cell: the terrain, with the casters' discs and the roofs (`SceneryResult.covers`:
 * quads of 9 floats) laid on it.
 */
export function shadeScene(land: ShadeLand, casters: readonly ShadeCaster[], covers: ArrayLike<number> = []): ShadeScene {
  const N = SHADE_SIZE, g = land.near;
  const x0 = g.x0, z0 = g.z0, cx = ((g.nx - 1) * g.cell) / N, cz = ((g.nz - 1) * g.cell) / N;
  const H = new Float32Array(N * N);
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < N; j++) {
    const z = z0 + (j + 0.5) * cz;
    for (let i = 0; i < N; i++) {
      const h = land.heightAt(x0 + (i + 0.5) * cx, z);
      H[j * N + i] = h;
      if (h < lo) lo = h;
      if (h > hi) hi = h;
    }
  }
  const all = H.slice();
  const raise = (i: number, j: number, top: number) => {
    if (i < 0 || j < 0 || i >= N || j >= N) return;
    const o = j * N + i;
    if (top > all[o]) all[o] = top;
  };
  const cover = new Float32Array(N * N), crown = new Float32Array(N * N).fill(-Infinity);
  for (const c of casters) {
    // the crown's share of every cell it reaches into (its square's overlap, as a disc's: × π / 4)
    const i0 = Math.max(0, Math.floor((c.x - c.r - x0) / cx)), i1 = Math.min(N - 1, Math.floor((c.x + c.r - x0) / cx));
    const j0 = Math.max(0, Math.floor((c.z - c.r - z0) / cz)), j1 = Math.min(N - 1, Math.floor((c.z + c.r - z0) / cz));
    for (let j = j0; j <= j1; j++) {
      const oz = Math.min(c.z + c.r, z0 + (j + 1) * cz) - Math.max(c.z - c.r, z0 + j * cz);
      for (let i = i0; i <= i1; i++) {
        const ox = Math.min(c.x + c.r, x0 + (i + 1) * cx) - Math.max(c.x - c.r, x0 + i * cx);
        const o = j * N + i;
        cover[o] = Math.min(1, cover[o] + (ox * oz * Math.PI) / 4 / (cx * cz));
        crown[o] = Math.max(crown[o], c.top);
      }
    }
  }
  for (let q = 0; q + 8 < covers.length; q += 9) {
    // a roof's quad (a, b, c, d in order): the cells whose centre is inside it
    const xs = [covers[q], covers[q + 2], covers[q + 4], covers[q + 6]], zs = [covers[q + 1], covers[q + 3], covers[q + 5], covers[q + 7]];
    const top = covers[q + 8];
    const i0 = Math.floor((Math.min(...xs) - x0) / cx), i1 = Math.ceil((Math.max(...xs) - x0) / cx);
    const j0 = Math.floor((Math.min(...zs) - z0) / cz), j1 = Math.ceil((Math.max(...zs) - z0) / cz);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = x0 + (i + 0.5) * cx, z = z0 + (j + 0.5) * cz;
        let pos = 0, neg = 0;
        for (let k = 0; k < 4; k++) {
          const n = (k + 1) % 4;
          // (half a cell of slack: a roof narrower than a cell still covers the cells along it)
          const cross = (xs[n] - xs[k]) * (z - zs[k]) - (zs[n] - zs[k]) * (x - xs[k]);
          const slack = 0.5 * Math.hypot((xs[n] - xs[k]) * cz, (zs[n] - zs[k]) * cx);
          if (cross > slack) pos++;
          else if (cross < -slack) neg++;
        }
        if (!(pos && neg)) raise(i, j, top);
      }
    if (top > hi) hi = top;
  }
  return { land: H, all, cover, crown, x0, z0, cx, cz, lo, hi, heightAt: land.heightAt };
}

/** `all` is kept as its height above `land`, in steps of this (m): a roof's shadow is never far above the ground's */
const ROOF_STEP = 0.1;
/** how much of the light a cell wholly under crowns takes from a ray through it (the shadow map's hulls have holes too) */
const CROWN_SHADE = 0.7;
/** the share of a tree's height, from the top down, over which its crown widens to its full width */
const CROWN_TIP = 0.6;
/** a crown's shadow is followed this far (m) */
const CROWN_REACH = 170;

// a runs along the dominant axis in grid cells, b across it. Both
// sweeps use the same frame, even when the cells aren't square.
// Keep the hot loops in per-line functions shared by the two lights.
interface ShadeSweep {
  scene: ShadeScene;
  field: ShadeField;
  light: Float32Array;
  landShades: boolean;
  strideA: number;
  strideB: number;
  dir: 1 | -1;
  side: number;
  drop: number;
  alongX: boolean;
  ux: number;
  uz: number;
  slope: number;
}

/**
 * How high the shadow reaches in every cell, and what the trees leave of the light, for light coming from `toLight`
 * (unit vector towards the sun / moon). `landShades: false`: the land itself throws no shadow,
 * only the roofs and the trees do.
 */
export function bakeShade(scene: ShadeScene, toLight: { x: number; y: number; z: number }, landShades = true): ShadeField {
  const N = SHADE_SIZE;
  const { x0, z0, cx, cz, lo, hi } = scene;
  const flat = Math.hypot(toLight.x, toLight.z);
  const base = lo - 80, range = hi + 20 - base;
  const data = new Uint8Array(N * N * 4);
  const field: ShadeField = { data, x0, z0, cx, cz, base, range, soft: 1 };
  // (a light straight overhead shades nothing beside what is under it: everything stays lit)
  if (flat < 1e-3 || toLight.y <= 0) {
    for (let o = 3; o < data.length; o += 4) data[o] = 255;
    return field;
  }
  const ux = toLight.x / flat, uz = toLight.z / flat, slope = toLight.y / flat;
  // one cell at a time along the axis the light's direction runs along most, in cells
  const alongX = Math.abs(ux / cx) >= Math.abs(uz / cz);
  const lead = alongX ? ux / cx : uz / cz;
  const side = (alongX ? uz / cz : ux / cx) / Math.abs(lead);
  const dir = lead > 0 ? 1 : -1;
  const step = alongX ? cx / Math.abs(ux) : cz / Math.abs(uz);
  const drop = step * slope;
  field.soft = Math.min(drop, 6);
  const strideA = alongX ? 1 : N, strideB = alongX ? N : 1;

  // The four output bytes per cell can hold its Float32 transmission
  // until packing. Finish all crown rays before overwriting any of them.
  const light = new Float32Array(data.buffer).fill(1);
  const sweep: ShadeSweep = { scene, field, light, landShades, strideA, strideB, dir, side, drop, alongX, ux, uz, slope };
  const reach = Math.min(N, Math.ceil(CROWN_REACH / step));
  const minima = new Float32Array(N * BLOCKS).fill(Infinity);
  for (let a = 0; a < N; a++) castCrowns(sweep, a, minima, reach);

  // Only the preceding line can cast onto the next one. sT holds the
  // land and sA includes the roofs. With land shadows and no raised
  // roofs these two sets of heights would be identical.
  const sT = new Float32Array(2 * N);
  const sA = (!landShades || hasRoofs(scene)) ? new Float32Array(2 * N) : null;
  for (let n = 0; n < N; n++) sweepLine(sweep, n, sT, sA);
  return field;
}

// Callers can edit the heights between bakes.
function hasRoofs({ land, all }: ShadeScene) {
  for (let i = 0; i < land.length; i++) if (all[i] !== land[i]) return true;
  return false;
}

// Beyond the grid, walk towards the light to find the skyline of the far land.
function skyline(sweep: ShadeSweep, a: number, b: number) {
  const { scene, alongX, ux, uz, slope } = sweep;
  const { x0, z0, cx, cz } = scene;
  const x = x0 + ((alongX ? a : b) + 0.5) * cx;
  const z = z0 + ((alongX ? b : a) + 0.5) * cz;
  let top = -Infinity;
  for (let t = 0, d = Math.max(cx, cz); t < 5000; t += d, d *= 1.06) {
    top = Math.max(top, scene.heightAt(x + ux * t, z + uz * t) - t * slope);
  }
  return top;
}

function sweepLine(sweep: ShadeSweep, n: number, sT: Float32Array, sA: Float32Array | null) {
  const N = SHADE_SIZE, NONE = -1e9;
  const { strideA, strideB, dir, side, drop, light, landShades } = sweep;
  const { land, all } = sweep.scene;
  const { data, base, range } = sweep.field;
  const k = 65535 / range;
  const a = dir > 0 ? N - 1 - n : n, ap = a + dir;
  const current = (n & 1) * N, previous = N - current;
  for (let b = 0; b < N; b++) {
    const bp = b + side;
    let oT: number, oA = 0;
    if (ap < 0 || ap >= N || bp < 0 || bp > N - 1) oT = oA = landShades ? skyline(sweep, ap, bp) : NONE;
    else {
      const b0 = Math.floor(bp), f = bp - b0, b1 = Math.min(N - 1, b0 + 1);
      const p = previous + b0, q = previous + b1;
      oT = sT[p] * (1 - f) + sT[q] * f;
      if (sA) oA = sA[p] * (1 - f) + sA[q] * f;
    }
    const o = a * strideA + b * strideB;
    // Round at the same point as the original whole-grid Float32 stores, before packing.
    let ground = Math.fround(oT - drop), roof = ground;
    sT[current + b] = Math.max(landShades ? land[o] : NONE, ground);
    if (sA) {
      roof = Math.fround(oA - drop);
      sA[current + b] = Math.max(landShades || all[o] > land[o] ? all[o] : NONE, roof);
      if (!landShades) {
        // Level light on the ground, without casting into the next row.
        ground = Math.fround(land[o] - drop);
        roof = Math.max(roof, ground);
      }
    }
    const t = Math.min(65535, Math.max(0, Math.round((ground - base) * k)));
    // Read the float before the first write to its four bytes.
    data[o * 4 + 3] = Math.round(light[o] * 255);
    data[o * 4] = t >> 8;
    data[o * 4 + 1] = t & 255;
    data[o * 4 + 2] = Math.min(255, Math.max(0, Math.ceil((roof - ground) / ROOF_STEP)));
  }
}

const BLOCK = 16, BLOCKS = Math.ceil(SHADE_SIZE / BLOCK);

// Cache the lowest terrain height for each block that rays can reach.
function lowest(sweep: ShadeSweep, minima: Float32Array, a: number, i: number) {
  if (i < 0 || i >= BLOCKS) return Infinity;
  const index = a * BLOCKS + i;
  let h = minima[index];
  if (h === Infinity) {
    const { strideA, strideB, scene } = sweep;
    const base = a * strideA + i * BLOCK * strideB;
    const count = Math.min(BLOCK, SHADE_SIZE - i * BLOCK);
    for (let j = 0; j < count; j++) h = Math.min(h, scene.land[base + j * strideB]);
    minima[index] = h;
  }
  return h;
}

/** A ray may dip below a ridge and reappear. Work back from the far end,
 * ruling out a group of rays only where even its highest crown cannot
 * shade the lowest ground. Keep source order in either direction because
 * every multiplication rounds to Float32. */
function castCrowns(sweep: ShadeSweep, a: number, minima: Float32Array, reach: number) {
  const N = SHADE_SIZE;
  const { strideA, strideB, dir, side, drop } = sweep;
  const { cover, crown } = sweep.scene;
  const end = Math.min(reach, dir > 0 ? a : N - a - 1);
  let groupEnd = 0, last = end;
  for (let b = 0; b < N; b++) {
    const src = a * strideA + b * strideB;
    if (!(cover[src] > 0)) continue;
    if (b >= groupEnd) {
      groupEnd = Math.min(N, b + BLOCK);
      let high = crown[src];
      for (let j = b + 1; j < groupEnd; j++) high = Math.max(high, crown[a * strideA + j * strideB]);
      // All rays shift by the same amount. Interpolating a group one block
      // wide touches at most one extra sample, hence at most two blocks.
      for (last = end; last > 0; last--) {
        const ra = a - dir * last, i = Math.floor((b - side * last) / BLOCK);
        const low = Math.min(lowest(sweep, minima, ra, i), lowest(sweep, minima, ra, i + 1));
        if (low + last * drop < high) break;
      }
    }
    castRay(sweep, a, b, src, last);
  }
}

const thin = (top: number, h: number, taper: number) => Math.min(1, (top - h) * taper) ** 2;

function castRay(sweep: ShadeSweep, a: number, b: number, src: number, last: number) {
  const N = SHADE_SIZE;
  const { strideA, strideB, dir, side, drop, light } = sweep;
  const { cover, crown, lo, land } = sweep.scene;
  const dim = CROWN_SHADE * cover[src], top = crown[src];
  // A crown narrows to its tip. Under a low sun the road behind a tree
  // can be shaded by the tip alone, so rays through it lose less light.
  const taper = 1 / (CROWN_TIP * Math.max(1, top - land[src]));
  for (let n = 0; n <= last; n++) {
    const ra = a - dir * n, rb = b - side * n, dy = n * drop;
    if (rb < 0 || rb > N - 1 || top - dy < lo) break;
    const b0 = Math.floor(rb), f = rb - b0;
    const p = ra * strideA + b0 * strideB, h = land[p] + dy;
    if (h < top) light[p] *= 1 - dim * thin(top, h, taper) * (1 - f);
    if (f > 0) {
      const q = p + strideB, h1 = land[q] + dy;
      if (h1 < top) light[q] *= 1 - dim * thin(top, h1, taper) * f;
    }
  }
}

/**
 * The shade at a place as the shader reads it (for tests and probes): how high the land's shadow reaches, how high
 * with the roofs, and the share of the light the trees leave on the ground.
 */
export function shadeAt(f: ShadeField, x: number, z: number): [number, number, number] {
  const N = SHADE_SIZE;
  const u = (x - f.x0) / f.cx - 0.5, v = (z - f.z0) / f.cz - 0.5;
  const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
  const read = (i: number, j: number): [number, number, number] => {
    const o = (Math.min(N - 1, Math.max(0, j)) * N + Math.min(N - 1, Math.max(0, i))) * 4;
    const land = ((f.data[o] * 256 + f.data[o + 1]) / 65535) * f.range + f.base;
    return [land, land + f.data[o + 2] * ROOF_STEP, f.data[o + 3] / 255];
  };
  const a = read(i, j), b = read(i + 1, j), c = read(i, j + 1), d = read(i + 1, j + 1);
  const mix = (k: number) => (a[k] * (1 - fu) + b[k] * fu) * (1 - fv) + (c[k] * (1 - fu) + d[k] * fu) * fv;
  return [mix(0), mix(1), mix(2)];
}

/** how much of the light a point at height `y` gets under a shadow that reaches `top` (the shader's formula) */
export function litUnder(f: ShadeField, top: number, y: number) {
  const t = Math.min(1, Math.max(0, (y - top) / f.soft + 0.25));
  return t * t * (3 - 2 * t);
}

/**
 * The shade of the course that is shown, in the texture the shaders read (`LightAtlas`, its first rows; the light's
 * shader is built once: another course or another light writes other numbers into it).
 */
export class FarShade {
  /** x0, z0, cells per metre along x and z */
  readonly frame = new THREE.Vector4(0, 0, 1, 1);
  /** base, range, 1 / soft; w: 1 while there is a field (0: everything is lit) */
  readonly scale = new THREE.Vector4(0, 1, 1, 0);
  /** metres per step of the roofs' height above the land's shadow, for a byte read as 0 … 1 */
  readonly roofStep = 255 * ROOF_STEP;
  private shown: ShadeField | null = null;

  constructor(readonly atlas: LightAtlas) {}

  /** the free mode's town keeps its own light in these rows (`city/CityLight.ts`): the next course writes them anew */
  leave() {
    this.scale.w = 0;
    this.shown = null;
  }

  show(f: ShadeField | null) {
    this.scale.w = f ? 1 : 0;
    if (!f || f === this.shown) return;
    this.shown = f;
    this.atlas.put(0, SHADE_SIZE, f.data);
    this.frame.set(f.x0, f.z0, 1 / f.cx, 1 / f.cz);
    this.scale.set(f.base, f.range, 1 / f.soft, 1);
  }
}
