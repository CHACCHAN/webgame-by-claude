import * as THREE from 'three';
import { color } from 'three/tsl';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { afterEach, expect, it, vi } from 'vitest';
import { qualityProfile } from '../../store/settings';
import { Game } from '../Game';
import { orOff } from '../city/City';
import { COURSES } from '../track/courses';
import { Track } from '../track/Track';
import { pavementMaterial } from './airbasePavement';
import { buildBeacons } from './beacons';
import { gpuBytes } from './gpuBytes';
import { roadMaterial } from './roadMaterial';
import * as threeFixes from './threeFixes';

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

it('leaves a world once when the next one does not come, asks for that one again, and finds the first again', async () => {
  const { game, attach } = fixture();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry());
  const freed = vi.fn();
  mesh.geometry.addEventListener('dispose', freed);
  game.keepBudget = 500;
  attach('autobahn', mesh);
  const asked = vi.fn(async (id: keyof typeof COURSES) => { game.course = COURSES[id]; throw new Error('no data'); });
  Object.assign(game, { buildWorld: asked, async yieldFrame() {} });
  for (let k = 1; k <= 2; k++) {
    await expect(game.switchCourse('shinjuku')).rejects.toThrow('no data');
    expect(asked).toHaveBeenCalledTimes(k);
    expect(game.keptCourses.map((c) => c.id)).toEqual(['autobahn']);
  }
  await game.switchCourse('autobahn');
  expect(game.scenery.group.children).toContain(mesh);
  expect(game.root.children).toContain(game.scenery.group);
  expect(freed).not.toHaveBeenCalled();
  // (and it can be left again)
  await expect(game.switchCourse('shinjuku')).rejects.toThrow('no data');
  expect(game.keptCourses.map((c) => c.id)).toEqual(['autobahn']);
});

it('calls a town off that is on its way: at once, with what there was of it given back, and the course left is there again', async () => {
  const { game, attach } = fixture();
  vi.stubGlobal('location', { href: 'http://town/' });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry());
  game.keepBudget = 500;
  attach('autobahn', mesh);
  let half: { dispose(): void; physics: { dispose(): void } } | null = null;
  const never = new Promise<never>(() => {});
  Object.assign(game, { async yieldFrame() {} });
  // on a line that brings nothing any more: before its files are there, and with half of the town standing
  for (const stage of ['files', 'streets']) {
    Object.assign(game, { survey: () => ({ track: new Track(COURSES.shinjuku.design), city: stage === 'files' ? never : Promise.resolve({}), assets: Promise.resolve() }) });
    if (stage === 'streets') Object.assign(game, { buildCity: (_: unknown, __: unknown, off: AbortSignal) => {
      game.city = (half = { dispose: vi.fn(), physics: { dispose: vi.fn() } }) as unknown as Game['city'];
      return orOff(never, off);
    } });
    const off = new AbortController(), load = game.switchCourse('shinjuku', off.signal);
    let end = '';
    load.then(() => (end = 'open'), () => (end = 'called off'));
    await new Promise((r) => setTimeout(r, 20));
    expect(end).toBe('');
    off.abort();
    await load.catch(() => {});
    expect(end).toBe('called off');
    await game.switchCourse('autobahn');
    expect([game.course.id, game.city, game.scenery.group.children]).toEqual(['autobahn', null, [mesh]]);
  }
  expect(half!.dispose).toHaveBeenCalledOnce();
  expect(half!.physics.dispose).toHaveBeenCalledOnce();
});

it('lets go of the built shaders that are never found again: a town\'s, and those with nodes made for a course', () => {
  const { game, attach } = fixture();
  const forget = vi.spyOn(threeFixes, 'forgetShaders');
  const street = new THREE.MeshBasicMaterial(), town = { dispose() {}, physics: { dispose() {} } };
  const prop = new THREE.MeshBasicMaterial(), road = new MeshBasicNodeMaterial();
  road.colorNode = color(1, 0, 0);
  game.keepBudget = 0;
  attach('autobahn', ...[prop, road].map((m) => new THREE.Mesh(new THREE.BoxGeometry(), m)));
  game['leaveWorld']();
  attach('shinjuku', new THREE.Mesh(new THREE.BoxGeometry(), street));
  game.city = town as unknown as Game['city'];
  game['leaveWorld']();
  expect(forget.mock.calls.map(([, gone]) => gone)).toEqual([[road], [street]]);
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

it('frees the buffers of the lamps drawn as sprites, which three.js frees only with a geometry, and theirs is everybody\'s', () => {
  const { game, attach } = fixture();
  const held = new Set<object>();
  Object.assign(game.renderer, { _attributes: held });
  const [here, there] = [1, 2].map((x) => buildBeacons([new THREE.Vector3(x, 0, 0)]).object as THREE.Sprite);
  for (const o of [here, there]) for (const a of o.userData.buffers) held.add(a);
  expect(held.size).toBe(2);
  const quad = vi.fn();
  here.geometry.addEventListener('dispose', quad);
  game.keepBudget = 0;
  attach('autobahn', here as unknown as THREE.Mesh);
  game['leaveWorld']();
  expect([...held]).toEqual(there.userData.buffers);
  expect(quad).not.toHaveBeenCalled();
});
