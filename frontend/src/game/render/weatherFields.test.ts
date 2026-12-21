import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { generators, SIDE, type Field } from './weatherFields';
import { weatherTexture } from './weatherTextures';
import { CLOUD_SIDE, CLOUD_DEPTH } from './cloudVolume';
import { gpuBytes } from './gpuBytes';
import { WATER_F0 } from './waterSurface';
import { surveyLandscape } from './landscape';
import { SHADE_SIZE, shadeScene } from './farShade';

const fields: Field[] = ['clouds', 'waves', 'beads'];

describe('the atmosphere and water tiles', () => {
  it('keeps one repeating 3D bank, with open top and bottom and more direct light under the higher sun', () => {
    const bank = weatherTexture('sky');
    expect(bank).toBeInstanceOf(THREE.Data3DTexture);
    expect(weatherTexture('sky')).toBe(bank);
    expect(bank.wrapS).toBe(THREE.RepeatWrapping);
    expect(bank.wrapT).toBe(THREE.RepeatWrapping);
    expect(bank.minFilter).toBe(THREE.LinearFilter);
    expect(bank.generateMipmaps).toBe(false);
    const n = CLOUD_SIDE, area = n * n, size = area * CLOUD_DEPTH;
    const data = generators.sky();
    expect(data.length).toBe(size * 4);
    expect(data.every((v, i) => v === bank.image.data![i])).toBe(true);
    const material = Object.assign(new THREE.MeshBasicMaterial(), { bank });
    const dome = new THREE.Mesh(new THREE.BufferGeometry(), material);
    expect(gpuBytes(dome, dome.clone())).toBe(data.byteLength);
    let cover = 0, low = 0, high = 0, boundary = 0, wall = 0, next = 0;
    for (let k = 0; k < size; k++) {
      const i = k * 4;
      if (k < area && data[i + 3] < 160) cover++;
      if (k < area || k >= size - area) boundary += data[i];
      low += data[i] * data[i + 1];
      high += data[i] * data[i + 2];
      // Both the density and its light must wrap even for grazing sunlight.
      for (let c = 0; c < 4; c++) {
        const j = i + c;
        if (k % n === 0) wall += Math.abs(data[j] - data[j + 4 * (n - 1)]);
        else next += Math.abs(data[j] - data[j - 4]);
        if (k % area < n) wall += Math.abs(data[j] - data[j + 4 * (area - n)]);
        else next += Math.abs(data[j] - data[j - n * 4]);
      }
    }
    expect(boundary).toBe(0);
    expect(cover / area).toBeGreaterThan(0.30);
    expect(cover / area).toBeLessThan(0.60);
    expect(high).toBeGreaterThan(low);
    expect(wall).toBeLessThan(next / (n - 1) * 1.8);
  });
  it.each(fields)('keeps one %s texture and reproduces the worker data on the main thread', (field) => {
    const map = weatherTexture(field);
    expect(weatherTexture(field)).toBe(map);
    expect(map.wrapS).toBe(THREE.RepeatWrapping);
    expect(map.wrapT).toBe(THREE.RepeatWrapping);
    expect(map.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    expect(map.generateMipmaps).toBe(true);
    const a = generators[field]();
    expect(a.length).toBe(SIDE * SIDE * 4);
    expect(a.every((v, i) => v === map.image.data![i])).toBe(true);
  });
  it('has a level mean normal in both wave bands and between the drops on a car', () => {
    for (const field of ['waves', 'beads'] as const) {
      const data = generators[field]();
      const mid = field === 'waves' ? 127.5 : 128;
      for (let c = 0; c < (field === 'waves' ? 4 : 2); c++) {
        let sum = 0, energy = 0, edge = 0, variation = 0;
        for (let i = c; i < data.length; i += 4) {
          const s = data[i] - mid;
          sum += s;
          energy += s * s;
          const row = (i - c) % (4 * SIDE);
          if (row === 0) edge += Math.abs(data[i] - data[i + (SIDE - 1) * 4]);
          else variation += Math.abs(data[i] - data[i - 4]);
        }
        expect(Math.abs(sum) / SIDE ** 2).toBeLessThan(0.1);
        expect(energy / SIDE ** 2).toBeGreaterThan(300);
        expect(edge).toBeLessThan(variation / (SIDE - 1) * 2);
      }
    }
    expect(WATER_F0).toBeCloseTo(0.0204, 4);
  });
  it('leaves clear paint between the drops and a broken sky between cloud banks', () => {
    const fraction = (d: Uint8Array, channel: number, threshold: number) => {
      let count = 0;
      for (let i = channel; i < d.length; i += 4) if (d[i] > threshold) count++;
      return count / SIDE ** 2;
    };
    const drops = fraction(generators.beads(), 2, 0);
    expect(drops).toBeGreaterThan(0.10);
    expect(drops).toBeLessThan(0.20);
    const bank = fraction(generators.clouds(), 0, 158);
    expect(bank).toBeGreaterThan(0.1);
    expect(bank).toBeLessThan(0.35);
  });
});

describe('the landscape reflected in water and clear coat', () => {
  it('keeps the height through byte carries, the cell centres, partial canopy and solid roofs separate', () => {
    const N = SHADE_SIZE;
    const scene = shadeScene({
      near: { x0: -280, z0: -60, cell: 2, nx: N + 1, nz: 2 * N + 1 },
      heightAt: (x, z) => x * 0.25 + z * 0.06,
    }, [{ x: -279, z: -58, r: 0.8, top: -60 }]);
    scene.all[2] = scene.land[2] + 6.75;
    const { data, height, frame } = surveyLandscape(scene);
    expect((-279 - frame.x) * frame.z * N).toBeCloseTo(0.5);
    expect((-58 - frame.y) * frame.w * N).toBeCloseTo(0.5);
    expect(data[2] / 8).toBeCloseTo(-60 - scene.land[0], 1);
    expect(data[3]).toBeGreaterThan(0);
    expect(data[3]).toBeLessThan(255);
    expect(data[10] / 8).toBe(6.75);
    expect(data[11]).toBe(0);
    let worst = 0;
    for (let i = 0; i < scene.land.length; i++) {
      const depth = (256 * data[4 * i] + data[4 * i + 1]) / 65535;
      worst = Math.max(worst, Math.abs(height.x + depth * height.y - scene.land[i]));
    }
    expect(worst).toBeLessThan(height.y / 65535);
  });
  it('also handles a flat survey without a division by zero', () => {
    const scene = shadeScene({ near: { x0: 0, z0: 0, cell: 2, nx: 500, nz: 400 }, heightAt: () => 100 }, []);
    const { data, height } = surveyLandscape(scene);
    expect(height.x).toBe(100);
    expect(height.y).toBeGreaterThan(0);
    expect(data.every((v) => v === 0)).toBe(true);
  });
});
