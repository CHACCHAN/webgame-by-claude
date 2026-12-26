import { describe, expect, it } from 'vitest';
import { COURSES } from '../track/courses';
import { Track } from '../track/Track';
import { crossLines } from './crossLine';

describe('the lines at the start and the finish', () => {
  it.each(['tenrou-skyline', 'oboro-downhill', 'kirifuri-lakeside'] as const)('%s: they run straight across the road, a hand over it, and look up', (id) => {
    const track = new Track(COURSES[id].design), line = crossLines(track, [track.startS, track.finishS]).geometry, p = line.getAttribute('position'), ix = line.getIndex()!;
    const half = p.count / 2;
    [track.startS, track.finishS].forEach((s, k) => {
      const a = k * half, b = a + half - 2, x = p.getX(b) - p.getX(a), z = p.getZ(b) - p.getZ(a), l = Math.hypot(x, z), h = track.headingAt(s);
      expect(l).toBeGreaterThan(6);
      expect(Math.abs(x * Math.sin(h) + z * Math.cos(h)) / l).toBeLessThan(0.03);
      const mid = track.pointAt(s);
      expect(Math.hypot((p.getX(a) + p.getX(b)) / 2 - mid.x, (p.getZ(a) + p.getZ(b)) / 2 - mid.z)).toBeLessThan(0.3);
    });
    for (let i = 0; i < ix.count; i += 3) {
      const [a, b, c] = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)];
      const ux = p.getX(b) - p.getX(a), uz = p.getZ(b) - p.getZ(a), vx = p.getX(c) - p.getX(a), vz = p.getZ(c) - p.getZ(a);
      expect(uz * vx - ux * vz).toBeGreaterThan(0);
    }
  });
});
