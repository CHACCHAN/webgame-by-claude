import * as THREE from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { qualityProfile } from '../../store/settings';
import { Game } from '../Game';
import { COURSES } from '../track/courses';
import { pavementMaterial } from './airbasePavement';
import { gpuBytes } from './gpuBytes';
import { roadMaterial } from './roadMaterial';

vi.mock('./textures', () => ({ makeSmokeTexture: () => new THREE.Texture() }));
afterEach(() => { vi.unstubAllGlobals(); });

function fixture() {
  vi.stubGlobal('window', new EventTarget());
  const game = new Game({} as Game['renderer'], new THREE.Scene(), new THREE.PerspectiveCamera(), qualityProfile('medium', 1));
  const showWorld = () => game.root.add(game.scenery.group, game.env.group);
  Object.assign(game, {
    lights: { lamps: {} }, showWorld, clearRace() {}, precompile: async () => {},
  });
  const attach = (id: keyof typeof COURSES, ...objects: THREE.Mesh[]) => {
    Object.assign(game, {
      course: COURSES[id], scenery: { group: new THREE.Group().add(...objects) },
      env: { group: new THREE.Group(), dispose() {} }, physics: { dispose() {} },
    });
    showWorld();
  };
  return { game, attach };
}

it.each(['budget', 'pressure'])('protects the returning course through eviction by %s', async (cause) => {
  const { game, attach } = fixture();
  const shared = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ map: new THREE.Texture() }));
  const retired = new THREE.Mesh(new THREE.BoxGeometry());
  const freed = [shared.geometry, shared.material, shared.material.map!, retired.geometry].map((x) => {
    const spy = vi.fn();
    x.addEventListener('dispose', spy);
    return spy;
  });
  game.keepBudget = 500;
  attach('autobahn', shared);
  game['leaveWorld']();
  attach('tenrou-skyline', shared.clone(), retired);
  if (cause === 'budget') game.keepBudget = 0.001;
  Object.assign(game, { async yieldFrame(progress: number) {
    if (cause === 'pressure' && progress === 0.5) game.releaseKept();
  } });
  await game.switchCourse('autobahn');
  expect(game.scenery.group.children).toContain(shared);
  expect(game.keptCourses).toEqual([]);
  expect(freed.map((s) => s.mock.calls.length)).toEqual([0, 0, 0, 1]);
  game.keepBudget = 0;
  game['leaveWorld']();
  expect(freed.map((s) => s.mock.calls.length)).toEqual([1, 1, 1, 1]);
});

it('counts and releases the course-owned TSL atlases even when the same material draws twice', () => {
  const { game, attach } = fixture();
  const maps = [new THREE.DataTexture(new Uint8Array(64), 4, 4), new THREE.DataTexture(new Uint8Array(64), 4, 4)];
  const dispose = vi.fn();
  for (const map of maps) map.addEventListener('dispose', dispose);
  const road = roadMaterial({ markings: { atlas: maps[0], scale: [1, 1] } }, 1);
  const runway = pavementMaterial({ runwayLength: 4000, hold: 100, lane: 0, leadOff: 40, turn: 35, spots: { every: 66, depth: 92 }, start: 20 }, maps[1], false);
  attach('edwards', ...[road, runway, runway].map((m) => new THREE.Mesh(new THREE.BufferGeometry(), m)));
  expect(gpuBytes(game.scenery.group)).toBe(128);
  game['leaveWorld']();
  expect(dispose).toHaveBeenCalledTimes(2);
});
