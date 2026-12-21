import { MeshStandardMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { findCorners } from '../track/corners';
import { COURSES } from '../track/courses';
import { classifySides, SHOULDER } from '../track/roadGeometry';
import { buildTerrain } from '../track/terrain';
import { DS, Track } from '../track/Track';
import { layBridges, layRocksheds, Roadside } from './roadside';
import { curveMirrorSpots, LED, placeLamps, SODIUM, type Lamp } from './TrackScenery';

// Horizontal angular intervals. The hood fits within 0.42 m of the glass
// centre. Even the fallback lamp fits within 0.12 m of its axis at that height.
function approachGap(track: Track, apex: number, mirror: Vector3, lamp: Vector3) {
  let gap = Infinity;
  for (let i = apex - 30; i <= apex - 6; i++) {
    const forward = new Vector3(Math.sin(track.heading[i]), 0, Math.cos(track.heading[i]));
    for (const lane of [-0.25, 0, 0.25]) for (const back of [-8, -4.9, 0, 0.6]) {
      const eye = track.pointAt(i * DS, track.width[i] * lane).addScaledVector(forward, back);
      const m = mirror.clone().sub(eye).setY(0), l = lamp.clone().sub(eye).setY(0);
      gap = Math.min(gap, m.angleTo(l) - Math.asin(0.42 / m.length()) - Math.asin(0.12 / l.length()));
    }
  }
  return gap;
}

describe('curve mirrors and street lamps', () => {
  it.each(['oboro-downhill', 'kirifuri-lakeside', 'tenrou-skyline'] as const)(
    'keeps the apex lit and the mirror clear from both lanes on %s', (id) => {
      const course = COURSES[id], track = new Track(course.design);
      const terrain = buildTerrain(track, course.landform), sides = classifySides(track, terrain);
      const rs = new Roadside(track, terrain, {
        detail: 2, shadows: true, ground: new MeshStandardMaterial(), cover: () => [0, 0],
      });
      const lamps: Lamp[] = [
        ...layRocksheds(rs, sides, []).map((l) => ({ ...l, color: SODIUM })),
        ...layBridges(rs, terrain).map((l) => ({ ...l, color: LED })),
      ];
      placeLamps(track, sides, lamps);
      const corners = findCorners(track, 30), spots = curveMirrorSpots(track);
      expect(spots).toHaveLength(corners.length);
      for (const [k, { apex, dir, end }] of corners.entries()) {
        const { s, position, lateral, yaw } = spots[k];
        const post = lamps.find((l) => l.s === apex)!;
        const expected = track.pointAt(apex * DS, dir * (track.width[apex] / 2 + SHOULDER + 0.6));
        // On a grade the foot stands 55 mm clear of the high corner of the
        // slab. The bridge lamps sit directly on their brackets.
        if (track.zone[apex] !== 'bridge') {
          const dy = (x: number, z: number) => x * track.right[apex * 3 + 1] + z * track.fwd[apex * 3 + 1];
          expected.y += 0.055 + Math.max(dy(-0.53, -0.4), dy(-0.53, 0.4), dy(0.53, -0.4), dy(0.53, 0.4));
        }
        expect(post.position.distanceTo(expected)).toBeLessThan(1e-6);
        expect(lamps.every((l) => l === post || Math.abs(l.s - post.s) >= 14)).toBe(true);
        expect(s).toBeGreaterThan(apex * DS);
        expect(s).toBeLessThanOrEqual(Math.min(end * DS, apex * DS + 2));
        const normal = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
        const glass = position.clone().addScaledVector(normal, 0.2);
        const approach = track.pointAt(apex * DS - 12).sub(glass).setY(0).normalize();
        expect(normal.dot(approach)).toBeGreaterThan(0.7);
        // Leave the open gutter clear of the concrete foot, then room for
        // the shaft between the gutter lip and the retaining wall.
        const out = dir * lateral - track.widthAt(s) / 2 - SHOULDER;
        expect(out - 0.171).toBeGreaterThan(0.64);
        expect(out + 0.056).toBeLessThan(0.95);
        expect(position.distanceTo(post.position)).toBeGreaterThan(1.5);
        expect(approachGap(track, apex, glass, post.position)).toBeGreaterThan(0);
      }
    },
  );
});
