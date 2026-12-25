/** the roofs of houses with wings (`roofPlan.ts`): over the walls and nothing else, on made-up outlines and on the survey's own */
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeSheet } from './format';
import { area2 } from './mesh';
import { roofPlan, type RoofPart } from './roofPlan';

const areaOf = (P: readonly number[]) => Math.abs(area2(P)) / 2;
const over = (r: RoofPart, x: number, z: number, more = 0) => Math.abs((x - r.x) * r.dx + (z - r.z) * r.dz) <= r.w / 2 + more && Math.abs(-(x - r.x) * r.dz + (z - r.z) * r.dx) <= r.d / 2 + more;
const turned = (P: number[], a: number) => P.map((_, i) => (i % 2 ? P[i - 1] * Math.sin(a) + P[i] * Math.cos(a) : P[i] * Math.cos(a) - P[i + 1] * Math.sin(a)));

describe('the roofs of a house', () => {
  it('a plain house has one roof', () => {
    const P = [0, 0, 10, 0, 10, 7, 0, 7];
    expect(roofPlan(P, areaOf(P))).toEqual([expect.objectContaining({ wing: null, w: 10, d: 7 })]);
  });
  it('an L has a wing that runs up against the slope of the main roof, however it is turned', () => {
    for (const a of [0, 0.4, 2, 4.4]) {
      const P = turned([0, 0, 12, 0, 12, 6, 5, 6, 5, 10, 0, 10], a), r = roofPlan(P, areaOf(P))!;
      expect(r.map((q) => q.wing)).toEqual([null, 'slope']);
      expect(Math.max(r[0].w, r[0].d)).toBeCloseTo(12, 3);
      expect(r[1].w).toBeCloseTo(4, 3), expect(r[1].d).toBeCloseTo(5, 3);
      // (outwards: away from the main part)
      expect((r[1].x - r[0].x) * r[1].dx + (r[1].z - r[0].z) * r[1].dz).toBeGreaterThan(3);
    }
  });
  it('a narrower end of a long house is a wing against its gable', () => {
    const P = [0, 0, 11, 0, 11, 1.5, 17, 1.5, 17, 6, 11, 6, 11, 7, 0, 7], r = roofPlan(P, areaOf(P))!;
    expect(r.map((q) => q.wing)).toEqual([null, 'gable']);
  });
  it('a bay window gets none, and what is no house at all no pitched roof', () => {
    const P = [0, 0, 10, 0, 10, 7, 6, 7, 6, 7.6, 3, 7.6, 3, 7, 0, 7];
    expect(roofPlan(P, areaOf(P))).toHaveLength(1);
    const ring = [0, 0, 30, 0, 30, 30, 0, 30, 0, 26, 26, 26, 26, 4, 0, 4];
    expect(roofPlan(ring, areaOf(ring))).toBeNull();
  });

  const file = 'public/city/shinjuku/0_0.bin', pack = existsSync(file) ? file : null;
  it.skipIf(!pack)('over the survey: hardly any roof hangs over open ground, no wall stands without one, no wing is higher than its main part', () => {
    const s = decodeSheet(new Uint8Array(gunzipSync(readFileSync(pack!))));
    let houses = 0, winged = 0, air = 0, all = 0, bare = 0, corners = 0;
    for (const t of s.tiles) for (const b of t?.buildings ?? []) {
      const P = b.ring.map((v) => v / 100), A = areaOf(P);
      if (b.roofs.length || b.height > 100 || A < 20 || A > 400) continue;
      const r = roofPlan(P, A);
      if (!r) continue;
      houses++;
      if (r.length > 1) winged++;
      for (const q of r.slice(1)) expect(q.d).toBeLessThan(Math.min(r[0].w, r[0].d) + 0.2);
      const size = r.reduce((n, q) => n + q.w * q.d, 0);
      (air += size - A), (all += A);
      for (let i = 0; i < P.length; i += 2) corners++, (bare += r.some((q) => over(q, P[i], P[i + 1], 0.4)) ? 0 : 1);
    }
    expect(houses).toBeGreaterThan(500);
    expect(winged / houses).toBeGreaterThan(0.12);
    expect(air / all).toBeLessThan(0.06);
    expect(bare / corners).toBeLessThan(0.002);
  });
});
