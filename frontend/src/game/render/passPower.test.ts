import { describe, expect, it } from 'vitest';
import { COURSES } from '../track/courses';
import { classifySides } from '../track/roadGeometry';
import { buildTerrain } from '../track/terrain';
import { Track } from '../track/Track';
import { PassPower, POWERED } from './passPower';
import { viewLimiter } from './vegetationPlanting';

describe('the power line along the passes', () => {
  for (const id of ['oboro-downhill', 'kirifuri-lakeside'] as const) {
    const course = COURSES[id], track = new Track(course.design), terrain = buildTerrain(track, course.landform);
    const views = viewLimiter(track, terrain);
    const line = new PassPower(track, terrain, classifySides(track, terrain), views);

    it(`${id}: stands behind the road's edge and out of the open views`, () => {
      expect(POWERED.has(id)).toBe(true);
      const poles = line.runs.flat();
      expect(poles.length).toBeGreaterThan(15);
      for (const { at, s } of poles) {
        expect(terrain.roadDistAt(at.x, at.z)).toBeGreaterThan(track.width[s] / 2 + 3);
        expect(views(at.x, at.z)).toBeGreaterThan(at.y + 11);
        expect(['bridge', 'rockshed']).not.toContain(track.zone[s]);
      }
    });

    it(`${id}: its wires hang over the road where a lorry passes under them, and end at a pole`, () => {
      let over = 0;
      for (const { points } of line.cables()) {
        for (const p of points.slice(1, -1)) {
          if (terrain.roadDistAt(p.x, p.z) > track.width[0] / 2) continue;
          over++;
          expect(p.y - terrain.heightAt(p.x, p.z)).toBeGreaterThan(4.9);
        }
        expect(points.every((p) => Number.isFinite(p.x + p.y + p.z))).toBe(true);
      }
      // (Kirifuri's line changes sides once, Oboro's never does)
      expect(over > 0).toBe(id === 'kirifuri-lakeside');
    });

    it(`${id}: keeps trunks off the line and gives way to what stands there`, () => {
      const [a, b] = line.runs[0], free = line.corridor();
      const mx = (a.at.x + b.at.x) / 2, mz = (a.at.z + b.at.z) / 2, l = Math.hypot(b.at.x - a.at.x, b.at.z - a.at.z);
      const nx = (b.at.z - a.at.z) / l, nz = -(b.at.x - a.at.x) / l;
      expect(free(mx, mz)).toBe(true);
      expect(free(mx + nx * 4, mz + nz * 4)).toBe(false);
      const before = line.runs.flat().length, taken = { x: b.at.x, z: b.at.z, r: 1.5 };
      line.settle([taken]);
      expect(line.runs.flat().length).toBeGreaterThanOrEqual(before - 1);
      for (const { at } of line.runs.flat()) expect(Math.hypot(at.x - taken.x, at.z - taken.z)).toBeGreaterThan(taken.r);
    });
  }
});
