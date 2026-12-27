import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { COURSES } from './courses';
import { buildRoadGeometry, SHOULDER } from './roadGeometry';
import { keepClear, roadBeyond, runOn } from './roadEnds';
import { buildTerrain } from './terrain';
import { Track } from './Track';

describe.each(['oboro-downhill', 'tenrou-skyline', 'kirifuri-lakeside'] as const)('the road beyond the ends of %s', (id) => {
  const { design, landform } = COURSES[id], track = new Track(design), ends = roadBeyond(track, landform.ends);

  it('goes on without a corner or a step', () => {
    expect(ends).toHaveLength(2);
    for (const b of ends) {
      const o = b.from * 3, step = Math.hypot(b.pos[0] - track.pos[o], b.pos[1] - track.pos[o + 1], b.pos[2] - track.pos[o + 2]);
      expect(step).toBeCloseTo(1, 1);
      const side = (a: Float32Array, i: number) => new Vector3().fromArray(a, i);
      expect(side(b.right, 0).dot(side(track.right, o))).toBeGreaterThan(0.9999);
      for (let i = 1; i < b.count; i++) expect(side(b.right, i * 3).dot(side(b.right, i * 3 - 3))).toBeGreaterThan(0.999);
      // out of sight: round a bend of a right angle or more
      expect(side(b.right, (b.count - 1) * 3).dot(side(track.right, o))).toBeLessThan(0.05);
    }
  });

  it('keeps clear of the course itself', () => {
    for (const b of ends) for (let i = 0; i < b.count; i++) for (let k = 0; k < track.count; k += 2) {
      if (Math.abs(k - b.from) < 60) continue;
      expect(Math.hypot(b.pos[i * 3] - track.pos[k * 3], b.pos[i * 3 + 2] - track.pos[k * 3 + 2])).toBeGreaterThan(25);
    }
  });

  it('lies on a bed of its own, and the asphalt faces up', () => {
    const terrain = buildTerrain(track, landform);
    for (const b of ends) for (let i = 0; i < b.count; i += 3) for (const lat of [-4, 0, 4]) {
      const o = i * 3, under = b.pos[o + 1] + b.right[o + 1] * lat - terrain.heightAt(b.pos[o] + b.right[o] * lat, b.pos[o + 2] + b.right[o + 2] * lat);
      expect(under).toBeGreaterThan(0.1);
      expect(under).toBeLessThan(1.6);
    }
    const g = buildRoadGeometry(track), own = g.index!.count, vertices = g.getAttribute('position').count;
    runOn(g, track, ends);
    const p = g.getAttribute('position'), road = g.getAttribute('road'), index = g.index!, a = new Vector3(), c = new Vector3(), d = new Vector3();
    expect(p.count).toBeGreaterThan(vertices);
    expect(road.count).toBe(p.count);
    for (let i = own; i < index.count; i += 3) {
      a.fromBufferAttribute(p, index.getX(i));
      c.fromBufferAttribute(p, index.getX(i + 1)).sub(a);
      d.fromBufferAttribute(p, index.getX(i + 2)).sub(a);
      if (Math.abs(road.getX(index.getX(i))) < road.getY(index.getX(i)) - 0.1 && Math.abs(road.getX(index.getX(i + 1))) < road.getY(index.getX(i + 1)) - 0.1) expect(c.cross(d).normalize().y).toBeGreaterThan(0.9);
    }
    // nothing takes root in it
    const clear = keepClear(track, ends);
    for (const b of ends) for (let i = 0; i < b.count; i++) for (const lat of [-track.width[b.from] / 2 - SHOULDER, 0]) {
      const x = b.pos[i * 3] + b.right[i * 3] * lat, z = b.pos[i * 3 + 2] + b.right[i * 3 + 2] * lat;
      expect(clear.some((k) => (x - k.x) ** 2 + (z - k.z) ** 2 < k.r * k.r)).toBe(true);
    }
  });
});
