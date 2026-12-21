import * as THREE from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { makeAsphaltNormal, makeConcreteTexture, makeGroundDetail, makeGroundNormal, makeRoadTexture } from './textures';

afterEach(() => { vi.unstubAllGlobals(); });

it('reuses fixed low images but gives every course its own sampling state and texture lifetime', () => {
  let draws = 0;
  const pixels = (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
  const createElement = () => {
    const ctx = {
      createImageData: pixels, getImageData: (_x: number, _y: number, w: number, h: number) => pixels(w, h),
      putImageData() { draws++; }, drawImage() {}, createLinearGradient: () => ({ addColorStop() {} }),
      fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, isContextLost: () => false,
    };
    return { getContext: () => ctx };
  };
  vi.stubGlobal('document', { createElement });
  const create = () => [makeRoadTexture(), makeAsphaltNormal(), makeGroundDetail(), makeGroundNormal(),
    makeConcreteTexture(false), makeConcreteTexture(true)];
  const first = create();
  expect(new Set(first.map(t => t.image)).size).toBe(6);
  const count = draws;
  for (const t of first) {
    t.repeat.set(2, 3);
    t.dispose();
  }
  const next = create();
  expect(draws).toBe(count);
  next.forEach((t, i) => {
    expect(t.image).toBe(first[i].image);
    expect(t.source).not.toBe(first[i].source);
    expect(t.repeat.toArray()).toEqual([1, 1]);
    expect(t.colorSpace).toBe(first[i].colorSpace);
    expect(t.minFilter).toBe(THREE.LinearMipmapLinearFilter);
  });
  const photo = createElement() as unknown as HTMLCanvasElement;
  expect(makeConcreteTexture(false, photo).image).not.toBe(first[4].image);
  expect(makeConcreteTexture(false).image).toBe(first[4].image);
  const image = next[2].image as ReturnType<typeof createElement>;
  image.getContext().isContextLost = () => true;
  expect(makeGroundDetail().image).not.toBe(image);
});
