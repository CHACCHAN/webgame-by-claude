import { asset } from '../../files';
import * as THREE from 'three';
import type { GameRenderer } from '../render/RenderHost';
import { SurfaceArray } from '../render/surfaceArray';
import { SURFACES } from './cladding';
import { picture } from './pictures';
import { finePicture } from './rooms/files';

/** what the walls are read from (`cladding.ts`): the photographed set, or plain colour where its files are not to be had */
export interface WallSet extends Pick<SurfaceArray, 'colour' | 'surface' | 'layers' | 'at' | 'upload' | 'dispose'> {
  /** quality ultra: the offices and homes of the rooms' picture at higher resolution (`rooms-upper.webp`: offices in the upper half, four a row, homes in the lower, eight) */
  upper?: THREE.Texture | null;
}

const UPPER = asset('/textures/city/rooms-upper.webp');
/** px a surface has at each quality (`surfaceDetail` 0 … 3) */
export const WALL_SIZE = [256, 256, 512, 1024] as const;

export async function loadWalls(renderer: GameRenderer, size: number, off?: AbortSignal): Promise<WallSet> {
  const rooms = size === WALL_SIZE[3] ? finePicture(renderer, UPPER).then((p) => p ?? picture(UPPER, 1)).catch(() => null) : null;
  const set = await SurfaceArray.load(renderer, 'walls', size, SURFACES, off).catch((e) => {
    off?.throwIfAborted();
    console.warn(`the town's walls: ${e}`);
    return plainWalls();
  });
  const upper = await rooms;
  return { colour: set.colour, surface: set.surface, layers: set.layers, at: (name) => set.at(name), upload: () => set.upload(), dispose: () => (upper?.dispose(), set.dispose()), upper };
}

/** paint and nothing on it */
export function plainWalls(): WallSet {
  const n = SURFACES.length, of = (rgba: readonly number[], space: THREE.ColorSpace) => {
    const t = new THREE.DataArrayTexture(new Uint8Array(Array.from({ length: n }, () => rgba).flat()), 1, 1, n);
    (t.colorSpace = space), (t.wrapS = t.wrapT = THREE.RepeatWrapping), (t.needsUpdate = true);
    return t;
  };
  const colour = of([255, 255, 255, 255], THREE.SRGBColorSpace), surface = of([128, 128, 166, 255], THREE.NoColorSpace);
  return {
    colour, surface, layers: SURFACES.map((name) => ({ name, metres: 2, mean: [1, 1, 1], rough: 0.65 })), at: (name) => SURFACES.indexOf(name as (typeof SURFACES)[number]),
    upload: () => {}, dispose: () => (colour.dispose(), surface.dispose()),
  };
}
