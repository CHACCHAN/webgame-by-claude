import { describe, expect, it } from 'vitest';
import { EDWARDS, EDWARDS_FIELD as field, edwardsFrame } from '../track/courseDesign';
import { edwardsShore, MOJAVE } from '../track/landforms';
import { buildTerrain, type HeightGrid } from '../track/terrain';
import { Track } from '../track/Track';
import { pavementBed } from './airbasePavement';
import { buildAirbaseScrub, desertGrowth, scrubPlants } from './airbaseScrub';
import { gpuBytes } from './gpuBytes';

const track = new Track(EDWARDS), frame = edwardsFrame();
const sites = { fuelA: 780, fuelB: field.taxiway + 125, arffA: 1320, arffB: field.taxiway + 95 };
const plants = scrubPlants(1, sites);

// Sample the actual two triangles per cell, including the join to the far grid.
function surface(g: HeightGrid, x: number, z: number) {
  const i = (x - g.x0) / g.cell, j = (z - g.z0) / g.cell;
  if (i < 0 || j < 0 || i >= g.nx - 1 || j >= g.nz - 1) return undefined;
  const k = Math.floor(i) + Math.floor(j) * g.nx, h = g.heights;
  const u = i % 1, v = j % 1;
  return u + v < 1
    ? (1 - u - v) * h[k] + u * h[k + 1] + v * h[k + g.nx]
    : (u + v - 1) * h[k + g.nx + 1] + (1 - u) * h[k + g.nx] + (1 - v) * h[k + 1];
}

