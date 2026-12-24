import type * as THREE from 'three';
import { GLOW_CELL, GLOW_MOST, GLOW_SIZE, GROUND_STEP, SHADE_CELL, SHADE_CELLS, SHADE_X, cityLight } from '../render/cityLight';
import { BOUNCE_MOST } from '../render/lampFacts';
import type { LightAtlas } from '../render/lightAtlas';
import type { Near } from './CityStream';
import { TILE } from './format';
import { CELLS, GLOW_STEP, MARGIN, SHADES, WIDE } from './light';

const ROW = 768;
/** √ of a light, by its steps: what a texel holds */
const CODE = Uint8Array.from({ length: Math.round(GLOW_MOST / GLOW_STEP) + 1 }, (_, i) => Math.round(255 * Math.sqrt((i * GLOW_STEP) / GLOW_MOST)));
/** a tile is part of the window while its middle is within this of the eye along both axes (m): never two tiles in one place of the texture */
const IN = 424, OUT = 436;

/**
 * The tiles' light (`light.ts`) put together in the texture the materials read (`render/cityLight.ts`). A tile's shops
 * light a strip of its neighbours too, so the light is summed as whole numbers and taken out again as it went in.
 */
export class CityLight {
  private readonly sum = new Int32Array(GLOW_SIZE * GLOW_SIZE * 3);
  private readonly held = new Map<string, Near>();

  constructor(private readonly atlas: LightAtlas) {
    const d = atlas.data;
    for (let j = 0; j < GLOW_SIZE; j++) for (let i = 0; i < ROW; i++) {
      const o = 4 * (j * ROW + i);
      (d[o] = d[o + 1] = d[o + 2] = 0), (d[o + 3] = 255);
    }
    atlas.texture.needsUpdate = true;
  }

  /** Per frame, and whenever tiles have come or gone. */
  update(eye: THREE.Vector3, near: Iterable<Near>) {
    cityLight.frame.x = eye.x, cityLight.frame.y = eye.z;
    const away = (t: Near) => Math.max(Math.abs(t.x + TILE / 2 - eye.x), Math.abs(t.z + TILE / 2 - eye.z));
    for (const t of this.held.values()) if (away(t) > OUT) this.drop(t);
    for (const t of near) if (!this.held.has(t.key) && away(t) < IN) this.put(t);
  }

  private put(t: Near) {
    this.held.set(t.key, t);
    this.glow(t, 1);
    const l = t.data.light, d = this.atlas.data, x = t.x / GLOW_CELL, z = t.z / GLOW_CELL, M = GLOW_SIZE - 1;
    for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) d[4 * (((z + j) & M) * ROW + ((x + i) & M)) + 3] = l.sky[j * CELLS + i];
    this.send((x - MARGIN) & M, (z - MARGIN) & M, WIDE, GLOW_SIZE, 0);
    this.ground(t);
  }
  drop(t: Near) {
    if (!this.held.delete(t.key)) return;
    this.glow(t, -1);
    this.send((t.x / GLOW_CELL - MARGIN) & (GLOW_SIZE - 1), (t.z / GLOW_CELL - MARGIN) & (GLOW_SIZE - 1), WIDE, GLOW_SIZE, 0);
  }
  /** the ground, the houses' height, the shade and the light off lit walls: again when the light has moved */
  ground(t: Near) {
    if (!this.held.has(t.key)) return;
    const l = t.data.light, d = this.atlas.data, x = t.x / SHADE_CELL, z = t.z / SHADE_CELL, M = SHADE_CELLS - 1;
    for (let j = 0; j < SHADES; j++) for (let i = 0; i < SHADES; i++) {
      const o = 4 * (((z + j) & M) * ROW + SHADE_X + ((x + i) & M)), k = j * SHADES + i;
      (d[o] = l.ground[k]), (d[o + 1] = l.walls[k]), (d[o + 2] = l.shade[k]), (d[o + 3] = l.shade[SHADES * SHADES + k]);
    }
    // (a tile's corner lies on whole eighths of the texture's side: no wrap inside it)
    this.atlas.patch(SHADE_X + (x & M), z & M, SHADES, SHADES);
  }

  /** by day: the light on level ground at a place, as the materials take it. `sun`, `sky`, `walls`: what each gives where it is whole */
  day(x: number, z: number, sun: number, sky: number, walls: number): number {
    const d = this.atlas.data, i = 4 * ((Math.floor(z / GLOW_CELL) & (GLOW_SIZE - 1)) * ROW + (Math.floor(x / GLOW_CELL) & (GLOW_SIZE - 1)));
    const o = 4 * ((Math.floor(z / SHADE_CELL) & (SHADE_CELLS - 1)) * ROW + SHADE_X + (Math.floor(x / SHADE_CELL) & (SHADE_CELLS - 1))), back = d[o + 3] / 255;
    return (d[o + 2] < 1.5 ? sun : 0) + (sky * d[i + 3]) / 255 + walls * back * back * BOUNCE_MOST;
  }

  /** the ground's height as the light takes it (m; ¼ m steps) */
  groundAt(x: number, z: number): number {
    return this.atlas.data[4 * ((Math.floor(z / SHADE_CELL) & (SHADE_CELLS - 1)) * ROW + SHADE_X + (Math.floor(x / SHADE_CELL) & (SHADE_CELLS - 1)))] * GROUND_STEP;
  }

  /** by night: the light of shops and signs on level ground at a place, as the materials take it */
  night(x: number, z: number): number {
    const d = this.atlas.data, i = 4 * ((Math.floor(z / GLOW_CELL) & (GLOW_SIZE - 1)) * ROW + (Math.floor(x / GLOW_CELL) & (GLOW_SIZE - 1)));
    return ((0.2126 * d[i] ** 2 + 0.7152 * d[i + 1] ** 2 + 0.0722 * d[i + 2] ** 2) / 65025) * GLOW_MOST * cityLight.glow;
  }

  private glow(t: Near, sign: number) {
    const g = t.data.light.glow, d = this.atlas.data, s = this.sum, x = t.x / GLOW_CELL - MARGIN, z = t.z / GLOW_CELL - MARGIN, M = GLOW_SIZE - 1, most = CODE.length - 1;
    for (let j = 0, k = 0; j < WIDE; j++) {
      const row = ((z + j) & M) * GLOW_SIZE;
      for (let i = 0; i < WIDE; i++, k += 3) {
        const c = row + ((x + i) & M), q = 3 * c, o = 4 * (((z + j) & M) * ROW + ((x + i) & M));
        for (let e = 0; e < 3; e++) d[o + e] = CODE[Math.min(most, (s[q + e] += sign * g[k + e]))];
      }
    }
  }
  /** a square of the wrapped part, in as many pieces as it takes */
  private send(x: number, y: number, w: number, size: number, left: number) {
    const a = Math.min(w, size - x), b = Math.min(w, size - y);
    this.atlas.patch(left + x, y, a, b), this.atlas.patch(left, y, w - a, b), this.atlas.patch(left + x, 0, a, w - b), this.atlas.patch(left, 0, w - a, w - b);
  }
}
