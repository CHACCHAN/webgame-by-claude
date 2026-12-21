import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CAR_SPECS } from '../vehicle/carSpecs';
import { COLORS } from '../vehicle/paints';
import { CarVisual } from './CarVisual';
import { trainFaceZ } from './TrainModel';
import { ensureVehicleModels, releaseUnusedVehicleModels, vehicleModelReady } from './vehicleModels';
import { ATTRACT_CAR, prepareVehicleTemplates, releaseVehicleTemplate, useVehicleTemplate, VehicleTemplates } from './vehicleCache';

function model() {
  const image = { width: 512, height: 512, close: vi.fn() };
  const texture = new THREE.Texture();
  texture.image = image;
  const dispose = vi.fn();
  texture.addEventListener('dispose', dispose);
  const scene = new THREE.Group();
  // The same texture in several slots, including a material array.
  const material = new THREE.MeshStandardMaterial({ roughnessMap: texture, metalnessMap: texture });
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), [material, material]));
  return { scene, texture, dispose, close: image.close };
}

const room = ['e231', 'e233', 'e235', 'jr209', 'tobu30000'];
const templates = new VehicleTemplates();
function turnover() {
  for (const key of room) templates.set(key, model().scene);
  vi.runAllTimers();
}

describe('vehicle template lifetimes', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => {
    vi.runAllTimers();
    releaseUnusedVehicleModels();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('keeps the title, recent models and each live clone, then releases even when disposed roots stay reachable', () => {
    const title = model(), train = model();
    templates.set(ATTRACT_CAR, title.scene);
    templates.set('l0', train.scene);
    const player = new THREE.Group(), ghost = new THREE.Group();
    useVehicleTemplate(train.scene, player);
    useVehicleTemplate(train.scene, ghost);
    turnover();
    releaseVehicleTemplate(player);
    releaseVehicleTemplate(player);
    vi.runAllTimers();
    expect(templates.has('l0')).toBe(true);
    expect(train.close).not.toHaveBeenCalled();
    expect(train.dispose).not.toHaveBeenCalled();
    releaseVehicleTemplate(ghost);
    vi.runAllTimers();
    expect(templates.has('l0')).toBe(false);
    expect(train.dispose).toHaveBeenCalledTimes(1);
    expect(train.close).toHaveBeenCalledTimes(1);
    expect(title.close).not.toHaveBeenCalled();
    for (const key of room) expect(templates.has(key)).toBe(true);
  });

  it('retires only the old generation when the same file is registered again during a compile', () => {
    const old = model(), next = model(), compiling = new THREE.Group();
    templates.set('e231', old.scene);
    useVehicleTemplate(old.scene, compiling);
    templates.set('e231', next.scene);
    vi.runAllTimers();
    expect(old.close).not.toHaveBeenCalled();
    releaseVehicleTemplate(compiling);
    vi.runAllTimers();
    expect(old.close).toHaveBeenCalledTimes(1);
    expect(templates.get('e231')).toBe(next.scene);
    expect(next.close).not.toHaveBeenCalled();
  });

  it('closes the bitmap only after the last texture and its last template leave', () => {
    const a = model(), b = model();
    const copy = a.texture.clone();
    const dispose = vi.fn();
    copy.addEventListener('dispose', dispose);
    b.scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map: copy, normalMap: a.texture })));
    templates.set('e5', a.scene);
    templates.set('e5-h5', b.scene);
    const root = new THREE.Group();
    useVehicleTemplate(b.scene, root);
    turnover();
    expect(templates.has('e5')).toBe(false);
    expect(a.dispose).not.toHaveBeenCalled();
    expect(a.close).not.toHaveBeenCalled();
    releaseVehicleTemplate(root);
    vi.runAllTimers();
    expect(a.dispose).toHaveBeenCalledTimes(1);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(a.close).toHaveBeenCalledTimes(1);
  });

  it('pins overlapping race requests until both settle and orders the cache by selection, not by completion', () => {
    const endA = prepareVehicleTemplates(['e5']);
    const endB = prepareVehicleTemplates(['e5', 'tobu90000']);
    turnover();
    const last = model();
    templates.set('e5', last.scene);
    endA();
    vi.runAllTimers();
    expect(last.close).not.toHaveBeenCalled();
    endB();
    expect(templates.get('e5')).toBe(last.scene);
    vi.runAllTimers();
    expect(last.close).toHaveBeenCalledTimes(1);
    for (const key of room) expect(templates.has(key)).toBe(true);
  });

  it('gives back only idle models on memory pressure, including a recent one', () => {
    const title = model(), active = model(), waiting = model(), idle = model();
    templates.set(ATTRACT_CAR, title.scene);
    templates.set('e5', active.scene);
    templates.set('e235', waiting.scene);
    templates.set('jr209', idle.scene);
    const rig = new THREE.Group();
    useVehicleTemplate(active.scene, rig);
    const finish = prepareVehicleTemplates(['e235']);
    releaseUnusedVehicleModels();
    expect(idle.close).toHaveBeenCalledTimes(1);
    for (const item of [active, title, waiting]) expect(item.close).not.toHaveBeenCalled();
    finish();
    releaseVehicleTemplate(rig);
    releaseUnusedVehicleModels();
    for (const item of [active, waiting]) expect(item.close).toHaveBeenCalledTimes(1);
    expect(title.close).not.toHaveBeenCalled();
  });

  it('releases images of a malformed train and uses the base of the same series', async () => {
    const invalid = model();
    const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(async (url) => {
      if (url.endsWith('e231-sobu.glb')) return { scene: invalid.scene } as GLTF;
      const scene = new THREE.Group();
      for (let i = 0; i < 3; i++) scene.add(Object.assign(new THREE.Group(), { name: 'car' + i }));
      return { scene } as GLTF;
    });
    const line = { carId: 'e231' as const, color: '#ffd400' };
    await ensureVehicleModels([line]);
    expect(load).toHaveBeenCalledTimes(2);
    expect(vehicleModelReady(line)).toBe(true);
    expect(invalid.close).toHaveBeenCalledTimes(1);
    expect(invalid.dispose).toHaveBeenCalledTimes(1);
  });

  it('shares cab measurements and geometry with a ghost, then measures the reloaded train afresh', async () => {
    const id = 'tobu90000';
    let length = 20;
    const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(async () => {
      const scene = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const car = new THREE.Group();
        car.name = 'car' + i;
        car.add(new THREE.Mesh(new THREE.BoxGeometry(3, 8, length), new THREE.MeshStandardMaterial()));
        scene.add(car);
      }
      return { scene } as GLTF;
    });
    const measure = vi.spyOn(THREE.Raycaster.prototype, 'intersectObjects');
    const make = (ghost = false) => new CarVisual(CAR_SPECS[id], { rideHeight: 0, headlights: false, shadows: true, ghost });
    await ensureVehicleModels([id]);
    const player = make();
    expect(trainFaceZ(id, 2.55)).toBeCloseTo(10);
    expect(measure).toHaveBeenCalled();
    measure.mockClear();
    const ghost = make(true);
    expect(measure).not.toHaveBeenCalled();
    expect(ghost.rig.anchors.headlights).toEqual(player.rig.anchors.headlights);
    expect(ghost.rig.anchors.headlights[0]).not.toBe(player.rig.anchors.headlights[0]);
    const box = player.root.getObjectByName('car0')!.children[0] as THREE.Mesh;
    const dispose = vi.spyOn(box.geometry, 'dispose');
    turnover();
    player.dispose();
    player.dispose();
    vi.runAllTimers();
    expect(dispose).not.toHaveBeenCalled();
    expect(vehicleModelReady(id)).toBe(true);
    ghost.dispose();
    vi.runAllTimers();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(vehicleModelReady(id)).toBe(false);
    length = 22;
    await ensureVehicleModels([id]);
    const reloaded = make();
    expect(load).toHaveBeenCalledTimes(2);
    expect(measure).toHaveBeenCalled();
    expect(trainFaceZ(id, 2.55)).toBeCloseTo(11);
    expect(reloaded.rig.anchors.headlights[0].z).toBeCloseTo(11.015);
    reloaded.dispose();
  });

  it('requests the two-seat fighter alone, and refetches an evicted fallback without retrying a broken variant', async () => {
    const seen: string[] = [];
    vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(async (url) => {
      seen.push(url);
      if (url.endsWith('f15c-d.glb')) throw new Error('missing');
      return { scene: new THREE.Group() } as GLTF;
    });
    const good = { carId: 'f15j' as const, color: COLORS.f15j[1] };
    const missing = { carId: 'f15c' as const, color: COLORS.f15c[1] };
    await ensureVehicleModels([good]);
    expect(seen).toEqual(['/models/jets/f15j-dj.glb']);
    await ensureVehicleModels([missing]);
    expect(vehicleModelReady(missing)).toBe(true);
    turnover();
    expect(vehicleModelReady(missing)).toBe(false);
    await ensureVehicleModels([missing]);
    expect(seen.slice(1)).toEqual(['/models/jets/f15c-d.glb', '/models/jets/f15c.glb', '/models/jets/f15c.glb']);
  });
});
