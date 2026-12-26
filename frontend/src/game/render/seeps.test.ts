import { describe, expect, it } from 'vitest';
import { COURSES } from '../track/courses';
import { buildRoadGeometry, classifySides } from '../track/roadGeometry';
import { buildTerrain } from '../track/terrain';
import { Track } from '../track/Track';
import { dampAt, dampen, seeps } from './seeps';

describe('water from the hillside', () => {
  it('comes from the hill\'s side only, keeps out of the lane\'s middle and reaches the vertices', () => {
    const course = COURSES['oboro-downhill'], track = new Track(course.design), terrain = buildTerrain(track, course.landform);
    const sides = classifySides(track, terrain), list = seeps(track, sides);
    expect(list.length).toBeGreaterThan(5);
    expect(list.length).toBeLessThan(80);
    for (const p of list) {
      const i = Math.round(p.s);
      expect((p.side > 0 ? sides.right : sides.left).valley[i]).toBe(0);
      expect(['bridge', 'rockshed']).not.toContain(track.zone[i]);
      expect(dampAt(list, track, p.s, p.side)).toBeCloseTo(p.reach, 1);
      expect(p.reach).toBeLessThan(3.1);
    }
    const plain = buildRoadGeometry(track), damp = dampen(buildRoadGeometry(track), track, sides);
    const a = plain.getAttribute('road'), b = damp.getAttribute('road');
    expect(b.itemSize).toBe(4);
    let wet = 0;
    for (let i = 0; i < a.count; i++) {
      expect(b.getX(i)).toBe(a.getX(i));
      expect(b.getY(i)).toBe(a.getY(i));
      expect(b.getZ(i)).toBe(a.getZ(i));
      if (b.getW(i) > 0.3) wet++;
    }
    // (some of the road, not most of it)
    expect(wet / a.count).toBeGreaterThan(0.01);
    expect(wet / a.count).toBeLessThan(0.25);
  });
});
