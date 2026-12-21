import { Matrix4, Ray, Triangle, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { AUTOBAHN } from '../track/courseDesign';
import { Track } from '../track/Track';
import type { Planted } from './vegetation';
import { rootingPoint, vergeGrowth } from './vegetationPlanting';
import { plantBankGrass, type AutobahnBanks } from './vegetationPlantingBank';

const track = new Track({
  ...AUTOBAHN, start: { x: 0, y: 0, z: 0, heading: Math.PI / 2 }, runoff: 60,
  segs: [{ len: 240, g: 0, tag: 'start' }, { len: 180, g: 0, tag: 'interchange' }],
});
const near = { x0: 0, z0: 0, nx: 56, nz: 9, cell: 8, heights: new Float32Array(56 * 9) };
const terrain = { near, roadDistAt: (_x: number, z: number) => Math.abs(z) };
const edge = 7.85;
const plant = (banks: AutobahnBanks, species = 0) => {
  const under: Planted[] = [];
  plantBankGrass(track, terrain, banks, under, species, rootingPoint, vergeGrowth);
  return under;
};

it('roots both halves of the exit bank on the loft diagonal, above the cut and clear of posts', () => {
  // A twisted panel crossing the flat survey halfway down the slope.
  const a = new Vector3(300, -2, 13), b = new Vector3(300, 3, 24);
  const c = new Vector3(304, -1, 13), d = new Vector3(304, 3.2, 25);
  const post = new Vector3(302, 3, 24.9);
  const grass = plant({ edge, fill: [[a, b], [c, d]], slip: [], posts: [{ m: new Matrix4().setPosition(post) }] });
  const ray = new Ray(new Vector3(), new Vector3(0, -1, 0)), hit = new Vector3();
  const normal = new Vector3();
  const halves = [0, 0];
  for (const p of grass) {
    if (p.x < 300) continue;
    ray.origin.set(p.x, 10, p.z);
    if (ray.intersectTriangle(a, b, c, false, hit)) {
      Triangle.getNormal(a, b, c, normal);
      halves[0]++;
    } else {
      expect(ray.intersectTriangle(b, d, c, false, hit)).toBe(hit);
      Triangle.getNormal(b, d, c, normal);
      halves[1]++;
    }
    expect(hit.y).toBeGreaterThanOrEqual(0);
    expect(p.nx).toBeCloseTo(normal.x, 6);
    expect(p.nz).toBeCloseTo(normal.z, 6);
    const slope = Math.hypot(normal.x, normal.z) / normal.y;
    expect(hit.y - p.y).toBeCloseTo((0.04 + 0.04 * slope) * p.scale, 6);
    expect(Math.hypot(p.x - post.x, p.z - post.z)).toBeGreaterThanOrEqual(1.6);
  }
  expect(Math.min(...halves)).toBeGreaterThan(0);
});

it('keeps the short stand outside both aprons and leaves the starting straight independent of the exit', () => {
  const banks = { edge, fill: [], slip: [], posts: [] };
  const start = plant(banks);
  const slip = [{ left: new Vector3(270, 0, 12), r: new Vector3(0, 0, 1), w: 8 }];
  const grass = plant({ ...banks, slip });
  expect(plant(banks, -1)).toEqual([]);
  expect(start.some(p => p.x > 140 && p.x < 165)).toBe(true);
  expect(start.every(p => p.z > edge + 3.6)).toBe(true);
  expect(grass.slice(0, start.length)).toEqual(start);
  const ditch = grass.slice(start.length);
  expect(ditch.length).toBeGreaterThan(0);
  expect(ditch.every(p => p.z > 12 + 8 + 5)).toBe(true);
  expect(grass.every(p => p.casts === false && p.small !== undefined && p.small >= 1.3 && p.small <= 3.1)).toBe(true);
});
