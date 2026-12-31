import { fileURLToPath } from 'node:url';
import { readFileSync, readdirSync } from 'node:fs';
import sharp from 'sharp';
import { Texture, TextureLoader, RepeatWrapping, SRGBColorSpace } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { TRAIN_INFO, TRAIN_ORDER, trainCars } from '../vehicle/trains';
import { hasSaloonGlass, saloon, saloonEnds } from './trainInterior';

describe('light through the passenger windows', () => {
  it('selects the side and any separate door bays in every car of every line', () => {
    const path = new URL('../../../public/models/trains/', import.meta.url);
    for (const file of readdirSync(path).filter(name => name.endsWith('.glb'))) {
      const data = readFileSync(new URL(file, path));
      const gltf: {
        nodes: { name: string; mesh?: number; children?: number[] }[];
        meshes: { primitives: { material: number }[] }[];
        materials: { name: string }[];
      } = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)));
      function count(index: number): number {
        const { mesh, children } = gltf.nodes[index];
        const own = mesh === undefined ? [] : gltf.meshes[mesh].primitives;
        return (children ?? []).reduce((n, child) => n + count(child), 0)
          + own.filter(p => hasSaloonGlass(gltf.materials[p.material].name)).length;
      }
      for (const name of ['car0', 'car1', 'car2']) {
        expect(count(gltf.nodes.findIndex(n => n.name === name)), file + ' ' + name).toBe(file.startsWith('e235') ? 2 : 1);
      }
    }
  });

  it('keeps all three saloons inside the couplers, mirrored at the driving ends', () => {
    for (const id of TRAIN_ORDER) {
      const t = TRAIN_INFO[id];
      for (const [k, c] of trainCars(t).entries()) {
        const nose = c.bogies / 2 + c.front;
        const { x, y } = saloonEnds(id, k);
        expect(x).toBeGreaterThan(nose - c.length);
        expect(y).toBeLessThan(nose);
        expect(y - x).toBeGreaterThan(4);
        expect(x).toBe(-saloonEnds(id, 2 - k).y);
        expect(Math.abs(saloon(id, k, t.width).w)).toBe(t.width);
      }
    }
  });

  it('registers the opposite leaves with the Blender door centres, including the shorter cab bay', () => {
    const doors = {
      jr209: [2.47, 7.41], e231: [2.47, 6.96], 'e231-kinkou': [2.47, 6.08], e233: [2.47, 6.09], e235: [2.47, 6.08],
      keikyu1000: [0, 5.405], tobu50000: [2.42, 7.25], tobu90000: [2.41, 7.23],
    };
    for (const [key, points] of Object.entries(doors)) {
      const id = key.split('-')[0];
      for (const k of [0, 2]) {
        const layout = saloon(id, k, 3);
        const ends = saloonEnds(id, k, key);
        for (const z of points) {
          const n = (k === 2 ? -z : z) * layout.x;
          const u = n + layout.y + Math.max(n - 0.5, 0) * ends.z - Math.max(-n - 0.5, 0) * ends.w;
          expect(Math.abs(u - Math.round(u)) / layout.x).toBeLessThan(0.01);
        }
      }
    }
  });

  it('puts a seat row at the first and last window of each high-speed car', () => {
    for (const [id, first, count] of [
      ['l0', [0.46, 6.42, -0.46], [5, 17, 5]],
      ['e5', [-3.25, 6.60, 3.90], [6, 17, 6]],
    ] as const) {
      for (const k of [0, 1, 2]) {
        const row = saloon(id, k, TRAIN_INFO[id].width);
        expect(row.w).toBeLessThan(0);
        const last = first[k] + (k === 2 ? 1 : -1) * (count[k] - 1) * (id === 'l0' ? 0.84 : k === 2 ? 1.07 : 1.04);
        for (const z of [first[k], last]) {
          const { x, y } = saloonEnds(id, k);
          expect(z).toBeGreaterThan(x);
          expect(z).toBeLessThan(y);
          const seat = (z * row.x + row.y) * 4 - 0.5;
          expect(seat).toBeCloseTo(Math.round(seat));
        }
      }
    }
  });

  it('has opaque walls and clear gaps in both sets of fittings', async () => {
    const file = fileURLToPath(new URL('../../../public/textures/train-interior.webp', import.meta.url));
    const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height, info.channels]).toEqual([512, 1024, 4]);
    const size = 512 * 256 * 4;
    for (let i = 0; i < 4; i++) {
      let empty = 0, solid = 0;
      for (let j = i * size + 3; j < (i + 1) * size; j += 4) {
        if (data[j] === 0) empty++;
        if (data[j] === 255) solid++;
      }
      expect(solid).toBeGreaterThan(512);
      if (i % 2) expect(empty).toBeGreaterThan(512 * 100);
      else expect(empty).toBe(0);
    }
  });

  it('queues only one sheet and lets a slow request finish after the first model', async () => {
    const module = await import('./trainInterior');
    const image = new Texture<HTMLImageElement>();
    const loader = vi.spyOn(TextureLoader.prototype, 'load').mockReturnValue(image);
    vi.stubGlobal('document', { createElementNS: vi.fn() });
    try {
      expect(module.loadSaloon()).toBeUndefined();
      module.loadSaloon();
      expect(module.saloonMap).toBeUndefined();
      expect(loader).toHaveBeenCalledOnce();
      loader.mock.calls[0][1]!(image);
      await Promise.resolve();
      expect(module.saloonMap).toBe(image);
      expect(image.flipY).toBe(false);
      expect(image.wrapS).toBe(RepeatWrapping);
      expect(image.colorSpace).toBe(SRGBColorSpace);
    } finally {
      loader.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
