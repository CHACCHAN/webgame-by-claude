import { PlaneGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { COURSES } from '../track/courses';
import { Track } from '../track/Track';
import { clamp } from '../util/math';
import type { HeightGrid, TerrainData } from '../track/terrain';
import { gridGeometry, groundCover } from './TrackScenery';
import { DISTANT_COVER } from './terrainMaterial';
import { roadViews, viewLimiter } from './vegetationPlanting';

const course = COURSES['oboro-downhill'];
const grid: HeightGrid = {
  x0: -10.2, z0: 7.8, cell: 1.3, nx: 4, nz: 3,
  heights: new Float32Array([2, 0, 11, 5, 3, 3, -1, 1, 1, 1, 0.1, 0]),
};
const terrain: TerrainData = {
  near: grid, far: grid, landform: course.landform,
  heightAt: () => 0, roadDistAt: () => Infinity,
};

describe('terrain grid', () => {
  it('places litter under distant trees, keeps clearings, and meets the coarse cover at the grid edge', () => {
    const n = 37, k = (n * n - 1) / 2;
    const near = {
      x0: -316, z0: 1150, cell: 4, nx: n, nz: n,
      heights: new Float32Array(n * n).fill(493),
      edgeDist: new Float32Array(n * n).fill(170),
    };
    const lake = { ...terrain, near, landform: COURSES['kirifuri-lakeside'].landform };
    const crowns = new Uint8Array(n * n);
    crowns[k] = 255;
    const read = (limit?: () => number) => gridGeometry(near, lake, true, true, limit, crowns).attributes.surf;
    const surface = read();
    expect(surface.getW(k)).toBeCloseTo(1, 2);
    expect(surface.getW(k + 1)).toBeCloseTo(0.30, 2);
    expect(surface.getW(0)).toBeCloseTo(groundCover(lake, near.x0, 493, near.z0)[1] * DISTANT_COVER, 2);
    expect(read(() => 494).getW(k)).toBe(0);
    expect(surface.getX(k)).toBe(1);
  });

  it('matches the original plane triangles, Float32 normals and UVs on both material paths', () => {
    const { nx, nz, cell, heights, x0, z0 } = grid;
    const plane = new PlaneGeometry((nx - 1) * cell, (nz - 1) * cell, nx - 1, nz - 1);
    const uv1 = new Float32Array(nx * nz * 2);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, x = x0 + i * cell, z = z0 + j * cell;
      plane.attributes.position.setXYZ(k, x, heights[k], z);
      plane.attributes.uv.setXY(k, x / 7, z / 7);
      uv1.set([(i + 0.5) / nx, (j + 0.5) / nz], k * 2);
    }
    plane.computeVertexNormals();
    for (const layered of [false, true]) {
      const geo = gridGeometry(grid, terrain, true, layered);
      expect(geo.index!.array).toEqual(plane.index!.array);
      expect(geo.attributes.position.array).toEqual(plane.attributes.position.array);
      expect(geo.attributes.normal.array).toEqual(plane.attributes.normal.array);
      expect(geo.attributes.uv1.array).toEqual(uv1);
      expect(geo.attributes.uv?.array).toEqual(layered ? undefined : plane.attributes.uv.array);
      expect(geo.hasAttribute('color')).toBe(!layered);
      expect(geo.hasAttribute('surf')).toBe(layered);
    }
  });

  it('packs curvature with clamped neighbours and the same forest cover right up to each grid edge', () => {
    const g = { ...grid, cell: 24, edgeDist: new Float32Array(grid.nx * grid.nz).fill(100) };
    const { nx, nz, heights, cell } = g;
    const h = (i: number, j: number) => heights[clamp(j, 0, nz - 1) * nx + clamp(i, 0, nx - 1)];
    const view = (x: number, z: number) => 5 + (x + z) / 16;
    const surf = gridGeometry(g, terrain, true, true, view).attributes.surf.array;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, y = heights[k];
      const lap = (h(i - 1, j) + h(i + 1, j) + h(i, j - 1) + h(i, j + 1) - 4 * y) / (cell * cell);
      const [urban, forest] = groundCover(terrain, g.x0 + i * cell, y, g.z0 + j * cell, view);
      expect(surf[k * 4 + 1]).toBe(Math.floor(clamp(0.5 - lap * 7, 0, 1) * 255));
      expect(surf[k * 4 + 2]).toBe(Math.floor(urban * 255));
      expect(surf[k * 4 + 3]).toBe(Math.floor(forest * 255));
    }
  });

  it('leaves no wall at the border of the near grid: the far land leans there as the land does', () => {
    // level land at 100 m; the far grid lies 30 m lower wherever the near one covers it (`track/terrain.ts`)
    const near = { ...grid, x0: -40, z0: -40, cell: 10, nx: 9, nz: 9, heights: new Float32Array(81).fill(100) };
    const far = { ...grid, x0: -200, z0: -200, cell: 25, nx: 17, nz: 17, heights: new Float32Array(17 * 17).fill(100) };
    for (let j = 0; j < 17; j++) for (let i = 0; i < 17; i++) if (Math.abs(i - 8) < 2 && Math.abs(j - 8) < 2) far.heights[j * 17 + i] = 70;
    const flat: TerrainData = { ...terrain, near, far, heightAt: () => 100 };
    for (const layered of [true, false]) {
      const geo = gridGeometry(far, flat, false, layered), n = geo.attributes.normal, p = geo.attributes.position;
      expect(p.getY(8 * 17 + 8)).toBe(70);
      for (let k = 0; k < n.count; k++) expect(n.getY(k)).toBeCloseTo(1, 5);
      if (layered) for (let k = 0; k < n.count; k++) expect(geo.attributes.surf.getY(k)).toBeCloseTo(0.5, 2);
    }
  });

  it('reserves index 65535 for primitive restart', () => {
    for (const [nx, nz] of [[255, 257], [256, 256]]) {
      const g = { ...grid, nx, nz, heights: new Float32Array(nx * nz) };
      const index = gridGeometry(g, terrain, false, true).index!.array;
      expect(index).toBeInstanceOf(nx * nz === 65535 ? Uint16Array : Uint32Array);
      expect(index[index.length - 2]).toBe(nx * nz - 1);
    }
  });
});

