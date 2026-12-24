import * as THREE from 'three';
import { ofThisVersion } from '../../version';
import { RELEASED } from '../release';

/**
 * The pictures the fronts need: everything written in the city (`tools/city/signs.cjs`: the signs, the tenants' names;
 * `boards.cjs`: guide signs, the junctions' names) and the rooms behind its glass (`tools/blender/city/interiors.py`);
 * and the leaves of its hedges (`leaves.cjs`). Decoded off the main thread, upside down, as the surfaces' photos are.
 */
export interface CityPictures {
  signs: THREE.Texture;
  names: THREE.Texture;
  boards: THREE.Texture;
  rooms: THREE.Texture;
  /** a tile of leaves: how bright, which way they are turned (two), whether one is there at the outside */
  leaves: THREE.Texture;
  /** what the great screens and the gates show (`visions.cjs`) */
  visions: THREE.Texture;
}

/** `numbers`: what its colours say holds where nothing covers them too (a browser's decoder makes them 0 where alpha is) */
async function picture(url: string, anisotropy: number, numbers = false): Promise<THREE.Texture> {
  const res = await fetch(ofThisVersion(url));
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
let heldSmall = false;

/** kept for the page's life once loaded (`small`: half the size, quality medium) */
export function cityPictures(small: boolean): Promise<CityPictures> {
  if (held && heldSmall === small) return held;
  heldSmall = small;
  const k = small ? '-1k' : '';
  held = Promise.all([picture(`/textures/city/signs${k}.webp`, 8), picture(`/textures/city/names${k}.webp`, 8), picture(`/textures/city/boards${k}.webp`, 8), picture(`/textures/city/rooms${k}.webp`, 1).catch(plainRooms), picture(`/textures/city/leaves${k}.webp`, 4, RELEASED.citytrees).then(tiled), picture(`/textures/city/visions${k}.webp`, 8).catch(dark)])
    .then(([signs, names, boards, rooms, leaves, visions]) => ({ signs, names, boards, rooms, leaves, visions }));
  held.catch(() => (held = null));
  return held;
}
