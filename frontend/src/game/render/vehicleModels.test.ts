import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Game, type RaceConfig } from '../Game';
import { Track } from '../track/Track';
import { COURSES } from '../track/courses';
import { PhysicsWorld } from '../vehicle/PhysicsWorld';
import { COLORS } from '../vehicle/paints';
import { trainCars } from '../vehicle/trains';
import { buildTrain, trainFaceZ } from './TrainModel';
import { CAR_SPECS } from '../vehicle/carSpecs';
import { ensureVehicleModels, onModelWait, vehicleModelReady } from './vehicleModels';

// Run Game's vehicle paths without scenery, network or a GPU. A GLB identifies itself on the clone too, so a
// passing check of the selected colour alone can't hide a base train standing in for another line.
vi.mock('./textures', () => ({ makeSmokeTexture: () => new THREE.Texture() }));
vi.mock('./surfaceTextures', () => ({ loadSurfaceTextures: async () => {} }));
vi.mock('./props', () => ({ loadProps: async () => {} }));
vi.mock('./carAssets', () => ({ loadCarTemplates: (ids: string[]) => Promise.all(ids.map(request)) }));
vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(async (url) => {
  const key = url.split('/').pop()!.replace('.glb', '');
  await request(key);
  const scene = new THREE.Group();
  if (key.startsWith('f15') || key === 'su47') {
    scene.name = key;
    scene.add(Object.assign(new THREE.Group(), { name: 'body' }));
  } else if (!broken.has(key)) {
    for (let k = 0; k < 3; k++) {
      const car = new THREE.Group();
      car.name = 'car' + k;
      const body = new THREE.BoxGeometry(3, 6, key === 'e231-tozai' ? 22 : 20);
      car.add(Object.assign(new THREE.Mesh(body, new THREE.MeshStandardMaterial()), { name: key }));
      scene.add(car);
    }
  }
  return { scene } as GLTF;
});

const seen: string[] = [];
const held = new Map<string, Promise<void>>();
const broken = new Set(['e233-keiyo', 'e5-h5', 'e5']);
function hold(key: string) {
  let release!: () => void;
  held.set(key, new Promise<void>((resolve) => { release = resolve; }));
  return release;
}
async function request(key: string) {
  seen.push(key);
  await held.get(key);
}
const until = (f: () => boolean) => vi.waitUntil(f, { interval: 5, timeout: 3000 });
const ghost = { data: { intervalMs: 50, frames: [] }, label: '', timeMs: 0, carId: 'e231' as const };

