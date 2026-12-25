import { describe, expect, it } from 'vitest';
import { samples, type Edge } from '../../../tools/city/network';
import { LANE_NEEDS, WIDEST, away, cutsOf, place, type Side } from '../../../tools/city/walks';

const side = (n: number, w: (i: number) => number, bare: (i: number) => boolean): Side => ({ w: Float32Array.from({ length: n }, (_, i) => w(i)), bare: Uint8Array.from({ length: n }, (_, i) => +bare(i)) });

describe('pavements where the survey has none (tools/city/walks.ts)', () => {
  it('take what the lanes do not need, and no more than a pavement is wide', () => {
    // three lanes one way on 19 m, the houses on its left side
    const [c] = cutsOf(side(30, () => 13.3, () => true), side(30, () => 5.8, () => false), 3, true);
    expect([c.side, c.from, c.to]).toEqual([-1, 0, 29]);
    for (const k of c.kerb) {
      expect(13.3 - k).toBeCloseTo(WIDEST, 1);
      expect(k + 5.8).toBeGreaterThan(3 * LANE_NEEDS + 0.5);
    }
  });
  it('are left out where the ground is only as wide as the lanes, or the houses stand there for a few metres', () => {
    expect(cutsOf(side(30, () => 9, () => true), side(30, () => 4.8, () => false), 4, true)).toEqual([]);
    expect(cutsOf(side(30, () => 13, (i) => i > 5 && i < 9), side(30, () => 5, () => false), 3, true)).toEqual([]);
  });
  it('share the ground when both sides have none', () => {
    const cuts = cutsOf(side(30, () => 8, () => true), side(30, () => 7.5, () => true), 2, false);
    expect(cuts.map((c) => c.side)).toEqual([-1, 1]);
    expect(cuts[0].kerb[15] + cuts[1].kerb[15]).toBeGreaterThan(2 * LANE_NEEDS + 0.9);
  });
  it('have one straight kerb where the old edge jumps, and go on behind a drive', () => {
    const [c, more] = cutsOf(side(40, (i) => (i % 7 ? 12 : 14), (i) => i !== 20), side(40, () => 5, () => false), 3, true);
    expect(more).toBeUndefined();
    for (let k = 5; k < 35; k++) expect(Math.abs(c.kerb[k] - c.kerb[k - 1])).toBeLessThan(0.45);
  });
  it('lie between the new kerb and the old one, on the right side of the street', () => {
    const e = { line: [0, 0, 0, 100] } as unknown as Edge, n = samples(e.line, 4).length;
    let count = 0;
    // (heading +z: its left is +x)
    place(e, { side: -1, from: 0, to: n - 1, kerb: Array(n).fill(8), edge: Array(n).fill(12) }, (x, z) => {
      count++;
      expect(x).toBeGreaterThan(7.99);
      expect(x).toBeLessThan(12.76);
      expect(z).toBeGreaterThan(-0.1);
    });
    expect(count).toBeGreaterThan(100 * 4 * 16);
    expect(away(e.line, 3, 50)).toBeCloseTo(3);
    expect(away(e.line, 3, 104)).toBeCloseTo(5);
  });
});
