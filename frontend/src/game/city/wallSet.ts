import * as THREE from 'three';
import type { GameRenderer } from '../render/RenderHost';
import { SurfaceArray } from '../render/surfaceArray';
import { SURFACES } from './cladding';

/** what the walls are read from (`cladding.ts`): the photographed set, or plain colour where its files are not to be had */
export type WallSet = Pick<SurfaceArray, 'colour' | 'surface' | 'layers' | 'at' | 'upload' | 'dispose'>;

/** px a surface has at each quality (`surfaceDetail` 0 … 3) */
export const WALL_SIZE = [256, 256, 512, 1024] as const;

export const loadWalls = (renderer: GameRenderer, size: number, off?: AbortSignal): Promise<WallSet> =>
  SurfaceArray.load(renderer, 'walls', size, SURFACES, off).catch((e) => {
    off?.throwIfAborted();
    console.warn(`the town's walls: ${e}`);
    return plainWalls();
  });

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
