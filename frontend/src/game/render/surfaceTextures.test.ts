import { afterEach, expect, it, vi } from 'vitest';
import { COURSES } from '../track/courses';
import { layerTexture, layersLoaded, loadSurfaceTextures } from './surfaceTextures';

afterEach(() => vi.unstubAllGlobals());

it('a picture that did not come the first time is drawn once it has: its layer was made without it', async () => {
  let down = true;
  vi.stubGlobal('fetch', async (src: string) => (down && src.includes('concrete_c') ? { ok: false } : { ok: true, blob: async () => ({ src }) }));
  vi.stubGlobal('createImageBitmap', async ({ src }: { src: string }) => ({ src, width: 1024, height: 1024, close() {} }));
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const town = Object.values(COURSES).find((c) => c.style === 'city')!;
  // the free mode's town takes its layers whatever has come of them (`city/surfaces.ts`)
  await loadSurfaceTextures(town, 3, true);
  expect(layersLoaded()).toBe(false);
  const layer = layerTexture('concrete_c'), gravel = layerTexture('gravel_c');
  expect(layer.image).toBeFalsy();
  const before = { version: layer.version, gravel: gravel.version };
  down = false;
  await loadSurfaceTextures(town, 3, true);
  expect(layersLoaded()).toBe(true);
  // the same texture (the materials made with it hold it), with its picture now
  expect(layerTexture('concrete_c')).toBe(layer);
  expect(layer.image).toMatchObject({ width: 1024 });
  expect(layer.version).toBeGreaterThan(before.version);
  expect(layer.flipY).toBe(false);
  expect(gravel.version).toBe(before.gravel);
});