describe('vehicle delivery', () => {
  let game: Game;
  beforeAll(async () => {
    vi.stubGlobal('window', new EventTarget());
    const renderer = { library: { getLightNodeClass: () => true } };
    game = new Game(renderer as unknown as Game['renderer'], new THREE.Scene(), new THREE.PerspectiveCamera(), { shadows: false, shadowMapSize: 512 } as Game['quality']);
    Object.assign(game, {
      survey: () => null, buildWorld: async () => {}, env: { preset: { lampsOn: 1 } }, terrain: { heightAt: () => 0 },
    });
    game.compileScene = async () => {};
    await game.load('edwards', 'night');
    game.course = COURSES.edwards;
    game.track = new Track(game.course.design);
    game.physics = new PhysicsWorld(game.track);
  });
  afterAll(() => {
    game.dispose();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('opens with only the attract car, with no catalogue sweep', () => {
    expect(game.phase).toBe('attract');
    expect(seen).toEqual(['shiden']);
  });

  it('starts directly in the chosen line, waiting for both the player and a same-series base ghost', async () => {
    const release = hold('e231-tozai');
    game.startRace({ mode: 'ghost', carId: 'e231', color: '#00b2e5', ghost });
    await until(() => game.vehicleReady('e231'));
    expect(game.vehicleReady('e231', '#00b2e5')).toBe(false);
    expect(game.phase).not.toBe('countdown');
    release();
    await until(() => game.phase === 'countdown');
    expect(game.root.getObjectByName('e231-tozai')).toBeDefined();
    expect(game.root.getObjectByName('e231')).toBeDefined();
    expect(game.chase.profile.front.ahead).toBeCloseTo(11 - trainCars(CAR_SPECS.e231.train!)[0].bogies / 2 + 0.1);
    expect(seen.filter((s) => s === 'e231-tozai')).toHaveLength(1);
  });

  it('prepares the Edwards rival and selected jet, without a hidden ghost or unused two-seater', async () => {
    game.showGhost = false;
    await game.prepareRace({ mode: 'rival', carId: 'f15j', rivalLevel: 'ace', ghost: { ...ghost, carId: 'l0' } });
    expect(game.vehicleReady('f15j')).toBe(true);
    expect(game.vehicleReady('f15c')).toBe(true);
    expect(seen).toContain('f15c');
    expect(seen).not.toContain('f15j-dj');
    expect(seen).not.toContain('f15c-d');
    expect(seen).not.toContain('l0');
  });

  it('keeps the latest paint when an earlier garage load finishes last, and skips intervening paints', async () => {
    const release = hold('e235-sobu');
    game.showGarage('e235', '#0067c0');
    await until(() => seen.includes('e235-sobu'));
    game.setGarageColor('#9acd32');
    game.setGarageColor('#ffd400');
    await until(() => !game.garageLoading);
    release();
    await until(() => game.vehicleReady('e235', '#0067c0'));
    expect(game.root.getObjectByName('e235-chuosobu')).toBeDefined();
    expect(game.root.getObjectByName('e235-sobu')).toBeUndefined();
    expect(seen).not.toContain('e235');
    game.setGarageColor('#0067c0');
    await until(() => !game.garageLoading);
    expect(game.root.getObjectByName('e235-sobu')).toBeDefined();
    expect(seen.filter((s) => s === 'e235-sobu')).toHaveLength(1);
  });

  it('fetches the next train during a stale compile but only builds it once that compile settles', async () => {
    const release = hold('compile');
    const compiled: string[] = [];
    game.compileObject = async (o) => {
      const name = o.getObjectByName('car0')!.children[0].name;
      compiled.push(name);
      if (name === 'e231-sobu') await held.get('compile');
    };
    try {
      game.showGarage('e231', '#ffd400');
      await until(() => compiled.length > 0);
      game.setGarageColor('#339999');
      await until(() => game.vehicleReady('e231', '#339999'));
      expect(compiled).toEqual(['e231-sobu']);
      release();
      await until(() => !game.garageLoading);
      expect(compiled).toEqual(['e231-sobu', 'e231-joban']);
      expect(game.root.getObjectByName('e231-joban')).toBeDefined();
      expect(game.root.getObjectByName('e231-sobu')).toBeUndefined();
    } finally {
      release();
      game.compileObject = null;
    }
  });

  it('shares a load across lobby refreshes and the start, and awaits the peers’ actual paints', async () => {
    const release = hold('e233-saikyo');
    const entry = { slot: 1, browsing: false, carId: 'e233' as const, livery: '#009944' };
    game.showLobby([entry]);
    game.showLobby([entry]);
    expect(game.lobbyState?.[0].pending).toBe('e233');
    await until(() => seen.includes('e233-saikyo'));
    game.showLobby([{ ...entry, livery: '#00b2e5' }]);
    await until(() => !game.lobbyState?.[0].pending);
    expect(game.root.getObjectByName('e233-keihin')).toBeDefined();
    const cfg: RaceConfig = {
      mode: 'online', carId: 'f15j', color: COLORS.f15j[1],
      online: { slot: 0, startAt: 10, peers: [
        { ...entry, id: 1, name: '', color: entry.livery },
        { slot: 2, id: 2, name: '', carId: 'f15c', color: COLORS.f15c[1].toUpperCase() },
      ] },
    };
    // Name tags are the only canvas operation in this headless race.
    const pen = { measureText: () => ({ width: 10 }), beginPath() {}, roundRect() {}, fill() {}, fillRect() {}, fillText() {} };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });
    game.startRace(cfg);
    await until(() => game.vehicleReady('f15c', COLORS.f15c[1]));
    expect(game.phase).toBe('garage');
    expect(game.root.getObjectByName('e233-saikyo')).toBeUndefined();
    release();
    await until(() => game.phase === 'countdown');
    expect(game.root.getObjectByName('e233-saikyo')).toBeDefined();
    expect(game.root.getObjectByName('e233-keihin')).toBeUndefined();
    expect(seen.filter((s) => s === 'e233-saikyo')).toHaveLength(1);
    expect(seen).not.toContain('e233');
    expect(game.root.getObjectByName('f15j-dj')).toBeDefined();
    expect(game.root.getObjectByName('f15c-d')).toBeDefined();
  });

  it('falls back once to the base train with its own cab, then to procedural geometry if both files fail', async () => {
    const line = { carId: 'e233' as const, color: '#d81c42' };
    const before = seen.length;
    await ensureVehicleModels([line]);
    await ensureVehicleModels([line]);
    expect(seen.slice(before)).toEqual(['e233-keiyo', 'e233']);
    expect(trainFaceZ('e233', 2.55, 'e233-keiyo')).toBeCloseTo(10);
    expect(buildTrain(CAR_SPECS.e233, { bodyColor: line.color }).root.getObjectByName('e233')).toBeDefined();
    const h5 = { carId: 'e5' as const, color: '#7a5aa6' };
    await ensureVehicleModels([h5]);
    expect(vehicleModelReady(h5)).toBe(true);
    expect(buildTrain(CAR_SPECS.e5, { bodyColor: h5.color }).train.cars).toHaveLength(3);
  });

  it('drops the last garage vehicle and its hull on leaving, then frames the lobby and the returning vehicle anew', async () => {
    game.showGarage('e231');
    await until(() => !game.garageLoading);
    game['garageCamera'](0);
    const shown = game['garageFitFor'].car;
    expect(shown?.spec.id).toBe('e231');
    game['garageHull'] = new Float32Array(3);
    game.showLobby([{ slot: 0, browsing: false, carId: 'e231' }]);
    expect(game['garageHull']).toBeNull();
    expect(game['garageFitFor'].car).toBeNull();
    game['garageCamera'](0);
    expect(game['garageFitFor'].frame).toBe(game.garageFraming);
    game.showGarage('e231');
    await until(() => !game.garageLoading);
    game['garageCamera'](0);
    expect(game['garageFitFor'].car).toBe(game['garageCar']);
    expect(game['garageFitFor'].car).not.toBe(shown);
  });

  it('bounds downloads, serves the selected car next, drops obsolete queued work and clears the loading mark', async () => {
    const busy: number[] = [];
    const off = onModelWait((n) => busy.push(n));
    const releases = ['hayate', 's15', 'r34'].map(hold);
    const before = seen.length;
    const traffic = ensureVehicleModels(['hayate', 's15', 'r34', 'u9'], { background: true });
    let stale = false;
    const skipped = ensureVehicleModels(['su7'], { stale: () => stale });
    stale = true;
    const selected = ensureVehicleModels(['supra', 'supra']);
    expect(seen.slice(before)).toEqual(['hayate', 's15', 'r34']);
    releases[0]();
    await selected;
    releases.forEach((release) => release());
    await Promise.all([traffic, skipped]);
    off();
    expect(seen.slice(before)).toEqual(['hayate', 's15', 'r34', 'supra', 'u9']);
    expect(busy.at(-1)).toBe(0);
    expect(vehicleModelReady('su7')).toBe(false);
  });

  it('keeps a live train through cache turnover and can fetch an evicted one again', async () => {
    const line = { carId: 'jr209' as const, color: '#f26622' };
    await ensureVehicleModels([line, 'tobu30000']);
    const rig = buildTrain(CAR_SPECS.jr209, { bodyColor: line.color });
    await ensureVehicleModels(['keikyu1000', 'tobu50000', 'tobu80000', 'tobu90000', 'l0']);
    await until(() => !vehicleModelReady('tobu30000'));
    expect(vehicleModelReady(line)).toBe(true);
    expect(rig.root.getObjectByName('jr209-nambu')).toBeDefined();
    await ensureVehicleModels(['tobu30000']);
    expect(seen.filter((s) => s === 'tobu30000')).toHaveLength(2);
    expect(vehicleModelReady('tobu30000')).toBe(true);
  });
});
