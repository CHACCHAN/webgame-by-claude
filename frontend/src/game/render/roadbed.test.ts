import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { COURSES } from '../track/courses';
import { SHOULDER } from '../track/roadGeometry';
import { Track } from '../track/Track';
import { buildTerrain } from '../track/terrain';
import { gridGeometry } from './TrackScenery';
import { clearRoadbed } from './roadside';
import { rootingPoint } from './vegetationPlanting';

// The high points are between the 2 m road sections. A bilinear terrain probe at the white line misses them.
const cuts = [
  ['oboro-downhill', [[2151.83, 1], [2163.31, 1], [2163.43, -1], [2168.97, 1], [2169.09, -1], [830.34, -1]]],
  ['kirifuri-lakeside', [[1509.69, 1], [1482.08, -1]]],
  ['tenrou-skyline', [[2174.78, -1], [2165.84, -1]]],
] as const;

describe('drawn roadbed', () => {
  for (const [id, sections] of cuts) it(`${id} clears the shoulder, channel and wall without opening the grid`, () => {
    const course = COURSES[id], track = new Track(course.design);
    const terrain = buildTerrain(track, course.landform), grid = terrain.near;
    const heights = grid.heights.slice(), edge = grid.edgeDist!.slice();
    const geo = gridGeometry(grid, terrain, true, true);
    const before = geo.index!.array.slice();
    const keep = clearRoadbed(track, grid, geo)!;
    expect(heights.every((y, i) => y === grid.heights[i] && edge[i] === grid.edgeDist![i])).toBe(true);
    const pos = geo.attributes.position, after = geo.index!.array;
    expect(Object.values(geo.attributes).every((a) => a.count === pos.count)).toBe(true);
    expect(pos.count).toBeLessThan(heights.length * 1.02);

    // Subtract the old directed edges from the new ones. A missing face or an edge split on just
    // one side leaves an unmatched edge, even if the crack is too narrow for a ray to hit.
    const unmatched = new Set<number>();
    const edgeOf = (a: number, b: number) => {
      if (!unmatched.delete(b * pos.count + a)) unmatched.add(a * pos.count + b);
    };
    const changed: number[] = [];
    for (let i = 0; i < after.length; i += 3) {
      if (before[i] === after[i] && before[i + 1] === after[i + 1] && before[i + 2] === after[i + 2]) continue;
      changed.push(i);
      for (let k = 0; k < 3; k++) {
        const j = i + (k + 1) % 3;
        if (i < before.length) edgeOf(before[j], before[i + k]);
        edgeOf(after[i + k], after[j]);
      }
    }
    expect(unmatched.size).toBe(0);

    const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    const a = new THREE.Vector3(), b = a.clone(), c = a.clone(), hit = a.clone();
    for (const [s, side] of sections) {
      for (const out of [0, 0.14, 0.39, 0.64, 0.78, 0.95, 2]) {
        const p = track.pointAt(s, side * (track.widthAt(s) / 2 + SHOULDER + out));
        const old = rootingPoint(grid, p.x, p.z).y;
        if (out === 2) {
          expect(keep(p)).toBe(true);
          continue;
        }
        expect(old).toBeGreaterThan(p.y);
        expect(keep(p)).toBe(false);
        ray.origin.copy(p).y += 5;
        let top = -Infinity;
        for (const i of changed) {
          a.fromBufferAttribute(pos, after[i]);
          b.fromBufferAttribute(pos, after[i + 1]);
          c.fromBufferAttribute(pos, after[i + 2]);
          if (ray.intersectTriangle(a, b, c, true, hit)) top = Math.max(top, hit.y);
        }
        expect(Number.isFinite(top)).toBe(true);
        expect(top - p.y).toBeLessThan(-0.34);
      }
    }
  }, 20_000);
});
