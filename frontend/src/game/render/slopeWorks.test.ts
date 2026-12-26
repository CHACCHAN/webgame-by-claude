import { describe, expect, it } from 'vitest';
import { lumps, rough, slopeWorks } from './slopeWorks';

describe('the works on a cutting', () => {
  const wall = (s: number) => 2 + 1.6 * Math.sin(s / 60) + 1.4 * Math.sin(s / 23);
  it('follow one another without a gap, another kind each time, twenty to eighty metres of each', () => {
    const kinds = new Set<string>();
    for (const side of [-1, 1]) for (const from of [0, 337, 1240]) {
      const list = slopeWorks(from, from + 900, side, wall);
      expect(list[0].from).toBe(from), expect(list[list.length - 1].to).toBe(from + 900);
      for (const [i, w] of list.entries()) {
        kinds.add(w.work);
        expect(w.to - w.from).toBeGreaterThanOrEqual(20), expect(w.to - w.from).toBeLessThan(94);
        if (i) expect(w.from).toBe(list[i - 1].to), expect(w.work).not.toBe(list[i - 1].work), expect(w.from % 2).toBe(0);
        // (blocks and poured walls are not built higher than that)
        let top = 0;
        for (let s = w.from; s <= w.to; s++) top = Math.max(top, wall(s));
        if (w.work === 'block') expect(top).toBeLessThanOrEqual(5.2);
      }
    }
    expect(kinds.size).toBe(6);
  });
  it('are the same each time, and without the best surfaces have no net and no grass', () => {
    expect(slopeWorks(0, 600, 1, wall)).toEqual(slopeWorks(0, 600, 1, wall));
    for (const w of slopeWorks(0, 3000, 1, wall, false)) expect(['net', 'planted']).not.toContain(w.work);
  });
  it('leave the gutter free, and end in the plane of the next one', () => {
    for (const w of slopeWorks(0, 4000, -1, () => 5).filter((v) => rough(v.work))) {
      for (const h of [0, 1, 3, 5]) expect(Math.abs(lumps(w, -1, w.from, h, 5))).toBe(0), expect(Math.abs(lumps(w, -1, w.to, h, 5))).toBe(0);
      // (the lip of the gutter ends 17 cm before the wall's foot, and the wall leans back 0.3 m a metre)
      for (let s = w.from; s <= w.to; s++) for (let h = 0; h <= 5; h += 0.25) expect(lumps(w, -1, s, h, 5)).toBeLessThan(0.17 + 0.3 * h);
    }
  });
});
