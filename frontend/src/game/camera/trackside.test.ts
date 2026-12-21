import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Track } from '../track/Track';
import { COURSES } from '../track/courses';
import { buildTerrain } from '../track/terrain';
import { panClear, placePan } from './trackside';

describe('trackside replay camera', () => {
  it('sees the approaching car past the shrubs on the first pan of the wet Oboro replay', () => {
    const course = COURSES['oboro-downhill'];
    const track = new Track(course.design), land = buildTerrain(track, course.landform);
    const car = new Vector3(-31.821, 424.907, -607.865);
    const s = track.project(car.x, car.y, car.z).s;
    const eye = new Vector3(28.622, 424.504, -575.73);
    // The old shot cleared the ground by over a metre but looked through the bushes.
    expect(panClear(track, land, eye, s + 70, car, s)).toBe(false);
    const at = placePan(track, land, car, s, eye);
    expect(at - s).toBeCloseTo(70);
    expect(track.project(eye.x, eye.y, eye.z).lateral).toBeLessThan(0);
    for (let k = 1; k < 50; k++) {
      const p = eye.clone().lerp(car, k / 50);
      const hit = track.project(p.x, p.y, p.z);
      expect(Math.abs(hit.lateral)).toBeLessThan(track.widthAt(hit.s) / 2);
      expect(p.y - land.heightAt(p.x, p.z)).toBeGreaterThan(0.25);
    }
  });

  it('moves closer on hairpins, holds an open shot on straights and stays on the road at the end', () => {
    const eye = new Vector3(), car = new Vector3();
    const track = new Track(COURSES['tenrou-skyline'].design);
    const land = { heightAt: () => -1e3 };
    let shortest = Infinity, longest = 0;
    for (let s = track.startS; s < track.length; s += 19) {
      track.pointAt(s, track.widthAt(s) * 0.4, car).y += 0.48;
      const at = placePan(track, land, car, s, eye);
      expect(panClear(track, land, eye, at, car, s)).toBe(true);
      expect(at).toBeLessThanOrEqual(track.length);
      if (s + 70 < track.length) {
        shortest = Math.min(shortest, at - s);
        longest = Math.max(longest, at - s);
      }
    }
    expect(longest).toBe(70);
    expect(shortest).toBeLessThanOrEqual(34);
  });
});
