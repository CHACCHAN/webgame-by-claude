import * as THREE from 'three';
import { LightAtlas } from '../render/lightAtlas';
import type { Near } from './CityStream';
import { TILE } from './format';
import { NEARNESS, NEAR_CELL } from './nearness';

/** the window: so many metres round the eye, wrapped (as the town's light, `CityLight.ts`), and its texels */
export const NEAR_WINDOW = 1024;
const SIZE = NEAR_WINDOW / NEAR_CELL;
/** a tile is in it while its middle is within this of the eye along both axes (m) */
const IN = 424, OUT = 436;

/** what `send` needs of three.js' renderer (0.186: check on an update) */
interface Uploads {
  backend: {
    isWebGPUBackend?: boolean;
    device?: { queue: { writeTexture(to: unknown, data: Uint8Array, layout: unknown, size: unknown): void } };
    gl?: WebGL2RenderingContext;
    state?: { bindTexture(target: number, texture: unknown): void };
    get(o: unknown): { texture?: unknown; textureGPU?: unknown };
  };
  _textures: { get(o: unknown): { initialized?: boolean; version?: number } };
}

/** The tiles' `nearness` put together in one texture round the eye, a tile's part written as it comes. */
export class NearnessMap {
  private readonly data = new Uint8Array(SIZE * SIZE * 4);
  readonly texture = new THREE.DataTexture(this.data, SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  private readonly held = new Map<string, Near>();

  constructor() {
    const t = this.texture;
    t.name = 'city-nearness';
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    for (let o = 0; o < this.data.length; o += 4) (this.data[o] = 128), (this.data[o + 1] = this.data[o + 2] = 255), (this.data[o + 3] = 128);
    t.needsUpdate = true;
  }

  /** Per frame, and whenever tiles have come or gone. */
  update(eye: THREE.Vector3, near: Iterable<Near>) {
    for (const t of this.held.values()) if (away(t, eye) > OUT) this.held.delete(t.key);
    for (const t of near) if (t.data.nearness && !this.held.has(t.key) && away(t, eye) < IN) this.put(t, t.data.nearness);
  }

  private put(t: Near, part: Uint8Array) {
    this.held.set(t.key, t);
    const x = (t.x / NEAR_CELL) & (SIZE - 1), y = (t.z / NEAR_CELL) & (SIZE - 1);
    for (let j = 0; j < NEARNESS; j++) this.data.set(part.subarray(j * NEARNESS * 4, (j + 1) * NEARNESS * 4), ((y + j) * SIZE + x) * 4);
    this.send(x, y, part);
  }

  drop(t: Near) {
    this.held.delete(t.key);
  }

  /** a tile's part straight into the texture on the card: the whole is 17 MB */
  private send(x: number, y: number, part: Uint8Array) {
    const r = LightAtlas.renderer?.() as Uploads | undefined, t = this.texture, known = r?._textures.get(t);
    // (an upload that has not happened yet carries this part too)
    if (known && known.version !== t.version) return;
    const made = known?.initialized ? r!.backend.get(t) : null;
    if (made && r!.backend.isWebGPUBackend) return r!.backend.device!.queue.writeTexture({ texture: made.texture, origin: { x, y } }, part, { bytesPerRow: NEARNESS * 4, rowsPerImage: NEARNESS }, { width: NEARNESS, height: NEARNESS });
    if (!made || !r!.backend.gl) return void (t.needsUpdate = true);
    const { gl, state } = r!.backend;
    state!.bindTexture(gl.TEXTURE_2D, made.textureGPU);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, NEARNESS, NEARNESS, gl.RGBA, gl.UNSIGNED_BYTE, part);
  }

  dispose() {
    this.held.clear();
    this.texture.dispose();
  }
}

const away = (t: Near, eye: THREE.Vector3) => Math.max(Math.abs(t.x + TILE / 2 - eye.x), Math.abs(t.z + TILE / 2 - eye.z));
