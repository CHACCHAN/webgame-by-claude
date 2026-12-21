import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CAR_SPECS, type CarId } from '../vehicle/carSpecs';
import { CarVisual } from './CarVisual';
import { ensureVehicleModels, releaseUnusedVehicleModels } from './vehicleModels';

// Real GLBs and meshopt geometry, with a closeable stand-in for the browser's decoded pixels.
beforeEach(() => {
  vi.stubGlobal('self', globalThis);
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close: vi.fn() }));
  vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(function (this: GLTFLoader, url: string) {
    const bytes = readFileSync(new URL(`../../../public${url}`, import.meta.url));
    return this.parseAsync(new Uint8Array(bytes).buffer, '');
  });
});
afterEach(() => {
  releaseUnusedVehicleModels();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function visual(id: CarId, bodyColor?: string) {
  return new CarVisual(CAR_SPECS[id], { bodyColor, headlights: false, rideHeight: 0, shadows: false });
}

function mapsOf(v: CarVisual, only?: string) {
  const maps = new Map<string, THREE.Texture>();
  v.root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (only && m.name !== only) continue;
      for (const t of Object.values(m)) if (t instanceof THREE.Texture) maps.set(t.name, t);
    }
  });
  return maps;
}

it('shares identical maps between lines, keeps the signs and paint separate, and reloads after eviction', async () => {
  const id = 'tobu30000', line = { carId: id, color: '#b9184a' } as const;
  await ensureVehicleModels([id, line, 'e231']);
  const a = visual(id), b = visual(id, line.color), other = visual('e231');
  const base = mapsOf(a), branch = mapsOf(b), different = mapsOf(other);
  const side = base.get('side')!;
  expect(side).toBeDefined();
  for (const key of ['side', 'face', 'side_mr', 'face_mr', 'tr_nrm_rubber']) {
    expect(base.get(key)).toBeDefined();
    expect(base.get(key)).toBe(branch.get(key));
  }
  expect(different.get('tr_nrm_rubber')).toBe(branch.get('tr_nrm_rubber'));
  expect(different.get('side')).not.toBe(side);
  expect(base.get('led')).not.toBe(branch.get('led'));
  const image = side.image as ImageBitmap;
  a.dispose();
  releaseUnusedVehicleModels();
  expect(image.close).not.toHaveBeenCalled();
  b.dispose();
  other.dispose();
  releaseUnusedVehicleModels();
  expect(image.close).toHaveBeenCalledTimes(1);
  await ensureVehicleModels([id]);
  const next = visual(id);
  expect(mapsOf(next).get('side')!.image).not.toBe(image);
  next.dispose();
});

it('disposes a tank’s own scrolling copies while another tank continues using the images', async () => {
  await ensureVehicleModels(['type10']);
  const left = visual('type10'), right = visual('type10');
  const a = mapsOf(left, 'track_l'), b = mapsOf(right, 'track_l');
  expect(a.size).toBeGreaterThan(0);
  const copies = [...a.values()].map((t) => {
    expect(t).not.toBe(b.get(t.name));
    expect(t.image).toBe(b.get(t.name)!.image);
    return { dispose: vi.spyOn(t, 'dispose'), image: t.image as ImageBitmap };
  });
  left.dispose();
  left.dispose();
  releaseUnusedVehicleModels();
  for (const { dispose, image } of copies) {
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(image.close).not.toHaveBeenCalled();
  }
  right.dispose();
  releaseUnusedVehicleModels();
  for (const { image } of copies) expect(image.close).toHaveBeenCalledTimes(1);
});
