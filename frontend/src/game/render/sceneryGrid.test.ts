import { PlaneGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { COURSES } from '../track/courses';
import { Track } from '../track/Track';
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
