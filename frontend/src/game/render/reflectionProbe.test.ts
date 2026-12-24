import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Game } from '../Game';
import type { GameRenderer } from './RenderHost';
import { captureProbe, followProbe, makeProbe, probeCut } from './reflectionProbe';

/** a renderer that counts the faces taken and holds the state a render call changes */
function setup() {
  const scene = new THREE.Scene(), key = new THREE.DirectionalLight();
  const target = new THREE.RenderTarget(8, 8, { depthTexture: new THREE.DepthTexture(8, 8) });
  const at: THREE.Vector3[] = [];
  let now: unknown = target;
  const renderer = {
    autoClear: false, autoClearColor: false, autoClearDepth: false, coordinateSystem: THREE.WebGPUCoordinateSystem,
    getRenderTarget: () => now, setRenderTarget: (t: unknown) => void (now = t), getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0, getMRT: () => null, setMRT() {},
    render: vi.fn((_: unknown, camera: THREE.Camera) => {
      if (camera.name === 'reflection-probe') at.push(camera.position.clone());
    }),
  };
  makeProbe(new THREE.Group().add(key));
  return { scene, key, target, renderer, at, take: () => (at.length = 0, captureProbe(renderer as unknown as GameRenderer, scene, { renderTarget: target, getMRT: () => null }), at.length) };
}

describe('the pictures of the surroundings', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => {
    followProbe(null);
    t = setup();
    probeCut();
  });

  it('are all taken anew where a car is put elsewhere, not where it only drives fast', () => {
    const car = new THREE.Vector3(), pace = new THREE.Vector3(0, 0, 30);
    followProbe(car, pace);
    expect(t.take()).toBe(6);
    followProbe(car, pace);
    expect(t.take()).toBe(2);
    // (the cockroach at Mach 1 and 30 frames a second: 11 m a frame)
    pace.z = 340;
    followProbe(car, pace);
    t.take();
    for (let i = 0; i < 5; i++) {
      car.z += 340 / 30;
      followProbe(car, pace);
      expect(t.take()).toBe(2);
    }
    // a car at a walking pace, set down 12 m on
    pace.z = 1;
    followProbe(car, pace);
    t.take();
    car.x += 12;
    followProbe(car, pace);
    expect(t.take()).toBe(6);
  });

  it('are taken from the middle of the waiting room’s line-up too', () => {
    const focus = new THREE.Vector3(40, 3, -7);
    const game = Object.assign(Object.create(Game.prototype), {
      phase: 'garage', lobby: {}, lobbyView: { focus }, drawnVehicles: [], lights: { shown: { on: true, at: new THREE.Vector3() } },
    }) as Game;
    game['followReflections']();
    expect(t.take()).toBe(6);
    expect(t.at[0].x).toBe(40);
    expect(t.at[0].z).toBe(-7);
  });

  it('leave the shadow maps and the matrices as they were even if drawing one throws', () => {
    t.key.shadow.needsUpdate = true;
    followProbe(new THREE.Vector3());
    t.renderer.render.mockImplementationOnce(() => {
      expect(t.key.shadow.autoUpdate).toBe(false);
      throw Error('a buffer too many');
    });
    expect(() => t.take()).toThrow('a buffer too many');
    expect([t.key.shadow.autoUpdate, t.key.shadow.needsUpdate, t.scene.matrixWorldAutoUpdate]).toEqual([true, true, true]);
    expect([t.renderer.getRenderTarget() === t.target, t.renderer.autoClear]).toEqual([true, false]);
    // (and none of the six is missing afterwards)
    expect(t.take()).toBe(6);
    expect(t.take()).toBe(1);
  });
});
