import * as THREE from 'three';
import type { GameRenderer } from './RenderHost';
import { asset } from '../../files';

/**
 * Photographed surfaces of one kind (a town's floors, its walls …) as two array textures: a material that shows thirty of
 * them binds two textures and two samplers, whatever it picks per pixel (`texture(set.colour, uv).depth(layer)`).
 *  - `colour`: sRGB, the surface's height in alpha (from `HEIGHT_FLOOR` to 1, as in `surfaceTextures.ts`);
 *  - `surface`: the tangent-space normal's x and y (0.5 = flat, OpenGL: green up), then the roughness, then the
 *    ambient occlusion of its pores and joints.
 * All layers of a set have one size. The files: `/textures/<set>/<size>/<layer>_c.webp` and `_s.avif` (4:4:4: halved colour
 * would smear x and y into each other), written with the list of layers `<set>.json` by `tools/surface-arrays.cjs`.
 *
 * The pictures are decoded off the main thread and copied to the card as they are, layer by layer, when three.js makes the
 * texture (`onUpdate`): no copy of them goes through a canvas, which would lose the colour's low bits under the alpha.
 */
export interface SurfaceLayer {
  name: string;
  /** m the picture is wide and high in reality */
  metres: number;
  /** its mean colour (linear) and mean roughness: for what lies too far off for a picture */
  mean: [number, number, number];
  rough: number;
}

type Part = 'colour' | 'surface';

export class SurfaceArray {
  readonly colour: THREE.DataArrayTexture;
  readonly surface: THREE.DataArrayTexture;
  /** decoded and not yet on the card, by layer number */
  private readonly pictures: Record<Part, Map<number, ImageBitmap>> = { colour: new Map(), surface: new Map() };
  /** the layers whose pictures came (the others are blank until `more`) */
  private readonly here = new Set<string>();
  private readonly index: Map<string, number>;

  private constructor(readonly set: string, readonly size: number, readonly layers: readonly SurfaceLayer[], private readonly renderer: GameRenderer) {
    this.index = new Map(layers.map((l, i) => [l.name, i]));
    this.colour = this.texture('colour', THREE.SRGBColorSpace);
    this.surface = this.texture('surface', THREE.NoColorSpace);
  }

  /**
   * The pictures of `set` that `names` asks for (none said: all of its list), in that order; rejects when one is missing.
   * `first`: only these of them now, the others have their place and come with `more`.
   */
  static async load(renderer: GameRenderer, set: string, size: number, names?: readonly string[], off?: AbortSignal, first?: readonly string[]): Promise<SurfaceArray> {
    const res = await fetch(asset(`/textures/${set}/${set}.json`), { signal: off });
    if (!res.ok) throw new Error(`${res.url}: ${res.status}`);
    const all = (await res.json()) as SurfaceLayer[];
    const layers = names ? names.map((n) => all.find((l) => l.name === n) ?? fail(`${set}: no surface ${n}`)) : all;
    const a = new SurfaceArray(set, size, layers, renderer);
    await a.fetch(first ?? layers.map((l) => l.name), off);
    return a;
  }

  private async fetch(names: readonly string[], off?: AbortSignal) {
    const get = async (part: Part, name: string, file: string) => {
      const r = await fetch(asset(`/textures/${this.set}/${this.size}/${file}`), { signal: off });
      if (!r.ok) throw new Error(`${r.url}: ${r.status}`);
      this.pictures[part].set(this.at(name), await createImageBitmap(await r.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
    };
    await Promise.all(names.flatMap((n) => [get('colour', n, `${n}_c.webp`), get('surface', n, `${n}_s.avif`)]));
    for (const n of names) this.here.add(n);
  }

  /** … whether its picture is there */
  has(name: string): boolean {
    return this.here.has(name);
  }

  /** the pictures of `names` that did not come with `load`, onto the card beside the others */
  async more(names: readonly string[]) {
    const missing = names.filter((n) => !this.has(n));
    if (!missing.length) return;
    await this.fetch(missing);
    this.fill('colour', this.colour);
    this.fill('surface', this.surface);
    this.close();
  }

  /** a layer's number */
  at(name: string): number {
    return this.index.get(name) ?? fail(`${this.set}: no surface ${name}`);
  }

  private texture(part: Part, space: THREE.ColorSpace): THREE.DataArrayTexture {
    const t = new THREE.DataArrayTexture(null, this.size, this.size, this.layers.length);
    t.name = `${this.set}-${part}`;
    t.colorSpace = space;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    // (three.js makes the texture and leaves its texels alone; they come from `fill`)
    t.source.dataReady = false;
    t.onUpdate = () => this.fill(part, t);
    t.needsUpdate = true;
    return t;
  }

  private fill(part: Part, t: THREE.DataArrayTexture) {
    const pictures = this.pictures[part], backend = this.renderer.backend as unknown as Backend, made = backend.get(t);
    if (!pictures.size) return;
    if (backend.isWebGPUBackend) {
      pictures.forEach((source, z) => void backend.device.queue.copyExternalImageToTexture({ source }, { texture: made.texture, origin: { x: 0, y: 0, z }, premultipliedAlpha: false }, [this.size, this.size]));
    } else {
      const { gl, state } = backend;
      state.bindTexture(gl.TEXTURE_2D_ARRAY, made.textureGPU);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      pictures.forEach((p, z) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, z, this.size, this.size, 1, gl.RGBA, gl.UNSIGNED_BYTE, p));
    }
    // (three.js makes the smaller sizes before it calls here, of nothing)
    backend.generateMipmaps(t);
  }

  /** both textures on the card now, and the decoded pictures given back */
  upload() {
    for (const t of [this.colour, this.surface]) this.renderer.initTexture(t);
    this.close();
  }

  private close() {
    for (const list of Object.values(this.pictures)) {
      for (const p of list.values()) p.close();
      list.clear();
    }
  }

  dispose() {
    this.colour.dispose();
    this.surface.dispose();
    this.close();
  }
}

const fail = (message: string): never => {
  throw new Error(message);
};

interface Backend {
  isWebGPUBackend?: boolean;
  device: GPUDevice;
  gl: WebGL2RenderingContext;
  state: { bindTexture(target: number, texture: WebGLTexture): void };
  get(t: THREE.Texture): { texture: GPUTexture; textureGPU: WebGLTexture };
  generateMipmaps(t: THREE.Texture): void;
}
