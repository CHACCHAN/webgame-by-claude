import * as THREE from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { qualityProfile } from '../../store/settings';
import { Game } from '../Game';
import { COURSES } from '../track/courses';
import * as terrain from '../track/terrainJob';
import * as physics from '../vehicle/PhysicsWorld';
import * as autobahn from './autobahnTraffic';
import * as cars from './carAssets';
import * as environment from './Environment';
import * as parked from './parkedJets';
import * as service from './airfieldService';
import * as props from './props';
import * as roadside from './roadsideModels';
import * as surfaces from './surfaceTextures';
import * as traffic from './trafficModels';
import * as scenery from './TrackScenery';
import * as plants from './vegetation';

vi.mock('./textures', () => ({ makeSmokeTexture: () => new THREE.Texture() }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('overlaps the first downloads with physics and layout, waits before placement, and skips kept worlds', async () => {
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('Worker', undefined);
  const renderer = { backend: { isWebGPUBackend: true }, library: { getLightNodeClass: () => true } };
  const game = new Game(renderer as unknown as Game['renderer'], new THREE.Scene(), new THREE.PerspectiveCamera(), qualityProfile('medium', 1));
  game.keepBudget = 500;
  Object.assign(game, { showWorld: () => {}, startAttract: () => {}, compileScene: async () => {} });
  const init = vi.spyOn(physics, 'initRapier');
  const survey = vi.spyOn(terrain, 'buildTerrainParallel').mockResolvedValue({} as Game['terrain']);
  const models = vi.spyOn(cars, 'loadCarTemplates').mockResolvedValue([]);
  const motorway = vi.spyOn(autobahn, 'loadMotorway').mockResolvedValue(undefined), standing = vi.spyOn(traffic, 'loadTrafficModels').mockResolvedValue();
  const jets = vi.spyOn(parked, 'loadParkedJets').mockResolvedValue();
  const trucks = vi.spyOn(service, 'loadServiceVehicles').mockResolvedValue();
  const verge = vi.spyOn(roadside, 'loadRoadsideModels').mockResolvedValue();
  const plantsLoad = vi.spyOn(plants, 'loadVegetation').mockResolvedValue();
  const rocks = vi.spyOn(surfaces, 'loadRockPhotos').mockResolvedValue();
  const pictures = vi.spyOn(surfaces, 'loadSurfaceTextures').mockResolvedValue();
  let release!: () => void;
  const objects = vi.spyOn(props, 'loadProps').mockResolvedValue().mockReturnValueOnce(new Promise<void>((resolve) => { release = resolve; }));
  vi.spyOn(environment, 'buildEnvironment').mockImplementation(() => ({ group: new THREE.Group(), holdParts() {}, dispose() {} }) as unknown as Game['env']);
  const place = vi.spyOn(scenery, 'buildScenery').mockImplementation(() => {
    const group = new THREE.Group();
    for (const name of ['road', 'terrain-near']) group.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry()), { name }));
    return { group, lamps: [] } as unknown as Game['scenery'];
  });
  const loading = game.load('oboro-downhill', 'night');
  await vi.waitUntil(() => !!game.physics, { interval: 10, timeout: 4000 });
  expect(game.line).toBeDefined();
  for (const load of [models, objects, pictures, verge, plantsLoad]) {
    expect(load.mock.invocationCallOrder[0]).toBeLessThan(init.mock.invocationCallOrder[0]);
  }
  expect(pictures.mock.invocationCallOrder[0]).toBeLessThan(survey.mock.invocationCallOrder[0]);
  expect(pictures).toHaveBeenCalledWith(COURSES['oboro-downhill'], 1, true, null);
  expect(models).toHaveBeenCalledExactlyOnceWith(['shiden']);
  expect(motorway).not.toHaveBeenCalled();
  expect(jets).not.toHaveBeenCalled();
  expect(rocks).toHaveBeenCalledOnce(); // all cover species missing from the stub
  expect(place).not.toHaveBeenCalled();
  release();
  await loading;
  const first = game.scenery;
  // The garage may still be holding the group it last checked for roadside occluders.
  game['garageOccludersScenery'] = first.group;
  game['garageOccluders'] = [];
  vi.stubGlobal('Worker', class {});
  await game.switchCourse('autobahn');
  expect(survey.mock.invocationCallOrder[1]).toBeLessThan(pictures.mock.invocationCallOrder[1]);
  expect(motorway).toHaveBeenCalledExactlyOnceWith(true);
  expect(models).toHaveBeenCalledExactlyOnceWith(['shiden']);
  expect(pictures).toHaveBeenLastCalledWith(COURSES.autobahn, 1, true, null);
  expect(verge).toHaveBeenCalledOnce();
  await game.switchCourse('oboro-downhill');
  expect(game.scenery).toBe(first);
  expect(game['garageOccludersScenery']).toBe(first.group);
  for (const step of [survey, objects, pictures, place]) expect(step).toHaveBeenCalledTimes(2);
  await game.switchCourse('edwards');
  expect(jets).toHaveBeenCalledOnce();
  expect(trucks).toHaveBeenCalledOnce();
  expect(verge).toHaveBeenCalledOnce();
  game.releaseKept();
  expect(game['garageOccludersScenery']).toBeNull();
  expect(game['garageOccluders']).toBeNull();
  await game.switchCourse('oboro-downhill');
  expect(game.scenery).not.toBe(first);
  expect(pictures).toHaveBeenLastCalledWith(COURSES['oboro-downhill'], 1, true, null);
  await game.switchCourse('kirifuri-lakeside');
  expect(standing).not.toHaveBeenCalled(); // no parked cars on medium
  game.quality.surfaceDetail = 2;
  await game.switchCourse('tenrou-skyline');
  expect(standing).not.toHaveBeenCalled();
  await game.switchCourse('kirifuri-lakeside');
  expect(standing).toHaveBeenCalledExactlyOnceWith(['raijin', 'r34']);
  expect(models).toHaveBeenCalledExactlyOnceWith(['shiden']);
  game.releaseKept();
  game.quality.surfaceDetail = 0;
  await game.switchCourse('edwards');
  expect(trucks).toHaveBeenCalledOnce();
  expect(jets).toHaveBeenCalledOnce();
  game.dispose();
});
