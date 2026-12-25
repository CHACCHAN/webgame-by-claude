import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { qualityProfile } from '../../store/settings';
import { BAY } from '../track/landforms';
import { Track } from '../track/Track';
import type { TerrainData } from '../track/terrain';
import { BLADE_FOREST, BLADE_LOOK, bladeGrass, sowBanks, sowVerge } from './nearGrass';
import { layRoadside, Roadside } from './roadside';
import { loadRoadsideModels } from './roadsideModels';
import { Forest, type Planted } from './vegetation';

beforeAll(async () => {
  const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(function (this: GLTFLoader, url: string) {
    const file = new URL(`../../../public${url}`, import.meta.url);
    return this.parseAsync(new Uint8Array(readFileSync(file)).buffer, '');
  });
  try {
    await loadRoadsideModels();
  } finally {
    load.mockRestore();
  }
});

/** a straight road along +Z with open ground a hand below it on the left (valley) and the hillside on the right */
function road(strips: boolean) {
  const track = new Track({
    id: 'verge', start: { x: 0, y: 0, z: 0, heading: 0 }, baseWidth: 9, sectors: 1,
    segs: [{ len: 400, g: 0 }], startS: 5, runoff: 5,
  });
  const nx = 26, nz = 106, cell = 4, x0 = -50, z0 = -10;
  const heights = new Float32Array(nx * nz).fill(-0.25);
  const grid = { nx, nz, cell, x0, z0, heights };
  const terrain = { near: grid, far: grid, landform: BAY, heightAt: () => -0.25, roadDistAt: (x: number) => Math.abs(x) } as unknown as TerrainData;
  const rs = new Roadside(track, terrain, { detail: 2, shadows: true, ground: new THREE.MeshBasicMaterial(), cover: () => [0, 0], strips });
  layRoadside(rs, { left: { valley: new Uint8Array(track.count).fill(1) }, right: { valley: new Uint8Array(track.count) } });
  return { track, terrain, rs };
}

const sow = (r: ReturnType<typeof road>, opts: Partial<Parameters<typeof sowVerge>[3]> = {}) => sowVerge(r.track, r.terrain, r.rs.strips, { keepOut: [], bases: [], ...opts });
/** metres from the barrier line outwards */
const outOf = (track: Track, p: Planted) => Math.abs(p.x) - track.width[0] / 2 - 0.6;

