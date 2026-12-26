import * as THREE from 'three';
import { asset } from '../../../files';
import type { GameRenderer } from '../../render/RenderHost';
import type { Level } from './blocks';
import type { Told } from './rooms.worker';
import type { RoomFaces } from './unpack';

/** the shops' rooms: their faces, and the painted pictures they share */
export interface RoomFiles extends RoomFaces {
  readonly goods: THREE.Texture;
  readonly prints: THREE.Texture;
  /** what floors, walls and furniture are made of and people wear, a layer each, half as bright as it is on average */
  readonly surfaces: THREE.Texture;
}

let held: Promise<RoomFiles | null> | null = null;
/** kept for the page's life; null where they cannot be had: the fronts then show the rooms' pictures from near, too */
export const roomFiles = (renderer: GameRenderer): Promise<RoomFiles | null> => (held ??= load(renderer).catch((e) => (console.warn('the rooms behind the shop windows:', e), null)));

async function load(renderer: GameRenderer): Promise<RoomFiles | null> {
  // (not packed they would take 130 MB of the card's memory)
  if (!(renderer.backend as unknown as { device?: GPUDevice }).device?.features.has('texture-compression-bc')) return null;
  const url = (name: string) => new URL(asset(`/city/shops/${name}`), location.href).href;
  const worker = new Worker(new URL('./rooms.worker.ts', import.meta.url), { type: 'module' });
  try {
    const told = await new Promise<Told>((done, fail) => {
      (worker.onmessage = (e: MessageEvent<Told>) => done(e.data)), (worker.onerror = (e) => fail(new Error(e.message || 'the worker')));
      worker.postMessage({ rooms: url('rooms.bin.gz'), pictures: [{ urls: [url('goods.webp')], sheet: false }, { urls: [url('prints.webp')], sheet: false }, { urls: [url('surfaces.webp'), url('people.webp')], sheet: true }] });
    });
    if ('error' in told) throw new Error(told.error);
    const [goods, prints, surfaces] = told.pictures;
    return { rooms: told.rooms, faces: told.faces, goods: packed('goods', goods, 1, 8), prints: packed('prints', prints, 1, 8), surfaces: packed('surfaces', surfaces, told.surfaces.length, 4) };
  } finally {
    worker.terminate();
  }
}

function packed(name: string, sizes: Level[], layers: number, anisotropy: number): THREE.Texture {
  const [{ width, height }] = sizes, t = layers > 1 ? new THREE.CompressedArrayTexture(sizes, width, height, layers, THREE.RGB_S3TC_DXT1_Format) : new THREE.CompressedTexture(sizes, width, height, THREE.RGB_S3TC_DXT1_Format);
  (t.name = `rooms: ${name}`), (t.colorSpace = THREE.SRGBColorSpace), (t.anisotropy = anisotropy);
  (t.magFilter = THREE.LinearFilter), (t.minFilter = THREE.LinearMipmapLinearFilter), (t.generateMipmaps = false);
  if (layers > 1) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  // (the card has them now)
  t.onUpdate = () => sizes.forEach((s) => void (s.data = s.data.subarray(0, 0).slice()));
  t.needsUpdate = true;
  return t;
}
