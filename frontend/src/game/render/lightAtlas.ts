import * as THREE from 'three';
import { LAMP_TILE } from './lampFacts';

/**
 * The one texture in which a course's fixed light is kept for the shaders: the far shade (`farShade.ts`), the grid
 * of the street lamps and their table (`lampField.ts`). One texture and not three, because every lit material reads
 * them and a fragment shader may sample 16 textures (WebGPU's default limit, and many phones' in WebGL 2): the
 * ground and the cast concrete already used 14. Bytes only, read texel by texel (`textureLoad`): no sampler blends
 * across the parts, and no float texture is needed anywhere.
 */

/** cells along each side of the far shade's grid */
export const SHADE_SIZE = 768;
/** cells along each side of the lamps' grid, and lamps a course can have (one byte names one: 0 = none) */
export const FIELD_SIZE = 512, FIELD_TABLE = 256;
/** the rows where the lamps' grid and their table (two rows) begin */
export const CELLS_ROW = SHADE_SIZE, TABLE_ROW = SHADE_SIZE + FIELD_SIZE;
// Octahedral depth maps, one lamp per channel. 8×8 tiles × RGBA
// carry all 255 lights and keep the entire atlas below 2048 on both axes.
export const LAMP_ROW = TABLE_ROW + 4, LAMP_ACROSS = 8;
export { LAMP_TILE };
const WIDTH = SHADE_SIZE;

/** what `patch` needs of three.js' renderer (0.186: check on an update) */
interface Uploads {
  backend: { isWebGPUBackend?: boolean; device?: { queue: { writeTexture(to: unknown, data: Uint8Array, layout: unknown, size: unknown): void } }; get(o: unknown): { texture?: unknown } };
  _textures: { get(o: unknown): { initialized?: boolean; version?: number } };
}

export class LightAtlas {
  readonly data: Uint8Array;
  readonly texture: THREE.DataTexture;
  /** the game's renderer: a changed part goes straight into the texture on the GPU (`patch`) */
  static renderer: (() => unknown) | null = null;
  /** a narrow part's rows, one after another */
  private static rows = new Uint8Array(0);

  constructor(readonly lampShadows = false) {
    const height = LAMP_ROW + (lampShadows ? LAMP_ACROSS * LAMP_TILE : 0);
    this.data = new Uint8Array(WIDTH * height * 4);
    const t = (this.texture = new THREE.DataTexture(this.data, WIDTH, height, THREE.RGBAFormat, THREE.UnsignedByteType));
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.name = 'course-light';
    t.needsUpdate = true;
  }

  /** Writes rows of `width` texels (4 bytes each), the first at `row`. */
  put(row: number, width: number, src: Uint8Array) {
    const rows = src.length / (width * 4);
    if (width === WIDTH) this.data.set(src, row * WIDTH * 4);
    else for (let r = 0; r < rows; r++) this.data.set(src.subarray(r * width * 4, (r + 1) * width * 4), (row + r) * WIDTH * 4);
    this.texture.needsUpdate = true;
  }

  /**
   * A part of `data` has changed: only that goes to the GPU. The whole texture is up to 6 MB, and the free mode's
   * town changes some of it several times a second. On the WebGL 2 backend the whole goes, as ever.
   */
  patch(x: number, y: number, w: number, h: number) {
    if (w <= 0 || h <= 0) return;
    const r = LightAtlas.renderer?.() as Uploads | undefined, t = this.texture, known = r?._textures.get(t);
    // (an upload that has not happened yet carries this part too)
    if (known && known.version !== t.version) return;
    const gpu = r?.backend.isWebGPUBackend ? r.backend.get(t).texture : null;
    if (!gpu || !known?.initialized) return void (t.needsUpdate = true);
    // (the browser hands on everything between the first byte and the last, the rows' other ends too: 8 × a depth map)
    let from = this.data, offset = (y * WIDTH + x) * 4, bytesPerRow = WIDTH * 4;
    if (w * 2 < WIDTH) {
      const all = w * h * 4;
      if (LightAtlas.rows.length < all) LightAtlas.rows = new Uint8Array(all);
      from = LightAtlas.rows;
      for (let j = 0; j < h; j++) from.set(this.data.subarray(offset + j * bytesPerRow, offset + j * bytesPerRow + w * 4), j * w * 4);
      (offset = 0), (bytesPerRow = w * 4);
    }
    r!.backend.device!.queue.writeTexture({ texture: gpu, origin: { x, y } }, from, { offset, bytesPerRow, rowsPerImage: h }, { width: w, height: h });
  }
}