describe('the grass of the verges', () => {
  it('is sown only where the setting asks for it', () => {
    expect(road(false).rs.strips).toHaveLength(0);
    expect(road(true).rs.strips.length).toBeGreaterThan(0);
    for (const level of ['low', 'medium', 'high'] as const) expect(qualityProfile(level, 1).vegetation.blades).toBeFalsy();
    expect(qualityProfile('ultra', 1).vegetation.blades).toBe(true);
  });

  it('comes up the same every time, on both sides of the road', () => {
    const r = road(true), a = sow(r), b = sow(road(true));
    expect(a.length).toBeGreaterThan(1500);
    expect(b).toEqual(a);
    expect(a.some((p) => p.x > 4)).toBe(true);
    expect(a.some((p) => p.x < -4)).toBe(true);
  });

  it('keeps every patch off what is paved, by its own width', () => {
    const r = road(true), { track, rs } = r;
    // the paved edge on each side: where the innermost strip begins
    const edge = new Map<number, number>();
    for (const s of rs.strips) edge.set(s.side, Math.min(edge.get(s.side) ?? Infinity, ...Array.from({ length: s.rows.length }, (_, i) => s.out[i * s.cols])));
    for (const p of sow(r)) {
      const away = outOf(track, p) - edge.get(Math.sign(p.x) * Math.sign(rs.at(50, 1, 5, 0).x))!;
      // (weeds in the seam are a hand wide and stand in it)
      const spread = p.variant === 0 ? 0.33 * p.scale * p.girth! * 0.86 : 0.02;
      expect(away).toBeGreaterThan(spread - 0.02);
    }
  });

  it('leaves out buildings, lamp footings, bridges and rock sheds', () => {
    const r = road(true), all = sow(r);
    const spot = all.find((p) => p.variant === 0 && p.z > 60 && p.z < 90)!, foot = all.find((p) => p.variant === 0 && p.z > 100 && p.z < 130)!;
    const some = sow(r, { keepOut: [{ x: spot.x, z: spot.z, r: 5 }], bases: [{ position: new THREE.Vector3(foot.x, 0, foot.z) }] });
    expect(some.length).toBeLessThan(all.length);
    expect(some.filter((p) => Math.hypot(p.x - spot.x, p.z - spot.z) < 5)).toHaveLength(0);
    expect(some.filter((p) => outOf(r.track, p) < 1.5 && Math.hypot(p.x - foot.x, p.z - foot.z) < 0.5)).toHaveLength(0);
    for (const zone of ['bridge', 'rockshed'] as const) {
      const other = road(true);
      for (let s = 100; s < 200; s++) other.track.zone[s] = zone;
      expect(sow(other).filter((p) => p.z > 106 && p.z < 194)).toHaveLength(0);
    }
  });

  it('gets lighter with the distance and stays inside its patch', () => {
    const plant = bladeGrass();
    expect(bladeGrass()).toBe(plant);
    for (const [k, v] of plant.variants.entries()) {
      const [near, mid, far] = plant.tris[k];
      expect(near).toBeLessThan(1400);
      expect(mid).toBeLessThan(near * 0.7);
      expect(far).toBeLessThan(mid * 0.12);
      for (const lod of v.lods) {
        const { position, normal, veg } = lod!.attributes;
        for (let i = 0; i < position.count; i++) {
          expect(position.getY(i)).toBeGreaterThanOrEqual(-1e-6);
          expect(position.getY(i)).toBeLessThan(0.45);
          expect(Math.hypot(position.getX(i), position.getZ(i))).toBeLessThan(0.8);
          expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))).toBeCloseTo(1, 4);
          expect(veg.getX(i)).toBeGreaterThan(0.25);
        }
      }
    }
  });

  it('stands in its own forest, in one pass, without a shadow map', () => {
    const r = road(true);
    const forest = new Forest([{ model: bladeGrass(), look: BLADE_LOOK }], sow(r), BLADE_FOREST);
    forest.update(new THREE.Vector3(0, 1.5, 200));
    const names: string[] = [];
    forest.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) names.push(o.name); });
    expect(names.filter((n) => /first|shadow|impostor/.test(n))).toHaveLength(0);
    const levels = forest.stats().levels.map((l) => l.instances);
    expect(levels[0]).toBeGreaterThan(20);
    expect(levels[1]).toBeGreaterThan(levels[0]);
  });
});

describe("the grass of the motorway's verge", () => {
  const { track, terrain } = road(false), EDGE = 5;
  /** level ground from the asphalt's edge to 14 m beyond it, as `bankSurface` tells it: surf.x = (metres + 2) / 34 */
  const banks = new THREE.PlaneGeometry(14, 300, 14, 60).rotateX(-Math.PI / 2).translate(EDGE + 7, 0, 160);
  const at = banks.attributes.position;
  banks.setAttribute('surf', new THREE.Uint8BufferAttribute(new Uint8Array(at.count * 4), 4, true));
  for (let i = 0; i < at.count; i++) banks.attributes.surf.setX(i, (at.getX(i) - EDGE + 2) / 34);
  const beyond = { track, from: 9, to: 14, free: () => false };
  const plant = (keepOut: { x: number; z: number; r: number }[]) => sowBanks(banks, terrain.near, terrain.roadDistAt, EDGE + 15, keepOut, beyond);

  it('is mown up to a bar\'s width behind the asphalt and stands tall behind it', () => {
    const grass = plant([]), off = (p: Planted) => p.x - EDGE;
    expect(plant([])).toEqual(grass);
    expect(grass.filter((p) => off(p) < 0)).toEqual([]);
    const mean = (l: Planted[]) => l.reduce((s, p) => s + p.scale, 0) / l.length;
    const mown = grass.filter((p) => off(p) > 0.3 && off(p) < 1.2), hay = grass.filter((p) => off(p) > 2.6);
    expect(mown.length).toBeGreaterThan(200);
    expect(hay.length).toBeGreaterThan(500);
    expect(mean(hay)).toBeGreaterThan(2 * mean(mown));
  });

  it('leaves out what it is told to, across the cells of its list', () => {
    const stops = [{ x: 9, z: 64, r: 4 }, { x: 15, z: 200, r: 40 }], grass = plant(stops);
    expect(grass.length).toBeGreaterThan(300);
    expect(grass.filter((p) => stops.some((k) => Math.hypot(p.x - k.x, p.z - k.z) < k.r))).toEqual([]);
  });
});
