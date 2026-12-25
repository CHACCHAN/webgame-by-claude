import * as THREE from 'three';
import { RELEASED } from '../release';
import { asset } from '../../files';
import type { GameRenderer } from '../render/RenderHost';
import ROOMS from './rooms.json';
import { SHEETS } from './signs';

/**
 * The pictures the fronts need: everything written in the city (`tools/city/signs.cjs`: the signs, the tenants' names …;
 * `boards.cjs`: guide signs, the junctions' names), one sheet a layer and the rooms behind its glass (`tools/blender/city/interiors.py`);
 * and the leaves of its hedges (`leaves.cjs`). Decoded off the main thread, upside down, as the surfaces' photos are.
 */
export interface CityPictures {
  /** the sheets of `signs.ts`, one a layer of an array */
  signs: THREE.Texture;
  rooms: THREE.Texture;
  /** quality ultra: the shops from three sides, with how deep every point lies (`shopFront.ts`), one a layer */
  shops: THREE.Texture | null;
  /** a tile of leaves: how bright, which way they are turned (two), whether one is there at the outside */
  leaves: THREE.Texture;
  /** what the great screens and the gates show (`visions.cjs`) */
  visions: THREE.Texture;
}

/**
 * Pictures of one size as the layers of one texture (one binding, one sampler whatever a material picks): copied to the card as the
 * browser has decoded them when three.js makes the texture, as `render/surfaceArray.ts` does it.
 */
async function pictureArray(renderer: GameRenderer, name: string, urls: readonly string[], anisotropy: number): Promise<THREE.DataArrayTexture> {
  const layers = await Promise.all(urls.map(async (url) => {
    const res = await fetch(asset(url));
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return createImageBitmap(await res.blob(), { imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  }));
  const [{ width, height }] = layers, t = new THREE.DataArrayTexture(null, width, height, layers.length);
  t.name = name, t.colorSpace = THREE.SRGBColorSpace, t.anisotropy = anisotropy;
  t.magFilter = THREE.LinearFilter, t.minFilter = THREE.LinearMipmapLinearFilter, t.generateMipmaps = true;
  t.source.dataReady = false;
  t.onUpdate = () => {
    const backend = renderer.backend as unknown as Backend, made = backend.get(t);
    if (backend.isWebGPUBackend) layers.forEach((source, z) => backend.device.queue.copyExternalImageToTexture({ source }, { texture: made.texture, origin: { x: 0, y: 0, z }, premultipliedAlpha: false }, [width, height]));
    else {
      const { gl, state } = backend;
      state.bindTexture(gl.TEXTURE_2D_ARRAY, made.textureGPU);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false), gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false), gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      layers.forEach((p, z) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, z, width, height, 1, gl.RGBA, gl.UNSIGNED_BYTE, p));
    }
    // (three.js makes the smaller sizes before it calls here, of nothing)
    backend.generateMipmaps(t);
  };
  t.needsUpdate = true;
  return t;
}
interface Backend {
  isWebGPUBackend?: boolean;
  device: GPUDevice;
  gl: WebGL2RenderingContext;
  state: { bindTexture(target: number, texture: WebGLTexture): void };
  get(t: THREE.Texture): { texture: GPUTexture; textureGPU: WebGLTexture };
  generateMipmaps(t: THREE.Texture): void;
}

/** `numbers`: what its colours say holds where nothing covers them too (a browser's decoder makes them 0 where alpha is) */
export async function picture(url: string, anisotropy: number, numbers = false): Promise<THREE.Texture> {
  const res = await fetch(asset(url));
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const t = new THREE.Texture(await createImageBitmap(await res.blob(), { imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: numbers ? 'none' : 'default' }));
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.name = url;
  t.needsUpdate = true;
  return t;
}

/** a picture of numbers that repeats */
const tiled = (t: THREE.Texture) => {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  return t;
};

/** a plain lit room (ceiling, walls, floor), should the picture of the rooms not be there */
function plainRooms(): THREE.Texture {
  const n = 64, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    // (eight rows of rooms; a ceiling with its lamp above, the back wall in the middle, the floor below)
    const v = ((y % 8) + 0.5) / 8, u = ((x % 8) + 0.5) / 8, lamp = v > 0.8 && Math.abs(u - 0.5) < 0.2, k = lamp ? 255 : v > 0.75 ? 150 : v < 0.25 ? 90 : 120;
    data.set([k, lamp ? 250 : k * 0.94, lamp ? 240 : k * 0.84, 255], (y * n + x) * 4);
  }
  const t = new THREE.DataTexture(data, n, n);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter, t.minFilter = THREE.LinearMipmapLinearFilter, (t.generateMipmaps = true), (t.name = 'plain rooms'), (t.needsUpdate = true);
  return t;
}

/** screens that are switched off, should their picture not be there */
function dark(): THREE.Texture {
  const t = new THREE.DataTexture(new Uint8Array([6, 6, 7, 255]), 1, 1);
  t.colorSpace = THREE.SRGBColorSpace, (t.name = 'dark screens'), (t.needsUpdate = true);
  return t;
}

let held: Promise<CityPictures> | null = null;
let heldAt = 0;

/** the shops of the rooms' picture (`rooms.json`) that have been taken from three sides (`tools/blender/city/shop_views.py`) */
const SHOPS = ROOMS.filter((r) => r.kind === 'shop').length;

/** kept for the page's life once loaded. `detail` (`surfaceDetail`): 1: half the size; 3: the shops from three sides, too */
export function cityPictures(renderer: GameRenderer, detail: number): Promise<CityPictures> {
  const at = Math.min(3, Math.max(1, detail));
  if (held && heldAt === at) return held;
  heldAt = at;
  const k = at < 2 ? '-1k' : '', url = (name: string) => `/textures/city/${name}${k}.webp`;
  held = Promise.all([
    pictureArray(renderer, 'city-signs', SHEETS.map(url), 8), picture(url('rooms'), 1).catch(plainRooms), picture(url('leaves'), 4, RELEASED.citytrees).then(tiled), picture(url('visions'), 8).catch(dark),
    at > 2 ? pictureArray(renderer, 'city-shops', Array.from({ length: SHOPS }, (_, i) => `/textures/city/shops/${i}.webp`), 4).catch(() => null) : null,
  ]).then(([signs, rooms, leaves, visions, shops]) => ({ signs, rooms, leaves, visions, shops }));
  held.catch(() => (held = null));
  return held;
}