describe('Edwards scrub', () => {
  it('keeps separate crowns in drifts, retaining the same plants at low detail', () => {
    const low = scrubPlants(0, sites);
    expect(plants.slice(0, low.length)).toEqual(low);
    expect(low.length).toBeGreaterThan(230);
    expect(plants.length).toBeGreaterThan(460);
    let neighbours = 0, gap = Infinity;
    for (const p of plants) {
      let nearest = Infinity;
      for (const q of plants) if (p !== q) {
        const d = Math.hypot(p.a - q.a, p.b - q.b);
        gap = Math.min(gap, d - p.radius - q.radius);
        nearest = Math.min(nearest, d);
      }
      if (nearest < 15) neighbours++;
    }
    expect(gap).toBeGreaterThan(0);
    expect(neighbours / plants.length).toBeGreaterThan(0.9);
  });

  it('keeps the entire footprint clear of pavement, facilities and lake clay, including the taxiway bends', () => {
    const { apron, runway, taxiway } = field;
    const iRunway = track.zone.indexOf('runway');
    expect(iRunway).toBeGreaterThan(0);
    const violations = plants.filter(({ a, b, radius: r, kind }) => {
      if (Math.abs(b) - r < (kind === 'joshua' ? 400 : 305)) return true;
      if (a - r < -250 || a + r > runway.length - 140 || a + r + 31 > edwardsShore(b)) return true;
      const hits = (a0: number, a1: number, b0: number, b1: number) =>
        a + r > a0 && a - r < a1 && b + r > b0 && b - r < b1;
      if (hits(apron.a0 - 90, apron.a1 + 90, apron.b0 - 80, apron.b1 + 290)) return true;
      if (hits(-120, apron.a0 + 100, taxiway - 55, taxiway + 55) || hits(-120, 210, -20, taxiway + 60)) return true;
      if (hits(90, 152, 392, 472) || hits(1293, 1347, 392, 493) || hits(748, 816, 392, 472)) return true;
      if (hits(4100, Infinity, 140, 550)) return true;
      if (Math.hypot(a - sites.fuelA, b - sites.fuelB) < 75 + r || Math.hypot(a - sites.arffA, b - sites.arffB) < 60 + r) return true;
      const [x, z] = frame.at(a, b);
      // Allow half a metre between successive samples of the centre line.
      for (let i = 0; i < iRunway; i++) {
        if ((x - track.pos[3 * i]) ** 2 + (z - track.pos[3 * i + 2]) ** 2 < (55.5 + r) ** 2) return true;
      }
      return false;
    });
    expect(violations).toEqual([]);
  });

  it('grows at ultra only where the field leaves the ground alone', () => {
    const { near, low } = desertGrowth(sites), all = [...near, ...low];
    expect(desertGrowth(sites)).toEqual({ near, low });
    expect(near.length).toBeGreaterThan(1000);
    expect(all.length).toBeLessThan(25000);
    // nothing on the runway's clear area, on the clay of the lake or on the taxiway; whatever stands near an aircraft's
    // way is a dry tuft under a hand's height or two
    expect(all.filter(({ b, radius }) => Math.abs(b) - radius < 304.5)).toEqual([]);
    expect(all.filter(({ a, b }) => a > edwardsShore(b))).toEqual([]);
    expect(low.filter(({ b, kind }) => kind === 'weed' && Math.abs(b - field.taxiway) < 11.5)).toEqual([]);
    expect(low.filter(({ kind, height }) => kind === 'weed' && height > 0.4)).toEqual([]);
    const iRunway = track.zone.indexOf('runway');
    expect(all.filter(({ a, b, radius: r, kind }) => {
      if (kind === 'weed') return false;
      const [x, z] = frame.at(a, b);
      for (let i = 0; i < iRunway; i += 8) if (Math.hypot(x - track.pos[3 * i], z - track.pos[3 * i + 2]) < 55 + r) return true;
      return false;
    })).toEqual([]);
  });

  it('roots every plant in the rendered terrain and contains all its vertices in the reserved space', () => {
    const terrain = buildTerrain(track, MOJAVE), bed = pavementBed(terrain.near);
    const mesh = buildAirbaseScrub(plants, terrain.heightAt, true);
    const pos = mesh.geometry.getAttribute('position');
    let i = 0;
    for (const plant of plants) {
      const tree = plant.kind === 'joshua';
      const [x, z] = frame.at(plant.a, plant.b);
      let roots = 0, top = -Infinity;
      // Each plant occupies a contiguous range of the buffer and footprints do not overlap.
      for (; i < pos.count; i++) {
        const vx = pos.getX(i), vz = pos.getZ(i);
        if (Math.hypot(vx - x, vz - z) > plant.radius + 0.001) break;
        const height = pos.getY(i) - (surface(bed, vx, vz) ?? surface(terrain.far, vx, vz)!);
        if (height < 0) roots++;
        top = Math.max(top, height);
      }
      expect(roots).toBe(tree ? 5 : 1);
      expect(Math.abs(top - plant.height)).toBeLessThan(0.02);
      expect(top).toBeGreaterThan(tree ? 3 : 0.3);
      expect(top).toBeLessThan(tree ? 7 : 2);
    }
    expect(i).toBe(pos.count);
  });

  it('follows the local grade under each root even within one drift', () => {
    const drift = plants.slice(0, 6);
    const slope = (x: number, z: number) => 700 + 0.12 * x - 0.08 * z;
    const flat = buildAirbaseScrub(drift, () => 0, false).geometry.getAttribute('position');
    const raised = buildAirbaseScrub(drift, slope, false).geometry.getAttribute('position');
    for (const plant of drift) {
      const [x, z] = frame.at(plant.a, plant.b);
      let count = 0;
      for (let i = 0; i < flat.count; i++) {
        if (Math.hypot(flat.getX(i) - x, flat.getZ(i) - z) > plant.radius + 0.001) continue;
        expect(raised.getY(i) - flat.getY(i)).toBeCloseTo(slope(x, z), 3);
        count++;
      }
      expect(count).toBeGreaterThan(0);
    }
  });

  it.each([0, 1])('fits one opaque batch and the previous triangle budget at detail %i', (detail) => {
    const mesh = buildAirbaseScrub(scrubPlants(detail, sites), () => 0, !!detail);
    const { geometry, material } = mesh;
    expect(mesh.name).toBe('airbase-flora');
    expect(mesh.castShadow).toBe(!!detail);
    expect(mesh.receiveShadow).toBe(true);
    expect(material.transparent).toBe(false);
    expect(material.vertexColors).toBe(true);
    expect(geometry.groups).toHaveLength(0);
    expect(geometry.getAttribute('color').normalized).toBe(true);
    expect(geometry.getAttribute('color').array).toBeInstanceOf(Uint8Array);
    expect(geometry.index!.array).toBeInstanceOf(Uint16Array);
    expect(geometry.index!.count / 3).toBeLessThanOrEqual(detail ? 16140 : 8292);
    expect(gpuBytes(mesh)).toBeLessThan(detail ? 420000 : 220000);
  });
});
