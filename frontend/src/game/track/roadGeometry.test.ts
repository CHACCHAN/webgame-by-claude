import { describe, expect, it } from 'vitest';
import { COURSES } from './courses';
import { buildRoadGeometry, STEP } from './roadGeometry';
import { Track } from './Track';

describe('the road between two of its sections', () => {
  for (const id of ['kirifuri-lakeside', 'oboro-downhill', 'tenrou-skyline'] as const) {
    it(`${id}: the bend it carries leads the lines round the curve, not across the corner`, () => {
      const track = new Track(COURSES[id].design), g = buildRoadGeometry(track), pos = g.attributes.position, road = g.attributes.road, uv = g.attributes.uv;
      const cols = pos.array.length / 3 / g.userData.lightmapRows, rows = g.userData.lightmapRows as number;
      let before = 0, after = 0;
      for (let r = 0; r + 1 < rows; r++) {
        const k = r * cols, i = uv.getY(k);
        if (uv.getY(k + cols) !== i + STEP) continue;
        // the middle of the piece: its left and right edge there (the last columns are the skirts), and the metres those are from the centre line
        const l = [1, cols - 2].map((c) => {
          const a = k + c, b = a + cols;
          return { x: (pos.getX(a) + pos.getX(b)) / 2, z: (pos.getZ(a) + pos.getZ(b)) / 2, lat: (road.getX(a) + road.getX(b)) / 2 };
        });
        const dx = l[1].x - l[0].x, dz = l[1].z - l[0].z, t = ((track.pos[i * 3 + 3] - l[0].x) * dx + (track.pos[i * 3 + 5] - l[0].z) * dz) / (dx * dx + dz * dz);
        const lat = l[0].lat + t * (l[1].lat - l[0].lat), bend = (road.getZ(k) + road.getZ(k + cols)) / 2;
        // (as `render/roadMaterial.ts` does it)
        const led = lat + 0.25 * ((STEP * STEP) / 2) * bend * (1 - bend * lat);
        (before = Math.max(before, Math.abs(lat))), (after = Math.max(after, Math.abs(led)));
      }
      expect(before).toBeGreaterThan(0.02);
      expect(after).toBeLessThan(0.001);
    });
  }
});
