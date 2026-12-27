import { describe, expect, it } from 'vitest';
import { KIND } from '../format';
import { Walkers, type Footing } from './Walkers';
import { FIELDS, TICKS, type Tick } from './told';

// A pavement along z, x 0 … 3.5: the carriageway west of it, a house's wall east of it. What stands there: x, z, turn, width, length.
const WIDE = 3.5, START = 1000, SECONDS = 24;
const ground: Footing = { surface: (x) => (x < 0 ? 0 : 0.15), kindAt: (x) => (x < 0 ? KIND.road : KIND.pavement), closed: (x) => x > WIDE - 0.24 };
type Thing = readonly [number, number, number, number, number];
const gap = (x: number, z: number, [tx, tz, turn, w, l]: Thing) => {
  const s = Math.sin(turn), c = Math.cos(turn), a = Math.abs((x - tx) * c - (z - tz) * s) - w / 2, b = Math.abs((x - tx) * s + (z - tz) * c) - l / 2;
  return a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b);
};
/** somebody along `way` (m walked → x, z, the way he looks), v m/s, frame by frame: how near he came to each thing, and where he was */
function walk(way: (m: number) => [number, number, number], things: readonly Thing[], v = 1.3) {
  const w = new Walkers(ground), at: [number, number][] = [], least = things.map(() => 9);
  w.round.standing = (x, z, out) => things.forEach(([a, b, t, wide, long]) => Math.abs(a - x) < 2.4 && Math.abs(b - z) < 2.4 && out.push(a, b, Math.sin(t), Math.cos(t), wide / 2, long / 2));
  let fed = 0;
  for (let f = 0; f < SECONDS * 30; f++) {
    const now = START + f / 30;
    for (; fed < (now - START + 5) * TICKS; fed++) {
      const [x, z, h] = way((v * fed) / TICKS);
      w.feed({ t: START * TICKS + fed, ids: Uint32Array.of(7), data: Float32Array.of(x, z, h, v, 0, 0, 1, 0, 0).subarray(0, FIELDS) } satisfies Tick);
    }
    w.update(now, 1 / 30, { x: 2, y: 1.5, z: 12 });
    const p = w.shown[0];
    at.push([p.x, p.z]), things.forEach((t, i) => (least[i] = Math.min(least[i], gap(p.x, p.z, t))));
  }
  return { at, least };
}
const straight = (x: number) => (m: number): [number, number, number] => [x, m, 0];

describe('people go round what stands in the street', () => {
  it('whoever would walk through a board goes by beside it, and is on his way again after it', () => {
    for (const x of [1.4, 1.7, 1.9, 2.1, 2.4]) {
      const { at, least } = walk(straight(x), [[1.9, 12, 0.5, 0.45, 0.5]]);
      expect(least[0], `${x}`).toBeGreaterThan(0.2);
      for (const [a, b] of at) {
        expect(a).toBeLessThan(WIDE - 0.24);
        if (Math.abs(b - 12) > 2.5) expect(Math.abs(a - x)).toBeLessThan(0.02);
      }
    }
  });
  it('goes the way that is open: not into the wall, not onto the carriageway where there is room beside it', () => {
    // a bicycle by the wall, its tail to the street
    const wall = walk(straight(2.6), [[2.6, 12, Math.PI / 2, 0.56, 1.7]]);
    expect(wall.least[0]).toBeGreaterThan(0.15);
    expect(Math.min(...wall.at.map((p) => p[0]))).toBeLessThan(1.7);
    // cones at the kerb
    const kerb = walk(straight(0.45), [[0.5, 12, 0, 0.36, 0.36], [0.5, 14, 0, 0.36, 0.36]]);
    expect(Math.min(...kerb.least)).toBeGreaterThan(0.2);
    expect(Math.min(...kerb.at.map((p) => p[0]))).toBeGreaterThan(0.4);
  });
  it('goes through between two of them, and round two that stand together', () => {
    const between = walk(straight(1.7), [[1.1, 12, 0, 0.44, 0.3], [2.3, 12, 0, 0.44, 0.3]]);
    expect(Math.min(...between.least)).toBeGreaterThan(0.2);
    const heap = walk(straight(1.6), [[1.5, 12, 0, 0.4, 0.4], [1.95, 12.1, 0, 0.4, 0.4]]);
    expect(Math.min(...heap.least)).toBeGreaterThan(0.2);
  });
  it('goes by on one side of it where he turns, and comes out of a door beside what stands before it', () => {
    // a quarter turn to his left round (3.5, 6), radius 1.8; the board stands on the curve
    const turn = (m: number): [number, number, number] => {
      const R = 1.8, a = Math.min(Math.PI / 2, Math.max(0, m - 6) / R), rest = Math.max(0, m - 6 - (R * Math.PI) / 2);
      return [3.2 - R * Math.cos(a) + rest, Math.min(m, 6) + R * Math.sin(a), a];
    };
    const { least, at } = walk(turn, [[1.95, 7.3, 0.4, 0.45, 0.5]]);
    expect(least[0]).toBeGreaterThan(0.15);
    for (let i = 1; i < at.length; i++) expect(Math.hypot(at[i][0] - at[i - 1][0], at[i][1] - at[i - 1][1])).toBeLessThan(0.09);
    const out = walk((m) => [Math.max(1.4, 4.2 - m), 12, m < 2.8 ? -Math.PI / 2 : -Math.PI / 2], [[2.95, 12, 0, 0.45, 0.5]]);
    expect(out.least[0]).toBeGreaterThan(0.15);
  });
  it('asks nobody to go round what is not in his way', () => {
    const { at } = walk(straight(1.7), [[3.05, 12, 0, 0.45, 0.5], [0.35, 9, 0, 0.36, 0.36]]);
    for (const [x] of at) expect(x).toBeCloseTo(1.7, 4);
  });
});
