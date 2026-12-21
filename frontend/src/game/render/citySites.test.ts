import { describe, expect, it } from 'vitest';
import { RIDGE } from '../track/landforms';
import type { TerrainData } from '../track/terrain';
import { citySites } from './citySites';

const city = { ...RIDGE.cities[0], x: 0, z: 0, rx: 80, rz: 80 };
const flat = { x0: -200, z0: -200, nx: 2, nz: 2, cell: 400, heights: new Float32Array(4) };
const land: TerrainData = { near: flat, far: flat, landform: RIDGE, heightAt: () => 0, roadDistAt: () => 300 };

describe('lights of the distant town', () => {
  it('puts the sill over the rendered triangle at the centre of a saddle', () => {
    const far = { ...flat, cell: 24, x0: -12, z0: -12, heights: new Float32Array([0, 5, 5, 0]) };
    const sites = citySites({ ...land, near: { ...flat, x0: 500 }, far, heightAt: () => 2.5 }, city);
    const p = sites.window(0, 0);
    expect([p.x, p.z]).toEqual([0, 0]);
    expect(p.y).toBeGreaterThanOrEqual(6.3);
    expect(p.y).toBeLessThanOrEqual(6.7);
  });

  it('keeps the road clear and resolves overlapping sites deterministically', () => {
    const place = () => {
      const sites = citySites({ ...land, roadDistAt: x => x < 0 ? NaN : 36 }, city);
      return Array.from({ length: 8 }, () => ({ ...sites.window(0, 0) }));
    };
    const points = place();
    expect(place()).toEqual(points);
    for (const [i, p] of points.entries()) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      for (const q of points.slice(0, i)) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps the tower top fixed and puts the lower lights in distinct bays', () => {
    const pos = [7, 62, 8, 8, 12, 7, 6, 18, 10, 5, 25, 6, 9, 32, 6, 6, 38, 8, 7, 45, 7, 8, 52, 6, 7, 59, 8];
    citySites(land, city).facade(pos, 0);
    expect(pos.slice(0, 3)).toEqual([7, 62, 8]);
    const bays = new Set<string>();
    for (let i = 0; i < pos.length; i += 3) bays.add(pos.slice(i, i + 3).join(','));
    expect(bays.size).toBe(9);
    expect(pos.at(-2)).toBe(62);
  });
});
