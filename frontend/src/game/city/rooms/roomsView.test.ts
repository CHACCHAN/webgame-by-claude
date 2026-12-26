import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { runBeforeScene } from '../../render/beforeScene';
import type { GameRenderer } from '../../render/RenderHost';
import { RoomsView } from './RoomsView';
import { WORDS } from './unpack';

/** a renderer that draws nothing and keeps the buffers it is shown */
function stub() {
  const held = new Set<object>(), drawn: THREE.Scene[] = [];
  let target: THREE.RenderTarget | null = null;
  const renderer = {
    autoClear: false, _attributes: { has: (a: object) => held.has(a), delete: (a: object) => void held.delete(a) },
    getRenderTarget: () => target, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0, getMRT: () => null, setMRT: () => {}, setRenderTarget: (t: THREE.RenderTarget | null) => void (target = t),
    render(scene: THREE.Scene) {
      drawn.push(scene);
      scene.traverse((o) => ((o.userData.buffers as object[] | undefined) ?? []).forEach((a) => held.add(a)));
    },
  };
  return { renderer: renderer as unknown as GameRenderer, held, drawn, target: () => target };
}

describe('the rooms near the eye', () => {
  it('leave nothing on the card and draw no more once the town is gone', () => {
    const faces = new Uint32Array(3 * WORDS), t = new THREE.Texture(), { renderer, held, drawn, target } = stub();
    const view = new RoomsView({ faces, rooms: new Map(), goods: t, prints: t, surfaces: t }, t), scene = new THREE.RenderTarget(32, 16), camera = new THREE.PerspectiveCamera();
    camera.updateMatrixWorld();
    runBeforeScene(renderer, camera, scene);
    expect(drawn.length).toBe(1);
    // (as large as the scene, and the scene's own target is given back)
    expect([view.picture.width, view.picture.height, target()]).toEqual([32, 16, null]);
    expect([...held].map((a) => (a as THREE.BufferAttribute).array)).toEqual([faces]);
    view.dispose();
    expect(held.size).toBe(0);
    runBeforeScene(renderer, camera, scene);
    expect(drawn.length).toBe(1);
  });
});
