import * as THREE from 'three';
import { asset } from '../../../files';
import type { GameRenderer } from '../../render/RenderHost';
import type { Level } from './blocks';
import type { Asked, Told } from './rooms.worker';
import type { RoomFaces } from './unpack';

/** the shops' rooms: their faces, and the painted pictures they share */
export interface RoomFiles extends RoomFaces {
  readonly goods: THREE.Texture;
  readonly prints: THREE.Texture;
  /** what floors, walls and furniture are made of and people wear, a layer each, half as bright as it is on average */
  readonly surfaces: THREE.Texture;
}

// Packed by shop_pack.py. The layer numbers in the face buffer span these sheets in order.
export const SURFACE_SHEETS = ['surfaces', 'surfaces-2', 'people'] as const;

let held: Promise<RoomFiles | null> | null = null;
/** kept for the page's life; null where they cannot be had: the fronts then show the rooms' pictures from near, too */
export const roomFiles = (renderer: GameRenderer): Promise<RoomFiles | null> => (held ??= load(renderer).catch((e) => (console.warn('the rooms behind the shop windows:', e), null)));

/** can the card read packed pictures? (not packed the rooms' would take 130 MB of its memory) */
const reads = (renderer: GameRenderer) => !!(renderer.backend as unknown as { device?: GPUDevice }).device?.features.has('texture-compression-bc');
const url = (address: string) => new URL(address, location.href).href;

async function ask(asked: Asked): Promise<Exclude<Told, { error: string }>> {
  const worker = new Worker(new URL('./rooms.worker.ts', import.meta.url), { type: 'module' });
  try {
    const told = await new Promise<Told>((done, fail) => {
      (worker.onmessage = (e: MessageEvent<Told>) => done(e.data)), (worker.onerror = (e) => fail(new Error(e.message || 'the worker')));
      worker.postMessage(asked);
    });
    if ('error' in told) throw new Error(told.error);
    return told;
  } finally {
    worker.terminate();
  }
}

async function load(renderer: GameRenderer): Promise<RoomFiles | null> {
  if (!reads(renderer)) return null;
  const of = (name: string) => url(asset(`/city/shops/${name}`));
  const { rooms, pictures: [goods, prints, surfaces] } = await ask({ rooms: of('rooms.bin.gz'), pictures: [{ urls: [of('goods.webp')], sheet: false }, { urls: [of('prints.webp')], sheet: false }, { urls: SURFACE_SHEETS.map((name) => of(`${name}.webp`)), sheet: true }] });
  if (!rooms) return null;
  const first = surfaces[0];
  if (first.data.length !== first.width * first.height * rooms.surfaces.length / 2) throw new Error('the rooms: missing surface layers');
  return { rooms: rooms.rooms, faces: rooms.faces, goods: packed('goods', goods, 1, 8), prints: packed('prints', prints, 1, 8), surfaces: packed('surfaces', surfaces, rooms.surfaces.length, 4) };
}

/** a picture in a quarter of the memory, with what covers it; null where the card does not read it like that, or it cannot be had */
export async function finePicture(renderer: GameRenderer, address: string): Promise<THREE.Texture | null> {
  if (!reads(renderer)) return null;
  try {
    const { pictures: [sizes] } = await ask({ rooms: '', pictures: [{ urls: [url(address)], sheet: false, fine: true }] });
    return packed(address, sizes, 1, 1, THREE.RGBA_BPTC_Format);
  } catch (e) {
    return console.warn(`${address}:`, e), null;
  }
}

function packed(name: string, sizes: Level[], layers: number, anisotropy: number, format: THREE.CompressedPixelFormat = THREE.RGB_S3TC_DXT1_Format): THREE.Texture {
  const [{ width, height }] = sizes, t = layers > 1 ? new THREE.CompressedArrayTexture(sizes, width, height, layers, format) : new THREE.CompressedTexture(sizes, width, height, format);
  (t.name = `rooms: ${name}`), (t.colorSpace = THREE.SRGBColorSpace), (t.anisotropy = anisotropy);
  (t.magFilter = THREE.LinearFilter), (t.minFilter = THREE.LinearMipmapLinearFilter), (t.generateMipmaps = false);
  if (layers > 1) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  // (the card has them now)
  t.onUpdate = () => sizes.forEach((s) => void (s.data = s.data.subarray(0, 0).slice()));
  t.needsUpdate = true;
  return t;
}