it('preserves the exact view limit across cache boundaries, including the last and first sectors', () => {
  // A straight above the shore. Only the negative-z half of the shore is open to the sea.
  const track = new Track({ ...course.design, start: { x: -128, y: 160, z: -120, heading: 0 }, segs: [{ len: 240, g: 0 }] });
  const coast: TerrainData = {
    ...terrain, far: { ...grid, x0: -512, z0: -512, cell: 512, nx: 3, nz: 3 },
    landform: { ...terrain.landform, cities: [], waterLevel: 0, cloudLevel: 0 },
    heightAt: (x, z) => x >= 105 && z < 0 ? -1 : 20,
  };
  const views = roadViews(track, coast);
  expect(views.some(v => (v.open & 0x8001) === 0x8000)).toBe(true);
  const limit = viewLimiter(track, coast);
  // Scan every viewpoint directly, without the spatial index or the caches.
  const direct = (x: number, z: number) => {
    let top = Infinity;
    for (const v of views) {
      const dx = x - v.x, dz = z - v.z, d = Math.hypot(dx, dz);
      const sector = Math.floor((Math.atan2(dz, dx) / (Math.PI * 2) + 1) * 16) % 16;
      if (d < 4 || d > 260 || d > v.reach[sector] || !(v.open & (1 << sector))) continue;
      top = Math.min(top, v.y + 1.5 - 0.2 - v.drop[sector] * d);
    }
    return top;
  };
  const actual: number[] = [], expected: number[] = [];
  for (let x = -160; x <= 160; x += 4) for (let z = -192; z <= 192; z += 4) {
    const top = direct(x, z);
    expected.push(top, top);
    actual.push(limit(x - 1.999, z + 1.999), limit(x, z));
  }
  expect(expected.some(Number.isFinite)).toBe(true);
  expect(actual).toEqual(expected);
});
