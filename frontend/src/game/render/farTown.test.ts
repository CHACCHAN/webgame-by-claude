import { describe, expect, it } from 'vitest';
import { COURSES } from '../track/courses';
import { Track } from '../track/Track';
import { buildTerrain } from '../track/terrain';
import { bend, planTown, townLights } from './farTown';

describe('the towns seen from the passes by night', () => {
  const course = COURSES['oboro-downhill'];
  const track = new Track(course.design);
  const terrain = buildTerrain(track, course.landform);
  const plans = new Map(terrain.landform.cities.filter((c) => !c.built).map((c, i) => [c, planTown(c, 17 + 31 * i)] as const));
  const lights = townLights(terrain, plans);
  // (what blinks and what turns apart)
  const still = lights.power.filter((_, i) => lights.anim[i] === 0).sort((a, b) => a - b);

  it('has lights of very different strength: most faint, few very bright', () => {
    const at = (q: number) => still[Math.floor(q * (still.length - 1))];
    expect(still.length).toBeGreaterThan(3000);
    expect(still.length).toBeLessThan(24000);
    expect(at(0.995) / at(0.05)).toBeGreaterThan(40);
    expect(at(0.99) / at(0.5)).toBeGreaterThan(8);
  });

  it('leaves whole blocks dark and has some that blaze', () => {
    for (const { nu, nv, data } of plans.values()) {
      const blocks = Array.from({ length: nu * nv }, (_, i) => data[4 * i] / 255).filter((v) => v > 0);
      expect(blocks.filter((v) => v < 0.05).length / blocks.length).toBeGreaterThan(0.15);
      expect(Math.max(...blocks)).toBeGreaterThan(0.6);
    }
  });

  it('stands on the dry land beside the road', () => {
    const water = terrain.landform.waterLevel!;
    for (let i = 0; i < lights.power.length; i++) {
      if (lights.anim[i] || lights.pos[3 * i + 1] < water + 8) continue;
      const x = lights.pos[3 * i], z = lights.pos[3 * i + 2];
      expect(terrain.roadDistAt(x, z)).toBeGreaterThan(20);
      expect(lights.pos[3 * i + 1]).toBeGreaterThan(terrain.heightAt(x, z) - 6);
    }
  });

  it('bends its streets without folding them', () => {
    for (let a = -2600; a < 2600; a += 130) for (let b = -900; b < 900; b += 75) {
      const p = bend(a, b), q = bend(a + 20, b), s = bend(a, b + 20);
      expect((q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0])).toBeGreaterThan(100);
    }
  });
});
