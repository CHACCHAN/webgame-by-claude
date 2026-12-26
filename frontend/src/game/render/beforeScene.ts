import type * as THREE from 'three';
import type { GameRenderer } from './RenderHost';

/**
 * What draws into a picture of its own that the scene then reads (the rooms behind the shop windows, `city/rooms/RoomsView.ts`):
 * called right before each frame's scene pass, with the camera as that pass has it (its jitter in it) and the target it draws into.
 */
export type BeforeScene = (renderer: GameRenderer, camera: THREE.PerspectiveCamera, target: THREE.RenderTarget) => void;
const all = new Set<BeforeScene>();
/** returns its removal */
export function beforeScene(fn: BeforeScene) {
  all.add(fn);
  return () => void all.delete(fn);
}
/** `RenderHost` alone calls this */
export function runBeforeScene(renderer: GameRenderer, camera: THREE.PerspectiveCamera, target: THREE.RenderTarget) {
  if (!all.size) return;
  const was = { target: renderer.getRenderTarget(), face: renderer.getActiveCubeFace(), mip: renderer.getActiveMipmapLevel(), mrt: renderer.getMRT(), clear: renderer.autoClear };
  try {
    for (const fn of all) fn(renderer, camera, target);
  } finally {
    renderer.autoClear = was.clear;
    renderer.setRenderTarget(was.target, was.face, was.mip);
    renderer.setMRT(was.mrt);
  }
}
